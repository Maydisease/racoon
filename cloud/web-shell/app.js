(() => {
  'use strict';
  const _t = (k, p) => (window.RacoonI18n ? window.RacoonI18n.t(k, p) : k);

  // ==================== PURE IN-MEMORY STATE (ZERO IndexedDB / localStorage) ====================
  const state = {
    keyslot: null,
    serverPasskeyEnabled: false,
    platformBiometricAvailable: null,
    passkeyEnabled: false,
    passkeys: [],
    activeAuthMode: 'password', // 'faceid' | 'password'
    altAuthOpen: false,
    serverVersion: '2.48.0',
    mobileNotesView: 'gallery', // 'gallery' (3-col iOS Notes) | 'list'
    mobileSearchOpen: false,
    cacheEnabled: true,
    cacheStats: { count: 0, bytes: 0, rev: 0, blobs: 0 },
    smkRaw: null,         // Uint8Array(32) in RAM only while unlocked; zeroed on lock/pagehide
    saltB64: null,
    authProof: null,
    recordKey: null,
    assetKey: null,
    collabKey: null,
    latestRev: 0,
    cursorMap: new Map(),
    notes: new Map(),
    trashedNotes: new Map(),
    noteTags: new Map(),
    noteFilter: 'all', // 'all' | 'trash' | 'tag:<name>'
    whiteboards: new Map(),
    wbAssetMetas: new Map(),
    wbSnapshots: new Map(),
    activeWbId: null,
    bmSpaces: new Map(),
    bmCategories: new Map(),
    bmItems: new Map(),
    vaultItems: new Map(),
    trashedVaultItems: new Map(),
    revealedVaultIds: new Set(),
    activeTab: 'notes',
    activeNoteHash: null,
    noteReadMode: true,     // Default to Reading mode (like Desktop Racoon)
    bmSpaceFilter: 'all',
    vaultFilter: 'all',
    quota: null,
    quotaDraft: { warn: 20, stop: 60, hard: true },
    cloudOnline: navigator.onLine ? 'online' : 'offline', // 'online' | 'syncing' | 'offline'
    outboxCount: 0,
    onlineClients: [],
    selfClient: null,
    presenceServerTime: 0,
    syncProgress: { active: false, initialLoad: false, pct: 0, text: '', rev: 0, targetRev: 0, remoteDevice: '' },
    lastActivity: Date.now(),
  };

  const IDLE_LOCK_MS = 15 * 60 * 1000;
  const PAGE_SIZE = 60;
  const dirtyTabs = new Set(['notes', 'whiteboards', 'bookmarks', 'vault']);
  const visibleLimit = { notes: PAGE_SIZE, bookmarks: PAGE_SIZE, vault: PAGE_SIZE };
  const searchTimers = {};
  const totpCache = new Map();

  let toastTimer = null;
  let totpInterval = null;
  let idleInterval = null;
  let statusPollTimer = null;
  let pullingNow = false;
  let activeRulerHandle = null;

  // Exact Desktop Vault Card Palette (vault.util.ts)
  const VAULT_CARD_COLORS = ['#3E76A8', '#7461A8', '#B2566F', '#B5694A', '#A9862F', '#4B9460', '#17868A', '#8E5A9E'];
  const BM_TONES = ['tone-sky', 'tone-violet', 'tone-emerald', 'tone-orange', 'tone-rose', 'tone-amber', 'tone-cyan', 'tone-slate'];

  // ==================== UTILS ====================
  const $ = (id) => document.getElementById(id);
  const enc = new TextEncoder();
  const dec = new TextDecoder();

  function hashIdx(text, len) {
    let h = 0;
    for (const ch of String(text || '')) h = (h * 31 + ch.codePointAt(0)) >>> 0;
    return h % len;
  }
  function vaultCardColor(title) { return VAULT_CARD_COLORS[hashIdx(title, VAULT_CARD_COLORS.length)]; }
  function bmToneClass(name) { return BM_TONES[hashIdx(name, BM_TONES.length)]; }
  function avatarChar(text) {
    const first = [...String(text || '').trim()][0];
    return first ? first.toUpperCase() : '?';
  }
  function hostOf(url) {
    try { return new URL(/^https?:\/\//i.test(url) ? url : 'https://' + url).host || url; } catch { return url || ''; }
  }

  function b64ToBytes(b64) {
    const clean = String(b64 || '').trim().replace(/-/g, '+').replace(/_/g, '/');
    const pad = clean.length % 4 === 0 ? '' : '='.repeat(4 - (clean.length % 4));
    const bin = atob(clean + pad);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  function bytesToB64(bytes) {
    let bin = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
    return btoa(bin);
  }
  function bytesToB64Url(bytes) {
    return bytesToB64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function bytesToHex(bytes) { return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join(''); }
  function escHtml(s) {
    return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function escJsAttr(s) {
    return String(s ?? '')
      .replace(/\\/g, '\\x5c')
      .replace(/'/g, '\\x27')
      .replace(/"/g, '\\x22')
      .replace(/</g, '\\x3c')
      .replace(/>/g, '\\x3e')
      .replace(/&/g, '\\x26')
      .replace(/\r/g, '\\r')
      .replace(/\n/g, '\\n')
      .replace(/\u2028/g, '\\u2028')
      .replace(/\u2029/g, '\\u2029');
  }
  function sanitizeHttpUrl(raw) {
    const s = String(raw ?? '').trim();
    if (!s) return '';
    try {
      const u = new URL(s);
      if (u.protocol === 'http:' || u.protocol === 'https:') return u.href;
    } catch {}
    return '';
  }
  function fmtDate(ts) {
    if (!ts) return '';
    const d = new Date(ts > 1e12 ? ts : ts * 1000);
    if (isNaN(d.getTime())) return '';
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
  }
  function fmtShortDate(ts) {
    if (!ts) return '';
    const d = new Date(ts > 1e12 ? ts : ts * 1000);
    if (isNaN(d.getTime())) return '';
    const p = (n) => String(n).padStart(2, '0');
    if (d.getFullYear() === new Date().getFullYear()) {
      return `${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
    }
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  }
  function fmtBytes(n) {
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
    if (n < 1024 ** 3) return `${(n / 1024 / 1024).toFixed(2)} MB`;
    return `${(n / 1024 ** 3).toFixed(2)} GB`;
  }
  function fmtCount(n) { return Number(n || 0).toLocaleString('en-US'); }

  function showToast(msg) {
    const el = $('toast');
    if (!el) return;
    const text = String(msg ?? '');
    $('toastText').textContent = text;
    el.classList.remove('hidden');
    el.style.animation = 'none';
    void el.offsetWidth;
    el.style.animation = '';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.add('hidden'), text.length > 22 ? 3600 : 2400);
  }

  function fallbackExecCopy(text) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;top:0;left:-9999px;width:2em;height:2em;padding:0;border:none;outline:none;box-shadow:none;background:transparent;font-size:16px;opacity:0;';
    document.body.appendChild(ta);
    const sel = document.getSelection();
    const prevRange = sel && sel.rangeCount > 0 ? sel.getRangeAt(0) : null;
    ta.focus();
    ta.select();
    try { ta.setSelectionRange(0, text.length); } catch {}
    let ok = false;
    try { ok = document.execCommand('copy'); } catch { ok = false; }
    document.body.removeChild(ta);
    if (prevRange && sel) {
      try { sel.removeAllRanges(); sel.addRange(prevRange); } catch {}
    }
    return ok;
  }

  async function copyText(str, tip = _t('common.copied')) {
    const text = str == null ? '' : String(str);
    if (!text) { showToast(_t('common.copyEmpty')); return false; }
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function' && window.isSecureContext) {
      try {
        await navigator.clipboard.writeText(text);
        showToast(tip);
        return true;
      } catch {}
    }
    if (fallbackExecCopy(text)) {
      showToast(tip);
      return true;
    }
    showToast(_t('common.copyFailed'));
    return false;
  }
  window.copyText = copyText;
  const SECRET_CLIPBOARD_TTL_MS = 30000;
  let secretClipboardTimer = null;
  let secretClipboardDueAt = 0;
  let lastCopiedSecret = '';

  async function tryClearSecretClipboard() {
    if (!lastCopiedSecret) return false;
    if (!navigator.clipboard || typeof navigator.clipboard.writeText !== 'function' || !window.isSecureContext) {
      return false;
    }
    if (document.visibilityState !== 'visible' || (typeof document.hasFocus === 'function' && !document.hasFocus())) {
      return false;
    }
    try {
      let shouldClear = true;
      if (typeof navigator.clipboard.readText === 'function') {
        try {
          const current = await navigator.clipboard.readText();
          if (current && current !== lastCopiedSecret) {
            shouldClear = false;
          }
        } catch {}
      }
      if (shouldClear) {
        await navigator.clipboard.writeText('');
        showToast(_t('vault.clipboardCleared'));
      }
      lastCopiedSecret = '';
      secretClipboardDueAt = 0;
      return true;
    } catch {
      return false;
    }
  }

  function onSecretClipboardResume() {
    if (secretClipboardDueAt > 0 && Date.now() >= secretClipboardDueAt) {
      void tryClearSecretClipboard();
    }
  }
  window.addEventListener('focus', onSecretClipboardResume);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') onSecretClipboardResume();
  });

  window.copySecret = async function copySecret(str) {
    const ok = await copyText(str, _t('vault.copiedSecret30s'));
    if (ok) {
      lastCopiedSecret = str == null ? '' : String(str);
      secretClipboardDueAt = Date.now() + SECRET_CLIPBOARD_TTL_MS;
      if (secretClipboardTimer) clearTimeout(secretClipboardTimer);
      secretClipboardTimer = setTimeout(() => {
        secretClipboardTimer = null;
        void tryClearSecretClipboard();
      }, SECRET_CLIPBOARD_TTL_MS);
    }
    return ok;
  };

  function touchActivity() { state.lastActivity = Date.now(); }
  ['click', 'keydown', 'touchstart'].forEach((ev) => window.addEventListener(ev, touchActivity, { passive: true }));

  // Keyboard shortcuts: / or Cmd+K focuses search; Cmd+S saves note; Esc closes modal
  window.addEventListener('keydown', (e) => {
    if (!state.authProof) return;
    if (e.key === 'Escape' && !$('modalMask').classList.contains('hidden')) {
      closeModal(); return;
    }
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's' && state.activeTab === 'notes') {
      e.preventDefault();
      void saveActiveNote();
      return;
    }
    const ae = document.activeElement;
    const isEditable =
      ['INPUT', 'TEXTAREA', 'SELECT'].includes(ae?.tagName) ||
      Boolean(ae?.isContentEditable);
    if (e.key === '/' && !isEditable) {
      e.preventDefault();
      focusActiveSearch();
    }
  });

  function focusActiveSearch() {
    const map = { notes: 'noteSearch', whiteboards: 'wbgSearchInp', bookmarks: 'bmSearch', vault: 'vaultSearch' };
    const el = map[state.activeTab] ? $(map[state.activeTab]) : null;
    if (el) { el.focus(); el.select(); }
  }

  window.toggleLockPass = function toggleLockPass() {
    const inp = $('passInput');
    inp.type = inp.type === 'password' ? 'text' : 'password';
    inp.focus();
  };

  // ==================== WEBCRYPTO E2EE (Matches Rust crypto.rs byte-for-byte) ====================
  async function hkdf32(ikmBytes, saltBytes, infoStr) {
    const baseKey = await crypto.subtle.importKey('raw', ikmBytes, 'HKDF', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits(
      { name: 'HKDF', hash: 'SHA-256', salt: saltBytes, info: enc.encode(infoStr) }, baseKey, 256
    );
    return new Uint8Array(bits);
  }

  const MIN_PBKDF2_ITERS = 600000;
  const MAX_PBKDF2_ITERS = 5000000;

  async function deriveFromPassphrase(passphrase, saltBytes, iterations) {
    if (!saltBytes || saltBytes.length < 16 || saltBytes.length > 64) {
      throw new Error(_t('lock.errSaltLen'));
    }
    const iters = Number(iterations);
    if (!Number.isInteger(iters) || iters < MIN_PBKDF2_ITERS || iters > MAX_PBKDF2_ITERS) {
      throw new Error(_t('lock.errKdfIter', { iter: iterations }));
    }
    const pwKey = await crypto.subtle.importKey('raw', enc.encode(passphrase), 'PBKDF2', false, ['deriveBits']);
    const pwSecret = new Uint8Array(
      await crypto.subtle.deriveBits(
        { name: 'PBKDF2', hash: 'SHA-256', salt: saltBytes, iterations: iters }, pwKey, 256
      )
    );
    const kekBytes = await hkdf32(pwSecret, saltBytes, 'racoon-kek-v1');
    const authBytes = await hkdf32(pwSecret, saltBytes, 'racoon-auth-v1');
    pwSecret.fill(0);
    const kek = await crypto.subtle.importKey('raw', kekBytes, 'AES-GCM', false, ['decrypt']);
    kekBytes.fill(0);
    return { kek, authProof: bytesToHex(authBytes) };
  }

  async function unwrapSmk(kek, wrappedB64) {
    const blob = b64ToBytes(wrappedB64);
    const pt = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: blob.subarray(0, 12), additionalData: enc.encode('racoon-keyslot:v1:primary') },
      kek, blob.subarray(12)
    );
    return new Uint8Array(pt);
  }

  async function encryptRecord(entityType, entityId, obj) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const aad = enc.encode(`racoon-e2ee:v1:${entityType}:${entityId}`);
    const ct = new Uint8Array(
      await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: aad }, state.recordKey, enc.encode(JSON.stringify(obj)))
    );
    const out = new Uint8Array(12 + ct.length);
    out.set(iv, 0); out.set(ct, 12);
    return bytesToB64(out);
  }

  async function decryptAssetBlob(hash, arrayBuf) {
    const bytes = new Uint8Array(arrayBuf);
    if (bytes.length < 32 || dec.decode(bytes.subarray(0, 4)) !== 'RCS1') throw new Error('Invalid RCS1 header');
    const aad = enc.encode(`racoon-asset:v1:${hash.toLowerCase()}`);
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.subarray(4, 16), additionalData: aad }, state.assetKey, bytes.subarray(16));
    return new Uint8Array(pt);
  }

  async function encryptAssetBlob(hash, rawBytes) {
    const h = String(hash || '').toLowerCase();
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const aad = enc.encode(`racoon-asset:v1:${h}`);
    const ct = new Uint8Array(
      await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: aad }, state.assetKey, rawBytes)
    );
    const out = new Uint8Array(4 + 12 + ct.length);
    out.set(enc.encode('RCS1'), 0);
    out.set(iv, 4);
    out.set(ct, 16);
    return out;
  }

  async function decryptRecord(entityType, entityId, b64) {
    const blob = b64ToBytes(b64);
    const aad = enc.encode(`racoon-e2ee:v1:${entityType}:${entityId}`);
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: blob.subarray(0, 12), additionalData: aad }, state.recordKey, blob.subarray(12));
    const obj = JSON.parse(dec.decode(pt));
    if (obj && typeof obj === 'object' && obj.__r2_overflow_hash) {
      return {
        ...obj,
        hash: obj.hash || entityId,
        title: obj.title || (entityType === 'whiteboard' ? _t('asset.largeBoard') : _t('asset.largeNote', { mb: ((obj.__orig_bytes || 0) / 1024 / 1024).toFixed(1) })),
        desc: obj.desc || _t('asset.r2ClickLoad'),
        content: obj.content || '',
        is_delete: Boolean(obj.is_delete),
        create_date: obj.create_date || obj.created_at || 0,
        update_date: obj.update_date || obj.updated_at || 0,
        __overflowPending: true,
        __r2_overflow_hash: String(obj.__r2_overflow_hash).toLowerCase(),
        __orig_bytes: Number(obj.__orig_bytes || 0),
      };
    }
    return obj;
  }

  const { createIdbCache, parseTotpSecret, computeTotp, evaluatePasswordStrength, generateStrongPassword } = window.RacoonCryptoIdb;
  const idbCache = createIdbCache(() => state.cacheEnabled);

  async function resolveOverflowNote(note) {
    if (!note || !note.__overflowPending || !note.__r2_overflow_hash || !state.assetKey) return note;
    const h = note.__r2_overflow_hash;
    let buf = await idbCache.getBlob(h);
    if (!buf) {
      const resp = await fetch(`/api/assets/${h}`, { headers: { Authorization: `Bearer ${state.authProof}` }, cache: 'no-store' });
      if (!resp.ok) throw new Error(_t('asset.r2NoteFailed', { status: resp.status }));
      buf = await resp.arrayBuffer();
      void idbCache.putBlob(h, buf);
    }
    const raw = await decryptAssetBlob(h, buf);
    const full = JSON.parse(dec.decode(raw));
    full.__overflowPending = false;
    full.__orig_bytes = Math.max(Number(note.__orig_bytes || 0), Number(full.__orig_bytes || 0), String(full.content || '').length);
    if (!full.desc && typeof full.content === 'string') {
      full.desc = full.content.slice(0, 400).replace(/\s+/g, ' ').slice(0, 120);
    }
    state.notes.set(note.hash, full);
    return full;
  }

  // ==================== LAZY E2EE NOTE IMAGE ENGINE (IDB CIPHER CACHE + ZERO WASTED TRAFFIC) ====================
  const assetUrlCache = new Map();     // hash -> objectURL (RAM only, revoked on lock)
  const assetInflight = new Map();     // hash -> Promise<objectURL>
  let noteImgObserver = null;
  let noteImgVisibleSet = new Set();
  let noteImgQueue = [];
  let noteImgActiveCount = 0;
  const MAX_IMG_CONCURRENCY = 3;

  function detectImageMime(bytes, altName = '') {
    if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'image/png';
    if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
    if (bytes.length >= 6 && bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38) return 'image/gif';
    if (bytes.length >= 12 && bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50) return 'image/webp';
    if (bytes.length >= 2 && bytes[0] === 0x42 && bytes[1] === 0x4d) return 'image/bmp';
    if (bytes.length >= 12 && bytes[4] === 0x66 && bytes[5] === 0x74 && bytes[6] === 0x79 && bytes[7] === 0x70) {
      const brand = dec.decode(bytes.subarray(8, 12));
      if (brand.startsWith('avif') || brand.startsWith('avis')) return 'image/avif';
      if (brand.startsWith('heic') || brand.startsWith('heix') || brand.startsWith('mif1')) return 'image/heic';
    }
    const head = dec.decode(bytes.subarray(0, Math.min(256, bytes.length))).trimStart();
    if (head.startsWith('<svg') || (head.startsWith('<?xml') && head.includes('<svg'))) return 'application/octet-stream';
    const ext = String(altName || '').toLowerCase();
    if (ext.endsWith('.jpg') || ext.endsWith('.jpeg')) return 'image/jpeg';
    if (ext.endsWith('.webp')) return 'image/webp';
    if (ext.endsWith('.gif')) return 'image/gif';
    if (ext.endsWith('.svg')) return 'application/octet-stream';
    return 'image/png';
  }

  function revokeAllAssetUrls() {
    if (noteImgObserver) { noteImgObserver.disconnect(); noteImgObserver = null; }
    noteImgVisibleSet.clear();
    noteImgQueue = [];
    for (const url of assetUrlCache.values()) {
      try { URL.revokeObjectURL(url); } catch {}
    }
    assetUrlCache.clear();
    assetInflight.clear();
  }

  async function loadEncryptedAssetUrl(hash, altName = '', bypassCache = false) {
    const h = String(hash || '').trim().toLowerCase();
    if (!h) throw new Error(_t('asset.invalidHash'));
    if (assetUrlCache.has(h)) return assetUrlCache.get(h);
    if (assetInflight.has(h)) return assetInflight.get(h);

    const job = (async () => {
      if (!state.assetKey) throw new Error(_t('asset.keyLocked'));
      // 1) Local IndexedDB encrypted ciphertext cache first -> ZERO network traffic!
      let buf = await idbCache.getBlob(h);
      let fromNetwork = false;
      if (!buf) {
        const resp = await fetch(`/api/assets/${encodeURIComponent(h)}`, {
          headers: { Authorization: `Bearer ${state.authProof}` },
          cache: 'no-store',
        });
        if (resp.status === 404) throw new Error(_t('asset.notOnR2'));
        if (resp.status === 429) throw new Error(_t('asset.quotaPauseImgLoad'));
        if (!resp.ok) throw new Error(_t('asset.imgLoadHttp', { status: resp.status }));
        buf = await resp.arrayBuffer();
        fromNetwork = true;
      }
      const plainBytes = await decryptAssetBlob(h, buf);
      // Persist raw encrypted RCS1 ciphertext to IndexedDB ONLY AFTER decryption integrity succeeds
      if (fromNetwork) {
        void idbCache.putBlob(h, buf).then(() => refreshCacheStats());
      }
      const mime = detectImageMime(plainBytes, altName);
      const url = URL.createObjectURL(new Blob([plainBytes], { type: mime }));
      assetUrlCache.set(h, url);
      return url;
    })().finally(() => {
      assetInflight.delete(h);
    });

    assetInflight.set(h, job);
    return job;
  }

  async function uploadEncryptedWbAsset(file, presetAssetId = null) {
    if (!file) throw new Error(_t('asset.noImgSelected'));
    if (!state.assetKey || !state.authProof) throw new Error(_t('asset.cloudKeyLocked'));
    const raw = new Uint8Array(await file.arrayBuffer());
    if (raw.byteLength === 0 || raw.byteLength > 24 * 1024 * 1024) {
      throw new Error(_t('asset.imgSizeRange'));
    }
    const digest = await crypto.subtle.digest('SHA-256', raw);
    const sha256 = bytesToHex(new Uint8Array(digest));
    const encBytes = await encryptAssetBlob(sha256, raw);
    const resp = await fetch(`/api/assets/${encodeURIComponent(sha256)}`, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${state.authProof}`,
        'Content-Type': 'application/octet-stream',
      },
      body: encBytes,
    });
    if (resp.status === 501) throw new Error(_t('asset.noR2Img'));
    if (resp.status === 429) throw new Error(_t('asset.quotaPauseImgUp'));
    if (!resp.ok) throw new Error(_t('asset.imgUpHttp', { status: resp.status }));

    void idbCache.putBlob(sha256, encBytes.buffer.slice(0));
    const mime = file.type || detectImageMime(raw, file.name);
    const blobUrl = URL.createObjectURL(new Blob([raw], { type: mime }));
    assetUrlCache.set(sha256, blobUrl);

    const ext = (String(file.name || '').split('.').pop() || 'png').toLowerCase().replace(/[^a-z0-9]/g, '') || 'png';
    const assetId = (typeof presetAssetId === 'string' && presetAssetId.trim())
      ? presetAssetId.trim()
      : `wb_asset_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${ext}`;
    const meta = { asset_id: assetId, sha256, mime, size: raw.byteLength };
    state.wbAssetMetas.set(assetId, meta);
    await pushMutation('whiteboard_asset_meta', assetId, meta, false);

    let naturalWidth = 320, naturalHeight = 240;
    try {
      const dims = await new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve({ w: img.naturalWidth || 320, h: img.naturalHeight || 240 });
        img.onerror = reject;
        img.src = blobUrl;
      });
      naturalWidth = dims.w;
      naturalHeight = dims.h;
    } catch {}
    return { assetId, sha256, mime, size: raw.byteLength, name: file.name || `image.${ext}`, naturalWidth, naturalHeight };
  }

  // ==================== OPTIMISTIC BACKGROUND NOTE IMAGE UPLOADER (iOS Photos Ring Style) ====================
  // Global registry keyed by content-addressed SHA-256 so uploads survive Edit<->Preview switches,
  // note switches, and tab switches, automatically inheriting live circular progress on return!
  const noteImgUploads = new Map(); // sha256 -> { sha256, name, mime, size, noteHash, blobUrl, status, pct, error, encBytes, meta, xhr, doneTimer }
  const RING_CIRC = 75.398; // 2 * Math.PI * 12

  function buildImgUploadRingHtml(task, compact = false, retryExpr = null) {
    if (!task) return '';
    const pct = Math.max(0, Math.min(100, Math.round(task.pct || 0)));
    const dashOffset = (RING_CIRC * (1 - pct / 100)).toFixed(2);
    const isDone = task.status === 'done';
    const isErr = task.status === 'error';
    const cls = `img-up-ring${compact ? ' is-compact' : ''}${isDone ? ' is-done' : ''}${isErr ? ' is-error' : ''}`;
    const labelNoun = task.kind === 'voice' ? _t('asset.nounVoice') : task.kind === 'file' ? _t('asset.nounFile') : _t('asset.nounImage');
    const title = isDone
      ? _t('asset.uploadedNoun', { noun: labelNoun })
      : isErr
        ? _t('asset.failedRetry', { err: task.error || _t('asset.upFailed') })
        : task.status === 'encrypting'
          ? _t('asset.encryptingNoun', { noun: labelNoun })
          : _t('asset.silentUploading', { pct });
    const centerSvg = isDone
      ? `<svg class="iur-ico" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m3.5 8.4 3 3 6-6.2"/></svg>`
      : isErr
        ? `<svg class="iur-ico" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M12.5 8a4.5 4.5 0 1 1-1.3-3.2M12.5 3.4v2.4h-2.4"/></svg>`
        : compact
          ? `<span class="iur-pct">${pct}</span>`
          : `<span class="iur-pct">${pct}%</span>`;
    const ringKey = task.assetId || task.sha256 || '';
    const effectiveRetry = retryExpr || `retryNoteImageUpload('${escHtml(task.sha256 || '')}')`;
    const onHandlers = isErr
      ? ` onpointerdown="event.stopPropagation()" onclick="event.stopPropagation();${effectiveRetry}"`
      : ` onclick="event.stopPropagation()"`;
    return `
      <div class="${cls}" data-upload-ring="${escHtml(ringKey)}" data-state="${escHtml(task.status)}" title="${escHtml(title)}" aria-label="${escHtml(title)}"${onHandlers}>
        <svg class="iur-svg" viewBox="0 0 32 32" aria-hidden="true">
          <circle class="iur-track" cx="16" cy="16" r="12"/>
          <circle class="iur-arc" cx="16" cy="16" r="12" stroke-dasharray="${RING_CIRC.toFixed(2)}" stroke-dashoffset="${isDone ? '0' : dashOffset}"/>
        </svg>
        <span class="iur-center">${centerSvg}</span>
      </div>`;
  }

  function syncPreviewUploadRingOnWrap(wrap) {
    if (!wrap) return;
    const sha = (wrap.getAttribute('data-asset-hash') || '').toLowerCase();
    const existing = wrap.querySelector('.img-up-ring');
    const task = sha ? noteImgUploads.get(sha) : null;
    if (!task) {
      if (existing) existing.remove();
      return;
    }
    // In-place update when staying in encrypting/uploading so SVG stroke-dashoffset transitions smoothly
    if (existing && existing.dataset.state === task.status && (task.status === 'uploading' || task.status === 'encrypting')) {
      const pct = Math.max(0, Math.min(100, Math.round(task.pct || 0)));
      const dashOffset = (RING_CIRC * (1 - pct / 100)).toFixed(2);
      const title = task.status === 'encrypting' ? _t('asset.encryptingImg') : _t('asset.silentUploading', { pct });
      const arc = existing.querySelector('.iur-arc');
      if (arc) arc.setAttribute('stroke-dashoffset', dashOffset);
      const pctEl = existing.querySelector('.iur-pct');
      if (pctEl) pctEl.textContent = `${pct}%`;
      existing.setAttribute('title', title);
      existing.setAttribute('aria-label', title);
      return;
    }
    const html = buildImgUploadRingHtml(task, false);
    if (existing) {
      existing.outerHTML = html;
    } else {
      wrap.insertAdjacentHTML('beforeend', html);
    }
  }

  function renderNoteUploadStrip() {
    const strip = $('noteImgUploadStrip');
    if (!strip) return;
    const activeHash = state.activeNoteHash;
    const tasks = [];
    for (const t of noteImgUploads.values()) {
      if (!activeHash || t.noteHash === activeHash) tasks.push(t);
    }
    if (!tasks.length) {
      strip.classList.add('hidden');
      strip.innerHTML = '';
      strip.dataset.taskKeys = '';
      return;
    }
    strip.classList.remove('hidden');
    const uploadingCnt = tasks.filter((t) => t.status === 'encrypting' || t.status === 'uploading').length;
    const errorCnt = tasks.filter((t) => t.status === 'error').length;
    const avgPct = Math.round(tasks.reduce((s, t) => s + (t.pct || 0), 0) / tasks.length);
    const headText = errorCnt > 0
      ? (errorCnt > 1 ? _t('asset.nFailed', { n: errorCnt }) : _t('common.retry'))
      : uploadingCnt > 0
        ? (tasks.length > 1 ? `${uploadingCnt}/${tasks.length}` : `${avgPct}%`)
        : _t('asset.synced');
    const keySig = tasks.map((t) => `${t.sha256}:${t.status}`).join('|');

    // Fast in-place progress update when task list & statuses haven't changed (smooth SVG stroke transition, zero flicker)
    if (strip.dataset.taskKeys === keySig) {
      const txtEl = strip.querySelector('.nius-txt');
      if (txtEl) txtEl.textContent = headText;
      for (const t of tasks) {
        const card = strip.querySelector(`.nius-card[data-upload-card="${CSS.escape(t.sha256)}"]`);
        const ring = card?.querySelector('.img-up-ring');
        if (ring && (t.status === 'uploading' || t.status === 'encrypting')) {
          const pct = Math.max(0, Math.min(100, Math.round(t.pct || 0)));
          const dashOffset = (RING_CIRC * (1 - pct / 100)).toFixed(2);
          const arc = ring.querySelector('.iur-arc');
          if (arc) arc.setAttribute('stroke-dashoffset', dashOffset);
          const pctEl = ring.querySelector('.iur-pct');
          if (pctEl) pctEl.textContent = String(pct);
        }
      }
      return;
    }

    strip.dataset.taskKeys = keySig;
    // Order: .nius-thumbs first (anchored right via row-reverse), .nius-head second (sits neatly to the left)
    strip.innerHTML = `
      <div class="nius-thumbs">
        ${tasks.map((t) => `
          <div class="nius-card${t.status === 'error' ? ' is-error' : ''}" data-upload-card="${escHtml(t.sha256)}" title="${escHtml(t.name)}" onclick="${t.status === 'error' ? `retryNoteImageUpload('${escJsAttr(t.sha256)}')` : `openImgLightbox(this.querySelector('img'))`}">
            <img src="${escHtml(t.blobUrl)}" alt="${escHtml(t.name)}" />
            ${buildImgUploadRingHtml(t, true)}
          </div>
        `).join('')}
      </div>
      <div class="nius-head">
        <span class="nius-dot${errorCnt > 0 ? ' is-error' : uploadingCnt === 0 ? ' is-done' : ''}"></span>
        <span class="nius-txt">${escHtml(headText)}</span>
      </div>`;
  }

  function syncNoteImgUploadUi(sha256) {
    const preview = $('notePreviewBox');
    if (preview) {
      const wraps = preview.querySelectorAll(`.md-img-wrap[data-asset-hash="${CSS.escape(sha256)}"]`);
      wraps.forEach((w) => syncPreviewUploadRingOnWrap(w));
    }
    renderNoteUploadStrip();
  }

  function clearAllNoteImgUploads() {
    for (const t of noteImgUploads.values()) {
      if (t.doneTimer) clearTimeout(t.doneTimer);
      if (t.xhr) { try { t.xhr.abort(); } catch {} t.xhr = null; }
      if (t.encBytes) { try { t.encBytes.fill(0); } catch {} t.encBytes = null; }
    }
    noteImgUploads.clear();
    renderNoteUploadStrip();
    clearAllWbAssetUploads();
  }

  function putAssetBlobWithProgress(sha256, mime, encBytes, onProgress, ownerTask = null) {
    return new Promise((resolve, reject) => {
      if (!state.authProof) return reject(new Error(_t('asset.cloudKeyLocked')));
      const xhr = new XMLHttpRequest();
      const task = ownerTask || noteImgUploads.get(sha256);
      if (task) task.xhr = xhr;
      xhr.open('PUT', `/api/assets/${encodeURIComponent(sha256)}`, true);
      xhr.setRequestHeader('Authorization', `Bearer ${state.authProof}`);
      xhr.setRequestHeader('Content-Type', 'application/octet-stream');
      xhr.setRequestHeader('X-Original-Mime', mime);
      xhr.upload.onprogress = (ev) => {
        if (ev.lengthComputable && ev.total > 0 && typeof onProgress === 'function') {
          onProgress(ev.loaded / ev.total);
        }
      };
      xhr.onload = () => {
        if (task && task.xhr === xhr) task.xhr = null;
        if (xhr.status === 501) return reject(new Error(_t('asset.noR2File')));
        if (xhr.status === 429) return reject(new Error(_t('asset.quotaPauseFileUp')));
        if (xhr.status < 200 || xhr.status >= 300) return reject(new Error(_t('asset.upHttp', { status: xhr.status })));
        resolve();
      };
      xhr.onerror = () => {
        if (task && task.xhr === xhr) task.xhr = null;
        reject(new Error(_t('asset.netBroken')));
      };
      xhr.onabort = () => {
        if (task && task.xhr === xhr) task.xhr = null;
        reject(new Error(_t('asset.upCancelled')));
      };
      xhr.send(encBytes);
    });
  }

  async function runNoteImageBackgroundUpload(task, rawBytes) {
    if (!task) return;
    try {
      if (!state.assetKey || !state.authProof) throw new Error(_t('asset.cloudKeyLocked'));
      if (!task.encBytes) {
        task.status = 'encrypting';
        task.pct = 6;
        task.error = '';
        syncNoteImgUploadUi(task.sha256);
        if (rawBytes) {
          task.encBytes = await encryptAssetBlob(task.sha256, rawBytes);
          void idbCache.putBlob(task.sha256, task.encBytes.buffer.slice(0));
        } else {
          const cachedEnc = await idbCache.getBlob(task.sha256);
          if (!cachedEnc) throw new Error(_t('asset.cacheExpiredImg'));
          task.encBytes = new Uint8Array(cachedEnc);
        }
      }

      if (!noteImgUploads.has(task.sha256)) return; // wiped on lock
      task.status = 'uploading';
      task.pct = Math.max(task.pct, 10);
      task.error = '';
      syncNoteImgUploadUi(task.sha256);

      let lastPaintAt = 0;
      await putAssetBlobWithProgress(task.sha256, task.mime, task.encBytes, (ratio) => {
        const nextPct = Math.max(10, Math.min(95, Math.round(10 + ratio * 85)));
        const now = performance.now();
        if (nextPct !== task.pct && (now - lastPaintAt >= 60 || nextPct >= 95)) {
          lastPaintAt = now;
          task.pct = nextPct;
          syncNoteImgUploadUi(task.sha256);
        }
      });

      if (!noteImgUploads.has(task.sha256)) return;
      task.pct = 98;
      syncNoteImgUploadUi(task.sha256);
      await pushMutation('note_file_meta', task.sha256, task.meta, false);

      if (!noteImgUploads.has(task.sha256)) return;
      task.status = 'done';
      task.pct = 100;
      task.error = '';
      task.encBytes = null; // free ciphertext RAM once safely synced to R2 + D1
      syncNoteImgUploadUi(task.sha256);

      clearTimeout(task.doneTimer);
      task.doneTimer = setTimeout(() => {
        if (noteImgUploads.get(task.sha256) === task && task.status === 'done') {
          noteImgUploads.delete(task.sha256);
          syncNoteImgUploadUi(task.sha256);
        }
      }, 1500);
    } catch (err) {
      if (!noteImgUploads.has(task.sha256)) return;
      task.status = 'error';
      task.error = err?.message || _t('asset.upFailed');
      syncNoteImgUploadUi(task.sha256);
      showToast(_t('asset.imgUpRetryToast', { name: task.name }));
    }
  }

  window.retryNoteImageUpload = function retryNoteImageUpload(sha256) {
    const task = noteImgUploads.get(String(sha256 || '').toLowerCase());
    if (!task || task.status === 'uploading' || task.status === 'encrypting') return;
    task.status = 'uploading';
    task.pct = 8;
    task.error = '';
    syncNoteImgUploadUi(task.sha256);
    void runNoteImageBackgroundUpload(task, null);
  };

  function retryFailedNoteImageUploadsOnOnline() {
    for (const task of noteImgUploads.values()) {
      if (task.status === 'error') {
        void runNoteImageBackgroundUpload(task, null);
      }
    }
    for (const task of wbAssetUploads.values()) {
      if (task.status === 'error') {
        void runWbAssetBackgroundUpload(task, null);
      }
    }
  }

  // ==================== OPTIMISTIC BACKGROUND WHITEBOARD ASSET UPLOADER (iOS Photos Ring Style) ====================
  // Persistent registry keyed by assetId so whiteboard image/attachment/voice uploads survive
  // switching boards, returning to gallery, switching tabs, or re-rendering canvas nodes!
  const wbAssetUploads = new Map(); // assetId -> { assetId, sha256, boardId, nodeId, kind, name, mime, size, blobUrl, status, pct, error, encBytes, meta, xhr, doneTimer, callbacks }
  const wbUploadListeners = new Set();

  function notifyWbUploadChange(taskOrAssetId) {
    for (const fn of wbUploadListeners) {
      try { fn(taskOrAssetId); } catch {}
    }
  }

  function clearAllWbAssetUploads() {
    for (const t of wbAssetUploads.values()) {
      if (t.doneTimer) clearTimeout(t.doneTimer);
      if (t.xhr) { try { t.xhr.abort(); } catch {} t.xhr = null; }
      if (t.encBytes) { try { t.encBytes.fill(0); } catch {} t.encBytes = null; }
    }
    wbAssetUploads.clear();
    notifyWbUploadChange(null);
  }

  async function runWbAssetBackgroundUpload(task, rawBytes) {
    if (!task) return;
    try {
      if (!state.assetKey || !state.authProof) throw new Error(_t('asset.cloudKeyLocked'));
      if (!task.encBytes) {
        task.status = 'encrypting';
        task.pct = 6;
        task.error = '';
        notifyWbUploadChange(task);
        if (rawBytes) {
          task.encBytes = await encryptAssetBlob(task.sha256, rawBytes);
          void idbCache.putBlob(task.sha256, task.encBytes.buffer.slice(0));
        } else {
          const cachedEnc = await idbCache.getBlob(task.sha256);
          if (!cachedEnc) throw new Error(_t('asset.cacheExpiredReup'));
          task.encBytes = new Uint8Array(cachedEnc);
        }
      }

      if (!wbAssetUploads.has(task.assetId)) return; // wiped on lock or node deleted
      task.status = 'uploading';
      task.pct = Math.max(task.pct, 10);
      task.error = '';
      notifyWbUploadChange(task);

      let lastPaintAt = 0;
      await putAssetBlobWithProgress(task.sha256, task.mime, task.encBytes, (ratio) => {
        const nextPct = Math.max(10, Math.min(95, Math.round(10 + ratio * 85)));
        const now = performance.now();
        if (nextPct !== task.pct && (now - lastPaintAt >= 60 || nextPct >= 95)) {
          lastPaintAt = now;
          task.pct = nextPct;
          notifyWbUploadChange(task);
        }
      }, task);

      if (!wbAssetUploads.has(task.assetId)) return;
      task.pct = 98;
      notifyWbUploadChange(task);

      state.wbAssetMetas.set(task.assetId, task.meta);
      await pushMutation('whiteboard_asset_meta', task.assetId, task.meta, false);

      if (!wbAssetUploads.has(task.assetId)) return;
      task.status = 'done';
      task.pct = 100;
      task.error = '';
      task.encBytes = null; // free ciphertext RAM once safely synced to R2 + D1
      try { task.callbacks?.onDone?.(task); } catch {}
      notifyWbUploadChange(task);

      clearTimeout(task.doneTimer);
      task.doneTimer = setTimeout(() => {
        if (wbAssetUploads.get(task.assetId) === task && task.status === 'done') {
          wbAssetUploads.delete(task.assetId);
          notifyWbUploadChange(task);
        }
      }, 1500);
    } catch (err) {
      if (!wbAssetUploads.has(task.assetId)) return;
      task.status = 'error';
      task.error = err?.message || _t('asset.upFailed');
      try { task.callbacks?.onError?.(task, err); } catch {}
      notifyWbUploadChange(task);
      const hint = task.kind === 'voice' ? _t('asset.voiceRetryHint') : _t('asset.ringRetryHint');
      showToast(_t('asset.namedUpFailed', { name: task.name, hint }));
    }
  }

  const wbUploadManager = {
    get(assetId) {
      return wbAssetUploads.get(String(assetId || '')) || null;
    },
    listForBoard(boardId) {
      const out = [];
      for (const t of wbAssetUploads.values()) {
        if (!boardId || t.boardId === boardId) out.push(t);
      }
      return out;
    },
    getBoardSummary(boardId) {
      const list = wbUploadManager.listForBoard(boardId);
      if (!list.length) return null;
      const errCnt = list.filter((t) => t.status === 'error').length;
      const active = list.filter((t) => t.status === 'encrypting' || t.status === 'uploading');
      const avgPct = Math.round(list.reduce((s, t) => s + (t.pct || 0), 0) / list.length);
      return {
        boardId,
        count: list.length,
        status: errCnt > 0 ? 'error' : active.length > 0 ? 'uploading' : 'done',
        pct: active.length > 0 ? Math.min(99, avgPct) : 100,
        error: errCnt > 0 ? _t('asset.nItemsFailed', { n: errCnt }) : '',
        kind: 'file',
      };
    },
    async prepare(file, opts = {}) {
      if (!file) throw new Error(_t('asset.noFileSelected'));
      if (!state.assetKey || !state.authProof) throw new Error(_t('asset.cloudKeyLocked'));
      const raw = new Uint8Array(await file.arrayBuffer());
      if (raw.byteLength === 0 || raw.byteLength > 24 * 1024 * 1024) {
        throw new Error(_t('asset.fileSizeRange'));
      }
      const digest = await crypto.subtle.digest('SHA-256', raw);
      const sha256 = bytesToHex(new Uint8Array(digest));
      const mime = String(opts.mimeOverride || file.type || detectImageMime(raw, file.name) || 'application/octet-stream');
      let blobUrl = assetUrlCache.get(sha256);
      if (!blobUrl) {
        blobUrl = URL.createObjectURL(new Blob([raw], { type: mime }));
        assetUrlCache.set(sha256, blobUrl);
      }
      const ext = (String(file.name || '').split('.').pop() || 'png').toLowerCase().replace(/[^a-z0-9]/g, '') || 'png';
      const assetId = (typeof opts.assetId === 'string' && opts.assetId.trim())
        ? opts.assetId.trim()
        : `wb_asset_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${ext}`;
      const meta = { asset_id: assetId, sha256, mime, size: raw.byteLength };
      const task = {
        assetId,
        sha256,
        boardId: String(opts.boardId || ''),
        nodeId: String(opts.nodeId || ''),
        kind: opts.kind || 'image',
        name: file.name || `asset.${ext}`,
        mime,
        size: raw.byteLength,
        blobUrl,
        status: 'encrypting',
        pct: 4,
        error: '',
        encBytes: null,
        meta,
        xhr: null,
        doneTimer: null,
        callbacks: opts.callbacks || null,
      };
      wbAssetUploads.set(assetId, task);
      notifyWbUploadChange(task);
      return { task, raw };
    },
    start(task, raw, callbacks = null) {
      if (!task) return;
      if (callbacks) task.callbacks = callbacks;
      void runWbAssetBackgroundUpload(task, raw);
    },
    retry(assetId) {
      const task = wbAssetUploads.get(String(assetId || ''));
      if (!task || task.status === 'uploading' || task.status === 'encrypting') return false;
      task.status = 'uploading';
      task.pct = 8;
      task.error = '';
      notifyWbUploadChange(task);
      void runWbAssetBackgroundUpload(task, null);
      return true;
    },
    cancel(assetId) {
      const id = String(assetId || '');
      const task = wbAssetUploads.get(id);
      if (!task) return;
      if (task.doneTimer) clearTimeout(task.doneTimer);
      if (task.xhr) { try { task.xhr.abort(); } catch {} task.xhr = null; }
      if (task.encBytes) { try { task.encBytes.fill(0); } catch {} task.encBytes = null; }
      wbAssetUploads.delete(id);
      notifyWbUploadChange(task);
    },
    onChange(fn) {
      if (typeof fn === 'function') wbUploadListeners.add(fn);
      return () => wbUploadListeners.delete(fn);
    },
    buildRingHtml(task, compact = false, allowRetry = true) {
      if (!task) return '';
      const retryExpr = allowRetry && task.assetId
        ? `RacoonWb.retryAssetUpload('${escHtml(task.assetId)}')`
        : 'void 0';
      return buildImgUploadRingHtml(task, compact, retryExpr);
    },
  };

  async function prepareOptimisticNoteImage(file, noteHash) {
    if (!file) throw new Error(_t('asset.noImgSelected'));
    if (!state.assetKey || !state.authProof) throw new Error(_t('asset.cloudKeyLocked'));
    const raw = new Uint8Array(await file.arrayBuffer());
    if (raw.byteLength === 0 || raw.byteLength > 24 * 1024 * 1024) {
      throw new Error(_t('asset.imgSizeRange'));
    }
    const digest = await crypto.subtle.digest('SHA-256', raw);
    const sha256 = bytesToHex(new Uint8Array(digest));
    const mime = file.type || detectImageMime(raw, file.name);
    let blobUrl = assetUrlCache.get(sha256);
    if (!blobUrl) {
      blobUrl = URL.createObjectURL(new Blob([raw], { type: mime }));
      assetUrlCache.set(sha256, blobUrl);
    }
    const now = Date.now();
    const ext = (mime.split('/')[1] || 'png').replace(/[^a-z0-9]/gi, '').toLowerCase() || 'png';
    const cleanName = (file.name || `photo-${now}.${ext}`).replace(/[\[\]\(\)\r\n]/g, '_');
    const meta = {
      hash: sha256,
      name: cleanName,
      mime,
      size: raw.byteLength,
      last_modified: Number(file.lastModified || now),
      create_date: now,
      update_date: now,
    };
    const task = {
      sha256,
      name: cleanName,
      mime,
      size: raw.byteLength,
      noteHash: noteHash || state.activeNoteHash || '',
      blobUrl,
      status: 'encrypting',
      pct: 4,
      error: '',
      encBytes: null,
      meta,
      xhr: null,
      doneTimer: null,
    };
    noteImgUploads.set(sha256, task);
    return { task, raw };
  }

  function insertMarkdownAtNoteCursor(snippet) {
    if (!state.activeNoteHash) return;
    if (isWebWysiwygActive() && webWysiwyg.ctrl) {
      const m = String(snippet || '').trim().match(/^!\[([^\]]*)\]\(([^)]+)\)$/);
      if (m) {
        webWysiwyg.ctrl.insertImage(m[2], m[1] || 'image');
      } else {
        webWysiwyg.ctrl.insertText(snippet);
      }
      const flushed = webWysiwyg.ctrl.flush();
      if (typeof flushed === 'string') {
        handleWebWysiwygLocalChange(flushed);
      }
      scheduleWebAutoSave();
      return;
    }
    const ed = webMonaco.editor;
    if (ed && !state.noteReadMode) {
      const sel = ed.getSelection();
      if (sel) {
        ed.executeEdits('note-img-upload', [{ range: sel, text: snippet, forceMoveMarkers: true }]);
        if (webMonaco.iosBridge) {
          try { webMonaco.iosBridge.focus({ preventScroll: true }); } catch {}
        } else {
          ed.focus();
        }
      } else {
        const cur = getActiveNoteContent();
        setActiveNoteContent((cur ? cur + '\n' : '') + snippet, true);
      }
    } else {
      const cur = getActiveNoteContent();
      const next = (cur ? cur.replace(/\s*$/, '\n\n') : '') + snippet.trim() + '\n';
      setActiveNoteDraftContent(next);
      setActiveNoteContent(next, true);
      if (state.noteReadMode && $('notePreviewBox')) {
        $('notePreviewBox').innerHTML = renderMarkdown(next);
        hydrateNoteImages($('notePreviewBox'));
      }
    }
    if (typeof syncWebCollabFromEditor === 'function') syncWebCollabFromEditor();
    scheduleWebAutoSave();
  }

  window.triggerNoteImageUpload = function triggerNoteImageUpload() {
    if (!state.activeNoteHash) return showToast(_t('note.openOrNewFirst'));
    const picker = $('noteImagePicker');
    if (!picker) return;
    picker.value = '';
    picker.click();
  };

  window.handleNoteImageInput = async function handleNoteImageInput(ev) {
    const files = Array.from(ev?.target?.files || []).filter((f) => f && (/^image\//i.test(f.type) || /\.(png|jpe?g|webp|gif|heic)$/i.test(f.name || '')));
    if (!files.length) return;
    await uploadAndInsertNoteImages(files);
  };

  async function uploadAndInsertNoteImages(files) {
    const targetNoteHash = state.activeNoteHash;
    if (!targetNoteHash || !files.length) return;
    const prepared = [];
    for (const file of files) {
      try {
        const item = await prepareOptimisticNoteImage(file, targetNoteHash);
        // 0ms optimistic insert: image renders immediately via local blob URL while encrypting & uploading silently in background!
        insertMarkdownAtNoteCursor(`\n![${item.task.name}](${item.task.sha256})\n`);
        prepared.push(item);
      } catch (err) {
        showToast(err?.message || _t('asset.imgProcessFailed'));
      }
    }
    if (prepared.length > 0) {
      renderNoteUploadStrip();
      void saveActiveNote(true);
      // Kick off silent background uploads (do NOT block editor, preview, or note switching!)
      for (const item of prepared) {
        syncNoteImgUploadUi(item.task.sha256);
        void runNoteImageBackgroundUpload(item.task, item.raw);
      }
    }
  }

  window.addEventListener('paste', (ev) => {
    if (!state.authProof || state.activeTab !== 'notes' || !state.activeNoteHash) return;
    if (!$('modalMask')?.classList.contains('hidden') || !$('spotlightMask')?.classList.contains('hidden')) return;
    const items = Array.from(ev.clipboardData?.items || []);
    const imgFiles = items
      .filter((it) => it.kind === 'file' && /^image\//i.test(it.type))
      .map((it) => it.getAsFile())
      .filter(Boolean);
    if (imgFiles.length > 0) {
      ev.preventDefault();
      void uploadAndInsertNoteImages(imgFiles);
    }
  });

  function pumpNoteImageQueue() {
    while (noteImgActiveCount < MAX_IMG_CONCURRENCY && noteImgQueue.length > 0) {
      const wrap = noteImgQueue.shift();
      if (!wrap || !wrap.isConnected) continue;
      if (wrap.getAttribute('data-img-state') !== 'queued') continue;
      // Bandwidth guard: if user already scrolled past this image before fetch started, skip it!
      if (!noteImgVisibleSet.has(wrap) && !wrap.hasAttribute('data-force-load')) {
        wrap.setAttribute('data-img-state', 'idle');
        continue;
      }
      wrap.setAttribute('data-img-state', 'loading');
      noteImgActiveCount++;
      void executeNoteImageLoad(wrap).finally(() => {
        noteImgActiveCount = Math.max(0, noteImgActiveCount - 1);
        pumpNoteImageQueue();
      });
    }
  }

  async function executeNoteImageLoad(wrap) {
    const imgEl = wrap.querySelector('.md-img-el');
    const phEl = wrap.querySelector('.md-img-ph');
    const hash = wrap.getAttribute('data-asset-hash');
    const extSrc = wrap.getAttribute('data-ext-src');
    const altName = imgEl?.getAttribute('alt') || '';
    if (!imgEl) return;

    if (phEl) {
      phEl.classList.remove('error');
      phEl.innerHTML = `<span class="scroll-spin"></span><span>${escHtml(hash ? _t('asset.imgDecryptLoading') : _t('asset.imgLoading'))}</span>`;
    }
    try {
      const finalUrl = hash ? await loadEncryptedAssetUrl(hash, altName) : extSrc;
      if (!wrap.isConnected) return;
      await new Promise((resolve, reject) => {
        imgEl.onload = () => resolve();
        imgEl.onerror = () => reject(new Error(_t('asset.imgDecodeFailed')));
        imgEl.src = finalUrl;
      });
      if (!wrap.isConnected) return;
      wrap.setAttribute('data-img-state', 'loaded');
      wrap.classList.add('loaded');
      syncPreviewUploadRingOnWrap(wrap);
    } catch (err) {
      if (!wrap.isConnected) return;
      wrap.setAttribute('data-img-state', 'error');
      if (phEl) {
        phEl.classList.add('error');
        phEl.innerHTML = `<span>${escHtml(_t('asset.failedRetry', { err: err?.message || _t('asset.imgLoadFailed') }))}</span>`;
      }
    }
  }

  window.retryNoteImage = function retryNoteImage(phEl) {
    const wrap = phEl?.closest?.('.md-img-wrap');
    if (!wrap || wrap.getAttribute('data-img-state') !== 'error') return;
    wrap.setAttribute('data-force-load', '1');
    wrap.setAttribute('data-img-state', 'queued');
    noteImgQueue.unshift(wrap);
    pumpNoteImageQueue();
  };

  function hydrateNoteImages(container) {
    if (noteImgObserver) { noteImgObserver.disconnect(); noteImgObserver = null; }
    noteImgVisibleSet.clear();
    noteImgQueue = [];
    if (!container) return;
    const wraps = Array.from(container.querySelectorAll('.md-img-wrap[data-asset-hash], .md-img-wrap[data-ext-src]'));
    if (!wraps.length) return;
    // Immediately inherit any in-flight or failed background upload rings onto rendered image cards!
    wraps.forEach((w) => syncPreviewUploadRingOnWrap(w));

    const enqueueIfNeeded = (wrap) => {
      const st = wrap.getAttribute('data-img-state');
      if (st === 'idle' || !st) {
        wrap.setAttribute('data-img-state', 'queued');
        // Prioritize already-cached images instantly; queue network fetches cleanly
        const h = wrap.getAttribute('data-asset-hash');
        if (h && assetUrlCache.has(h)) noteImgQueue.unshift(wrap);
        else noteImgQueue.push(wrap);
        pumpNoteImageQueue();
      }
    };

    if ('IntersectionObserver' in window) {
      const root = $('noteScroll') || null;
      noteImgObserver = new IntersectionObserver((entries) => {
        for (const en of entries) {
          if (en.isIntersecting) {
            noteImgVisibleSet.add(en.target);
            enqueueIfNeeded(en.target);
          } else {
            noteImgVisibleSet.delete(en.target);
          }
        }
      }, { root, rootMargin: '120px 0px', threshold: 0.01 });
      wraps.forEach((w) => noteImgObserver.observe(w));
    } else {
      wraps.forEach((w) => { noteImgVisibleSet.add(w); enqueueIfNeeded(w); });
    }
  }

  window.openImgLightbox = function openImgLightbox(imgEl) {
    if (!imgEl || !imgEl.src) return;
    const lb = $('imgLightbox');
    const target = $('imgLightboxEl');
    if (!lb || !target) return;
    target.src = imgEl.src;
    target.alt = imgEl.alt || '';
    lb.classList.remove('hidden');
  };
  window.closeImgLightbox = function closeImgLightbox() {
    $('imgLightbox')?.classList.add('hidden');
  };

  // ==================== API ====================
  async function apiFetch(path, opts = {}) {
    const headers = { ...(opts.headers || {}) };
    if (state.authProof) headers['Authorization'] = `Bearer ${state.authProof}`;
    if (opts.body && !headers['Content-Type']) headers['Content-Type'] = 'application/json';
    const resp = await fetch(path, { ...opts, headers, cache: 'no-store' });
    const data = await resp.json().catch(() => ({}));
    if (resp.status === 429 && data.error === 'quota_stop_loss') {
      if (data.quota) { state.quota = data.quota; updateStopLossBanner(); }
      throw new Error(data.message || _t('sync.quotaStopLoss'));
    }
    if (!resp.ok) throw new Error(data.message || data.error || `HTTP ${resp.status}`);
    return data;
  }

  // ==================== BOOT, SINGLE-METHOD AUTH SWITCHER & FACE ID (WEBAUTHN PRF) ====================
  function isIosDevice() {
    const ua = navigator.userAgent || '';
    return /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && (navigator.maxTouchPoints || 0) > 1);
  }

  // ==================== PWA INSTALLABILITY, SERVICE WORKER & HOME SCREEN GUIDE ====================
  let deferredInstallPrompt = null;

  function isStandalonePwa() {
    try {
      return Boolean(window.navigator.standalone === true || window.matchMedia?.('(display-mode: standalone)')?.matches);
    } catch { return false; }
  }

  function measureSafeTopPx() {
    if (!document.body) return 0;
    const p = document.createElement('div');
    p.style.cssText = 'position:fixed;top:0;height:env(safe-area-inset-top,0px);visibility:hidden;pointer-events:none;';
    document.body.appendChild(p);
    const h = p.getBoundingClientRect().height || 0;
    p.remove();
    return h;
  }

  function syncStandaloneViewportHeight() {
    const installed = isStandalonePwa();
    document.documentElement.classList.toggle('is-standalone', installed);
    const isIphone = /iPhone|iPod/i.test(navigator.userAgent || '');
    const safeTopPx = installed ? measureSafeTopPx() : 0;
    const translucentSnap = installed && isIphone && safeTopPx > 20;
    document.documentElement.classList.toggle('has-translucent-sb', translucentSnap);
    if (translucentSnap) {
      const isPortrait = window.innerHeight >= window.innerWidth;
      const scrLong = Math.max(window.screen?.height || 0, window.screen?.width || 0);
      const scrShort = Math.min(window.screen?.height || 0, window.screen?.width || 0);
      const targetH = Math.max(window.innerHeight, isPortrait ? scrLong : scrShort);
      if (targetH > 400) {
        document.documentElement.style.setProperty('--pwa-full-h', `${targetH}px`);
      }
    } else {
      document.documentElement.style.removeProperty('--pwa-full-h');
    }
  }

  function updatePwaInstallButtons() {
    syncStandaloneViewportHeight();
    const installed = isStandalonePwa();
    const lockBtn = $('pwaLockBtn');
    if (lockBtn) {
      lockBtn.classList.toggle('hidden', installed);
    }
  }
  window.addEventListener('orientationchange', () => setTimeout(syncStandaloneViewportHeight, 120));
  window.addEventListener('resize', syncStandaloneViewportHeight);

  // ==================== MOBILE KEYBOARD & VIEWPORT RECOVERY (via ios-keyboard.js) ====================
  let iosKeyboardCtrl = null;
  let offlineSyncCtrl = null;
  function isTouchMobileViewport() {
    return iosKeyboardCtrl ? iosKeyboardCtrl.isTouchMobileViewport() : (isMobileView() && ('ontouchstart' in window || navigator.maxTouchPoints > 0));
  }
  function ensureMonacoIosBridgeEl(host) {
    return iosKeyboardCtrl ? iosKeyboardCtrl.ensureMonacoIosBridgeEl(host) : null;
  }
  function installMonacoIosPasteBridge(editor, monaco, host) {
    if (iosKeyboardCtrl) iosKeyboardCtrl.installMonacoIosPasteBridge(editor, monaco, host);
  }
  function isOfflinePushError(err) {
    if (offlineSyncCtrl) return offlineSyncCtrl.isOfflinePushError(err);
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
    return /Failed to fetch|NetworkError|Load failed|fetch|HTTP 50[234]|timeout|network|offline/i.test(String(err?.message || err || ''));
  }
  function flushOfflineOutbox(silent = false) {
    return offlineSyncCtrl ? offlineSyncCtrl.flushOfflineOutbox(silent) : Promise.resolve(0);
  }
  function pushMutation(entityType, entityId, obj, deleted = false, editMeta = null) {
    return offlineSyncCtrl ? offlineSyncCtrl.pushMutation(entityType, entityId, obj, deleted, editMeta) : Promise.resolve();
  }
  window.retryOfflineOutboxNow = async function retryOfflineOutboxNow() {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      showToast(_t('sync.stillOffline'));
      return 0;
    }
    const n = await flushOfflineOutbox(false);
    if (n > 0) await syncFromCloud(true);
    return n;
  };

  let pwaUpdateDismissed = false;
  function showPwaUpdatePill(newVer) {
    if (pwaUpdateDismissed) return;
    const pill = $('pwaUpdatePill');
    const txt = $('pwaUpdateText');
    if (!pill || !txt) return;
    txt.textContent = newVer ? _t('pwa.newVersionVer', { ver: newVer }) : _t('pwa.newVersion');
    pill.classList.remove('hidden');
  }
  window.dismissPwaUpdatePill = function dismissPwaUpdatePill() {
    pwaUpdateDismissed = true;
    $('pwaUpdatePill')?.classList.add('hidden');
  };
  window.applyPwaUpdateNow = async function applyPwaUpdateNow() {
    $('pwaUpdatePill')?.classList.add('hidden');
    showToast(_t('pwa.updating'));
    try {
      if ('serviceWorker' in navigator) {
        const reg = await navigator.serviceWorker.getRegistration('/');
        if (reg?.waiting) {
          reg.waiting.postMessage({ type: 'RACOON_SKIP_WAITING' });
        }
        if (reg?.active) {
          reg.active.postMessage({ type: 'RACOON_PURGE_SHELL' });
        }
        await reg?.update?.().catch(() => {});
      }
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.filter((k) => k.startsWith('racoon-pwa-shell')).map((k) => caches.delete(k)));
      }
    } catch {}
    setTimeout(() => location.reload(), 180);
  };

  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
    navigator.serviceWorker.addEventListener('message', (ev) => {
      const t = ev?.data?.type;
      if (t === 'RACOON_SHELL_UPDATED') {
        // Still on lock screen with empty password field -> silently reload once to apply new version
        const locked = !$('lockView')?.classList.contains('hidden');
        const typingPass = Boolean($('passInput')?.value);
        if (locked && !typingPass && !sessionStorage.getItem('rc_sw_reloaded')) {
          sessionStorage.setItem('rc_sw_reloaded', '1');
          location.reload();
        } else if (!locked) {
          showPwaUpdatePill('');
        }
      } else if (t === 'RACOON_MTLS_DENIED') {
        try { localStorage.removeItem('racoon_boot_meta_v1'); } catch {}
        state.keyslot = null;
        if ($('lockErr')) {
          $('lockErr').textContent = _t('lock.mtlsDenied');
          $('lockErr').classList.remove('hidden');
        }
      }
    });
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {});
    });
  }
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    updatePwaInstallButtons();
  });
  window.addEventListener('appinstalled', () => {
    deferredInstallPrompt = null;
    updatePwaInstallButtons();
    if (state.activeTab === 'quota' && state.quota) renderQuota();
    showToast(_t('pwa.installedToast'));
  });
  updatePwaInstallButtons();

  window.openPwaInstallGuide = async function openPwaInstallGuide() {
    if (isStandalonePwa()) {
      showToast(_t('pwa.alreadyStandalone'));
      return;
    }
    // Android Chrome / Desktop Chrome / Edge: trigger native 1-click install prompt directly
    if (deferredInstallPrompt) {
      try {
        deferredInstallPrompt.prompt();
        const choice = await deferredInstallPrompt.userChoice;
        deferredInstallPrompt = null;
        if (choice?.outcome === 'accepted') showToast(_t('pwa.installingToast'));
        return;
      } catch {}
    }

    const ua = navigator.userAgent || '';
    const ios = isIosDevice();
    const isIosChrome = ios && /CriOS/i.test(ua);
    const shareIco = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12M7.5 7.5 12 3l4.5 4.5"/><path d="M5 12v6a3 3 0 0 0 3 3h8a3 3 0 0 0 3-3v-6"/></svg>`;
    const addSqIco = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="4"/><path d="M12 8v8M8 12h8"/></svg>`;
    const checkIco = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>`;

    let stepsHtml = '';
    if (ios && !isIosChrome) {
      stepsHtml = `
        <div class="pwa-step-row">
          <div class="pwa-step-ico">${shareIco}</div>
          <div>
            <div class="pwa-step-txt">${_t('pwa.iosSafariStep1')}</div>
            <div class="pwa-step-sub">${escHtml(_t('pwa.iosSafariStep1Sub'))}</div>
          </div>
        </div>
        <div class="pwa-step-row">
          <div class="pwa-step-ico">${addSqIco}</div>
          <div>
            <div class="pwa-step-txt">${_t('pwa.iosSafariStep2')}</div>
            <div class="pwa-step-sub">${escHtml(_t('pwa.iosSafariStep2Sub'))}</div>
          </div>
        </div>
        <div class="pwa-step-row">
          <div class="pwa-step-ico">${checkIco}</div>
          <div>
            <div class="pwa-step-txt">${_t('pwa.iosSafariStep3')}</div>
            <div class="pwa-step-sub">${escHtml(_t('pwa.iosSafariStep3Sub'))}</div>
          </div>
        </div>`;
    } else if (isIosChrome) {
      stepsHtml = `
        <div class="pwa-step-row">
          <div class="pwa-step-ico">${shareIco}</div>
          <div>
            <div class="pwa-step-txt">${_t('pwa.iosOtherStep1')}</div>
            <div class="pwa-step-sub">${escHtml(_t('pwa.iosOtherStep1Sub'))}</div>
          </div>
        </div>
        <div class="pwa-step-row">
          <div class="pwa-step-ico">${addSqIco}</div>
          <div>
            <div class="pwa-step-txt">${_t('pwa.iosOtherStep2')}</div>
            <div class="pwa-step-sub">${escHtml(_t('pwa.iosOtherStep2Sub'))}</div>
          </div>
        </div>`;
    } else {
      stepsHtml = `
        <div class="pwa-step-row">
          <div class="pwa-step-ico">${addSqIco}</div>
          <div>
            <div class="pwa-step-txt">${escHtml(_t('pwa.otherStep1'))}</div>
            <div class="pwa-step-sub">${escHtml(_t('pwa.otherStep1Sub'))}</div>
          </div>
        </div>`;
    }

    openModal(`
      <div class="vd-nav">
        <span style="font-size:15px;font-weight:600;color:#FFFFFF;">${escHtml(_t('pwa.guideTitle'))}</span>
        <button type="button" class="vd-nav-btn" onclick="closeModal()">${escHtml(_t('common.done'))}</button>
      </div>
      <div class="pwa-guide-hero">
        <img class="pwa-guide-ico" src="/apple-touch-icon.png" alt="Racoon" />
        <div class="vd-hero-info">
          <div class="vd-hero-title">Racoon</div>
          <div class="vd-hero-sub">${escHtml(_t('pwa.guideSub'))}</div>
        </div>
      </div>
      <div class="vd-group">${stepsHtml}</div>
    `, 'detail');
  };

  function getAvailableAuthModes() {
    const ios = isIosDevice();
    const modes = [];
    if (state.passkeyEnabled) {
      modes.push({
        id: 'faceid',
        title: ios ? _t('lock.authFaceIdTitle') : _t('lock.authBioTitle'),
        btnText: ios ? _t('lock.authFaceIdBtn') : _t('lock.authBioBtn'),
        sub: ios ? _t('lock.authFaceIdSub') : _t('lock.authBioSub'),
        ico: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M7 3H5a2 2 0 0 0-2 2v2M17 3h2a2 2 0 0 1 2 2v2M7 21H5a2 2 0 0 1-2-2v-2M17 21h2a2 2 0 0 0 2-2v-2"/><path d="M9 9.5v1.5M15 9.5v1.5M12 9.5v3.2a.8.8 0 0 1-.8.8h-.5M9.2 15.6c.8.8 1.8 1.2 2.8 1.2s2-.4 2.8-1.2"/></svg>`,
      });
    }
    modes.push({
      id: 'password',
      title: _t('lock.authPassTitle'),
      btnText: _t('lock.unlock'),
      sub: _t('lock.authPassSub'),
      ico: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="15" r="4"/><path d="m10.85 12.15 7.4-7.4M16 7l2 2M18.5 4.5l2 2"/></svg>`,
    });
    return modes;
  }

  function pickDefaultAuthMode() {
    // Prioritize Face ID ONLY on iOS when Face ID / Passkey is bound; otherwise default to master password
    if (isIosDevice() && state.passkeyEnabled) return 'faceid';
    return 'password';
  }

  function renderAuthMode(mode) {
    const modes = getAvailableAuthModes();
    const exists = modes.some((m) => m.id === mode);
    state.activeAuthMode = exists ? mode : 'password';
    state.altAuthOpen = false;

    const faceInfo = modes.find((m) => m.id === 'faceid');
    if (faceInfo && $('faceIdBtnTxt')) {
      $('faceIdBtnTxt').textContent = faceInfo.btnText;
    }

    $('authModeFaceId').classList.toggle('hidden', state.activeAuthMode !== 'faceid');
    $('unlockForm').classList.toggle('hidden', state.activeAuthMode !== 'password');
    $('lockErr').classList.add('hidden');
    if (state.activeAuthMode === 'faceid') {
      prefetchPasskeyAuthOptions(false);
    }

    // Only list NON-CURRENT login methods in "其他登录方式"
    const others = modes.filter((m) => m.id !== state.activeAuthMode);
    if (others.length > 0) {
      $('altAuthWrap').classList.remove('hidden');
      $('altAuthTrigger').classList.remove('open');
      $('altAuthList').classList.add('hidden');
      $('altAuthList').innerHTML = others.map((m) => `
        <button type="button" class="alt-auth-opt" onclick="selectAuthMode('${m.id}')">
          <span class="alt-opt-ico">${m.ico}</span>
          <span class="alt-opt-body">
            <div class="alt-opt-title">${escHtml(m.title)}</div>
            <div class="alt-opt-sub">${escHtml(m.sub)}</div>
          </span>
          <svg class="alt-opt-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"/></svg>
        </button>`).join('');
    } else {
      $('altAuthWrap').classList.add('hidden');
      $('altAuthList').classList.add('hidden');
    }

    if (state.activeAuthMode === 'password') {
      setTimeout(() => $('passInput')?.focus(), 70);
    }
  }

  window.toggleAltAuthMenu = function toggleAltAuthMenu() {
    state.altAuthOpen = !state.altAuthOpen;
    $('altAuthTrigger').classList.toggle('open', state.altAuthOpen);
    $('altAuthList').classList.toggle('hidden', !state.altAuthOpen);
  };

  window.selectAuthMode = function selectAuthMode(mode) {
    renderAuthMode(mode);
  };

  function shortCredId(credId) {
    const s = String(credId || '');
    if (!s) return '—';
    if (s.length <= 10) return s;
    return `${s.slice(0, 4)}…${s.slice(-4)}`;
  }

  function getPasskeyDeviceMeta(label) {
    const text = String(label || '');
    if (/iPhone|Android|手机/i.test(text)) {
      return {
        kind: 'phone',
        icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="2.5" width="12" height="19" rx="2.5"/><path d="M10.5 5.5h3"/><circle cx="12" cy="18" r=".8" fill="currentColor" stroke="none"/></svg>`,
      };
    }
    if (/iPad|Tablet/i.test(text)) {
      return {
        kind: 'tablet',
        icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="2.5" width="16" height="19" rx="2.5"/><circle cx="12" cy="18" r=".8" fill="currentColor" stroke="none"/></svg>`,
      };
    }
    if (/Mac|Windows|Linux|Desktop|桌面|电脑|Chrome|Edge|Opera/i.test(text)) {
      return {
        kind: 'desktop',
        icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M2 20h20"/></svg>`,
      };
    }
    return {
      kind: 'generic',
      icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M7 3H5a2 2 0 0 0-2 2v2M17 3h2a2 2 0 0 1 2 2v2M7 21H5a2 2 0 0 1-2-2v-2M17 21h2a2 2 0 0 0 2-2v-2"/><path d="M9 9.5v1.5M15 9.5v1.5M12 9.5v3.2a.8.8 0 0 1-.8.8h-.5M9.2 15.6c.8.8 1.8 1.2 2.8 1.2s2-.4 2.8-1.2"/></svg>`,
    };
  }

  function formatPasskeyDisplayTitle(label) {
    const raw = String(label || '').trim();
    if (!raw) return _t('auth.bioDevice');
    // Strip verbose mTLS prefix like "电脑web端 · Mac Chrome" since device type is shown as an icon
    const parts = raw.split(/\s*·\s*/);
    if (parts.length === 2 && /^(Mac|iPhone|iPad|Windows|Android|Linux|桌面端|浏览器设备|Browser|Desktop)\b/i.test(parts[1])) {
      return parts[1];
    }
    return raw;
  }

  function detectDeviceLabel() {
    const ua = navigator.userAgent || '';
    const blink = isBlinkEngine();
    const uadPlat = (navigator.userAgentData && typeof navigator.userAgentData.platform === 'string')
      ? navigator.userAgentData.platform
      : '';
    const navPlat = navigator.platform || '';

    let os = _t('common.browserDevice');
    if (blink) {
      if (/mac/i.test(uadPlat) || /Mac/i.test(navPlat) || /Macintosh|Mac OS/.test(ua)) os = 'Mac';
      else if (/win/i.test(uadPlat) || /Win/i.test(navPlat) || /Windows/.test(ua)) os = 'Windows';
      else if (/android/i.test(uadPlat) || /Android/.test(ua)) os = 'Android';
      else if (/linux/i.test(uadPlat) || /Linux/i.test(navPlat)) os = 'Linux';
      else os = _t('common.desktopClient');
    } else {
      os = /iPhone/.test(ua) ? 'iPhone'
        : /iPad/.test(ua) ? 'iPad'
        : /Macintosh|Mac OS/.test(ua) ? 'Mac'
        : /Android/.test(ua) ? 'Android'
        : /Windows/.test(ua) ? 'Windows' : _t('common.browserDevice');
    }

    let br = 'Web';
    if (blink) {
      const brands = Array.isArray(navigator.userAgentData?.brands)
        ? navigator.userAgentData.brands.map((b) => b.brand || '').join(' ')
        : '';
      if (/Edg|Edge/i.test(ua) || /Edge/i.test(brands)) br = 'Edge';
      else if (/OPR|Opera/i.test(ua) || /Opera/i.test(brands)) br = 'Opera';
      else br = 'Chrome';
    } else if (/CriOS|Chrome/.test(ua) && !/Edg/.test(ua)) {
      br = 'Chrome';
    } else if (/Edg/.test(ua)) {
      br = 'Edge';
    } else if (/Safari/.test(ua)) {
      br = isStandalonePwa() ? 'PWA' : 'Safari';
    }

    return `${os} ${br}`;
  }

  function shakeLockPanel(msg) {
    $('lockEmblem').classList.remove('busy');
    const panel = $('lockPanel');
    panel.classList.remove('shaking');
    void panel.offsetWidth;
    panel.classList.add('shaking');
    $('lockErr').textContent = msg;
    $('lockErr').classList.remove('hidden');
  }

  async function applyCipherRecordsBatch(records) {
    const decrypted = await Promise.all(
      records.map(async (rec) => {
        if (rec.deleted || !rec.ciphertext_b64) return { rec, obj: null };
        try { return { rec, obj: await decryptRecord(rec.entity_type, rec.entity_id, rec.ciphertext_b64) }; }
        catch { return { rec, obj: null, err: true }; }
      })
    );
    let touchedNotes = false, touchedWb = false, touchedBm = false, touchedVault = false, count = 0;
    for (const item of decrypted) {
      const rec = item.rec;
      const entityKey = `${rec.entity_type}:${rec.entity_id}`;
      let deferCursorAdvance = false;
      if (rec.deleted) {
        if (rec.entity_type === 'note') { state.notes.delete(rec.entity_id); state.trashedNotes.delete(rec.entity_id); touchedNotes = true; }
        else if (rec.entity_type === 'note_tags') { state.noteTags.delete(rec.entity_id); touchedNotes = true; }
        else if (rec.entity_type === 'whiteboard') { state.whiteboards.delete(rec.entity_id); touchedWb = true; }
        else if (rec.entity_type === 'whiteboard_asset_meta') { state.wbAssetMetas.delete(rec.entity_id); }
        else if (rec.entity_type === 'whiteboard_snapshot') { state.wbSnapshots.delete(rec.entity_id); }
        else if (rec.entity_type === 'bookmark_space') { state.bmSpaces.delete(rec.entity_id); touchedBm = true; }
        else if (rec.entity_type === 'bookmark_category') { state.bmCategories.delete(rec.entity_id); touchedBm = true; }
        else if (rec.entity_type === 'bookmark_item') { state.bmItems.delete(rec.entity_id); touchedBm = true; }
        else if (rec.entity_type === 'vault_item') { state.vaultItems.delete(rec.entity_id); state.trashedVaultItems.delete(rec.entity_id); touchedVault = true; }
        count++;
      } else if (item.obj) {
        const obj = item.obj;
        if (rec.entity_type === 'note') {
          if (obj.is_delete) {
            state.notes.delete(rec.entity_id);
            state.trashedNotes.set(rec.entity_id, obj);
          } else {
            state.trashedNotes.delete(rec.entity_id);
            const isEditingActiveNote =
              rec.entity_id === state.activeNoteHash &&
              (webAutoSaveDirty || noteSaveInFlightHash === rec.entity_id || webCollab.localDirty);
            if (isEditingActiveNote) {
              const mySession = offlineSyncCtrl?.getWriterSessionId?.() || '';
              const isOwnEcho = Boolean(mySession) && obj.__writer_session === mySession;
              // Never clobber an actively-edited local draft with an older pull record!
              // If the pulled record came from ANOTHER device, also hold cursorMap back so the next
              // serialized saveActiveNote triggers a lossless Yjs CRDT merge instead of force-overwriting.
              if (!isOwnEcho) deferCursorAdvance = true;
            } else {
              state.notes.set(rec.entity_id, obj);
            }
          }
          touchedNotes = true;
        } else if (rec.entity_type === 'note_tags') {
          const nh = obj.note_hash || rec.entity_id;
          const tags = Array.isArray(obj.tags) ? obj.tags.map((t) => String(t || '').trim()).filter(Boolean) : [];
          if (tags.length) state.noteTags.set(nh, tags);
          else state.noteTags.delete(nh);
          touchedNotes = true;
        } else if (rec.entity_type === 'whiteboard') {
          const viewingLive = window.RacoonWb?.getActiveBoardId?.() === rec.entity_id
            && (window.RacoonWb?.isCollabSynced?.() || window.RacoonWb?.isInCanvas?.());
          const prevWb = state.whiteboards.get(rec.entity_id);
          if (viewingLive && prevWb?.doc_json) {
            state.whiteboards.set(rec.entity_id, { ...obj, doc_json: prevWb.doc_json, node_count: prevWb.node_count });
          } else {
            state.whiteboards.set(rec.entity_id, obj);
          }
          touchedWb = true;
        } else if (rec.entity_type === 'whiteboard_asset_meta') {
          if (obj.asset_id && obj.sha256) {
            state.wbAssetMetas.set(obj.asset_id, obj);
            window.RacoonWb?.onAssetMetaReady?.(obj.asset_id);
          }
        } else if (rec.entity_type === 'whiteboard_snapshot') {
          if (obj.id && obj.board_id) state.wbSnapshots.set(obj.id, obj);
        } else if (rec.entity_type === 'bookmark_space') { state.bmSpaces.set(rec.entity_id, obj); touchedBm = true; }
        else if (rec.entity_type === 'bookmark_category') { state.bmCategories.set(rec.entity_id, obj); touchedBm = true; }
        else if (rec.entity_type === 'bookmark_item') { state.bmItems.set(rec.entity_id, obj); touchedBm = true; }
        else if (rec.entity_type === 'vault_item') {
          if (obj.deleted_at) {
            state.vaultItems.delete(rec.entity_id);
            state.trashedVaultItems.set(rec.entity_id, obj);
          } else {
            state.trashedVaultItems.delete(rec.entity_id);
            state.vaultItems.set(rec.entity_id, obj);
          }
          touchedVault = true;
        }
        count++;
      }
      if (!deferCursorAdvance) {
        const prevRev = Number(state.cursorMap.get(entityKey) ?? -1);
        if (rec.rev >= prevRev) state.cursorMap.set(entityKey, rec.rev);
      }
    }
    if (touchedNotes) dirtyTabs.add('notes');
    if (touchedWb) dirtyTabs.add('whiteboards');
    if (touchedBm) dirtyTabs.add('bookmarks');
    if (touchedVault) dirtyTabs.add('vault');
    return count;
  }

  async function hydrateFromCipherCache() {
    if (!state.cacheEnabled || !state.recordKey) return 0;
    const cached = await idbCache.loadCiphertexts(state.saltB64);
    if (!cached.records.length) return 0;
    const n = await applyCipherRecordsBatch(cached.records);
    if (cached.latestRev > state.latestRev) state.latestRev = cached.latestRev;
    if (n > 0) state.syncProgress.initialLoad = false;
    $('revBadge').textContent = `#${state.latestRev}`;
    if ($('mobileRevBadge')) $('mobileRevBadge').textContent = `#${state.latestRev}`;
    updateCounts();
    if (dirtyTabs.has(state.activeTab)) renderTab(state.activeTab);
    return n;
  }

  async function refreshCacheStats() {
    state.cacheStats = await idbCache.getStats();
    if ($('lockCacheChip')) {
      $('lockCacheChip').textContent = state.cacheEnabled ? _t('lock.chipCache') : _t('lock.chipMemOnly');
    }
    if (state.activeTab === 'quota' && state.quota) renderQuota();
  }

  async function finishUnlockWithSmk(smkBytes, saltB64, authProof, serverMeta) {
    const salt = b64ToBytes(saltB64);
    const recKeyBytes = await hkdf32(smkBytes, salt, 'racoon-records-v1');
    const assetKeyBytes = await hkdf32(smkBytes, salt, 'racoon-assets-v1');
    const collabKeyBytes = await hkdf32(smkBytes, salt, 'racoon-collab-v1');
    state.smkRaw = new Uint8Array(smkBytes);
    state.saltB64 = saltB64;
    state.recordKey = await crypto.subtle.importKey('raw', recKeyBytes, 'AES-GCM', false, ['encrypt', 'decrypt']);
    state.assetKey = await crypto.subtle.importKey('raw', assetKeyBytes, 'AES-GCM', false, ['encrypt', 'decrypt']);
    state.collabKey = await crypto.subtle.importKey('raw', collabKeyBytes, 'AES-GCM', false, ['encrypt', 'decrypt']);
    recKeyBytes.fill(0); assetKeyBytes.fill(0); collabKeyBytes.fill(0);
    state.authProof = authProof;
    if (serverMeta?.version) state.serverVersion = serverMeta.version;
    $('passInput').value = '';

    // Signature shackle pop + iris bloom + frost dissolve
    // Schedule lock-screen dissolve IMMEDIATELY so slow/blocked IndexedDB (e.g. Chrome Incognito)
    // can NEVER trap the user behind the lock screen once decryption keys are verified!
    $('lockEmblem').classList.remove('busy');
    $('lockEmblem').classList.add('open');
    $('lockView').classList.add('unlocked');
    $('appView').classList.remove('hidden');
    setTimeout(() => {
      if (state.authProof) $('lockView').classList.add('dissolving');
    }, 180);
    setTimeout(() => {
      if (!state.authProof) return;
      $('lockView').classList.add('hidden');
      $('lockView').classList.remove('dissolving', 'unlocked');
      $('lockEmblem').classList.remove('open');
    }, 600);
    touchActivity();
    startBackgroundTimers();

    // Show unified sync/load progress immediately before IDB hydration & delta pull so no tab flashes empty
    state.syncProgress = {
      active: true, initialLoad: true, pct: 6, text: _t('lock.loadingCloud'),
      rev: state.latestRev, targetRev: state.latestRev, remoteDevice: '',
    };
    refreshActiveSyncPlaceholder();

    // 1. Instant local ciphertext hydration (~80ms!) before network delta pull (guarded against stalled IDB)
    let hydrated = 0;
    try {
      hydrated = await hydrateFromCipherCache();
    } catch {}
    try {
      state.outboxCount = await idbCache.countOutbox(state.saltB64);
    } catch {
      state.outboxCount = 0;
    }
    const startIndexRooms = () => {
      if (!state.authProof) return;
      if (typeof startWebNoteIndexCollab === 'function') startWebNoteIndexCollab();
      if (typeof startWebBoardIndexCollab === 'function') startWebBoardIndexCollab();
      if (typeof startWebSyncSignalCollab === 'function') startWebSyncSignalCollab();
    };
    const isOfflineUnlock = Boolean(serverMeta?.offline) || (typeof navigator !== 'undefined' && navigator.onLine === false);
    if (isOfflineUnlock && hydrated > 0) {
      // Sub-50ms true offline cold-start unlock: render local cipher cache immediately without blocking on doomed network calls!
      state.syncProgress.active = false;
      state.syncProgress.initialLoad = false;
      setCloudOnlineState('offline');
      updateCounts();
      renderTab(state.activeTab);
      updateMobileHeader();
      void refreshCacheStats();
      showToast(_t('lock.offlineUnlocked'));
    } else if (hydrated > 0) {
      // Warm start: connect live index rooms right away while running silent delta pull + outbox drain
      state.syncProgress.initialLoad = false;
      startIndexRooms();
      void Promise.all([syncFromCloud(true), refreshQuota(), refreshPasskeys(), refreshCacheStats()]);
    } else {
      // Cold start: finish full initial D1 pull (0% -> 100%) in one smooth pass BEFORE attaching index rooms,
      // preventing board:_index from prematurely flashing 2 thumbnail-less cards mid-sync!
      void Promise.all([
        syncFromCloud(false).finally(startIndexRooms),
        refreshQuota(),
        refreshPasskeys(),
        refreshCacheStats(),
      ]);
    }
  }

  async function derivePasskeyWrapKey(prfBytes, prfSaltBytes) {
    const raw = await hkdf32(prfBytes, prfSaltBytes, 'racoon-passkey-wrap-v1');
    const key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
    raw.fill(0);
    return key;
  }

  const BOOT_META_KEY = 'racoon_boot_meta_v1';
  const LOCAL_PASSKEY_IDS_KEY = 'racoon_local_passkey_ids_v1';

  function isBlinkEngine() {
    if (typeof window !== 'undefined' && window.chrome) return true;
    if (typeof navigator !== 'undefined') {
      if (navigator.userAgentData) return true;
      if (/Google/i.test(navigator.vendor || '')) return true;
    }
    return false;
  }

  function isAppleSafariFamily() {
    // Chrome/Edge/Brave DevTools iPhone emulation spoofs navigator.userAgent to iPhone Safari,
    // but Blink still exposes window.chrome / navigator.userAgentData / Google vendor.
    if (isBlinkEngine()) return false;
    if (isIosDevice()) return true;
    const ua = navigator.userAgent || '';
    return /Safari/i.test(ua) && !/Chrome|Chromium|CriOS|FxiOS|Edg|OPR|Android/i.test(ua);
  }

  function getLocalPasskeyIds() {
    try {
      const raw = localStorage.getItem(LOCAL_PASSKEY_IDS_KEY);
      if (!raw) return [];
      const arr = JSON.parse(raw);
      return Array.isArray(arr) ? arr.filter((x) => typeof x === 'string' && x.length > 0) : [];
    } catch {
      return [];
    }
  }

  function saveLocalPasskeyIds(ids) {
    try {
      const uniq = Array.from(new Set((ids || []).filter((x) => typeof x === 'string' && x.length > 0)));
      if (uniq.length) {
        localStorage.setItem(LOCAL_PASSKEY_IDS_KEY, JSON.stringify(uniq));
      } else {
        localStorage.removeItem(LOCAL_PASSKEY_IDS_KEY);
      }
    } catch {}
  }

  function addLocalPasskeyId(credId) {
    if (!credId) return;
    const ids = getLocalPasskeyIds();
    if (!ids.includes(credId)) {
      ids.push(credId);
      saveLocalPasskeyIds(ids);
    }
  }

  function removeLocalPasskeyId(credId) {
    if (!credId) return;
    const ids = getLocalPasskeyIds().filter((id) => id !== credId);
    saveLocalPasskeyIds(ids);
  }

  async function detectPlatformBiometric() {
    if (!window.PublicKeyCredential || typeof window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable !== 'function') {
      return false;
    }
    try {
      return Boolean(await window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable());
    } catch {
      return false;
    }
  }

  function canUsePasskeyInThisBrowser(serverPasskeyEnabled) {
    if (!serverPasskeyEnabled || !window.PublicKeyCredential) return false;
    if (state.platformBiometricAvailable === false) return false;
    // Safari / iOS PWA natively syncs Passkeys via Apple iCloud Keychain across iPhone & Mac Safari.
    if (isAppleSafariFamily()) return true;
    // Chrome / Edge / Incognito isolate local Touch ID credentials per browser profile:
    // only expose Touch ID login if THIS browser context actually enrolled a Passkey (Incognito has empty localStorage -> auto hidden).
    return getLocalPasskeyIds().length > 0;
  }

  function readCachedBootMeta() {
    try {
      const raw = localStorage.getItem(BOOT_META_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed && parsed.initialized && parsed.keyslot ? parsed : null;
    } catch {
      return null;
    }
  }

  function saveCachedBootMeta(bootInfo) {
    try {
      if (bootInfo && bootInfo.initialized && bootInfo.keyslot) {
        localStorage.setItem(BOOT_META_KEY, JSON.stringify({
          initialized: true,
          keyslot: bootInfo.keyslot,
          passkey_enabled: Boolean(bootInfo.passkey_enabled),
          platform_bio: typeof state.platformBiometricAvailable === 'boolean' ? state.platformBiometricAvailable : null,
        }));
      } else {
        localStorage.removeItem(BOOT_META_KEY);
      }
    } catch {}
  }

  async function boot() {
    // 0ms instant lock-screen hydration from public bootstrap snapshot (zero decrypted keys!)
    const cachedBoot = readCachedBootMeta();
    let hydratedKeyslotJson = '';
    let hydratedPasskey = false;
    if (cachedBoot) {
      state.keyslot = cachedBoot.keyslot;
      if (typeof cachedBoot.platform_bio === 'boolean') {
        state.platformBiometricAvailable = cachedBoot.platform_bio;
      }
      state.serverPasskeyEnabled = Boolean(cachedBoot.passkey_enabled);
      state.passkeyEnabled = canUsePasskeyInThisBrowser(state.serverPasskeyEnabled);
      hydratedKeyslotJson = JSON.stringify(cachedBoot.keyslot);
      hydratedPasskey = state.passkeyEnabled;
      renderAuthMode(pickDefaultAuthMode());
    }

    try {
      const cacheEnabledP = idbCache.isEnabled();
      const platformBioP = detectPlatformBiometric();
      const [cacheEnabled, platformBio, healthResp, bootResp] = await Promise.all([
        cacheEnabledP,
        platformBioP,
        fetch('/api/health', { cache: 'no-store' }),
        fetch('/api/sync/bootstrap', { cache: 'no-store' }),
      ]);
      state.cacheEnabled = cacheEnabled;
      state.platformBiometricAvailable = platformBio;
      if ($('lockCacheChip')) {
        $('lockCacheChip').textContent = state.cacheEnabled ? _t('lock.chipCache') : _t('lock.chipMemOnly');
      }
      const health = await healthResp.json().catch(() => ({}));
      const bootInfo = await bootResp.json().catch(() => ({}));
      if (healthResp.status === 403 || bootResp.status === 403) {
        saveCachedBootMeta(null);
        state.keyslot = null;
        $('healthDot').className = 'h-dot err';
        const reason = bootInfo.error || health.error || _t('lock.mtlsDenied');
        $('healthText').textContent = reason;
        $('lockErr').textContent = reason;
        $('lockErr').classList.remove('hidden');
        return;
      }
      $('healthDot').className = 'h-dot ok';
      $('healthText').textContent = health.ok ? _t('lock.nodeOnline') : _t('lock.nodeError');
      if (bootInfo.initialized && bootInfo.keyslot) {
        saveCachedBootMeta(bootInfo);
        state.serverPasskeyEnabled = Boolean(bootInfo.passkey_enabled);
        const nextPasskey = canUsePasskeyInThisBrowser(state.serverPasskeyEnabled);
        const nextJson = JSON.stringify(bootInfo.keyslot);
        state.keyslot = bootInfo.keyslot;
        state.passkeyEnabled = nextPasskey;
        if (nextJson !== hydratedKeyslotJson || nextPasskey !== hydratedPasskey) {
          renderAuthMode(pickDefaultAuthMode());
        }
      } else {
        saveCachedBootMeta(null);
        $('uninitBox').classList.remove('hidden');
      }
    } catch (e) {
      $('healthDot').className = 'h-dot err';
      if (cachedBoot) {
        $('healthText').textContent = _t('lock.offlineUnlockHint');
        // Face ID requires online server verification; seamlessly fall back to password mode when offline!
        renderAuthMode('password');
      } else {
        $('healthText').textContent = _t('lock.healthErr', { err: e.message || e });
        if (isMobileView()) {
          $('lockErr').textContent = _t('lock.networkErr');
          $('lockErr').classList.remove('hidden');
        }
      }
    }
  }

  $('unlockForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const pass = $('passInput').value;
    if (!pass || !state.keyslot) return;
    $('lockErr').classList.add('hidden');
    $('lockEmblem').classList.add('busy');
    $('unlockBtn').disabled = true;
    $('unlockBtnTxt').textContent = _t('lock.verifying');
    try {
      const kdfAlg = String(state.keyslot.kdf || 'pbkdf2-sha256');
      if (kdfAlg !== 'pbkdf2-sha256') {
        throw new Error(_t('lock.errKdfAlg', { alg: kdfAlg }));
      }
      const salt = b64ToBytes(state.keyslot.salt_b64);
      const iters = state.keyslot.kdf_params?.iterations ?? MIN_PBKDF2_ITERS;
      const { kek, authProof } = await deriveFromPassphrase(pass, salt, iters);

      // v2.5.0+: wrapped_dek_b64 is ONLY returned after server-side rate-limited auth_proof check!
      // v2.30.0 Offline-First: if network is unavailable, fall back to KEK-encrypted wrapped_dek_b64 cached in IDB!
      let wrappedB64 = state.keyslot.wrapped_dek_b64;
      let unlockMeta = null;
      if (!wrappedB64) {
        let networkErr = null;
        if (typeof navigator === 'undefined' || navigator.onLine !== false) {
          try {
            const resp = await fetch('/api/sync/unlock', {
              method: 'POST',
              headers: { Authorization: `Bearer ${authProof}` },
              cache: 'no-store',
            });
            const data = await resp.json().catch(() => ({}));
            if (!resp.ok) {
              throw new Error(data.message || data.error || _t('lock.errVerifyHttp', { status: resp.status }));
            }
            wrappedB64 = data.wrapped_dek_b64;
            unlockMeta = data;
            // Cache ONLY the KEK-encrypted wrapped_dek_b64 ciphertext for future airplane-mode cold unlock!
            if (wrappedB64) void idbCache.saveOfflineWrappedDek(wrappedB64, state.keyslot.salt_b64);
          } catch (err) {
            if (isOfflinePushError(err)) networkErr = err;
            else throw err;
          }
        } else {
          networkErr = new Error(_t('lock.errOffline'));
        }
        if (!wrappedB64 && networkErr) {
          const cachedWrapped = await idbCache.loadOfflineWrappedDek(state.keyslot.salt_b64);
          if (!cachedWrapped) {
            throw new Error(_t('lock.errNoOfflineCred'));
          }
          wrappedB64 = cachedWrapped;
          unlockMeta = { offline: true };
        }
      }

      const smk = await unwrapSmk(kek, wrappedB64);
      await finishUnlockWithSmk(smk, state.keyslot.salt_b64, authProof, unlockMeta);
      smk.fill(0);
    } catch (err) {
      shakeLockPanel(err.message || _t('lock.errUnlockFailed'));
    } finally {
      $('unlockBtn').disabled = false;
      $('unlockBtnTxt').textContent = _t('lock.unlock');
    }
  });

  // Zero-latency WebAuthn challenge pre-fetcher (115s fresh window inside server's 180s challenge TTL)
  // Eliminates the 400–1500ms Worker+D1 network round-trip before iOS pops up the Face ID / Passkey sheet!
  const PASSKEY_OPT_FRESH_MS = 115 * 1000;
  let passkeyPrefetch = null; // { opts, fetchedAt }
  let passkeyPrefetchPromise = null;

  function isLockScreenVisible() {
    const lv = $('lockView');
    return Boolean(lv && !lv.classList.contains('hidden') && !state.smkRaw);
  }

  async function fetchPasskeyAuthOptionsDirect() {
    const optResp = await fetch('/api/passkey/auth/options', { method: 'POST', cache: 'no-store' });
    const opts = await optResp.json().catch(() => ({}));
    if (!optResp.ok) throw new Error(opts.message || opts.error || _t('auth.cannotStartBio'));
    return opts;
  }

  function prefetchPasskeyAuthOptions(force = false) {
    if (!state.passkeyEnabled || !window.PublicKeyCredential || !isLockScreenVisible()) return null;
    if (!force && passkeyPrefetch && (Date.now() - passkeyPrefetch.fetchedAt) < PASSKEY_OPT_FRESH_MS) {
      return Promise.resolve(passkeyPrefetch.opts);
    }
    if (passkeyPrefetchPromise) return passkeyPrefetchPromise;
    passkeyPrefetchPromise = fetchPasskeyAuthOptionsDirect()
      .then((opts) => {
        passkeyPrefetch = { opts, fetchedAt: Date.now() };
        return opts;
      })
      .catch(() => null)
      .finally(() => {
        passkeyPrefetchPromise = null;
      });
    return passkeyPrefetchPromise;
  }

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && isLockScreenVisible() && state.passkeyEnabled) {
      prefetchPasskeyAuthOptions(false);
    }
  });

  window.unlockWithPasskey = async function unlockWithPasskey() {
    if (!window.PublicKeyCredential) {
      return shakeLockPanel(_t('auth.noWebAuthnUnlock'));
    }
    $('lockErr').classList.add('hidden');
    $('lockEmblem').classList.add('busy');
    const faceBtn = $('faceIdBtn');
    if (faceBtn) {
      faceBtn.disabled = true;
      faceBtn.classList.add('is-scanning');
    }
    $('faceIdBtnTxt').textContent = _t('lock.verifying');
    try {
      // FAST PATH (0ms): consume pre-fetched challenge SYNCHRONOUSLY inside user gesture before any await!
      let opts = null;
      if (passkeyPrefetch && (Date.now() - passkeyPrefetch.fetchedAt) < PASSKEY_OPT_FRESH_MS) {
        opts = passkeyPrefetch.opts;
        passkeyPrefetch = null;
      }
      if (!opts) {
        opts = (passkeyPrefetchPromise ? await passkeyPrefetchPromise : null) || await fetchPasskeyAuthOptionsDirect();
        passkeyPrefetch = null;
      }

      const prfSaltBytes = b64ToBytes(opts.prf_salt_b64);
      const serverCredIds = opts.allow_credentials || [];
      const localCredIds = getLocalPasskeyIds();
      const matchedLocalIds = !isAppleSafariFamily() && localCredIds.length > 0
        ? serverCredIds.filter((id) => localCredIds.includes(id))
        : [];
      const effectiveCredIds = matchedLocalIds.length > 0 ? matchedLocalIds : serverCredIds;
      const allowCredentials = effectiveCredIds.map((id) => ({
        type: 'public-key',
        id: b64ToBytes(id),
        transports: matchedLocalIds.length > 0 ? ['internal'] : ['internal', 'hybrid'],
      }));

      const cred = await navigator.credentials.get({
        publicKey: {
          challenge: b64ToBytes(opts.challenge_b64u),
          rpId: location.hostname,
          allowCredentials,
          userVerification: 'required',
          timeout: 60000,
          extensions: { prf: { eval: { first: prfSaltBytes } } },
        },
      });
      if (!cred) throw new Error(_t('auth.bioCancelled'));

      const ext = cred.getClientExtensionResults?.() || {};
      const prfFirst = ext.prf?.results?.first;
      if (!prfFirst || prfFirst.byteLength < 16) {
        throw new Error(_t('auth.noPrfUnlock'));
      }

      const prfBytes = new Uint8Array(prfFirst);
      const verifyResp = await fetch('/api/passkey/auth/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify({
          cred_id: cred.id,
          authenticator_data_b64: bytesToB64(new Uint8Array(cred.response.authenticatorData)),
          client_data_b64: bytesToB64(new Uint8Array(cred.response.clientDataJSON)),
          signature_b64: bytesToB64(new Uint8Array(cred.response.signature)),
        }),
      });
      const vdata = await verifyResp.json().catch(() => ({}));
      if (!verifyResp.ok) {
        prfBytes.fill(0);
        throw new Error(vdata.message || vdata.error || _t('auth.serverVerifyFailed'));
      }

      const wrapKey = await derivePasskeyWrapKey(prfBytes, b64ToBytes(vdata.prf_salt_b64));
      prfBytes.fill(0);

      const blob = b64ToBytes(vdata.wrapped_secret_b64);
      const pt = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: blob.subarray(0, 12), additionalData: enc.encode(`racoon-passkey:v1:${cred.id}`) },
        wrapKey,
        blob.subarray(12)
      );
      const secret = JSON.parse(dec.decode(pt));
      addLocalPasskeyId(cred.id);
      const smk = b64ToBytes(secret.smk_b64);
      await finishUnlockWithSmk(smk, secret.salt_b64, secret.auth_proof, vdata);
      smk.fill(0);
    } catch (err) {
      if (err?.name === 'NotAllowedError') {
        shakeLockPanel(_t('auth.cancelledRetry'));
      } else {
        const detail = err?.message || (err?.name ? _t('auth.bioFailedCode', { name: err.name }) : _t('auth.bioFailed'));
        shakeLockPanel(detail);
      }
    } finally {
      if (faceBtn) {
        faceBtn.disabled = false;
        faceBtn.classList.remove('is-scanning');
      }
      const ios = isIosDevice();
      $('faceIdBtnTxt').textContent = ios ? _t('lock.authFaceIdBtn') : _t('lock.authBioBtn');
      if (isLockScreenVisible() && state.passkeyEnabled) {
        prefetchPasskeyAuthOptions(true);
      }
    }
  };

  window.refreshPasskeys = async function refreshPasskeys() {
    if (!state.authProof) return;
    try {
      const res = await apiFetch('/api/passkeys');
      state.passkeys = res.passkeys || [];
      const serverIds = new Set(state.passkeys.map((p) => p.cred_id));
      const localIds = getLocalPasskeyIds();
      if (localIds.length > 0) {
        saveLocalPasskeyIds(localIds.filter((id) => serverIds.has(id)));
      }
      state.serverPasskeyEnabled = state.passkeys.length > 0;
      state.passkeyEnabled = canUsePasskeyInThisBrowser(state.serverPasskeyEnabled);
      if (state.activeTab === 'quota' && state.quota) renderQuota();
    } catch {}
  };

  window.enrollPasskey = async function enrollPasskey() {
    if (!window.PublicKeyCredential) {
      return showToast(_t('auth.noWebAuthnEnroll'));
    }
    if (!state.smkRaw || !state.authProof || !state.saltB64) {
      return showToast(_t('auth.needPassToEnroll'));
    }
    const btn = $('enrollPkBtn');
    if (btn) { btn.disabled = true; btn.textContent = _t('auth.promptingBio'); }
    try {
      const opts = await apiFetch('/api/passkey/register/options', { method: 'POST' });
      const prfSaltBytes = b64ToBytes(opts.prf_salt_b64);
      const userId = new Uint8Array(16);
      crypto.getRandomValues(userId);
      const label = detectDeviceLabel();

      const cred = await navigator.credentials.create({
        publicKey: {
          rp: { name: 'Racoon Cloud', id: location.hostname },
          user: { id: userId, name: `racoon@${location.hostname}`, displayName: `Racoon Cloud (${label})` },
          challenge: b64ToBytes(opts.challenge_b64u),
          pubKeyCredParams: [{ type: 'public-key', alg: -7 }], // ES256 (P-256)
          authenticatorSelection: {
            authenticatorAttachment: 'platform',
            residentKey: 'required',
            requireResidentKey: true,
            userVerification: 'required',
          },
          excludeCredentials: (opts.exclude_credentials || []).map((id) => ({
            type: 'public-key',
            id: b64ToBytes(id),
          })),
          extensions: { prf: { eval: { first: prfSaltBytes } } },
          timeout: 60000,
        },
      });
      if (!cred) throw new Error(_t('auth.bindCancelled'));

      const spkiBuf = cred.response.getPublicKey?.();
      if (!spkiBuf) {
        throw new Error(_t('auth.noPubKey'));
      }

      let prfFirst = cred.getClientExtensionResults?.()?.prf?.results?.first;
      // Some Safari/Chrome builds return prf.enabled=true on create() and require one get() to derive PRF output
      if (!prfFirst || prfFirst.byteLength < 16) {
        if (btn) btn.textContent = _t('auth.confirmBioAgain');
        const ch2 = new Uint8Array(32);
        crypto.getRandomValues(ch2);
        const assertCred = await navigator.credentials.get({
          publicKey: {
            challenge: ch2,
            rpId: location.hostname,
            allowCredentials: [{ type: 'public-key', id: cred.rawId }],
            userVerification: 'required',
            timeout: 60000,
            extensions: { prf: { eval: { first: prfSaltBytes } } },
          },
        });
        prfFirst = assertCred?.getClientExtensionResults?.()?.prf?.results?.first;
      }

      if (!prfFirst || prfFirst.byteLength < 16) {
        throw new Error(_t('auth.noPrfEnroll'));
      }

      const prfBytes = new Uint8Array(prfFirst);
      const wrapKey = await derivePasskeyWrapKey(prfBytes, prfSaltBytes);
      prfBytes.fill(0);

      const iv = crypto.getRandomValues(new Uint8Array(12));
      const secretPayload = JSON.stringify({
        smk_b64: bytesToB64(state.smkRaw),
        auth_proof: state.authProof,
        salt_b64: state.saltB64,
      });
      const ct = new Uint8Array(
        await crypto.subtle.encrypt(
          { name: 'AES-GCM', iv, additionalData: enc.encode(`racoon-passkey:v1:${cred.id}`) },
          wrapKey,
          enc.encode(secretPayload)
        )
      );
      const wrapped = new Uint8Array(12 + ct.length);
      wrapped.set(iv, 0); wrapped.set(ct, 12);

      const authDataBuf = cred.response.getAuthenticatorData?.();
      if (!authDataBuf || !cred.response.clientDataJSON) {
        throw new Error(_t('auth.noAuthData'));
      }
      await apiFetch('/api/passkey/register/verify', {
        method: 'POST',
        body: JSON.stringify({
          cred_id: cred.id,
          label,
          spki_b64: bytesToB64(new Uint8Array(spkiBuf)),
          prf_salt_b64: opts.prf_salt_b64,
          wrapped_secret_b64: bytesToB64(wrapped),
          challenge_b64u: opts.challenge_b64u,
          client_data_b64: bytesToB64(new Uint8Array(cred.response.clientDataJSON)),
          authenticator_data_b64: bytesToB64(new Uint8Array(authDataBuf)),
        }),
      });
      addLocalPasskeyId(cred.id);
      await refreshPasskeys();
      showToast(_t('auth.bindSuccess', { label }));
    } catch (err) {
      if (err?.name === 'NotAllowedError') {
        showToast(isAppleSafariFamily() ? _t('auth.bindCancelledSafari') : _t('auth.bindCancelledOther'));
      } else {
        showToast(err.message || _t('auth.bindFailed'));
      }
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = isMobileView() ? _t('auth.enrollBtnMobile') : _t('auth.enrollBtnDesktop'); }
    }
  };

  window.revokePasskey = async function revokePasskey(credId, label) {
    if (isMobileView()) {
      openActionSheet(
        _t('auth.revokeTitleMobile', { label }),
        _t('auth.revokeSubMobile'),
        [{ label: _t('auth.revokeAction'), danger: true, onclick: `confirmRevokePasskey('${escJsAttr(credId)}')` }]
      );
      return;
    }
    openModal(`
      <div class="modal-title">${escHtml(_t('auth.revokeTitleDesktop'))}</div>
      <div style="font-size:13px;color:var(--muted);line-height:1.6;">
        ${escHtml(_t('auth.revokeBodyPrefix'))}<strong style="color:#F1F5F9;">${escHtml(label)}</strong>${escHtml(_t('auth.revokeBodySuffix'))}
      </div>
      <div class="modal-foot">
        <button class="r-btn" onclick="closeModal()">${escHtml(_t('common.cancel'))}</button>
        <button class="r-btn danger" onclick="confirmRevokePasskey('${escJsAttr(credId)}')">${escHtml(_t('auth.confirmRevoke'))}</button>
      </div>
    `);
  };

  window.revokePasskeyById = function revokePasskeyById(credId) {
    const pk = (state.passkeys || []).find((p) => p.cred_id === credId);
    return window.revokePasskey(credId, pk?.label || _t('auth.bioDevice'));
  };

  window.confirmRevokePasskey = async function confirmRevokePasskey(credId) {
    closeModal();
    try {
      await apiFetch(`/api/passkeys/${encodeURIComponent(credId)}`, { method: 'DELETE' });
      removeLocalPasskeyId(credId);
      await refreshPasskeys();
      showToast(_t('auth.revokedToast'));
    } catch (err) { showToast(err.message || _t('common.revokeFailed')); }
  };

  function setCloudOnlineState(status) {
    const next = !navigator.onLine ? 'offline' : status;
    state.cloudOnline = next;
    const dot = $('railLiveDot');
    if (dot) {
      dot.classList.toggle('syncing', next === 'syncing');
      dot.classList.toggle('offline', next === 'offline');
      const brand = dot.parentElement;
      if (brand) {
        brand.title = next === 'offline'
          ? _t('nav.railOffline')
          : next === 'syncing'
            ? _t('nav.railSyncing')
            : _t('nav.railOnline', { rev: state.latestRev });
      }
    }
    const mDot = $('mobileOnlineDot');
    if (mDot) {
      mDot.classList.toggle('syncing', next === 'syncing');
      mDot.classList.toggle('offline', next === 'offline');
    }
    const sDot = $('settingsOnlineDot');
    const sVal = $('settingsOnlineVal');
    if (sDot) {
      sDot.classList.toggle('syncing', next === 'syncing');
      sDot.classList.toggle('offline', next === 'offline');
    }
    if (sVal) {
      const cnt = state.onlineClients.length;
      sVal.textContent = next === 'offline'
        ? _t('nav.offline')
        : next === 'syncing'
          ? _t('nav.syncing')
          : cnt > 0 ? _t('nav.onlineDevices', { n: cnt }) : _t('nav.onlineRev', { rev: state.latestRev });
    }
    const rCnt = $('railOnlineCnt');
    if (rCnt) {
      const cnt = state.onlineClients.length;
      rCnt.textContent = String(cnt);
      rCnt.classList.toggle('hidden', cnt < 2 || next === 'offline');
    }
    updateMobileHeader();
  }

  function getWebClientId() {
    const key = isStandalonePwa() ? 'racoon_pwa_cid_v1' : 'racoon_web_cid_v1';
    try {
      let id = localStorage.getItem(key) || sessionStorage.getItem(key);
      if (!id) {
        const rand = (crypto.randomUUID ? crypto.randomUUID().replace(/-/g, '') : Math.random().toString(16).slice(2)).slice(0, 12);
        id = `${isStandalonePwa() ? 'pwa' : 'web'}-${rand}`;
      }
      try { localStorage.setItem(key, id); } catch { sessionStorage.setItem(key, id); }
      return id;
    } catch {
      if (!window.__racoonTabCid) window.__racoonTabCid = `web-${Math.random().toString(16).slice(2, 14)}`;
      return window.__racoonTabCid;
    }
  }

  function detectWebClientLabel() {
    const ua = navigator.userAgent || '';
    const pwa = isStandalonePwa();
    let os = _t('common.browser');
    if (/iPhone/i.test(ua)) os = 'iPhone';
    else if (/iPad/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) os = 'iPad';
    else if (/Android/i.test(ua)) os = 'Android';
    else if (/Mac OS X|Macintosh/i.test(ua)) os = 'macOS';
    else if (/Windows/i.test(ua)) os = 'Windows';
    else if (/Linux/i.test(ua)) os = 'Linux';
    if (pwa) return _t('clients.homeApp', { os });
    let browser = 'Web';
    if (/Edg\//i.test(ua)) browser = 'Edge';
    else if (/Chrome\//i.test(ua)) browser = 'Chrome';
    else if (/Firefox\//i.test(ua)) browser = 'Firefox';
    else if (/Safari\//i.test(ua)) browser = 'Safari';
    return `${os} · ${browser}`;
  }

  function getWebClientHeaders() {
    return {
      'X-Racoon-Client-Id': getWebClientId(),
      'X-Racoon-Client-Kind': isStandalonePwa() ? 'pwa' : 'web',
      'X-Racoon-Client-Name': encodeURIComponent(detectWebClientLabel()),
      'X-Racoon-Client-Version': state.serverVersion || '2.13.0',
    };
  }

  function fmtRelativeSeen(ts, refNow) {
    if (!ts) return _t('common.justNow');
    const diffSec = Math.max(0, Math.floor(((refNow || Date.now()) - Number(ts)) / 1000));
    if (diffSec < 15) return _t('clients.activeNow');
    if (diffSec < 60) return _t('clients.secAgo', { n: diffSec });
    return _t('clients.minAgo', { n: Math.floor(diffSec / 60) });
  }

  const expandedOnlineClientIds = new Set();

  window.toggleOnlineClientCard = function toggleOnlineClientCard(idx) {
    const c = (state.onlineClients || [])[idx];
    if (!c) return;
    const key = c.id || String(idx);
    if (expandedOnlineClientIds.has(key)) expandedOnlineClientIds.delete(key);
    else expandedOnlineClientIds.add(key);
    const card = document.querySelector(`[data-oc-idx="${idx}"]`);
    if (card) card.classList.toggle('is-open', expandedOnlineClientIds.has(key));
  };

  function shortClientSummary(c, nowRef) {
    const parts = [fmtRelativeSeen(c.last_seen, nowRef)];
    if (c.ip && c.ip !== 'unknown') parts.push(c.ip);
    const city = (c.location || '').split(' · ').filter(Boolean).pop();
    if (city) parts.push(city);
    return parts.join(' · ');
  }

  function renderOnlineClientsListHtml() {
    const list = state.onlineClients || [];
    if (!list.length) {
      return `
        <div class="oc-card" style="padding:22px 16px;text-align:center;color:#8E8E93;font-size:13px;">
          ${escHtml(state.cloudOnline === 'offline' ? _t('clients.offlineEmpty') : _t('clients.loading'))}
        </div>`;
    }
    const desktopIco = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M2 20h20"/></svg>`;
    const phoneIco = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="2.5" width="12" height="19" rx="2.6"/><path d="M11 18h2"/></svg>`;
    const webIco = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/></svg>`;
    const certOkIco = `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2 4 5.5v5.8c0 5 3.4 9.6 8 10.7 4.6-1.1 8-5.7 8-10.7V5.5L12 2Zm-1.1 13.4-3-3 1.3-1.3 1.7 1.7 4-4 1.3 1.3-5.3 5.3Z"/></svg>`;
    const certNoneIco = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M12 3 5 6v6c0 4.5 3 7.7 7 9 4-1.3 7-4.5 7-9V6l-7-3Z"/></svg>`;
    const chevIco = `<svg class="oc-chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>`;
    const kindLabels = { desktop: _t('common.desktopClient'), pwa: 'PWA', web: 'Web' };
    const nowRef = state.presenceServerTime || Date.now();

    return list.map((c, idx) => {
      const ico = c.kind === 'desktop' ? desktopIco : c.kind === 'pwa' ? phoneIco : webIco;
      const icoCls = c.kind === 'pwa' ? 'pwa' : c.kind === 'web' ? 'web' : '';
      const netMeta = [c.location, c.isp, c.colo ? _t('clients.coloNode', { colo: c.colo }) : ''].filter(Boolean).join(' · ');
      const isOpen = expandedOnlineClientIds.has(c.id || String(idx));
      return `
        <div class="oc-card ${isOpen ? 'is-open' : ''}" data-oc-idx="${idx}">
          <button type="button" class="oc-head" onclick="toggleOnlineClientCard(${idx})">
            <div class="oc-ico ${icoCls}">${ico}<span class="oc-cert-badge ${c.mtls_verified ? 'has-cert' : ''}" title="${escHtml(c.mtls_verified ? _t('clients.mtlsOk') : _t('clients.mtlsNone'))}">${c.mtls_verified ? certOkIco : certNoneIco}</span></div>
            <div class="oc-title-wrap">
              <div class="oc-name-row">
                <span class="oc-name">${escHtml(c.name || _t('clients.unknownClient'))}</span>
                ${c.is_self ? `<span class="oc-pill self">${escHtml(_t('clients.thisDevice'))}</span>` : ''}
                ${c.mtls_verified ? `<span class="oc-pill mtls">mTLS</span>` : ''}
                <span class="oc-pill">${escHtml(kindLabels[c.kind] || c.kind || 'Web')}</span>
              </div>
              <div class="oc-meta">
                <span class="online-dot" style="width:6px;height:6px;"></span>
                <span class="oc-meta-txt mono">${escHtml(shortClientSummary(c, nowRef))}</span>
              </div>
            </div>
            ${chevIco}
          </button>
          <div class="oc-details">
            ${c.mtls_verified && c.cert_serial ? `
              <div class="oc-kv" onclick="event.stopPropagation();copyOnlineClientField(${idx}, 'cert')">
                <span class="oc-kv-l">${escHtml(_t('clients.mtlsFingerprint'))}</span>
                <span class="oc-kv-v mono" style="color:#34D399;">${escHtml(c.cert_serial.length > 16 ? `${c.cert_serial.slice(0, 8)}…${c.cert_serial.slice(-8)}` : c.cert_serial)}</span>
              </div>` : ''}
            <div class="oc-kv" onclick="event.stopPropagation();copyOnlineClientField(${idx}, 'ip')">
              <span class="oc-kv-l">${escHtml(_t('clients.ipAddr'))}</span>
              <span class="oc-kv-v mono">${escHtml(c.ip || _t('common.unknown'))}</span>
            </div>
            ${netMeta ? `
              <div class="oc-kv" onclick="event.stopPropagation();copyOnlineClientField(${idx}, 'net')">
                <span class="oc-kv-l">${escHtml(_t('clients.locationNet'))}</span>
                <span class="oc-kv-v">${escHtml(netMeta)}</span>
              </div>` : ''}
            ${c.version ? `
              <div class="oc-kv">
                <span class="oc-kv-l">${escHtml(_t('clients.clientVersion'))}</span>
                <span class="oc-kv-v mono">v${escHtml(c.version)}</span>
              </div>` : ''}
            <div class="oc-ua-box" onclick="event.stopPropagation();copyOnlineClientField(${idx}, 'ua')">
              <div class="oc-ua-top"><span>User-Agent</span><span>${escHtml(_t('clients.tapCopy'))}</span></div>
              <div class="oc-ua-txt mono">${escHtml(c.ua || _t('common.notReported'))}</div>
            </div>
          </div>
        </div>`;
    }).join('');
  }

  window.copyOnlineClientField = function copyOnlineClientField(idx, kind) {
    const c = (state.onlineClients || [])[idx];
    if (!c) return;
    if (kind === 'cert') return void copyText(c.cert_serial || '', _t('clients.copiedCert'));
    if (kind === 'ip') return void copyText(c.ip || '', _t('clients.copiedIp'));
    if (kind === 'ua') return void copyText(c.ua || '', _t('clients.copiedUa'));
    if (kind === 'net') {
      const netMeta = [c.location, c.isp, c.colo ? _t('clients.coloNode', { colo: c.colo }) : ''].filter(Boolean).join(' · ');
      return void copyText(netMeta, _t('clients.copiedNet'));
    }
  };

  window.refreshOnlineClients = async function refreshOnlineClients() {
    await pollCloudSyncStatus();
    const el = $('ocSheetList');
    if (el) el.innerHTML = renderOnlineClientsListHtml();
    const sub = $('ocSheetCount');
    if (sub) sub.textContent = _t('clients.countCursor', { n: state.onlineClients.length, rev: state.latestRev });
  };

  window.openOnlineClientsSheet = function openOnlineClientsSheet() {
    const cnt = state.onlineClients.length;
    if (isMobileView()) {
      openModal(`
        <div class="vd-nav">
          <button type="button" class="vd-nav-btn muted" onclick="closeModal()">${escHtml(_t('common.done'))}</button>
          <button type="button" class="vd-nav-btn" onclick="refreshOnlineClients()">${escHtml(_t('common.refresh'))}</button>
        </div>
        <div class="vd-scroll">
          <div class="vd-hero" style="padding-bottom:2px;">
            <div class="vd-badge" style="--v-bg:rgba(48,209,88,.18);color:#30D158;">
              <span class="online-dot ${state.cloudOnline === 'syncing' ? 'syncing' : state.cloudOnline === 'offline' ? 'offline' : ''}" style="width:12px;height:12px;"></span>
            </div>
            <div class="vd-hero-info">
              <div class="vd-hero-title">${escHtml(_t('clients.title'))}</div>
              <div id="ocSheetCount" class="vd-hero-sub">${escHtml(cnt > 0 ? _t('clients.countCursor', { n: cnt, rev: state.latestRev }) : _t('clients.cloudCursor', { rev: state.latestRev }))}</div>
            </div>
          </div>
          <div id="ocSheetList" class="oc-list">${renderOnlineClientsListHtml()}</div>
          <div class="vd-tap-hint">${escHtml(_t('clients.hintMobile'))}</div>
        </div>
      `, 'detail');
    } else {
      openModal(`
        <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;">
          <div>
            <div class="modal-title" style="display:flex;align-items:center;gap:8px;">
              <span class="online-dot ${state.cloudOnline === 'syncing' ? 'syncing' : state.cloudOnline === 'offline' ? 'offline' : ''}"></span>
              <span>${escHtml(_t('clients.title'))}</span>
            </div>
            <div id="ocSheetCount" style="font-size:12px;color:var(--muted);margin-top:3px;">${escHtml(cnt > 0 ? _t('clients.countCursor', { n: cnt, rev: state.latestRev }) : _t('clients.cloudCursor', { rev: state.latestRev }))}</div>
          </div>
          <button class="r-btn sm" onclick="refreshOnlineClients()">${escHtml(_t('common.refresh'))}</button>
        </div>
        <div id="ocSheetList" class="oc-list" style="max-height:56vh;overflow-y:auto;">${renderOnlineClientsListHtml()}</div>
        <div style="font-size:11.5px;color:var(--muted);text-align:center;">${escHtml(_t('clients.hintDesktop'))}</div>
        <div class="modal-foot"><button class="r-btn primary" onclick="closeModal()">${escHtml(_t('common.close'))}</button></div>
      `);
    }
    void refreshOnlineClients();
  };

  function renderSyncingStageHtml(moduleLabel, opts = null) {
    const sp = state.syncProgress;
    const rawPct = opts && typeof opts.pct === 'number' ? opts.pct : (sp.pct || 8);
    const pct = Math.max(4, Math.min(100, Math.round(rawPct)));
    const title = (opts && opts.title) ? opts.title : _t('common.syncingTitle', { module: moduleLabel });
    const desc = (opts && opts.text) ? opts.text : (sp.text || _t('common.syncingDesc', { module: moduleLabel }));
    return `
      <div class="sync-stage-box">
        <div class="sync-stage-ico" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 3v6h-6"/></svg>
        </div>
        <div class="sync-stage-title">${escHtml(title)}</div>
        <div class="sync-stage-sub" data-sync-stage-sub>${escHtml(desc)}</div>
        <div class="sync-stage-track"><div class="sync-stage-fill" data-sync-stage-fill style="width:${pct}%"></div></div>
        <div class="sync-stage-pct mono" data-sync-stage-pct>${pct}%</div>
      </div>`;
  }

  function updateSyncProgressDom() {
    const sp = state.syncProgress;
    const pct = Math.max(4, Math.min(100, Math.round(sp.pct || 8)));
    document.querySelectorAll('[data-sync-stage-fill]').forEach((el) => { el.style.width = `${pct}%`; });
    document.querySelectorAll('[data-sync-stage-pct]').forEach((el) => { el.textContent = `${pct}%`; });
    if (sp.text) {
      document.querySelectorAll('[data-sync-stage-sub]').forEach((el) => { el.textContent = sp.text; });
    }
    if (typeof updateMobileHeader === 'function') updateMobileHeader();
  }

  function refreshActiveSyncPlaceholder() {
    const tab = state.activeTab;
    const forceFullStage = Boolean(state.syncProgress.active && state.syncProgress.initialLoad);
    if (tab === 'notes' && (forceFullStage || state.notes.size === 0)) renderNotes();
    else if (tab === 'whiteboards' && !window.RacoonWb?.isInCanvas?.()) {
      if (forceFullStage) {
        renderWhiteboards();
        return;
      }
      let normalWbCount = 0;
      for (const b of state.whiteboards.values()) {
        if (b && b.id !== '__quick_sticky_board__' && b.kind !== 'quick_sticky') normalWbCount++;
      }
      if (normalWbCount === 0) renderWhiteboards();
    }
    else if (tab === 'bookmarks' && (forceFullStage || state.bmItems.size === 0)) renderBookmarks();
    else if (tab === 'vault' && (forceFullStage || state.vaultItems.size === 0)) renderVault();
  }

  window.addEventListener('online', () => {
    setCloudOnlineState(pullingNow ? 'syncing' : 'online');
    if (state.authProof) {
      retryFailedNoteImageUploadsOnOnline();
      if (typeof reconnectWebSyncSignalIfStale === 'function') reconnectWebSyncSignalIfStale();
      void flushOfflineOutbox(false).then(() => {
        void syncFromCloud(true);
        scheduleStatusPoll(600);
      });
    }
  });
  window.addEventListener('offline', () => {
    setCloudOnlineState('offline');
  });

  function startBackgroundTimers() {
    clearInterval(totpInterval); clearInterval(idleInterval); clearTimeout(statusPollTimer);
    setCloudOnlineState(pullingNow ? 'syncing' : 'online');
    totpInterval = setInterval(() => { if (state.activeTab === 'vault') updateLiveTotps(); }, 1000);
    idleInterval = setInterval(() => {
      if (Date.now() - state.lastActivity > IDLE_LOCK_MS) {
        lockAndWipe(_t('sync.idleLocked'));
      }
    }, 15000);
    scheduleStatusPoll(500);
  }
  function scheduleStatusPoll(delayMs) {
    clearTimeout(statusPollTimer);
    if (!state.authProof) return;
    statusPollTimer = setTimeout(pollCloudSyncStatus, delayMs);
  }
  async function pollCloudSyncStatus() {
    if (!state.authProof) return;
    if (document.visibilityState === 'hidden') { scheduleStatusPoll(60000); return; }
    let nextDelay = 60000;
    try {
      const res = await apiFetch('/api/sync/status', {
        headers: { ...getWebClientHeaders(), 'X-Racoon-Task': 'web:auto_poll' },
      });
      if (res.version && state.serverVersion && String(res.version) !== String(state.serverVersion)) {
        showPwaUpdatePill(String(res.version));
      }
      if (Array.isArray(res.online_clients)) {
        state.onlineClients = res.online_clients;
        state.selfClient = res.self_client || res.online_clients.find((c) => c.is_self) || null;
        if (state.selfClient?.name && webCollab?.session) {
          webCollab.session.setDeviceName(state.selfClient.name);
        }
        state.presenceServerTime = Number(res.server_time || Date.now());
      }
      const job = res.active_job;
      const isRunning = job && job.state === 'running';
      if (isRunning) {
        const label = _t('sync.remoteSyncing', { device: job.device || _t('common.desktopClient'), label: job.label || _t('sync.remoteDefaultLabel') });
        const pct = Math.max(4, Number(job.pct || 0));
        $('liveSyncText').textContent = label;
        $('liveSyncPct').textContent = `${pct}%`;
        $('liveSyncFill').style.width = `${pct}%`;
        $('liveSyncBanner').classList.remove('hidden');
        if (!pullingNow) {
          const wasActive = state.syncProgress.active;
          state.syncProgress = {
            active: true, pct, text: label,
            rev: state.latestRev, targetRev: Number(res.latest_rev || state.latestRev),
            remoteDevice: job.device || _t('common.desktopClient'),
          };
          setCloudOnlineState('syncing');
          if (!wasActive) refreshActiveSyncPlaceholder();
          else updateSyncProgressDom();
        }
        nextDelay = 3500;
      } else {
        $('liveSyncBanner').classList.add('hidden');
        if (!pullingNow) {
          const wasActive = state.syncProgress.active;
          state.syncProgress.active = false;
          state.syncProgress.remoteDevice = '';
          setCloudOnlineState('online');
          if (wasActive) refreshActiveSyncPlaceholder();
        } else {
          setCloudOnlineState('syncing');
        }
      }
      const ocListEl = $('ocSheetList');
      if (ocListEl) {
        ocListEl.innerHTML = renderOnlineClientsListHtml();
        const ocCnt = $('ocSheetCount');
        if (ocCnt) ocCnt.textContent = _t('clients.countCursor', { n: state.onlineClients.length, rev: state.latestRev });
      }
      if (Number(res.latest_rev || 0) > state.latestRev && !pullingNow) {
        await syncFromCloud(true);
      }
    } catch {
      if (!pullingNow) setCloudOnlineState('offline');
    }
    scheduleStatusPoll(nextDelay);
  }
  function recoverViewportAfterResume(resetGestures = true) {
    try { syncStandaloneViewportHeight(); } catch {}
    const ae = document.activeElement;
    const tag = (ae?.tagName || '').toLowerCase();
    const editing = tag === 'input' || tag === 'textarea' || Boolean(ae?.isContentEditable);
    if (!editing) {
      document.documentElement.classList.remove('is-kbd-open');
      document.documentElement.style.removeProperty('--kbd-inset');
      document.documentElement.style.removeProperty('--vvh');
      document.documentElement.style.removeProperty('--vv-top');
      if (window.scrollX !== 0 || window.scrollY !== 0) window.scrollTo(0, 0);
      if (document.documentElement.scrollTop !== 0) document.documentElement.scrollTop = 0;
      if (document.body && document.body.scrollTop !== 0) document.body.scrollTop = 0;
    }
    if (resetGestures && window.RacoonWb?.onAppResume) window.RacoonWb.onAppResume();
  }

  let resumeViewportTimer = null;
  function handleAppForegroundResume() {
    const appVisible = !$('appView')?.classList.contains('hidden');
    if (appVisible && !state.authProof) {
      lockAndWipe(_t('sync.sessionExpired'));
      return;
    }
    if (state.authProof && Date.now() - state.lastActivity > IDLE_LOCK_MS) {
      lockAndWipe(_t('sync.idleLocked'));
      return;
    }
    recoverViewportAfterResume(true);
    clearTimeout(resumeViewportTimer);
    // iOS standalone PWA finishes app-switcher viewport/safe-area geometry ~180ms after visibilitychange;
    // re-sync viewport geometry ONLY (do NOT reset gestures in case the user already started drawing!)
    resumeViewportTimer = setTimeout(() => recoverViewportAfterResume(false), 180);
    if (state.authProof) {
      if (typeof reconnectWebSyncSignalIfStale === 'function') reconnectWebSyncSignalIfStale();
      if (offlineSyncCtrl) offlineSyncCtrl.onForegroundNetworkResume();
      else void flushOfflineOutbox(true);
      scheduleStatusPoll(800);
    }
  }

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      if (offlineSyncCtrl) offlineSyncCtrl.markAppBackgrounded();
      if (typeof closeMobileWheel === 'function') closeMobileWheel();
      if (window.RacoonWb?.onAppSuspend) window.RacoonWb.onAppSuspend();
    } else if (document.visibilityState === 'visible') {
      handleAppForegroundResume();
    }
  });
  window.addEventListener('pageshow', (ev) => {
    if (ev.persisted || !$('appView')?.classList.contains('hidden')) {
      handleAppForegroundResume();
    }
  });

  window.lockAndWipe = function lockAndWipe(msg) {
    const prevAuth = state.authProof;
    if (prevAuth) {
      fetch('/api/sync/presence', {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${prevAuth}`, ...getWebClientHeaders() },
        keepalive: true,
      }).catch(() => {});
    }
    clearInterval(totpInterval); clearInterval(idleInterval); clearTimeout(statusPollTimer);
    $('liveSyncBanner').classList.add('hidden');
    if (typeof closeMobileWheel === 'function') closeMobileWheel();
    if (typeof closeGlobalSpotlight === 'function') closeGlobalSpotlight();
    if (typeof stopWebNoteCollab === 'function') stopWebNoteCollab();
    if (typeof stopWebNoteIndexCollab === 'function') stopWebNoteIndexCollab();
    if (typeof stopWebBoardIndexCollab === 'function') stopWebBoardIndexCollab();
    if (typeof stopWebSyncSignalCollab === 'function') stopWebSyncSignalCollab();
    if (state.smkRaw) { state.smkRaw.fill(0); state.smkRaw = null; }
    state.saltB64 = null;
    state.authProof = null; state.recordKey = null; state.assetKey = null; state.collabKey = null;
    state.latestRev = 0; state.cursorMap.clear();
    state.onlineClients = [];
    state.notes.clear(); state.trashedNotes.clear(); state.noteTags.clear(); state.noteFilter = 'all';
    state.whiteboards.clear(); state.wbAssetMetas.clear(); state.wbSnapshots.clear(); state.activeWbId = null;
    if (window.RacoonWb?.resetOnLock) window.RacoonWb.resetOnLock();
    state.bmSpaces.clear(); state.bmCategories.clear(); state.bmItems.clear();
    state.vaultItems.clear(); state.trashedVaultItems.clear(); state.revealedVaultIds.clear(); totpCache.clear();
    if (typeof pagedList === 'object' && pagedList) { pagedList.notes = []; pagedList.vault = []; }
    if (typeof pagedRendered === 'object' && pagedRendered) { pagedRendered.notes = 0; pagedRendered.vault = 0; }
    if (typeof spotlightState === 'object' && spotlightState) { spotlightState.items = []; spotlightState.query = ''; }
    if (Array.isArray(codeBlockStore)) codeBlockStore.length = 0;
    if (typeof closeModal === 'function') closeModal(true);
    if ($('modalBox')) $('modalBox').innerHTML = '';
    if ($('notePreviewBox')) $('notePreviewBox').innerHTML = '';
    if ($('noteTitleInp')) $('noteTitleInp').value = '';
    if ($('imgLightboxEl')) $('imgLightboxEl').removeAttribute('src');
    if (typeof webMonaco === 'object' && webMonaco) {
      webMonaco.currentContent = '';
      try { webMonaco.editor?.setValue?.(''); } catch {}
    }
    if (typeof webWysiwyg === 'object' && webWysiwyg) {
      try { webWysiwyg.ctrl?.setMarkdown?.(''); } catch {}
    }
    clearAllNoteImgUploads();
    revokeAllAssetUrls();
    vaultRevealTimers.forEach((t) => clearTimeout(t)); vaultRevealTimers.clear();
    dirtyTabs.add('notes'); dirtyTabs.add('whiteboards'); dirtyTabs.add('bookmarks'); dirtyTabs.add('vault');
    visibleLimit.notes = PAGE_SIZE; visibleLimit.bookmarks = PAGE_SIZE; visibleLimit.vault = PAGE_SIZE;
    state.activeNoteHash = null;
    $('appView').classList.add('hidden');
    $('lockView').classList.remove('hidden', 'dissolving', 'unlocked');
    $('notesList').innerHTML = ''; if ($('wbMount')) $('wbMount').innerHTML = ''; $('bmScroll').innerHTML = ''; $('vaultScroll').innerHTML = '';
    renderAuthMode(pickDefaultAuthMode());
    if (msg) { $('lockErr').textContent = msg; $('lockErr').classList.remove('hidden'); }
  };
  window.addEventListener('pagehide', (ev) => {
    if (window.RacoonWb?.onAppSuspend) window.RacoonWb.onAppSuspend();
    // On iOS Safari / standalone PWA, minimizing the app fires pagehide with persisted=true (bfcache/suspend).
    // Do NOT wipe keys or revoke blobs on persisted background suspend — idle auto-lock handles expiry cleanly on resume!
    if (ev && ev.persisted) return;
    if (typeof closeMobileWheel === 'function') closeMobileWheel();
    if (typeof closeGlobalSpotlight === 'function') closeGlobalSpotlight();
    if (typeof stopWebNoteCollab === 'function') stopWebNoteCollab();
    if (typeof stopWebNoteIndexCollab === 'function') stopWebNoteIndexCollab();
    if (typeof stopWebBoardIndexCollab === 'function') stopWebBoardIndexCollab();
    if (typeof stopWebSyncSignalCollab === 'function') stopWebSyncSignalCollab();
    if (window.RacoonWb?.resetOnLock) window.RacoonWb.resetOnLock();
    clearAllNoteImgUploads();
    revokeAllAssetUrls();
    if (state.smkRaw) { state.smkRaw.fill(0); state.smkRaw = null; }
    state.authProof = null; state.recordKey = null; state.assetKey = null; state.collabKey = null;
  });

  window.debouncedSearch = function debouncedSearch(tab) {
    clearTimeout(searchTimers[tab]);
    searchTimers[tab] = setTimeout(() => { visibleLimit[tab] = PAGE_SIZE; renderTab(tab); }, 120);
  };
  window.loadMoreTab = function loadMoreTab(tab) { visibleLimit[tab] += PAGE_SIZE; renderTab(tab); };

  // ==================== PARALLEL STREAMING INCREMENTAL SYNC + IDB CIPHER CACHE ====================
  window.syncFromCloud = async function syncFromCloud(silent = false, forceFull = false) {
    if (!state.authProof || pullingNow) return;
    pullingNow = true;
    let syncFailed = false;
    let isFullLoad = Boolean(forceFull || state.latestRev === 0);
    $('syncBtn').classList.add('is-spinning');
    if ($('mobileSyncBtn')) { $('mobileSyncBtn').disabled = true; $('mobileSyncBtn').classList.add('is-spinning'); }
    state.syncProgress = {
      active: true, initialLoad: isFullLoad, pct: 8, text: _t('sync.connectingDelta'),
      rev: state.latestRev, targetRev: state.latestRev, remoteDevice: '',
    };
    setCloudOnlineState('syncing');
    refreshActiveSyncPlaceholder();
    try {
      if (!forceFull) {
        await flushOfflineOutbox(true);
      }
      if (forceFull) {
        await idbCache.clearData();
        state.latestRev = 0; state.cursorMap.clear();
        state.notes.clear(); state.trashedNotes.clear(); state.noteTags.clear();
        state.whiteboards.clear(); state.wbAssetMetas.clear(); state.wbSnapshots.clear();
        state.bmSpaces.clear(); state.bmCategories.clear(); state.bmItems.clear();
        state.vaultItems.clear(); state.trashedVaultItems.clear();
        refreshActiveSyncPlaceholder();
      }
      let cursor = state.latestRev;
      let pulled = 0;
      let batchCount = 0;
      let checkedRollback = false;
      while (true) {
        const res = await apiFetch(`/api/sync/pull?since=${cursor}&limit=80&exclude=note_file_meta`);
        const serverLatest = Number(res.latest_rev || 0);
        batchCount += 1;

        // Cloud DB rollback / recreate guard: if server latest_rev < local cached rev, purge & full re-pull
        if (!checkedRollback && cursor > 0 && serverLatest < cursor) {
          checkedRollback = true;
          isFullLoad = true;
          state.syncProgress.initialLoad = true;
          await idbCache.clearData();
          state.latestRev = 0; state.cursorMap.clear();
          state.notes.clear(); state.trashedNotes.clear(); state.noteTags.clear();
          state.whiteboards.clear(); state.wbAssetMetas.clear(); state.wbSnapshots.clear();
          state.bmSpaces.clear(); state.bmCategories.clear(); state.bmItems.clear();
          state.vaultItems.clear(); state.trashedVaultItems.clear();
          refreshActiveSyncPlaceholder();
          cursor = 0;
          continue;
        }
        checkedRollback = true;

        const records = res.records || [];
        if (records.length > 0) {
          pulled += await applyCipherRecordsBatch(records);
          const nextRev = Math.max(state.latestRev, Number(res.next_cursor || 0), res.has_more ? 0 : serverLatest);
          state.latestRev = nextRev;
          // Persist ONLY AES-256-GCM ciphertext records + cursor into local IndexedDB
          await idbCache.putRecordsAndRev(records, state.latestRev, state.saltB64);
        } else if (serverLatest > state.latestRev) {
          state.latestRev = serverLatest;
          await idbCache.putRecordsAndRev([], state.latestRev, state.saltB64);
        }

        const pct = !res.has_more
          ? 100
          : serverLatest > 0
            ? Math.min(96, Math.max(12, Math.round((state.latestRev / serverLatest) * 100)))
            : Math.min(92, 16 + batchCount * 16);
        state.syncProgress = {
          active: true,
          initialLoad: isFullLoad,
          pct,
          text: serverLatest > 0
            ? _t('sync.decryptingRev', { rev: state.latestRev, target: serverLatest, pulled: pulled ? _t('sync.pulledSuffix', { n: pulled }) : '' })
            : _t('sync.decryptingCloud'),
          rev: state.latestRev,
          targetRev: serverLatest,
          remoteDevice: '',
        };
        updateSyncProgressDom();

        $('revBadge').textContent = `#${state.latestRev}`;
        if ($('mobileRevBadge')) $('mobileRevBadge').textContent = `#${state.latestRev}`;
        updateCounts();
        // During cold/full load, hold rendering until 100% so all cards & thumbnails appear in one clean frame
        if (!isFullLoad && dirtyTabs.has(state.activeTab)) renderTab(state.activeTab);
        if (!res.has_more || res.next_cursor <= cursor) break;
        cursor = res.next_cursor;
      }
      void refreshCacheStats();
      if (pulled > 0) showToast(silent ? _t('sync.pulledSilent', { n: pulled }) : _t('sync.pulledManual', { n: pulled }));
      else if (!silent) showToast(_t('sync.upToDate'));
    } catch (err) {
      syncFailed = true;
      if (!silent) showToast(err.message || _t('sync.failed'));
    } finally {
      pullingNow = false;
      state.syncProgress.active = false;
      state.syncProgress.initialLoad = false;
      $('syncBtn').classList.remove('is-spinning');
      if ($('mobileSyncBtn')) { $('mobileSyncBtn').disabled = false; $('mobileSyncBtn').classList.remove('is-spinning'); }
      setCloudOnlineState(syncFailed ? 'offline' : 'online');
      if (isFullLoad || dirtyTabs.has(state.activeTab)) renderTab(state.activeTab);
      else refreshActiveSyncPlaceholder();
    }
  };

  // ==================== OFFLINE OUTBOX & PUSH MUTATION (delegated to offline-sync.js) ====================

  window.toggleCipherCache = async function toggleCipherCache() {
    state.cacheEnabled = !state.cacheEnabled;
    await idbCache.setEnabled(state.cacheEnabled);
    if (state.cacheEnabled) {
      showToast(_t('sync.cacheEnabled'));
      await syncFromCloud(true, true);
    } else {
      showToast(_t('sync.cacheDisabled'));
    }
    await refreshCacheStats();
  };

  window.clearCipherCacheNow = async function clearCipherCacheNow() {
    await idbCache.clearData();
    await refreshCacheStats();
    showToast(_t('sync.cacheCleared'));
  };

  window.rebuildCipherCacheNow = async function rebuildCipherCacheNow() {
    if (!state.cacheEnabled) {
      state.cacheEnabled = true;
      await idbCache.setEnabled(true);
    }
    showToast(_t('sync.cacheRebuilding'));
    await syncFromCloud(false, true);
    await refreshCacheStats();
  };

  function currentMobileSearchInput() {
    if (state.activeTab === 'notes') return $('noteSearch');
    if (state.activeTab === 'whiteboards') return $('wbSearch');
    if (state.activeTab === 'bookmarks') return $('bmSearch');
    if (state.activeTab === 'vault') return $('vaultSearch');
    return null;
  }

  function updateMobileHeader() {
    const titles = { notes: _t('nav.allNotes'), whiteboards: _t('nav.allBoards'), bookmarks: _t('nav.allBookmarks'), vault: _t('nav.vault'), quota: _t('nav.settings') };
    if ($('mobileTabTitle')) $('mobileTabTitle').textContent = titles[state.activeTab] || 'Racoon';

    const srcInp = currentMobileSearchInput();
    const qVal = (srcInp?.value || '').trim();
    const subBtn = $('mobileTabSubBtn');
    const subTxt = $('mobileTabSubText');
    let subStr = '';
    let clickable = false;

    const onlineCnt = state.onlineClients.length;
    const outboxBadge = state.outboxCount > 0 ? _t('nav.outboxPrefix', { n: state.outboxCount }) : '';
    const statusPrefix = state.cloudOnline === 'offline'
      ? _t('nav.offlinePrefix', { outbox: outboxBadge })
      : state.cloudOnline === 'syncing'
        ? _t('nav.syncingPrefix', { pct: Math.max(0, Math.round(state.syncProgress.pct || 0)) })
        : outboxBadge
          ? outboxBadge
          : onlineCnt > 1
            ? _t('nav.onlineCountPrefix', { n: onlineCnt })
            : '';

    if (qVal) {
      subStr = _t('nav.searchClearHint', { q: qVal.slice(0, 12) + (qVal.length > 12 ? '…' : '') });
      clickable = true;
    } else if (state.activeTab === 'vault' && state.vaultFilter !== 'all') {
      subStr = state.vaultFilter === 'fav' ? _t('nav.favOnlyHint') : _t('nav.totpOnlyHint');
      clickable = true;
    } else if (state.activeTab === 'bookmarks' && state.bmSpaceFilter !== 'all') {
      const sp = state.bmSpaces.get(state.bmSpaceFilter);
      subStr = _t('nav.spaceFilterHint', { name: sp?.name || _t('nav.filterSpace') });
      clickable = true;
    } else if (state.activeTab === 'whiteboards' && window.RacoonWb?.getCategory?.() && window.RacoonWb.getCategory() !== 'all') {
      const cat = window.RacoonWb.getCategory();
      subStr = cat === 'favorites' ? _t('nav.wbFavHint') : _t('nav.wbRecentHint');
      clickable = true;
    } else if (state.activeTab === 'notes') {
      subStr = _t('nav.notesSub', { prefix: statusPrefix, n: state.notes.size, rev: state.latestRev });
    } else if (state.activeTab === 'whiteboards') {
      subStr = _t('nav.boardsSub', { prefix: statusPrefix, n: state.whiteboards.size, rev: state.latestRev });
    } else if (state.activeTab === 'bookmarks') {
      subStr = _t('nav.bookmarksSub', { prefix: statusPrefix, n: state.bmItems.size, rev: state.latestRev });
    } else if (state.activeTab === 'vault') {
      subStr = _t('nav.vaultSub', { prefix: statusPrefix, n: state.vaultItems.size, rev: state.latestRev });
    } else {
      subStr = _t('nav.quotaSub', { status: state.cloudOnline === 'offline' ? _t('nav.offline') : state.cloudOnline === 'syncing' ? _t('nav.syncingCloud') : _t('nav.online'), rev: state.latestRev });
    }
    if (subTxt) subTxt.textContent = subStr;
    if (subBtn) subBtn.classList.toggle('clickable', clickable);
    const mDot = $('mobileOnlineDot');
    if (mDot) {
      mDot.classList.toggle('syncing', state.cloudOnline === 'syncing');
      mDot.classList.toggle('offline', state.cloudOnline === 'offline');
    }

    const settingsOrb = $('mobileSettingsOrb');
    if (settingsOrb) {
      settingsOrb.classList.toggle('is-active', state.activeTab === 'quota');
      settingsOrb.title = state.activeTab === 'quota' ? _t('nav.backToPrev') : _t('nav.settingsAndQuota');
    }

    const leftOrb = $('mobileLeftOrb');
    if (leftOrb) {
      if (state.activeTab === 'quota') {
        leftOrb.title = _t('nav.refreshSync');
        leftOrb.classList.remove('is-active');
        leftOrb.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 11a8 8 0 0 0-14.9-4M4 4v4h4"/><path d="M4 13a8 8 0 0 0 14.9 4M20 20v-4h-4"/></svg>`;
      } else {
        leftOrb.title = _t('common.search');
        leftOrb.classList.toggle('is-active', Boolean(qVal));
        leftOrb.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>`;
      }
    }

    const fab = $('mobileFabBtn');
    if (fab) {
      // Bottom-right orphan FAB is retired in favor of inline dashed `+` cards inside every list
      // plus the scroll-reveal topbar `+` button so the centered 360° orb stays pure & symmetrical.
      fab.classList.add('hidden');
    }
    const scrollAddBtn = $('mobileScrollAddBtn');
    if (scrollAddBtn) {
      const addTitles = { notes: _t('note.new'), whiteboards: _t('wb.newBoard'), bookmarks: _t('bm.add'), vault: _t('vault.addPassword') };
      scrollAddBtn.title = addTitles[state.activeTab] || _t('common.new');
    }
    syncMobileScrollRevealAdd();
  }

  function getActiveMobileScrollContainer() {
    if (state.activeTab === 'notes') {
      return document.querySelector('#tab-notes .notes-sidebar') || $('notesList');
    }
    if (state.activeTab === 'whiteboards') {
      return document.querySelector('#wbMount .wbg-scroll') || document.querySelector('#wbMount .wbg-main') || $('wbMount');
    }
    if (state.activeTab === 'bookmarks') {
      return document.querySelector('#tab-bookmarks .bm-stage') || $('bmScroll');
    }
    if (state.activeTab === 'vault') {
      return document.querySelector('#tab-vault .vault-stage') || $('vaultScroll');
    }
    if (state.activeTab === 'quota') {
      return document.querySelector('#tab-quota .quota-stage') || $('quotaScroll');
    }
    return null;
  }

  function syncMobileScrollRevealAdd() {
    const topbar = $('mobileTopbar');
    if (!topbar) return;
    if (!isMobileView() || state.activeTab === 'quota' || state.mobileSearchOpen) {
      topbar.classList.remove('is-scrolled-deep');
      return;
    }
    const scroller = getActiveMobileScrollContainer();
    const y = scroller ? scroller.scrollTop : 0;
    const wasDeep = topbar.classList.contains('is-scrolled-deep');
    // Hysteresis (reveal at >= 160px, hide below < 110px) prevents flicker around threshold
    const isDeep = wasDeep ? y >= 110 : y >= 160;
    topbar.classList.toggle('is-scrolled-deep', isDeep);
  }

  window.scrollMobileListToTop = function scrollMobileListToTop() {
    if (!isMobileView()) return;
    const scroller = getActiveMobileScrollContainer();
    if (scroller && scroller.scrollTop > 0) {
      try { scroller.scrollTo({ top: 0, behavior: 'smooth' }); } catch { scroller.scrollTop = 0; }
    }
  };

  // Capture passive scroll events across all mobile module lists to reveal/hide topbar `+`
  let mobileScrollRevealRaf = 0;
  document.addEventListener('scroll', (ev) => {
    if (!isMobileView()) return;
    const t = ev.target;
    if (!(t instanceof Element)) return;
    if (
      t.classList.contains('notes-sidebar')
      || t.classList.contains('bm-stage')
      || t.classList.contains('vault-stage')
      || t.classList.contains('wbg-scroll')
      || t.id === 'notesList'
      || t.id === 'bmScroll'
      || t.id === 'vaultScroll'
    ) {
      if (!mobileScrollRevealRaf) {
        mobileScrollRevealRaf = requestAnimationFrame(() => {
          mobileScrollRevealRaf = 0;
          syncMobileScrollRevealAdd();
        });
      }
    }
  }, { capture: true, passive: true });

  window.onMobileLeftOrb = function onMobileLeftOrb() {
    if (state.activeTab === 'quota') { syncFromCloud(); return; }
    openMobileSearch();
  };

  window.openMobileSearch = function openMobileSearch() {
    const srcInp = currentMobileSearchInput();
    if (!srcInp) return;
    state.mobileSearchOpen = true;
    const placeholders = { notes: _t('note.searchPlaceholder'), whiteboards: _t('wb.searchPlaceholder'), bookmarks: _t('bm.searchPlaceholder'), vault: _t('vault.searchPlaceholder') };
    const qInp = $('mobileQuickSearch');
    if (qInp) {
      qInp.placeholder = placeholders[state.activeTab] || _t('common.searchEllipsis');
      qInp.value = srcInp.value || '';
      $('mobileSearchClear')?.classList.toggle('hidden', !qInp.value);
    }
    $('mobileTopbar')?.classList.add('is-searching');
    // Focus synchronously inside user gesture so iOS Safari opens keyboard reliably during morph
    try { qInp?.focus({ preventScroll: true }); } catch { qInp?.focus(); }
  };

  window.onMobileQuickSearch = function onMobileQuickSearch(val) {
    const srcInp = currentMobileSearchInput();
    if (srcInp) srcInp.value = val;
    $('mobileSearchClear')?.classList.toggle('hidden', !val);
    debouncedSearch(state.activeTab);
    updateMobileHeader();
  };

  window.clearMobileSearchInput = function clearMobileSearchInput() {
    const qInp = $('mobileQuickSearch');
    if (qInp) { qInp.value = ''; qInp.focus({ preventScroll: true }); }
    onMobileQuickSearch('');
  };

  window.closeMobileSearch = function closeMobileSearch(clearVal) {
    state.mobileSearchOpen = false;
    const qInp = $('mobileQuickSearch');
    if (qInp) qInp.blur();
    if (clearVal) {
      if (qInp) qInp.value = '';
      const srcInp = currentMobileSearchInput();
      if (srcInp && srcInp.value) {
        srcInp.value = '';
        renderTab(state.activeTab);
      }
    }
    $('mobileTopbar')?.classList.remove('is-searching');
    updateMobileHeader();
  };

  window.onMobileSubClick = function onMobileSubClick() {
    const srcInp = currentMobileSearchInput();
    if (srcInp && srcInp.value.trim()) {
      srcInp.value = '';
      if ($('mobileQuickSearch')) $('mobileQuickSearch').value = '';
      renderTab(state.activeTab);
      updateMobileHeader();
      return;
    }
    if (state.outboxCount > 0 && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
      void retryOfflineOutboxNow();
      return;
    }
    if (state.activeTab === 'vault' && state.vaultFilter !== 'all') {
      setVaultFilter('all');
      return;
    }
    if (state.activeTab === 'bookmarks' && state.bmSpaceFilter !== 'all') {
      setBmSpace('all');
      return;
    }
    if (state.activeTab === 'whiteboards' && window.RacoonWb?.getCategory?.() !== 'all') {
      window.RacoonWb?.setCategory?.('all');
      return;
    }
    openOnlineClientsSheet();
  };

  window.setMobileNotesView = function setMobileNotesView(mode) {
    state.mobileNotesView = mode === 'list' ? 'list' : 'gallery';
    closeModal();
    renderNotes();
  };

  window.openLanguagePickerSheet = function openLanguagePickerSheet() {
    const cur = window.RacoonI18n ? window.RacoonI18n.getMode() : 'system';
    const mark = (m, lbl) => (cur === m ? `${lbl} ✓` : lbl);
    openActionSheet(_t('lang.title'), _t('lang.desc'), [
      { label: mark('system', _t('lang.system')), onclick: `closeModal();setPwaLanguage('system')` },
      { label: mark('zh-CN', _t('lang.zhCN')), onclick: `closeModal();setPwaLanguage('zh-CN')` },
      { label: mark('zh-TW', _t('lang.zhTW')), onclick: `closeModal();setPwaLanguage('zh-TW')` },
      { label: mark('en', _t('lang.en')), onclick: `closeModal();setPwaLanguage('en')` },
    ]);
  };

  window.setPwaLanguage = function setPwaLanguage(mode) {
    if (!window.RacoonI18n) return;
    window.RacoonI18n.setMode(mode);
    showToast(_t('lang.switched'));
  };

  window.openMobileMoreSheet = function openMobileMoreSheet() {
    const actions = [
      { label: _t('sheet.globalSearch'), onclick: `closeModal();openGlobalSpotlight()` },
    ];
    if (state.activeTab === 'notes') {
      const nextMode = state.mobileNotesView === 'gallery' ? 'list' : 'gallery';
      actions.push({
        label: nextMode === 'list' ? _t('sheet.switchList') : _t('sheet.switchGallery'),
        onclick: `setMobileNotesView('${nextMode}')`,
      });
      if (state.noteFilter !== 'all') {
        actions.push({ label: _t('sheet.viewAllNotes'), onclick: `closeModal();setNoteFilter('all')` });
      }
      actions.push({
        label: _t('sheet.trashCount', { n: state.trashedNotes.size }),
        onclick: `closeModal();setNoteFilter('trash')`,
      });
    } else if (state.activeTab === 'whiteboards') {
      const wbLayout = window.RacoonWb?.getLayout?.() || 'grid';
      const wbCat = window.RacoonWb?.getCategory?.() || 'all';
      actions.push({
        label: wbLayout === 'grid' ? _t('sheet.switchList') : _t('sheet.switchGrid'),
        onclick: `closeModal();RacoonWb.setLayout('${wbLayout === 'grid' ? 'list' : 'grid'}')`,
      });
      actions.push({ label: _t('sheet.newFromTemplate'), onclick: `closeModal();RacoonWb.openTemplatesModal?.()` });
      actions.push({ label: _t('sheet.openQuickSticky'), onclick: `closeModal();RacoonWb.openQuickStickyBoard()` });
      actions.push({ label: _t('sheet.batchBoards'), onclick: `closeModal();RacoonWb.toggleBatchMode()` });
      const conflictCnt = window.RacoonWb?.getConflictCount?.() || 0;
      if (conflictCnt > 0) {
        actions.push({ label: _t('sheet.cleanConflicts', { n: conflictCnt }), danger: true, onclick: `closeModal();RacoonWb.cleanupConflictCopies()` });
      }
      if (wbCat !== 'all') actions.push({ label: _t('sheet.showAllBoards'), onclick: `closeModal();RacoonWb.setCategory('all')` });
      if (wbCat !== 'recent') actions.push({ label: _t('sheet.recentOnly'), onclick: `closeModal();RacoonWb.setCategory('recent')` });
      if (wbCat !== 'favorites') actions.push({ label: _t('sheet.favBoardsOnly'), onclick: `closeModal();RacoonWb.setCategory('favorites')` });
    } else if (state.activeTab === 'vault') {
      if (state.vaultFilter !== 'all') actions.push({ label: _t('sheet.showAllVault'), onclick: `closeModal();setVaultFilter('all')` });
      if (state.vaultFilter !== 'fav') actions.push({ label: _t('sheet.favVaultOnly'), onclick: `closeModal();setVaultFilter('fav')` });
      if (state.vaultFilter !== 'totp') actions.push({ label: _t('sheet.totpOnly'), onclick: `closeModal();setVaultFilter('totp')` });
      if (state.vaultFilter !== 'audit') actions.push({ label: _t('sheet.vaultAudit'), onclick: `closeModal();setVaultFilter('audit')` });
      actions.push({ label: _t('sheet.vaultTrashCount', { n: state.trashedVaultItems.size }), onclick: `closeModal();setVaultFilter('trash')` });
    } else if (state.activeTab === 'bookmarks') {
      const spaces = Array.from(state.bmSpaces.values()).sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0));
      if (spaces.length > 1) {
        if (state.bmSpaceFilter !== 'all') actions.push({ label: _t('sheet.showAllSpaces'), onclick: `closeModal();setBmSpace('all')` });
        spaces.slice(0, 4).forEach((s) => {
          if (state.bmSpaceFilter !== s.id) {
            actions.push({ label: _t('sheet.onlySpace', { name: s.name }), onclick: `closeModal();setBmSpace('${escJsAttr(s.id)}')` });
          }
        });
      }
    } else if (state.activeTab === 'quota') {
      actions.push({ label: _t('sheet.refreshQuota'), onclick: `closeModal();refreshQuota()` });
    }
    if (state.activeTab !== 'quota') {
      actions.push({ label: _t('sheet.openSettings'), onclick: `closeModal();switchTab('quota')` });
    }
    actions.push({
      label: _t('sheet.language', { cur: window.RacoonI18n ? window.RacoonI18n.getModeLabel() : 'System' }),
      onclick: `closeModal();openLanguagePickerSheet()`,
    });
    if (!isStandalonePwa()) {
      actions.push({ label: _t('pwa.guideTitle'), onclick: `closeModal();openPwaInstallGuide()` });
    }
    actions.push({ label: _t('sheet.syncNow'), onclick: `closeModal();syncFromCloud()` });
    actions.push({ label: _t('nav.lockAndWipe'), danger: true, onclick: `closeModal();lockAndWipe()` });

    const titles = { notes: _t('nav.allNotes'), whiteboards: _t('nav.allBoards'), bookmarks: _t('nav.allBookmarks'), vault: _t('nav.vault'), quota: _t('nav.settings') };
    openActionSheet(titles[state.activeTab] || 'Racoon Cloud', _t('sheet.cursorVer', { rev: state.latestRev, ver: state.serverVersion }), actions);
  };

  window.confirmLogoutMobile = function confirmLogoutMobile() {
    openActionSheet(
      _t('quota.logoutTitle'),
      _t('quota.logoutSub'),
      [{ label: _t('quota.logout'), danger: true, onclick: 'closeModal();lockAndWipe()' }]
    );
  };

  window.mobileQuickAdd = function mobileQuickAdd() {
    if (state.activeTab === 'notes') createNewNote();
    else if (state.activeTab === 'whiteboards') {
      openActionSheet(_t('sheet.newBoardSheet'), _t('sheet.newBoardSheetSub'), [
        { label: _t('sheet.newBlankBoard'), onclick: 'closeModal();RacoonWb.createNewBoard()' },
        { label: _t('sheet.newTemplateBoard'), onclick: 'closeModal();RacoonWb.openTemplatesModal?.()' },
        { label: _t('sheet.newQuickSticky'), onclick: 'closeModal();RacoonWb.openQuickStickyComposer()' },
      ]);
    }
    else if (state.activeTab === 'bookmarks') openBookmarkModal();
    else if (state.activeTab === 'vault') openVaultModal();
    else if (state.activeTab === 'quota') refreshQuota();
  };

  function updateCounts() {
    $('cntNotes').textContent = String(state.notes.size);
    $('notesHeaderCnt').textContent = String(state.notes.size);
    if ($('notesCatCnt')) $('notesCatCnt').textContent = `(${state.notes.size})`;
    if ($('cntWhiteboards')) $('cntWhiteboards').textContent = String(state.whiteboards.size);
    $('cntBookmarks').textContent = String(state.bmItems.size);
    $('cntVault').textContent = String(state.vaultItems.size);
    updateMobileHeader();
  }

  function renderTab(tab) {
    if (tab === 'notes') renderNotes();
    else if (tab === 'whiteboards') renderWhiteboards();
    else if (tab === 'bookmarks') renderBookmarks();
    else if (tab === 'vault') renderVault();
    dirtyTabs.delete(tab);
  }

  const TAB_ORDER = ['notes', 'whiteboards', 'bookmarks', 'vault', 'quota'];
  const CAPSULE_TABS = ['notes', 'whiteboards', 'bookmarks', 'vault'];
  let mobileSwipeTimer = null;
  let mobileGesturesBound = false;

  function setMobilePillPos(pos, sx = 1, sy = 1) {
    const pill = $('mobileTabPill');
    if (!pill) return;
    pill.style.setProperty('--tab-pos', String(pos));
    pill.style.setProperty('--pill-sx', String(sx));
    pill.style.setProperty('--pill-sy', String(sy));
  }

  function resetAllMobilePanes(activeTab) {
    clearTimeout(mobileSwipeTimer);
    mobileSwipeTimer = null;
    TAB_ORDER.forEach((t) => {
      const el = $(`tab-${t}`);
      if (!el) return;
      el.classList.remove('m-swiping', 'm-animating');
      el.classList.toggle('m-active', t === activeTab);
      el.classList.toggle('hidden', t !== activeTab);
      el.style.transform = '';
      el.style.opacity = '';
    });
  }

  function prepareTabContent(tab) {
    if (tab === 'quota') {
      renderQuota();
      void refreshQuota();
    } else if (
      dirtyTabs.has(tab)
      || state.syncProgress.active
      || document.querySelector(`#tab-${tab} .sync-stage-box`)
      || (tab === 'bookmarks' && !$('bmScroll')?.firstElementChild)
      || (tab === 'vault' && !$('vaultScroll')?.firstElementChild)
    ) {
      renderTab(tab);
    } else if (tab === 'vault') {
      updateLiveTotps();
    }
  }

  window.switchTab = function switchTab(tab, opts = {}) {
    if (!TAB_ORDER.includes(tab)) return;
    if (state.mobileSearchOpen) closeMobileSearch(false);

    const prevTab = state.activeTab;
    const prevIdx = TAB_ORDER.indexOf(prevTab);
    const nextIdx = TAB_ORDER.indexOf(tab);
    state.activeTab = tab;

    if (tab !== 'notes') {
      $('appView')?.classList.remove('in-note-detail');
      if (typeof closeMobileWheel === 'function') closeMobileWheel();
    if (typeof closeGlobalSpotlight === 'function') closeGlobalSpotlight();
    if (typeof stopWebNoteCollab === 'function') stopWebNoteCollab();
    } else {
      $('appView')?.classList.toggle('in-note-detail', $('notesGrid')?.classList.contains('editing'));
      if (state.activeNoteHash && state.notes.has(state.activeNoteHash) && typeof startWebNoteCollab === 'function') {
        startWebNoteCollab(state.notes.get(state.activeNoteHash));
      }
    }
    if (tab !== 'whiteboards') {
      $('appView')?.classList.remove('in-wb-canvas');
    } else {
      $('appView')?.classList.toggle('in-wb-canvas', Boolean(window.RacoonWb?.isInCanvas?.()));
    }

    updateMobileHeader();
    document.querySelectorAll('[data-tab]').forEach((el) => el.classList.toggle('active', el.getAttribute('data-tab') === tab));

    // Animate bottom Liquid Glass pill & Radial Wheel Orb smoothly via pure GPU transform
    const nav = $('mobileNav');
    nav?.classList.remove('is-dragging', 'is-scrubbing');
    const capsuleIdx = CAPSULE_TABS.indexOf(tab);
    nav?.classList.toggle('is-pill-hidden', capsuleIdx < 0);
    if (capsuleIdx >= 0) setMobilePillPos(capsuleIdx, 1, 1);
    syncMobileWheelActiveTab(tab, prevTab !== tab);

    try {
      prepareTabContent(tab);
    } catch (err) {
      console.error('[switchTab] prepareTabContent failed for', tab, err);
    }

    // Desktop or same-tab / swipe-committed instant settle
    if (!isMobileView() || prevTab === tab || opts.fromSwipe) {
      resetAllMobilePanes(tab);
      return;
    }

    // Mobile tap switch: crisp 260ms directional GPU cross-slide (26px + fade)
    clearTimeout(mobileSwipeTimer);
    const dir = nextIdx > prevIdx ? 1 : -1;
    const prevEl = $(`tab-${prevTab}`);
    const nextEl = $(`tab-${tab}`);

    TAB_ORDER.forEach((t) => {
      const el = $(`tab-${t}`);
      if (!el || t === prevTab || t === tab) return;
      el.classList.remove('m-active', 'm-swiping', 'm-animating');
      el.classList.add('hidden');
      el.style.transform = '';
      el.style.opacity = '';
    });

    if (prevEl && nextEl) {
      prevEl.classList.remove('m-animating', 'hidden');
      prevEl.classList.add('m-swiping');
      prevEl.classList.remove('m-active');
      prevEl.style.transform = 'translate3d(0, 0, 0)';
      prevEl.style.opacity = '1';

      nextEl.classList.remove('m-animating', 'hidden', 'm-swiping');
      nextEl.classList.add('m-active');
      nextEl.style.transform = `translate3d(${dir * 32}px, 0, 0)`;
      nextEl.style.opacity = '0';

      // Force single compositor start frame before animating
      void nextEl.offsetWidth;

      prevEl.classList.add('m-animating');
      nextEl.classList.add('m-animating');
      prevEl.style.transform = `translate3d(${-dir * 24}px, 0, 0)`;
      prevEl.style.opacity = '0';
      nextEl.style.transform = 'translate3d(0, 0, 0)';
      nextEl.style.opacity = '1';

      mobileSwipeTimer = setTimeout(() => resetAllMobilePanes(tab), 310);
    } else {
      resetAllMobilePanes(tab);
    }
  };

  const WHEEL_TABS = ['notes', 'whiteboards', 'bookmarks', 'vault'];
  const WHEEL_LOCAL_ANGLES = [-54, -18, 18, 54];
  const WHEEL_SECTOR_HALF = 18;
  const WHEEL_ENTRY_HALF = 16.5;
  const WHEEL_HYSTERESIS_DEG = 1.8;
  const WHEEL_DEG_PER_PX = 0.65;
  const WHEEL_HOLD_OPEN_MS = 110;
  const WHEEL_DISC_R = 186;
  const WHEEL_OUTER_CANCEL_PAD = 30;
  const WHEEL_OUTER_REENTER_PAD = 20;
  const WHEEL_META = {
    notes: {
      labelKey: 'nav.notes', tone: 'tone-note', color: '#F39A56',
      beam: 'rgba(243, 154, 86, .28)', edge: 'rgba(253, 216, 184, .82)', core: 'rgba(243, 154, 86, .46)',
      localAngle: -54,
    },
    whiteboards: {
      labelKey: 'nav.whiteboards', tone: 'tone-wb', color: '#A78BFA',
      beam: 'rgba(167, 139, 250, .28)', edge: 'rgba(221, 214, 254, .82)', core: 'rgba(167, 139, 250, .46)',
      localAngle: -18,
    },
    bookmarks: {
      labelKey: 'nav.bookmarks', tone: 'tone-bookmark', color: '#38BDF8',
      beam: 'rgba(56, 189, 248, .28)', edge: 'rgba(186, 230, 253, .82)', core: 'rgba(56, 189, 248, .46)',
      localAngle: 18,
    },
    vault: {
      labelKey: 'nav.vault', tone: 'tone-vault', color: '#34D399',
      beam: 'rgba(52, 211, 153, .28)', edge: 'rgba(167, 243, 208, .82)', core: 'rgba(52, 211, 153, .46)',
      localAngle: 54,
    },
    quota: {
      labelKey: 'nav.settings', tone: 'tone-quota', color: '#CBD5E1',
      beam: 'rgba(203, 213, 225, .20)', edge: 'rgba(241, 245, 249, .58)', core: 'rgba(203, 213, 225, .32)',
      localAngle: 0,
    },
  };
  const WHEEL_NEUTRAL_BEAM = {
    beam: 'rgba(255, 255, 255, .15)',
    edge: 'rgba(255, 255, 255, .56)',
    core: 'rgba(255, 255, 255, .28)',
    color: 'rgba(255, 255, 255, .86)',
  };

  function applyDiscRubberBand(rawDeg) {
    const limit = 56;
    if (Math.abs(rawDeg) <= limit) return rawDeg;
    const excess = Math.abs(rawDeg) - limit;
    return Math.sign(rawDeg) * (limit + 26 * Math.tanh(excess / 38));
  }

  function applyGentleDetent(discDeg, idx) {
    if (idx < 0 || idx >= WHEEL_LOCAL_ANGLES.length) return discDeg;
    const snapDeg = -WHEEL_LOCAL_ANGLES[idx];
    const offset = discDeg - snapDeg;
    if (Math.abs(offset) >= WHEEL_SECTOR_HALF) return discDeg;
    // Whisper-light 15% cosine centering pull (relaxed damping, silky fine-tuning)
    const pull = 0.15 * offset * Math.cos((offset / WHEEL_SECTOR_HALF) * (Math.PI * 0.5));
    return discDeg - pull;
  }

  const WHEEL_GEAR_SVG = `<svg class="rail-svg" viewBox="0 0 24 24"><path class="tone-fill" d="M12 8.6a3.4 3.4 0 1 0 0 6.8 3.4 3.4 0 0 0 0-6.8Z"/><path class="tone-stroke" d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.08a1.65 1.65 0 0 0 .92-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.08a1.65 1.65 0 0 0 1.51.92H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"/><circle class="tone-detail" cx="12" cy="12" r="3.1"/></svg>`;
  const WHEEL_TONES = ['tone-note', 'tone-wb', 'tone-bookmark', 'tone-vault', 'tone-quota'];
  const mobileWheelState = {
    style: (() => {
      try { return localStorage.getItem('racoon_mobile_nav_style') === 'capsule' ? 'capsule' : 'wheel'; } catch { return 'wheel'; }
    })(),
    lastCoreTab: 'notes',
    open: false,
    hoveredIdx: -1,
    cancelReason: null, // null | 'neutral' | 'outside'
    activePointerId: null,
    holdTimer: null,
    startX: 0,
    startY: 0,
    wheelCx: 0,
    wheelCy: 0,
    moved: false,
    // 120fps Relaxed Spring-Damper Physics for Rotating 360° Crystal Disc
    physAngle: 0,
    physVel: 0,
    targetAngle: 0,
    orbDx: 0,
    targetOrbDx: 0,
    rafId: 0,
    lastRafT: 0,
  };

  window.toggleMobileSettings = function toggleMobileSettings() {
    closeMobileWheel();
    if (state.activeTab === 'quota') {
      switchTab(WHEEL_TABS.includes(mobileWheelState.lastCoreTab) ? mobileWheelState.lastCoreTab : 'notes');
    } else {
      switchTab('quota');
    }
  };

  function applyWheelPhysicsDom() {
    const rotor = $('mobileWheelRotor');
    const orb = $('mobileWheelOrb');
    const degStr = `${mobileWheelState.physAngle.toFixed(2)}deg`;
    if (rotor) rotor.style.setProperty('--disc-deg', degStr);
    if (orb) orb.style.setProperty('--orb-dx', `${mobileWheelState.orbDx.toFixed(2)}px`);
  }

  function stopWheelPhysicsLoop() {
    if (mobileWheelState.rafId) {
      cancelAnimationFrame(mobileWheelState.rafId);
      mobileWheelState.rafId = 0;
    }
    mobileWheelState.lastRafT = 0;
  }

  function startWheelPhysicsLoop() {
    if (mobileWheelState.rafId) return;
    mobileWheelState.lastRafT = performance.now();
    const step = (now) => {
      if (!mobileWheelState.open) {
        mobileWheelState.rafId = 0;
        return;
      }
      const dt = Math.min(0.032, Math.max(0.004, (now - mobileWheelState.lastRafT) / 1000));
      mobileWheelState.lastRafT = now;

      // Light, nimble critically-damped spring (k=680, c=46 => zeta ~ 0.88) for effortless rotation
      const angleErr = mobileWheelState.targetAngle - mobileWheelState.physAngle;
      const accel = 680 * angleErr - 46 * mobileWheelState.physVel;
      mobileWheelState.physVel += accel * dt;
      mobileWheelState.physAngle += mobileWheelState.physVel * dt;

      const pullAlpha = 1 - Math.exp(-26 * dt);
      mobileWheelState.orbDx += (mobileWheelState.targetOrbDx - mobileWheelState.orbDx) * pullAlpha;

      applyWheelPhysicsDom();
      mobileWheelState.rafId = requestAnimationFrame(step);
    };
    mobileWheelState.rafId = requestAnimationFrame(step);
  }

  function applyMobileNavStyle() {
    const wrap = $('mobileDockWrap');
    if (!wrap) return;
    const isWheel = mobileWheelState.style !== 'capsule';
    wrap.classList.toggle('is-wheel-mode', isWheel);
    if (!isWheel) closeMobileWheel();
  }

  window.setMobileNavStyle = function setMobileNavStyle(style) {
    mobileWheelState.style = style === 'capsule' ? 'capsule' : 'wheel';
    try { localStorage.setItem('racoon_mobile_nav_style', mobileWheelState.style); } catch {}
    applyMobileNavStyle();
    if (state.activeTab === 'quota') renderQuota();
    showToast(mobileWheelState.style === 'wheel' ? _t('nav.switchedToWheel') : _t('nav.switchedToCapsule'));
  };

  function syncMobileWheelActiveTab(tab, animatePop = false) {
    if (WHEEL_TABS.includes(tab)) mobileWheelState.lastCoreTab = tab;
    const meta = WHEEL_META[tab] || WHEEL_META.notes;
    const orb = $('mobileWheelOrb');
    const orbIcon = $('mobileWheelOrbIcon');
    if (orb) {
      WHEEL_TONES.forEach((t) => orb.classList.toggle(t, t === meta.tone));
      if (animatePop) {
        orb.classList.remove('is-pop');
        void orb.offsetWidth;
        orb.classList.add('is-pop');
      }
    }
    const srcSvg = document.querySelector(`#mobileWheelFan .m-wheel-item[data-tab="${tab}"] .rail-svg`);
    if (orbIcon) {
      if (srcSvg) orbIcon.innerHTML = srcSvg.outerHTML;
      else if (tab === 'quota') orbIcon.innerHTML = WHEEL_GEAR_SVG;
    }
    document.querySelectorAll('#mobileWheelFan .m-wheel-item').forEach((el) => {
      el.classList.toggle('active', el.getAttribute('data-tab') === tab);
    });
  }

  function setWheelHover(idx, cancelReason = null) {
    const wrap = $('mobileDockWrap');
    const fan = $('mobileWheelFan');
    const beam = $('mobileWheelBeam');
    const crown = $('mobileWheelCrown');
    const readout = $('mobileWheelReadout');
    const readoutTxt = $('mobileWheelReadoutText');
    if (!wrap || !fan) return;

    const prevIdx = mobileWheelState.hoveredIdx;
    mobileWheelState.hoveredIdx = idx;
    mobileWheelState.cancelReason = idx < 0 ? (cancelReason || 'neutral') : null;

    if (idx < 0) {
      wrap.classList.add('wheel-cancel');
      wrap.classList.toggle('wheel-out', cancelReason === 'outside');
      wrap.classList.remove('wheel-has-target');
      if (readoutTxt) {
        readoutTxt.textContent = cancelReason === 'outside' ? _t('nav.wheelCancel') : _t('nav.wheelPrompt');
      }
      if (beam) {
        beam.style.setProperty('--beam-tint', WHEEL_NEUTRAL_BEAM.beam);
        beam.style.setProperty('--beam-edge', WHEEL_NEUTRAL_BEAM.edge);
        beam.style.setProperty('--beam-core', WHEEL_NEUTRAL_BEAM.core);
      }
      if (crown) crown.style.setProperty('--readout-dot', WHEEL_NEUTRAL_BEAM.color);
      if (readout) readout.style.setProperty('--readout-dot', WHEEL_NEUTRAL_BEAM.color);
      fan.querySelectorAll('.m-wheel-item').forEach((el) => el.classList.remove('is-hover'));
      startWheelPhysicsLoop();
      return;
    }

    const tab = WHEEL_TABS[idx];
    const meta = WHEEL_META[tab] || WHEEL_META.notes;
    wrap.classList.remove('wheel-cancel', 'wheel-out');
    wrap.classList.add('wheel-has-target');
    if (readoutTxt) readoutTxt.textContent = _t(meta.labelKey);
    if (crown) crown.style.setProperty('--readout-dot', meta.color);
    if (readout) readout.style.setProperty('--readout-dot', meta.color);
    if (beam) {
      beam.style.setProperty('--beam-tint', meta.beam);
      beam.style.setProperty('--beam-edge', meta.edge);
      beam.style.setProperty('--beam-core', meta.core);
    }

    if (prevIdx !== idx) {
      fan.querySelectorAll('.m-wheel-item').forEach((el) => {
        el.classList.toggle('is-hover', Number(el.getAttribute('data-widx')) === idx);
      });
      triggerHaptic('tick');
    }
    startWheelPhysicsLoop();
  }

  // ==================== UNIFIED TACTILE HAPTIC ENGINE (iOS 17.4+ Taptic Switch + Android Vibration) ====================
  let lastHapticAt = 0;
  let hapticListenersBound = false;

  function ensureHapticHostBound() {
    if (hapticListenersBound) return;
    const lbl = $('iosHapticLabel');
    const sw = $('iosHapticSwitch');
    if (lbl) lbl.addEventListener('click', (e) => e.stopPropagation());
    if (sw) sw.addEventListener('click', (e) => e.stopPropagation());
    hapticListenersBound = Boolean(lbl && sw);
  }

  function triggerHaptic(kind = 'light') {
    const now = performance.now ? performance.now() : Date.now();
    const minGap = kind === 'tick' ? 35 : 60;
    if (now - lastHapticAt < minGap) return;
    lastHapticAt = now;

    // 1. Standard Vibration API (Android Chrome / supported browsers)
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      const ms = kind === 'press' ? 10 : kind === 'confirm' ? 12 : 7;
      try { navigator.vibrate(ms); } catch {}
      return;
    }

    // 2. iOS 17.4+ / iOS 18 / iOS 26 Safari & Standalone PWA genuine Taptic Engine via native `checkbox[switch]`
    if (isIosDevice()) {
      ensureHapticHostBound();
      const lbl = $('iosHapticLabel');
      if (lbl) {
        try { lbl.click(); } catch {}
      }
    }
  }
  window.triggerHaptic = triggerHaptic;

  function computeWheelCenter() {
    const fan = $('mobileWheelFan');
    const fanBottom = fan ? (parseFloat(getComputedStyle(fan).bottom) || -182) : -182;
    mobileWheelState.wheelCx = window.innerWidth * 0.5;
    mobileWheelState.wheelCy = window.innerHeight - (fanBottom + WHEEL_DISC_R);
  }

  function openMobileWheel() {
    const wrap = $('mobileDockWrap');
    const orb = $('mobileWheelOrb');
    const fan = $('mobileWheelFan');
    if (!wrap || !orb) return;
    computeWheelCenter();
    mobileWheelState.open = true;
    mobileWheelState.physAngle = 0;
    mobileWheelState.physVel = 0;
    mobileWheelState.targetAngle = 0;
    mobileWheelState.orbDx = 0;
    mobileWheelState.targetOrbDx = 0;
    applyWheelPhysicsDom();
    wrap.classList.add('wheel-open', 'wheel-dragging');
    orb.setAttribute('aria-expanded', 'true');
    fan?.setAttribute('aria-hidden', 'false');
    setWheelHover(-1, 'neutral');
    triggerHaptic('bloom');
  }

  function closeMobileWheel() {
    clearTimeout(mobileWheelState.holdTimer);
    mobileWheelState.holdTimer = null;
    stopWheelPhysicsLoop();
    const wrap = $('mobileDockWrap');
    const orb = $('mobileWheelOrb');
    const fan = $('mobileWheelFan');
    if (orb && mobileWheelState.activePointerId !== null) {
      try { orb.releasePointerCapture(mobileWheelState.activePointerId); } catch {}
    }
    mobileWheelState.open = false;
    mobileWheelState.hoveredIdx = -1;
    mobileWheelState.cancelReason = null;
    mobileWheelState.activePointerId = null;
    mobileWheelState.moved = false;
    mobileWheelState.physAngle = 0;
    mobileWheelState.physVel = 0;
    mobileWheelState.targetAngle = 0;
    mobileWheelState.orbDx = 0;
    mobileWheelState.targetOrbDx = 0;
    applyWheelPhysicsDom();
    if (orb) {
      orb.classList.remove('is-pressing');
      orb.setAttribute('aria-expanded', 'false');
    }
    fan?.setAttribute('aria-hidden', 'true');
    wrap?.classList.remove('wheel-open', 'wheel-dragging', 'wheel-cancel', 'wheel-out', 'wheel-has-target');
    fan?.querySelectorAll('.m-wheel-item').forEach((el) => el.classList.remove('is-hover'));
    document.body.classList.remove('is-wheel-touching');
  }

  window.closeMobileWheel = closeMobileWheel;
  window.getMobileWheelDebug = () => ({
    style: mobileWheelState.style,
    open: mobileWheelState.open,
    hoveredIdx: mobileWheelState.hoveredIdx,
    cancelReason: mobileWheelState.cancelReason,
    physAngle: Number(mobileWheelState.physAngle.toFixed(1)),
    targetAngle: Number(mobileWheelState.targetAngle.toFixed(1)),
    activeTab: state.activeTab,
  });

  function resolvePointerSector(discDeg, prevIdx) {
    // Check if the currently highlighted sector is still inside the fixed 12 o'clock pointer sector (±18° + light 1.8° hysteresis)
    if (prevIdx >= 0 && prevIdx < WHEEL_LOCAL_ANGLES.length) {
      const worldDeg = WHEEL_LOCAL_ANGLES[prevIdx] + discDeg;
      if (Math.abs(worldDeg) <= WHEEL_SECTOR_HALF + WHEEL_HYSTERESIS_DEG) {
        return prevIdx;
      }
    }
    // Otherwise pick the module whose rotated world angle sits inside the 12 o'clock pointer beam
    let bestIdx = -1;
    let bestAbs = Infinity;
    for (let i = 0; i < WHEEL_LOCAL_ANGLES.length; i++) {
      const absWorld = Math.abs(WHEEL_LOCAL_ANGLES[i] + discDeg);
      if (absWorld <= WHEEL_ENTRY_HALF && absWorld < bestAbs) {
        bestAbs = absWorld;
        bestIdx = i;
      }
    }
    return bestIdx;
  }

  function updateRotatingWheelFromPointer(clientX, clientY) {
    const dx = clientX - mobileWheelState.startX;
    const distWheel = Math.hypot(clientX - mobileWheelState.wheelCx, clientY - mobileWheelState.wheelCy);
    const isOut = mobileWheelState.cancelReason === 'outside';
    const outLimit = WHEEL_DISC_R + (isOut ? WHEEL_OUTER_REENTER_PAD : WHEEL_OUTER_CANCEL_PAD);

    const discDeg = applyDiscRubberBand(dx * WHEEL_DEG_PER_PX);

    if (distWheel > outLimit) {
      mobileWheelState.targetAngle = discDeg;
      mobileWheelState.targetOrbDx = 0;
      setWheelHover(-1, 'outside');
      return;
    }

    const idx = resolvePointerSector(discDeg, mobileWheelState.hoveredIdx);
    mobileWheelState.targetAngle = applyGentleDetent(discDeg, idx);
    mobileWheelState.targetOrbDx = Math.tanh(dx / 90) * 6;
    setWheelHover(idx, idx < 0 ? 'neutral' : null);
  }

  function bindMobileWheelGestures() {
    applyMobileNavStyle();
    syncMobileWheelActiveTab(state.activeTab, false);
    const orb = $('mobileWheelOrb');
    const scrim = $('mobileWheelScrim');
    if (!orb || orb.__wheelBound) return;
    orb.__wheelBound = true;

    scrim?.addEventListener('pointerdown', () => closeMobileWheel());
    // Fire Taptic Engine synchronously on touchstart BEFORE preventDefault() so iOS Safari/PWA always honors the user gesture
    orb.addEventListener('touchstart', (e) => {
      triggerHaptic('press');
      if (e.cancelable) e.preventDefault();
    }, { passive: false });
    orb.addEventListener('touchmove', (e) => { if (e.cancelable) e.preventDefault(); }, { passive: false });
    orb.addEventListener('contextmenu', (e) => e.preventDefault());
    orb.addEventListener('selectstart', (e) => e.preventDefault());

    // Strict press-and-hold interaction: single quick tap NEVER opens wheel; lifting finger ALWAYS closes wheel
    orb.addEventListener('pointerdown', (e) => {
      if (e.button && e.button !== 0) return;
      triggerHaptic('press');
      e.preventDefault();
      e.stopPropagation();
      document.body.classList.add('is-wheel-touching');
      try { window.getSelection()?.removeAllRanges(); } catch {}
      mobileWheelState.startX = e.clientX;
      mobileWheelState.startY = e.clientY;
      mobileWheelState.moved = false;
      mobileWheelState.activePointerId = e.pointerId;
      orb.classList.add('is-pressing');
      try { orb.setPointerCapture(e.pointerId); } catch {}

      clearTimeout(mobileWheelState.holdTimer);
      mobileWheelState.holdTimer = setTimeout(() => {
        mobileWheelState.holdTimer = null;
        if (mobileWheelState.activePointerId !== null && !mobileWheelState.open) {
          openMobileWheel();
        }
      }, WHEEL_HOLD_OPEN_MS);
    });

    orb.addEventListener('pointermove', (e) => {
      if (mobileWheelState.activePointerId !== e.pointerId) return;
      const dx = e.clientX - mobileWheelState.startX;
      const dy = e.clientY - mobileWheelState.startY;
      const dist = Math.hypot(dx, dy);
      if (!mobileWheelState.open && dist >= 6) {
        mobileWheelState.moved = true;
        clearTimeout(mobileWheelState.holdTimer);
        mobileWheelState.holdTimer = null;
        openMobileWheel();
      }
      if (mobileWheelState.open) {
        updateRotatingWheelFromPointer(e.clientX, e.clientY);
      }
    });

    const finishOrbPointer = (e, cancelled = false) => {
      if (mobileWheelState.activePointerId !== e.pointerId) return;
      clearTimeout(mobileWheelState.holdTimer);
      mobileWheelState.holdTimer = null;
      orb.classList.remove('is-pressing');
      document.body.classList.remove('is-wheel-touching');
      try { orb.releasePointerCapture(e.pointerId); } catch {}
      mobileWheelState.activePointerId = null;

      if (!mobileWheelState.open) {
        // Quick single tap (< 110ms, < 6px): do NOT open wheel mode
        return;
      }

      const targetIdx = cancelled ? -1 : mobileWheelState.hoveredIdx;
      closeMobileWheel();
      if (targetIdx >= 0 && WHEEL_TABS[targetIdx]) {
        triggerHaptic('confirm');
        switchTab(WHEEL_TABS[targetIdx]);
      }
    };

    orb.addEventListener('pointerup', (e) => finishOrbPointer(e, false));
    orb.addEventListener('pointercancel', (e) => finishOrbPointer(e, true));
    orb.addEventListener('lostpointercapture', (e) => {
      if (mobileWheelState.activePointerId === e.pointerId) {
        finishOrbPointer(e, true);
      }
    });
  }

  function bindMobileGestures() {
    if (mobileGesturesBound) return;
    mobileGesturesBound = true;
    bindMobileWheelGestures();

    // 1) Direct Liquid Glass Pill Scrubbing on Bottom Tab Capsule (iOS 26 style)
    const nav = $('mobileNav');
    if (nav) {
      let scrub = null;
      nav.addEventListener('touchstart', (e) => {
        if (!isMobileView() || e.touches.length !== 1) return;
        const t = e.touches[0];
        const rect = nav.getBoundingClientRect();
        scrub = {
          startX: t.clientX,
          rect,
          moved: false,
          targetIdx: Math.max(0, CAPSULE_TABS.indexOf(state.activeTab)),
        };
      }, { passive: true });

      nav.addEventListener('touchmove', (e) => {
        if (!scrub || e.touches.length !== 1) return;
        const x = e.touches[0].clientX;
        if (!scrub.moved && Math.abs(x - scrub.startX) < 7) return;
        scrub.moved = true;
        e.preventDefault();
        nav.classList.remove('is-pill-hidden');
        nav.classList.add('is-dragging', 'is-scrubbing');
        const maxIdx = CAPSULE_TABS.length - 1;
        const innerW = Math.max(1, scrub.rect.width - 8);
        const slotW = innerW / CAPSULE_TABS.length;
        let rawPos = (x - (scrub.rect.left + 4) - slotW / 2) / slotW;
        // Soft rubber-band past edges
        if (rawPos < 0) rawPos = rawPos * 0.25;
        else if (rawPos > maxIdx) rawPos = maxIdx + (rawPos - maxIdx) * 0.25;
        setMobilePillPos(rawPos, 1.09, 1.07);
        const hovered = Math.max(0, Math.min(maxIdx, Math.round(rawPos)));
        if (hovered !== scrub.targetIdx) {
          scrub.targetIdx = hovered;
          const hoverTab = CAPSULE_TABS[hovered];
          nav.querySelectorAll('.m-tab').forEach((el) => el.classList.toggle('active', el.getAttribute('data-tab') === hoverTab));
        }
      }, { passive: false });

      const finishScrub = () => {
        if (!scrub) return;
        const wasMoved = scrub.moved;
        const idx = scrub.targetIdx;
        scrub = null;
        if (!wasMoved) return;
        nav.classList.remove('is-dragging', 'is-scrubbing');
        switchTab(CAPSULE_TABS[idx]);
      };
      nav.addEventListener('touchend', finishScrub, { passive: true });
      nav.addEventListener('touchcancel', finishScrub, { passive: true });
    }

    // 2) 1:1 Finger-Following Horizontal Page Swipe on Main Stage
    const stage = $('tabStage');
    if (stage) {
      let sw = null;
      let rafId = 0;

      const applyDragFrame = () => {
        rafId = 0;
        if (!sw || sw.axis !== 'x') return;
        const w = sw.width;
        const gap = 12;
        const curIdx = sw.activeIdx;
        let dx = sw.dx;

        // Edge rubber-band if no neighbor in swipe direction
        const dir = dx < 0 ? 1 : -1;
        const nextIdx = curIdx + dir;
        const hasNeighbor = nextIdx >= 0 && nextIdx < CAPSULE_TABS.length;
        const effDx = hasNeighbor ? dx : dx * 0.26;

        // Swap neighbor pane cleanly if finger crosses center to opposite side
        if (hasNeighbor && sw.neighborIdx !== nextIdx) {
          if (sw.neighborEl) {
            sw.neighborEl.classList.remove('m-swiping', 'm-animating');
            sw.neighborEl.classList.add('hidden');
            sw.neighborEl.style.transform = '';
          }
          sw.neighborIdx = nextIdx;
          const nTab = CAPSULE_TABS[nextIdx];
          prepareTabContent(nTab);
          sw.neighborEl = $(`tab-${nTab}`);
          if (sw.neighborEl) {
            sw.neighborEl.classList.remove('hidden', 'm-animating');
            sw.neighborEl.classList.add('m-swiping');
          }
        } else if (!hasNeighbor && sw.neighborEl) {
          sw.neighborEl.classList.remove('m-swiping', 'm-animating');
          sw.neighborEl.classList.add('hidden');
          sw.neighborEl.style.transform = '';
          sw.neighborEl = null;
          sw.neighborIdx = -1;
        }

        if (sw.activeEl) sw.activeEl.style.transform = `translate3d(${effDx.toFixed(1)}px, 0, 0)`;
        if (sw.neighborEl) {
          const offset = dir * (w + gap) + effDx;
          sw.neighborEl.style.transform = `translate3d(${offset.toFixed(1)}px, 0, 0)`;
        }

        // Sync bottom Liquid Glass droplet 1:1 with page swipe progress!
        const progress = effDx / Math.max(1, w);
        const pillPos = curIdx - progress;
        const stretch = 1 + Math.min(0.1, Math.abs(progress) * 0.14);
        setMobilePillPos(pillPos, stretch, 1 / Math.sqrt(stretch));
      };

      stage.addEventListener('touchstart', (e) => {
        if (!isMobileView() || e.touches.length !== 1) return;
        if (!$('modalMask')?.classList.contains('hidden')) return;
        if ($('appView')?.classList.contains('in-note-detail')) return;
        if ($('appView')?.classList.contains('in-wb-canvas')) return;
        if (mobileWheelState.open) return;
        if (state.mobileSearchOpen) return;
        const tgt = e.target;
        if (tgt && tgt.closest && tgt.closest('input, textarea, .ruler-track, .ruler-handle')) return;
        const t = e.touches[0];
        const vw = window.innerWidth;
        // Preserve native iOS Safari edge back/forward swipe zone
        if (t.clientX < 18 || t.clientX > vw - 18) return;

        // If a previous snap animation was finishing, settle it cleanly first
        if (mobileSwipeTimer) resetAllMobilePanes(state.activeTab);

        const activeIdx = CAPSULE_TABS.indexOf(state.activeTab);
        if (activeIdx < 0) return;
        sw = {
          startX: t.clientX,
          startY: t.clientY,
          startT: performance.now(),
          dx: 0,
          axis: null,
          width: stage.clientWidth || vw,
          activeIdx,
          activeEl: $(`tab-${state.activeTab}`),
          neighborIdx: -1,
          neighborEl: null,
        };
      }, { passive: true });

      stage.addEventListener('touchmove', (e) => {
        if (!sw || e.touches.length !== 1) return;
        const t = e.touches[0];
        const dx = t.clientX - sw.startX;
        const dy = t.clientY - sw.startY;
        if (sw.axis === null) {
          if (Math.abs(dy) > 9 && Math.abs(dy) >= Math.abs(dx) * 0.9) {
            sw.axis = 'y';
            return;
          }
          if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.15) {
            sw.axis = 'x';
            $('mobileNav')?.classList.add('is-dragging');
          } else {
            return;
          }
        }
        if (sw.axis !== 'x') return;
        e.preventDefault();
        sw.dx = dx;
        if (!rafId) rafId = requestAnimationFrame(applyDragFrame);
      }, { passive: false });

      const finishSwipe = () => {
        if (!sw) return;
        if (rafId) { cancelAnimationFrame(rafId); rafId = 0; applyDragFrame(); }
        const cur = sw;
        sw = null;
        $('mobileNav')?.classList.remove('is-dragging');
        if (cur.axis !== 'x') return;

        const dt = Math.max(16, performance.now() - cur.startT);
        const vx = cur.dx / dt; // px/ms
        const w = cur.width;
        const gap = 12;
        const dir = cur.dx < 0 ? 1 : -1;
        const targetIdx = cur.activeIdx + dir;
        const hasNeighbor = targetIdx >= 0 && targetIdx < CAPSULE_TABS.length && cur.neighborEl;
        const shouldCommit = hasNeighbor && (Math.abs(cur.dx) > w * 0.25 || (Math.abs(vx) > 0.36 && Math.abs(cur.dx) > 24));

        if (shouldCommit) {
          const nextTab = CAPSULE_TABS[targetIdx];
          if (cur.activeEl) {
            cur.activeEl.classList.add('m-animating');
            cur.activeEl.style.transform = `translate3d(${-dir * (w + gap)}px, 0, 0)`;
          }
          if (cur.neighborEl) {
            cur.neighborEl.classList.add('m-animating');
            cur.neighborEl.style.transform = 'translate3d(0, 0, 0)';
          }
          // Update header, active icons & spring-snap pill immediately
          state.activeTab = nextTab;
          updateMobileHeader();
          document.querySelectorAll('[data-tab]').forEach((el) => el.classList.toggle('active', el.getAttribute('data-tab') === nextTab));
          $('mobileNav')?.classList.remove('is-pill-hidden');
          setMobilePillPos(targetIdx, 1, 1);

          mobileSwipeTimer = setTimeout(() => {
            resetAllMobilePanes(nextTab);
            if (nextTab === 'quota') void refreshQuota();
            else if (nextTab === 'vault') updateLiveTotps();
          }, 310);
        } else {
          // Spring back to current pane
          if (cur.activeEl) {
            cur.activeEl.classList.add('m-animating');
            cur.activeEl.style.transform = 'translate3d(0, 0, 0)';
          }
          if (cur.neighborEl) {
            cur.neighborEl.classList.add('m-animating');
            cur.neighborEl.style.transform = `translate3d(${dir * (w + gap)}px, 0, 0)`;
          }
          setMobilePillPos(cur.activeIdx, 1, 1);
          mobileSwipeTimer = setTimeout(() => resetAllMobilePanes(CAPSULE_TABS[cur.activeIdx]), 310);
        }
      };

      stage.addEventListener('touchend', finishSwipe, { passive: true });
      stage.addEventListener('touchcancel', finishSwipe, { passive: true });
    }
  }
  bindMobileGestures();

  // ==================== NOTES (Reading + Editing + Racoon Code Blocks) ====================
  let codeBlockStore = [];
  window.copyCodeBlock = function copyCodeBlock(idx, btn) {
    const raw = codeBlockStore[idx] || '';
    void copyText(raw, _t('note.codeCopied'));
    if (btn) {
      const lbl = btn.querySelector('span');
      if (lbl) {
        lbl.textContent = _t('common.copied');
        btn.classList.add('is-copied');
        setTimeout(() => { lbl.textContent = _t('common.copy'); btn.classList.remove('is-copied'); }, 1600);
      } else {
        btn.textContent = _t('common.copiedCheck');
        setTimeout(() => { btn.textContent = _t('common.copy'); }, 1600);
      }
    }
  };

  function renderMarkdown(md) {
    codeBlockStore = [];
    const raw = md || '';
    const truncNotice = raw.length > WEB_MONACO_MOBILE_MAX_CHARS && isMobileView()
      ? _t('note.truncMobile', { size: fmtByteHint(raw.length) })
      : _t('note.truncDesktop', { size: fmtByteHint(raw.length) });
    const src = raw.length > 120000
      ? raw.slice(0, 120000) + truncNotice
      : raw;
    if (!src.trim()) return `<div style="color:#6F7C91;padding:12px 0;">${escHtml(_t('note.emptyBodyHint'))}</div>`;

    // Single source of truth: reuse the exact CommonMark/GFM remark AST + lowlight highlighter as WYSIWYG
    if (window.RacoonMdAst && typeof window.RacoonMdAst.renderMarkdownHtml === 'function') {
      const rendered = window.RacoonMdAst.renderMarkdownHtml(src);
      codeBlockStore = rendered.codeBlocks || [];
      return rendered.html || '';
    }
    return `<p>${escHtml(src).replace(/\n/g, '<br/>')}</p>`;
  }

  function extractNoteToc(md) {
    const raw = String(md || '');
    // Match renderMarkdown's 120KB preview cap so 20MB notes never AST-scan full body on mobile main thread
    const src = raw.length > 120000 ? raw.slice(0, 120000) : raw;
    if (window.RacoonMdAst && typeof window.RacoonMdAst.extractToc === 'function') {
      return window.RacoonMdAst.extractToc(src);
    }
    const items = [];
    let idx = 0;
    const re = /^(#{1,6}) (.+)$/gm;
    let m;
    while ((m = re.exec(src.replace(/```[\s\S]*?```/g, '')))) {
      items.push({ id: `toc-${idx++}`, level: m[1].length, text: m[2].replace(/[*_`~]/g, '').trim() });
      if (items.length >= 200) break;
    }
    return items;
  }

  function refreshNoteTocUi(md) {
    const items = extractNoteToc(md);
    const has = items.length >= 1;
    $('noteTocBtn')?.classList.toggle('hidden', !has);
    $('mNoteTocBtn')?.classList.toggle('hidden', !has);
    const pop = $('noteTocPopover');
    if (pop && !pop.classList.contains('hidden')) {
      renderNoteTocPopover(items);
    }
  }

  function renderNoteTocPopover(items) {
    const pop = $('noteTocPopover');
    if (!pop) return;
    pop.innerHTML = `
      <div class="ntoc-head">
        <span>${escHtml(_t('note.tocHead', { n: items.length }))}</span>
        <button type="button" class="r-btn sm" style="padding:2px 7px;" onclick="toggleNoteToc(false)">×</button>
      </div>
      ${items.length
        ? items.map((it) => `<button type="button" class="ntoc-item lv${it.level}" onclick="scrollToNoteHeading('${escJsAttr(it.id)}')">${escHtml(it.text)}</button>`).join('')
        : `<div style="padding:12px 8px;color:#8FA3BE;font-size:12px;">${escHtml(_t('note.tocEmpty'))}</div>`}`;
  }

  window.toggleNoteToc = function toggleNoteToc(forceOpen) {
    const pop = $('noteTocPopover');
    if (!pop) return;
    const willOpen = typeof forceOpen === 'boolean' ? forceOpen : pop.classList.contains('hidden');
    if (!willOpen) {
      pop.classList.add('hidden');
      return;
    }
    const items = extractNoteToc(getActiveNoteContent());
    renderNoteTocPopover(items);
    pop.classList.remove('hidden');
  };

  window.scrollToNoteHeading = function scrollToNoteHeading(tocId) {
    if (!state.noteReadMode) setNoteMode(true);
    const target = $('notePreviewBox')?.querySelector(`[data-toc-id="${CSS.escape(tocId)}"]`);
    if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    $('noteTocPopover')?.classList.add('hidden');
  };

  window.toggleNoteTaskCheckbox = async function toggleNoteTaskCheckbox(taskIndex, checked) {
    const hash = state.activeNoteHash;
    if (!hash) return;
    const note = state.notes.get(hash);
    if (!note || note.__overflowPending) return;
    const lines = String(note.content || '').split('\n');
    let inFence = false;
    let seen = 0;
    let changed = false;
    for (let i = 0; i < lines.length; i++) {
      if (/^(?:```|~~~)/.test(lines[i].trim())) { inFence = !inFence; continue; }
      if (inFence) continue;
      const m = lines[i].match(/^((?:\s*>\s*)*\s*[-*+] \[)([ xX])(\](?:\s.*)?)$/);
      if (m) {
        if (seen === taskIndex) {
          lines[i] = `${m[1]}${checked ? 'x' : ' '}${m[3]}`;
          changed = true;
          break;
        }
        seen++;
      }
    }
    if (!changed) return;
    const nextContent = lines.join('\n');
    setActiveNoteContent(nextContent, true);
    if (state.noteReadMode && $('notePreviewBox')) {
      $('notePreviewBox').innerHTML = renderMarkdown(nextContent);
      hydrateNoteImages($('notePreviewBox'));
    }
    if (typeof syncWebCollabFromEditor === 'function') syncWebCollabFromEditor();
    await saveActiveNote(true);
  };

  window.onNoteScroll = function onNoteScroll() {
    const el = $('noteScroll');
    const max = el.scrollHeight - el.clientHeight;
    const ratio = max > 20 ? Math.min(1, Math.max(0, el.scrollTop / max)) : 0;
    $('noteReadProgress').style.transform = `scaleX(${ratio})`;
  };

  // ==================== WEB MONACO & WYSIWYG DUAL-MODE EDITORS ====================
  const WEB_WYSIWYG_MAX_CHARS = 150_000;
  const WEB_COLLAB_MAX_CHARS = 500_000;
  const WEB_MONACO_MOBILE_MAX_CHARS = 1_500_000;

  function fmtByteHint(len) {
    if (len >= 1024 * 1024) return `${(len / (1024 * 1024)).toFixed(1)} MB`;
    if (len >= 1024) return `${Math.round(len / 1024)} KB`;
    return `${len} B`;
  }

  function getActiveNoteEstimatedSize() {
    const curNote = state.activeNoteHash ? state.notes.get(state.activeNoteHash) : null;
    const contentLen = typeof curNote?.content === 'string' ? curNote.content.length : (webMonaco.currentContent?.length || 0);
    const origBytes = Number(curNote?.__orig_bytes || 0);
    return Math.max(contentLen, origBytes);
  }

  const webMonaco = {
    loadingPromise: null,
    editor: null,
    api: null,
    currentContent: '',
    loadedHash: null,
    peerDecorations: null,
    peerWidgets: new Map(),
    activeFlashes: new Set(),
    readOnly: false,
  };

  const webWysiwyg = {
    loadingPromise: null,
    ctrl: null,
    loadedHash: null,
    externalCursor: null,
  };

  if (!state.noteEditEngine) {
    state.noteEditEngine = 'wysiwyg';
  }

  function isWebWysiwygActive() {
    return !state.noteReadMode && state.noteEditEngine === 'wysiwyg';
  }

  function syncKbdBarFormatState(fmt) {
    const bar = $('monacoKbdBar');
    if (!bar) return;
    const hLevel = Number(fmt?.headingLevel || 0);
    const map = {
      bold: Boolean(fmt?.bold),
      heading: hLevel > 0,
      task: Boolean(fmt?.taskList),
      bullet: Boolean(fmt?.bulletList),
      quote: Boolean(fmt?.blockquote),
      code: Boolean(fmt?.code || fmt?.codeBlock),
    };
    Object.keys(map).forEach((k) => {
      const btn = bar.querySelector(`[data-mkb="${k}"]`);
      if (btn) btn.classList.toggle('is-active', map[k]);
    });
    const hBtn = bar.querySelector('[data-mkb="heading"]');
    if (hBtn) {
      hBtn.textContent = hLevel > 0 ? `H${hLevel}` : 'H';
    }
  }

  function setActiveNoteDraftContent(val) {
    webMonaco.currentContent = val;
    if (!webCollab.applyingRemote) activeNoteEditGen += 1;
    if (state.activeNoteHash) {
      const curNote = state.notes.get(state.activeNoteHash);
      if (curNote) {
        // Snapshot the last cloud-synced content/title BEFORE mutating the live draft,
        // otherwise saveActiveNote(true) compares content === old.content and silently skips pushing!
        if (curNote.__syncedContent === undefined) {
          curNote.__syncedContent = curNote.content || '';
          curNote.__syncedTitle = curNote.title || _t('common.untitledNote');
        }
        curNote.content = val;
      }
    }
  }

  function extractFirstNoteImageHash(content) {
    const text = String(content || '');
    if (!text) return null;
    const normHash = (raw) => {
      let target = String(raw || '').trim().replace(/^<|>$/g, '');
      const sp = target.search(/\s+["']/);
      if (sp > 0) target = target.slice(0, sp).trim();
      target = target.replace(/^racoon-asset:\/\/localhost\/note(?:-thumb)?\//i, '').replace(/^\/+/, '').split(/[?#]/)[0].trim().toLowerCase();
      return /^[a-f0-9]{16,128}$/.test(target) ? target : null;
    };
    const mdRe = /!\[[^\]]*\]\(([^)\n]+)\)/g;
    let m;
    while ((m = mdRe.exec(text))) {
      const h = normHash(m[1]);
      if (h) return h;
    }
    const imgRe = /<img\b[^>]*?\bsrc=["']([^"']+)["'][^>]*>/gi;
    while ((m = imgRe.exec(text))) {
      const h = normHash(m[1]);
      if (h) return h;
    }
    return null;
  }

  function handleWebWysiwygLocalChange(nextMd) {
    if (!state.activeNoteHash || webWysiwyg.loadedHash !== state.activeNoteHash) return;
    const val = String(nextMd ?? '');
    setActiveNoteDraftContent(val);
    $('noteMetaLen').textContent = _t('note.charCount', { n: fmtCount(val.length) });
    if (webCollab.applyingRemote) return;
    scheduleWebAutoSave();
    if (webCollab.ready && webCollab.yContent && webCollab.session) {
      webCollab.localDirty = true;
      if (window.RacoonWysiwyg?.applyMultiHunkDiffToYText) {
        window.RacoonWysiwyg.applyMultiHunkDiffToYText(webCollab.yContent, val, 'local-web');
      } else if (window.RacoonCollab?.applyStringDiffToYText) {
        window.RacoonCollab.applyStringDiffToYText(webCollab.yContent, val, 'local-web');
      }
      broadcastWebCursor('typing');
      clearTimeout(webCollab.typingTimer);
      webCollab.typingTimer = setTimeout(() => broadcastWebCursor('viewing'), 3000);
    }
    // Keep Monaco model silently aligned if already mounted so switching WYSIWYG <-> Monaco is instantaneous
    if (webMonaco.editor) {
      const m = webMonaco.editor.getModel();
      if (m && m.getValue() !== val) {
        webCollab.applyingRemote = true;
        try { webMonaco.editor.setValue(val); } finally { webCollab.applyingRemote = false; }
      }
    }
  }

  function renderWebWysiwygPeers() {
    if (!webWysiwyg.ctrl || !isWebWysiwygActive()) return;
    const views = resolveWebPeers();
    const md = webCollab.yContent ? webCollab.yContent.toString() : getActiveNoteContent();
    webWysiwyg.ctrl.setCollabPeers(
      views.map((v) => ({
        peerId: v.peerId,
        deviceName: v.deviceName || _t('common.collaborator'),
        color: v.color || '#34D399',
        status: v.status || 'viewing',
        isRecent: Boolean(v.isRecent),
        headOffset: v.offset || 0,
        anchorOffset: v.anchorOffset ?? v.offset ?? 0,
      })),
      md,
    );
  }

  function buildEditorLoadingTipHtml(label, kind) {
    const gradId = `rcEdSpinGrad_${kind || 'ed'}`;
    return (
      '<div class="rc-ed-load-inner" role="status" aria-live="polite">' +
        '<svg class="rc-ed-load-svg" viewBox="0 0 36 36" width="32" height="32" aria-hidden="true">' +
          '<defs>' +
            `<linearGradient id="${gradId}" x1="0%" y1="0%" x2="100%" y2="100%">` +
              '<stop offset="0%" stop-color="#93C5FD" stop-opacity="1"/>' +
              '<stop offset="55%" stop-color="#A78BFA" stop-opacity="0.92"/>' +
              '<stop offset="100%" stop-color="#A78BFA" stop-opacity="0"/>' +
            '</linearGradient>' +
          '</defs>' +
          '<circle class="rc-ed-load-track" cx="18" cy="18" r="14" fill="none" stroke-width="2"/>' +
          `<circle class="rc-ed-load-arc" cx="18" cy="18" r="14" fill="none" stroke="url(#${gradId})" stroke-width="2.25" stroke-linecap="round" stroke-dasharray="56 32"/>` +
          '<circle class="rc-ed-load-core" cx="18" cy="18" r="2.5"/>' +
        '</svg>' +
        `<span class="rc-ed-load-text">${escHtml(label)}</span>` +
      '</div>'
    );
  }

  async function ensureWebWysiwyg() {
    if (webWysiwyg.ctrl) return webWysiwyg.ctrl;
    if (webWysiwyg.loadingPromise) return webWysiwyg.loadingPromise;

    webWysiwyg.loadingPromise = (async () => {
      const host = $('noteWysiwygHost');
      if (!host) return null;
      let tip = host.querySelector('.monaco-loading-tip');
      if (!tip) {
        tip = document.createElement('div');
        tip.className = 'monaco-loading-tip is-wysiwyg';
        tip.innerHTML = buildEditorLoadingTipHtml(_t('note.loadingWysiwyg'), 'wysiwyg');
        host.appendChild(tip);
      }

      if (!window.RacoonWysiwyg) {
        await new Promise((resolve, reject) => {
          const s = document.createElement('script');
          s.src = '/wysiwyg-md.bundle.js?v=2.48.0';
          s.onload = () => resolve();
          s.onerror = () => reject(new Error(_t('note.wysiwygLoadErr')));
          document.head.appendChild(s);
        });
      }

      if (tip) tip.remove();
      const initHash = state.activeNoteHash;
      const initContent = (initHash && state.notes.get(initHash)?.content) ?? webMonaco.currentContent ?? '';
      const initSafeMd = initContent.length <= WEB_WYSIWYG_MAX_CHARS ? initContent : '';
      const ctrl = window.RacoonWysiwyg.create(host, {
        markdown: initSafeMd,
        placeholder: _t('note.wysiwygPlaceholder'),
        resolveImageUrlSync: (src) => {
          const raw = String(src || '').trim();
          if (!raw) return null;
          if (/^(https?:|data:|blob:)/i.test(raw)) return raw;
          const cleanHash = raw
            .replace(/^racoon-asset:\/\/localhost\/note(?:-thumb)?\//i, '')
            .replace(/^\/?note\//i, '')
            .replace(/^\/+/, '')
            .split(/[?#]/)[0]
            .trim()
            .toLowerCase();
          return (cleanHash && assetUrlCache.has(cleanHash)) ? assetUrlCache.get(cleanHash) : null;
        },
        resolveImageUrl: async (src, attempt = 0) => {
          const raw = String(src || '').trim();
          if (!raw) return null;
          if (/^(https?:|data:|blob:)/i.test(raw)) return raw;
          const cleanHash = raw
            .replace(/^racoon-asset:\/\/localhost\/note(?:-thumb)?\//i, '')
            .replace(/^\/?note\//i, '')
            .replace(/^\/+/, '')
            .split(/[?#]/)[0]
            .trim()
            .toLowerCase();
          if (!cleanHash) return null;
          try {
            return await loadEncryptedAssetUrl(cleanHash, '', Number(attempt) > 0);
          } catch {
            return null;
          }
        },
        onImageClick: ({ url, alt }) => {
          if (!url) return;
          const fakeImg = document.createElement('img');
          fakeImg.src = url;
          fakeImg.alt = alt || '';
          if (typeof window.openImgLightbox === 'function') {
            window.openImgLightbox(fakeImg);
          }
        },
        onRequestImageUpload: () => {
          window.triggerNoteImageUpload();
        },
        onPasteImages: (files) => {
          if (files?.length) void uploadAndInsertNoteImages(files);
        },
        onChange: (nextMd) => {
          handleWebWysiwygLocalChange(nextMd);
        },
        shouldEmitCursor: () => !webCollab.applyingRemote && webCollab.ready && isWebWysiwygActive(),
        onCursorChange: ({ headOffset, anchorOffset, status }) => {
          webWysiwyg.externalCursor = { headOffset, anchorOffset };
          if (!webCollab.applyingRemote && webCollab.ready && isWebWysiwygActive()) {
            broadcastWebCursor(status || 'viewing');
          }
        },
        onCaretMove: () => {
          if (isTouchMobileViewport() && document.documentElement.classList.contains('is-kbd-open')) {
            requestAnimationFrame(() => ctrl.revealCaretInViewport($('noteWysiwygHost'), 56));
          }
        },
        onFormatStateChange: (fmt) => {
          if (isWebWysiwygActive()) syncKbdBarFormatState(fmt);
        },
        onFocus: () => {
          if (isTouchMobileViewport() && !webMonaco.readOnly && isWebWysiwygActive()) {
            document.documentElement.classList.add('is-monaco-kbd');
            if (iosKeyboardCtrl?.bindSharedKbdBar) iosKeyboardCtrl.bindSharedKbdBar();
            setTimeout(() => ctrl.revealCaretInViewport($('noteWysiwygHost'), 56), 140);
          }
        },
        onBlur: () => {
          webCollab.localStatus = 'viewing';
          if (webCollab.ready && isWebWysiwygActive()) broadcastWebCursor('viewing');
          setTimeout(() => {
            if (!webWysiwyg.ctrl?.isFocused() && document.activeElement !== webMonaco.iosBridge) {
              document.documentElement.classList.remove('is-monaco-kbd');
            }
          }, 90);
        },
      });

      webWysiwyg.ctrl = ctrl;
      webWysiwyg.loadedHash = (initHash && initContent.length <= WEB_WYSIWYG_MAX_CHARS) ? initHash : null;
      if (iosKeyboardCtrl?.bindSharedKbdBar) iosKeyboardCtrl.bindSharedKbdBar();
      renderWebWysiwygPeers();
      return ctrl;
    })();

    try {
      return await webWysiwyg.loadingPromise;
    } catch (err) {
      webWysiwyg.loadingPromise = null;
      showToast(err?.message || _t('note.wysiwygLoadErr'));
      return null;
    }
  }

  function getActiveNoteContent() {
    if (isWebWysiwygActive() && webWysiwyg.ctrl && webWysiwyg.loadedHash === state.activeNoteHash) {
      return webWysiwyg.ctrl.getMarkdown();
    }
    if (!state.noteReadMode && !isWebWysiwygActive() && webMonaco.editor && webMonaco.loadedHash === state.activeNoteHash) {
      const m = webMonaco.editor.getModel();
      if (m) return m.getValue();
    }
    if (state.activeNoteHash) {
      const n = state.notes.get(state.activeNoteHash);
      if (n && typeof n.content === 'string') return n.content;
    }
    return webMonaco.currentContent || '';
  }

  function setActiveNoteContent(nextText, fromRemote = false) {
    const val = String(nextText ?? '');
    webMonaco.currentContent = val;
    // Never feed huge (>150KB) notes into ProseMirror/TipTap AST (prevents iOS Safari OOM freeze)
    if (webWysiwyg.ctrl) {
      if (val.length <= WEB_WYSIWYG_MAX_CHARS && isWebWysiwygActive()) {
        if (fromRemote && webWysiwyg.loadedHash === state.activeNoteHash) {
          webWysiwyg.ctrl.applyRemoteMarkdown(val);
        } else {
          webWysiwyg.ctrl.setMarkdown(val);
          webWysiwyg.loadedHash = state.activeNoteHash || null;
        }
      } else {
        webWysiwyg.loadedHash = null;
        if (val.length > WEB_WYSIWYG_MAX_CHARS) {
          webWysiwyg.ctrl.setMarkdown('');
        }
      }
    }
    const ed = webMonaco.editor;
    const model = ed?.getModel();
    if (ed && model) {
      const monacoVisible = !state.noteReadMode && !isWebWysiwygActive();
      if (!monacoVisible && val.length > WEB_WYSIWYG_MAX_CHARS) {
        // Release stale large buffer from hidden Monaco instead of tokenizing 20MB in background
        webMonaco.loadedHash = null;
        if (model.getValueLength() > 0) {
          webCollab.applyingRemote = true;
          try { ed.setValue(''); } finally { webCollab.applyingRemote = false; }
        }
        return;
      }
      if (model.getValue() === val) {
        webMonaco.loadedHash = state.activeNoteHash || null;
        return;
      }
      webCollab.applyingRemote = true;
      try {
        if (val.length > WEB_COLLAB_MAX_CHARS) {
          ed.updateOptions({ wordWrap: 'off' });
        } else {
          ed.updateOptions({ wordWrap: 'on' });
        }
        if (fromRemote && webMonaco.loadedHash === state.activeNoteHash) {
          model.applyEdits([{ range: model.getFullModelRange(), text: val, forceMoveMarkers: false }]);
        } else {
          ed.setValue(val);
        }
        webMonaco.loadedHash = state.activeNoteHash || null;
      } finally {
        webCollab.applyingRemote = false;
      }
    }
  }

  function setWebMonacoReadOnly(ro) {
    webMonaco.readOnly = Boolean(ro);
    if (webMonaco.editor) {
      webMonaco.editor.updateOptions({ readOnly: webMonaco.readOnly });
    }
    if (webMonaco.iosBridge) {
      webMonaco.iosBridge.readOnly = webMonaco.readOnly;
    }
  }

  async function ensureWebMonaco() {
    if (webMonaco.editor && webMonaco.api) return webMonaco.editor;
    if (webMonaco.loadingPromise) return webMonaco.loadingPromise;

    webMonaco.loadingPromise = (async () => {
      const host = $('noteMonacoHost');
      if (!host) return null;
      let tip = host.querySelector('.monaco-loading-tip');
      if (!tip) {
        tip = document.createElement('div');
        tip.className = 'monaco-loading-tip is-monaco';
        tip.innerHTML = buildEditorLoadingTipHtml(_t('note.loadingMonaco'), 'monaco');
        host.appendChild(tip);
      }

      if (!window.MonacoEnvironment) {
        window.MonacoEnvironment = {
          getWorker() {
            const blob = new Blob(['self.onmessage=function(){}'], { type: 'text/javascript' });
            return new Worker(URL.createObjectURL(blob));
          },
        };
      }

      if (!document.querySelector('link[data-rc-monaco-css]')) {
        const link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = '/monaco-md.bundle.css';
        link.setAttribute('data-rc-monaco-css', '1');
        document.head.appendChild(link);
      }

      if (!window.monaco) {
        await new Promise((resolve, reject) => {
          const s = document.createElement('script');
          s.src = '/monaco-md.bundle.js?v=2.48.0';
          s.onload = () => resolve();
          s.onerror = () => reject(new Error(_t('note.monacoLoadErr')));
          document.head.appendChild(s);
        });
      }

      const monaco = window.monaco;
      webMonaco.api = monaco;

      monaco.editor.defineTheme('myCustomTheme', {
        base: 'vs-dark',
        inherit: true,
        rules: [],
        colors: {
          'editor.background': '#15171E',
          'editor.lineHighlightBackground': '#1D202A',
          'editor.lineHighlightBorder': '#00000000',
          'editorLineNumber.foreground': '#465063',
          'editorLineNumber.activeForeground': '#8FA3BE',
          'editorWhitespace.foreground': '#323846',
          'scrollbarSlider.background': '#FFFFFF14',
          'scrollbarSlider.hoverBackground': '#FFFFFF24',
          'scrollbarSlider.activeBackground': '#FFFFFF30',
        },
      });
      monaco.editor.setTheme('myCustomTheme');

      if (tip) tip.remove();

      const isTouchMobile = isMobileView() && ('ontouchstart' in window || navigator.maxTouchPoints > 0);
      const editor = monaco.editor.create(host, {
        value: webMonaco.currentContent || '',
        language: 'markdown',
        theme: 'myCustomTheme',
        wordWrap: 'on',
        renderWhitespace: 'none',
        renderLineHighlight: 'line',
        renderFinalNewline: 'dimmed',
        minimap: { enabled: false },
        overviewRulerBorder: false,
        hideCursorInOverviewRuler: true,
        scrollBeyondLastLine: false,
        glyphMargin: false,
        folding: false,
        contextmenu: !isTouchMobile,
        lineNumbersMinChars: 3,
        lineDecorationsWidth: 8,
        fontSize: 15,
        lineHeight: 27,
        automaticLayout: true,
        readOnly: webMonaco.readOnly,
        padding: { top: 20, bottom: 112 },
        unicodeHighlight: { ambiguousCharacters: false },
      });

      webMonaco.editor = editor;
      webMonaco.loadedHash = state.activeNoteHash || null;
      webMonaco.peerDecorations = editor.createDecorationsCollection([]);

      // Breakthrough: Native iOS Paste/Copy/Cut Portal inside Monaco Editor on touch mobile!
      // Mounted as a sibling of .monaco-scrollable-element inside .overflow-guard so Monaco's Gesture
      // handler on .lines-content does NOT call touchstart.preventDefault(), allowing iOS WebKit's native
      // UITextInteraction long-press & double-tap callout menus (粘贴 / 拷贝 / 剪切 / 扫描文本) to appear!
      if (isTouchMobile) {
        installMonacoIosPasteBridge(editor, monaco, host);
      }

      editor.onDidChangeModelContent((event) => {
        const model = editor.getModel();
        const curVal = model ? model.getValue() : '';
        if (webCollab.applyingRemote || event.isFlush) {
          webMonaco.currentContent = curVal;
          if (state.activeNoteHash) {
            const curNote = state.notes.get(state.activeNoteHash);
            if (curNote) curNote.content = curVal;
          }
          $('noteMetaLen').textContent = _t('note.charCount', { n: fmtCount(curVal.length) });
          return;
        }
        setActiveNoteDraftContent(curVal);
        $('noteMetaLen').textContent = _t('note.charCount', { n: fmtCount(curVal.length) });
        scheduleWebAutoSave();
        if (webCollab.ready && webCollab.yContent && webCollab.session) {
          webCollab.localDirty = true;
          const changes = [...event.changes].sort((a, b) => b.rangeOffset - a.rangeOffset);
          webCollab.session.doc.transact(() => {
            for (const ch of changes) {
              if (ch.rangeLength > 0) webCollab.yContent.delete(ch.rangeOffset, ch.rangeLength);
              if (ch.text.length > 0) webCollab.yContent.insert(ch.rangeOffset, ch.text);
            }
          }, 'local-web');
          broadcastWebCursor('typing');
          clearTimeout(webCollab.typingTimer);
          webCollab.typingTimer = setTimeout(() => broadcastWebCursor('viewing'), 3000);
        }
      });

      editor.onDidChangeCursorSelection(() => {
        if (!webCollab.applyingRemote && webCollab.ready && !state.noteReadMode) {
          broadcastWebCursor(webCollab.localStatus || 'viewing');
        }
      });

      editor.onDidBlurEditorText(() => {
        webCollab.localStatus = 'viewing';
        if (webCollab.ready) broadcastWebCursor('viewing');
      });

      // Cmd/Ctrl+S inside Monaco saves immediately
      editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => {
        void saveActiveNote();
      });

      renderWebMonacoPeers();
      return editor;
    })();

    try {
      return await webMonaco.loadingPromise;
    } catch (err) {
      webMonaco.loadingPromise = null;
      showToast(err?.message || _t('note.editorLoadErr'));
      return null;
    }
  }

  // Monaco iOS Paste Bridge + Liquid Glass Keyboard Bar + 2D Cursor Trackpad live in ios-keyboard.js

  window.setNoteMode = function setNoteMode(modeArg) {
    let targetMode = 'read';
    if (modeArg === true || modeArg === 'read') targetMode = 'read';
    else if (modeArg === 'wysiwyg') targetMode = 'wysiwyg';
    else if (modeArg === false || modeArg === 'monaco') targetMode = 'monaco';

    // Large-document anti-freeze guards (matching Desktop 150KB WYSIWYG cap & protecting iOS Safari RAM)
    const activeSize = getActiveNoteEstimatedSize();
    if (targetMode === 'wysiwyg' && activeSize > WEB_WYSIWYG_MAX_CHARS) {
      showToast(_t('note.largeWysiwygGuard', { size: fmtByteHint(activeSize) }));
      targetMode = 'read';
    } else if (targetMode === 'monaco' && activeSize > WEB_MONACO_MOBILE_MAX_CHARS && isMobileView()) {
      showToast(_t('note.largeMobileGuard', { size: fmtByteHint(activeSize) }));
      targetMode = 'read';
    }

    // Flush any pending debounced WYSIWYG edit before switching mode (ONLY if WYSIWYG actually owns the active note!)
    if (webWysiwyg.ctrl && webWysiwyg.loadedHash === state.activeNoteHash && targetMode !== 'wysiwyg') {
      const flushed = webWysiwyg.ctrl.flush();
      if (typeof flushed === 'string') {
        handleWebWysiwygLocalChange(flushed);
      }
    }

    // Snapshot authoritative content & note hash BEFORE flipping mode flags so switching
    // Preview -> WYSIWYG/Monaco NEVER reads a stale hidden editor from a previously opened note!
    const targetHash = state.activeNoteHash;
    const desired = getActiveNoteContent();

    const isRead = targetMode === 'read';
    const isWysiwyg = targetMode === 'wysiwyg';
    const isMonaco = targetMode === 'monaco';
    state.noteReadMode = isRead;
    if (!isRead) {
      state.noteEditEngine = targetMode;
    }

    $('modeReadBtn')?.classList.toggle('active', isRead);
    $('modeWysiwygBtn')?.classList.toggle('active', isWysiwyg);
    $('modeEditBtn')?.classList.toggle('active', isMonaco);
    $('mNoteReadBtn')?.classList.toggle('active', isRead);
    $('mNoteWysiwygBtn')?.classList.toggle('active', isWysiwyg);
    $('mNoteEditBtn')?.classList.toggle('active', isMonaco);
    const pillPos = isRead ? '0' : isWysiwyg ? '1' : '2';
    $('noteDetailModePill')?.style.setProperty('--nd-mode-pos', pillPos);

    $('noteEditor')?.classList.toggle('is-monaco-edit', isMonaco);
    $('noteScroll')?.classList.toggle('is-monaco-edit', isMonaco);
    $('noteArticleInner')?.classList.toggle('is-monaco-edit', isMonaco);
    $('noteEditor')?.classList.toggle('is-wysiwyg-edit', isWysiwyg);
    $('noteScroll')?.classList.toggle('is-wysiwyg-edit', isWysiwyg);
    $('noteArticleInner')?.classList.toggle('is-wysiwyg-edit', isWysiwyg);
    $('notePreviewBox').classList.toggle('hidden', !isRead);
    $('noteEditorStage').classList.toggle('hidden', isRead);
    $('noteWysiwygHost')?.classList.toggle('hidden', !isWysiwyg);
    $('noteMonacoHost')?.classList.toggle('hidden', !isMonaco);

    if (isRead) {
      document.documentElement.classList.remove('is-monaco-kbd');
      syncKbdBarFormatState(null);
      flushWebAutoSave();
      if (document.activeElement && typeof document.activeElement.blur === 'function') {
        document.activeElement.blur();
      }
      const activeMd = (targetHash && state.notes.get(targetHash)?.content) ?? desired;
      $('notePreviewBox').innerHTML = renderMarkdown(activeMd);
      refreshNoteTocUi(activeMd);
      hydrateNoteImages($('notePreviewBox'));
      if (typeof broadcastWebCursor === 'function') broadcastWebCursor('viewing');
    } else if (isWysiwyg) {
      renderNoteUploadStrip();
      if (document.activeElement === webMonaco.iosBridge) {
        try { webMonaco.iosBridge.blur(); } catch {}
      }
      void ensureWebWysiwyg().then((ctrl) => {
        if (!ctrl || !isWebWysiwygActive() || state.activeNoteHash !== targetHash) return;
        const fresh = (targetHash && state.notes.get(targetHash)?.content) ?? desired;
        if (webWysiwyg.loadedHash !== targetHash || ctrl.getMarkdown() !== fresh) {
          ctrl.setMarkdown(fresh);
          webWysiwyg.loadedHash = targetHash || null;
        }
        syncKbdBarFormatState(ctrl.getFormatState());
        renderWebWysiwygPeers();
        if (window.innerWidth > 780) ctrl.focus();
        if (typeof broadcastWebCursor === 'function') broadcastWebCursor('viewing');
      });
    } else {
      syncKbdBarFormatState(null);
      renderNoteUploadStrip();
      // 移动端点击「源码编辑」同步激活原生 iOS 粘贴桥接层焦点（位于 click 用户手势同步栈内），
      // 确保用户切入编辑态后哪怕零预点、首次直接长按任意位置，也能 100% 唤起 iOS 原生 [粘贴] 菜单！
      if (isTouchMobileViewport() && !webMonaco.readOnly) {
        const host = $('noteMonacoHost');
        if (host) {
          const br = ensureMonacoIosBridgeEl(host);
          try { br.focus({ preventScroll: true }); } catch {}
        }
      }
      void ensureWebMonaco().then((ed) => {
        if (!ed || state.noteReadMode || isWebWysiwygActive() || state.activeNoteHash !== targetHash) return;
        const fresh = (targetHash && state.notes.get(targetHash)?.content) ?? desired;
        if (webMonaco.loadedHash !== targetHash || ed.getModel()?.getValue() !== fresh) {
          setActiveNoteContent(fresh, false);
        }
        ed.layout();
        if (window.innerWidth > 780) ed.focus();
        else if (webMonaco.iosBridge && !webMonaco.readOnly && document.activeElement !== webMonaco.iosBridge) {
          try { webMonaco.iosBridge.focus({ preventScroll: true }); } catch {}
        }
        renderWebMonacoPeers();
        if (typeof broadcastWebCursor === 'function') broadcastWebCursor('typing');
      });
    }
  };

  function fmtShortDate(ts) {
    const d = new Date(Number(ts) || Date.now());
    if (Number.isNaN(d.getTime())) return '';
    return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`;
  }

  const pagedList = { notes: [], vault: [] };
  const pagedRendered = { notes: 0, vault: 0 };
  const scrollObservers = { notes: null, vault: null };
  let infiniteScrollBound = false;

  function noteYearLabel(n) {
    const dt = new Date(Number(n.update_date || n.create_date) || Date.now());
    return Number.isNaN(dt.getTime()) ? _t('note.recentGroup') : _t('note.yearGroup', { year: dt.getFullYear() });
  }

  function renderNoteGalleryCard(n) {
    const title = n.title || _t('common.untitledNote');
    const hasImg = n.thumb_url && /^https?:\/\//i.test(n.thumb_url);
    const rawBody = (n.content || n.desc || '').slice(0, 600).replace(/^#+\s*/gm, '').trim().slice(0, 180);
    const thumbInner = hasImg
      ? `<img src="${escHtml(n.thumb_url)}" loading="lazy" decoding="async" onerror="this.parentElement.classList.remove('has-img');this.remove();" />`
      : `<div class="ng-mini-t">${escHtml(title)}</div><div class="ng-mini-b">${escHtml(rawBody || _t('note.emptyMemo'))}</div>`;
    return `
      <button type="button" class="ng-card" data-note-hash="${escHtml(n.hash)}" onclick="selectNote('${escJsAttr(n.hash)}')">
        <div class="ng-thumb ${hasImg ? 'has-img' : ''}">
          ${n.unread === 1 ? `<span class="ng-unread-dot"></span>` : ''}
          ${thumbInner}
        </div>
        <div class="ng-meta">
          <div class="ng-title">${escHtml(title)}</div>
          <div class="ng-date">${fmtShortDate(n.update_date || n.create_date)}</div>
        </div>
      </button>`;
  }

  function normalizeConflictTitleKey(title) {
    const s = String(title || '').trim().toLowerCase();
    if (!s || s === '无标题笔记' || s === '未命名笔记' || s === '無標題筆記' || s === 'untitled note' || s === _t('common.untitledNote').toLowerCase()) return '__untitled__';
    return s;
  }

  function isConflictNoteTitle(title) {
    return /[（(](?:冲突副本|衝突副本|conflict copy)/i.test(String(title || ''));
  }

  function stripConflictNoteSuffix(title) {
    let s = String(title || '').trim();
    let prev = '';
    while (s !== prev) {
      prev = s;
      s = s.replace(/\s*[（(](?:冲突副本|衝突副本|conflict copy)[^）)]*[）)]\s*$/gi, '').trim();
    }
    return s;
  }

  function findOriginalNoteForConflict(conflictNote) {
    const base = stripConflictNoteSuffix(conflictNote?.title || '');
    const baseNorm = normalizeConflictTitleKey(base);
    let exactBest = null;
    let normBest = null;
    for (const n of state.notes.values()) {
      if (n.hash === conflictNote.hash || isConflictNoteTitle(n.title)) continue;
      if ((n.title || '').trim() === base && base) {
        if (!exactBest || (n.update_date || 0) > (exactBest.update_date || 0)) exactBest = n;
      }
      if (normalizeConflictTitleKey(n.title) === baseNorm) {
        if (!normBest || (n.update_date || 0) > (normBest.update_date || 0)) normBest = n;
      }
    }
    return exactBest || normBest;
  }

  function tokenizeInlinePwa(line) {
    if (!line) return [];
    return line.match(/[A-Za-z0-9_]+|\s+|[\u4e00-\u9fff]|[^\sA-Za-z0-9_\u4e00-\u9fff]/g) || [line];
  }

  function computeInlineWordDiffPwa(leftLine, rightLine) {
    if (leftLine === rightLine) {
      return {
        left: leftLine ? [{ text: leftLine, changed: false }] : [],
        right: rightLine ? [{ text: rightLine, changed: false }] : [],
      };
    }
    if (!leftLine) return { left: [], right: [{ text: rightLine, changed: true }] };
    if (!rightLine) return { left: [{ text: leftLine, changed: true }], right: [] };
    const a = tokenizeInlinePwa(leftLine);
    const b = tokenizeInlinePwa(rightLine);
    let p = 0;
    while (p < a.length && p < b.length && a[p] === b[p]) p++;
    let s = 0;
    while (s < a.length - p && s < b.length - p && a[a.length - 1 - s] === b[b.length - 1 - s]) s++;
    const midA = a.slice(p, a.length - s);
    const midB = b.slice(p, b.length - s);
    const leftSegs = [];
    const rightSegs = [];
    if (p > 0) {
      leftSegs.push({ text: a.slice(0, p).join(''), changed: false });
      rightSegs.push({ text: b.slice(0, p).join(''), changed: false });
    }
    if (midA.length === 0 || midB.length === 0 || midA.length * midB.length > 40000) {
      if (midA.length) leftSegs.push({ text: midA.join(''), changed: true });
      if (midB.length) rightSegs.push({ text: midB.join(''), changed: true });
    } else {
      const n = midA.length, m = midB.length;
      const dp = Array.from({ length: n + 1 }, () => new Int32Array(m + 1));
      for (let i = n - 1; i >= 0; i--) {
        for (let j = m - 1; j >= 0; j--) {
          dp[i][j] = midA[i] === midB[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
        }
      }
      let i = 0, j = 0;
      while (i < n && j < m) {
        if (midA[i] === midB[j]) {
          leftSegs.push({ text: midA[i], changed: false });
          rightSegs.push({ text: midB[j], changed: false });
          i++; j++;
        } else if (dp[i + 1][j] >= dp[i][j + 1]) {
          leftSegs.push({ text: midA[i++], changed: true });
        } else {
          rightSegs.push({ text: midB[j++], changed: true });
        }
      }
      while (i < n) leftSegs.push({ text: midA[i++], changed: true });
      while (j < m) rightSegs.push({ text: midB[j++], changed: true });
    }
    if (s > 0) {
      leftSegs.push({ text: a.slice(a.length - s).join(''), changed: false });
      rightSegs.push({ text: b.slice(b.length - s).join(''), changed: false });
    }
    return { left: leftSegs, right: rightSegs };
  }

  function computeStructuredDiffPwa(origText, copyText) {
    const rawA = String(origText || '').replace(/\r\n/g, '\n');
    const rawB = String(copyText || '').replace(/\r\n/g, '\n');
    const a = rawA.length ? rawA.split('\n') : [];
    const b = rawB.length ? rawB.split('\n') : [];
    const maxN = 900;
    const truncated = a.length > maxN || b.length > maxN;
    const leftArr = a.slice(0, maxN);
    const rightArr = b.slice(0, maxN);
    const n = leftArr.length, m = rightArr.length;
    const dp = Array.from({ length: n + 1 }, () => new Int32Array(m + 1));
    for (let i = n - 1; i >= 0; i--) {
      for (let j = m - 1; j >= 0; j--) {
        dp[i][j] = leftArr[i] === rightArr[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
    const ops = [];
    let i = 0, j = 0;
    while (i < n && j < m) {
      if (leftArr[i] === rightArr[j]) { ops.push({ k: 'eq', li: i++, ri: j++ }); }
      else if (dp[i + 1][j] >= dp[i][j + 1]) { ops.push({ k: 'del', li: i++ }); }
      else { ops.push({ k: 'add', ri: j++ }); }
    }
    while (i < n) ops.push({ k: 'del', li: i++ });
    while (j < m) ops.push({ k: 'add', ri: j++ });

    const hunks = [];
    let hid = 0, cIdx = 0, added = 0, removed = 0;
    let idx = 0, curL = 0, curR = 0;
    while (idx < ops.length) {
      if (ops[idx].k === 'eq') {
        const sL = curL, sR = curR, lines = [];
        while (idx < ops.length && ops[idx].k === 'eq') {
          lines.push(leftArr[ops[idx].li]);
          curL++; curR++; idx++;
        }
        hunks.push({ id: hid++, changeIndex: -1, kind: 'equal', leftStart: sL, rightStart: sR, leftLines: lines, rightLines: lines });
      } else {
        const sL = curL, sR = curR, lLines = [], rLines = [];
        while (idx < ops.length && ops[idx].k !== 'eq') {
          if (ops[idx].k === 'del') { lLines.push(leftArr[ops[idx].li]); curL++; removed++; }
          else { rLines.push(rightArr[ops[idx].ri]); curR++; added++; }
          idx++;
        }
        const kind = lLines.length && rLines.length ? 'replace' : lLines.length ? 'delete' : 'insert';
        hunks.push({ id: hid++, changeIndex: cIdx++, kind, leftStart: sL, rightStart: sR, leftLines: lLines, rightLines: rLines });
      }
    }
    return { hunks, totalChanges: cIdx, added, removed, truncated, leftTotal: a.length, rightTotal: b.length };
  }

  let pwaMergeState = null;

  function resolvePwaHunkLines(hunk, res) {
    if (hunk.kind === 'equal') return hunk.leftLines;
    switch (res || 'pending') {
      case 'left': return hunk.leftLines;
      case 'right': return hunk.rightLines;
      case 'both_lr': return [...hunk.leftLines, ...hunk.rightLines];
      case 'both_rl': return [...hunk.rightLines, ...hunk.leftLines];
      case 'ignored': return [];
      default: return hunk.leftLines;
    }
  }

  function buildPwaMergedText() {
    if (!pwaMergeState) return '';
    if (pwaMergeState.freeEdit) return pwaMergeState.freeText;
    const out = [];
    for (const h of pwaMergeState.diff.hunks) {
      const lines = resolvePwaHunkLines(h, pwaMergeState.resolutions.get(h.id));
      for (const ln of lines) out.push(ln);
    }
    return out.join('\n');
  }

  function renderInlineSegsHtml(segs, cls) {
    if (!segs || !segs.length) return '&nbsp;';
    return segs.map((s) => s.changed ? `<span class="${cls}">${escHtml(s.text)}</span>` : escHtml(s.text)).join('');
  }

  function renderPwaConflictMergeModal() {
    if (!pwaMergeState) return;
    const st = pwaMergeState;
    const copyNote = state.notes.get(st.copyHash);
    const origNote = st.origHash ? state.notes.get(st.origHash) : null;
    if (!copyNote) return closeModal();

    const changeHunks = st.diff.hunks.filter((h) => h.kind !== 'equal');
    const unresolved = changeHunks.filter((h) => (st.resolutions.get(h.id) || 'pending') === 'pending').length;
    const mergedText = buildPwaMergedText();
    const promotedTitle = stripConflictNoteSuffix(copyNote.title) || _t('common.untitledNote');

    const baseNorm = normalizeConflictTitleKey(stripConflictNoteSuffix(copyNote.title));
    const origCandidates = Array.from(state.notes.values())
      .filter((n) => n.hash !== copyNote.hash && !isConflictNoteTitle(n.title))
      .sort((a, b) => {
        const am = normalizeConflictTitleKey(a.title) === baseNorm ? 1 : 0;
        const bm = normalizeConflictTitleKey(b.title) === baseNorm ? 1 : 0;
        if (am !== bm) return bm - am;
        return (b.update_date || 0) - (a.update_date || 0);
      })
      .slice(0, 60);

    const origOptionsHtml = [
      `<option value="">${escHtml(_t('merge.unselectedOrig'))}</option>`,
      ...origCandidates.map((n) => `<option value="${escHtml(n.hash)}" ${n.hash === st.origHash ? 'selected' : ''}>${escHtml((n.title || _t('common.untitledNote')).slice(0, 36))} (${fmtDate(n.update_date)})</option>`),
    ].join('');

    const badgeText = st.diff.totalChanges === 0
      ? _t('merge.noDiff')
      : unresolved > 0
        ? _t('merge.unresolved', { u: unresolved, total: st.diff.totalChanges })
        : _t('merge.allResolved', { total: st.diff.totalChanges });

    const leftRows = [];
    const centerRows = [];
    const rightRows = [];
    let centerLineNo = 1;

    for (const h of st.diff.hunks) {
      const res = st.resolutions.get(h.id) || 'pending';
      const isChange = h.kind !== 'equal';
      const isResolved = isChange && res !== 'pending';
      const hCls = `wsm-pwa-hunk ${isChange ? `is-${h.kind}` : 'is-equal'} ${isResolved ? 'is-resolved' : ''}`;

      // Left pane block
      let lBody = '';
      if (h.leftLines.length) {
        lBody = h.leftLines.map((ln, idx) => {
          let inner = escHtml(ln) || '&nbsp;';
          if (h.kind === 'replace' && idx < h.rightLines.length) {
            inner = renderInlineSegsHtml(computeInlineWordDiffPwa(ln, h.rightLines[idx]).left, 'wsm-pwa-del-hl');
          } else if (isChange) {
            inner = `<span class="wsm-pwa-del-hl">${escHtml(ln) || '&nbsp;'}</span>`;
          }
          return `<div class="wsm-pwa-ln"><span class="wsm-pwa-no">${h.leftStart + idx + 1}</span><span class="wsm-pwa-tx">${inner}</span></div>`;
        }).join('');
      } else {
        lBody = `<div class="wsm-pwa-anchor"></div>`;
      }
      const lBtn = isChange
        ? `<div class="wsm-pwa-hunk-head"><span>${escHtml(_t('merge.hunkOrig', { n: h.changeIndex + 1 }))}</span><button type="button" class="wsm-pwa-act is-left" onclick="pwaMergeAccept(${h.id},'left')" title="${escHtml(_t('merge.acceptOrigTitle'))}">${escHtml(_t('merge.acceptOrigBtn'))}</button></div>`
        : '';
      leftRows.push(`<div class="${hCls}">${lBtn}${lBody}</div>`);

      // Right pane block
      let rBody = '';
      if (h.rightLines.length) {
        rBody = h.rightLines.map((ln, idx) => {
          let inner = escHtml(ln) || '&nbsp;';
          if (h.kind === 'replace' && idx < h.leftLines.length) {
            inner = renderInlineSegsHtml(computeInlineWordDiffPwa(h.leftLines[idx], ln).right, 'wsm-pwa-add-hl');
          } else if (isChange) {
            inner = `<span class="wsm-pwa-add-hl">${escHtml(ln) || '&nbsp;'}</span>`;
          }
          return `<div class="wsm-pwa-ln"><span class="wsm-pwa-no">${h.rightStart + idx + 1}</span><span class="wsm-pwa-tx">${inner}</span></div>`;
        }).join('');
      } else {
        rBody = `<div class="wsm-pwa-anchor"></div>`;
      }
      const rBtn = isChange
        ? `<div class="wsm-pwa-hunk-head"><span>${escHtml(_t('merge.hunkCopy', { n: h.changeIndex + 1 }))}</span><button type="button" class="wsm-pwa-act is-right" onclick="pwaMergeAccept(${h.id},'right')" title="${escHtml(_t('merge.acceptCopyTitle'))}">${escHtml(_t('merge.acceptCopyBtn'))}</button></div>`
        : '';
      rightRows.push(`<div class="${hCls}">${rBtn}${rBody}</div>`);

      // Center result block
      const cLines = resolvePwaHunkLines(h, res);
      const resLabel = res === 'left' ? _t('merge.resLeft') : res === 'right' ? _t('merge.resRight') : res === 'both_lr' ? _t('merge.resBothLR') : res === 'both_rl' ? _t('merge.resBothRL') : res === 'ignored' ? _t('merge.resIgnored') : _t('merge.resPending');
      const cHead = isChange
        ? `<div class="wsm-pwa-hunk-head is-center">
            <span class="wsm-pwa-badge ${res === 'pending' ? 'is-pending' : 'is-done'}">#${h.changeIndex + 1} · ${escHtml(resLabel)}</span>
            <span class="wsm-pwa-mini-acts">
              <button type="button" onclick="pwaMergeAccept(${h.id},'left')">${escHtml(_t('merge.origShort'))}</button>
              <button type="button" onclick="pwaMergeAccept(${h.id},'right')">${escHtml(_t('merge.copyShort'))}</button>
              <button type="button" onclick="pwaMergeIgnore(${h.id})">${escHtml(_t('merge.ignore'))}</button>
              ${res !== 'pending' ? `<button type="button" onclick="pwaMergeReset(${h.id})">↺</button>` : ''}
            </span>
          </div>`
        : '';
      const cBody = cLines.length
        ? cLines.map((ln) => `<div class="wsm-pwa-ln"><span class="wsm-pwa-no">${centerLineNo++}</span><span class="wsm-pwa-tx">${escHtml(ln) || '&nbsp;'}</span></div>`).join('')
        : (isChange ? `<div class="wsm-pwa-empty-hint">${escHtml(_t('merge.emptyHunk'))}</div>` : '');
      centerRows.push(`<div class="wsm-pwa-hunk is-result ${isChange ? (res === 'pending' ? 'is-pending' : 'is-resolved') : 'is-equal'}">${cHead}${cBody}</div>`);
    }

    const centerContentHtml = st.freeEdit
      ? `<textarea class="wsm-pwa-free-ta" oninput="pwaMergeFreeInput(this.value)">${escHtml(st.freeText)}</textarea>`
      : `<div class="wsm-pwa-scroll">${centerRows.join('') || `<div class="wsm-pwa-empty-hint">${escHtml(_t('merge.emptyText'))}</div>`}</div>`;

    const bodyHtml = `
      <div class="wsm-pwa-root">
        <div class="wsm-pwa-topbar">
          <div class="wsm-pwa-title-wrap">
            <div class="modal-title" style="margin:0;">${escHtml(_t('merge.modalTitle'))}</div>
            <span class="wsm-pwa-status ${unresolved === 0 ? 'is-done' : ''}">${escHtml(badgeText)}</span>
          </div>
          <div class="wsm-pwa-tools">
            <select class="wsm-pwa-select" onchange="pwaMergeSwitchOrig(this.value)" title="${escHtml(_t('merge.switchOrigTitle'))}">${origOptionsHtml}</select>
            <button type="button" class="wsm-pwa-tbtn is-magic" onclick="pwaMergeMagic()">${escHtml(_t('merge.magic'))}</button>
            <button type="button" class="wsm-pwa-tbtn" onclick="pwaMergeAll('left')">${escHtml(_t('merge.allOrig'))}</button>
            <button type="button" class="wsm-pwa-tbtn" onclick="pwaMergeAll('right')">${escHtml(_t('merge.allCopy'))}</button>
            <button type="button" class="wsm-pwa-tbtn ${st.freeEdit ? 'is-active' : ''}" onclick="pwaMergeToggleFree()">${escHtml(st.freeEdit ? _t('merge.backToHunks') : _t('merge.freeEdit'))}</button>
          </div>
        </div>
        ${!origNote ? `<div class="wsm-pwa-banner is-warn">${escHtml(_t('merge.noOrigWarn'))}</div>` : ''}
        ${origNote && st.diff.totalChanges === 0 ? `<div class="wsm-pwa-banner is-ok">${escHtml(_t('merge.identicalOk'))}</div>` : ''}
        <div class="wsm-pwa-grid">
          <div class="wsm-pwa-col">
            <div class="wsm-pwa-col-head is-orig">${escHtml(_t('merge.colOrig', { title: origNote ? (origNote.title || _t('common.untitledNote')) : _t('merge.notSelected') }))}</div>
            <div class="wsm-pwa-scroll">${leftRows.join('') || `<div class="wsm-pwa-empty-hint">${escHtml(_t('merge.emptyShort'))}</div>`}</div>
          </div>
          <div class="wsm-pwa-col is-center">
            <div class="wsm-pwa-col-head is-res">${escHtml(_t('merge.colResult', { n: mergedText.length }))}</div>
            ${centerContentHtml}
          </div>
          <div class="wsm-pwa-col">
            <div class="wsm-pwa-col-head is-copy">${escHtml(_t('merge.colCopy', { added: st.diff.added, removed: st.diff.removed }))}</div>
            <div class="wsm-pwa-scroll">${rightRows.join('') || `<div class="wsm-pwa-empty-hint">${escHtml(_t('merge.emptyShort'))}</div>`}</div>
          </div>
        </div>
        <div class="modal-foot wsm-pwa-foot">
          <button type="button" class="r-btn" onclick="closeModal()">${escHtml(_t('common.cancel'))}</button>
          <button type="button" class="r-btn danger" onclick="resolveNoteConflict('${escJsAttr(copyNote.hash)}', 'keep_orig', '${escJsAttr(st.origHash || '')}')">${escHtml(_t('merge.deleteCopyBtn'))}</button>
          <button type="button" class="r-btn" onclick="resolveNoteConflict('${escJsAttr(copyNote.hash)}', 'promote_copy', '${escJsAttr(st.origHash || '')}')" title="${escHtml(_t('merge.keepBothTitle', { title: promotedTitle }))}">${escHtml(_t('merge.keepBothBtn'))}</button>
          ${origNote ? `<button type="button" class="r-btn primary" onclick="resolveNoteConflict('${escJsAttr(copyNote.hash)}', 'apply_merge', '${escJsAttr(origNote.hash)}')">${escHtml(_t('merge.applyMergeBtn'))}</button>` : ''}
        </div>
      </div>
    `;

    const mask = $('modalMask');
    if (mask && !mask.classList.contains('hidden') && mask.classList.contains('is-merge-modal')) {
      $('modalBox').innerHTML = `<div class="sheet-grabber"></div>${bodyHtml}`;
    } else {
      openModal(bodyHtml, 'merge');
    }
  }

  window.pwaMergeAccept = function pwaMergeAccept(hunkId, side) {
    if (!pwaMergeState) return;
    const hunk = pwaMergeState.diff.hunks.find((h) => h.id === hunkId);
    if (!hunk) return;
    pwaMergeState.freeEdit = false;
    const cur = pwaMergeState.resolutions.get(hunkId) || 'pending';
    let next = side;
    if (side === 'left' && cur === 'right' && hunk.leftLines.length && hunk.rightLines.length) next = 'both_rl';
    else if (side === 'right' && cur === 'left' && hunk.leftLines.length && hunk.rightLines.length) next = 'both_lr';
    pwaMergeState.resolutions.set(hunkId, next);
    renderPwaConflictMergeModal();
  };

  window.pwaMergeIgnore = function pwaMergeIgnore(hunkId) {
    if (!pwaMergeState) return;
    pwaMergeState.freeEdit = false;
    pwaMergeState.resolutions.set(hunkId, 'ignored');
    renderPwaConflictMergeModal();
  };

  window.pwaMergeReset = function pwaMergeReset(hunkId) {
    if (!pwaMergeState) return;
    pwaMergeState.freeEdit = false;
    pwaMergeState.resolutions.set(hunkId, 'pending');
    renderPwaConflictMergeModal();
  };

  window.pwaMergeAll = function pwaMergeAll(side) {
    if (!pwaMergeState) return;
    pwaMergeState.freeEdit = false;
    for (const h of pwaMergeState.diff.hunks) {
      if (h.kind !== 'equal') pwaMergeState.resolutions.set(h.id, side);
    }
    renderPwaConflictMergeModal();
  };

  window.pwaMergeMagic = function pwaMergeMagic() {
    if (!pwaMergeState) return;
    pwaMergeState.freeEdit = false;
    for (const h of pwaMergeState.diff.hunks) {
      if (h.kind === 'equal') continue;
      if ((pwaMergeState.resolutions.get(h.id) || 'pending') !== 'pending') continue;
      if (h.kind === 'insert') pwaMergeState.resolutions.set(h.id, 'right');
      else if (h.kind === 'delete') pwaMergeState.resolutions.set(h.id, 'left');
    }
    renderPwaConflictMergeModal();
  };

  window.pwaMergeToggleFree = function pwaMergeToggleFree() {
    if (!pwaMergeState) return;
    if (!pwaMergeState.freeEdit) {
      pwaMergeState.freeText = buildPwaMergedText();
      pwaMergeState.freeEdit = true;
    } else {
      pwaMergeState.freeEdit = false;
    }
    renderPwaConflictMergeModal();
  };

  window.pwaMergeFreeInput = function pwaMergeFreeInput(val) {
    if (!pwaMergeState) return;
    pwaMergeState.freeText = String(val ?? '');
  };

  window.pwaMergeSwitchOrig = async function pwaMergeSwitchOrig(nextOrigHash) {
    if (!pwaMergeState) return;
    const copyNote = state.notes.get(pwaMergeState.copyHash);
    if (!copyNote) return;
    let origNote = nextOrigHash ? state.notes.get(nextOrigHash) : null;
    if (origNote?.__overflowPending) {
      try { origNote = await resolveOverflowNote(origNote); } catch {}
    }
    pwaMergeState.origHash = origNote ? origNote.hash : '';
    pwaMergeState.diff = computeStructuredDiffPwa(origNote?.content || '', copyNote.content || '');
    pwaMergeState.resolutions = new Map();
    pwaMergeState.freeEdit = false;
    pwaMergeState.freeText = '';
    if (!origNote) {
      for (const h of pwaMergeState.diff.hunks) {
        if (h.kind !== 'equal') pwaMergeState.resolutions.set(h.id, 'right');
      }
    }
    renderPwaConflictMergeModal();
  };

  window.openNoteConflictDiffModal = async function openNoteConflictDiffModal(targetHash) {
    const hash = targetHash || state.activeNoteHash;
    let copyNote = state.notes.get(hash);
    if (!copyNote) return;
    if (copyNote.__overflowPending) {
      try { copyNote = await resolveOverflowNote(copyNote); } catch {}
    }
    let origNote = findOriginalNoteForConflict(copyNote);
    if (origNote?.__overflowPending) {
      try { origNote = await resolveOverflowNote(origNote); } catch {}
    }
    const diff = computeStructuredDiffPwa(origNote?.content || '', copyNote.content || '');
    const resolutions = new Map();
    if (!origNote) {
      for (const h of diff.hunks) {
        if (h.kind !== 'equal') resolutions.set(h.id, 'right');
      }
    }
    pwaMergeState = {
      copyHash: copyNote.hash,
      origHash: origNote ? origNote.hash : '',
      diff,
      resolutions,
      freeEdit: false,
      freeText: '',
    };
    renderPwaConflictMergeModal();
  };

  window.resolveNoteConflict = async function resolveNoteConflict(conflictHash, mode, origHash) {
    const copyNote = state.notes.get(conflictHash);
    if (!copyNote) return closeModal();
    const now = Date.now();
    try {
      if (mode === 'promote_copy') {
        const cleanTitle = stripConflictNoteSuffix(copyNote.title) || _t('common.untitledNote');
        const nextCopy = { ...copyNote, title: cleanTitle, update_date: now };
        await pushMutation('note', conflictHash, nextCopy, false);
        state.notes.set(conflictHash, nextCopy);
        publishWebNoteIndex({
          hash: conflictHash, op: 'upsert', title: nextCopy.title, content: nextCopy.content,
          desc: nextCopy.desc, create_date: nextCopy.create_date, update_date: now, is_delete: false, ts: now,
        });
        pwaMergeState = null;
        closeModal();
        updateCounts();
        renderNotes();
        if (state.activeNoteHash === conflictHash) void loadActiveNoteIntoEditor();
        showToast(_t('merge.promotedToast', { title: cleanTitle }));
        return;
      }

      if ((mode === 'use_copy' || mode === 'apply_merge') && origHash) {
        const origNote = state.notes.get(origHash);
        if (origNote) {
          const finalContent = mode === 'apply_merge' && pwaMergeState?.copyHash === conflictHash
            ? buildPwaMergedText()
            : (copyNote.content || '');
          const nextOrig = {
            ...origNote,
            content: finalContent,
            desc: finalContent.replace(/\s+/g, ' ').slice(0, 120),
            update_date: now,
          };
          await pushMutation('note', origHash, nextOrig, false);
          state.notes.set(origHash, nextOrig);
          publishWebNoteIndex({
            hash: origHash, op: 'upsert', title: nextOrig.title, content: nextOrig.content,
            desc: nextOrig.desc, create_date: nextOrig.create_date, update_date: now, is_delete: false, ts: now,
          });
        }
      }
      await pushMutation('note', conflictHash, null, true);
      state.notes.delete(conflictHash);
      state.trashedNotes.delete(conflictHash);
      publishWebNoteIndex({ hash: conflictHash, op: 'purge', is_delete: true, update_date: now, ts: now });
      if (state.activeNoteHash === conflictHash) {
        state.activeNoteHash = (origHash && state.notes.has(origHash)) ? origHash : null;
      }
      pwaMergeState = null;
      closeModal();
      updateCounts();
      renderNotes();
      if (state.activeNoteHash) void loadActiveNoteIntoEditor();
      showToast(
        mode === 'apply_merge'
          ? _t('merge.appliedToast')
          : mode === 'use_copy'
            ? _t('merge.overwrittenToast')
            : _t('merge.keptOrigToast')
      );
    } catch (err) {
      showToast(err?.message || _t('merge.resolveFailed'));
    }
  };

  function renderNoteListCard(n) {
    const thumb = n.thumb_url && /^https?:\/\//i.test(n.thumb_url)
      ? `<img class="note-card-thumb" src="${escHtml(n.thumb_url)}" loading="lazy" decoding="async" onerror="this.style.display='none'" />`
      : '';
    const isCf = isConflictNoteTitle(n.title);
    return `
      <div class="note-card ${n.hash === state.activeNoteHash ? 'active' : ''}" data-note-hash="${escHtml(n.hash)}" onclick="selectNote('${escJsAttr(n.hash)}')">
        <div class="note-card-t ${n.unread === 1 ? 'unread' : ''}">${escHtml(n.title || _t('common.untitledNote'))}</div>
        <div class="note-card-desc-row">
          ${thumb}
          <div class="note-card-d">${escHtml((n.desc || n.content || '').slice(0, 400).replace(/\s+/g, ' ').slice(0, 110) || _t('common.emptyContent'))}</div>
        </div>
        <div class="note-card-m">
          <span class="mono">${fmtDate(n.update_date)}</span>
          ${isCf ? `<button type="button" class="diff-chip-btn" onclick="event.stopPropagation();openNoteConflictDiffModal('${escJsAttr(n.hash)}')">${escHtml(_t('note.diffBtn'))}</button>` : ''}
          ${n.__overflowPending ? `<span class="r2-chip">${escHtml(_t('note.r2OnDemand'))}</span>` : ''}
        </div>
      </div>`;
  }

  function sentinelHtml(id, hasMore, total, unitLabel) {
    if (hasMore) {
      return `<div id="${id}" class="scroll-sentinel" data-more="1"><span class="scroll-spin"></span><span>${escHtml(_t('common.loadMore'))}</span></div>`;
    }
    return total > 0 ? `<div id="${id}" class="scroll-sentinel done" data-more="0">${escHtml(_t('common.totalItems', { total, unit: unitLabel }))}</div>` : '';
  }

  function appendMoreNotes() {
    const total = pagedList.notes.length;
    if (pagedRendered.notes >= total) return false;
    const nextSlice = pagedList.notes.slice(pagedRendered.notes, pagedRendered.notes + PAGE_SIZE);
    if (!nextSlice.length) return false;
    pagedRendered.notes += nextSlice.length;
    visibleLimit.notes = Math.max(visibleLimit.notes, pagedRendered.notes);
    const hasMore = pagedRendered.notes < total;

    const container = $('notesList');
    const sentinel = $('notesSentinel');
    if (container && container.classList.contains('is-gallery')) {
      const wrap = container.querySelector('.ng-wrap');
      if (wrap) {
        const byYear = new Map();
        for (const n of nextSlice) {
          const yr = noteYearLabel(n);
          if (!byYear.has(yr)) byYear.set(yr, []);
          byYear.get(yr).push(n);
        }
        for (const [yr, items] of byYear) {
          const cardsHtml = items.map(renderNoteGalleryCard).join('');
          const lastSec = wrap.lastElementChild;
          if (lastSec && lastSec.getAttribute('data-year') === yr) {
            lastSec.querySelector('.ng-grid')?.insertAdjacentHTML('beforeend', cardsHtml);
          } else {
            wrap.insertAdjacentHTML('beforeend', `<section class="ng-section" data-year="${escHtml(yr)}"><div class="ng-year">${escHtml(yr)}</div><div class="ng-grid">${cardsHtml}</div></section>`);
          }
        }
      }
    } else if (sentinel) {
      sentinel.insertAdjacentHTML('beforebegin', nextSlice.map(renderNoteListCard).join(''));
    }

    if (sentinel) {
      sentinel.outerHTML = sentinelHtml('notesSentinel', hasMore, total, _t('common.unitNotes'));
      if (hasMore) observeInfiniteScroll('notes');
    }
    return true;
  }

  function observeInfiniteScroll(tab) {
    if (scrollObservers[tab]) {
      scrollObservers[tab].disconnect();
      scrollObservers[tab] = null;
    }
    const sentinel = $(tab === 'notes' ? 'notesSentinel' : 'vaultSentinel');
    if (!sentinel || sentinel.getAttribute('data-more') !== '1') return;

    const root = tab === 'notes'
      ? (isMobileView() ? document.querySelector('.notes-sidebar') : $('notesList'))
      : (isMobileView() ? document.querySelector('.vault-stage') : $('vaultScroll'));

    if ('IntersectionObserver' in window) {
      const io = new IntersectionObserver((entries) => {
        if (entries.some((en) => en.isIntersecting)) {
          if (tab === 'notes') appendMoreNotes();
          else appendMoreVault();
        }
      }, { root: root || null, rootMargin: '280px 0px' });
      io.observe(sentinel);
      scrollObservers[tab] = io;
    }
  }

  function bindInfiniteScrollFallbacks() {
    if (infiniteScrollBound) return;
    infiniteScrollBound = true;
    const attach = (el, tab) => {
      if (!el) return;
      el.addEventListener('scroll', () => {
        if (state.activeTab !== tab) return;
        if (el.scrollHeight - el.scrollTop - el.clientHeight < 300) {
          if (tab === 'notes') appendMoreNotes();
          else appendMoreVault();
        }
      }, { passive: true });
    };
    attach(document.querySelector('.notes-sidebar'), 'notes');
    attach($('notesList'), 'notes');
    attach(document.querySelector('.vault-stage'), 'vault');
    attach($('vaultScroll'), 'vault');
  }
  bindInfiniteScrollFallbacks();

  window.setNoteFilter = function setNoteFilter(f) {
    state.noteFilter = f || 'all';
    visibleLimit.notes = PAGE_SIZE;
    renderNotes();
  };

  function collectAllNoteTagsSorted() {
    const counts = new Map();
    for (const [nh, tags] of state.noteTags.entries()) {
      if (!state.notes.has(nh)) continue;
      for (const t of tags) counts.set(t, (counts.get(t) || 0) + 1);
    }
    return Array.from(counts.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], window.RacoonI18n ? window.RacoonI18n.getIntlLocale() : 'en-US'));
  }

  function renderNotesFilterBar() {
    const el = $('notesFilterBar');
    if (!el) return;
    const allTags = collectAllNoteTagsSorted();
    const trashCnt = state.trashedNotes.size;
    if (state.noteFilter.startsWith('tag:') && !allTags.some(([t]) => `tag:${t}` === state.noteFilter)) {
      state.noteFilter = 'all';
    }
    const pills = [
      `<button type="button" class="nf-pill${state.noteFilter === 'all' ? ' active' : ''}" onclick="setNoteFilter('all')">${escHtml(_t('note.filterAll', { n: state.notes.size }))}</button>`,
      ...allTags.slice(0, 12).map(([t, c]) =>
        `<button type="button" class="nf-pill${state.noteFilter === `tag:${t}` ? ' active' : ''}" onclick="setNoteFilter('tag:${escJsAttr(t)}')">#${escHtml(t)} (${c})</button>`
      ),
      `<button type="button" class="nf-pill trash${state.noteFilter === 'trash' ? ' active' : ''}" onclick="setNoteFilter('trash')">${escHtml(_t('note.filterTrash', { n: trashCnt }))}</button>`,
    ];
    el.innerHTML = pills.join('');
  }

  function renderActiveNoteTags() {
    const strip = $('noteTagStrip');
    if (!strip) return;
    const hash = state.activeNoteHash;
    if (!hash || !state.notes.has(hash)) { strip.innerHTML = ''; return; }
    const tags = state.noteTags.get(hash) || [];
    strip.innerHTML = tags.map((t) =>
      `<span class="nt-chip">#${escHtml(t)}<button type="button" title="${escHtml(_t('note.removeTag'))}" onclick="removeNoteTag('${escJsAttr(hash)}','${escJsAttr(t)}')">&times;</button></span>`
    ).join('') + `<button type="button" class="nt-add-btn" onclick="promptAddNoteTag()">${escHtml(_t('note.addTagBtn'))}</button>`;
  }

  window.promptAddNoteTag = function promptAddNoteTag() {
    const hash = state.activeNoteHash;
    if (!hash || !state.notes.has(hash)) return;
    openModal(`
      <div class="modal-title">${escHtml(_t('note.addTagTitle'))}</div>
      <div class="field"><label>${escHtml(_t('note.addTagLabel'))}</label><input id="noteTagInp" class="r-inp" enterkeyhint="done" placeholder="${escHtml(_t('note.addTagPlaceholder'))}" onkeydown="if(event.key==='Enter')commitAddNoteTag()" /></div>
      <div class="modal-foot">
        <button class="r-btn" onclick="closeModal()">${escHtml(_t('common.cancel'))}</button>
        <button class="r-btn primary" onclick="commitAddNoteTag()">${escHtml(_t('note.saveTagBtn'))}</button>
      </div>
    `);
    setTimeout(() => $('noteTagInp')?.focus(), 40);
  };

  window.commitAddNoteTag = async function commitAddNoteTag() {
    const hash = state.activeNoteHash;
    if (!hash) return closeModal();
    const raw = ($('noteTagInp')?.value || '').trim();
    if (!raw) return closeModal();
    const added = raw.split(/[,，\s]+/).map((s) => s.replace(/^#+/, '').trim()).filter(Boolean);
    const cur = state.noteTags.get(hash) || [];
    const next = Array.from(new Set([...cur, ...added])).sort((a, b) => a.localeCompare(b, window.RacoonI18n ? window.RacoonI18n.getIntlLocale() : 'en-US'));
    closeModal();
    await persistNoteTags(hash, next);
  };

  window.removeNoteTag = async function removeNoteTag(hash, tag) {
    const cur = state.noteTags.get(hash) || [];
    const next = cur.filter((t) => t !== tag);
    await persistNoteTags(hash, next);
  };

  async function persistNoteTags(hash, tags) {
    const clean = Array.from(new Set((tags || []).map((t) => String(t || '').trim()).filter(Boolean))).sort();
    const now = Date.now();
    try {
      if (clean.length > 0) {
        state.noteTags.set(hash, clean);
        await pushMutation('note_tags', hash, { note_hash: hash, tags: clean, updated_at: now }, false);
      } else {
        state.noteTags.delete(hash);
        await pushMutation('note_tags', hash, null, true);
      }
      renderActiveNoteTags();
      renderNotesFilterBar();
      renderNotes();
      showToast(_t('note.tagSynced'));
    } catch (err) { showToast(err?.message || _t('note.tagSaveFailed')); }
  }

  window.restoreTrashedNote = async function restoreTrashedNote(hash) {
    const n = state.trashedNotes.get(hash);
    if (!n) return;
    const now = Date.now();
    const restored = { ...n, is_delete: false, update_date: now };
    try {
      await pushMutation('note', hash, restored, false);
      state.trashedNotes.delete(hash);
      state.notes.set(hash, restored);
      publishWebNoteIndex({
        hash, op: 'upsert', title: restored.title, content: restored.content || '',
        desc: restored.desc || '', create_date: restored.create_date || now, update_date: now, is_delete: false, ts: now,
      });
      updateCounts();
      renderNotes();
      showToast(_t('note.restoredToast'));
    } catch (err) { showToast(err?.message || _t('common.restoreFailed')); }
  };

  window.purgeTrashedNote = async function purgeTrashedNote(hash) {
    const n = state.trashedNotes.get(hash);
    if (!n) return;
    if (!window.confirm(_t('note.purgeConfirm', { title: n.title || _t('common.untitledNote') }))) return;
    const now = Date.now();
    try {
      await pushMutation('note', hash, null, true);
      state.trashedNotes.delete(hash);
      publishWebNoteIndex({ hash, op: 'purge', is_delete: true, update_date: now, ts: now });
      updateCounts();
      renderNotes();
      showToast(_t('note.purgedToast'));
    } catch (err) { showToast(err?.message || _t('common.purgeFailed')); }
  };

  window.renderNotes = function renderNotes() {
    renderNotesFilterBar();
    const q = ($('noteSearch').value || '').trim().toLowerCase();
    const container = $('notesList');

    // Trash Recovery View
    if (state.noteFilter === 'trash') {
      const trashed = Array.from(state.trashedNotes.values())
        .filter((n) => !q || (n.title || '').toLowerCase().includes(q) || (n.desc || '').toLowerCase().includes(q))
        .sort((a, b) => (b.update_date || 0) - (a.update_date || 0));
      pagedList.notes = trashed;
      pagedRendered.notes = trashed.length;
      container.classList.remove('is-gallery');
      if ($('notesCatCnt')) $('notesCatCnt').textContent = `(${trashed.length})`;
      if (!trashed.length) {
        container.classList.add('is-empty');
        container.innerHTML = `<div class="empty-board"><div>${escHtml(_t('note.trashEmpty'))}</div></div>`;
        return;
      }
      container.classList.remove('is-empty');
      container.innerHTML = `<div class="trash-banner"><span>${escHtml(_t('note.trashBanner', { n: trashed.length }))}</span><button type="button" class="r-btn sm" onclick="setNoteFilter('all')">${escHtml(_t('note.backToAll'))}</button></div>`
        + trashed.map((n) => `
          <div class="note-card" data-trash-note="${escHtml(n.hash)}">
            <div class="note-card-t">${escHtml(n.title || _t('common.untitledNote'))}</div>
            <div class="note-card-d">${escHtml((n.desc || n.content || '').slice(0, 400).replace(/\s+/g, ' ').slice(0, 100) || _t('common.emptyContent'))}</div>
            <div class="note-card-m"><span class="mono">${fmtDate(n.update_date)}</span></div>
            <div class="trash-row-acts">
              <button type="button" class="r-btn primary sm" onclick="restoreTrashedNote('${escJsAttr(n.hash)}')">${escHtml(_t('note.restoreOneClick'))}</button>
              <button type="button" class="r-btn danger sm" onclick="purgeTrashedNote('${escJsAttr(n.hash)}')">${escHtml(_t('note.purgeForever'))}</button>
            </div>
          </div>`).join('');
      return;
    }

    const activeTag = state.noteFilter.startsWith('tag:') ? state.noteFilter.slice(4) : '';
    const list = Array.from(state.notes.values())
      .filter((n) => {
        if (activeTag) {
          const tlist = state.noteTags.get(n.hash) || [];
          if (!tlist.includes(activeTag)) return false;
        }
        if (!q) return true;
        const tHay = (state.noteTags.get(n.hash) || []).join(' ').toLowerCase();
        return (n.title || '').toLowerCase().includes(q)
          || (n.desc || '').toLowerCase().includes(q)
          || (n.content || '').slice(0, 200000).toLowerCase().includes(q)
          || tHay.includes(q);
      })
      .sort((a, b) => (b.update_date || 0) - (a.update_date || 0));

    const mobileCreateRowHtml = (isMobileView() && !q)
      ? `<button type="button" class="m-inline-create is-note" data-inline-create="note" onclick="createNewNote()"><span class="m-ic-plus" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg></span><span class="m-ic-label">${escHtml(_t('note.new'))}</span></button>`
      : '';
    const mobileCreateGalleryCardHtml = (isMobileView() && !q)
      ? `<button type="button" class="ng-card ng-create-card" data-inline-create="note" onclick="createNewNote()"><div class="ng-thumb ng-create-thumb"><span class="m-ic-plus" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg></span></div><div class="ng-meta"><div class="ng-title ng-create-title">${escHtml(_t('note.new'))}</div></div></button>`
      : '';

    pagedList.notes = list;
    const showSyncStage = !q && !activeTag && state.syncProgress.active && (state.syncProgress.initialLoad || !list.length);
    if (showSyncStage || !list.length) {
      pagedRendered.notes = 0;
      container.classList.remove('is-gallery');
      container.classList.toggle('is-empty', showSyncStage || !mobileCreateRowHtml);
      container.innerHTML = showSyncStage
        ? renderSyncingStageHtml(_t('nav.notes'))
        : (mobileCreateRowHtml
          ? `${mobileCreateRowHtml}<div class="empty-board"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4"><rect x="5" y="3.5" width="14" height="17" rx="2.8"/><path d="M8.5 12h7M8.5 15.5h4.5" stroke-linecap="round"/></svg><div>${escHtml(_t('note.emptyListMobile'))}</div></div>`
          : `<div class="empty-board"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4"><rect x="5" y="3.5" width="14" height="17" rx="2.8"/><path d="M8.5 12h7M8.5 15.5h4.5" stroke-linecap="round"/></svg><div>${escHtml(_t('note.emptyListDesktop'))}</div></div>`);
      $('noteArticleInner').classList.add('hidden');
      $('noteEmptyState').classList.remove('hidden');
      return;
    }
    container.classList.remove('is-empty');
    $('noteArticleInner').classList.remove('hidden');
    $('noteEmptyState').classList.add('hidden');

    if ((!state.activeNoteHash || !state.notes.has(state.activeNoteHash)) && window.innerWidth > 780) {
      state.activeNoteHash = list[0].hash;
      void loadActiveNoteIntoEditor();
    }
    if ($('notesCatCnt')) $('notesCatCnt').textContent = `(${list.length})`;
    const slice = list.slice(0, visibleLimit.notes);
    pagedRendered.notes = slice.length;
    const hasMore = list.length > slice.length;

    // Native iOS Apple Notes 3-Column Multi-Card Gallery View on Mobile (<= 780px)
    if (isMobileView() && state.mobileNotesView === 'gallery') {
      container.classList.add('is-gallery');
      const byYear = new Map();
      for (const n of slice) {
        const yr = noteYearLabel(n);
        if (!byYear.has(yr)) byYear.set(yr, []);
        byYear.get(yr).push(n);
      }
      let html = `<div class="ng-wrap">`;
      let isFirstSection = true;
      for (const [yr, items] of byYear) {
        const createSlot = isFirstSection ? mobileCreateGalleryCardHtml : '';
        isFirstSection = false;
        html += `<section class="ng-section" data-year="${escHtml(yr)}"><div class="ng-year">${escHtml(yr)}</div><div class="ng-grid">${createSlot}${items.map(renderNoteGalleryCard).join('')}</div></section>`;
      }
      html += `</div>`;
      html += sentinelHtml('notesSentinel', hasMore, list.length, _t('common.unitNotes'));
      container.innerHTML = html;
      if (hasMore) observeInfiniteScroll('notes');
      return;
    }

    container.classList.remove('is-gallery');
    let html = mobileCreateRowHtml + slice.map(renderNoteListCard).join('');
    html += sentinelHtml('notesSentinel', hasMore, list.length, _t('common.unitNotes'));
    container.innerHTML = html;
    if (hasMore) observeInfiniteScroll('notes');
  };

  // ==================== WEB REAL-TIME NOTE INDEX ROOM (note:_index) ====================
  const webNoteIndex = {
    session: null,
    yEvents: null,
    ready: false,
    pendingQueue: [],
  };

  function publishWebNoteIndex(ev) {
    if (!ev || !ev.hash) return;
    if (webNoteIndex.ready && webNoteIndex.yEvents && webNoteIndex.session) {
      webNoteIndex.session.doc.transact(() => {
        webNoteIndex.yEvents.set(ev.hash, ev);
      }, 'local-web-index');
    } else {
      webNoteIndex.pendingQueue.push(ev);
      if (webNoteIndex.pendingQueue.length > 40) webNoteIndex.pendingQueue.shift();
    }
  }

  function applyRemoteNoteIndexEvents(events, isInitialReplay) {
    if (!events || !events.length) return;
    let changed = false;
    for (const ev of events) {
      const hash = String(ev?.hash || '').trim();
      if (!hash) continue;
      const existing = state.notes.get(hash);
      const evTs = Number(ev.update_date || ev.ts || Date.now());
      const localUpd = Number(existing?.update_date || 0);

      if (ev.op === 'purge' || ev.op === 'delete') {
        const trashedExisting = state.trashedNotes.get(hash);
        const refUpd = Math.max(localUpd, Number(trashedExisting?.update_date || 0));
        if ((existing || trashedExisting) && (!isInitialReplay || evTs >= refUpd)) {
          const oldTitle = existing?.title || trashedExisting?.title || ev.title || _t('common.untitledNote');
          state.notes.delete(hash);
          state.trashedNotes.delete(hash);
          changed = true;
          if (state.activeNoteHash === hash) {
            stopWebNoteCollab();
            state.activeNoteHash = null;
            $('notesGrid').classList.remove('editing');
            $('appView')?.classList.remove('in-note-detail');
            $('noteArticleInner')?.classList.add('hidden');
            $('noteEmptyState')?.classList.remove('hidden');
            showToast(_t('note.remotePurged', { title: oldTitle }));
          }
        }
      } else if (ev.op === 'trash' || ev.is_delete) {
        if (existing && (!isInitialReplay || evTs >= localUpd)) {
          const oldTitle = existing.title || ev.title || _t('common.untitledNote');
          state.notes.delete(hash);
          state.trashedNotes.set(hash, { ...existing, is_delete: true, update_date: evTs });
          changed = true;
          if (state.activeNoteHash === hash) {
            stopWebNoteCollab();
            state.activeNoteHash = null;
            $('notesGrid').classList.remove('editing');
            $('appView')?.classList.remove('in-note-detail');
            $('noteArticleInner')?.classList.add('hidden');
            $('noteEmptyState')?.classList.remove('hidden');
            showToast(_t('note.remoteTrashed', { title: oldTitle }));
          }
        }
      } else if (ev.op === 'upsert' || ev.op === 'restore') {
        if (existing) {
          const isEditingThisNote =
            state.activeNoteHash === hash &&
            (webAutoSaveDirty || noteSaveInFlightHash === hash || webCollab.localDirty);
          if (evTs > localUpd && !isEditingThisNote) {
            const nextTitle = (ev.title || '').trim() || existing.title || _t('common.untitledNote');
            const nextDesc = typeof ev.desc === 'string' && ev.desc.length > 0 ? ev.desc : existing.desc;
            const nextContent = typeof ev.content === 'string' && (!existing.content || ev.op === 'restore')
              ? ev.content
              : existing.content;
            const updated = {
              ...existing,
              title: nextTitle,
              content: nextContent,
              desc: nextDesc,
              update_date: evTs,
              is_delete: false,
            };
            state.notes.set(hash, updated);
            changed = true;
            if (state.activeNoteHash === hash && $('noteTitleInp') && document.activeElement !== $('noteTitleInp')) {
              $('noteTitleInp').value = nextTitle;
            }
          }
        } else {
          const content = typeof ev.content === 'string' ? ev.content : '';
          const added = {
            hash,
            title: (ev.title || '').trim() || _t('common.untitledNote'),
            content,
            desc: typeof ev.desc === 'string' ? ev.desc : content.replace(/\s+/g, ' ').slice(0, 120),
            thumb_url: null,
            thumb_hash: null,
            unread: 0,
            is_delete: false,
            create_date: Number(ev.create_date || evTs),
            update_date: evTs,
            last_visit_date: evTs,
          };
          state.notes.set(hash, added);
          changed = true;
        }
      }
    }
    if (changed) {
      updateCounts();
      if (state.activeTab === 'notes') renderNotes();
      else dirtyTabs.add('notes');
    }
  }

  function stopWebNoteIndexCollab() {
    if (webNoteIndex.session) {
      webNoteIndex.session.destroy();
      webNoteIndex.session = null;
    }
    webNoteIndex.yEvents = null;
    webNoteIndex.ready = false;
    webNoteIndex.pendingQueue = [];
  }

  function startWebNoteIndexCollab() {
    if (!window.RacoonCollab || !window.Y || !state.authProof || !state.collabKey) return;
    if (webNoteIndex.session) return;
    const isPwa = Boolean(window.matchMedia?.('(display-mode: standalone)')?.matches || navigator.standalone);
    const session = window.RacoonCollab.createSession({
      roomId: 'note:_index',
      authProof: state.authProof,
      getCryptoKey: async () => state.collabKey,
      deviceName: getWebDeviceLabel(),
      deviceKind: isPwa ? 'pwa' : 'web',
      onReady: (doc, hasRemoteState) => {
        if (webNoteIndex.session !== session) return;
        webNoteIndex.ready = true;
        webNoteIndex.yEvents = doc.getMap('events');

        if (webNoteIndex.pendingQueue.length > 0) {
          const queued = webNoteIndex.pendingQueue.splice(0, webNoteIndex.pendingQueue.length);
          doc.transact(() => {
            for (const ev of queued) webNoteIndex.yEvents.set(ev.hash, ev);
          }, 'local-web-index');
        }

        webNoteIndex.yEvents.observe((ev) => {
          if (ev.transaction.origin === 'local-web-index' || !webNoteIndex.yEvents) return;
          const list = [];
          ev.changes.keys.forEach((ch, key) => {
            if (ch.action === 'add' || ch.action === 'update') {
              const v = webNoteIndex.yEvents.get(key);
              if (v && v.hash) list.push(v);
            }
          });
          if (list.length) applyRemoteNoteIndexEvents(list, false);
        });

        if (hasRemoteState) {
          const snap = [];
          const now = Date.now();
          webNoteIndex.yEvents.forEach((v) => {
            if (v && v.hash && now - Number(v.ts || v.update_date || 0) <= 7 * 24 * 60 * 60 * 1000) {
              snap.push(v);
            }
          });
          if (snap.length) applyRemoteNoteIndexEvents(snap, true);
        }
      },
    });
    webNoteIndex.session = session;
    session.start();
  }

  // ==================== WEB WHITEBOARD INDEX COLLAB (board:_index ~100ms sync) ====================
  const webBoardIndex = {
    session: null,
    yEvents: null,
    ready: false,
    pendingQueue: [],
  };

  function publishWebBoardIndexEvent(ev) {
    if (!ev || !ev.id) return;
    if (webBoardIndex.ready && webBoardIndex.yEvents && webBoardIndex.session) {
      webBoardIndex.session.doc.transact(() => {
        webBoardIndex.yEvents.set(ev.id, ev);
      }, 'local-wb-index');
    } else if (state.authProof && state.collabKey) {
      webBoardIndex.pendingQueue.push(ev);
      if (webBoardIndex.pendingQueue.length > 50) webBoardIndex.pendingQueue.shift();
    }
  }

  function applyRemoteBoardIndexEvents(events, isInitialReplay) {
    if (!Array.isArray(events) || events.length === 0) return;
    let changed = false;
    let deletedActiveId = null;
    for (const ev of events) {
      const id = String(ev?.id || '').trim();
      if (!id) continue;
      const existing = state.whiteboards.get(id);
      const evTs = Number(ev.updated_at || ev.ts || Date.now());
      const localTs = Number(existing?.updated_at || 0);
      if (isInitialReplay && existing && evTs <= localTs) continue;

      if (ev.op === 'delete') {
        if (id === '__quick_sticky_board__') continue;
        if (existing) {
          state.whiteboards.delete(id);
          changed = true;
          if (window.RacoonWb?.getActiveBoardId?.() === id) deletedActiveId = id;
        }
        continue;
      }

      if (ev.op === 'rename') {
        if (existing && ev.title && existing.title !== ev.title) {
          state.whiteboards.set(id, { ...existing, title: ev.title, updated_at: Math.max(localTs, evTs) });
          changed = true;
        }
        continue;
      }

      if (ev.op === 'pin') {
        if (existing && typeof ev.pinned === 'boolean' && Boolean(existing.pinned) !== ev.pinned) {
          state.whiteboards.set(id, { ...existing, pinned: ev.pinned, updated_at: Math.max(localTs, evTs) });
          changed = true;
        }
        continue;
      }

      if (ev.op === 'upsert') {
        const isViewingLive = window.RacoonWb?.getActiveBoardId?.() === id && window.RacoonWb?.isCollabSynced?.();
        if (!existing) {
          state.whiteboards.set(id, {
            id,
            title: ev.title || _t('common.untitled'),
            kind: ev.kind || (id === '__quick_sticky_board__' ? 'quick_sticky' : 'board'),
            pinned: Boolean(ev.pinned),
            node_count: Number(ev.node_count || 0),
            thumbnail: ev.thumbnail || '',
            viewport_json: ev.viewport_json || '{"x":0,"y":0,"zoom":1}',
            doc_json: ev.doc_json || '{"version":1,"nodes":[],"edges":[],"strokes":[],"settings":{"showGrid":true}}',
            created_at: Number(ev.created_at || evTs),
            updated_at: evTs,
          });
          changed = true;
        } else if (evTs >= localTs) {
          const next = {
            ...existing,
            title: ev.title || existing.title,
            pinned: typeof ev.pinned === 'boolean' ? ev.pinned : existing.pinned,
            node_count: typeof ev.node_count === 'number' ? ev.node_count : existing.node_count,
            updated_at: evTs,
          };
          if (!isViewingLive && typeof ev.doc_json === 'string' && ev.doc_json) {
            if (ev.doc_json !== existing.doc_json) {
              next.doc_json = ev.doc_json;
              // Do not keep a stale raster thumbnail when remote doc_json has changed
              next.thumbnail = (typeof ev.thumbnail === 'string' && ev.thumbnail.startsWith('data:image/')) ? ev.thumbnail : '';
            }
          } else if (typeof ev.thumbnail === 'string' && ev.thumbnail.startsWith('data:image/')) {
            next.thumbnail = ev.thumbnail;
          }
          state.whiteboards.set(id, next);
          changed = true;
        }
      }
    }

    if (changed) {
      updateCounts();
      if (window.RacoonWb?.onRemoteIndexSync) {
        window.RacoonWb.onRemoteIndexSync(deletedActiveId);
      } else if (state.activeTab === 'whiteboards') {
        renderWhiteboards();
      } else {
        dirtyTabs.add('whiteboards');
      }
    }
  }

  function stopWebBoardIndexCollab() {
    if (webBoardIndex.session) {
      webBoardIndex.session.destroy();
      webBoardIndex.session = null;
    }
    webBoardIndex.yEvents = null;
    webBoardIndex.ready = false;
    webBoardIndex.pendingQueue = [];
  }

  function startWebBoardIndexCollab() {
    if (!window.RacoonCollab || !window.Y || !state.authProof || !state.collabKey) return;
    if (webBoardIndex.session) return;
    const isPwa = Boolean(window.matchMedia?.('(display-mode: standalone)')?.matches || navigator.standalone);
    const session = window.RacoonCollab.createSession({
      roomId: 'board:_index',
      authProof: state.authProof,
      getCryptoKey: async () => state.collabKey,
      deviceName: getWebDeviceLabel(),
      deviceKind: isPwa ? 'pwa' : 'web',
      onReady: (doc, hasRemoteState) => {
        if (webBoardIndex.session !== session) return;
        webBoardIndex.ready = true;
        webBoardIndex.yEvents = doc.getMap('events');

        if (webBoardIndex.pendingQueue.length > 0) {
          const queued = webBoardIndex.pendingQueue.splice(0, webBoardIndex.pendingQueue.length);
          doc.transact(() => {
            for (const ev of queued) webBoardIndex.yEvents.set(ev.id, ev);
          }, 'local-wb-index');
        }

        webBoardIndex.yEvents.observe((ev) => {
          if (ev.transaction.origin === 'local-wb-index' || !webBoardIndex.yEvents) return;
          const list = [];
          ev.changes.keys.forEach((ch, key) => {
            if (ch.action === 'add' || ch.action === 'update') {
              const v = webBoardIndex.yEvents.get(key);
              if (v && v.id) list.push(v);
            }
          });
          if (list.length) applyRemoteBoardIndexEvents(list, false);
        });

        if (hasRemoteState) {
          const snap = [];
          const now = Date.now();
          webBoardIndex.yEvents.forEach((v) => {
            if (v && v.id && now - Number(v.ts || v.updated_at || 0) <= 7 * 24 * 60 * 60 * 1000) {
              snap.push(v);
            }
          });
          if (snap.length) applyRemoteBoardIndexEvents(snap, true);
        }
      },
    });
    webBoardIndex.session = session;
    session.start();
  }

  // ==================== REAL-TIME SYNC TRIGGER ROOM (BOOKMARK & VAULT, ZERO PLAINTEXT) ====================
  const webSyncSignal = {
    session: null,
    ySignals: null,
    ready: false,
    pendingQueue: [],
    lastRemoteTs: 0,
    pullTimer: null,
  };

  function publishWebSyncSignal(domain, rev) {
    if (domain !== 'bookmark' && domain !== 'vault') return;
    const payload = {
      domain,
      rev: Number(rev || state.latestRev || 0),
      ts: Date.now(),
      device: getWebDeviceLabel(),
    };
    if (webSyncSignal.ready && webSyncSignal.ySignals && webSyncSignal.session) {
      webSyncSignal.session.doc.transact(() => {
        webSyncSignal.ySignals.set(domain, payload);
      }, 'local-sync-signal');
    } else {
      webSyncSignal.pendingQueue.push(payload);
    }
  }

  function reconnectWebSyncSignalIfStale() {
    if (webSyncSignal.session?.reconnectIfStale) {
      webSyncSignal.session.reconnectIfStale();
    }
  }

  function stopWebSyncSignalCollab() {
    clearTimeout(webSyncSignal.pullTimer);
    webSyncSignal.pullTimer = null;
    if (webSyncSignal.session) {
      webSyncSignal.session.destroy();
      webSyncSignal.session = null;
    }
    webSyncSignal.ySignals = null;
    webSyncSignal.ready = false;
    webSyncSignal.pendingQueue = [];
  }

  function startWebSyncSignalCollab() {
    if (!window.RacoonCollab || !window.Y || !state.authProof || !state.collabKey) return;
    if (webSyncSignal.session) return;
    const isPwa = Boolean(window.matchMedia?.('(display-mode: standalone)')?.matches || navigator.standalone);
    const session = window.RacoonCollab.createSession({
      roomId: 'sync:_signal',
      authProof: state.authProof,
      getCryptoKey: async () => state.collabKey,
      deviceName: getWebDeviceLabel(),
      deviceKind: isPwa ? 'pwa' : 'web',
      onReady: (doc) => {
        if (webSyncSignal.session !== session) return;
        webSyncSignal.ready = true;
        webSyncSignal.ySignals = doc.getMap('signals');

        if (webSyncSignal.pendingQueue.length > 0) {
          const queued = webSyncSignal.pendingQueue.splice(0, webSyncSignal.pendingQueue.length);
          doc.transact(() => {
            for (const q of queued) webSyncSignal.ySignals.set(q.domain, q);
          }, 'local-sync-signal');
        }

        webSyncSignal.ySignals.observe((ev) => {
          if (ev.transaction.origin === 'local-sync-signal' || !webSyncSignal.ySignals) return;
          const now = Date.now();
          let shouldPull = false;
          ev.changes.keys.forEach((ch, key) => {
            if (ch.action === 'add' || ch.action === 'update') {
              const v = webSyncSignal.ySignals.get(key);
              const ts = Number(v?.ts || 0);
              const rev = Number(v?.rev || 0);
              if (ts > webSyncSignal.lastRemoteTs && now - ts <= 5 * 60 * 1000 && (rev === 0 || rev > state.latestRev)) {
                webSyncSignal.lastRemoteTs = ts;
                shouldPull = true;
              }
            }
          });
          if (shouldPull) {
            clearTimeout(webSyncSignal.pullTimer);
            webSyncSignal.pullTimer = setTimeout(() => {
              webSyncSignal.pullTimer = null;
              if (state.authProof) void syncFromCloud(true);
            }, 350);
          }
        });
      },
    });
    webSyncSignal.session = session;
    session.start();
  }

  // ==================== WEB NOTE COLLAB ADAPTER (1:1 Monaco + RacoonCollab) ====================
  const webCollab = {
    session: null,
    hash: '',
    yContent: null,
    yTitle: null,
    ready: false,
    applyingRemote: false,
    localDirty: false,
    localStatus: 'viewing',
    peers: [],
    flashText: '',
    flashFadeTimer: null,
    flashClearTimer: null,
    typingTimer: null,
    labelRefreshTimer: null,
    listenersBound: false,
  };

  function getWebDeviceLabel() {
    if (state.selfClient?.name) return state.selfClient.name;
    const ua = navigator.userAgent || '';
    if (/iPhone/i.test(ua)) return 'iPhone · Web';
    if (/iPad/i.test(ua)) return 'iPad · Web';
    if (/Mac/i.test(ua)) return 'Mac · Web';
    return _t('common.webClient');
  }

  function resolveWebPeers() {
    const Y = window.Y;
    const doc = webCollab.session?.doc;
    const model = webMonaco.editor?.getModel();
    const contentText = getActiveNoteContent();
    const maxLen = contentText.length;
    const now = Date.now();
    return (webCollab.peers || []).map((p) => {
      let line = Math.max(1, Number(p.line || 1));
      let column = Math.max(1, Number(p.column || 1));
      let offset = 0;
      let anchorOffset = 0;
      if (Y && doc && p.cursorRel) {
        try {
          const abs = Y.createAbsolutePositionFromRelativePosition(
            Y.decodeRelativePosition(window.RacoonCollab.b64ToU8(p.cursorRel)),
            doc
          );
          if (abs && typeof abs.index === 'number') {
            offset = Math.max(0, Math.min(maxLen, abs.index));
            if (model) {
              const pos = model.getPositionAt(Math.min(model.getValueLength(), offset));
              line = pos.lineNumber;
              column = pos.column;
            } else {
              const lc = window.RacoonCollab.offsetToLineCol(contentText, offset);
              line = lc.line;
              column = lc.column;
            }
          }
        } catch {}
      }
      anchorOffset = offset;
      if (Y && doc && p.anchorRel) {
        try {
          const absA = Y.createAbsolutePositionFromRelativePosition(
            Y.decodeRelativePosition(window.RacoonCollab.b64ToU8(p.anchorRel)),
            doc
          );
          if (absA && typeof absA.index === 'number') {
            anchorOffset = Math.max(0, Math.min(maxLen, absA.index));
          }
        } catch {}
      }
      const isRecent = now - Number(p.receivedAt || p.ts || 0) <= 8500;
      return { ...p, line, column, offset, anchorOffset, isRecent };
    });
  }

  function clearWebMonacoWidgets() {
    if (webMonaco.editor) {
      for (const w of webMonaco.peerWidgets.values()) {
        try { webMonaco.editor.removeContentWidget(w); } catch {}
      }
    }
    webMonaco.peerWidgets.clear();
  }

  function clearWebMonacoFlashes() {
    for (const f of webMonaco.activeFlashes) {
      clearTimeout(f.fadeTimer);
      clearTimeout(f.clearTimer);
      try { f.collection.clear(); } catch {}
    }
    webMonaco.activeFlashes.clear();
  }

  function flashWebMonacoInserts(ranges) {
    const editor = webMonaco.editor;
    const model = editor?.getModel();
    const monaco = webMonaco.api;
    if (!editor || !model || !monaco || !ranges || !ranges.length) return;

    const decs = ranges
      .filter((r) => r.length > 0)
      .map((r) => {
        const s = model.getPositionAt(Math.min(model.getValueLength(), r.offset));
        const e = model.getPositionAt(Math.min(model.getValueLength(), r.offset + r.length));
        return {
          range: new monaco.Range(s.lineNumber, s.column, e.lineNumber, e.column),
          options: {
            inlineClassName: 'rc-collab-flash',
            stickiness: monaco.editor.TrackedRangeStickiness.NeverGrowsWhenTypingAtEdges,
          },
        };
      });
    if (!decs.length) return;

    const collection = editor.createDecorationsCollection(decs);
    const entry = {
      collection,
      fadeTimer: setTimeout(() => {
        if (webMonaco.editor === editor) {
          const curRanges = collection.getRanges();
          collection.set(curRanges.map((range) => ({
            range,
            options: {
              inlineClassName: 'rc-collab-flash rc-collab-flash-fade',
              stickiness: monaco.editor.TrackedRangeStickiness.NeverGrowsWhenTypingAtEdges,
            },
          })));
        }
      }, 1900),
      clearTimer: setTimeout(() => {
        try { collection.clear(); } catch {}
        webMonaco.activeFlashes.delete(entry);
      }, 2800),
    };
    webMonaco.activeFlashes.add(entry);
  }

  function renderWebMonacoPeers() {
    const editor = webMonaco.editor;
    const model = editor?.getModel();
    const monaco = webMonaco.api;
    if (!editor || !model || !monaco || !webMonaco.peerDecorations) return;

    const views = resolveWebPeers();
    const decs = [];
    const activeIds = new Set();

    for (const v of views) {
      activeIds.add(v.peerId);
      const maxLine = model.getLineCount();
      const safeLine = Math.min(Math.max(1, v.line), maxLine);
      const maxCol = model.getLineMaxColumn(safeLine);
      const safeCol = Math.min(Math.max(1, v.column), maxCol);

      decs.push({
        range: new monaco.Range(safeLine, 1, safeLine, 1),
        options: {
          isWholeLine: true,
          className: 'rc-collab-line-tint',
          linesDecorationsClassName: 'rc-collab-line-bar',
        },
      });

      if (v.anchorOffset !== v.offset) {
        const sOff = Math.min(model.getValueLength(), Math.min(v.anchorOffset, v.offset));
        const eOff = Math.min(model.getValueLength(), Math.max(v.anchorOffset, v.offset));
        const sPos = model.getPositionAt(sOff);
        const ePos = model.getPositionAt(eOff);
        decs.push({
          range: new monaco.Range(sPos.lineNumber, sPos.column, ePos.lineNumber, ePos.column),
          options: { inlineClassName: 'rc-collab-sel-tint' },
        });
      }

      decs.push({
        range: new monaco.Range(safeLine, safeCol, safeLine, safeCol),
        options: {
          beforeContentClassName: 'rc-collab-caret',
          stickiness: monaco.editor.TrackedRangeStickiness.NeverGrowsWhenTypingAtEdges,
        },
      });

      // Sharp-edge (直角) editorial cursor flag identical to Desktop
      const prev = webMonaco.peerWidgets.get(v.peerId);
      if (prev) {
        try { editor.removeContentWidget(prev); } catch {}
        webMonaco.peerWidgets.delete(v.peerId);
      }
      if (v.isRecent || v.status === 'typing') {
        const node = document.createElement('div');
        node.className = 'rc-collab-cursor-tag' + (v.status === 'typing' ? ' is-typing' : '');
        node.style.setProperty('--rc-peer-color', v.color || '#34D399');
        const nameSpan = document.createElement('span');
        nameSpan.className = 'rc-ct-name';
        nameSpan.textContent = v.deviceName || _t('common.collaborator');
        node.appendChild(nameSpan);
        if (v.status === 'typing') {
          const stateSpan = document.createElement('span');
          stateSpan.className = 'rc-ct-state';
          stateSpan.textContent = _t('note.collabTyping');
          node.appendChild(stateSpan);
        }
        const widget = {
          getId: () => `rc.collab.peer.${v.peerId}`,
          getDomNode: () => node,
          getPosition: () => ({
            position: { lineNumber: safeLine, column: safeCol },
            preference: [
              monaco.editor.ContentWidgetPositionPreference.ABOVE,
              monaco.editor.ContentWidgetPositionPreference.BELOW,
            ],
          }),
          allowEditorOverflow: true,
        };
        editor.addContentWidget(widget);
        webMonaco.peerWidgets.set(v.peerId, widget);
      }
    }

    webMonaco.peerDecorations.set(decs);
    for (const [pid, w] of Array.from(webMonaco.peerWidgets.entries())) {
      if (!activeIds.has(pid)) {
        try { editor.removeContentWidget(w); } catch {}
        webMonaco.peerWidgets.delete(pid);
      }
    }
  }

  function renderWebCollabBar() {
    const bar = $('noteCollabBar');
    if (!bar) return;
    const peers = resolveWebPeers();
    if (peers.length === 0 && !webCollab.flashText) {
      bar.classList.add('hidden');
      bar.innerHTML = '';
      renderWebMonacoPeers();
      renderWebWysiwygPeers();
      return;
    }
    const pills = peers.map((p) => {
      const isTyping = p.status === 'typing';
      const col = escHtml(p.color || '#34D399');
      return `<button type="button" class="ncb-pill${isTyping ? ' is-typing' : ''}" style="--rc-peer-color:${col}" onclick="jumpWebCollabLine(${p.line}, ${Number(p.offset || 0)})">` +
        `<span class="ncb-sq" style="background:${col}"></span>` +
        `<span class="ncb-name">${escHtml(p.deviceName || _t('common.collaborator'))}</span>` +
        `<span class="ncb-line">L${p.line}</span>` +
        `<span class="ncb-meta">${escHtml(isTyping ? _t('note.collabTyping') : _t('note.collabViewing'))}</span>` +
      `</button>`;
    }).join('');
    const flashHtml = webCollab.flashText
      ? `<span id="ncbFlashBadge" class="ncb-flash">${escHtml(webCollab.flashText)}</span>`
      : '';
    bar.innerHTML = pills + flashHtml;
    bar.classList.remove('hidden');
    renderWebMonacoPeers();
    renderWebWysiwygPeers();
  }

  function showWebCollabFlash(line) {
    clearTimeout(webCollab.flashFadeTimer);
    clearTimeout(webCollab.flashClearTimer);
    webCollab.flashText = _t('note.collabFlashLine', { line: Math.max(1, line) });
    renderWebCollabBar();
    webCollab.flashFadeTimer = setTimeout(() => {
      const el = $('ncbFlashBadge');
      if (el) el.classList.add('fade');
    }, 1800);
    webCollab.flashClearTimer = setTimeout(() => {
      webCollab.flashText = '';
      renderWebCollabBar();
    }, 2650);
  }

  function broadcastWebCursor(status) {
    if (!webCollab.session || !webCollab.ready || !webCollab.yContent || !window.Y) return;
    webCollab.localStatus = status || (state.noteReadMode ? 'viewing' : 'typing');
    let line = 1;
    let column = 1;
    let cursorRel = '';
    let anchorRel = '';

    const model = webMonaco.editor?.getModel();
    const sel = webMonaco.editor?.getSelection();
    if (isWebWysiwygActive() && webWysiwyg.externalCursor) {
      const curText = webCollab.yContent.toString();
      const headOff = Math.max(0, Math.min(curText.length, Math.round(webWysiwyg.externalCursor.headOffset || 0)));
      const anchorOff = Math.max(0, Math.min(curText.length, Math.round(webWysiwyg.externalCursor.anchorOffset ?? headOff)));
      const lc = window.RacoonCollab.offsetToLineCol(curText, headOff);
      line = lc.line;
      column = lc.column;
      try {
        cursorRel = window.RacoonCollab.u8ToB64(
          window.Y.encodeRelativePosition(window.Y.createRelativePositionFromTypeIndex(webCollab.yContent, headOff))
        );
        anchorRel = window.RacoonCollab.u8ToB64(
          window.Y.encodeRelativePosition(window.Y.createRelativePositionFromTypeIndex(webCollab.yContent, anchorOff))
        );
      } catch {}
    } else if (model && sel) {
      const headPos = sel.getPosition();
      const anchorPos = sel.getStartPosition().equals(headPos)
        ? sel.getEndPosition()
        : sel.getStartPosition();
      line = headPos.lineNumber;
      column = headPos.column;
      const headOff = Math.min(webCollab.yContent.length, model.getOffsetAt(headPos));
      const anchorOff = Math.min(webCollab.yContent.length, model.getOffsetAt(anchorPos));
      try {
        cursorRel = window.RacoonCollab.u8ToB64(
          window.Y.encodeRelativePosition(window.Y.createRelativePositionFromTypeIndex(webCollab.yContent, headOff))
        );
        anchorRel = window.RacoonCollab.u8ToB64(
          window.Y.encodeRelativePosition(window.Y.createRelativePositionFromTypeIndex(webCollab.yContent, anchorOff))
        );
      } catch {}
    }

    webCollab.session.updateAwareness({
      status: webCollab.localStatus,
      line,
      column,
      cursorRel,
      anchorRel,
    });
  }

  function bindWebNoteCollabInputsOnce() {
    if (webCollab.listenersBound) return;
    webCollab.listenersBound = true;
    const ti = $('noteTitleInp');
    if (ti) {
      ti.addEventListener('input', () => {
        if (webCollab.applyingRemote) return;
        activeNoteEditGen += 1;
        if (state.activeNoteHash) {
          const curNote = state.notes.get(state.activeNoteHash);
          if (curNote) {
            if (curNote.__syncedTitle === undefined) {
              curNote.__syncedContent = curNote.content || '';
              curNote.__syncedTitle = curNote.title || _t('common.untitledNote');
            }
            curNote.title = ti.value.trim() || _t('common.untitledNote');
          }
        }
        scheduleWebAutoSave();
        if (!webCollab.ready || !webCollab.yTitle) return;
        webCollab.localDirty = true;
        window.RacoonCollab.applyStringDiffToYText(webCollab.yTitle, ti.value, 'local-web-title');
      });
    }
  }

  window.jumpWebCollabLine = function jumpWebCollabLine(line, offset) {
    const targetLine = Math.max(1, Number(line || 1));
    if (isWebWysiwygActive() && webWysiwyg.ctrl) {
      const md = webCollab.yContent ? webCollab.yContent.toString() : getActiveNoteContent();
      const targetOff =
        typeof offset === 'number' && !Number.isNaN(offset)
          ? offset
          : window.RacoonWysiwyg?.lineColToMdOffset?.(md, targetLine, 1) || 0;
      webWysiwyg.ctrl.revealOffset(targetOff, $('noteWysiwygHost'));
      return;
    }
    if (state.noteReadMode) setNoteMode('monaco');
    void ensureWebMonaco().then((ed) => {
      if (!ed) return;
      const model = ed.getModel();
      if (!model) return;
      const safe = Math.min(targetLine, model.getLineCount());
      ed.revealLineInCenter(safe, webMonaco.api?.editor.ScrollType.Smooth ?? 0);
      ed.focus();
    });
  };

  function stopWebNoteCollab() {
    clearTimeout(webCollab.flashFadeTimer);
    clearTimeout(webCollab.flashClearTimer);
    clearTimeout(webCollab.typingTimer);
    clearInterval(webCollab.labelRefreshTimer);
    webCollab.labelRefreshTimer = null;
    clearWebMonacoWidgets();
    clearWebMonacoFlashes();
    if (webMonaco.peerDecorations) webMonaco.peerDecorations.clear();
    if (webWysiwyg.ctrl) webWysiwyg.ctrl.setCollabPeers([], '');
    if (webCollab.session) {
      webCollab.session.destroy();
      webCollab.session = null;
    }
    webCollab.hash = '';
    webCollab.yContent = null;
    webCollab.yTitle = null;
    webCollab.ready = false;
    webCollab.localDirty = false;
    webCollab.peers = [];
    webCollab.flashText = '';
    renderWebCollabBar();
  }

  function startWebNoteCollab(note) {
    const contentLen = Math.max(Number(note?.__orig_bytes || 0), String(note?.content || '').length);
    if (
      !window.RacoonCollab ||
      !window.Y ||
      !state.authProof ||
      !state.collabKey ||
      !note?.hash ||
      note.__overflowPending ||
      contentLen > WEB_COLLAB_MAX_CHARS
    ) {
      stopWebNoteCollab();
      return;
    }
    if (webCollab.hash === note.hash && webCollab.session) {
      broadcastWebCursor(state.noteReadMode ? 'viewing' : 'typing');
      return;
    }
    stopWebNoteCollab();
    bindWebNoteCollabInputsOnce();

    const hash = note.hash;
    const initTitle = note.title || '';
    const initContent = note.content || '';
    const collabStartGen = activeNoteEditGen;
    const isPwa = Boolean(window.matchMedia?.('(display-mode: standalone)')?.matches || navigator.standalone);

    const session = window.RacoonCollab.createSession({
      roomId: `note:${hash}`,
      authProof: state.authProof,
      getCryptoKey: async () => state.collabKey,
      deviceName: getWebDeviceLabel(),
      deviceKind: isPwa ? 'pwa' : 'web',
      onSeedEmpty: (seedDoc) => {
        const curN = state.notes.get(hash);
        const liveContent = state.activeNoteHash === hash ? getActiveNoteContent() : (curN?.content ?? initContent);
        const liveTitle = state.activeNoteHash === hash && $('noteTitleInp')
          ? ($('noteTitleInp').value.trim() || curN?.title || initTitle)
          : (curN?.title ?? initTitle);
        const persistedYjs = String(curN?.yjs_state_b64 || '').trim();
        if (persistedYjs && window.Y && window.RacoonCollab) {
          try {
            window.Y.applyUpdate(seedDoc, window.RacoonCollab.b64ToU8(persistedYjs), 'seed-persisted');
            window.RacoonCollab.applyStringDiffToYText(seedDoc.getText('title'), liveTitle || '', 'seed-sync');
            window.RacoonCollab.applyStringDiffToYText(seedDoc.getText('content'), liveContent || '', 'seed-sync');
            return;
          } catch {}
        }
        if (liveTitle) seedDoc.getText('title').insert(0, liveTitle);
        if (liveContent) seedDoc.getText('content').insert(0, liveContent);
      },
      onReady: (doc, hasRemoteState) => {
        if (webCollab.hash !== hash) return;
        webCollab.ready = true;
        webCollab.yContent = doc.getText('content');
        webCollab.yTitle = doc.getText('title');

        webCollab.yContent.observe((ev) => {
          if (webCollab.hash !== hash || ev.transaction.origin === 'local-web') return;
          const nextText = webCollab.yContent.toString();
          const curNote = state.notes.get(hash);
          if (curNote) {
            curNote.content = nextText;
            curNote.desc = nextText.replace(/\s+/g, ' ').slice(0, 120);
            curNote.update_date = Date.now();
          }
          if (state.activeNoteHash !== hash) return;

          webMonaco.currentContent = nextText;
          const insertedRanges = [];
          const editor = webMonaco.editor;
          const model = editor?.getModel();
          const monaco = webMonaco.api;

          if (editor && model && monaco) {
            const edits = [];
            let oldOff = 0;
            let newOff = 0;
            for (const op of ev.delta) {
              if (typeof op.retain === 'number') {
                oldOff += op.retain;
                newOff += op.retain;
              } else if (typeof op.delete === 'number') {
                const s = model.getPositionAt(oldOff);
                const e = model.getPositionAt(oldOff + op.delete);
                edits.push({
                  range: new monaco.Range(s.lineNumber, s.column, e.lineNumber, e.column),
                  text: '',
                  forceMoveMarkers: true,
                });
                oldOff += op.delete;
              } else if (typeof op.insert === 'string') {
                const p = model.getPositionAt(oldOff);
                edits.push({
                  range: new monaco.Range(p.lineNumber, p.column, p.lineNumber, p.column),
                  text: op.insert,
                  forceMoveMarkers: true,
                });
                insertedRanges.push({ offset: newOff, length: op.insert.length });
                newOff += op.insert.length;
              }
            }
            if (edits.length > 0) {
              webCollab.applyingRemote = true;
              try {
                model.applyEdits(edits);
                if (model.getValue() !== nextText) {
                  model.applyEdits([{ range: model.getFullModelRange(), text: nextText, forceMoveMarkers: false }]);
                }
              } finally {
                webCollab.applyingRemote = false;
              }
              if (insertedRanges.length > 0) {
                flashWebMonacoInserts(insertedRanges);
              }
            }
          } else {
            let pos = 0;
            for (const op of ev.delta) {
              if (typeof op.retain === 'number') pos += op.retain;
              else if (typeof op.insert === 'string') {
                insertedRanges.push({ offset: pos, length: op.insert.length });
                pos += op.insert.length;
              }
            }
          }

          $('noteMetaLen').textContent = _t('note.charCount', { n: fmtCount(nextText.length) });
          $('noteMetaDate').textContent = _t('common.justNow');
          if (state.noteReadMode) {
            $('notePreviewBox').innerHTML = renderMarkdown(nextText);
            hydrateNoteImages($('notePreviewBox'));
          } else if (isWebWysiwygActive() && webWysiwyg.ctrl) {
            if (webWysiwyg.loadedHash === hash) {
              webWysiwyg.ctrl.applyRemoteMarkdown(nextText);
            } else {
              webWysiwyg.ctrl.setMarkdown(nextText);
              webWysiwyg.loadedHash = hash;
            }
          }
          if (insertedRanges.length > 0) {
            showWebCollabFlash(window.RacoonCollab.offsetToLineCol(nextText, insertedRanges[0].offset).line);
          } else {
            renderWebMonacoPeers();
            renderWebWysiwygPeers();
          }
        });

        webCollab.yTitle.observe((ev) => {
          if (webCollab.hash !== hash || ev.transaction.origin === 'local-web-title') return;
          const nextTitle = webCollab.yTitle.toString();
          const curNote = state.notes.get(hash);
          if (curNote && nextTitle) {
            curNote.title = nextTitle;
            curNote.update_date = Date.now();
          }
          if (state.activeNoteHash === hash && $('noteTitleInp') && $('noteTitleInp').value !== nextTitle) {
            webCollab.applyingRemote = true;
            try { $('noteTitleInp').value = nextTitle; } finally { webCollab.applyingRemote = false; }
          }
        });

        const userTypedDuringConnect = state.activeNoteHash === hash && activeNoteEditGen !== collabStartGen;
        if (userTypedDuringConnect) {
          // User already typed locally while WebSocket was handshaking (e.g. right after createNewNote on 5G).
          // NEVER revert the editor to stale remoteContent; reconcile live local edits into Yjs instead!
          const liveContent = getActiveNoteContent();
          const liveTitle = $('noteTitleInp')?.value?.trim() || state.notes.get(hash)?.title || '';
          if (webCollab.yContent.toString() !== liveContent) {
            if (window.RacoonWysiwyg?.applyMultiHunkDiffToYText) {
              window.RacoonWysiwyg.applyMultiHunkDiffToYText(webCollab.yContent, liveContent, 'local-web');
            } else if (window.RacoonCollab?.applyStringDiffToYText) {
              window.RacoonCollab.applyStringDiffToYText(webCollab.yContent, liveContent, 'local-web');
            }
            webCollab.localDirty = true;
          }
          if (liveTitle && webCollab.yTitle.toString() !== liveTitle) {
            window.RacoonCollab?.applyStringDiffToYText?.(webCollab.yTitle, liveTitle, 'local-web-title');
            webCollab.localDirty = true;
          }
        } else if (hasRemoteState) {
          const remoteContent = webCollab.yContent.toString();
          const remoteTitle = webCollab.yTitle.toString();
          if (remoteContent !== initContent) {
            const curNote = state.notes.get(hash);
            if (curNote) curNote.content = remoteContent;
            setActiveNoteContent(remoteContent, true);
            $('noteMetaLen').textContent = _t('note.charCount', { n: fmtCount(remoteContent.length) });
            if (state.noteReadMode) {
              $('notePreviewBox').innerHTML = renderMarkdown(remoteContent);
              hydrateNoteImages($('notePreviewBox'));
            }
          }
          if (remoteTitle && remoteTitle !== initTitle && state.activeNoteHash === hash) {
            webCollab.applyingRemote = true;
            try { $('noteTitleInp').value = remoteTitle; } finally { webCollab.applyingRemote = false; }
          }
        }
        broadcastWebCursor(state.noteReadMode ? 'viewing' : 'typing');
        renderWebCollabBar();
      },
      onPeersChange: (peers) => {
        if (webCollab.hash !== hash) return;
        webCollab.peers = peers;
        renderWebCollabBar();
      },
      onPersistDebounced: async () => {
        // Unified single persistence path: delegate to saveActiveNote(true) instead of firing a parallel
        // pushMutation with divergent Yjs/base_rev that caused self-conflicts and mid-typing rollbacks!
        if (webCollab.hash !== hash || !webCollab.localDirty) return;
        webCollab.localDirty = false;
        if (state.activeNoteHash === hash) {
          void saveActiveNote(true);
        }
      },
    });

    webCollab.hash = hash;
    webCollab.session = session;
    webCollab.labelRefreshTimer = setInterval(() => {
      if (webCollab.hash === hash && webCollab.peers.length > 0) {
        renderWebMonacoPeers();
        renderWebWysiwygPeers();
      }
    }, 3000);
    session.start();
  }

  async function loadActiveNoteIntoEditor() {
    const hash = state.activeNoteHash;
    let n = state.notes.get(hash);
    if (!n) return;
    $('noteArticleInner').classList.remove('hidden');
    $('noteEmptyState').classList.add('hidden');
    $('mobileBackBtn').style.display = window.innerWidth <= 780 ? 'inline-flex' : 'none';
    $('mNoteReadBtn')?.classList.toggle('active', state.noteReadMode);
    $('mNoteWysiwygBtn')?.classList.toggle('active', isWebWysiwygActive());
    $('mNoteEditBtn')?.classList.toggle('active', !state.noteReadMode && !isWebWysiwygActive());
    $('noteDetailModePill')?.style.setProperty('--nd-mode-pos', state.noteReadMode ? '0' : isWebWysiwygActive() ? '1' : '2');
    $('noteTitleInp').value = n.title || '';
    $('noteDiffBtn')?.classList.toggle('hidden', !isConflictNoteTitle(n.title));
    $('noteMetaDate').textContent = fmtDate(n.update_date) || _t('common.justNow');
    $('noteScroll').scrollTop = 0;
    $('noteReadProgress').style.transform = 'scaleX(0)';

    if (n.__overflowPending) {
      const estBytes = Number(n.__orig_bytes || 0);
      if (!state.noteReadMode && (estBytes === 0 || estBytes > WEB_WYSIWYG_MAX_CHARS)) {
        // Switch to fast Preview mode BEFORE downloading overflow blob from R2 so WYSIWYG/Monaco never freeze the main thread
        setNoteMode('read');
      }
      const sizeLabel = estBytes > 0 ? ` (${fmtByteHint(estBytes)})` : '';
      $('noteMetaLen').textContent = _t('note.r2Decrypting');
      $('notePreviewBox').innerHTML = `<div class="r-alert warn">${escHtml(_t('note.r2DecryptingBanner', { size: sizeLabel }))}</div>`;
      stopWebNoteCollab();
      setWebMonacoReadOnly(true);
      try {
        n = await resolveOverflowNote(n);
        if (state.activeNoteHash !== hash) return;
      } catch (err) {
        if (state.activeNoteHash !== hash) return;
        $('notePreviewBox').innerHTML = `<div class="r-alert err">${escHtml(err.message || _t('common.loadFailed'))}</div>`;
        setWebMonacoReadOnly(false);
        return;
      }
      setWebMonacoReadOnly(false);
    }

    const content = n.content || '';
    if (content.length > WEB_WYSIWYG_MAX_CHARS && isWebWysiwygActive()) {
      setNoteMode('read');
    } else if (content.length > WEB_MONACO_MOBILE_MAX_CHARS && !state.noteReadMode && isMobileView()) {
      setNoteMode('read');
    }
    $('noteTitleInp').value = n.title || '';
    renderActiveNoteTags();
    renderNoteUploadStrip();
    refreshNoteTocUi(content);
    setActiveNoteContent(content, false);
    $('noteMetaLen').textContent = _t('note.charCount', { n: fmtCount(content.length) });
    if (state.noteReadMode) {
      $('notePreviewBox').innerHTML = renderMarkdown(content);
      hydrateNoteImages($('notePreviewBox'));
    } else if (isWebWysiwygActive()) {
      void ensureWebWysiwyg().then((ctrl) => {
        if (ctrl && state.activeNoteHash === hash) {
          const latestContent = state.notes.get(hash)?.content ?? content;
          if (webWysiwyg.loadedHash !== hash && latestContent.length <= WEB_WYSIWYG_MAX_CHARS) {
            ctrl.setMarkdown(latestContent);
            webWysiwyg.loadedHash = hash;
          }
          renderWebWysiwygPeers();
        }
      });
    } else {
      void ensureWebMonaco().then((ed) => {
        if (ed && state.activeNoteHash === hash) {
          if (webMonaco.loadedHash !== hash) {
            const latestContent = state.notes.get(hash)?.content ?? content;
            setActiveNoteContent(latestContent, false);
          }
          ed.layout();
        }
      });
    }
    if (n.__draftUnsynced) {
      stopWebNoteCollab();
    } else {
      startWebNoteCollab(n);
    }
  }

  function discardUntouchedDraftNote(targetHash) {
    if (!targetHash) return false;
    const draft = state.notes.get(targetHash);
    if (!draft || !draft.__draftUnsynced) return false;
    const rawTitle = String(draft.title || '').trim();
    const rawContent = String(draft.content || '').trim();
    if ((!rawTitle || rawTitle === '无标题笔记' || rawTitle === '未命名笔记' || rawTitle === '無標題筆記' || rawTitle === 'Untitled Note' || rawTitle === _t('common.untitledNote')) && !rawContent) {
      state.notes.delete(targetHash);
      if (state.activeNoteHash === targetHash) {
        state.activeNoteHash = null;
      }
      updateCounts();
      renderNotes();
      return true;
    }
    return false;
  }

  window.selectNote = function selectNote(hash) {
    const prevHash = state.activeNoteHash;
    if (prevHash && prevHash !== hash) {
      flushWebAutoSave();
      discardUntouchedDraftNote(prevHash);
      webWysiwyg.loadedHash = null;
      webMonaco.loadedHash = null;
    }
    state.activeNoteHash = hash;
    $('notesGrid').classList.add('editing');
    $('appView')?.classList.add('in-note-detail');
    if (prevHash) {
      const prevEl = $('notesList').querySelector(`[data-note-hash="${CSS.escape(prevHash)}"]`);
      if (prevEl) prevEl.classList.remove('active');
    }
    const nextEl = $('notesList').querySelector(`[data-note-hash="${CSS.escape(hash)}"]`);
    if (nextEl) nextEl.classList.add('active');
    void loadActiveNoteIntoEditor();
  };

  let webAutoSaveTimer = null;
  let webAutoSaveDirty = false;
  let activeNoteEditGen = 0;
  let noteSaveInFlightHash = null;
  let noteSavePendingAfterFlight = false;

  function scheduleWebAutoSave() {
    if (!state.activeNoteHash) return;
    webAutoSaveDirty = true;
    clearTimeout(webAutoSaveTimer);
    webAutoSaveTimer = setTimeout(() => {
      webAutoSaveTimer = null;
      if (webAutoSaveDirty) {
        webAutoSaveDirty = false;
        void saveActiveNote(true);
      }
    }, 750);
  }

  function flushWebAutoSave() {
    clearTimeout(webAutoSaveTimer);
    webAutoSaveTimer = null;
    if (webWysiwyg.ctrl && webWysiwyg.loadedHash === state.activeNoteHash) {
      const flushed = webWysiwyg.ctrl.flush();
      if (typeof flushed === 'string') {
        handleWebWysiwygLocalChange(flushed);
      }
    }
    if (webAutoSaveDirty) {
      webAutoSaveDirty = false;
      void saveActiveNote(true);
    }
  }

  window.closeMobileNote = function closeMobileNote() {
    const closingHash = state.activeNoteHash;
    flushWebAutoSave();
    discardUntouchedDraftNote(closingHash);
    webWysiwyg.loadedHash = null;
    webMonaco.loadedHash = null;
    if (webWysiwyg.ctrl) {
      try { webWysiwyg.ctrl.setMarkdown(''); } catch {}
    }
    if (document.activeElement && typeof document.activeElement.blur === 'function') {
      document.activeElement.blur();
    }
    document.documentElement.classList.remove('is-kbd-open');
    document.documentElement.style.removeProperty('--kbd-inset');
    document.documentElement.style.removeProperty('--vvh');
    document.documentElement.style.removeProperty('--vv-top');
    if (window.scrollX !== 0 || window.scrollY !== 0) window.scrollTo(0, 0);
    stopWebNoteCollab();
    if (noteImgObserver) { noteImgObserver.disconnect(); noteImgObserver = null; }
    noteImgVisibleSet.clear();
    noteImgQueue = [];
    $('notesGrid').classList.remove('editing');
    $('appView')?.classList.remove('in-note-detail');
  };

  window.createNewNote = function createNewNote() {
    const prevHash = state.activeNoteHash;
    flushWebAutoSave();
    discardUntouchedDraftNote(prevHash);
    const hash = crypto.randomUUID();
    const now = Date.now();
    const note = {
      hash, title: _t('common.untitledNote'), content: '', desc: '',
      thumb_url: null, thumb_hash: null, unread: 0, is_delete: false,
      create_date: now, update_date: now, last_visit_date: now,
      __syncedContent: '', __syncedTitle: _t('common.untitledNote'), __draftUnsynced: true,
    };
    state.notes.set(hash, note);
    state.activeNoteHash = hash;
    $('notesGrid').classList.add('editing');
    $('appView')?.classList.add('in-note-detail');
    setNoteMode(false);
    updateCounts();
    renderNotes();
    void loadActiveNoteIntoEditor();
    $('noteTitleInp').value = '';
    $('noteTitleInp').focus();
    // Defer D1 push & note:_index broadcast until user actually types a title or content
    // so backing out of an empty draft never pollutes Desktop or Trash with blank untitled notes.
  };

  window.saveActiveNote = async function saveActiveNote(silent = false) {
    if (!state.activeNoteHash) return;
    const old = state.notes.get(state.activeNoteHash);
    if (!old || old.__overflowPending) return;
    const targetHash = old.hash;
    // Coalesce overlapping saves for the same note into a single strict serial chain
    if (noteSaveInFlightHash === targetHash) {
      noteSavePendingAfterFlight = true;
      return;
    }
    clearTimeout(webAutoSaveTimer);
    webAutoSaveTimer = null;
    webAutoSaveDirty = false;
    const startGen = activeNoteEditGen;
    const now = Date.now();
    const untitled = _t('common.untitledNote');
    const title = $('noteTitleInp').value.trim() || untitled;
    const content = getActiveNoteContent();
    const wasUnsyncedDraft = Boolean(old.__draftUnsynced);
    if (wasUnsyncedDraft && silent && title === untitled && !content.trim()) {
      return;
    }
    const prevSyncedTitle = old.__syncedTitle !== undefined ? old.__syncedTitle : (old.title || untitled);
    const prevSyncedContent = old.__syncedContent !== undefined ? old.__syncedContent : (old.content || '');
    if (!wasUnsyncedDraft && silent && title === prevSyncedTitle && content === prevSyncedContent) {
      return;
    }
    const desc = content.slice(0, 600).replace(/\s+/g, ' ').slice(0, 120);
    const activeCollabYjs = (webCollab.hash === targetHash && webCollab.ready && webCollab.session)
      ? (window.RacoonCollab?.exportDocStateB64?.(webCollab.session.doc) || '')
      : '';
    const yjs_state_b64 = activeCollabYjs || (
      content.length > WEB_COLLAB_MAX_CHARS
        ? (old.yjs_state_b64 || '')
        : (window.RacoonCollab?.advanceOfflineNoteYjsState?.(
            old.yjs_state_b64 || '',
            prevSyncedTitle,
            prevSyncedContent,
            title,
            content
          ) || '')
    );
    const nextThumbHash = extractFirstNoteImageHash(content);
    const { __syncedContent: _dropSC, __syncedTitle: _dropST, __draftUnsynced: _dropDraft, ...cleanOld } = old;
    const updated = {
      ...cleanOld,
      title,
      content,
      desc,
      thumb_hash: nextThumbHash,
      update_date: now,
      is_delete: false,
      ...(yjs_state_b64 ? { yjs_state_b64 } : {}),
    };
    const prePushYjs = old.yjs_state_b64;
    noteSaveInFlightHash = targetHash;
    if ($('noteSaveBtn')) $('noteSaveBtn').disabled = true;
    try {
      await pushMutation('note', updated.hash, updated, false, { editGen: startGen });
      const liveNote = state.notes.get(targetHash);
      const userEditedDuringFlight = state.activeNoteHash === targetHash && activeNoteEditGen !== startGen;
      if (userEditedDuringFlight && liveNote) {
        // User continued typing while this network push was in flight:
        // NEVER overwrite liveNote.content/title with the older pushed snapshot!
        liveNote.__syncedContent = updated.content;
        liveNote.__syncedTitle = updated.title;
        delete liveNote.__draftUnsynced;
        liveNote.update_date = updated.update_date;
        liveNote.thumb_hash = updated.thumb_hash;
        if (updated.yjs_state_b64 && liveNote.yjs_state_b64 === prePushYjs) {
          liveNote.yjs_state_b64 = updated.yjs_state_b64;
        }
      } else {
        state.notes.set(updated.hash, updated);
      }
      if (wasUnsyncedDraft && state.activeNoteHash === targetHash) {
        startWebNoteCollab(state.notes.get(targetHash) || updated);
      }
      publishWebNoteIndex({
        hash: updated.hash, op: 'upsert', title: updated.title, desc: updated.desc,
        create_date: updated.create_date || now, update_date: updated.update_date, is_delete: false, ts: updated.update_date,
      });
      if (state.activeNoteHash === targetHash) {
        $('noteMetaDate').textContent = fmtDate(updated.update_date);
        if (!userEditedDuringFlight) {
          $('noteMetaLen').textContent = _t('note.charCount', { n: fmtCount(updated.content.length) });
          if (state.noteReadMode) {
            $('notePreviewBox').innerHTML = renderMarkdown(updated.content);
            hydrateNoteImages($('notePreviewBox'));
          }
        }
      }
      renderNotes();
      if (!silent) showToast(_t('note.savedToast'));
    } catch (err) {
      if (!silent) showToast(err.message || _t('common.saveFailed'));
    } finally {
      if (noteSaveInFlightHash === targetHash) noteSaveInFlightHash = null;
      if ($('noteSaveBtn')) $('noteSaveBtn').disabled = false;
      if (state.activeNoteHash === targetHash && (noteSavePendingAfterFlight || activeNoteEditGen !== startGen)) {
        noteSavePendingAfterFlight = false;
        scheduleWebAutoSave();
      } else {
        noteSavePendingAfterFlight = false;
      }
    }
  };

  window.confirmDeleteNote = function confirmDeleteNote() {
    if (!state.activeNoteHash) return;
    const n = state.notes.get(state.activeNoteHash);
    if (isMobileView()) {
      openActionSheet(
        _t('note.trashConfirmTitle'),
        _t('note.trashConfirmMobile', { title: n?.title || _t('common.untitledNote') }),
        [{ label: _t('note.moveToTrash'), danger: true, onclick: 'deleteActiveNote()' }]
      );
      return;
    }
    openModal(`
      <div class="modal-title">${escHtml(_t('note.trashConfirmTitle'))}</div>
      <div style="font-size:13px;color:var(--muted);line-height:1.6;">
        ${escHtml(_t('note.trashConfirmDesktopPrefix'))}<strong style="color:#F1F5F9;">${escHtml(n?.title || _t('common.untitledNote'))}</strong>${escHtml(_t('note.trashConfirmDesktopSuffix'))}
      </div>
      <div class="modal-foot">
        <button class="r-btn" onclick="closeModal()">${escHtml(_t('common.cancel'))}</button>
        <button class="r-btn danger" onclick="deleteActiveNote()">${escHtml(_t('note.moveToTrash'))}</button>
      </div>
    `);
  };

  window.deleteActiveNote = async function deleteActiveNote() {
    if (!state.activeNoteHash) return;
    const h = state.activeNoteHash;
    const old = state.notes.get(h);
    const now = Date.now();
    closeModal();
    try {
      stopWebNoteCollab();
      if (old?.__draftUnsynced) {
        state.notes.delete(h);
        state.activeNoteHash = null;
        $('notesGrid').classList.remove('editing');
        $('appView')?.classList.remove('in-note-detail');
        $('noteArticleInner')?.classList.add('hidden');
        $('noteEmptyState')?.classList.remove('hidden');
        updateCounts();
        renderNotes();
        showToast(_t('note.discardedDraft'));
        return;
      }
      const { __syncedContent: _ds1, __syncedTitle: _ds2, __draftUnsynced: _ds3, ...cleanTrashOld } =
        old || { hash: h, title: _t('common.untitledNote'), content: '', desc: '', create_date: now };
      const trashed = {
        ...cleanTrashOld,
        is_delete: true,
        update_date: now,
      };
      // Real-time broadcast to Desktop Trash (~100ms) + persist soft-delete to D1
      publishWebNoteIndex({
        hash: h, op: 'trash', title: trashed.title, update_date: now, is_delete: true, ts: now,
      });
      await pushMutation('note', h, trashed, false);
      state.notes.delete(h);
      state.trashedNotes.set(h, trashed);
      state.activeNoteHash = null;
      $('notesGrid').classList.remove('editing');
      $('appView')?.classList.remove('in-note-detail');
      $('noteArticleInner')?.classList.add('hidden');
      $('noteEmptyState')?.classList.remove('hidden');
      updateCounts();
      renderNotes();
      showToast(_t('note.trashedToast'));
    } catch (err) { showToast(err.message || _t('common.deleteFailed')); }
  };

  const vaultRevealTimers = new Map();
  const isMobileView = () => window.innerWidth <= 780;

  // Re-distribute layouts cleanly on viewport resize
  let resizeRaf = 0;
  window.addEventListener('resize', () => {
    clearTimeout(resizeRaf);
    resizeRaf = setTimeout(() => {
      if (!state.authProof) return;
      resetAllMobilePanes(state.activeTab);
      if (state.activeTab === 'notes') renderNotes();
      else if (state.activeTab === 'bookmarks') renderBookmarks();
      else if (state.activeTab === 'vault') renderVault();
      else if (state.activeTab === 'quota') renderQuota();
    }, 160);
  });

  let appendMoreVault = () => false;
  let updateLiveTotps = () => {};

  // ==================== QUOTA SHIELD (Bespoke Dual-Handle Ruler + Custom Switch) ====================
  window.refreshQuota = async function refreshQuota() {
    try {
      state.quota = await apiFetch('/api/quota');
      state.quotaDraft = {
        warn: state.quota.policy?.warn_pct ?? 20,
        stop: state.quota.policy?.stop_pct ?? 60,
        hard: Boolean(state.quota.policy?.hard_stop ?? true),
      };
      const badge = $('cntQuota');
      badge.textContent = `${Math.round(state.quota.max_pct || 0)}%`;
      badge.className = 'rail-badge' + (state.quota.stop_loss_active ? ' stop' : state.quota.warn_active ? ' warn' : '');
      updateStopLossBanner();
      renderQuota();
    } catch (err) {
      if (isMobileView() || isOfflinePushError(err)) {
        renderQuota();
      } else {
        $('quotaScroll').innerHTML = `<div class="quota-inner"><div class="r-alert err">${escHtml(err.message || _t('quota.fetchFailed'))}</div></div>`;
      }
    }
  };

  function quotaMetricLabel(m) {
    if (!m) return '';
    if (m.key) {
      const k = `quota.metric.${m.key}`;
      const tr = _t(k);
      if (tr !== k) return tr;
    }
    return m.label || '';
  }

  function updateStopLossBanner() {
    const q = state.quota;
    if (q && q.stop_loss_active) {
      const top = q.tripped_metrics?.[0];
      $('stopBannerText').textContent = _t('quota.stopBanner', { top: top ? `${quotaMetricLabel(top)} ${top.pct}%` : '', stop: q.policy.stop_pct });
      $('stopBanner').classList.remove('hidden');
      $('railLiveDot').classList.add('stopped');
    } else {
      $('stopBanner').classList.add('hidden');
      $('railLiveDot').classList.remove('stopped');
    }
  }

  function renderQuota() {
    const q = state.quota || {
      offlineFallback: true,
      stop_loss_active: false,
      warn_active: false,
      metrics: [],
      day_utc: _t('nav.offline'),
      record_count: state.cacheStats.count || 0,
      asset_count: state.cacheStats.blobs || 0,
      policy: { warn_pct: 20, stop_pct: 60 },
    };
    if (q.offlineFallback && !isMobileView()) return;
    const d = state.quotaDraft;
    const curLangMode = window.RacoonI18n ? window.RacoonI18n.getMode() : 'system';
    const periodMap = { daily: _t('quota.periodDaily'), monthly: _t('quota.periodMonthly'), total: _t('quota.periodTotal') };
    const statusCls = q.stop_loss_active ? 'stopped' : q.warn_active ? 'warn' : 'ok';
    const statusTxt = q.offlineFallback ? _t('quota.statusOffline') : (q.stop_loss_active ? _t('quota.statusStop') : q.warn_active ? _t('quota.statusWarn') : _t('quota.statusOk'));
    const faceIco = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M7 3H5a2 2 0 0 0-2 2v2M17 3h2a2 2 0 0 1 2 2v2M7 21H5a2 2 0 0 1-2-2v-2M17 21h2a2 2 0 0 0 2-2v-2"/><path d="M9 9.5v1.5M15 9.5v1.5M12 9.5v3.2a.8.8 0 0 1-.8.8h-.5M9.2 15.6c.8.8 1.8 1.2 2.8 1.2s2-.4 2.8-1.2"/></svg>`;

    const localPkSet = new Set(getLocalPasskeyIds());
    const currentDeviceIconHtml = `<span class="pk-cur-ico" title="${escHtml(_t('quota.currentBrowser'))}" aria-label="${escHtml(_t('quota.currentBrowser'))}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg></span>`;

    // Pure C-side Native iOS Settings Inset Grouped Layout on Mobile (<= 780px)
    if (isMobileView()) {
      const pkRowsMobile = (state.passkeys || []).map((pk) => {
        const isCurrent = localPkSet.has(pk.cred_id);
        const devMeta = getPasskeyDeviceMeta(pk.label);
        const titleTxt = formatPasskeyDisplayTitle(pk.label);
        const icoCls = `ios-pk-ico${devMeta.kind === 'phone' ? ' is-phone' : devMeta.kind === 'tablet' ? ' is-tablet' : ''}${isCurrent ? ' is-current' : ''}`;
        return `
        <div class="ios-row ios-pk-row">
          <div class="${icoCls}" title="${escHtml(pk.label || titleTxt)}">${devMeta.icon}</div>
          <div class="ios-row-main ios-pk-main">
            <div class="ios-row-title ios-pk-head"><span class="ios-pk-name">${escHtml(titleTxt)}</span>${isCurrent ? currentDeviceIconHtml : ''}</div>
            <div class="ios-pk-id mono">ID ${escHtml(shortCredId(pk.cred_id))}</div>
            <div class="ios-pk-time mono">${escHtml(_t('quota.lastUsed', { date: fmtDate(pk.last_used_at) }))}</div>
          </div>
          <button type="button" class="ios-text-danger" style="flex-shrink:0;white-space:nowrap;" onclick="revokePasskeyById('${escJsAttr(pk.cred_id)}')">${escHtml(_t('common.revoke'))}</button>
        </div>`;
      }).join('');

      const metricRowsMobile = q.offlineFallback
        ? `<div class="ios-row"><div class="ios-row-main"><div class="ios-row-title" style="color:#8E8E93;font-size:13.5px;">${escHtml(_t('quota.offlineQuotaRow'))}</div></div></div>`
        : (q.metrics || []).map((m) => {
        const usedStr = m.unit === 'bytes' ? fmtBytes(m.used) : fmtCount(m.used);
        const limStr = m.unit === 'bytes' ? fmtBytes(m.limit) : fmtCount(m.limit);
        const pctW = m.used > 0 ? Math.max(m.pct, 1.5) : 0;
        return `
          <div class="ios-quota-row">
            <div class="ios-qr-top">
              <div><span class="ios-qr-name">${escHtml(quotaMetricLabel(m))}</span><span class="ios-qr-period">${escHtml(periodMap[m.period] || '')}</span></div>
              <div class="ios-qr-nums mono"><span>${usedStr} / ${limStr}</span><span class="ios-qr-pct ${m.status}">${m.pct}%</span></div>
            </div>
            <div class="ios-qr-track"><div class="ios-qr-fill ${m.status}" style="width:${pctW}%"></div></div>
          </div>`;
      }).join('');

      $('quotaScroll').innerHTML = `
        <div class="ios-settings">
          <div class="ios-sec-head"><span>${escHtml(_t('lang.section'))}</span></div>
          <div class="ios-group">
            <div class="ios-seg-wrap">
              <div class="ios-seg is-4col">
                <button type="button" class="ios-seg-btn ${curLangMode === 'system' ? 'active' : ''}" onclick="setPwaLanguage('system')">${escHtml(_t('lang.systemShort'))}</button>
                <button type="button" class="ios-seg-btn ${curLangMode === 'zh-CN' ? 'active' : ''}" onclick="setPwaLanguage('zh-CN')">${escHtml(_t('lang.zhCNShort'))}</button>
                <button type="button" class="ios-seg-btn ${curLangMode === 'zh-TW' ? 'active' : ''}" onclick="setPwaLanguage('zh-TW')">${escHtml(_t('lang.zhTWShort'))}</button>
                <button type="button" class="ios-seg-btn ${curLangMode === 'en' ? 'active' : ''}" onclick="setPwaLanguage('en')">${escHtml(_t('lang.enShort'))}</button>
              </div>
            </div>
          </div>
          <div class="ios-sec-foot">${escHtml(_t('lang.desc'))}</div>

          <div class="ios-sec-head"><span>${escHtml(_t('quota.secPwaConn'))}</span></div>
          <div class="ios-group">
            <button type="button" class="ios-row" onclick="openOnlineClientsSheet()">
              <div class="ios-row-main"><div class="ios-row-title">${escHtml(_t('quota.rowOnline'))}</div></div>
              <div class="ios-row-val" style="display:inline-flex;align-items:center;gap:7px;">
                <span id="settingsOnlineDot" class="online-dot ${state.cloudOnline === 'syncing' ? 'syncing' : state.cloudOnline === 'offline' ? 'offline' : ''}" aria-hidden="true"></span>
                <span id="settingsOnlineVal" class="mono">${escHtml(state.cloudOnline === 'offline' ? _t('nav.offline') : state.cloudOnline === 'syncing' ? _t('nav.syncing') : state.onlineClients.length > 0 ? _t('nav.onlineDevices', { n: state.onlineClients.length }) : _t('nav.onlineRev', { rev: state.latestRev }))}</span>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="width:14px;height:14px;color:#48484A;"><path d="m9 6 6 6-6 6"/></svg>
              </div>
            </button>
            <div class="ios-row">
              <div class="ios-row-main"><div class="ios-row-title">${escHtml(_t('quota.rowMtls'))}</div></div>
              <div class="ios-row-val" style="color:${state.selfClient?.mtls_verified ? '#30D158' : '#8E8E93'};">
                ${state.selfClient?.mtls_verified ? escHtml(_t('quota.mtlsVerified', { name: state.selfClient.cert_cn || state.selfClient.name })) : escHtml(_t('quota.mtlsUnverified'))}
              </div>
            </div>
            <div class="ios-row">
              <div class="ios-row-main"><div class="ios-row-title">${escHtml(_t('quota.rowNavStyle'))}</div></div>
              <div class="ios-seg is-2col">
                <button type="button" class="ios-seg-btn ${mobileWheelState.style !== 'capsule' ? 'active' : ''}" onclick="setMobileNavStyle('wheel')">${escHtml(_t('quota.navWheel'))}</button>
                <button type="button" class="ios-seg-btn ${mobileWheelState.style === 'capsule' ? 'active' : ''}" onclick="setMobileNavStyle('capsule')">${escHtml(_t('quota.navCapsule'))}</button>
              </div>
            </div>
            ${isStandalonePwa()
              ? `<div class="ios-row"><div class="ios-row-main"><div class="ios-row-title">${escHtml(_t('quota.rowStandalone'))}</div></div><div class="ios-row-val" style="color:#30D158;">${escHtml(_t('quota.enabledCheck'))}</div></div>`
              : `<button type="button" class="ios-act-row" onclick="openPwaInstallGuide()">${escHtml(_t('quota.addToHomeBtn'))}</button>`}
          </div>
          <div class="ios-sec-foot">${escHtml(isStandalonePwa() ? _t('quota.footStandalone') : _t('quota.footBrowser'))}</div>

          <div class="ios-sec-head"><span>${escHtml(_t('quota.secPasskey'))}</span></div>
          <div class="ios-group">
            ${pkRowsMobile}
            ${state.platformBiometricAvailable === false
              ? `<div class="ios-row"><div class="ios-row-main"><div class="ios-row-title" style="color:var(--ios-muted);">${escHtml(_t('quota.noBioHw'))}</div></div></div>`
              : `<button id="enrollPkBtn" type="button" class="ios-act-row" onclick="enrollPasskey()">${escHtml(_t('auth.enrollBtnMobile'))}</button>`}
          </div>
          <div class="ios-sec-foot">${escHtml(_t('quota.footPasskey', { ver: state.serverVersion }))}</div>

          <div class="ios-sec-head"><span>${escHtml(_t('quota.secCache'))}</span></div>
          <div class="ios-group">
            <button type="button" class="ios-row" onclick="toggleCipherCache()">
              <div class="ios-row-main"><div class="ios-row-title">${escHtml(_t('quota.rowCacheToggle'))}</div></div>
              <span class="pill-switch ${state.cacheEnabled ? 'on' : ''}"><span class="pill-knob"></span></span>
            </button>
            <div class="ios-row">
              <div class="ios-row-main"><div class="ios-row-title">${escHtml(_t('quota.rowCacheCur'))}</div></div>
              <div class="ios-row-val mono">${escHtml(_t('quota.cacheVal', { cnt: fmtCount(state.cacheStats.count), bytes: fmtBytes(state.cacheStats.bytes) }))}</div>
            </div>
            <div class="ios-row">
              <div class="ios-row-main"><div class="ios-row-title">${escHtml(_t('quota.rowCursor'))}</div></div>
              <div class="ios-row-val mono">#${state.cacheStats.rev}</div>
            </div>
            <div class="ios-row">
              <div class="ios-row-main"><div class="ios-row-title">${escHtml(_t('quota.rowOutbox'))}</div></div>
              <div class="ios-row-val mono" style="${state.outboxCount > 0 ? 'color:#FBBF24;font-weight:600;' : ''}">${escHtml(state.outboxCount > 0 ? _t('quota.outboxPending', { n: state.outboxCount }) : _t('quota.outboxSynced'))}</div>
            </div>
            ${state.outboxCount > 0 ? `<button type="button" class="ios-act-row" onclick="retryOfflineOutboxNow()">${escHtml(_t('quota.retryOutboxBtn', { n: state.outboxCount }))}</button>` : ''}
            <button type="button" class="ios-act-row" onclick="rebuildCipherCacheNow()">${escHtml(_t('quota.rebuildCache'))}</button>
            <button type="button" class="ios-act-row danger" onclick="clearCipherCacheNow()">${escHtml(_t('quota.clearCache'))}</button>
          </div>
          <div class="ios-sec-foot">${escHtml(_t('quota.footCache'))}</div>

          <div class="ios-sec-head">
            <span>${escHtml(_t('quota.secCfFree'))}</span>
            <button type="button" class="ios-sec-link" onclick="refreshQuota()">${escHtml(_t('common.refresh'))}</button>
          </div>
          <div class="ios-group">
            ${metricRowsMobile}
          </div>
          <div class="ios-sec-foot">${escHtml(_t('quota.footCf', { status: statusTxt, day: q.day_utc, records: q.record_count, assets: q.asset_count }))}</div>

          <div class="ios-sec-head"><span>${escHtml(_t('quota.secStopLoss'))}</span></div>
          <div class="ios-group">
            <div class="ios-seg-wrap">
              <div class="ios-seg">
                <button type="button" class="ios-seg-btn ${d.warn === 10 && d.stop === 20 ? 'active' : ''}" onclick="applyQuotaPreset(10, 20)">${escHtml(_t('quota.presetStrict'))}</button>
                <button type="button" class="ios-seg-btn ${d.warn === 20 && d.stop === 60 ? 'active' : ''}" onclick="applyQuotaPreset(20, 60)">${escHtml(_t('quota.presetBalanced'))}</button>
                <button type="button" class="ios-seg-btn ${d.warn === 50 && d.stop === 80 ? 'active' : ''}" onclick="applyQuotaPreset(50, 80)">${escHtml(_t('quota.presetRelaxed'))}</button>
              </div>
            </div>
            <div class="ios-row">
              <div class="ios-row-main"><div class="ios-row-title">${escHtml(_t('quota.warnLine'))}</div></div>
              <div class="ios-step-pair">
                <button type="button" class="ios-step-btn" onclick="nudgeQuota('warn', -5)">−</button>
                <span id="stepWarnVal" class="ios-step-val mono warn">${d.warn}%</span>
                <button type="button" class="ios-step-btn" onclick="nudgeQuota('warn', 5)">+</button>
              </div>
            </div>
            <div class="ios-row">
              <div class="ios-row-main"><div class="ios-row-title">${escHtml(_t('quota.stopLine'))}</div></div>
              <div class="ios-step-pair">
                <button type="button" class="ios-step-btn" onclick="nudgeQuota('stop', -5)">−</button>
                <span id="stepStopVal" class="ios-step-val mono stop">${d.stop}%</span>
                <button type="button" class="ios-step-btn" onclick="nudgeQuota('stop', 5)">+</button>
              </div>
            </div>
            <button type="button" class="ios-row" onclick="toggleHardStopWeb()">
              <div class="ios-row-main"><div class="ios-row-title">${escHtml(_t('quota.hardStop'))}</div></div>
              <span id="hardStopSwitch" class="pill-switch ${d.hard ? 'on' : ''}"><span class="pill-knob"></span></span>
            </button>
            <button id="saveQuotaBtn" type="button" class="ios-act-row center" onclick="saveQuotaPolicyWeb()">${escHtml(_t('quota.savePolicy'))}</button>
          </div>
          <div class="ios-sec-foot">${escHtml(_t('quota.footStopLoss'))}</div>

          <div class="ios-sec-head"><span>${escHtml(_t('quota.secAccount'))}</span></div>
          <div class="ios-group">
            <button type="button" class="ios-act-row center danger" onclick="confirmLogoutMobile()">${escHtml(_t('quota.logout'))}</button>
          </div>
          <div class="ios-sec-foot">${escHtml(_t('quota.footLogout'))}</div>
        </div>`;
      return;
    }

    const desktopPeriodMap = { daily: _t('quota.periodDailyReset'), monthly: _t('quota.periodMonthlyReset'), total: _t('quota.periodTotalCap') };
    const pkRows = (state.passkeys || []).length
      ? `<div class="pk-list">${state.passkeys.map((pk) => {
          const isCurrent = localPkSet.has(pk.cred_id);
          const devMeta = getPasskeyDeviceMeta(pk.label);
          const titleTxt = formatPasskeyDisplayTitle(pk.label);
          const icoCls = `pk-ico${devMeta.kind === 'phone' ? ' is-phone' : devMeta.kind === 'tablet' ? ' is-tablet' : ''}${isCurrent ? ' is-current' : ''}`;
          return `
          <div class="pk-item">
            <div class="pk-info">
              <div class="${icoCls}" title="${escHtml(pk.label || titleTxt)}">${devMeta.icon}</div>
              <div style="min-width:0;display:flex;flex-direction:column;gap:2px;">
                <div class="pk-name" style="display:flex;align-items:center;gap:6px;min-width:0;"><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escHtml(titleTxt)}</span>${isCurrent ? currentDeviceIconHtml : ''}</div>
                <div class="pk-meta mono" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">ID ${escHtml(shortCredId(pk.cred_id))}</div>
                <div class="pk-meta mono" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;opacity:.82;">${escHtml(_t('quota.lastUsedBound', { last: fmtDate(pk.last_used_at), created: fmtDate(pk.created_at) }))}</div>
              </div>
            </div>
            <button class="r-btn sm danger" style="flex-shrink:0;" onclick="revokePasskeyById('${escJsAttr(pk.cred_id)}')">${escHtml(_t('common.revoke'))}</button>
          </div>`;
        }).join('')}</div>`
      : `<div style="font-size:12.2px;color:rgba(148,163,184,.72);padding:4px 0;">${escHtml(state.platformBiometricAvailable === false ? _t('quota.desktopNoBioDesc') : _t('quota.desktopNoPkDesc'))}</div>`;

    $('quotaScroll').innerHTML = `
      <div class="quota-inner">
        <div class="q-panel">
          <div class="q-panel-head" style="align-items:center;">
            <div>
              <div class="q-panel-title"><span>${escHtml(_t('lang.title'))}</span></div>
              <div class="q-panel-sub">${escHtml(_t('lang.desc'))}</div>
            </div>
            <div class="q-lang-seg" role="group" aria-label="${escHtml(_t('lang.aria'))}">
              <button type="button" class="q-lang-btn ${curLangMode === 'system' ? 'active' : ''}" onclick="setPwaLanguage('system')">${escHtml(_t('lang.system'))}</button>
              <button type="button" class="q-lang-btn ${curLangMode === 'zh-CN' ? 'active' : ''}" onclick="setPwaLanguage('zh-CN')">${escHtml(_t('lang.zhCN'))}</button>
              <button type="button" class="q-lang-btn ${curLangMode === 'zh-TW' ? 'active' : ''}" onclick="setPwaLanguage('zh-TW')">${escHtml(_t('lang.zhTW'))}</button>
              <button type="button" class="q-lang-btn ${curLangMode === 'en' ? 'active' : ''}" onclick="setPwaLanguage('en')">${escHtml(_t('lang.en'))}</button>
            </div>
          </div>
        </div>

        <div class="q-panel">
          <div class="q-panel-head">
            <div>
              <div class="q-panel-title">
                <span>${escHtml(_t('quota.desktopBioTitle'))}</span>
                <span class="status-pill-tag ok">${escHtml(_t('quota.desktopHardened', { ver: state.serverVersion }))}</span>
              </div>
              <div class="q-panel-sub">${escHtml(_t('quota.desktopBioSub'))}</div>
            </div>
            ${state.platformBiometricAvailable === false
              ? `<span class="status-pill-tag" style="color:rgba(148,163,184,.85);border-color:rgba(148,163,184,.22);background:rgba(148,163,184,.08);">${escHtml(_t('quota.desktopNoBioTag'))}</span>`
              : `<button id="enrollPkBtn" class="r-btn primary sm" onclick="enrollPasskey()">${escHtml(_t('auth.enrollBtnDesktop'))}</button>`}
          </div>

          <div class="sec-badges">
            <span class="sec-badge">${escHtml(_t('quota.badgeStealth'))}</span>
            <span class="sec-badge">${escHtml(_t('quota.badgeKeyslot'))}</span>
            <span class="sec-badge">${escHtml(_t('quota.badgeLockout'))}</span>
            <span class="sec-badge">${escHtml(_t('quota.badgeCsp'))}</span>
          </div>

          ${pkRows}

          <div class="cache-bar">
            <div class="cache-bar-top">
              <button type="button" class="switch-row" style="min-width:0;" onclick="toggleCipherCache()">
                <span class="pill-switch ${state.cacheEnabled ? 'on' : ''}"><span class="pill-knob"></span></span>
                <span class="switch-text">
                  <strong style="color:#F1F5F9;">${escHtml(_t('quota.desktopCacheTitle'))}</strong><br/>
                  <span style="font-size:11.3px;color:rgba(148,163,184,.76);">${escHtml(_t('quota.desktopCacheSub'))}</span>
                </span>
              </button>
              <div class="cache-acts">
                <button class="r-btn sm" onclick="rebuildCipherCacheNow()">${escHtml(_t('quota.rebuildCacheShort'))}</button>
                <button class="r-btn sm danger" onclick="clearCipherCacheNow()">${escHtml(_t('quota.clearCacheShort'))}</button>
              </div>
            </div>
            <div class="cache-stats mono">
              <span>${escHtml(_t('quota.cacheState', { state: state.cacheEnabled ? _t('quota.cacheStateOn') : _t('quota.cacheStateOff') }))}</span>
              <span>·</span>
              <span>${escHtml(_t('quota.cacheCount', { cnt: fmtCount(state.cacheStats.count) }))}</span>
              <span>·</span>
              <span>${fmtBytes(state.cacheStats.bytes)}</span>
              <span>·</span>
              <span>${escHtml(_t('quota.localCursor', { rev: state.cacheStats.rev }))}</span>
            </div>
          </div>
        </div>

        <div class="q-panel">
          <div class="q-panel-head">
            <div>
              <div class="q-panel-title">
                <span>${escHtml(_t('quota.desktopCfTitle'))}</span>
                <span class="status-pill-tag ${statusCls}">${escHtml(statusTxt)}</span>
              </div>
              <div class="q-panel-sub">${escHtml(_t('quota.desktopCfSub'))}</div>
            </div>
            <button class="r-btn sm" onclick="refreshQuota()">${escHtml(_t('quota.refreshUsage'))}</button>
          </div>

          <div class="quota-bars-box">
            ${(q.metrics || []).map((m) => {
              const usedStr = m.unit === 'bytes' ? fmtBytes(m.used) : fmtCount(m.used);
              const limStr = m.unit === 'bytes' ? fmtBytes(m.limit) : fmtCount(m.limit);
              const pctW = m.used > 0 ? Math.max(m.pct, 1) : 0;
              return `
                <div class="q-row">
                  <div class="q-head">
                    <div class="q-label-wrap">
                      <span class="q-label">${escHtml(quotaMetricLabel(m))}</span>
                      <span class="q-period-pill">${escHtml(desktopPeriodMap[m.period] || '')}</span>
                    </div>
                    <div class="q-nums mono">
                      <span class="q-used">${usedStr}</span><span class="q-sep">/</span><span class="q-lim">${limStr}</span>
                      <span class="q-pct ${m.status}">${m.pct}%</span>
                    </div>
                  </div>
                  <div class="q-track">
                    <div class="q-stop-zone" data-q-stopzone style="left:${d.stop}%;width:${Math.max(0, 100 - d.stop)}%"></div>
                    <div class="q-fill ${m.status}" style="width:${pctW}%"></div>
                    <div class="q-tick warn-tick" data-q-warntick style="left:${d.warn}%"></div>
                    <div class="q-tick stop-tick" data-q-stoptick style="left:${d.stop}%"></div>
                  </div>
                </div>`;
            }).join('')}
          </div>

          <div class="quota-legend">
            <div class="ql-items">
              <span><i class="leg-dot ok"></i>${escHtml(_t('quota.legendSafe'))}</span>
              <span><i class="leg-dot warn"></i>${escHtml(_t('quota.legendWarn'))}<span id="legWarn">${d.warn}</span>${escHtml(_t('quota.legendClose'))}</span>
              <span><i class="leg-dot stop"></i>${escHtml(_t('quota.legendStop'))}<span id="legStop">${d.stop}</span>${escHtml(_t('quota.legendClose'))}</span>
            </div>
            <span class="mono">${escHtml(_t('quota.desktopMetaFoot', { day: q.day_utc, records: q.record_count, assets: q.asset_count }))}</span>
          </div>
        </div>

        <div class="q-panel">
          <div class="q-panel-title">${escHtml(_t('quota.desktopPolicyTitle'))}</div>

          <div class="qp-preset-grid">
            <button class="qp-preset-card ${d.warn === 10 && d.stop === 20 ? 'active' : ''}" onclick="applyQuotaPreset(10, 20)">
              <span class="qpc-title">${escHtml(_t('quota.presetStrictFull'))}</span>
              <span class="qpc-sub mono">${escHtml(_t('quota.presetStrictSub'))}</span>
            </button>
            <button class="qp-preset-card ${d.warn === 20 && d.stop === 60 ? 'active' : ''}" onclick="applyQuotaPreset(20, 60)">
              <span class="qpc-title">${escHtml(_t('quota.presetBalancedFull'))}</span>
              <span class="qpc-sub mono">${escHtml(_t('quota.presetBalancedSub'))}</span>
            </button>
            <button class="qp-preset-card ${d.warn === 50 && d.stop === 80 ? 'active' : ''}" onclick="applyQuotaPreset(50, 80)">
              <span class="qpc-title">${escHtml(_t('quota.presetRelaxedFull'))}</span>
              <span class="qpc-sub mono">${escHtml(_t('quota.presetRelaxedSub'))}</span>
            </button>
          </div>

          <div class="ruler-section">
            <div class="ruler-header">
              <div class="rh-item">
                <span class="rh-dot warn"></span>
                <span>${escHtml(_t('quota.warnLine'))}</span>
                <div class="stepper-ctrl">
                  <button class="st-btn" onclick="nudgeQuota('warn', -5)">−</button>
                  <span id="stepWarnVal" class="st-val mono amber-txt">${d.warn}%</span>
                  <button class="st-btn" onclick="nudgeQuota('warn', 5)">+</button>
                </div>
              </div>
              <div class="rh-item">
                <span class="rh-dot stop"></span>
                <span>${escHtml(_t('quota.stopLine'))}</span>
                <div class="stepper-ctrl">
                  <button class="st-btn" onclick="nudgeQuota('stop', -5)">−</button>
                  <span id="stepStopVal" class="st-val mono red-txt">${d.stop}%</span>
                  <button class="st-btn" onclick="nudgeQuota('stop', 5)">+</button>
                </div>
              </div>
            </div>

            <div class="ruler-stage">
              <div id="rulerTrack" class="ruler-track" onpointerdown="onRulerTrackDown(event)">
                <div id="rtSafe" class="rt-seg safe" style="width:${d.warn}%"></div>
                <div id="rtWarn" class="rt-seg warn" style="left:${d.warn}%;width:${Math.max(0, d.stop - d.warn)}%"></div>
                <div id="rtStop" class="rt-seg stop" style="left:${d.stop}%;width:${Math.max(0, 100 - d.stop)}%"></div>
                <div id="handleWarn" class="ruler-handle warn" style="left:${d.warn}%" tabindex="0" onpointerdown="onRulerHandleDown(event, 'warn')" onkeydown="onRulerKey(event, 'warn')">
                  <span id="bubWarn" class="rh-bubble mono">${d.warn}%</span>
                </div>
                <div id="handleStop" class="ruler-handle stop" style="left:${d.stop}%" tabindex="0" onpointerdown="onRulerHandleDown(event, 'stop')" onkeydown="onRulerKey(event, 'stop')">
                  <span id="bubStop" class="rh-bubble mono">${d.stop}%</span>
                </div>
              </div>
              <div class="ruler-scale mono"><span>0%</span><span>25%</span><span>50%</span><span>75%</span><span>100%</span></div>
            </div>
          </div>

          <div class="qp-bottom">
            <button type="button" class="switch-row" onclick="toggleHardStopWeb()">
              <span id="hardStopSwitch" class="pill-switch ${d.hard ? 'on' : ''}"><span class="pill-knob"></span></span>
              <span class="switch-text">${escHtml(_t('quota.desktopHardStopDesc'))}</span>
            </button>
            <button id="saveQuotaBtn" class="r-btn primary" onclick="saveQuotaPolicyWeb()">${escHtml(_t('quota.savePolicy'))}</button>
          </div>
        </div>
      </div>`;
  }

  function syncRulerDom() {
    const d = state.quotaDraft;
    if ($('rtSafe')) $('rtSafe').style.width = `${d.warn}%`;
    if ($('rtWarn')) { $('rtWarn').style.left = `${d.warn}%`; $('rtWarn').style.width = `${Math.max(0, d.stop - d.warn)}%`; }
    if ($('rtStop')) { $('rtStop').style.left = `${d.stop}%`; $('rtStop').style.width = `${Math.max(0, 100 - d.stop)}%`; }
    if ($('handleWarn')) $('handleWarn').style.left = `${d.warn}%`;
    if ($('handleStop')) $('handleStop').style.left = `${d.stop}%`;
    if ($('bubWarn')) $('bubWarn').textContent = `${d.warn}%`;
    if ($('bubStop')) $('bubStop').textContent = `${d.stop}%`;
    if ($('stepWarnVal')) $('stepWarnVal').textContent = `${d.warn}%`;
    if ($('stepStopVal')) $('stepStopVal').textContent = `${d.stop}%`;
    if ($('legWarn')) $('legWarn').textContent = `${d.warn}`;
    if ($('legStop')) $('legStop').textContent = `${d.stop}`;
    document.querySelectorAll('[data-q-warntick]').forEach((el) => { el.style.left = `${d.warn}%`; });
    document.querySelectorAll('[data-q-stoptick]').forEach((el) => { el.style.left = `${d.stop}%`; });
    document.querySelectorAll('[data-q-stopzone]').forEach((el) => { el.style.left = `${d.stop}%`; el.style.width = `${Math.max(0, 100 - d.stop)}%`; });
    document.querySelectorAll('.qp-preset-card, .ios-seg-wrap .ios-seg-btn').forEach((el, idx) => {
      const pairs = [[10, 20], [20, 60], [50, 80]];
      const p = pairs[idx % 3];
      el.classList.toggle('active', d.warn === p[0] && d.stop === p[1]);
    });
  }

  function applyQuotaValue(kind, rawPct) {
    const pct = Math.max(1, Math.min(95, Math.round(rawPct)));
    const d = state.quotaDraft;
    if (kind === 'warn') {
      d.warn = Math.min(pct, 90);
      if (d.stop < d.warn + 5) d.stop = Math.min(95, d.warn + 5);
    } else {
      d.stop = Math.max(pct, 5);
      if (d.warn > d.stop - 5) d.warn = Math.max(1, d.stop - 5);
    }
    syncRulerDom();
  }

  window.applyQuotaPreset = function applyQuotaPreset(w, s) {
    state.quotaDraft.warn = w; state.quotaDraft.stop = s;
    syncRulerDom();
  };
  window.nudgeQuota = function nudgeQuota(kind, delta) {
    applyQuotaValue(kind, (kind === 'warn' ? state.quotaDraft.warn : state.quotaDraft.stop) + delta);
  };
  window.onRulerKey = function onRulerKey(e, kind) {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') { e.preventDefault(); nudgeQuota(kind, -1); }
    else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') { e.preventDefault(); nudgeQuota(kind, 1); }
  };
  window.toggleHardStopWeb = function toggleHardStopWeb() {
    state.quotaDraft.hard = !state.quotaDraft.hard;
    $('hardStopSwitch')?.classList.toggle('on', state.quotaDraft.hard);
  };

  function pctFromPointer(clientX) {
    const track = $('rulerTrack');
    if (!track) return 50;
    const rect = track.getBoundingClientRect();
    return ((clientX - rect.left) / Math.max(1, rect.width)) * 100;
  }

  window.onRulerHandleDown = function onRulerHandleDown(e, kind) {
    e.stopPropagation(); e.preventDefault();
    activeRulerHandle = kind;
    $(kind === 'warn' ? 'handleWarn' : 'handleStop')?.classList.add('active');
    const onMove = (ev) => { if (activeRulerHandle) applyQuotaValue(activeRulerHandle, pctFromPointer(ev.clientX)); };
    const onUp = () => {
      $(activeRulerHandle === 'warn' ? 'handleWarn' : 'handleStop')?.classList.remove('active');
      activeRulerHandle = null;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  window.onRulerTrackDown = function onRulerTrackDown(e) {
    const pct = pctFromPointer(e.clientX);
    const d = state.quotaDraft;
    const target = Math.abs(pct - d.warn) <= Math.abs(pct - d.stop) ? 'warn' : 'stop';
    applyQuotaValue(target, pct);
    onRulerHandleDown(e, target);
  };

  window.saveQuotaPolicyWeb = async function saveQuotaPolicyWeb() {
    const d = state.quotaDraft;
    if ($('saveQuotaBtn')) $('saveQuotaBtn').disabled = true;
    try {
      state.quota = await apiFetch('/api/quota', {
        method: 'PUT',
        body: JSON.stringify({ warn_pct: d.warn, stop_pct: d.stop, hard_stop: d.hard }),
      });
      updateStopLossBanner();
      renderQuota();
      showToast(_t('quota.savedToast', { warn: d.warn, stop: d.stop }));
    } catch (err) {
      showToast(err.message || _t('common.saveFailed'));
    } finally {
      if ($('saveQuotaBtn')) $('saveQuotaBtn').disabled = false;
    }
  };

  let modalCloseTimer = null;
  let modalOpenRaf = null;

  function openModal(html, mode = 'modal') {
    const mask = $('modalMask');
    clearTimeout(modalCloseTimer);
    modalCloseTimer = null;
    if (modalOpenRaf) {
      cancelAnimationFrame(modalOpenRaf);
      modalOpenRaf = null;
    }
    mask.classList.remove('hidden', 'is-open', 'is-closing', 'is-action-sheet', 'is-detail-sheet', 'is-merge-modal');
    if (mode === 'action') mask.classList.add('is-action-sheet');
    else if (mode === 'detail') mask.classList.add('is-detail-sheet');
    else if (mode === 'merge') mask.classList.add('is-merge-modal');
    $('modalBox').innerHTML = mode === 'action' ? html : `<div class="sheet-grabber"></div>${html}`;
    // 强制提交初始屏幕外位置，再在下一帧平滑滑入（保证先快后慢、无跳变、且不触发 WebKit 透明闪屏）
    void mask.offsetHeight;
    modalOpenRaf = requestAnimationFrame(() => {
      modalOpenRaf = null;
      mask.classList.add('is-open');
    });
  }

  function resolveActionSheetIcon(action) {
    if (action.icon) return action.icon;
    const label = String(action.label || '');
    const base = 'viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"';
    if (/锁定|退出|鎖定|登出|Lock|Sign Out/i.test(label)) {
      return `<svg ${base}><rect x="5" y="11" width="14" height="9.5" rx="2.5"/><path d="M8.5 11V8a3.5 3.5 0 0 1 7 0v3"/></svg>`;
    }
    if (action.danger || /删除|回收站|刪除|資源回收筒|Delete|Trash|Purge|Clean Up/i.test(label)) {
      return `<svg ${base}><path d="M4.5 7.5h15M9 7.5V5.3A1.3 1.3 0 0 1 10.3 4h3.4A1.3 1.3 0 0 1 15 5.3v2.2M6.4 7.5l.9 11.4a2 2 0 0 0 2 1.8h5.4a2 2 0 0 0 2-1.8l.9-11.4"/><path d="M10.2 11.2v5.2M13.8 11.2v5.2"/></svg>`;
    }
    if (/同步|刷新|重新整理|Sync|Refresh/i.test(label)) {
      return `<svg ${base}><path d="M20 12a8 8 0 0 1-13.7 5.6L4 15.3M4 12a8 8 0 0 1 13.7-5.6L20 8.7"/><path d="M4 19.5v-4.2h4.2M20 4.5v4.2h-4.2"/></svg>`;
    }
    if (/画廊|多列|畫廊|多欄|網格|Gallery|Grid/i.test(label)) {
      return `<svg ${base}><rect x="3.5" y="4" width="7" height="7" rx="1.8"/><rect x="13.5" y="4" width="7" height="7" rx="1.8"/><rect x="3.5" y="13.5" width="7" height="6.5" rx="1.8"/><rect x="13.5" y="13.5" width="7" height="6.5" rx="1.8"/></svg>`;
    }
    if (/列表|全部|清單|List|All/i.test(label)) {
      return `<svg ${base}><path d="M8 6.5h12M8 12h12M8 17.5h12"/><circle cx="4.5" cy="6.5" r="1" fill="currentColor" stroke="none"/><circle cx="4.5" cy="12" r="1" fill="currentColor" stroke="none"/><circle cx="4.5" cy="17.5" r="1" fill="currentColor" stroke="none"/></svg>`;
    }
    if (/收藏|Favorite/i.test(label)) {
      return `<svg ${base}><path d="m12 3.6 2.6 5.3 5.9.9-4.3 4.1 1 5.9L12 17l-5.2 2.8 1-5.9-4.3-4.1 5.9-.9L12 3.6Z"/></svg>`;
    }
    if (/两步验证|兩步驗證|2FA/i.test(label)) {
      return `<svg ${base}><path d="M12 3.5 5 6.5v5.3c0 4.5 3 8.2 7 9.4 4-1.2 7-4.9 7-9.4V6.5l-7-3Z"/><path d="m9.2 12.2 2 2 3.8-4"/></svg>`;
    }
    if (/桌面|安装|主畫面|安裝|Home Screen|Install/i.test(label)) {
      return `<svg ${base}><rect x="5" y="3.5" width="14" height="17" rx="2.6"/><path d="M12 8.5v5.5M9.5 11.5 12 14l2.5-2.5"/></svg>`;
    }
    if (/复制|拷贝|複製|Copy|Duplicate/i.test(label)) {
      return `<svg ${base}><rect x="9" y="9" width="11" height="11" rx="2.2"/><path d="M5 15H4.5A1.5 1.5 0 0 1 3 13.5v-9A1.5 1.5 0 0 1 4.5 3h9A1.5 1.5 0 0 1 15 4.5V5"/></svg>`;
    }
    if (/编辑|修改|編輯|重命名|重新命名|Edit|Rename/i.test(label)) {
      return `<svg ${base}><path d="M16.2 3.8a2.3 2.3 0 0 1 3.3 3.3L9.2 17.4 4.8 18.7l1.3-4.4L16.2 3.8Z"/></svg>`;
    }
    if (/打开|访问|開啟|Open/i.test(label) || action.href) {
      return `<svg ${base}><path d="M14 4.5h5.5V10M10.5 13.5 19.5 4.5"/><path d="M18 13.5v4.5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4.5"/></svg>`;
    }
    if (/空间|分类|空間|分類|Space|Category/i.test(label)) {
      return `<svg ${base}><path d="M3.5 7.2A2.2 2.2 0 0 1 5.7 5h4.1l2 2h6.5a2.2 2.2 0 0 1 2.2 2.2v7.6A2.2 2.2 0 0 1 18.3 19H5.7a2.2 2.2 0 0 1-2.2-2.2V7.2Z"/></svg>`;
    }
    if (/语言|語言|Language/i.test(label)) {
      return `<svg ${base}><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/></svg>`;
    }
    return `<svg ${base}><circle cx="12" cy="12" r="8.5"/><path d="M12 8.5v7M8.5 12h7"/></svg>`;
  }

  function openActionSheet(title, subtitle, actions) {
    const list = actions || [];
    const rows = list.map((a, idx) => {
      const prevDanger = idx > 0 && list[idx - 1]?.danger;
      const sepBefore = a.danger && idx > 0 && !prevDanger;
      const cls = `ios-sheet-row${a.danger ? ' danger' : ''}${sepBefore ? ' is-sep-before' : ''}`;
      const ico = resolveActionSheetIcon(a);
      if (a.href) {
        const safeHref = sanitizeHttpUrl(a.href);
        if (!safeHref) {
          return `<div class="${cls}" style="opacity:.45;pointer-events:none;">${ico}<span>${escHtml(a.label)} (${escHtml(_t('common.invalidProtocol'))})</span></div>`;
        }
        return `<a class="${cls}" href="${escHtml(safeHref)}" target="_blank" rel="noopener noreferrer" onclick="closeModal()">${ico}<span>${escHtml(a.label)}</span></a>`;
      }
      return `<button type="button" class="${cls}" onclick="${a.onclick}">${ico}<span>${escHtml(a.label)}</span></button>`;
    }).join('');
    openModal(`
      <div class="ios-sheet-group">
        <div class="ios-sheet-scroll">
          ${(title || subtitle) ? `<div class="ios-sheet-head">
            ${title ? `<div class="ios-sheet-title">${escHtml(title)}</div>` : ''}
            ${subtitle ? `<div class="ios-sheet-sub">${escHtml(subtitle)}</div>` : ''}
          </div>` : ''}
          ${rows}
        </div>
      </div>
      <button type="button" class="ios-sheet-cancel" onclick="closeModal()">${escHtml(_t('common.cancel'))}</button>
    `, 'action');
  }

  window.closeModal = function closeModal(immediate = false) {
    const mask = $('modalMask');
    if (!mask || mask.classList.contains('hidden')) return;
    clearTimeout(modalCloseTimer);
    modalCloseTimer = null;
    if (modalOpenRaf) {
      cancelAnimationFrame(modalOpenRaf);
      modalOpenRaf = null;
    }
    if (immediate) {
      mask.classList.add('hidden');
      mask.classList.remove('is-open', 'is-closing', 'is-action-sheet', 'is-detail-sheet', 'is-merge-modal');
      return;
    }
    mask.classList.remove('is-open');
    mask.classList.add('is-closing');
    modalCloseTimer = setTimeout(() => {
      modalCloseTimer = null;
      mask.classList.add('hidden');
      mask.classList.remove('is-closing', 'is-action-sheet', 'is-detail-sheet', 'is-merge-modal');
    }, 290);
  };

  // ==================== DOMAIN MODULE CONTROLLERS (ios-keyboard.js + offline-sync.js + bookmarks + vault + whiteboard) ====================
  if (window.RacoonIosKeyboardFactory) {
    iosKeyboardCtrl = window.RacoonIosKeyboardFactory.createController({
      $, state, webMonaco, webWysiwyg, isMobileView, closeModal,
      setNoteMode: (modeArg) => window.setNoteMode(modeArg),
      flushWebAutoSave: () => flushWebAutoSave(),
      triggerNoteImageUpload: () => window.triggerNoteImageUpload(),
      uploadAndInsertNoteImages: (files) => uploadAndInsertNoteImages(files),
    });
    iosKeyboardCtrl.setupMobileKeyboardViewportSync();
    iosKeyboardCtrl.bindSharedKbdBar();
  }

  if (window.RacoonOfflineSyncFactory) {
    offlineSyncCtrl = window.RacoonOfflineSyncFactory.createController({
      $, state, idbCache, apiFetch, encryptRecord, decryptRecord,
      setCloudOnlineState, updateMobileHeader, showToast,
      publishWebSyncSignal, refreshQuota, refreshCacheStats,
      setActiveNoteContent: (txt, fromRemote = true) => setActiveNoteContent(txt, fromRemote),
      applyMergedNoteToEditor: ({ entityId, title, content, mergedYjsB64, remoteYjsB64, localSnapContent, localSnapTitle, localSnapYjsB64, editGen }) => {
        const curNote = state.notes.get(entityId);
        // Case 1: User already switched away from this note — update cache silently without interrupting UI
        if (state.activeNoteHash !== entityId) {
          if (curNote) {
            curNote.title = title;
            curNote.content = content;
            curNote.desc = String(content || '').replace(/\s+/g, ' ').slice(0, 120);
            if (mergedYjsB64) curNote.yjs_state_b64 = mergedYjsB64;
          }
          return false;
        }
        // Case 2: Live Yjs collab session is active for this note — apply ONLY remoteYjsB64 into the live Y.Doc!
        // This preserves every character the user typed during the RTT and updates WYSIWYG/Monaco via delta observer
        // without resetting cursor, IME, or causing Yjs <-> editor ping-pong!
        if (webCollab.hash === entityId && webCollab.ready && webCollab.session && remoteYjsB64 && window.Y && window.RacoonCollab?.b64ToU8) {
          const beforeContent = webCollab.yContent ? webCollab.yContent.toString() : '';
          const beforeTitle = webCollab.yTitle ? webCollab.yTitle.toString() : '';
          try {
            window.Y.applyUpdate(webCollab.session.doc, window.RacoonCollab.b64ToU8(remoteYjsB64), 'remote-merge');
          } catch {}
          const afterContent = webCollab.yContent ? webCollab.yContent.toString() : beforeContent;
          const afterTitle = webCollab.yTitle ? webCollab.yTitle.toString() : beforeTitle;
          if (curNote) {
            curNote.yjs_state_b64 = window.RacoonCollab.exportDocStateB64(webCollab.session.doc) || mergedYjsB64 || curNote.yjs_state_b64;
          }
          return afterContent !== beforeContent || afterTitle !== beforeTitle;
        }
        // Case 3: No live collab session (offline/disconnected). Check if user typed more during the push RTT!
        const userTypedMore = editGen != null && activeNoteEditGen !== editGen;
        let finalTitle = title;
        let finalContent = content;
        let finalYjsB64 = mergedYjsB64;
        if (userTypedMore) {
          const liveContent = getActiveNoteContent();
          const liveTitle = $('noteTitleInp')?.value?.trim() || _t('common.untitledNote');
          if (remoteYjsB64 && localSnapYjsB64 && window.RacoonCollab?.advanceOfflineNoteYjsState && window.RacoonCollab?.mergeOfflineNoteYjsStates) {
            const liveLocalYjs = window.RacoonCollab.advanceOfflineNoteYjsState(
              localSnapYjsB64, localSnapTitle, localSnapContent, liveTitle, liveContent
            );
            const reMerged = liveLocalYjs
              ? window.RacoonCollab.mergeOfflineNoteYjsStates(liveLocalYjs, remoteYjsB64)
              : null;
            if (reMerged) {
              finalTitle = (reMerged.title || liveTitle || title || _t('common.untitledNote')).trim();
              finalContent = reMerged.content;
              finalYjsB64 = reMerged.yjs_state_b64 || finalYjsB64;
            } else {
              // Fallback: never drop user's live draft
              finalTitle = liveTitle;
              finalContent = liveContent;
            }
          } else {
            finalTitle = liveTitle;
            finalContent = liveContent;
          }
        }
        const liveContentNow = getActiveNoteContent();
        const liveTitleNow = $('noteTitleInp')?.value?.trim() || _t('common.untitledNote');
        const changedLive = finalContent !== liveContentNow || finalTitle !== liveTitleNow;
        if (curNote) {
          curNote.title = finalTitle;
          curNote.content = finalContent;
          curNote.desc = String(finalContent || '').replace(/\s+/g, ' ').slice(0, 120);
          if (finalYjsB64) curNote.yjs_state_b64 = finalYjsB64;
        }
        if (changedLive) {
          if ($('noteTitleInp') && $('noteTitleInp').value !== finalTitle) {
            webCollab.applyingRemote = true;
            try { $('noteTitleInp').value = finalTitle; } finally { webCollab.applyingRemote = false; }
          }
          setActiveNoteContent(finalContent, true);
          $('noteMetaLen').textContent = _t('note.charCount', { n: fmtCount(finalContent.length) });
          if (state.noteReadMode) {
            $('notePreviewBox').innerHTML = renderMarkdown(finalContent);
            hydrateNoteImages($('notePreviewBox'));
          }
        }
        if (userTypedMore) scheduleWebAutoSave();
        return changedLive;
      },
      syncFromCloud: (silent, forceFull) => window.syncFromCloud(silent, forceFull),
      reconnectCollabOnResume: () => {
        if (state.activeNoteHash && !state.noteReadMode && webCollab?.session?.reconnectIfNeeded) {
          webCollab.session.reconnectIfNeeded();
        }
      },
    });
  }

  window.RacoonBookmarksFactory.createController({
    state, $, escHtml, escJsAttr, sanitizeHttpUrl, hostOf, avatarChar, bmToneClass, BM_TONES, isMobileView,
    pushMutation, updateCounts, updateMobileHeader, showToast,
    openModal, openActionSheet, closeModal, copyText, renderSyncingStageHtml,
  });

  const vaultCtrl = window.RacoonVaultFactory.createController({
    state, $, escHtml, escJsAttr, sanitizeHttpUrl, hostOf, avatarChar, vaultCardColor, isMobileView,
    pushMutation, updateCounts, updateMobileHeader, showToast,
    openModal, openActionSheet, closeModal, copyText, copySecret: window.copySecret, renderSyncingStageHtml,
    sentinelHtml, observeInfiniteScroll, pagedList, pagedRendered, visibleLimit, PAGE_SIZE,
    totpCache, vaultRevealTimers, parseTotpSecret, computeTotp, evaluatePasswordStrength, generateStrongPassword,
  });
  appendMoreVault = vaultCtrl.appendMoreVault;
  updateLiveTotps = vaultCtrl.updateLiveTotps;

  // ==================== WHITEBOARDS GALLERY + TRUE INFINITE CANVAS (via whiteboard-web.js) ====================
  function ensureWbController() {
    if (window.RacoonWb) return window.RacoonWb;
    if (!window.RacoonWbFactory) return null;
    window.RacoonWb = window.RacoonWbFactory.createController({
      state,
      escHtml,
      escJsAttr,
      sanitizeHttpUrl,
      fmtDate,
      renderMarkdown,
      loadEncryptedAssetUrl,
      decryptAssetBlob,
      uploadEncryptedWbAsset,
      wbUploads: wbUploadManager,
      pushMutation,
      updateCounts,
      showToast,
      openModal,
      openActionSheet,
      closeModal,
      openImgLightbox,
      switchTab,
      isMobileView,
      updateMobileHeader,
      getDeviceLabel: getWebDeviceLabel,
      publishBoardIndexEvent: publishWebBoardIndexEvent,
      renderSyncingStageHtml,
      getSearchInputEl: () => $('wbSearch'),
      openNoteByHash: (hash) => {
        if (!hash || !state.notes.has(hash)) {
          showToast(_t('note.refNotFound'));
          return;
        }
        switchTab('notes');
        selectNote(hash);
      },
      getAppViewEl: () => $('appView'),
      getMountEl: () => $('wbMount'),
    });
    return window.RacoonWb;
  }

  window.renderWhiteboards = function renderWhiteboards() {
    ensureWbController()?.render();
  };

  window.openQuickStickyComposer = function openQuickStickyComposer() {
    ensureWbController()?.openQuickStickyComposer();
  };

  // ==================== GLOBAL CROSS-MODULE SPOTLIGHT (⌘K) ====================
  const spotlightState = { open: false, query: '', cat: 'all', items: [], activeIdx: 0 };

  function buildSpotlightResults(rawQ, cat) {
    const q = String(rawQ || '').trim().toLowerCase();
    const out = [];
    if (cat === 'all' || cat === 'note') {
      for (const n of state.notes.values()) {
        if (n.is_delete) continue;
        const title = n.title || _t('common.untitledNote');
        const snippet = (n.desc || n.content || '').slice(0, 400).replace(/\s+/g, ' ').slice(0, 120);
        const hay = `${title}\n${snippet}\n${(n.content || '').slice(0, 800)}`.toLowerCase();
        if (!q || hay.includes(q)) {
          out.push({ kind: 'note', id: n.hash, title, sub: snippet || fmtDate(n.update_date), score: (title.toLowerCase().includes(q) ? 10 : 1), ts: Number(n.update_date || 0) });
        }
      }
    }
    if (cat === 'all' || cat === 'board') {
      for (const wb of state.whiteboards.values()) {
        const title = wb.title || _t('common.untitledBoard');
        let nodeText = '';
        if (q && wb.doc_json) {
          try {
            const parsed = JSON.parse(wb.doc_json);
            nodeText = (parsed.nodes || []).map((nd) => `${nd.data?.text || ''} ${nd.data?.title || ''} ${nd.data?.content || ''}`).join(' ').slice(0, 600);
          } catch {}
        }
        const hay = `${title}\n${nodeText}`.toLowerCase();
        if (!q || hay.includes(q)) {
          out.push({ kind: 'board', id: wb.id, title, sub: _t('spot.boardSub', { n: Number(wb.node_count || 0), date: fmtDate(wb.updated_at) }), score: (title.toLowerCase().includes(q) ? 10 : 1), ts: Number(wb.updated_at || 0) });
        }
      }
    }
    if (cat === 'all' || cat === 'bookmark') {
      for (const b of state.bmItems.values()) {
        const title = b.title || b.url || _t('nav.bookmarks');
        const sub = b.url || b.description || '';
        const hay = `${title}\n${sub}\n${b.description || ''}`.toLowerCase();
        if (!q || hay.includes(q)) {
          out.push({ kind: 'bookmark', id: b.id, url: b.url || '', title, sub, score: (title.toLowerCase().includes(q) ? 9 : 1), ts: Number(b.updated_at || 0) });
        }
      }
    }
    if (cat === 'all' || cat === 'vault') {
      // Security: NEVER match or display passwords, TOTP secrets, hidden fields, or notes in Spotlight
      for (const v of state.vaultItems.values()) {
        if (v.deleted_at) continue;
        const inp = v.input || {};
        const title = inp.title || _t('spot.untitledEntry');
        const sub = [inp.username || '', (inp.urls || [])[0] || ''].filter(Boolean).join(' · ') || _t('spot.vaultEntry');
        const hay = `${title}\n${inp.username || ''}\n${(inp.urls || []).join(' ')}\n${(inp.tags || []).join(' ')}`.toLowerCase();
        if (!q || hay.includes(q)) {
          const rawTs = Number(v.updated_at || 0);
          const normTs = rawTs >= 1e9 && rawTs < 1e11 ? rawTs * 1000 : rawTs;
          out.push({ kind: 'vault', id: v.id, title, sub, score: (title.toLowerCase().includes(q) ? 9 : 1), ts: normTs });
        }
      }
    }
    out.sort((a, b) => (b.score - a.score) || (b.ts - a.ts));
    return out.slice(0, 36);
  }

  function renderSpotlightList() {
    const listEl = $('spotlightList');
    if (!listEl) return;
    spotlightState.items = buildSpotlightResults(spotlightState.query, spotlightState.cat);
    if (spotlightState.activeIdx >= spotlightState.items.length) spotlightState.activeIdx = 0;
    if ($('spotlightCount')) $('spotlightCount').textContent = _t('spot.count', { n: spotlightState.items.length });
    const badgeLabel = { note: _t('nav.notes'), board: _t('nav.whiteboards'), bookmark: _t('nav.bookmarks'), vault: _t('nav.vault') };
    if (!spotlightState.items.length) {
      listEl.innerHTML = `<div class="spot-empty">${escHtml(_t('spot.empty'))}</div>`;
      return;
    }
    listEl.innerHTML = spotlightState.items.map((it, idx) => `
      <div class="spot-row ${idx === spotlightState.activeIdx ? 'active' : ''}" data-spot-idx="${idx}" onclick="activateSpotlightItem(${idx})">
        <span class="spot-badge ${it.kind}">${badgeLabel[it.kind]}</span>
        <div class="spot-row-main">
          <div class="spot-row-t">${escHtml(it.title)}</div>
          <div class="spot-row-s">${escHtml(it.sub)}</div>
        </div>
      </div>`).join('');
  }

  window.openGlobalSpotlight = function openGlobalSpotlight() {
    if (!state.authProof) return;
    spotlightState.open = true;
    spotlightState.query = '';
    spotlightState.cat = 'all';
    spotlightState.activeIdx = 0;
    $('spotlightMask')?.classList.remove('hidden');
    if ($('spotlightInp')) $('spotlightInp').value = '';
    document.querySelectorAll('#spotlightChips .spot-chip').forEach((el) => el.classList.toggle('active', el.getAttribute('data-spot-cat') === 'all'));
    renderSpotlightList();
    setTimeout(() => $('spotlightInp')?.focus(), 30);
  };

  window.closeGlobalSpotlight = function closeGlobalSpotlight() {
    spotlightState.open = false;
    $('spotlightMask')?.classList.add('hidden');
  };

  window.setSpotlightCat = function setSpotlightCat(cat) {
    spotlightState.cat = cat || 'all';
    spotlightState.activeIdx = 0;
    document.querySelectorAll('#spotlightChips .spot-chip').forEach((el) => el.classList.toggle('active', el.getAttribute('data-spot-cat') === spotlightState.cat));
    renderSpotlightList();
    $('spotlightInp')?.focus();
  };

  window.onSpotlightInput = function onSpotlightInput(val) {
    spotlightState.query = String(val || '');
    spotlightState.activeIdx = 0;
    renderSpotlightList();
  };

  window.onSpotlightKeydown = function onSpotlightKeydown(ev) {
    if (ev.key === 'Escape') { ev.preventDefault(); closeGlobalSpotlight(); return; }
    if (!spotlightState.items.length) return;
    if (ev.key === 'ArrowDown') {
      ev.preventDefault();
      spotlightState.activeIdx = (spotlightState.activeIdx + 1) % spotlightState.items.length;
      renderSpotlightList();
      $('spotlightList')?.querySelector('.spot-row.active')?.scrollIntoView({ block: 'nearest' });
    } else if (ev.key === 'ArrowUp') {
      ev.preventDefault();
      spotlightState.activeIdx = (spotlightState.activeIdx - 1 + spotlightState.items.length) % spotlightState.items.length;
      renderSpotlightList();
      $('spotlightList')?.querySelector('.spot-row.active')?.scrollIntoView({ block: 'nearest' });
    } else if (ev.key === 'Enter') {
      ev.preventDefault();
      activateSpotlightItem(spotlightState.activeIdx);
    }
  };

  window.activateSpotlightItem = function activateSpotlightItem(idx) {
    const it = spotlightState.items[idx];
    if (!it) return;
    closeGlobalSpotlight();
    if (it.kind === 'note') {
      switchTab('notes');
      selectNote(it.id);
    } else if (it.kind === 'board') {
      switchTab('whiteboards');
      setTimeout(() => window.RacoonWb?.openBoard?.(it.id), 40);
    } else if (it.kind === 'bookmark') {
      if (it.url && /^https?:\/\//i.test(it.url)) {
        window.open(it.url, '_blank', 'noopener,noreferrer');
      } else {
        switchTab('bookmarks');
      }
    } else if (it.kind === 'vault') {
      switchTab('vault');
      setTimeout(() => openVaultDetailSheet(it.id), 40);
    }
  };

  window.addEventListener('keydown', (ev) => {
    if (!state.authProof) return;
    if ((ev.metaKey || ev.ctrlKey) && ev.key.toLowerCase() === 'k') {
      ev.preventDefault();
      if (spotlightState.open) closeGlobalSpotlight();
      else openGlobalSpotlight();
    } else if (ev.key === 'Escape' && spotlightState.open) {
      ev.preventDefault();
      closeGlobalSpotlight();
    }
  });

  // Live 0ms re-render when language mode changes (on Lock Screen OR any active Workspace tab)
  if (window.RacoonI18n && typeof window.RacoonI18n.onChange === 'function') {
    window.RacoonI18n.onChange(() => {
      if ($('lockCacheChip')) {
        $('lockCacheChip').textContent = state.cacheEnabled ? _t('lock.chipCache') : _t('lock.chipMemOnly');
      }
      if (!state.authProof) {
        if (state.keyslot) renderAuthMode(state.activeAuthMode);
        if ($('healthDot')?.classList.contains('ok') && $('healthText')) {
          $('healthText').textContent = _t('lock.nodeOnline');
        }
        return;
      }
      setCloudOnlineState(state.cloudOnline);
      updateMobileHeader();
      updateStopLossBanner();
      dirtyTabs.add('notes');
      dirtyTabs.add('whiteboards');
      dirtyTabs.add('bookmarks');
      dirtyTabs.add('vault');
      if (state.activeTab === 'quota') {
        renderQuota();
      } else {
        renderTab(state.activeTab);
      }
      if (state.activeNoteHash && state.notes.has(state.activeNoteHash)) {
        const curText = getActiveNoteContent();
        if ($('noteMetaLen')) $('noteMetaLen').textContent = _t('note.charCount', { n: fmtCount(curText.length) });
        renderActiveNoteTags();
        renderNoteUploadStrip();
        renderWebCollabBar();
        refreshNoteTocUi(curText);
        if (state.noteReadMode && $('notePreviewBox')) {
          $('notePreviewBox').innerHTML = renderMarkdown(curText);
          hydrateNoteImages($('notePreviewBox'));
        }
      }
      if (spotlightState.open) renderSpotlightList();
      if ($('ocSheetList')) {
        $('ocSheetList').innerHTML = renderOnlineClientsListHtml();
        const ocCnt = $('ocSheetCount');
        if (ocCnt) ocCnt.textContent = _t('clients.countCursor', { n: state.onlineClients.length, rev: state.latestRev });
      }
    });
  }

  boot();
})();
