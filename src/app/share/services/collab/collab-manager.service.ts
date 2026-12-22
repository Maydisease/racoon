import { Injectable, NgZone, OnDestroy } from '@angular/core';
import { i18nT } from '../../i18n';
import * as Y from 'yjs';
import { invoke } from '@tauri-apps/api/tauri';
import { listen, UnlistenFn } from '@tauri-apps/api/event';
import {
  CollabContextInfo,
  CollabSessionOptions,
  EVENT_COLLAB_FRAME,
  EVENT_COLLAB_STATE,
  makeCollabRoomId,
} from './collab-protocol';
import { importCollabKeyFromB64 } from './collab-crypto';
import { CollabSession, CollabTransportBridge } from './collab-session';

/**
 * Unified Zero-Knowledge Collaboration Manager for Racoon v3 (Desktop).
 *
 * Shared across all business modules (`note`, `board`, `bookmark`, `vault`).
 * Bridges Rust mTLS WebSocket rooms to module-specific Yjs CollabSessions.
 */
@Injectable({ providedIn: 'root' })
export class CollabManagerService implements OnDestroy {
  private sessions = new Map<string, CollabSession>();
  private unlistenFrame: UnlistenFn | null = null;
  private unlistenState: UnlistenFn | null = null;
  private listenersInitPromise: Promise<void> | null = null;

  private cachedContext: CollabContextInfo | null = null;
  private cachedCryptoKey: CryptoKey | null = null;
  private cachedKeyB64 = '';

  // Lightweight zero-knowledge sync trigger room (`sync:_signal`) for Bookmark & Vault instant sync
  private syncSignalSession: CollabSession | null = null;
  private syncSignalMap: Y.Map<any> | null = null;
  private syncSignalStarting = false;
  private syncSignalPullTimer: ReturnType<typeof setTimeout> | null = null;
  private syncSignalLastRemoteTs = 0;
  private syncSignalPending: Array<{ domain: string; rev: number; ts: number }> = [];
  private syncSignalOnTrigger: (() => void) | null = null;

  private readonly transport: CollabTransportBridge = {
    join: (roomId: string, peerId: string) =>
      invoke<void>('cloud_sync_collab_join', { room_id: roomId, peer_id: peerId }),
    send: (roomId: string, dataB64: string) =>
      invoke<void>('cloud_sync_collab_send', { room_id: roomId, data_b64: dataB64 }),
    leave: async (roomId: string) => {
      this.sessions.delete(roomId);
      try {
        await invoke<void>('cloud_sync_collab_leave', { room_id: roomId });
      } catch {}
    },
  };

  constructor(private zone: NgZone) {}

  private async ensureEventListeners(): Promise<void> {
    if (this.unlistenFrame && this.unlistenState) return;
    if (this.listenersInitPromise) return this.listenersInitPromise;

    this.listenersInitPromise = (async () => {
      try {
        this.unlistenFrame = await listen<{ room_id: string; data_b64: string }>(
          EVENT_COLLAB_FRAME,
          (ev) => {
            const { room_id, data_b64 } = ev.payload || ({} as any);
            const session = this.sessions.get(room_id);
            if (session && data_b64) {
              void session.handleIncomingFrame(data_b64);
            }
          },
        );
        this.unlistenState = await listen<{ room_id: string; state: string; error?: string | null }>(
          EVENT_COLLAB_STATE,
          (ev) => {
            const { room_id, state, error } = ev.payload || ({} as any);
            const session = this.sessions.get(room_id);
            if (session && state) {
              this.zone.run(() => session.handleTransportState(state, error));
            }
          },
        );
      } catch {
        // Non-Tauri browser preview environment
      }
    })();

    try {
      await this.listenersInitPromise;
    } finally {
      this.listenersInitPromise = null;
    }
  }

  public async getContext(forceRefresh = false): Promise<CollabContextInfo | null> {
    if (!forceRefresh && this.cachedContext?.available) {
      return this.cachedContext;
    }
    try {
      const ctx = await invoke<CollabContextInfo>('cloud_sync_collab_get_context');
      this.cachedContext = ctx;
      if (!ctx.available || !ctx.collab_key_b64) {
        this.cachedCryptoKey = null;
        this.cachedKeyB64 = '';
      }
      return ctx;
    } catch {
      return null;
    }
  }

  public invalidateContextCache(): void {
    this.cachedContext = null;
    this.cachedCryptoKey = null;
    this.cachedKeyB64 = '';
  }

  private async getDefaultCryptoKey(): Promise<CryptoKey | null> {
    const ctx = await this.getContext(false);
    const b64 = ctx?.collab_key_b64 || '';
    if (!b64) return null;
    if (this.cachedCryptoKey && this.cachedKeyB64 === b64) {
      return this.cachedCryptoKey;
    }
    try {
      this.cachedCryptoKey = await importCollabKeyFromB64(b64);
      this.cachedKeyB64 = b64;
      return this.cachedCryptoKey;
    } catch {
      return null;
    }
  }

  /**
   * Opens a generic E2EE collaborative session for any module (`note`, `board`, `bookmark`, `vault`).
   * Returns `null` cleanly if Cloud Sync is not configured/initialized yet.
   */
  public async openSession(opts: CollabSessionOptions): Promise<CollabSession | null> {
    const ctx = await this.getContext(true);
    if (!ctx?.available) {
      opts.onStatusChange?.({
        roomId: makeCollabRoomId(opts.module, opts.entityId),
        state: 'unavailable',
        connected: false,
        synced: false,
        peerCount: 1,
      });
      return null;
    }

    await this.ensureEventListeners();

    const roomId = makeCollabRoomId(opts.module, opts.entityId);
    const prev = this.sessions.get(roomId);
    if (prev) {
      this.sessions.delete(roomId);
      prev.destroy();
      try {
        await invoke<void>('cloud_sync_collab_leave', { room_id: roomId });
      } catch {}
    }

    const sessionTransport: CollabTransportBridge = {
      join: this.transport.join,
      send: this.transport.send,
      leave: async (rid: string) => {
        // Only tear down Rust room if THIS session is still the active owner of `rid`
        if (this.sessions.get(rid) !== session) return;
        this.sessions.delete(rid);
        try {
          await invoke<void>('cloud_sync_collab_leave', { room_id: rid });
        } catch {}
      },
    };

    const session = new CollabSession(
      roomId,
      sessionTransport,
      opts,
      ctx.device_name,
      ctx.device_kind,
      () => this.getDefaultCryptoKey(),
    );
    this.sessions.set(roomId, session);
    void session.start();
    return session;
  }

  /**
   * Opens the lightweight `sync:_signal` E2EE trigger room so Bookmark & Vault mutations on PWA
   * trigger an immediate incremental sync on Desktop (and vice versa). Never carries any secret plaintext.
   */
  public async ensureSyncSignalRoom(onRemoteTrigger: () => void): Promise<void> {
    this.syncSignalOnTrigger = onRemoteTrigger;
    if (this.syncSignalSession || this.syncSignalStarting) return;
    this.syncSignalStarting = true;
    try {
      const session = await this.openSession({
        module: 'sync',
        entityId: '_signal',
        onReady: (doc) => {
          if (this.syncSignalSession !== session) return;
          const ySignals = doc.getMap<any>('signals');
          this.syncSignalMap = ySignals;
          if (this.syncSignalPending.length > 0) {
            const queued = this.syncSignalPending.splice(0, this.syncSignalPending.length);
            doc.transact(() => {
              for (const q of queued) {
                ySignals.set(q.domain, {
                  domain: q.domain,
                  rev: q.rev,
                  ts: q.ts,
                  device: session?.deviceName || i18nT('presence.macDesktop'),
                });
              }
            }, 'local-sync-signal');
          }
          ySignals.observe((ev) => {
            if (ev.transaction.origin === 'local-sync-signal' || !this.syncSignalMap) return;
            const now = Date.now();
            let shouldTrigger = false;
            ev.changes.keys.forEach((ch, key) => {
              if (ch.action === 'add' || ch.action === 'update') {
                const v = this.syncSignalMap?.get(key);
                const ts = Number(v?.ts || 0);
                if (ts > this.syncSignalLastRemoteTs && now - ts <= 5 * 60 * 1000) {
                  this.syncSignalLastRemoteTs = ts;
                  shouldTrigger = true;
                }
              }
            });
            if (shouldTrigger) {
              if (this.syncSignalPullTimer) clearTimeout(this.syncSignalPullTimer);
              this.syncSignalPullTimer = setTimeout(() => {
                this.syncSignalPullTimer = null;
                this.zone.run(() => this.syncSignalOnTrigger?.());
              }, 450);
            }
          });
        },
      });
      if (session) {
        this.syncSignalSession = session;
      }
    } finally {
      this.syncSignalStarting = false;
    }
  }

  public publishSyncSignal(domains: string[], rev: number): void {
    const clean = (domains || []).filter((d) => d === 'bookmark' || d === 'vault');
    if (!clean.length) return;
    const now = Date.now();
    if (this.syncSignalSession && this.syncSignalMap) {
      this.syncSignalSession.doc.transact(() => {
        for (const d of clean) {
          this.syncSignalMap?.set(d, {
            domain: d,
            rev: Number(rev || 0),
            ts: now,
            device: this.syncSignalSession?.deviceName || i18nT('presence.macDesktop'),
          });
        }
      }, 'local-sync-signal');
    } else {
      for (const d of clean) {
        this.syncSignalPending.push({ domain: d, rev: Number(rev || 0), ts: now });
      }
    }
  }

  public stopSyncSignalRoom(): void {
    if (this.syncSignalPullTimer) {
      clearTimeout(this.syncSignalPullTimer);
      this.syncSignalPullTimer = null;
    }
    if (this.syncSignalSession) {
      this.syncSignalSession.destroy();
      this.syncSignalSession = null;
    }
    this.syncSignalMap = null;
    this.syncSignalPending = [];
  }

  public ngOnDestroy(): void {
    this.stopSyncSignalRoom();
    for (const session of this.sessions.values()) {
      session.destroy();
    }
    this.sessions.clear();
    this.unlistenFrame?.();
    this.unlistenState?.();
    this.unlistenFrame = null;
    this.unlistenState = null;
  }
}
