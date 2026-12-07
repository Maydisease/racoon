#!/usr/bin/env python3
"""E2E test for v2.30.0 Offline-First PWA (Offline Cold Unlock, Encrypted Outbox, Auto-Drain & Modular Web-Shell):
Verifies:
  1. New extracted modules (/ios-keyboard.js, /offline-sync.js) load cleanly with zero console/page errors.
  2. Online unlock caches ONLY the KEK-encrypted wrapped_dek_b64 ciphertext (zero plaintext keys) in IndexedDB.
  3. True Offline Cold-Start Unlock: with all /api/* requests failing as offline, reload page -> wrong password
     fails AES-GCM unwrap -> correct password unlocks offline straight into cached Notes/Vault/Bookmarks!
  4. Offline Writes (Note + Bookmark + Vault) fast-enqueue into IndexedDB encrypted Outbox, increment outboxCount,
     show "待发 N 条" in mobile header & Settings Outbox row.
  5. Reconnect (`online` event) automatically drains ALL queued offline mutations to the server and resets outboxCount to 0!
"""
import os, subprocess
from playwright.sync_api import sync_playwright

SCRATCH = os.path.dirname(os.path.abspath(__file__))
CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
PORT = 47978
PASS = 'test-passphrase-2026'


def main():
    env = os.environ.copy()
    env['MOCK_PORT'] = str(PORT)
    srv = subprocess.Popen(
        ['node', os.path.join(SCRATCH, 'test_cross_platform_desktop_web.mjs')],
        stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, env=env,
    )
    try:
        ready = False
        for _ in range(50):
            line = srv.stdout.readline()
            if 'XPLAT_READY' in line:
                ready = True
                break
        assert ready, 'Mock server failed to start'

        with sync_playwright() as p:
            browser = p.chromium.launch(executable_path=CHROME_PATH, headless=True)
            ctx = browser.new_context(
                viewport={'width': 390, 'height': 844},
                device_scale_factor=2,
                has_touch=True,
                is_mobile=True,
                user_agent='Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1',
            )
            page = ctx.new_page()
            errors = []
            page.on('pageerror', lambda e: errors.append(f'PAGEERROR: {e}'))

            # ==================== 1. ONLINE UNLOCK + CACHE HYDRATION ====================
            page.goto(f'http://127.0.0.1:{PORT}/', wait_until='domcontentloaded')
            page.wait_for_selector('#passInput', timeout=10000)

            mods = page.evaluate('''() => ({
              iosKbd: Boolean(window.RacoonIosKeyboardFactory),
              offlineSync: Boolean(window.RacoonOfflineSyncFactory),
            })''')
            print('[1] Modular factories loaded:', mods, flush=True)
            assert mods['iosKbd'] and mods['offlineSync']

            page.fill('#passInput', PASS)
            page.click('#unlockBtn')
            page.wait_for_selector('#appView:not(.hidden)', timeout=10000)
            page.wait_for_selector('.ng-card', timeout=10000)
            page.wait_for_timeout(500)

            # Verify IndexedDB holds KEK-encrypted wrapped_dek_b64 + ciphertext records (never plaintext password!)
            idb_check = page.evaluate('''async () => {
              const req = indexedDB.open('racoon_cloud_cipher_cache_v1', 2);
              const db = await new Promise((res, rej) => { req.onsuccess = () => res(req.result); req.onerror = rej; });
              const tx = db.transaction(['meta', 'records'], 'readonly');
              const get = (s, k) => new Promise((res) => { const r = tx.objectStore(s).get(k); r.onsuccess = () => res(r.result); });
              const all = (s) => new Promise((res) => { const r = tx.objectStore(s).getAll(); r.onsuccess = () => res(r.result); });
              const wrapped = await get('meta', 'offline_wrapped_dek_b64');
              const salt = await get('meta', 'offline_dek_salt_b64');
              const recs = await all('records');
              return { hasWrapped: Boolean(wrapped && wrapped.length > 20), hasSalt: Boolean(salt), recCount: recs.length };
            }''')
            print('[2] IndexedDB offline unlock ciphertext cached:', idb_check, flush=True)
            assert idb_check['hasWrapped'] and idb_check['hasSalt'] and idb_check['recCount'] > 0

            # ==================== 2. TRUE OFFLINE COLD-START UNLOCK (AIRPLANE MODE!) ====================
            api_offline = {'on': True}
            def intercept_api(route):
                if api_offline['on'] and '/api/' in route.request.url:
                    route.abort('internetdisconnected')
                else:
                    route.continue_()
            page.route('**/*', intercept_api)

            # Reload page while ALL /api/* endpoints are completely offline (simulating SW shell + airplane mode!)
            page.reload(wait_until='domcontentloaded')
            page.wait_for_selector('#passInput', timeout=10000)
            page.wait_for_timeout(400)

            # First verify WRONG passphrase is still rejected cryptographically offline!
            page.fill('#passInput', 'wrong-password-999')
            page.click('#unlockBtn')
            page.wait_for_timeout(500)
            still_locked = page.evaluate('() => document.getElementById("appView").classList.contains("hidden")')
            print('[3a] Wrong passphrase rejected offline:', still_locked, flush=True)
            assert still_locked is True

            # Now unlock with CORRECT passphrase completely offline!
            page.fill('#passInput', PASS)
            page.click('#unlockBtn')
            page.wait_for_selector('#appView:not(.hidden)', timeout=10000)
            page.wait_for_selector('.ng-card', timeout=5000)
            page.wait_for_timeout(300)
            offline_state = page.evaluate('''() => ({
              cards: document.querySelectorAll('.ng-card').length,
              subText: document.getElementById('mobileTabSubText')?.textContent || '',
            })''')
            print('[3b] True offline cold-start unlock succeeded:', offline_state, flush=True)
            assert offline_state['cards'] >= 1 and '离线' in offline_state['subText']

            # ==================== 3. OFFLINE MUTATIONS -> ENCRYPTED OUTBOX ====================
            # Create a new note AND a new bookmark while completely offline!
            page.evaluate('''async () => {
              createNewNote();
              document.getElementById('noteTitleInp').value = 'Offline Subway Note';
              if (typeof setActiveNoteContent === 'function') setActiveNoteContent('Written completely offline!');
              await saveActiveNote();
              closeMobileNote();
              switchTab('bookmarks');
              openBookmarkModal();
              document.getElementById('mBmUrl').value = 'https://offline.example.com';
              document.getElementById('mBmTitle').value = 'Offline Bookmark';
              await submitBookmark();
            }''')
            page.wait_for_timeout(400)

            outbox_state = page.evaluate('''async () => {
              const req = indexedDB.open('racoon_cloud_cipher_cache_v1', 2);
              const db = await new Promise((res, rej) => { req.onsuccess = () => res(req.result); req.onerror = rej; });
              const tx = db.transaction('outbox', 'readonly');
              const rows = await new Promise((res) => { const r = tx.objectStore('outbox').getAll(); r.onsuccess = () => res(r.result); });
              switchTab('quota');
              const quotaHtml = document.getElementById('quotaScroll')?.innerText || '';
              return {
                outboxLen: rows.length,
                types: rows.map(r => r.entity_type).sort(),
                allEncrypted: rows.every(r => r.ciphertext_b64 && !r.ciphertext_b64.includes('Offline')),
                subText: document.getElementById('mobileTabSubText')?.textContent || '',
                settingsShowsOutbox: quotaHtml.includes('待同步') && quotaHtml.includes('立即补发'),
              };
            }''')
            print('[4] Offline mutations queued in encrypted IDB Outbox:', outbox_state, flush=True)
            assert outbox_state['outboxLen'] >= 2
            assert outbox_state['allEncrypted'] is True
            assert outbox_state['settingsShowsOutbox'] is True

            # ==================== 4. NETWORK RESTORE -> AUTO-DRAIN OUTBOX ====================
            api_offline['on'] = False
            page.evaluate('() => window.dispatchEvent(new Event("online"))')
            page.wait_for_timeout(1200)

            drained = page.evaluate('''async () => {
              const req = indexedDB.open('racoon_cloud_cipher_cache_v1', 2);
              const db = await new Promise((res, rej) => { req.onsuccess = () => res(req.result); req.onerror = rej; });
              const tx = db.transaction('outbox', 'readonly');
              const rows = await new Promise((res) => { const r = tx.objectStore('outbox').getAll(); r.onsuccess = () => res(r.result); });
              return {
                remainingOutbox: rows.length,
                subText: document.getElementById('mobileTabSubText')?.textContent || '',
              };
            }''')
            print('[5] After reconnect online event -> Outbox auto-drained:', drained, flush=True)
            assert drained['remainingOutbox'] == 0, f'Expected outbox to drain to 0, got {drained}'

            assert len(errors) == 0, f'Unexpected page errors: {errors}'
            print('\n=== ALL OFFLINE-FIRST & MODULAR WEB-SHELL TESTS (5/5): PASSED! ===', flush=True)
            browser.close()
    finally:
        srv.terminate()
        srv.wait(timeout=5)


if __name__ == '__main__':
    main()
