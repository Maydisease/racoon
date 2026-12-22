import { Injectable, NgZone, OnDestroy } from '@angular/core';
import * as Y from 'yjs';
import { listen, UnlistenFn } from '@tauri-apps/api/event';
import { CollabManagerService, CollabSession } from '../../../share/services/collab';
import { db, NoteItem } from '../../../share/services/db.service';
import { HashUtil } from '../../../share/utils/hash.util';
import { i18nT } from '../../../share/i18n';
import { AppService } from '../../../app.service';
import { NoteService } from '../note.service';
import { ListBarService } from '../listBar/listBar.service';

export interface NoteIndexEvent {
  hash: string;
  op: 'upsert' | 'trash' | 'restore' | 'purge' | 'delete';
  title?: string;
  content?: string;
  desc?: string;
  create_date?: number;
  update_date: number;
  is_delete: boolean;
  ts: number;
}

const EVENT_CLOUD_SYNC_NOTES_CHANGED = 'CLOUD_SYNC_NOTES_CHANGED';
const MAX_INIT_EVENT_AGE_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Real-time zero-refresh Note Index synchronization service built on Racoon Collab Framework.
 * Joins the shared E2EE room `note:_index` so Create / Trash / Restore / Purge / Rename
 * propagate across Desktop & Web/PWA in ~100ms without reloading the page.
 */
@Injectable()
export class NoteIndexCollabService implements OnDestroy {
  private session: CollabSession | null = null;
  private yEvents: Y.Map<NoteIndexEvent> | null = null;
  private started = false;
  private ready = false;
  private unlistenSyncNotes: UnlistenFn | null = null;
  private pendingLocalQueue: NoteIndexEvent[] = [];
  private applyChain: Promise<void> = Promise.resolve();

  constructor(
    private collabManager: CollabManagerService,
    private noteService: NoteService,
    private listBarService: ListBarService,
    private appService: AppService,
    private zone: NgZone,
  ) {}

  public async start(): Promise<void> {
    if (this.started) return;
    this.started = true;

    try {
      this.unlistenSyncNotes = await listen<{ trashed_ids?: number[] }>(
        EVENT_CLOUD_SYNC_NOTES_CHANGED,
        (ev) => {
          const trashedIds = ev.payload?.trashed_ids || [];
          this.zone.run(() => {
            for (const id of trashedIds) {
              this.noteService.deleteNoteItemEvent.emit(id);
            }
            this.appService.unreadEvent.emit();
            void this.listBarService.getNoteList();
          });
        },
      );
    } catch {
      // Non-Tauri environment
    }

    const session = await this.collabManager.openSession({
      module: 'note',
      entityId: '_index',
      onReady: (doc, hasRemoteState) => {
        if (!this.started) return;
        this.ready = true;
        this.yEvents = doc.getMap<NoteIndexEvent>('events');
        this.yEvents.observe(this.onYEventsChange);

        // Flush any local events queued before room finished handshake
        if (this.pendingLocalQueue.length > 0) {
          const queued = this.pendingLocalQueue.splice(0, this.pendingLocalQueue.length);
          doc.transact(() => {
            for (const ev of queued) {
              this.yEvents!.set(ev.hash, ev);
            }
          }, 'local-index');
        }

        if (hasRemoteState) {
          const snapshot: NoteIndexEvent[] = [];
          const now = Date.now();
          this.yEvents.forEach((ev) => {
            if (ev && ev.hash && now - Number(ev.ts || ev.update_date || 0) <= MAX_INIT_EVENT_AGE_MS) {
              snapshot.push(ev);
            }
          });
          if (snapshot.length > 0) {
            this.enqueueApply(snapshot, true);
          }
        }
      },
    });

    if (!this.started) {
      session?.destroy();
      return;
    }
    this.session = session;
  }

  public stop(): void {
    if (!this.started) return;
    this.started = false;
    this.ready = false;
    this.yEvents?.unobserve(this.onYEventsChange);
    this.yEvents = null;
    this.session?.destroy();
    this.session = null;
    this.unlistenSyncNotes?.();
    this.unlistenSyncNotes = null;
    this.pendingLocalQueue = [];
  }

  public publishUpsert(note: NoteItem, includeContent = false): void {
    const hash = (note.hash || '').trim();
    if (!hash) return;
    const now = Date.now();
    this.publishEvent({
      hash,
      op: 'upsert',
      title: note.title || i18nT('note.untitled'),
      content: includeContent ? (note.content || '') : undefined,
      desc: note.desc || '',
      create_date: note.createDate || now,
      update_date: note.updateDate || now,
      is_delete: Boolean(note.isDelete),
      ts: now,
    });
  }

  public publishTrash(hash: string, title?: string): void {
    const clean = (hash || '').trim();
    if (!clean) return;
    const now = Date.now();
    this.publishEvent({
      hash: clean,
      op: 'trash',
      title: title || undefined,
      update_date: now,
      is_delete: true,
      ts: now,
    });
  }

  public publishRestore(note: NoteItem): void {
    const hash = (note.hash || '').trim();
    if (!hash) return;
    const now = Date.now();
    this.publishEvent({
      hash,
      op: 'restore',
      title: note.title || i18nT('note.untitled'),
      content: note.content,
      desc: note.desc || '',
      create_date: note.createDate || now,
      update_date: now,
      is_delete: false,
      ts: now,
    });
  }

  public publishPurge(hash: string): void {
    const clean = (hash || '').trim();
    if (!clean) return;
    const now = Date.now();
    this.publishEvent({
      hash: clean,
      op: 'purge',
      update_date: now,
      is_delete: true,
      ts: now,
    });
  }

  private publishEvent(ev: NoteIndexEvent): void {
    if (this.ready && this.yEvents && this.session) {
      this.session.doc.transact(() => {
        this.yEvents!.set(ev.hash, ev);
      }, 'local-index');
    } else if (this.started) {
      this.pendingLocalQueue.push(ev);
      if (this.pendingLocalQueue.length > 50) this.pendingLocalQueue.shift();
    }
  }

  private onYEventsChange = (event: Y.YMapEvent<NoteIndexEvent>): void => {
    if (!this.started || event.transaction.origin === 'local-index' || !this.yEvents) return;
    const changed: NoteIndexEvent[] = [];
    event.changes.keys.forEach((change, key) => {
      if (change.action === 'add' || change.action === 'update') {
        const val = this.yEvents?.get(key);
        if (val && val.hash) changed.push(val);
      }
    });
    if (changed.length > 0) {
      this.enqueueApply(changed, false);
    }
  };

  private enqueueApply(events: NoteIndexEvent[], isInitialReplay: boolean): void {
    this.applyChain = this.applyChain
      .then(() => this.applyRemoteEvents(events, isInitialReplay))
      .catch(() => {});
  }

  private addNoteAsync(payload: NoteItem): Promise<NoteItem> {
    return new Promise((resolve) => {
      db.add('note', payload, (created) => resolve(created));
    });
  }

  private async applyRemoteEvents(events: NoteIndexEvent[], isInitialReplay: boolean): Promise<void> {
    if (!this.started || events.length === 0) return;

    const allNotes = await db.getAllNoteSummaries();
    const byHash = new Map<string, NoteItem>();
    for (const n of allNotes) {
      if (n.hash) byHash.set(n.hash, n);
    }

    let listDirty = false;
    const trashedIds: number[] = [];
    const renamedItems: Array<{ id: number; title: string; updateDate: number }> = [];

    for (const ev of events) {
      const hash = (ev.hash || '').trim();
      if (!hash) continue;
      const existing = byHash.get(hash);
      const evTs = Number(ev.update_date || ev.ts || Date.now());
      const localUpd = Number(existing?.updateDate || 0);

      if (ev.op === 'trash') {
        if (existing?.id && !existing.isDelete && (!isInitialReplay || evTs > localUpd)) {
          await db.update('note', existing.id, { isDelete: true, updateDate: evTs });
          existing.isDelete = true;
          existing.updateDate = evTs;
          trashedIds.push(existing.id);
          listDirty = true;
        }
      } else if (ev.op === 'purge' || ev.op === 'delete') {
        if (existing?.id && (!isInitialReplay || evTs > localUpd)) {
          await db.delete('note', existing.id, true);
          byHash.delete(hash);
          trashedIds.push(existing.id);
          listDirty = true;
        }
      } else if (ev.op === 'restore') {
        if (existing?.id) {
          if (existing.isDelete && (!isInitialReplay || evTs >= localUpd)) {
            await db.update('note', existing.id, { isDelete: false, updateDate: evTs });
            existing.isDelete = false;
            existing.updateDate = evTs;
            listDirty = true;
          }
        } else {
          const content = ev.content ?? '';
          const added = await this.addNoteAsync({
            hash,
            title: ev.title || i18nT('note.untitled'),
            content,
            contentHash: content ? HashUtil.get(content) : '',
            desc: ev.desc || content.replace(/\s+/g, ' ').slice(0, 120),
            createDate: ev.create_date || evTs,
            updateDate: evTs,
            isDelete: false,
          });
          if (added?.id) {
            byHash.set(hash, added);
            listDirty = true;
          }
        }
      } else if (ev.op === 'upsert') {
        if (existing?.id) {
          const nextTitle = (ev.title || '').trim();
          const titleChanged = Boolean(nextTitle && nextTitle !== existing.title);
          const trashChanged = Boolean(existing.isDelete) !== Boolean(ev.is_delete);
          const descChanged = typeof ev.desc === 'string' && ev.desc !== existing.desc;
          if (evTs > localUpd && (titleChanged || trashChanged || descChanged)) {
            const patch: Partial<NoteItem> = { updateDate: evTs };
            if (titleChanged) patch.title = nextTitle;
            if (trashChanged) patch.isDelete = Boolean(ev.is_delete);
            if (descChanged) patch.desc = ev.desc;
            await db.update('note', existing.id, patch);
            Object.assign(existing, patch);
            if (trashChanged && ev.is_delete) trashedIds.push(existing.id);
            if (titleChanged) {
              renamedItems.push({ id: existing.id, title: nextTitle, updateDate: evTs });
            }
            listDirty = true;
          }
        } else if (!ev.is_delete) {
          const content = ev.content ?? '';
          const added = await this.addNoteAsync({
            hash,
            title: ev.title || i18nT('note.untitled'),
            content,
            contentHash: content ? HashUtil.get(content) : '',
            desc: ev.desc || content.replace(/\s+/g, ' ').slice(0, 120),
            createDate: ev.create_date || evTs,
            updateDate: evTs,
            isDelete: false,
          });
          if (added?.id) {
            byHash.set(hash, added);
            listDirty = true;
          }
        }
      }
    }

    if (listDirty || trashedIds.length > 0 || renamedItems.length > 0) {
      this.zone.run(() => {
        for (const id of trashedIds) {
          this.noteService.deleteNoteItemEvent.emit(id);
        }
        for (const r of renamedItems) {
          this.noteService.noteTitleUpdatedEvent.emit(r);
        }
        if (listDirty) {
          this.appService.unreadEvent.emit();
          void this.listBarService.getNoteList();
        }
      });
    }
  }

  public ngOnDestroy(): void {
    this.stop();
  }
}
