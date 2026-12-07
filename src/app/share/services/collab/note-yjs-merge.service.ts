import { Injectable, OnDestroy } from '@angular/core';
import { invoke } from '@tauri-apps/api/tauri';
import { listen, UnlistenFn } from '@tauri-apps/api/event';
import * as Y from 'yjs';
import { b64ToU8, u8ToB64 } from './collab-protocol';
import { createDeterministicSeedUpdate } from './collab-session';

export const EVENT_YJS_MERGE_REQ = 'CLOUD_SYNC_YJS_MERGE_REQ';
const LOCAL_YJS_CLIENT_ID_KEY = 'racoon_yjs_local_client_id_v1';

interface YjsMergeReqPayload {
  req_id: string;
  local_state_b64: string;
  remote_state_b64: string;
}

export interface YjsMergeOutput {
  title: string;
  content: string;
  yjsStateB64: string;
}

function getPersistentDeviceClientId(): number {
  try {
    const raw = localStorage.getItem(LOCAL_YJS_CLIENT_ID_KEY);
    if (raw) {
      const parsed = Number(raw);
      if (Number.isInteger(parsed) && parsed > 10 && parsed < 2_000_000_000) {
        return parsed;
      }
    }
  } catch {
    // ignore storage restriction
  }
  const buf = new Uint32Array(1);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(buf);
  } else {
    buf[0] = Math.floor(Math.random() * 1_900_000_000);
  }
  // Reserve 1..1000 for deterministic seeds (`clientID = 1`)
  const id = 1001 + (buf[0] % 1_900_000_000);
  try {
    localStorage.setItem(LOCAL_YJS_CLIENT_ID_KEY, String(id));
  } catch {
    // ignore
  }
  return id;
}

export function applyDiffToYText(yText: Y.Text, nextValue: string, origin: string): void {
  const prev = yText.toString();
  if (prev === nextValue) return;
  let start = 0;
  const minLen = Math.min(prev.length, nextValue.length);
  while (start < minLen && prev.charCodeAt(start) === nextValue.charCodeAt(start)) {
    start++;
  }
  let prevEnd = prev.length;
  let nextEnd = nextValue.length;
  while (
    prevEnd > start &&
    nextEnd > start &&
    prev.charCodeAt(prevEnd - 1) === nextValue.charCodeAt(nextEnd - 1)
  ) {
    prevEnd--;
    nextEnd--;
  }
  const delLen = prevEnd - start;
  const insText = nextValue.slice(start, nextEnd);
  yText.doc?.transact(() => {
    if (delLen > 0) yText.delete(start, delLen);
    if (insText.length > 0) yText.insert(start, insText);
  }, origin);
}

/**
 * Advances a note's persistent offline Yjs CRDT state (`yjsStateB64`) from its previous
 * persisted state (or deterministic `clientID = 1` seed of the previous snapshot) to the
 * new `(nextTitle, nextContent)`. Enables lossless paragraph/character-level CRDT merging
 * even when edited completely offline on Desktop and Mobile/Web simultaneously.
 */
export function advanceOfflineNoteYjsState(
  prevStateB64: string | undefined | null,
  prevTitle: string,
  prevContent: string,
  nextTitle: string,
  nextContent: string,
): string {
  const doc = new Y.Doc();
  doc.clientID = getPersistentDeviceClientId();
  try {
    const cleanPrev = (prevStateB64 || '').trim();
    if (cleanPrev) {
      try {
        Y.applyUpdate(doc, b64ToU8(cleanPrev), 'load');
      } catch {
        const seed = createDeterministicSeedUpdate((seedDoc) => {
          if (prevTitle) seedDoc.getText('title').insert(0, prevTitle);
          if (prevContent) seedDoc.getText('content').insert(0, prevContent);
        });
        Y.applyUpdate(doc, seed, 'seed-init');
      }
    } else {
      const seed = createDeterministicSeedUpdate((seedDoc) => {
        if (prevTitle) seedDoc.getText('title').insert(0, prevTitle);
        if (prevContent) seedDoc.getText('content').insert(0, prevContent);
      });
      Y.applyUpdate(doc, seed, 'seed-init');
    }

    applyDiffToYText(doc.getText('title'), nextTitle, 'offline-local');
    applyDiffToYText(doc.getText('content'), nextContent, 'offline-local');
    return u8ToB64(Y.encodeStateAsUpdate(doc));
  } finally {
    doc.destroy();
  }
}

/**
 * Losslessly merges two divergent Yjs note states (e.g. Desktop offline edits + Mobile offline edits)
 * into a single converged Yjs document and returns the merged title, content, and compacted state.
 */
export function mergeOfflineNoteYjsStates(
  localStateB64: string,
  remoteStateB64: string,
): YjsMergeOutput | null {
  const cleanLocal = (localStateB64 || '').trim();
  const cleanRemote = (remoteStateB64 || '').trim();
  if (!cleanLocal || !cleanRemote) return null;

  const doc = new Y.Doc();
  try {
    Y.applyUpdate(doc, b64ToU8(cleanLocal), 'merge-local');
    Y.applyUpdate(doc, b64ToU8(cleanRemote), 'merge-remote');
    return {
      title: doc.getText('title').toString(),
      content: doc.getText('content').toString(),
      yjsStateB64: u8ToB64(Y.encodeStateAsUpdate(doc)),
    };
  } catch {
    return null;
  } finally {
    doc.destroy();
  }
}

/**
 * Root singleton bridge that fulfills Rust sync engine CRDT merge requests during offline
 * reconciliation so Desktop & Web share 100% identical Yjs v13 merge semantics.
 */
@Injectable({ providedIn: 'root' })
export class NoteYjsMergeService implements OnDestroy {
  private unlisten: UnlistenFn | null = null;
  private started = false;

  public async ensureStarted(): Promise<void> {
    if (this.started) return;
    if (typeof window === 'undefined' || !(window as any).__TAURI_IPC__) return;
    this.started = true;
    try {
      this.unlisten = await listen<YjsMergeReqPayload>(EVENT_YJS_MERGE_REQ, async (ev) => {
        const req = ev.payload;
        if (!req || !req.req_id) return;
        const merged = mergeOfflineNoteYjsStates(req.local_state_b64, req.remote_state_b64);
        try {
          await invoke('cloud_sync_submit_yjs_merge', {
            req_id: req.req_id,
            ok: Boolean(merged),
            merged_title: merged?.title ?? '',
            merged_content: merged?.content ?? '',
            merged_state_b64: merged?.yjsStateB64 ?? '',
          });
        } catch {
          // Rust caller times out gracefully and falls back to conflict copy
        }
      });
    } catch {
      this.started = false;
    }
  }

  ngOnDestroy(): void {
    if (this.unlisten) {
      this.unlisten();
      this.unlisten = null;
    }
    this.started = false;
  }
}
