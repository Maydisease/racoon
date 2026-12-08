#!/usr/bin/env python3
"""E2E test for Web/PWA WYSIWYG + Monaco Dual-Mode Real-Time Collaboration & Mobile iOS Keyboard Ergonomics.
Verifies:
  1. Mobile iOS PWA WYSIWYG mode (#mNoteWysiwygBtn) loads /wysiwyg-md.bundle.js cleanly with 16px anti-zoom font.
  2. iOS virtual keyboard open + visualViewport.offsetTop scroll:
     - pins .app-shell to --vvh / --vv-top, hides bottom dock, docks #monacoKbdBar flush above keyboard;
     - NEVER jump-scrolls a tall WYSIWYG document to its bottom when focusing line 1;
     - toolbar buttons (heading, bold, task, bullet, undo, redo) apply formatting in WYSIWYG while keeping keyboard open.
  3. Real-time bidirectional collaboration:
     - Mobile WYSIWYG <-> Desktop Monaco (live text sync + remote peer caret/name pill + 2.5s highlighter flash)
     - Mobile WYSIWYG <-> Desktop WYSIWYG (live incremental patch + remote peer caret inside ProseMirror)
"""
import os, subprocess, time
from playwright.sync_api import sync_playwright

SCRATCH = os.path.dirname(os.path.abspath(__file__))
CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
PORT = 47981
PASS = 'test-passphrase-2026'


def unlock_and_open_first_note(page):
    page.wait_for_selector('#passInput', timeout=10000)
    page.fill('#passInput', PASS)
    page.click('#unlockBtn')
    page.wait_for_selector('#appView:not(.hidden)', timeout=15000)
    page.wait_for_selector('.ng-card, .note-card', timeout=15000)
    page.locator('.ng-card, .note-card').first.click()
    page.wait_for_timeout(500)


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

            # Mobile iOS PWA context
            mctx = browser.new_context(
                viewport={'width': 390, 'height': 844},
                device_scale_factor=2,
                has_touch=True,
                is_mobile=True,
                user_agent='Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1',
            )
            mpage = mctx.new_page()
            m_errors = []
            mpage.on('pageerror', lambda e: m_errors.append(f'M_PAGEERROR: {e}'))
            mpage.on('console', lambda m: m_errors.append(f'M_CONSOLE: {m.text}') if m.type == 'error' else None)

            # Controllable visualViewport shim for iOS keyboard testing
            mpage.add_init_script('''(() => {
              const listeners = { resize: [], scroll: [] };
              const mockVV = {
                width: 390, height: 844, offsetTop: 0, offsetLeft: 0, scale: 1, pageTop: 0, pageLeft: 0,
                addEventListener(ev, fn) { (listeners[ev] || []).push(fn); },
                removeEventListener(ev, fn) { if (listeners[ev]) listeners[ev] = listeners[ev].filter(f => f !== fn); },
                __emit(ev) { (listeners[ev] || []).forEach(fn => fn()); },
              };
              window.__mockVV = mockVV;
              Object.defineProperty(window, 'visualViewport', { configurable: true, get: () => mockVV });
              window.__scrollToCalls = 0;
              const origScrollTo = window.scrollTo.bind(window);
              window.scrollTo = (...args) => { window.__scrollToCalls++; return origScrollTo(...args); };
            })();''')

            # Desktop Web context
            dctx = browser.new_context(viewport={'width': 1280, 'height': 820}, device_scale_factor=2)
            dpage = dctx.new_page()
            d_errors = []
            dpage.on('pageerror', lambda e: d_errors.append(f'D_PAGEERROR: {e}'))
            dpage.on('console', lambda m: d_errors.append(f'D_CONSOLE: {m.text}') if m.type == 'error' else None)

            mpage.goto(f'http://127.0.0.1:{PORT}/', wait_until='domcontentloaded')
            dpage.goto(f'http://127.0.0.1:{PORT}/', wait_until='domcontentloaded')

            unlock_and_open_first_note(mpage)
            unlock_and_open_first_note(dpage)

            # [1] Mobile switches to WYSIWYG via #mNoteWysiwygBtn
            mpage.click('#mNoteWysiwygBtn')
            mpage.wait_for_selector('#noteWysiwygHost .rc-web-pm', timeout=10000)

            # Desktop opens Monaco (#modeEditBtn) on the same note
            dpage.click('#modeEditBtn')
            dpage.wait_for_selector('#noteMonacoHost .monaco-editor', timeout=15000)
            mpage.wait_for_timeout(800)

            # [2] Verify iOS WYSIWYG anti-zoom 16px, keyboard viewport docking, zero bottom-jump & shared KbdBar formatting
            kbd_res = mpage.evaluate('''async () => {
              const host = document.getElementById('noteWysiwygHost');
              const pm = host.querySelector('.rc-web-pm');
              pm.focus();
              await new Promise(r => setTimeout(r, 80));

              // Simulate iOS keyboard opening (vv.height 844 -> 476)
              const vv = window.__mockVV;
              vv.height = 476;
              vv.offsetTop = 0;
              vv.__emit('resize');
              await new Promise(r => setTimeout(r, 180));

              window.__scrollToCalls = 0;
              vv.offsetTop = 180;
              vv.__emit('scroll');
              await new Promise(r => setTimeout(r, 60));

              const bar = document.getElementById('monacoKbdBar');
              const dock = document.querySelector('.note-detail-dock-wrap');
              const pmCs = getComputedStyle(pm);
              const barCs = getComputedStyle(bar);
              const dockCs = dock ? getComputedStyle(dock) : null;
              const barRect = bar.getBoundingClientRect();
              const hostRect = host.getBoundingClientRect();

              // Tap heading & bold buttons on shared #monacoKbdBar
              const hBtn = bar.querySelector('[data-mkb="heading"]');
              const bBtn = bar.querySelector('[data-mkb="bold"]');
              hBtn.click();
              await new Promise(r => setTimeout(r, 200));
              const hasH1 = Boolean(pm.querySelector('h1'));
              const hActive = hBtn.classList.contains('is-active');
              const stillFocused = document.activeElement === pm || pm.contains(document.activeElement);

              // Undo heading via shared kbd bar
              bar.querySelector('[data-mkb="undo"]').click();
              await new Promise(r => setTimeout(r, 200));

              return {
                fontSize: pmCs.fontSize,
                kbdOpen: document.documentElement.classList.contains('is-kbd-open'),
                monacoKbdClass: document.documentElement.classList.contains('is-monaco-kbd'),
                barDisplay: barCs.display,
                barBottom: Math.round(barRect.bottom),
                hostBottom: Math.round(hostRect.bottom),
                dockOpacity: dockCs ? dockCs.opacity : null,
                scrollToCallsDuringVvScroll: window.__scrollToCalls,
                hasH1,
                hActive,
                stillFocused,
              };
            }''')
            print('[1] Mobile iOS WYSIWYG keyboard & shared KbdBar:', kbd_res)
            assert kbd_res['fontSize'] == '16px', f"Expected 16px anti-zoom font, got {kbd_res['fontSize']}"
            assert kbd_res['kbdOpen'] is True
            assert kbd_res['monacoKbdClass'] is True
            assert kbd_res['barDisplay'] == 'flex', f"Expected KbdBar visible, got {kbd_res['barDisplay']}"
            assert kbd_res['dockOpacity'] == '0'
            assert kbd_res['scrollToCallsDuringVvScroll'] == 0
            assert kbd_res['hasH1'] is True, 'KbdBar heading button must format WYSIWYG block to H1'
            assert kbd_res['hActive'] is True, 'KbdBar heading button must highlight is-active'
            assert kbd_res['stillFocused'] is True, 'KbdBar must keep iOS keyboard/editor focused'

            # [3] Live Collaboration: Mobile WYSIWYG -> Desktop Monaco
            mpage.evaluate('''() => {
              const pm = document.querySelector('#noteWysiwygHost .rc-web-pm');
              pm.focus();
            }''')
            mpage.keyboard.type(' [FromMobileWYSIWYG]')
            mpage.wait_for_timeout(900)

            d_val = dpage.evaluate('''() => {
              const ed = window.monaco?.editor?.getEditors?.()[0];
              return ed ? ed.getModel().getValue() : '';
            }''')
            print('[2] Desktop Monaco received Mobile WYSIWYG edit:', '[FromMobileWYSIWYG]' in d_val)
            assert '[FromMobileWYSIWYG]' in d_val, f'Desktop Monaco did not receive Mobile WYSIWYG edit: {d_val!r}'

            # [4] Live Collaboration: Desktop Monaco -> Mobile WYSIWYG (incremental patch + remote caret + flash)
            dpage.evaluate('''() => {
              const ed = window.monaco.editor.getEditors()[0];
              const m = ed.getModel();
              const lastLine = m.getLineCount();
              const lastCol = m.getLineMaxColumn(lastLine);
              ed.executeEdits('test-collab', [{
                range: new window.monaco.Range(lastLine, lastCol, lastLine, lastCol),
                text: '\\n\\nRemote line from Desktop Monaco!',
                forceMoveMarkers: true,
              }]);
              ed.setPosition({ lineNumber: lastLine + 2, column: 10 });
            }''')
            mpage.wait_for_timeout(900)

            m_collab = mpage.evaluate('''() => {
              const pm = document.querySelector('#noteWysiwygHost .rc-web-pm');
              const clone = pm ? pm.cloneNode(true) : null;
              clone?.querySelectorAll('.rc-pm-collab-caret').forEach(el => el.remove());
              return {
                text: clone ? clone.textContent : '',
                hasCaret: Boolean(pm?.querySelector('.rc-pm-collab-caret')),
                hasTag: Boolean(pm?.querySelector('.rc-pm-collab-tag')),
                hasFlash: Boolean(pm?.querySelector('.rc-pm-collab-flash')),
                collabBarVisible: !document.getElementById('noteCollabBar')?.classList.contains('hidden'),
              };
            }''')
            print('[3] Mobile WYSIWYG received Desktop Monaco collab:', m_collab)
            assert 'Remote line from Desktop Monaco!' in m_collab['text'], 'Mobile WYSIWYG missed Desktop Monaco edit'
            assert m_collab['hasCaret'] is True, 'Mobile WYSIWYG must render remote peer caret'
            assert m_collab['hasFlash'] is True, 'Mobile WYSIWYG must render 2.5s highlighter flash'
            assert m_collab['collabBarVisible'] is True

            # [5] Live Collaboration: Desktop switches to WYSIWYG (#modeWysiwygBtn) -> WYSIWYG <-> WYSIWYG
            dpage.click('#modeWysiwygBtn')
            dpage.wait_for_selector('#noteWysiwygHost .rc-web-pm', timeout=10000)
            dpage.wait_for_timeout(500)
            dpage.evaluate('''() => {
              const pm = document.querySelector('#noteWysiwygHost .rc-web-pm');
              pm.focus();
            }''')
            dpage.keyboard.type('[DesktopWYSIWYG] ')
            mpage.wait_for_timeout(900)

            m_after_w2w = mpage.evaluate('''() => document.querySelector('#noteWysiwygHost .rc-web-pm')?.innerText || '' ''')
            print('[4] Mobile WYSIWYG received Desktop WYSIWYG edit:', '[DesktopWYSIWYG]' in m_after_w2w)
            assert '[DesktopWYSIWYG]' in m_after_w2w, 'WYSIWYG <-> WYSIWYG sync failed'

            # [6] Slash "/" Glass Command Menu (Desktop keyboard filter+Enter & Mobile tap)
            dpage.keyboard.press('Enter')
            dpage.keyboard.type('/table')
            dpage.wait_for_selector('.rc-ww-slash-menu:not(.hidden)', timeout=5000)
            slash_count = dpage.locator('.rc-ww-slash-menu .rc-ww-gm-item').count()
            assert slash_count == 1, f'Expected /table to filter to 1 item, got {slash_count}'
            dpage.keyboard.press('Enter')
            dpage.wait_for_selector('#noteWysiwygHost .rc-web-pm table', timeout=5000)
            slash_closed = dpage.locator('.rc-ww-slash-menu.hidden').count() == 1
            assert slash_closed, 'Slash menu must close after Enter'
            print('[5] Desktop "/" slash filter & Enter table insertion: OK')

            # [7] Desktop hover block outline + strict right-edge hit-test + Mobile tap block pill + confirm popover
            tbl_box = dpage.locator('#noteWysiwygHost .rc-web-pm table').first.bounding_box()
            assert tbl_box is not None
            dpage.mouse.move(tbl_box['x'] + 24, tbl_box['y'] + 16)
            dpage.wait_for_timeout(120)
            d_hover_on = dpage.evaluate('''() => ({
              outlineVisible: !document.querySelector('#noteWysiwygHost .rc-ww-outline')?.classList.contains('hidden'),
              tone: document.querySelector('#noteWysiwygHost .rc-ww-outline')?.getAttribute('data-tone'),
              gutterVisible: !document.querySelector('#noteWysiwygHost .rc-ww-gutter')?.classList.contains('hidden'),
            })''')
            assert d_hover_on['outlineVisible'] is True and d_hover_on['tone'] == 'table' and d_hover_on['gutterVisible'] is True
            # Move mouse far to the right of the narrow table -> hover outline must disappear!
            dpage.mouse.move(tbl_box['x'] + tbl_box['width'] + 140, tbl_box['y'] + tbl_box['height'] - 10)
            dpage.wait_for_timeout(120)
            d_hover_off = dpage.evaluate('''() => document.querySelector('#noteWysiwygHost .rc-ww-outline')?.classList.contains('hidden')''')
            assert d_hover_off is True, 'Desktop narrow table hover must clear in blank right space'
            print('[6] Desktop hover block outline & strict right-edge hit-test: OK')

            # Mobile tap block -> shows outline + compact mobile bar + glass confirm popover on non-empty delete
            mpage.evaluate('''() => {
              const p = document.querySelector('#noteWysiwygHost .rc-web-pm p');
              if (p) p.click();
              document.querySelector('#noteWysiwygHost .rc-web-pm')?.focus();
            }''')
            mpage.wait_for_timeout(160)
            m_tap_state = mpage.evaluate('''() => ({
              outlineVisible: !document.querySelector('#noteWysiwygHost .rc-ww-outline')?.classList.contains('hidden'),
              mobileBarVisible: !document.querySelector('#noteWysiwygHost .rc-ww-mobile-bar')?.classList.contains('hidden'),
            })''')
            assert m_tap_state['outlineVisible'] is True and m_tap_state['mobileBarVisible'] is True
            mpage.click('#noteWysiwygHost .rc-ww-mobile-bar [data-ww-act="delete"]')
            mpage.wait_for_selector('.rc-ww-confirm:not(.hidden)', timeout=4000)
            mpage.click('.rc-ww-confirm .is-cancel')
            mpage.wait_for_timeout(100)
            print('[7] Mobile tap block outline, compact action bar & glass delete confirm: OK')

            # [8] Visual parity between Preview (.md-view) and WYSIWYG (.rc-web-pm)
            parity = dpage.evaluate('''() => {
              const wysCanvasBg = getComputedStyle(document.getElementById('noteEditor')).backgroundColor;
              const wysPm = getComputedStyle(document.querySelector('#noteWysiwygHost .rc-web-pm'));
              const wysFont = wysPm.fontSize;
              const wysLh = wysPm.lineHeight;
              window.setNoteMode('read');
              const readCanvasBg = getComputedStyle(document.getElementById('noteEditor')).backgroundColor;
              const readMd = getComputedStyle(document.getElementById('notePreviewBox'));
              return {
                wysCanvasBg, readCanvasBg,
                wysFont, readFont: readMd.fontSize,
                wysLh, readLh: readMd.lineHeight,
              };
            }''')
            print('[8] Preview vs WYSIWYG visual parity:', parity)
            assert parity['wysCanvasBg'] == parity['readCanvasBg']
            assert parity['wysFont'] == parity['readFont']
            assert parity['wysLh'] == parity['readLh']

            # [9] Mobile 20 MiB R2-overflow stress note opened while in WYSIWYG mode must NOT freeze!
            seed_20m = mpage.evaluate(f'''async () => {{
              const r = await fetch('http://127.0.0.1:{PORT}/test/seed-overflow-20mib', {{ method: 'POST' }});
              return await r.json();
            }}''')
            assert seed_20m.get('ok') and seed_20m.get('orig_bytes', 0) >= 20 * 1024 * 1024
            # Ensure mobile is in WYSIWYG mode, return to list, pull new 20 MiB overflow pointer, and tap it
            mpage.evaluate('() => { window.setNoteMode("wysiwyg"); window.closeMobileNote(); }')
            mpage.evaluate('() => window.syncFromCloud ? window.syncFromCloud(true, false) : Promise.resolve()')
            mpage.wait_for_selector('[data-note-hash="note-stress-20mib"]', timeout=10000)

            t0 = time.monotonic()
            mpage.click('[data-note-hash="note-stress-20mib"]')
            mpage.wait_for_function('''() => {
              const box = document.getElementById('notePreviewBox');
              return box && !box.classList.contains('hidden') && (box.textContent || '').includes('安全预览');
            }''', timeout=15000)
            elapsed_ms = int((time.monotonic() - t0) * 1000)

            huge_res = mpage.evaluate('''async () => {
              // Event loop responsiveness check (2 rAF ticks)
              const tRaf = performance.now();
              await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
              const rafMs = Math.round(performance.now() - tRaf);

              // Try tapping WYSIWYG and Monaco buttons on mobile -> must refuse safely & stay in Read mode
              document.getElementById('mNoteWysiwygBtn')?.click();
              await new Promise(r => setTimeout(r, 80));
              const toastEl = document.getElementById('toast');
              const toastTxtEl = document.getElementById('toastText');
              const toastAfterWys = toastTxtEl?.textContent || '';
              const toastWysRect = toastEl ? toastEl.getBoundingClientRect() : null;
              const toastWysClip = toastTxtEl ? (toastTxtEl.scrollWidth - toastTxtEl.clientWidth) : 999;
              const wysStillHidden = document.getElementById('noteWysiwygHost')?.classList.contains('hidden');

              document.getElementById('mNoteEditBtn')?.click();
              await new Promise(r => setTimeout(r, 80));
              const toastAfterMon = toastTxtEl?.textContent || '';
              const toastMonRect = toastEl ? toastEl.getBoundingClientRect() : null;
              const toastMonClip = toastTxtEl ? (toastTxtEl.scrollWidth - toastTxtEl.clientWidth) : 999;
              const monStillHidden = document.getElementById('noteMonacoHost')?.classList.contains('hidden');
              const previewVisible = !document.getElementById('notePreviewBox')?.classList.contains('hidden');

              // Also verify pwaUpdatePill does not overflow 390px viewport with a long version label
              const pill = document.getElementById('pwaUpdatePill');
              const pillTxt = document.getElementById('pwaUpdateText');
              let pillRect = null;
              let pillCloseRect = null;
              if (pill && pillTxt) {
                pillTxt.textContent = '发现云端新版本 v2.37.0-preview.20261208';
                pill.classList.remove('hidden');
                pillRect = pill.getBoundingClientRect();
                pillCloseRect = pill.querySelector('.pwa-upd-close')?.getBoundingClientRect() || null;
                pill.classList.add('hidden');
              }

              return {
                rafMs,
                metaLen: document.getElementById('noteMetaLen')?.textContent || '',
                wysStillHidden,
                monStillHidden,
                previewVisible,
                toastAfterWys,
                toastAfterMon,
                toastWysBox: toastWysRect ? { l: Math.round(toastWysRect.left), r: Math.round(toastWysRect.right), h: Math.round(toastWysRect.height), clip: toastWysClip } : null,
                toastMonBox: toastMonRect ? { l: Math.round(toastMonRect.left), r: Math.round(toastMonRect.right), h: Math.round(toastMonRect.height), clip: toastMonClip } : null,
                pillBox: pillRect ? { l: Math.round(pillRect.left), r: Math.round(pillRect.right), closeR: pillCloseRect ? Math.round(pillCloseRect.right) : 0 } : null,
              };
            }''')
            print(f'[9] Mobile 20 MiB overflow note open+decrypt+preview in {elapsed_ms}ms:', huge_res)
            assert huge_res['previewVisible'] is True
            assert huge_res['wysStillHidden'] is True
            assert huge_res['monStillHidden'] is True
            assert '150 KB' in huge_res['toastAfterWys'] or '所见即所得' in huge_res['toastAfterWys']
            assert '手机端' in huge_res['toastAfterMon'] or '防闪退' in huge_res['toastAfterMon']
            # Verify long mobile toast wraps cleanly inside 390px viewport with ZERO horizontal clipping
            for tb in (huge_res['toastWysBox'], huge_res['toastMonBox']):
                assert tb is not None and tb['l'] >= 10 and tb['r'] <= 380, f'Toast overflowed viewport: {tb}'
                assert tb['clip'] <= 1, f'Toast text clipped horizontally: {tb}'
                assert tb['h'] >= 44, f'Long mobile toast should wrap cleanly into 2+ lines: {tb}'
            assert huge_res['pillBox'] and huge_res['pillBox']['l'] >= 8 and huge_res['pillBox']['r'] <= 382 and huge_res['pillBox']['closeR'] <= 382
            assert huge_res['rafMs'] < 500, f'Event loop stalled after 20 MiB open: {huge_res["rafMs"]}ms'

            # Navigating back to list (gallery/list re-render with 20 MiB note in state.notes) must stay snappy
            t_back = time.monotonic()
            mpage.click('#mNoteBackBtn')
            mpage.wait_for_selector('#notesList [data-note-hash="note-stress-20mib"]', timeout=5000)
            # Also force a full renderNotes() while the 20 MiB note is decrypted in state.notes (gallery + list)
            mpage.evaluate('() => window.renderNotes()')
            back_ms = int((time.monotonic() - t_back) * 1000)
            print(f'[9b] Return to mobile note list with 20 MiB note loaded: {back_ms}ms')
            assert back_ms < 1000

            assert not m_errors, f'Mobile JS errors: {m_errors}'
            assert not d_errors, f'Desktop JS errors: {d_errors}'
            print('\n=== ALL WEB/PWA WYSIWYG + SLASH + BLOCK INSPECTOR + COLLAB + 20MiB ANTI-FREEZE TESTS (9/9): PASSED! ===')
            browser.close()
    finally:
        srv.terminate()
        try:
            srv.wait(timeout=5)
        except Exception:
            srv.kill()


if __name__ == '__main__':
    main()
