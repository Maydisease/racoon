import * as Y from 'yjs';
import {i18nT} from '../../i18n';
import {
  b64ToU8,
  COLLAB_FRAME_AWARENESS,
  COLLAB_FRAME_DOC_SNAPSHOT,
  COLLAB_FRAME_DOC_UPDATE,
  COLLAB_FRAME_SERVER_ACK,
  COLLAB_FRAME_SERVER_HELLO,
  COLLAB_FRAME_SERVER_PEER_LEFT,
  COLLAB_FRAME_SYNC_REQ,
  COLLAB_PROTOCOL_VERSION,
  CollabConnectionState,
  CollabKeyProvider,
  CollabPeerAwareness,
  CollabSessionOptions,
  CollabStatusSnapshot,
  pickPeerColor,
  randomPeerId,
  u8ToB64,
} from './collab-protocol';
import {
  decodeCollabControlFrame,
  decryptCollabFrame,
  encryptCollabFrame,
} from './collab-crypto';

const te = new TextEncoder();
const td = new TextDecoder();
const AWARENESS_STALE_MS = 22_000;
const AWARENESS_HEARTBEAT_MS = 7_000;
const COMPACT_EVERY_UPDATES = 50;

export interface CollabTransportBridge {
  join(roomId: string, peerId: string): Promise<void>;
  send(roomId: string, dataB64: string): Promise<void>;
  leave(roomId: string): Promise<void>;
}

/**
 * Deterministic seed helper: creates a Y.Doc with fixed `clientID = 1` so two devices
 * opening a brand-new room for an existing legacy document simultaneously produce identical
 * Yjs Item IDs and never duplicate content.
 */
export function createDeterministicSeedUpdate(initFn: (seedDoc: Y.Doc) => void): Uint8Array {
  const seedDoc = new Y.Doc();
  seedDoc.clientID = 1;
  initFn(seedDoc);
  const update = Y.encodeStateAsUpdate(seedDoc);
  seedDoc.destroy();
  return update;
}

export class CollabSession {
  public readonly doc: Y.Doc;
  public readonly roomId: string;
  public readonly peerId: string;
  public readonly deviceName: string;
  public readonly deviceKind: string;
  public readonly color: string;

  public state: CollabConnectionState = 'idle';
  public connected = false;
  public synced = false;
  public peerCount = 1;

  private destroyed = false;
  private updatesSinceCompact = 0;
  private peers = new Map<string, CollabPeerAwareness>();
  private outgoingQueue: string[] = [];
  private localAwareness: CollabPeerAwareness | null = null;
  private pendingAwareness: CollabPeerAwareness | null = null;
  private lastAwarenessSentAt = 0;
  private awarenessTimer: ReturnType<typeof setTimeout> | null = null;
  private awarenessPruneTimer: ReturnType<typeof setInterval> | null = null;
  private awarenessHeartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private persistTimer: ReturnType<typeof setTimeout> | null = null;
  private compactTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly keyProvider: CollabKeyProvider;

  constructor(
    roomId: string,
    private readonly transport: CollabTransportBridge,
    private readonly opts: CollabSessionOptions,
    deviceName: string,
    deviceKind: string,
    defaultKeyProvider: CollabKeyProvider,
  ) {
    this.roomId = roomId;
    this.deviceName = deviceName || i18nT('presence.macDesktop');
    this.deviceKind = deviceKind || 'desktop';
    this.peerId = randomPeerId(this.deviceKind);
    this.color = pickPeerColor(`${this.deviceName}:${this.deviceKind}`);
    this.keyProvider = opts.keyProvider || defaultKeyProvider;
    this.doc = new Y.Doc();

    this.doc.on('update', this.handleLocalDocUpdate);
    this.awarenessPruneTimer = setInterval(() => this.pruneStalePeers(), 4000);
    this.awarenessHeartbeatTimer = setInterval(() => {
      if (!this.destroyed && this.connected && this.synced && this.localAwareness) {
        void this.broadcastAwarenessNow({ ...this.localAwareness, ts: Date.now() });
      }
    }, AWARENESS_HEARTBEAT_MS);
  }

  public async start(): Promise<void> {
    if (this.destroyed) return;
    this.setState('connecting');
    try {
      await this.transport.join(this.roomId, this.peerId);
    } catch (err) {
      if (!this.destroyed) {
        this.setState('closed', String(err || i18nT('presence.collabJoinFailed')));
      }
    }
  }

  public handleTransportState(nextState: string, error?: string | null): void {
    if (this.destroyed) return;
    if (nextState === 'connected') {
      this.connected = true;
      this.setState(this.synced ? 'synced' : 'connected');
    } else if (nextState === 'reconnecting') {
      this.connected = false;
      this.setState('reconnecting', error || undefined);
    } else if (nextState === 'closed') {
      this.connected = false;
      this.setState('closed', error || undefined);
    } else if (nextState === 'connecting') {
      this.setState('connecting');
    }
  }

  public async handleIncomingFrame(dataB64: string): Promise<void> {
    if (this.destroyed) return;
    let u8: Uint8Array;
    try {
      u8 = b64ToU8(dataB64);
    } catch {
      return;
    }
    if (u8.byteLength < 2 || u8[0] !== COLLAB_PROTOCOL_VERSION) return;

    const ctrl = decodeCollabControlFrame(u8);
    if (ctrl) {
      await this.handleControlFrame(ctrl.frameType, ctrl.data);
      return;
    }

    const key = await this.keyProvider();
    if (!key || this.destroyed) return;
    let decoded: { frameType: number; plaintext: Uint8Array };
    try {
      decoded = await decryptCollabFrame(key, this.roomId, u8);
    } catch {
      return;
    }

    if (decoded.frameType === COLLAB_FRAME_DOC_UPDATE || decoded.frameType === COLLAB_FRAME_DOC_SNAPSHOT) {
      try {
        Y.applyUpdate(this.doc, decoded.plaintext, 'remote');
        this.opts.onRemoteUpdate?.(decoded.plaintext);
        this.schedulePersist();
      } catch {}
    } else if (decoded.frameType === COLLAB_FRAME_AWARENESS) {
      try {
        const info = JSON.parse(td.decode(decoded.plaintext)) as CollabPeerAwareness & { leaving?: boolean };
        if (info && info.peerId && info.peerId !== this.peerId) {
          const isNewPeer = !this.peers.has(info.peerId);
          if (info.leaving) {
            this.peers.delete(info.peerId);
          } else {
            this.peers.set(info.peerId, { ...info, receivedAt: Date.now() });
            // Immediately announce ourselves back so newly joined peers see our state without waiting
            if (isNewPeer && this.localAwareness && this.connected) {
              void this.broadcastAwarenessNow({ ...this.localAwareness, ts: Date.now() });
            }
          }
          this.emitPeers();
        }
      } catch {}
    } else if (decoded.frameType === COLLAB_FRAME_SYNC_REQ) {
      try {
        const diff = Y.encodeStateAsUpdate(this.doc, decoded.plaintext);
        if (diff.byteLength > 2) {
          void this.sendEncrypted(COLLAB_FRAME_DOC_UPDATE, diff);
        }
        // Always re-broadcast our presence when a peer sends SYNC_REQ (new join or reconnect)
        if (this.localAwareness && this.connected) {
          void this.broadcastAwarenessNow({ ...this.localAwareness, ts: Date.now() });
        }
      } catch {}
    }
  }

  public updateAwareness(partial: Partial<CollabPeerAwareness>): void {
    if (this.destroyed) return;
    const payload: CollabPeerAwareness = {
      peerId: this.peerId,
      deviceName: this.deviceName,
      deviceKind: this.deviceKind,
      color: this.color,
      status: partial.status || 'viewing',
      line: Number(partial.line || 1),
      column: Number(partial.column || 1),
      cursorRel: partial.cursorRel || '',
      anchorRel: partial.anchorRel || '',
      meta: partial.meta,
      ts: Date.now(),
    };
    this.localAwareness = payload;
    this.pendingAwareness = payload;

    const elapsed = Date.now() - this.lastAwarenessSentAt;
    if (elapsed >= 90) {
      if (this.awarenessTimer) {
        clearTimeout(this.awarenessTimer);
        this.awarenessTimer = null;
      }
      this.pendingAwareness = null;
      void this.broadcastAwarenessNow(payload);
    } else if (!this.awarenessTimer) {
      this.awarenessTimer = setTimeout(() => {
        this.awarenessTimer = null;
        const next = this.pendingAwareness;
        this.pendingAwareness = null;
        if (next) void this.broadcastAwarenessNow(next);
      }, 95 - elapsed);
    }
  }

  public getPeers(): CollabPeerAwareness[] {
    return Array.from(this.peers.values());
  }

  public destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    if (this.awarenessTimer) clearTimeout(this.awarenessTimer);
    if (this.awarenessPruneTimer) clearInterval(this.awarenessPruneTimer);
    if (this.awarenessHeartbeatTimer) clearInterval(this.awarenessHeartbeatTimer);
    if (this.persistTimer) clearTimeout(this.persistTimer);
    if (this.compactTimer) clearTimeout(this.compactTimer);
    this.doc.off('update', this.handleLocalDocUpdate);
    this.doc.destroy();
    this.peers.clear();
    void this.transport.leave(this.roomId);
  }

  private handleLocalDocUpdate = (update: Uint8Array, origin: any): void => {
    if (this.destroyed) return;
    if (origin === 'remote' || origin === 'remote-init' || origin === 'seed-init') return;
    void this.sendEncrypted(COLLAB_FRAME_DOC_UPDATE, update);
    this.updatesSinceCompact += 1;
    this.schedulePersist();
    if (this.updatesSinceCompact >= COMPACT_EVERY_UPDATES) {
      this.sendCompactedSnapshot();
    } else {
      this.scheduleCompact();
    }
  };

  private async handleControlFrame(frameType: number, data: Record<string, any>): Promise<void> {
    if (frameType === COLLAB_FRAME_SERVER_HELLO) {
      this.connected = true;
      this.peerCount = Math.max(1, Number(data['peer_count'] || 1));
      const key = await this.keyProvider();
      if (!key || this.destroyed) return;

      let appliedRemote = false;
      const applyEncryptedB64 = async (b64: string | null | undefined) => {
        if (!b64) return;
        try {
          const raw = b64ToU8(b64);
          const dec = await decryptCollabFrame(key, this.roomId, raw);
          if (dec.frameType === COLLAB_FRAME_DOC_UPDATE || dec.frameType === COLLAB_FRAME_DOC_SNAPSHOT) {
            Y.applyUpdate(this.doc, dec.plaintext, 'remote-init');
            appliedRemote = true;
          }
        } catch {}
      };

      await applyEncryptedB64(data['snapshot_b64']);
      const updates: string[] = Array.isArray(data['updates_b64']) ? data['updates_b64'] : [];
      for (const uB64 of updates) {
        await applyEncryptedB64(uB64);
      }

      if (!appliedRemote && this.opts.onSeedEmpty) {
        const seedUpdate = createDeterministicSeedUpdate((seedDoc) => this.opts.onSeedEmpty!(seedDoc));
        Y.applyUpdate(this.doc, seedUpdate, 'seed-init');
        void this.sendEncrypted(COLLAB_FRAME_DOC_SNAPSHOT, seedUpdate);
      }

      this.synced = true;
      await this.flushOutgoingQueue();

      const sv = Y.encodeStateVector(this.doc);
      void this.sendEncrypted(COLLAB_FRAME_SYNC_REQ, sv);
      if (this.localAwareness) {
        void this.broadcastAwarenessNow(this.localAwareness);
      }

      this.setState('synced');
      this.opts.onReady?.(this.doc, appliedRemote);
    } else if (frameType === COLLAB_FRAME_SERVER_PEER_LEFT) {
      this.peerCount = Math.max(1, Number(data['peer_count'] || 1));
      const leftId = String(data['peer_id'] || '');
      if (leftId && this.peers.delete(leftId)) {
        this.emitPeers();
      }
      this.setState(this.synced ? 'synced' : this.state);
    } else if (frameType === COLLAB_FRAME_SERVER_ACK) {
      if (typeof data['peer_count'] === 'number') {
        this.peerCount = Math.max(1, data['peer_count']);
      }
    }
  }

  private async sendEncrypted(frameType: number, plaintext: Uint8Array): Promise<void> {
    if (this.destroyed) return;
    try {
      const key = await this.keyProvider();
      if (!key || this.destroyed) return;
      const frame = await encryptCollabFrame(key, this.roomId, frameType, plaintext);
      const b64 = u8ToB64(frame);
      if (this.connected) {
        await this.transport.send(this.roomId, b64);
      } else if (frameType === COLLAB_FRAME_DOC_UPDATE) {
        this.outgoingQueue.push(b64);
        if (this.outgoingQueue.length > 200) this.outgoingQueue.shift();
      }
    } catch {}
  }

  private async flushOutgoingQueue(): Promise<void> {
    while (this.connected && this.outgoingQueue.length > 0) {
      const b64 = this.outgoingQueue.shift()!;
      try {
        await this.transport.send(this.roomId, b64);
      } catch {
        break;
      }
    }
  }

  private async broadcastAwarenessNow(payload: CollabPeerAwareness): Promise<void> {
    if (this.destroyed || !this.connected) return;
    this.lastAwarenessSentAt = Date.now();
    await this.sendEncrypted(COLLAB_FRAME_AWARENESS, te.encode(JSON.stringify(payload)));
  }

  private pruneStalePeers(): void {
    const now = Date.now();
    let changed = false;
    for (const [id, info] of this.peers.entries()) {
      if (now - Number(info.receivedAt || 0) > AWARENESS_STALE_MS) {
        this.peers.delete(id);
        changed = true;
      }
    }
    if (changed) this.emitPeers();
  }

  private emitPeers(): void {
    this.opts.onPeersChange?.(Array.from(this.peers.values()));
  }

  private scheduleCompact(): void {
    if (this.compactTimer) clearTimeout(this.compactTimer);
    this.compactTimer = setTimeout(() => {
      if (this.updatesSinceCompact >= 12) {
        this.sendCompactedSnapshot();
      }
    }, 15_000);
  }

  private sendCompactedSnapshot(): void {
    if (this.destroyed || !this.connected) return;
    this.updatesSinceCompact = 0;
    if (this.compactTimer) {
      clearTimeout(this.compactTimer);
      this.compactTimer = null;
    }
    const snap = Y.encodeStateAsUpdate(this.doc);
    void this.sendEncrypted(COLLAB_FRAME_DOC_SNAPSHOT, snap);
  }

  private schedulePersist(): void {
    if (!this.opts.onPersistDebounced) return;
    if (this.persistTimer) clearTimeout(this.persistTimer);
    this.persistTimer = setTimeout(() => {
      if (!this.destroyed) {
        this.opts.onPersistDebounced?.(this.doc);
      }
    }, 1500);
  }

  private setState(next: CollabConnectionState, error?: string): void {
    this.state = next;
    const snap: CollabStatusSnapshot = {
      roomId: this.roomId,
      state: next,
      connected: this.connected,
      synced: this.synced,
      peerCount: this.peerCount,
      error,
    };
    this.opts.onStatusChange?.(snap);
  }
}
