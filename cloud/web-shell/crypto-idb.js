// Racoon Cloud Zero-Knowledge WebCrypto, Ciphertext-Only IndexedDB Cache & TOTP Module
(function (global) {
  'use strict';
  const _t = (k, p) => (window.RacoonI18n ? window.RacoonI18n.t(k, p) : k);

  // ==================== CIPHERTEXT-ONLY INDEXEDDB CACHE (ZERO PLAINTEXT / ZERO KEYS) ====================
  function createIdbCache(isCacheEnabledFn) {
    const cacheEnabled = () => (typeof isCacheEnabledFn === 'function' ? Boolean(isCacheEnabledFn()) : true);
    const DB_NAME = 'racoon_cloud_cipher_cache_v1';
    const DB_VER = 2;
    let dbPromise = null;

    function open() {
      if (typeof indexedDB === 'undefined') return Promise.resolve(null);
      if (dbPromise) return dbPromise;
      const p = new Promise((resolve) => {
        let settled = false;
        let timer = null;
        const finish = (val) => {
          if (settled) return;
          settled = true;
          if (timer) { clearTimeout(timer); timer = null; }
          if (!val && dbPromise === p) dbPromise = null;
          resolve(val);
        };
        // Hard failsafe: Chrome Incognito / blocked multi-tab upgrade must NEVER hang unlock forever
        timer = setTimeout(() => finish(null), 1500);
        try {
          const req = indexedDB.open(DB_NAME, DB_VER);
          req.onupgradeneeded = (ev) => {
            const db = ev.target.result;
            if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta');
            if (!db.objectStoreNames.contains('records')) db.createObjectStore('records', { keyPath: 'k' });
            if (!db.objectStoreNames.contains('blobs')) db.createObjectStore('blobs', { keyPath: 'hash' });
            if (!db.objectStoreNames.contains('outbox')) db.createObjectStore('outbox', { keyPath: 'k' });
          };
          req.onblocked = () => {
            // Another tab holds an older DB version open; wait briefly then fall back cleanly to memory mode
            setTimeout(() => finish(null), 500);
          };
          req.onsuccess = () => {
            const db = req.result;
            db.onversionchange = () => {
              try { db.close(); } catch {}
              if (dbPromise === p) dbPromise = null;
            };
            db.onclose = () => {
              if (dbPromise === p) dbPromise = null;
            };
            finish(db);
          };
          req.onerror = () => finish(null);
        } catch { finish(null); }
      });
      dbPromise = p;
      return dbPromise;
    }

    function withIdbTimeout(promise, fallbackVal, ms = 2000) {
      return new Promise((resolve) => {
        let done = false;
        const t = setTimeout(() => { if (!done) { done = true; resolve(fallbackVal); } }, ms);
        Promise.resolve(promise).then(
          (v) => { if (!done) { done = true; clearTimeout(t); resolve(v); } },
          () => { if (!done) { done = true; clearTimeout(t); resolve(fallbackVal); } }
        );
      });
    }

    function txReq(req) {
      return new Promise((resolve, reject) => {
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    }

    function txDone(tx) {
      return new Promise((resolve, reject) => {
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
      });
    }

    async function getMeta(key) {
      const db = await open();
      if (!db) return undefined;
      try {
        const tx = db.transaction('meta', 'readonly');
        return await txReq(tx.objectStore('meta').get(key));
      } catch { return undefined; }
    }

    async function setMeta(key, val) {
      const db = await open();
      if (!db) return;
      try {
        const tx = db.transaction('meta', 'readwrite');
        tx.objectStore('meta').put(val, key);
        await txDone(tx);
      } catch {}
    }

    async function isEnabled() {
      const v = await getMeta('cache_enabled');
      return v === undefined ? true : Boolean(v);
    }

    async function clearData() {
      const db = await open();
      if (!db) return;
      try {
        const stores = ['meta', 'records', 'blobs'];
        if (db.objectStoreNames.contains('outbox')) stores.push('outbox');
        const tx = db.transaction(stores, 'readwrite');
        tx.objectStore('records').clear();
        tx.objectStore('blobs').clear();
        if (db.objectStoreNames.contains('outbox')) tx.objectStore('outbox').clear();
        tx.objectStore('meta').delete('latest_rev');
        tx.objectStore('meta').delete('salt_b64');
        tx.objectStore('meta').delete('offline_wrapped_dek_b64');
        tx.objectStore('meta').delete('offline_dek_salt_b64');
        await txDone(tx);
      } catch {}
    }

    async function setEnabled(on) {
      await setMeta('cache_enabled', Boolean(on));
      if (!on) await clearData();
    }

    async function loadCiphertexts(expectedSaltB64) {
      return withIdbTimeout((async () => {
        const db = await open();
        if (!db) return { latestRev: 0, records: [] };
        try {
          const tx = db.transaction(['meta', 'records'], 'readonly');
          const [savedSalt, savedRev, records] = await Promise.all([
            txReq(tx.objectStore('meta').get('salt_b64')),
            txReq(tx.objectStore('meta').get('latest_rev')),
            txReq(tx.objectStore('records').getAll()),
          ]);
          // Vault reset / key rotation guard: purge stale cache automatically
          if (savedSalt && expectedSaltB64 && savedSalt !== expectedSaltB64) {
            await clearData();
            return { latestRev: 0, records: [] };
          }
          return { latestRev: Number(savedRev || 0), records: records || [] };
        } catch { return { latestRev: 0, records: [] }; }
      })(), { latestRev: 0, records: [] }, 2500);
    }

    async function putRecordsAndRev(records, latestRev, saltB64) {
      if (!cacheEnabled()) return;
      const db = await open();
      if (!db) return;
      try {
        const tx = db.transaction(['meta', 'records'], 'readwrite');
        const store = tx.objectStore('records');
        for (const rec of records || []) {
          const k = `${rec.entity_type}:${rec.entity_id}`;
          if (rec.deleted || !rec.ciphertext_b64) {
            store.delete(k);
          } else {
            store.put({
              k,
              entity_type: rec.entity_type,
              entity_id: rec.entity_id,
              rev: Number(rec.rev || 0),
              updated_at: Number(rec.updated_at || 0),
              ciphertext_b64: rec.ciphertext_b64,
            });
          }
        }
        const meta = tx.objectStore('meta');
        if (Number(latestRev || 0) >= 0) meta.put(Number(latestRev || 0), 'latest_rev');
        if (saltB64) meta.put(saltB64, 'salt_b64');
        await txDone(tx);
      } catch {}
    }

    async function getBlob(hash) {
      if (!cacheEnabled()) return null;
      const db = await open();
      if (!db) return null;
      try {
        const tx = db.transaction('blobs', 'readonly');
        const row = await txReq(tx.objectStore('blobs').get(String(hash).toLowerCase()));
        return row?.buf || null;
      } catch { return null; }
    }

    async function putBlob(hash, arrayBuf) {
      if (!cacheEnabled() || !arrayBuf || arrayBuf.byteLength > 25 * 1024 * 1024) return;
      const db = await open();
      if (!db) return;
      try {
        const tx = db.transaction('blobs', 'readwrite');
        tx.objectStore('blobs').put({ hash: String(hash).toLowerCase(), buf: arrayBuf, size: arrayBuf.byteLength, ts: Date.now() });
        await txDone(tx);
      } catch {}
    }

    async function getStats() {
      const db = await open();
      if (!db) return { count: 0, bytes: 0, rev: 0, blobs: 0 };
      try {
        const tx = db.transaction(['meta', 'records', 'blobs'], 'readonly');
        const [rev, recs, blobs] = await Promise.all([
          txReq(tx.objectStore('meta').get('latest_rev')),
          txReq(tx.objectStore('records').getAll()),
          txReq(tx.objectStore('blobs').getAll()),
        ]);
        let bytes = 0;
        for (const r of recs || []) bytes += (r.ciphertext_b64?.length || 0) + 64;
        for (const b of blobs || []) bytes += Number(b.size || b.buf?.byteLength || 0);
        return { count: (recs || []).length, bytes, rev: Number(rev || 0), blobs: (blobs || []).length };
      } catch { return { count: 0, bytes: 0, rev: 0, blobs: 0 }; }
    }

    async function putOutbox(item) {
      const db = await open();
      if (!db || !db.objectStoreNames.contains('outbox') || !item?.k) return;
      try {
        const tx = db.transaction('outbox', 'readwrite');
        tx.objectStore('outbox').put(item);
        await txDone(tx);
      } catch {}
    }

    async function getOutbox(expectedSaltB64) {
      return withIdbTimeout((async () => {
        const db = await open();
        if (!db || !db.objectStoreNames.contains('outbox')) return [];
        try {
          const tx = db.transaction('outbox', 'readonly');
          const rows = (await txReq(tx.objectStore('outbox').getAll())) || [];
          return rows
            .filter((r) => !expectedSaltB64 || !r.salt_b64 || r.salt_b64 === expectedSaltB64)
            .sort((a, b) => Number(a.updated_at || 0) - Number(b.updated_at || 0));
        } catch { return []; }
      })(), [], 2000);
    }

    async function deleteOutbox(k) {
      const db = await open();
      if (!db || !db.objectStoreNames.contains('outbox')) return;
      try {
        const tx = db.transaction('outbox', 'readwrite');
        tx.objectStore('outbox').delete(k);
        await txDone(tx);
      } catch {}
    }

    async function countOutbox(expectedSaltB64) {
      const rows = await getOutbox(expectedSaltB64);
      return rows.length;
    }

    // Zero-knowledge offline cold-start unlock cache: stores ONLY the KEK-encrypted wrapped_dek_b64 ciphertext
    // (decryptable solely via PBKDF2-600k + AES-256-GCM from the user's master passphrase — zero plaintext keys!).
    async function saveOfflineWrappedDek(wrappedDekB64, saltB64) {
      if (!cacheEnabled() || !wrappedDekB64 || !saltB64) return;
      const db = await open();
      if (!db) return;
      try {
        const tx = db.transaction('meta', 'readwrite');
        const meta = tx.objectStore('meta');
        meta.put(String(wrappedDekB64), 'offline_wrapped_dek_b64');
        meta.put(String(saltB64), 'offline_dek_salt_b64');
        await txDone(tx);
      } catch {}
    }

    async function loadOfflineWrappedDek(expectedSaltB64) {
      if (!cacheEnabled()) return null;
      const db = await open();
      if (!db) return null;
      try {
        const tx = db.transaction('meta', 'readonly');
        const meta = tx.objectStore('meta');
        const [wrapped, savedSalt] = await Promise.all([
          txReq(meta.get('offline_wrapped_dek_b64')),
          txReq(meta.get('offline_dek_salt_b64')),
        ]);
        if (!wrapped) return null;
        if (expectedSaltB64 && savedSalt && savedSalt !== expectedSaltB64) return null;
        return String(wrapped);
      } catch { return null; }
    }

    return {
      isEnabled, setEnabled, clearData, loadCiphertexts, putRecordsAndRev,
      getBlob, putBlob, getStats,
      putOutbox, getOutbox, deleteOutbox, countOutbox,
      saveOfflineWrappedDek, loadOfflineWrappedDek,
    };
  }


  // ==================== TOTP ====================
  function base32Decode(str) {
    const clean = str.toUpperCase().replace(/[^A-Z2-7]/g, '');
    const alpha = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
    let bits = 0, val = 0; const out = [];
    for (const ch of clean) {
      val = (val << 5) | alpha.indexOf(ch); bits += 5;
      if (bits >= 8) { out.push((val >>> (bits - 8)) & 0xff); bits -= 8; }
    }
    return new Uint8Array(out);
  }
  function parseTotpSecret(raw) {
    const s = (raw || '').trim();
    if (!s) return null;
    if (s.toLowerCase().startsWith('otpauth://')) {
      try {
        const u = new URL(s);
        return { secret: u.searchParams.get('secret') || '', period: Number(u.searchParams.get('period') || 30) || 30, digits: Number(u.searchParams.get('digits') || 6) || 6 };
      } catch { return null; }
    }
    return { secret: s, period: 30, digits: 6 };
  }
  async function computeTotp(raw) {
    const cfg = parseTotpSecret(raw);
    if (!cfg || !cfg.secret) return null;
    const keyBytes = base32Decode(cfg.secret);
    if (!keyBytes.length) return null;
    const nowSec = Math.floor(Date.now() / 1000);
    const counter = Math.floor(nowSec / cfg.period);
    const rem = cfg.period - (nowSec % cfg.period);
    const buf = new ArrayBuffer(8);
    new DataView(buf).setUint32(4, counter, false);
    const key = await crypto.subtle.importKey('raw', keyBytes, { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']);
    const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, buf));
    const offset = mac[mac.length - 1] & 0x0f;
    const bin = ((mac[offset] & 0x7f) << 24) | ((mac[offset + 1] & 0xff) << 16) | ((mac[offset + 2] & 0xff) << 8) | (mac[offset + 3] & 0xff);
    return { code: String(bin % Math.pow(10, cfg.digits)).padStart(cfg.digits, '0'), remaining: rem };
  }


  function evaluatePasswordStrength(pw) {
    const s = String(pw || '');
    if (!s) return { pct: 0, label: _t('vault.strengthEmpty'), color: '#64748B' };
    let pool = 0;
    if (/[a-z]/.test(s)) pool += 26;
    if (/[A-Z]/.test(s)) pool += 26;
    if (/[0-9]/.test(s)) pool += 10;
    if (/[^A-Za-z0-9]/.test(s)) pool += 32;
    const entropy = s.length * Math.log2(Math.max(2, pool));
    if (entropy < 36) return { pct: 25, label: _t('vault.strengthWeak'), color: '#F87171' };
    if (entropy < 56) return { pct: 52, label: _t('vault.strengthMedium'), color: '#FBBF24' };
    if (entropy < 80) return { pct: 78, label: _t('vault.strengthStrong'), color: '#34D399' };
    return { pct: 100, label: _t('vault.strengthVeryStrong'), color: '#38BDF8' };
  }

  function generateStrongPassword(opts) {
    const o = opts || { length: 20, upper: true, lower: true, digits: true, symbols: true, noAmbiguous: true };
    const sets = [];
    const strip = (str) => o.noAmbiguous ? str.replace(/[0O1lI|`'"]/g, '') : str;
    if (o.upper) sets.push(strip('ABCDEFGHIJKLMNOPQRSTUVWXYZ'));
    if (o.lower) sets.push(strip('abcdefghijklmnopqrstuvwxyz'));
    if (o.digits) sets.push(strip('0123456789'));
    if (o.symbols) sets.push(strip('!@#$%^&*()-_=+[]{}:;,.?'));
    const active = sets.filter((x) => x.length > 0);
    if (!active.length) active.push('abcdefghijkmnopqrstuvwxyz23456789');
    const all = active.join('');
    const len = Math.max(8, Math.min(64, Number(o.length || 20)));
    const randIndex = (max) => {
      const limit = Math.floor(0x100000000 / max) * max;
      const buf = new Uint32Array(1);
      let v = 0;
      do { crypto.getRandomValues(buf); v = buf[0]; } while (v >= limit);
      return v % max;
    };
    const chars = [];
    for (const grp of active) {
      if (chars.length < len) chars.push(grp[randIndex(grp.length)]);
    }
    while (chars.length < len) chars.push(all[randIndex(all.length)]);
    for (let i = chars.length - 1; i > 0; i--) {
      const j = randIndex(i + 1);
      [chars[i], chars[j]] = [chars[j], chars[i]];
    }
    return chars.join('');
  }

  global.RacoonCryptoIdb = {
    createIdbCache,
    base32Decode,
    parseTotpSecret,
    computeTotp,
    evaluatePasswordStrength,
    generateStrongPassword,
  };
})(window);
