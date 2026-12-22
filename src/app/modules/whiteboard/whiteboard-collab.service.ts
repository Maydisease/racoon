import { Injectable, NgZone, OnDestroy } from '@angular/core';
import * as Y from 'yjs';
import { i18nT } from '../../share/i18n';
import {
  CollabManagerService,
  CollabPeerAwareness,
  CollabSession,
} from '../../share/services/collab';
import { WhiteboardApi } from './whiteboard.api';
import { WhiteboardAssetService } from './whiteboard-asset.service';
import {
  QUICK_STICKY_BOARD_ID,
  WhiteboardDoc,
  WhiteboardEdge,
  WhiteboardNode,
  WhiteboardStroke,
} from './whiteboard.types';

export interface BoardIndexEvent {
  id: string;
  op: 'upsert' | 'rename' | 'pin' | 'delete';
  title?: string;
  kind?: string;
  pinned?: boolean;
  node_count?: number;
  thumbnail?: string;
  viewport_json?: string;
  doc_json?: string;
  created_at?: number;
  updated_at: number;
  ts: number;
}

export interface BoardCollabPeerView {
  peerId: string;
  deviceName: string;
  deviceKind: string;
  color: string;
  status: string;
  x: number | null;
  y: number | null;
  tool?: string;
  selectedIds?: string[];
}

export interface BoardRoomCallbacks {
  onRemoteDoc: (doc: WhiteboardDoc, title: string) => void;
  onPeersChange: (peers: BoardCollabPeerView[]) => void;
  onSyncedChange?: (synced: boolean) => void;
}

const MAX_INIT_EVENT_AGE_MS = 7 * 24 * 60 * 60 * 1000;

function sortByIdStable<T extends { id: string }>(arr: T[] | undefined): T[] {
  return (Array.isArray(arr) ? arr : [])
    .filter((it) => it && typeof it.id === 'string' && it.id.length > 0)
    .slice()
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

function seedWhiteboardYDoc(yDoc: Y.Doc, wbDoc: WhiteboardDoc, title: string): void {
  const yNodes = yDoc.getMap<string>('nodes');
  const yEdges = yDoc.getMap<string>('edges');
  const yStrokes = yDoc.getMap<string>('strokes');
  const yMeta = yDoc.getMap<unknown>('meta');
  for (const n of sortByIdStable(wbDoc.nodes)) yNodes.set(n.id, JSON.stringify(n));
  for (const e of sortByIdStable(wbDoc.edges)) yEdges.set(e.id, JSON.stringify(e));
  for (const s of sortByIdStable(wbDoc.strokes)) yStrokes.set(s.id, JSON.stringify(s));
  yMeta.set('v', 1);
  if (title) yMeta.set('title', title);
  yMeta.set('showGrid', wbDoc.settings?.showGrid !== false);
}

function syncMapDiff<T extends { id: string }>(yMap: Y.Map<string>, items: T[] | undefined): void {
  const nextIds = new Set<string>();
  for (const it of Array.isArray(items) ? items : []) {
    if (!it || !it.id) continue;
    nextIds.add(it.id);
    const serialized = JSON.stringify(it);
    if (yMap.get(it.id) !== serialized) {
      yMap.set(it.id, serialized);
    }
  }
  const toDelete: string[] = [];
  yMap.forEach((_val, key) => {
    if (!nextIds.has(key)) toDelete.push(key);
  });
  for (const k of toDelete) yMap.delete(k);
}

interface PendingDeletionSets {
  nodes: Set<string>;
  edges: Set<string>;
  strokes: Set<string>;
}

function emptyDeletionSets(): PendingDeletionSets {
  return { nodes: new Set(), edges: new Set(), strokes: new Set() };
}

function syncWhiteboardDocToYDoc(
  yDoc: Y.Doc,
  wbDoc: WhiteboardDoc,
  title: string,
  origin = 'local-wb',
  updatedAt?: number,
): void {
  yDoc.transact(() => {
    syncMapDiff(yDoc.getMap<string>('nodes'), wbDoc.nodes);
    syncMapDiff(yDoc.getMap<string>('edges'), wbDoc.edges);
    syncMapDiff(yDoc.getMap<string>('strokes'), wbDoc.strokes);
    const yMeta = yDoc.getMap<unknown>('meta');
    if (yMeta.get('v') !== 1) yMeta.set('v', 1);
    if (title && yMeta.get('title') !== title) yMeta.set('title', title);
    const sg = wbDoc.settings?.showGrid !== false;
    if (yMeta.get('showGrid') !== sg) yMeta.set('showGrid', sg);
    const ts = updatedAt || Date.now();
    const prevTs = Number(yMeta.get('updatedAt') || 0);
    if (ts > prevTs) yMeta.set('updatedAt', ts);
  }, origin);
}

function mergeLocalIntoYDoc(
  yDoc: Y.Doc,
  localDoc: WhiteboardDoc,
  localTitle: string,
  overwriteExisting: boolean,
  origin = 'local-wb',
  deletedIds?: PendingDeletionSets,
  updatedAt?: number,
): void {
  yDoc.transact(() => {
    const mergeMap = <T extends { id: string }>(
      yMap: Y.Map<string>,
      items: T[] | undefined,
      removedSet?: Set<string>,
    ) => {
      const alive = new Set<string>();
      for (const it of Array.isArray(items) ? items : []) {
        if (!it || !it.id) continue;
        alive.add(it.id);
        if (overwriteExisting || !yMap.has(it.id)) {
          const serialized = JSON.stringify(it);
          if (yMap.get(it.id) !== serialized) {
            yMap.set(it.id, serialized);
          }
        }
      }
      if (removedSet && removedSet.size > 0) {
        for (const id of removedSet) {
          if (!alive.has(id) && yMap.has(id)) {
            yMap.delete(id);
          }
        }
      }
    };
    mergeMap(yDoc.getMap<string>('nodes'), localDoc.nodes, deletedIds?.nodes);
    mergeMap(yDoc.getMap<string>('edges'), localDoc.edges, deletedIds?.edges);
    mergeMap(yDoc.getMap<string>('strokes'), localDoc.strokes, deletedIds?.strokes);
    const yMeta = yDoc.getMap<unknown>('meta');
    if (yMeta.get('v') !== 1) yMeta.set('v', 1);
    if (localTitle && (overwriteExisting || !yMeta.get('title'))) {
      yMeta.set('title', localTitle);
    }
    if (overwriteExisting && updatedAt) {
      const prevTs = Number(yMeta.get('updatedAt') || 0);
      if (updatedAt > prevTs) yMeta.set('updatedAt', updatedAt);
    }
  }, origin);
}

function docsVisuallyEqual(a: WhiteboardDoc, b: WhiteboardDoc): boolean {
  if (a === b) return true;
  if ((a.nodes?.length || 0) !== (b.nodes?.length || 0)) return false;
  if ((a.edges?.length || 0) !== (b.edges?.length || 0)) return false;
  if ((a.strokes?.length || 0) !== (b.strokes?.length || 0)) return false;
  if ((a.settings?.showGrid !== false) !== (b.settings?.showGrid !== false)) return false;
  return (
    JSON.stringify(sortByIdStable(a.nodes)) === JSON.stringify(sortByIdStable(b.nodes)) &&
    JSON.stringify(sortByIdStable(a.edges)) === JSON.stringify(sortByIdStable(b.edges)) &&
    JSON.stringify(sortByIdStable(a.strokes)) === JSON.stringify(sortByIdStable(b.strokes))
  );
}

function readWhiteboardDocFromYDoc(
  yDoc: Y.Doc,
  fallbackDoc: WhiteboardDoc,
): { doc: WhiteboardDoc; title: string } | null {
  const yNodes = yDoc.getMap<string>('nodes');
  const yEdges = yDoc.getMap<string>('edges');
  const yStrokes = yDoc.getMap<string>('strokes');
  const yMeta = yDoc.getMap<unknown>('meta');
  if (yMeta.size === 0 && yNodes.size === 0 && yEdges.size === 0 && yStrokes.size === 0) {
    return null;
  }

  const nodes: WhiteboardNode[] = [];
  yNodes.forEach((raw) => {
    if (typeof raw === 'string') {
      try {
        const obj = JSON.parse(raw) as WhiteboardNode;
        if (obj && obj.id) nodes.push(obj);
      } catch {}
    }
  });
  nodes.sort((a, b) => {
    const dz = Number(a.zIndex || 0) - Number(b.zIndex || 0);
    return dz !== 0 ? dz : a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });

  const edges: WhiteboardEdge[] = [];
  yEdges.forEach((raw) => {
    if (typeof raw === 'string') {
      try {
        const obj = JSON.parse(raw) as WhiteboardEdge;
        if (obj && obj.id) edges.push(obj);
      } catch {}
    }
  });
  edges.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

  const strokes: WhiteboardStroke[] = [];
  yStrokes.forEach((raw) => {
    if (typeof raw === 'string') {
      try {
        const obj = JSON.parse(raw) as WhiteboardStroke;
        if (obj && obj.id) strokes.push(obj);
      } catch {}
    }
  });
  strokes.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

  const showGrid = yMeta.has('showGrid')
    ? Boolean(yMeta.get('showGrid'))
    : fallbackDoc.settings?.showGrid !== false;
  const titleVal = yMeta.get('title');
  const title = typeof titleVal === 'string' ? titleVal : '';

  return {
    title,
    doc: {
      version: 1,
      nodes,
      edges,
      strokes,
      settings: { showGrid },
    },
  };
}

function toPeerViews(peers: CollabPeerAwareness[]): BoardCollabPeerView[] {
  return (peers || []).map((p) => {
    const meta = (p.meta || {}) as Record<string, unknown>;
    return {
      peerId: p.peerId,
      deviceName: p.deviceName || i18nT('whiteboard.collab.peerFallback'),
      deviceKind: p.deviceKind || 'web',
      color: p.color || '#34D399',
      status: p.status || 'viewing',
      x: typeof meta['x'] === 'number' ? (meta['x'] as number) : null,
      y: typeof meta['y'] === 'number' ? (meta['y'] as number) : null,
      tool: typeof meta['tool'] === 'string' ? (meta['tool'] as string) : undefined,
      selectedIds: Array.isArray(meta['selectedIds']) ? (meta['selectedIds'] as string[]) : undefined,
    };
  });
}

@Injectable()
export class WhiteboardCollabService implements OnDestroy {
  // ---- Board Index Room (`board:_index`) ----
  private indexSession: CollabSession | null = null;
  private yIndexEvents: Y.Map<BoardIndexEvent> | null = null;
  private indexStarted = false;
  private indexReady = false;
  private indexPendingQueue: BoardIndexEvent[] = [];
  private indexApplyChain: Promise<void> = Promise.resolve();
  private onRemoteIndexCallback: ((deletedBoardId: string | null) => void) | null = null;

  // ---- Active Board Room (`board:{boardId}`) ----
  private boardSession: CollabSession | null = null;
  private boardJoinSeq = 0;
  private activeBoardId = '';
  private boardReady = false;
  private boardReadyOnce = false;
  private boardSynced = false;
  private applyingRemote = false;
  private localDirtyBeforeReady = false;
  private pendingLocalDeletions: PendingDeletionSets = emptyDeletionSets();
  private latestLocalUpdatedAt = 0;
  private boardUnobserveFns: Array<() => void> = [];
  private syncThrottleTimer: any = null;
  private lastCursorSentAt = 0;
  private latestLocalDoc: WhiteboardDoc | null = null;
  private latestLocalTitle = '';
  private uploadingAssetIds = new Set<string>();
  private downloadingAssetIds = new Set<string>();

  constructor(
    private collabManager: CollabManagerService,
    private api: WhiteboardApi,
    private assetService: WhiteboardAssetService,
    private zone: NgZone,
  ) {}

  // ==================== INDEX ROOM (`board:_index`) ====================

  public async startIndex(onRemoteChanged: (deletedBoardId: string | null) => void): Promise<void> {
    this.onRemoteIndexCallback = onRemoteChanged;
    if (this.indexStarted) return;
    this.indexStarted = true;

    const session = await this.collabManager.openSession({
      module: 'board',
      entityId: '_index',
      onReady: (doc, hasRemoteState) => {
        if (!this.indexStarted) return;
        this.indexReady = true;
        this.yIndexEvents = doc.getMap<BoardIndexEvent>('events');
        this.yIndexEvents.observe(this.onYIndexChange);

        if (this.indexPendingQueue.length > 0) {
          const queued = this.indexPendingQueue.splice(0, this.indexPendingQueue.length);
          doc.transact(() => {
            for (const ev of queued) {
              this.yIndexEvents!.set(ev.id, ev);
            }
          }, 'local-wb-index');
        }

        if (hasRemoteState) {
          const snap: BoardIndexEvent[] = [];
          const now = Date.now();
          this.yIndexEvents.forEach((ev) => {
            if (ev && ev.id && now - Number(ev.ts || ev.updated_at || 0) <= MAX_INIT_EVENT_AGE_MS) {
              snap.push(ev);
            }
          });
          if (snap.length > 0) {
            this.enqueueIndexApply(snap);
          }
        }
      },
    });

    if (!this.indexStarted) {
      session?.destroy();
      return;
    }
    this.indexSession = session;
  }

  public stopIndex(): void {
    this.indexStarted = false;
    this.indexReady = false;
    this.yIndexEvents?.unobserve(this.onYIndexChange);
    this.yIndexEvents = null;
    this.indexSession?.destroy();
    this.indexSession = null;
    this.indexPendingQueue = [];
    this.onRemoteIndexCallback = null;
  }

  public publishIndexEvent(ev: BoardIndexEvent): void {
    if (!ev?.id) return;
    if (this.indexReady && this.yIndexEvents && this.indexSession) {
      this.indexSession.doc.transact(() => {
        this.yIndexEvents!.set(ev.id, ev);
      }, 'local-wb-index');
    } else if (this.indexStarted) {
      this.indexPendingQueue.push(ev);
      if (this.indexPendingQueue.length > 50) this.indexPendingQueue.shift();
    }
  }

  private onYIndexChange = (event: Y.YMapEvent<BoardIndexEvent>): void => {
    if (!this.indexStarted || event.transaction.origin === 'local-wb-index' || !this.yIndexEvents) {
      return;
    }
    const list: BoardIndexEvent[] = [];
    event.changes.keys.forEach((change, key) => {
      if (change.action === 'add' || change.action === 'update') {
        const val = this.yIndexEvents?.get(key);
        if (val && val.id) list.push(val);
      }
    });
    if (list.length > 0) {
      this.enqueueIndexApply(list);
    }
  };

  private enqueueIndexApply(events: BoardIndexEvent[]): void {
    this.indexApplyChain = this.indexApplyChain
      .then(() => this.applyRemoteIndexEvents(events))
      .catch(() => {});
  }

  private async applyRemoteIndexEvents(events: BoardIndexEvent[]): Promise<void> {
    if (!this.indexStarted || events.length === 0) return;
    let changed = false;
    let deletedBoardId: string | null = null;

    for (const ev of events) {
      const id = String(ev?.id || '').trim();
      if (!id) continue;
      const evTs = Number(ev.updated_at || ev.ts || Date.now());
      try {
        if (ev.op === 'delete') {
          if (id === QUICK_STICKY_BOARD_ID) continue;
          const deleted = await this.api.applyCollabDelete(id, evTs);
          if (deleted) {
            changed = true;
            if (this.activeBoardId === id) deletedBoardId = id;
          }
          continue;
        }
        const isViewingLive = this.activeBoardId === id && this.boardSynced;
        const applied = await this.api.applyCollabUpsert({
          id,
          title: ev.title,
          kind: ev.kind,
          pinned: typeof ev.pinned === 'boolean' ? ev.pinned : undefined,
          node_count: typeof ev.node_count === 'number' ? ev.node_count : undefined,
          thumbnail: typeof ev.thumbnail === 'string' && ev.thumbnail.startsWith('data:image/') ? ev.thumbnail : undefined,
          viewport_json: ev.viewport_json,
          doc_json: !isViewingLive && typeof ev.doc_json === 'string' ? ev.doc_json : undefined,
          created_at: ev.created_at,
          updated_at: evTs,
        });
        if (applied) changed = true;
      } catch {
        // Ignore non-Tauri preview or transient SQLite lock
      }
    }

    if (changed && this.onRemoteIndexCallback) {
      const cb = this.onRemoteIndexCallback;
      this.zone.run(() => cb(deletedBoardId));
    }
  }

  // ==================== ACTIVE BOARD ROOM (`board:{boardId}`) ====================

  public async joinBoard(
    boardId: string,
    initialDoc: WhiteboardDoc,
    initialTitle: string,
    callbacks: BoardRoomCallbacks,
    initialUpdatedAt = 0,
  ): Promise<void> {
    this.leaveBoard();
    if (!boardId) return;

    const token = ++this.boardJoinSeq;
    this.activeBoardId = boardId;
    this.latestLocalDoc = initialDoc;
    this.latestLocalTitle = initialTitle;
    this.latestLocalUpdatedAt = initialUpdatedAt || 0;
    this.localDirtyBeforeReady = false;
    this.boardReadyOnce = false;
    this.pendingLocalDeletions = emptyDeletionSets();
    let readyFiredBeforeAssign = false;

    const session = await this.collabManager.openSession({
      module: 'board',
      entityId: boardId,
      onSeedEmpty: (seedDoc) => {
        seedWhiteboardYDoc(seedDoc, this.latestLocalDoc || initialDoc, this.latestLocalTitle || initialTitle);
        if (this.latestLocalUpdatedAt > 0) {
          seedDoc.getMap<unknown>('meta').set('updatedAt', this.latestLocalUpdatedAt);
        }
      },
      onReady: (doc, hasRemoteState) => {
        if (token !== this.boardJoinSeq || this.activeBoardId !== boardId) return;
        this.boardReady = true;
        this.boardSynced = true;
        this.zone.run(() => callbacks.onSyncedChange?.(true));

        // On WebSocket RECONNECT, observers are already bound and Yjs Doc already holds our live edits/deletes.
        // Never re-run mergeLocalIntoYDoc or stack duplicate observers on reconnect!
        if (this.boardReadyOnce) {
          if (this.localDirtyBeforeReady && this.latestLocalDoc) {
            this.localDirtyBeforeReady = false;
            this.pendingLocalDeletions = emptyDeletionSets();
            syncWhiteboardDocToYDoc(doc, this.latestLocalDoc, this.latestLocalTitle, 'local-wb', this.latestLocalUpdatedAt);
          }
          return;
        }
        this.boardReadyOnce = true;

        if (hasRemoteState) {
          if (this.latestLocalDoc) {
            const remoteUpdatedAt = Number(doc.getMap<unknown>('meta').get('updatedAt') || 0);
            const peerCount = this.boardSession?.peerCount ?? 1;
            const localIsNewerSolo =
              peerCount <= 1 &&
              this.latestLocalUpdatedAt > 0 &&
              remoteUpdatedAt > 0 &&
              this.latestLocalUpdatedAt > remoteUpdatedAt + 500;
            if (localIsNewerSolo) {
              // Solo user edited/undid offline while DO held an older state: sync authoritatively so deleted strokes never resurrect!
              syncWhiteboardDocToYDoc(
                doc,
                this.latestLocalDoc,
                this.latestLocalTitle,
                'local-wb',
                this.latestLocalUpdatedAt,
              );
            } else {
              // Preserve local items not yet in room AND explicitly delete any IDs undone/erased locally before ready!
              mergeLocalIntoYDoc(
                doc,
                this.latestLocalDoc,
                this.latestLocalTitle,
                this.localDirtyBeforeReady,
                'local-wb',
                this.pendingLocalDeletions,
                this.latestLocalUpdatedAt || Date.now(),
              );
            }
          }
          this.localDirtyBeforeReady = false;
          this.pendingLocalDeletions = emptyDeletionSets();
          this.applyRemoteDoc(doc, callbacks);
        } else if (this.latestLocalDoc) {
          this.localDirtyBeforeReady = false;
          this.pendingLocalDeletions = emptyDeletionSets();
          syncWhiteboardDocToYDoc(
            doc,
            this.latestLocalDoc,
            this.latestLocalTitle,
            'local-wb',
            this.latestLocalUpdatedAt || Date.now(),
          );
        }

        if (this.boardSession) {
          this.boardSession.updateAwareness({
            status: 'viewing',
            line: 0,
            column: 0,
            meta: { tool: 'select', selectedIds: [] },
          });
        } else {
          readyFiredBeforeAssign = true;
        }

        const onRemoteMapChange = (ev: Y.YMapEvent<unknown>) => {
          if (token !== this.boardJoinSeq || this.activeBoardId !== boardId) return;
          if (ev.transaction.origin === 'local-wb' || ev.transaction.origin === 'seed-init') return;
          this.applyRemoteDoc(doc, callbacks);
        };
        const maps: Y.Map<unknown>[] = [
          doc.getMap('nodes'),
          doc.getMap('edges'),
          doc.getMap('strokes'),
          doc.getMap('meta'),
        ];
        for (const m of maps) {
          m.observe(onRemoteMapChange);
          this.boardUnobserveFns.push(() => m.unobserve(onRemoteMapChange));
        }

        // Real-time encrypted asset metadata channel (`assets` Y.Map):
        // Desktop -> Web instant R2 upload & Web -> Desktop instant R2 download
        const yAssets = doc.getMap<string>('assets');
        const onAssetsChange = (ev: Y.YMapEvent<string>) => {
          if (token !== this.boardJoinSeq || this.activeBoardId !== boardId) return;
          if (ev.transaction.origin === 'local-wb-asset') return;
          this.handleRemoteAssetsMap(yAssets, token);
        };
        yAssets.observe(onAssetsChange);
        this.boardUnobserveFns.push(() => yAssets.unobserve(onAssetsChange));

        // Process any remote assets already announced + push any local un-uploaded assets
        this.handleRemoteAssetsMap(yAssets, token);
        if (this.latestLocalDoc) {
          this.ensureLocalAssetsSynced(this.latestLocalDoc, doc, token);
        }
      },
      onStatusChange: (st) => {
        if (token !== this.boardJoinSeq || this.activeBoardId !== boardId) return;
        this.boardSynced = Boolean(st?.synced);
        this.zone.run(() => callbacks.onSyncedChange?.(this.boardSynced));
      },
      onPeersChange: (peers) => {
        if (token !== this.boardJoinSeq || this.activeBoardId !== boardId) return;
        const views = toPeerViews(peers);
        this.zone.run(() => callbacks.onPeersChange(views));
      },
    });

    if (token !== this.boardJoinSeq || this.activeBoardId !== boardId) {
      session?.destroy();
      return;
    }
    this.boardSession = session;
    if (readyFiredBeforeAssign && session) {
      session.updateAwareness({
        status: 'viewing',
        line: 0,
        column: 0,
        meta: { tool: 'select', selectedIds: [] },
      });
    }
  }

  public leaveBoard(): void {
    // Flush any pending throttled local doc/undo sync BEFORE tearing down the session!
    if (this.syncThrottleTimer) {
      clearTimeout(this.syncThrottleTimer);
      this.syncThrottleTimer = null;
      if (this.boardReady && this.boardSession && !this.applyingRemote && this.latestLocalDoc) {
        try {
          syncWhiteboardDocToYDoc(
            this.boardSession.doc,
            this.latestLocalDoc,
            this.latestLocalTitle,
            'local-wb',
            this.latestLocalUpdatedAt || Date.now(),
          );
        } catch {}
      }
    }
    this.boardJoinSeq += 1;
    for (const fn of this.boardUnobserveFns) {
      try { fn(); } catch {}
    }
    this.boardUnobserveFns = [];
    if (this.boardSession) {
      try { this.boardSession.destroy(); } catch {}
      this.boardSession = null;
    }
    this.activeBoardId = '';
    this.boardReady = false;
    this.boardReadyOnce = false;
    this.boardSynced = false;
    this.applyingRemote = false;
    this.localDirtyBeforeReady = false;
    this.pendingLocalDeletions = emptyDeletionSets();
    this.latestLocalUpdatedAt = 0;
    this.latestLocalDoc = null;
    this.latestLocalTitle = '';
  }

  public hasActiveSession(boardId: string): boolean {
    return Boolean(boardId && this.activeBoardId === boardId && (this.boardSession || this.boardJoinSeq > 0));
  }

  private trackPendingDeletions(prev: WhiteboardDoc | null, next: WhiteboardDoc): void {
    if (!prev) return;
    const track = <T extends { id: string }>(
      prevList: T[] | undefined,
      nextList: T[] | undefined,
      set: Set<string>,
    ) => {
      const nextIds = new Set((nextList || []).map((x) => x.id));
      for (const it of prevList || []) {
        if (it?.id && !nextIds.has(it.id)) set.add(it.id);
      }
      for (const id of nextIds) set.delete(id);
    };
    track(prev.nodes, next.nodes, this.pendingLocalDeletions.nodes);
    track(prev.edges, next.edges, this.pendingLocalDeletions.edges);
    track(prev.strokes, next.strokes, this.pendingLocalDeletions.strokes);
  }

  public pushLocalDoc(doc: WhiteboardDoc, title: string, immediate = false): void {
    const prevDoc = this.latestLocalDoc;
    this.latestLocalDoc = doc;
    this.latestLocalTitle = title;
    this.latestLocalUpdatedAt = Date.now();
    if (this.applyingRemote) return;
    if (!this.boardReady || !this.boardSession) {
      this.localDirtyBeforeReady = true;
      this.trackPendingDeletions(prevDoc, doc);
      return;
    }

    const run = () => {
      this.syncThrottleTimer = null;
      if (!this.boardReady || !this.boardSession || this.applyingRemote || !this.latestLocalDoc) return;
      syncWhiteboardDocToYDoc(
        this.boardSession.doc,
        this.latestLocalDoc,
        this.latestLocalTitle,
        'local-wb',
        this.latestLocalUpdatedAt || Date.now(),
      );
      this.ensureLocalAssetsSynced(this.latestLocalDoc, this.boardSession.doc, this.boardJoinSeq);
    };

    if (immediate) {
      if (this.syncThrottleTimer) {
        clearTimeout(this.syncThrottleTimer);
        this.syncThrottleTimer = null;
      }
      run();
    } else if (!this.syncThrottleTimer) {
      this.syncThrottleTimer = setTimeout(run, 70);
    }
  }

  public sendCursor(
    wx: number,
    wy: number,
    isEditing: boolean,
    tool: string,
    selectedIds: string[],
  ): void {
    if (!this.boardSession || !this.boardSynced) return;
    const now = Date.now();
    if (now - this.lastCursorSentAt < 65) return;
    this.lastCursorSentAt = now;
    this.boardSession.updateAwareness({
      status: isEditing ? 'typing' : 'viewing',
      line: 0,
      column: 0,
      meta: {
        x: Math.round(wx),
        y: Math.round(wy),
        tool,
        selectedIds: selectedIds.slice(0, 8),
      },
    });
  }

  public isSynced(): boolean {
    return this.boardSynced;
  }

  private extractDocAssetIds(doc: WhiteboardDoc): string[] {
    const ids = new Set<string>();
    for (const n of doc.nodes || []) {
      const d = (n?.data || {}) as Record<string, any>;
      if (n.type === 'image' && typeof d['assetId'] === 'string' && d['assetId'].trim()) {
        ids.add(d['assetId'].trim());
      }
      if (n.type === 'sticky') {
        if (Array.isArray(d['attachments'])) {
          for (const a of d['attachments']) {
            if (typeof a?.assetId === 'string' && a.assetId.trim()) ids.add(a.assetId.trim());
          }
        }
        if (Array.isArray(d['voiceClips'])) {
          for (const v of d['voiceClips']) {
            if (typeof v?.assetId === 'string' && v.assetId.trim()) ids.add(v.assetId.trim());
          }
        }
      }
    }
    return Array.from(ids);
  }

  private ensureLocalAssetsSynced(doc: WhiteboardDoc, yDoc: Y.Doc, token: number): void {
    const assetIds = this.extractDocAssetIds(doc);
    if (assetIds.length === 0) return;
    const yAssets = yDoc.getMap<string>('assets');

    for (const assetId of assetIds) {
      if (this.uploadingAssetIds.has(assetId)) continue;
      const existingRaw = yAssets.get(assetId);
      if (existingRaw) {
        try {
          const parsed = JSON.parse(existingRaw);
          if (parsed?.state === 'ready' && parsed?.sha256) continue;
          if (parsed?.state === 'uploading' && Date.now() - Number(parsed?.ts || 0) < 30_000) continue;
        } catch {}
      }

      this.uploadingAssetIds.add(assetId);
      // Immediately announce 'uploading' so Web/iPhone displays loading shimmer in ~50ms!
      yDoc.transact(() => {
        yAssets.set(assetId, JSON.stringify({ asset_id: assetId, state: 'uploading', ts: Date.now() }));
      }, 'local-wb-asset');

      void this.api
        .syncAssetNow(assetId)
        .then((meta) => {
          if (token !== this.boardJoinSeq || !this.boardSession || this.boardSession.doc !== yDoc) return;
          yDoc.transact(() => {
            yAssets.set(
              assetId,
              JSON.stringify({
                asset_id: meta.asset_id,
                sha256: meta.sha256,
                mime: meta.mime,
                size: meta.size,
                state: 'ready',
                ts: Date.now(),
              }),
            );
          }, 'local-wb-asset');
        })
        .catch((err) => {
          if (token !== this.boardJoinSeq || !this.boardSession || this.boardSession.doc !== yDoc) return;
          const msg = String(err || i18nT('whiteboard.collab.uploadFailed'));
          if (msg.includes('LOCAL_ASSET_MISSING')) {
            // Asset belongs to a remote peer; clear our temporary 'uploading' status without marking error
            const curRaw = yAssets.get(assetId);
            if (curRaw) {
              try {
                const cur = JSON.parse(curRaw);
                if (cur?.state === 'uploading' && !cur?.sha256) {
                  yDoc.transact(() => {
                    yAssets.delete(assetId);
                  }, 'local-wb-asset');
                }
              } catch {}
            }
            return;
          }
          yDoc.transact(() => {
            yAssets.set(
              assetId,
              JSON.stringify({
                asset_id: assetId,
                state: 'error',
                error: msg,
                ts: Date.now(),
              }),
            );
          }, 'local-wb-asset');
        })
        .finally(() => {
          this.uploadingAssetIds.delete(assetId);
        });
    }
  }

  private handleRemoteAssetsMap(yAssets: Y.Map<string>, token: number): void {
    yAssets.forEach((raw, key) => {
      if (typeof raw !== 'string') return;
      try {
        const meta = JSON.parse(raw);
        const assetId = String(meta?.asset_id || key || '').trim();
        if (!assetId) return;
        if (meta?.state === 'uploading') {
          this.zone.run(() => this.assetService.setSyncState(assetId, 'uploading'));
          return;
        }
        if (meta?.state === 'error') {
          this.zone.run(() => this.assetService.setSyncState(assetId, 'error'));
          return;
        }
        const sha256 = String(meta?.sha256 || '').trim().toLowerCase();
        if (!sha256 || meta?.state !== 'ready') return;
        if (this.downloadingAssetIds.has(assetId)) return;
        this.downloadingAssetIds.add(assetId);
        this.zone.run(() => this.assetService.setSyncState(assetId, 'downloading'));
        void this.api
          .downloadAssetNow(assetId, sha256)
          .then((downloaded) => {
            if (token !== this.boardJoinSeq) return;
            if (downloaded) {
              this.zone.run(() => this.assetService.notifyAssetReady(assetId));
            } else {
              this.zone.run(() => this.assetService.setSyncState(assetId, 'ready'));
            }
          })
          .catch(() => {
            if (token === this.boardJoinSeq) {
              this.zone.run(() => this.assetService.setSyncState(assetId, 'error'));
            }
          })
          .finally(() => {
            this.downloadingAssetIds.delete(assetId);
          });
      } catch {}
    });
  }

  private applyRemoteDoc(yDoc: Y.Doc, callbacks: BoardRoomCallbacks): void {
    if (!this.latestLocalDoc) return;
    const parsed = readWhiteboardDocFromYDoc(yDoc, this.latestLocalDoc);
    if (!parsed) return;
    const titleSame = !parsed.title || parsed.title === this.latestLocalTitle;
    if (titleSame && docsVisuallyEqual(this.latestLocalDoc, parsed.doc)) {
      return;
    }
    this.applyingRemote = true;
    try {
      this.latestLocalDoc = parsed.doc;
      if (parsed.title) this.latestLocalTitle = parsed.title;
      this.zone.run(() => callbacks.onRemoteDoc(parsed.doc, parsed.title));
    } finally {
      this.applyingRemote = false;
    }
  }

  public ngOnDestroy(): void {
    this.leaveBoard();
    this.stopIndex();
  }
}
