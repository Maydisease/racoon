#!/usr/bin/env python3
"""
Full-Stack Real E2E Verification:
  1. Starts REAL `cloud/worker.mjs` + `cloud/web-shell/*` on 127.0.0.1:47989 (SQLite D1 + R2).
  2. Runs REAL Rust Desktop `engine.rs` (`sync_now_with_options`, `gc_orphan_r2_assets`, `fetch_quota`)
     in an isolated temp `RACOON_DATA_DIR`:
       - 5 consecutive 1 MiB overflow edits -> R2 stays at 1 object (~1 MB, NOT 5 MB!)
       - Active + Trash images protected; unreferenced local zombie never uploaded
       - Real Worker Cron `scheduled()` reclaims removed image & tombstones `note_file_meta`
       - Desktop re-sync has 0 ping-pong re-upload
  3. With Desktop completely CLOSED, opens REAL Mobile iPhone PWA in Playwright against the
     EXACT SAME running `cloud/worker.mjs`:
       - Unlocks with passphrase -> opens note -> uploads a brand-new encrypted image to R2
       - Verifies `sync_asset_refs` tracks the new mobile image (Cron preserves it!)
       - Removes the image in mobile PWA & saves -> triggers REAL `worker.scheduled()` Cron
       - Verifies Worker autonomously deletes the removed mobile image from R2 with Desktop OFF!
"""
import json, os, shutil, subprocess, sys, tempfile, time, urllib.request
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
PORT = 47989
BASE = f'http://127.0.0.1:{PORT}'
PASS = 'real-e2e-pass-2026'


def http_json(method, path, body=None):
    data = json.dumps(body).encode('utf-8') if body is not None else None
    req = urllib.request.Request(
        f'{BASE}{path}',
        data=data,
        method=method,
        headers={'Content-Type': 'application/json'} if data is not None else {},
    )
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    with opener.open(req, timeout=15) as resp:
        return json.loads(resp.read().decode('utf-8'))


def main():
    tmp_dir = tempfile.mkdtemp(prefix='racoon-e2e-r2-gc-')
    env = os.environ.copy()
    env['WORKER_E2E_PORT'] = str(PORT)
    env['NO_PROXY'] = '127.0.0.1,localhost'
    env['no_proxy'] = '127.0.0.1,localhost'

    srv = subprocess.Popen(
        ['node', os.path.join(ROOT, 'tests/e2e/worker-real-server.mjs')],
        cwd=ROOT, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, env=env,
    )
    try:
        ready = False
        for _ in range(50):
            line = srv.stdout.readline()
            if 'REAL_WORKER_READY' in line:
                ready = True
                break
        assert ready, 'Real Worker server failed to start'
        print(f'[SETUP] Real Worker server listening at {BASE} (isolated data dir: {tmp_dir})')

        # Phase 1: Execute REAL Rust Desktop engine.rs integration test!
        rust_env = env.copy()
        rust_env['RACOON_DATA_DIR'] = tmp_dir
        rust_env['RACOON_E2E_WORKER_URL'] = BASE
        rust_env['RACOON_E2E_PASS'] = PASS
        rust_res = subprocess.run(
            ['cargo', 'test', '--locked', 'real_e2e_r2_auto_gc_with_worker', '--', '--ignored', '--nocapture'],
            cwd=os.path.join(ROOT, 'src-tauri'),
            env=rust_env,
            text=True,
            capture_output=True,
        )
        print(rust_res.stdout)
        if rust_res.returncode != 0:
            print(rust_res.stderr, file=sys.stderr)
            raise RuntimeError(f'Rust real E2E test failed with code {rust_res.returncode}')

        # Phase 2: Desktop is now completely CLOSED. Test REAL Mobile PWA (iPhone Safari viewport)
        # uploading an image into a note, then removing it, and Worker Cron autonomously cleaning R2!
        before_pwa = http_json('GET', '/__test/inspect')
        assert len(before_pwa['r2_assets']) == 2, f'Expected 2 R2 assets after Phase 1, got {before_pwa}'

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
            errs = []
            page.on('pageerror', lambda e: errs.append(f'PAGEERROR: {e}'))
            page.goto(f'{BASE}/', wait_until='domcontentloaded')
            page.wait_for_selector('#passInput', timeout=10000)
            page.fill('#passInput', PASS)
            page.click('#unlockBtn')
            page.wait_for_selector('#appView:not(.hidden)', timeout=15000)
            page.wait_for_selector('[data-note-hash="note-active-img-1"]', timeout=15000)

            # Open the normal note on Mobile PWA and upload a real PNG image via the actual #noteImagePicker flow!
            page.click('[data-note-hash="note-active-img-1"]')
            page.wait_for_timeout(400)
            page.click('#mNoteWysiwygBtn')
            page.wait_for_selector('#noteWysiwygHost .rc-web-pm', timeout=10000)

            # Create a real 1x1 PNG + padding file and upload via #noteImagePicker
            png_path = os.path.join(tmp_dir, 'mobile-photo.png')
            png_bytes = (
                b'\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01'
                b'\x08\x06\x00\x00\x00\x1f\x15\xc4\x89\x00\x00\x00\nIDATx\x9cc`\x00\x00'
                b'\x00\x02\x00\x01H\xaf\xa4q\x00\x00\x00\x00IEND\xaeB`\x82'
            ) + (b'\x00' * 2048)
            with open(png_path, 'wb') as f:
                f.write(png_bytes)

            page.set_input_files('#noteImagePicker', png_path)
            # Wait until R2 receives the 3rd encrypted object AND push completes!
            mobile_hash = None
            ref_synced = False
            for _ in range(40):
                ins = http_json('GET', '/__test/inspect')
                if len(ins['r2_assets']) >= 3:
                    known = {a['hash'] for a in before_pwa['r2_assets']}
                    new_hashes = [a['hash'] for a in ins['r2_assets'] if a['hash'] not in known]
                    if new_hashes:
                        mobile_hash = new_hashes[0]
                        # Also wait for sync_asset_refs to include mobile_hash
                        if any(r['asset_hash'] == mobile_hash for r in ins['ref_rows']):
                            ref_synced = True
                            break
                page.wait_for_timeout(200)

            assert mobile_hash is not None and ref_synced, (
                f'Mobile PWA did not upload image & record asset_refs! '
                f'mobile_hash={mobile_hash}, ref_synced={ref_synced}, ins={http_json("GET", "/__test/inspect")}'
            )
            print(f'[PWA-E2E-E1] Mobile PWA uploaded encrypted image {mobile_hash[:12]} and synced asset_refs to Worker!')

            # Backdate 20 min and fire REAL Worker Cron while image is STILL in the note -> MUST BE PRESERVED!
            ins_pre_cron = http_json('GET', '/__test/inspect')
            http_json('POST', '/__test/backdate', {'delta_ms': 20 * 60 * 1000})
            http_json('POST', '/__test/cron')
            ins_keep = http_json('GET', '/__test/inspect')
            assert any(a['hash'] == mobile_hash for a in ins_keep['r2_assets']), (
                f'Active mobile image {mobile_hash} must survive Cron!\n'
                f'PRE_CRON={json.dumps(ins_pre_cron, ensure_ascii=False)}\n'
                f'POST_CRON={json.dumps(ins_keep, ensure_ascii=False)}'
            )
            print('[PWA-E2E-E2] Real Worker Cron preserved active mobile PWA image!')

            # Now remove the image from the note in Mobile PWA (switch to source or set content & save) with Desktop OFF!
            page.evaluate('''async () => {
              window.setNoteMode('read');
              // Clear image markdown and save via real saveActiveNote()
              const nBtn = document.getElementById('mNoteEditBtn');
              nBtn?.click();
              await new Promise(r => setTimeout(r, 800));
            }''')
            page.wait_for_selector('#noteMonacoHost .monaco-editor', timeout=10000)
            page.evaluate('''async () => {
              window.setNoteMode('wysiwyg');
              await new Promise(r => setTimeout(r, 300));
              // Select all in WYSIWYG and replace with plain text (removes image)
              const pm = document.querySelector('#noteWysiwygHost .rc-web-pm');
              pm.focus();
              document.execCommand('selectAll');
              document.execCommand('insertText', false, 'Mobile note after removing photo');
              await new Promise(r => setTimeout(r, 200));
              await window.saveActiveNote(false);
            }''')

            # Wait for sync_asset_refs to drop mobile_hash
            dropped = False
            for _ in range(30):
                ins = http_json('GET', '/__test/inspect')
                if not any(r['asset_hash'] == mobile_hash for r in ins['ref_rows']):
                    dropped = True
                    break
                page.wait_for_timeout(150)
            assert dropped, 'Mobile PWA save did not remove mobile_hash from cloud sync_asset_refs!'

            # Fire REAL Worker Cron (Desktop STILL completely closed!) -> mobile_hash MUST be deleted from R2!
            http_json('POST', '/__test/backdate', {'delta_ms': 20 * 60 * 1000})
            http_json('POST', '/__test/cron')
            ins_after_pwa_cron = http_json('GET', '/__test/inspect')
            assert not any(a['hash'] == mobile_hash for a in ins_after_pwa_cron['r2_assets']), (
                f'Worker Cron MUST autonomously delete removed mobile PWA image! Got: {ins_after_pwa_cron["r2_assets"]}'
            )
            assert len(ins_after_pwa_cron['r2_assets']) == 2
            print('[PWA-E2E-E3] With Desktop OFF, Mobile PWA removed image -> Worker Cron autonomously deleted it from R2!')

            assert not errs, f'Mobile PWA errors: {errs}'
            browser.close()

        print('\n=== FULL-STACK REAL E2E (RUST DESKTOP + CLOUD WORKER.MJS + MOBILE PWA): 100% PASSED! ===')
    finally:
        srv.terminate()
        try:
            srv.wait(timeout=5)
        except Exception:
            srv.kill()
        shutil.rmtree(tmp_dir, ignore_errors=True)


if __name__ == '__main__':
    main()
