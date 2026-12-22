// Racoon Collab Framework (RCF v1) — Generic Zero-Knowledge E2EE Collaboration Core for Web/PWA
// Module-agnostic: shared by Note, Whiteboard, Bookmark, Vault, and any future `<module>:<entityId>` room.
// Depends on window.Y (bundled yjs.bundle.js) and browser WebCrypto API.
(function (global) {
  'use strict';
  const _t = (k, p) => (window.RacoonI18n ? window.RacoonI18n.t(k, p) : k);

  const PROTOCOL_VERSION = 0x01;
  const FRAME_DOC_UPDATE = 0x01;
  const FRAME_DOC_SNAPSHOT = 0x02;
  const FRAME_AWARENESS = 0x03;
  const FRAME_SYNC_REQ = 0x04;
  const FRAME_SERVER_HELLO = 0x10;
  const FRAME_SERVER_PEER_LEFT = 0x11;
  const FRAME_SERVER_ACK = 0x12;

  const PEER_COLORS = ['#34D399', '#38BDF8', '#A78BFA', '#FBBF24', '#FB7185', '#2DD4BF'];
  const AWARENESS_STALE_MS = 22000;
  const AWARENESS_HEARTBEAT_MS = 7000;
  const COMPACT_EVERY_UPDATES = 50;

  const te = new TextEncoder();
  const td = new TextDecoder();

  function u8ToB64(bytes) {
    let bin = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(bin);
  }

  function b64ToU8(b64) {
    const bin = atob(String(b64 || ''));
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function pickPeerColor(seed) {
    let h = 2166136261;
    const s = String(seed || 'peer');
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return PEER_COLORS[Math.abs(h) % PEER_COLORS.length];
  }

  function randomPeerId(prefix) {
    const b = new Uint8Array(8);
    crypto.getRandomValues(b);
    const hex = Array.from(b).map((x) => x.toString(16).padStart(2, '0')).join('');
    return `${prefix || 'web'}-${hex}`;
  }

  async function deriveCollabKey(smkBytes, saltBytes) {
    const baseKey = await crypto.subtle.importKey('raw', smkBytes, 'HKDF', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits(
      { name: 'HKDF', hash: 'SHA-256', salt: saltBytes, info: te.encode('racoon-collab-v1') },
      baseKey,
      256
    );
    return crypto.subtle.importKey('raw', bits, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
  }

  async function importRawAesKey(rawBytes) {
    return crypto.subtle.importKey('raw', rawBytes, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
  }

  async function encryptFrame(cryptoKey, roomId, frameType, plaintextBytes) {
    const nonce = new Uint8Array(12);
    crypto.getRandomValues(nonce);
    const aad = te.encode(`racoon-collab:v1:${roomId}:${frameType}`);
    const ctBuf = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: nonce, additionalData: aad },
      cryptoKey,
      plaintextBytes
    );
    const ct = new Uint8Array(ctBuf);
    const out = new Uint8Array(2 + 12 + ct.length);
    out[0] = PROTOCOL_VERSION;
    out[1] = frameType;
    out.set(nonce, 2);
    out.set(ct, 14);
    return out;
  }

  async function decryptFrame(cryptoKey, roomId, frameBytes) {
    const u8 = frameBytes instanceof Uint8Array ? frameBytes : new Uint8Array(frameBytes);
    if (u8.byteLength < 2 + 12 + 16) throw new Error('Collab frame too short');
    if (u8[0] !== PROTOCOL_VERSION) throw new Error('Unsupported collab protocol version');
    const frameType = u8[1];
    const nonce = u8.subarray(2, 14);
    const ct = u8.subarray(14);
    const aad = te.encode(`racoon-collab:v1:${roomId}:${frameType}`);
    const ptBuf = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: nonce, additionalData: aad },
      cryptoKey,
      ct
    );
    return { frameType, plaintext: new Uint8Array(ptBuf) };
  }

  function decodeControlFrame(frameBytes) {
    const u8 = frameBytes instanceof Uint8Array ? frameBytes : new Uint8Array(frameBytes);
    if (u8.byteLength < 3 || u8[0] !== PROTOCOL_VERSION) return null;
    const frameType = u8[1];
    if (frameType < 0x10) return null;
    try {
      const data = JSON.parse(td.decode(u8.subarray(2)));
      return { frameType, data };
    } catch {
      return null;
    }
  }

  /**
   * Deterministic seed helper: uses fixed clientID = 1 so two clients simultaneously
   * opening a brand-new room for the same legacy document produce identical Yjs Item IDs
   * and NEVER duplicate content.
   */
  function createDeterministicSeedUpdate(initFn) {
    const Y = global.Y;
    if (!Y) throw new Error('Yjs bundle not loaded');
    const seedDoc = new Y.Doc();
    seedDoc.clientID = 1;
    initFn(seedDoc);
    const update = Y.encodeStateAsUpdate(seedDoc);
    seedDoc.destroy();
    return update;
  }

  class CollabSession {
    constructor(opts) {
      const Y = global.Y;
      if (!Y) throw new Error('Yjs bundle not loaded');
      this.Y = Y;
      this.roomId = opts.roomId;
      this.authProof = opts.authProof;
      this.getCryptoKey = opts.getCryptoKey; // () => Promise<CryptoKey>
      this.deviceName = opts.deviceName || _t('common.webClient');
      this.deviceKind = opts.deviceKind || 'web';
      this.peerId = opts.peerId || randomPeerId(this.deviceKind);
      this.color = opts.color || pickPeerColor(this.deviceName + ':' + this.deviceKind);
      this.onSeedEmpty = opts.onSeedEmpty || null;
      this.onReady = opts.onReady || null;
      this.onStatusChange = opts.onStatusChange || null;
      this.onPeersChange = opts.onPeersChange || null;
      this.onRemoteUpdate = opts.onRemoteUpdate || null;
      this.onPersistDebounced = opts.onPersistDebounced || null;

      this.doc = new Y.Doc();
      this.ws = null;
      this.destroyed = false;
      this.connected = false;
      this.synced = false;
      this.peerCount = 1;
      this.updatesSinceCompact = 0;
      this.reconnectAttempts = 0;
      this.reconnectTimer = null;
      this.awarenessTimer = null;
      this.awarenessPruneTimer = null;
      this.persistTimer = null;
      this.compactTimer = null;
      this.pendingAwareness = null;
      this.lastAwarenessSentAt = 0;
      this.localAwarenessState = null;
      this.peers = new Map(); // peerId -> awareness object
      this.outgoingQueue = [];

      this._onDocUpdate = (update, origin) => {
        if (this.destroyed) return;
        if (origin === 'remote' || origin === 'remote-init' || origin === 'seed-init') return;
        this._sendEncrypted(FRAME_DOC_UPDATE, update);
        this.updatesSinceCompact += 1;
        this._schedulePersist();
        if (this.updatesSinceCompact >= COMPACT_EVERY_UPDATES) {
          this._sendCompactedSnapshot();
        } else {
          this._scheduleCompact();
        }
      };
      this.doc.on('update', this._onDocUpdate);

      this.awarenessPruneTimer = setInterval(() => this._pruneStalePeers(), 4000);
      this.awarenessHeartbeatTimer = setInterval(() => {
        if (!this.destroyed && this.connected && this.synced && this.localAwarenessState) {
          void this._broadcastAwarenessNow({ ...this.localAwarenessState, ts: Date.now() });
        }
      }, AWARENESS_HEARTBEAT_MS);

      this._hiddenAt = 0;
      this._lastMsgAt = Date.now();
      this._onVisChange = () => {
        if (this.destroyed) return;
        if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
          this._hiddenAt = Date.now();
        } else {
          const hiddenFor = this._hiddenAt ? Date.now() - this._hiddenAt : 0;
          this._hiddenAt = 0;
          // iOS Safari / standalone PWA freezes TCP sockets on background suspend without firing onclose immediately
          this.reconnectIfStale(hiddenFor >= 8000);
        }
      };
      this._onOnline = () => {
        if (!this.destroyed) this.reconnectIfStale(true);
      };
      if (typeof document !== 'undefined') {
        document.addEventListener('visibilitychange', this._onVisChange);
      }
      if (typeof window !== 'undefined') {
        window.addEventListener('online', this._onOnline);
      }
    }

    reconnectIfStale(force = false) {
      if (this.destroyed) return;
      const wsOpen = this.ws && this.ws.readyState === WebSocket.OPEN;
      if (!force && wsOpen && Date.now() - this._lastMsgAt < 25000) {
        if (this.connected && this.synced && this.localAwarenessState) {
          void this._broadcastAwarenessNow({ ...this.localAwarenessState, ts: Date.now() });
        }
        return;
      }
      clearTimeout(this.reconnectTimer);
      this.reconnectAttempts = 0;
      if (this.ws) {
        const old = this.ws;
        this.ws = null;
        this.connected = false;
        try { old.onclose = null; old.onerror = null; old.onmessage = null; old.close(); } catch {}
      }
      this._connect();
    }

    setDeviceName(name) {
      const clean = String(name || '').trim();
      if (!clean || clean === this.deviceName) return;
      this.deviceName = clean;
      if (this.localAwarenessState) {
        this.localAwarenessState = { ...this.localAwarenessState, deviceName: clean, ts: Date.now() };
        if (this.connected && this.synced) {
          void this._broadcastAwarenessNow(this.localAwarenessState);
        }
      }
    }

    start() {
      if (this.destroyed) return;
      this._connect();
    }

    _emitStatus(stateStr) {
      if (this.onStatusChange) {
        try {
          this.onStatusChange({
            state: stateStr,
            connected: this.connected,
            synced: this.synced,
            peerCount: this.peerCount,
            roomId: this.roomId,
          });
        } catch {}
      }
    }

    async _fetchCollabTicket() {
      const resp = await fetch('/api/collab/ticket', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.authProof}`,
        },
        body: JSON.stringify({ room_id: this.roomId }),
        cache: 'no-store',
      });
      if (!resp.ok) {
        throw new Error(`ticket HTTP ${resp.status}`);
      }
      const data = await resp.json();
      if (!data?.ticket) throw new Error('missing collab ticket');
      return String(data.ticket);
    }

    _buildWsUrl(ticket) {
      const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
      const encodedRoom = encodeURIComponent(this.roomId);
      const q = new URLSearchParams({
        ticket: String(ticket || ''),
        peer: this.peerId,
      });
      return `${proto}//${location.host}/api/collab/room/${encodedRoom}?${q.toString()}`;
    }

    async _connect() {
      if (this.destroyed) return;
      const gen = (this._connectGen = (this._connectGen || 0) + 1);
      this._emitStatus('connecting');
      let ticket;
      try {
        ticket = await this._fetchCollabTicket();
      } catch {
        if (!this.destroyed && this._connectGen === gen) {
          this._scheduleReconnect();
        }
        return;
      }
      if (this.destroyed || this._connectGen !== gen) return;
      let ws;
      try {
        ws = new WebSocket(this._buildWsUrl(ticket));
        ws.binaryType = 'arraybuffer';
      } catch {
        this._scheduleReconnect();
        return;
      }
      this.ws = ws;

      ws.onopen = () => {
        if (this.destroyed || this.ws !== ws) {
          try { ws.close(); } catch {}
          return;
        }
        this.connected = true;
        this._lastMsgAt = Date.now();
        this.reconnectAttempts = 0;
        this._emitStatus('connected');
      };

      ws.onmessage = (ev) => {
        if (this.destroyed || this.ws !== ws) return;
        this._lastMsgAt = Date.now();
        void this._handleIncoming(ev.data);
      };

      ws.onclose = () => {
        if (this.ws === ws) this.ws = null;
        this.connected = false;
        if (!this.destroyed) {
          this._emitStatus('reconnecting');
          this._scheduleReconnect();
        }
      };

      ws.onerror = () => {
        // onclose will follow and trigger backoff reconnect
      };
    }

    _scheduleReconnect() {
      if (this.destroyed) return;
      clearTimeout(this.reconnectTimer);
      const delay = Math.min(12000, 700 * Math.pow(1.6, Math.min(this.reconnectAttempts, 7)));
      this.reconnectAttempts += 1;
      this.reconnectTimer = setTimeout(() => this._connect(), delay);
    }

    async _sendEncrypted(frameType, plaintextBytes) {
      if (this.destroyed) return;
      try {
        const key = await this.getCryptoKey();
        if (!key || this.destroyed) return;
        const frame = await encryptFrame(key, this.roomId, frameType, plaintextBytes);
        if (this.ws && this.ws.readyState === WebSocket.OPEN) {
          this.ws.send(frame);
        } else if (frameType === FRAME_DOC_UPDATE) {
          this.outgoingQueue.push(frame);
          if (this.outgoingQueue.length > 200) this.outgoingQueue.shift();
        }
      } catch {}
    }

    _flushOutgoingQueue() {
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
      while (this.outgoingQueue.length > 0) {
        const frame = this.outgoingQueue.shift();
        try { this.ws.send(frame); } catch { break; }
      }
    }

    async _handleIncoming(rawData) {
      let u8;
      if (rawData instanceof ArrayBuffer) {
        u8 = new Uint8Array(rawData);
      } else if (rawData instanceof Blob) {
        u8 = new Uint8Array(await rawData.arrayBuffer());
      } else {
        return;
      }
      if (u8.byteLength < 2 || u8[0] !== PROTOCOL_VERSION) return;

      const ctrl = decodeControlFrame(u8);
      if (ctrl) {
        await this._handleControl(ctrl.frameType, ctrl.data);
        return;
      }

      const key = await this.getCryptoKey();
      if (!key || this.destroyed) return;
      let decoded;
      try {
        decoded = await decryptFrame(key, this.roomId, u8);
      } catch {
        return;
      }

      if (decoded.frameType === FRAME_DOC_UPDATE || decoded.frameType === FRAME_DOC_SNAPSHOT) {
        try {
          this.Y.applyUpdate(this.doc, decoded.plaintext, 'remote');
          if (this.onRemoteUpdate) this.onRemoteUpdate(decoded.plaintext);
          this._schedulePersist();
        } catch {}
      } else if (decoded.frameType === FRAME_AWARENESS) {
        try {
          const info = JSON.parse(td.decode(decoded.plaintext));
          if (info && info.peerId && info.peerId !== this.peerId) {
            const isNewPeer = !this.peers.has(info.peerId);
            if (info.leaving) {
              this.peers.delete(info.peerId);
            } else {
              this.peers.set(info.peerId, { ...info, receivedAt: Date.now() });
              if (isNewPeer && this.localAwarenessState && this.connected) {
                void this._broadcastAwarenessNow({ ...this.localAwarenessState, ts: Date.now() });
              }
            }
            this._emitPeers();
          }
        } catch {}
      } else if (decoded.frameType === FRAME_SYNC_REQ) {
        try {
          const diff = this.Y.encodeStateAsUpdate(this.doc, decoded.plaintext);
          if (diff && diff.byteLength > 2) {
            void this._sendEncrypted(FRAME_DOC_UPDATE, diff);
          }
          if (this.localAwarenessState && this.connected) {
            void this._broadcastAwarenessNow({ ...this.localAwarenessState, ts: Date.now() });
          }
        } catch {}
      }
    }

    async _handleControl(frameType, data) {
      if (frameType === FRAME_SERVER_HELLO) {
        this.peerCount = Math.max(1, Number(data.peer_count || 1));
        const key = await this.getCryptoKey();
        if (!key || this.destroyed) return;

        let appliedRemote = false;
        const applyEncryptedB64 = async (b64) => {
          if (!b64) return;
          try {
            const raw = b64ToU8(b64);
            const dec = await decryptFrame(key, this.roomId, raw);
            if (dec.frameType === FRAME_DOC_UPDATE || dec.frameType === FRAME_DOC_SNAPSHOT) {
              this.Y.applyUpdate(this.doc, dec.plaintext, 'remote-init');
              appliedRemote = true;
            }
          } catch {}
        };

        await applyEncryptedB64(data.snapshot_b64);
        for (const uB64 of (data.updates_b64 || [])) {
          await applyEncryptedB64(uB64);
        }

        if (!appliedRemote && this.onSeedEmpty) {
          const seedUpdate = createDeterministicSeedUpdate((seedDoc) => this.onSeedEmpty(seedDoc));
          this.Y.applyUpdate(this.doc, seedUpdate, 'seed-init');
          void this._sendEncrypted(FRAME_DOC_SNAPSHOT, seedUpdate);
        }

        this.synced = true;
        this._flushOutgoingQueue();

        // Sync any offline local delta and announce presence
        const sv = this.Y.encodeStateVector(this.doc);
        void this._sendEncrypted(FRAME_SYNC_REQ, sv);
        if (this.localAwarenessState) {
          void this._broadcastAwarenessNow(this.localAwarenessState);
        }

        this._emitStatus('synced');
        if (this.onReady) {
          try { this.onReady(this.doc, appliedRemote); } catch {}
        }
      } else if (frameType === FRAME_SERVER_PEER_LEFT) {
        this.peerCount = Math.max(1, Number(data.peer_count || 1));
        if (data.peer_id) {
          this.peers.delete(data.peer_id);
          this._emitPeers();
        }
        this._emitStatus(this.synced ? 'synced' : 'connected');
      } else if (frameType === FRAME_SERVER_ACK) {
        if (typeof data.peer_count === 'number') {
          this.peerCount = Math.max(1, data.peer_count);
        }
      }
    }

    updateAwareness(partial) {
      if (this.destroyed) return;
      const payload = {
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
      this.localAwarenessState = payload;
      this.pendingAwareness = payload;
      const elapsed = Date.now() - this.lastAwarenessSentAt;
      if (elapsed >= 90) {
        clearTimeout(this.awarenessTimer);
        this.awarenessTimer = null;
        this.pendingAwareness = null;
        void this._broadcastAwarenessNow(payload);
      } else if (!this.awarenessTimer) {
        this.awarenessTimer = setTimeout(() => {
          this.awarenessTimer = null;
          const next = this.pendingAwareness;
          this.pendingAwareness = null;
          if (next) void this._broadcastAwarenessNow(next);
        }, 95 - elapsed);
      }
    }

    async _broadcastAwarenessNow(payload) {
      if (this.destroyed || !this.connected) return;
      this.lastAwarenessSentAt = Date.now();
      await this._sendEncrypted(FRAME_AWARENESS, te.encode(JSON.stringify(payload)));
    }

    _pruneStalePeers() {
      const now = Date.now();
      let changed = false;
      for (const [id, info] of this.peers.entries()) {
        if (now - Number(info.receivedAt || 0) > AWARENESS_STALE_MS) {
          this.peers.delete(id);
          changed = true;
        }
      }
      if (changed) this._emitPeers();
    }

    _emitPeers() {
      if (this.onPeersChange) {
        try {
          this.onPeersChange(Array.from(this.peers.values()));
        } catch {}
      }
    }

    _scheduleCompact() {
      clearTimeout(this.compactTimer);
      this.compactTimer = setTimeout(() => {
        if (this.updatesSinceCompact >= 12) {
          this._sendCompactedSnapshot();
        }
      }, 15000);
    }

    _sendCompactedSnapshot() {
      if (this.destroyed || !this.connected) return;
      this.updatesSinceCompact = 0;
      clearTimeout(this.compactTimer);
      const snap = this.Y.encodeStateAsUpdate(this.doc);
      void this._sendEncrypted(FRAME_DOC_SNAPSHOT, snap);
    }

    _schedulePersist() {
      if (!this.onPersistDebounced) return;
      clearTimeout(this.persistTimer);
      this.persistTimer = setTimeout(() => {
        if (!this.destroyed && this.onPersistDebounced) {
          try { this.onPersistDebounced(this.doc); } catch {}
        }
      }, 2200);
    }

    destroy() {
      if (this.destroyed) return;
      this.destroyed = true;
      if (typeof document !== 'undefined' && this._onVisChange) {
        document.removeEventListener('visibilitychange', this._onVisChange);
      }
      if (typeof window !== 'undefined' && this._onOnline) {
        window.removeEventListener('online', this._onOnline);
      }
      clearTimeout(this.reconnectTimer);
      clearTimeout(this.awarenessTimer);
      clearInterval(this.awarenessPruneTimer);
      clearInterval(this.awarenessHeartbeatTimer);
      clearTimeout(this.persistTimer);
      clearTimeout(this.compactTimer);
      try {
        if (this.ws && this.ws.readyState === WebSocket.OPEN) {
          this.ws.close(1000, 'leave');
        }
      } catch {}
      this.ws = null;
      this.doc.off('update', this._onDocUpdate);
      this.doc.destroy();
      this.peers.clear();
    }
  }

  /**
   * Minimal string diff helper for plain <input>/<textarea> <-> Y.Text binding.
   * Computes single common-prefix/common-suffix splice to preserve CRDT item identity.
   */
  function applyStringDiffToYText(yText, nextValue, origin) {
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
    yText.doc.transact(() => {
      if (delLen > 0) yText.delete(start, delLen);
      if (insText.length > 0) yText.insert(start, insText);
    }, origin);
  }

  /**
   * Adjusts a textarea selection offset across a Y.Text delta so remote edits never jump the user's cursor.
   */
  function transformOffsetByDelta(offset, delta) {
    let cur = 0;
    let next = offset;
    for (const op of delta) {
      if (typeof op.retain === 'number') {
        cur += op.retain;
      } else if (typeof op.insert === 'string') {
        if (cur <= next) next += op.insert.length;
        cur += op.insert.length;
      } else if (typeof op.delete === 'number') {
        if (cur < next) {
          next -= Math.min(op.delete, next - cur);
        }
      }
    }
    return Math.max(0, next);
  }

  function offsetToLineCol(text, offset) {
    const safe = Math.max(0, Math.min(text.length, offset));
    let line = 1;
    let lastNl = -1;
    for (let i = 0; i < safe; i++) {
      if (text.charCodeAt(i) === 10) {
        line++;
        lastNl = i;
      }
    }
    return { line, column: safe - lastNl };
  }

  function getWebPersistentYjsClientId() {
    const KEY = 'racoon_web_yjs_client_id_v1';
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const n = Number(raw);
        if (Number.isInteger(n) && n > 1000 && n < 2000000000) return n;
      }
    } catch {}
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    const id = 1001 + (buf[0] % 1900000000);
    try { localStorage.setItem(KEY, String(id)); } catch {}
    return id;
  }

  function exportDocStateB64(doc) {
    const Y = global.Y;
    if (!Y || !doc) return '';
    try {
      return u8ToB64(Y.encodeStateAsUpdate(doc));
    } catch {
      return '';
    }
  }

  function advanceOfflineNoteYjsState(prevStateB64, prevTitle, prevContent, nextTitle, nextContent) {
    const Y = global.Y;
    if (!Y) return '';
    const doc = new Y.Doc();
    doc.clientID = getWebPersistentYjsClientId();
    try {
      const clean = String(prevStateB64 || '').trim();
      if (clean) {
        try {
          Y.applyUpdate(doc, b64ToU8(clean), 'load');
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
      applyStringDiffToYText(doc.getText('title'), String(nextTitle || ''), 'offline-web');
      applyStringDiffToYText(doc.getText('content'), String(nextContent || ''), 'offline-web');
      return u8ToB64(Y.encodeStateAsUpdate(doc));
    } catch {
      return '';
    } finally {
      doc.destroy();
    }
  }

  function mergeOfflineNoteYjsStates(localStateB64, remoteStateB64) {
    const Y = global.Y;
    if (!Y) return null;
    const cleanLocal = String(localStateB64 || '').trim();
    const cleanRemote = String(remoteStateB64 || '').trim();
    if (!cleanLocal || !cleanRemote) return null;
    const doc = new Y.Doc();
    try {
      Y.applyUpdate(doc, b64ToU8(cleanLocal), 'merge-local');
      Y.applyUpdate(doc, b64ToU8(cleanRemote), 'merge-remote');
      return {
        title: doc.getText('title').toString(),
        content: doc.getText('content').toString(),
        yjs_state_b64: u8ToB64(Y.encodeStateAsUpdate(doc)),
      };
    } catch {
      return null;
    } finally {
      doc.destroy();
    }
  }

  // ==================== WHITEBOARD YJS CRDT HELPERS (Shared 1:1 with Desktop) ====================
  function sortByIdStable(arr) {
    return (Array.isArray(arr) ? arr : [])
      .filter((it) => it && typeof it.id === 'string' && it.id)
      .slice()
      .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  }

  function seedWhiteboardYDoc(yDoc, wbDoc, title) {
    if (!yDoc || !wbDoc) return;
    const yNodes = yDoc.getMap('nodes');
    const yEdges = yDoc.getMap('edges');
    const yStrokes = yDoc.getMap('strokes');
    const yMeta = yDoc.getMap('meta');
    for (const n of sortByIdStable(wbDoc.nodes)) yNodes.set(n.id, JSON.stringify(n));
    for (const e of sortByIdStable(wbDoc.edges)) yEdges.set(e.id, JSON.stringify(e));
    for (const s of sortByIdStable(wbDoc.strokes)) yStrokes.set(s.id, JSON.stringify(s));
    yMeta.set('v', 1);
    if (typeof title === 'string' && title) yMeta.set('title', title);
    yMeta.set('showGrid', wbDoc.settings?.showGrid !== false);
  }

  function syncMapDiff(yMap, items) {
    const nextIds = new Set();
    for (const it of Array.isArray(items) ? items : []) {
      if (!it || !it.id) continue;
      nextIds.add(it.id);
      const serialized = JSON.stringify(it);
      if (yMap.get(it.id) !== serialized) {
        yMap.set(it.id, serialized);
      }
    }
    const toDelete = [];
    yMap.forEach((_, key) => {
      if (!nextIds.has(key)) toDelete.push(key);
    });
    for (const k of toDelete) yMap.delete(k);
  }

  function syncWhiteboardDocToYDoc(yDoc, wbDoc, title, origin = 'local-wb', updatedAt = 0) {
    if (!yDoc || !wbDoc) return;
    yDoc.transact(() => {
      syncMapDiff(yDoc.getMap('nodes'), wbDoc.nodes);
      syncMapDiff(yDoc.getMap('edges'), wbDoc.edges);
      syncMapDiff(yDoc.getMap('strokes'), wbDoc.strokes);
      const yMeta = yDoc.getMap('meta');
      if (yMeta.get('v') !== 1) yMeta.set('v', 1);
      if (typeof title === 'string' && title && yMeta.get('title') !== title) {
        yMeta.set('title', title);
      }
      const sg = wbDoc.settings?.showGrid !== false;
      if (yMeta.get('showGrid') !== sg) yMeta.set('showGrid', sg);
      const ts = updatedAt || Date.now();
      const prevTs = Number(yMeta.get('updatedAt') || 0);
      if (ts > prevTs) yMeta.set('updatedAt', ts);
    }, origin);
  }

  function mergeLocalWhiteboardIntoYDoc(
    yDoc,
    wbDoc,
    title,
    overwriteExisting = false,
    origin = 'local-wb',
    deletedIds = null,
    updatedAt = 0,
  ) {
    if (!yDoc || !wbDoc) return;
    yDoc.transact(() => {
      const mergeMap = (yMap, items, removedSet) => {
        const alive = new Set();
        for (const it of Array.isArray(items) ? items : []) {
          if (!it || !it.id) continue;
          alive.add(it.id);
          if (overwriteExisting || !yMap.has(it.id)) {
            const serialized = JSON.stringify(it);
            if (yMap.get(it.id) !== serialized) yMap.set(it.id, serialized);
          }
        }
        if (removedSet && removedSet.size > 0) {
          for (const id of removedSet) {
            if (!alive.has(id) && yMap.has(id)) yMap.delete(id);
          }
        }
      };
      mergeMap(yDoc.getMap('nodes'), wbDoc.nodes, deletedIds?.nodes);
      mergeMap(yDoc.getMap('edges'), wbDoc.edges, deletedIds?.edges);
      mergeMap(yDoc.getMap('strokes'), wbDoc.strokes, deletedIds?.strokes);
      const yMeta = yDoc.getMap('meta');
      if (yMeta.get('v') !== 1) yMeta.set('v', 1);
      if (typeof title === 'string' && title && (overwriteExisting || !yMeta.get('title'))) {
        yMeta.set('title', title);
      }
      if (overwriteExisting && updatedAt) {
        const prevTs = Number(yMeta.get('updatedAt') || 0);
        if (updatedAt > prevTs) yMeta.set('updatedAt', updatedAt);
      }
    }, origin);
  }

  function readWhiteboardDocFromYDoc(yDoc, fallbackDoc) {
    if (!yDoc) return null;
    const yNodes = yDoc.getMap('nodes');
    const yEdges = yDoc.getMap('edges');
    const yStrokes = yDoc.getMap('strokes');
    const yMeta = yDoc.getMap('meta');
    if (yMeta.size === 0 && yNodes.size === 0 && yEdges.size === 0 && yStrokes.size === 0) {
      return null;
    }
    const nodes = [];
    yNodes.forEach((raw) => {
      if (typeof raw === 'string') {
        try { const obj = JSON.parse(raw); if (obj && obj.id) nodes.push(obj); } catch {}
      } else if (raw && typeof raw === 'object' && raw.id) {
        nodes.push(raw);
      }
    });
    nodes.sort((a, b) => {
      const dz = Number(a.zIndex || 0) - Number(b.zIndex || 0);
      return dz !== 0 ? dz : (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
    });

    const edges = [];
    yEdges.forEach((raw) => {
      if (typeof raw === 'string') {
        try { const obj = JSON.parse(raw); if (obj && obj.id) edges.push(obj); } catch {}
      } else if (raw && typeof raw === 'object' && raw.id) {
        edges.push(raw);
      }
    });
    edges.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

    const strokes = [];
    yStrokes.forEach((raw) => {
      if (typeof raw === 'string') {
        try { const obj = JSON.parse(raw); if (obj && obj.id) strokes.push(obj); } catch {}
      } else if (raw && typeof raw === 'object' && raw.id) {
        strokes.push(raw);
      }
    });
    strokes.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

    const showGrid = yMeta.has('showGrid')
      ? Boolean(yMeta.get('showGrid'))
      : (fallbackDoc?.settings?.showGrid !== false);
    const title = typeof yMeta.get('title') === 'string' ? yMeta.get('title') : '';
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

  global.RacoonCollab = {
    PROTOCOL_VERSION,
    FRAME_DOC_UPDATE,
    FRAME_DOC_SNAPSHOT,
    FRAME_AWARENESS,
    FRAME_SYNC_REQ,
    u8ToB64,
    b64ToU8,
    deriveCollabKey,
    importRawAesKey,
    encryptFrame,
    decryptFrame,
    createDeterministicSeedUpdate,
    applyStringDiffToYText,
    transformOffsetByDelta,
    offsetToLineCol,
    exportDocStateB64,
    advanceOfflineNoteYjsState,
    mergeOfflineNoteYjsStates,
    seedWhiteboardYDoc,
    syncWhiteboardDocToYDoc,
    mergeLocalWhiteboardIntoYDoc,
    readWhiteboardDocFromYDoc,
    createSession(opts) {
      return new CollabSession(opts);
    },
  };
})(window);
