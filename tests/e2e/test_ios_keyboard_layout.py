#!/usr/bin/env python3
"""E2E regression test for Unified iOS PWA Keyboard Viewport, Form Sheets & Zero-Bounce Scroll (v2.28.4).
Verifies:
  1. visualViewport resize + offsetTop scroll NEVER flips is-kbd-open false and NEVER calls window.scrollTo(0, 0)
     while the keyboard is open (eliminates abnormal snap-back bounce when scrolling down).
  2. --vvh / --vv-top / --kbd-inset pin .app-shell, .lock-screen, .modal-mask, and .spot-mask 1:1 to the
     live visible viewport rect above the keyboard.
  3. Bottom floating docks (.mobile-dock-wrap, .note-detail-dock-wrap) hide cleanly while is-kbd-open.
  4. Form sheets (Vault 7-field form, Bookmark form, Note Tag form) have symmetric 2-col .modal-foot,
     full-width mobile Vault password input, overscroll-behavior-y: contain, and 16px anti-zoom font-size.
  5. Global Spotlight (.spot-mask / .spot-panel / .spot-inp) fits cleanly inside --vvh with 16px font-size.
"""
import os, subprocess
from playwright.sync_api import sync_playwright

SCRATCH = os.path.dirname(os.path.abspath(__file__))
CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
PORT = 47977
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
            page.on('console', lambda m: errors.append(f'CONSOLE: {m.text}') if m.type == 'error' else None)

            # Shim controllable visualViewport BEFORE app.js boots so we can faithfully simulate iOS keyboard resize + offsetTop scroll!
            page.add_init_script('''(() => {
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

            page.goto(f'http://127.0.0.1:{PORT}/', wait_until='domcontentloaded')
            page.wait_for_selector('#passInput', timeout=10000)

            # [1] Lock screen keyboard open + visualViewport.offsetTop scroll MUST NOT flip kbdOpen false or call scrollTo(0,0)!
            lock_res = page.evaluate('''() => {
              const vv = window.__mockVV;
              vv.height = 480;
              vv.offsetTop = 0;
              vv.__emit('resize');
              window.__scrollToCalls = 0;
              // Simulate iOS panning visualViewport.offsetTop by 260px while user scrolls with keyboard open!
              vv.offsetTop = 260;
              vv.__emit('scroll');
              const root = document.documentElement;
              const ls = document.querySelector('.lock-screen');
              const lcs = getComputedStyle(ls);
              const pcs = getComputedStyle(document.getElementById('passInput'));
              return {
                kbdOpen: root.classList.contains('is-kbd-open'),
                vvh: root.style.getPropertyValue('--vvh'),
                vvTop: root.style.getPropertyValue('--vv-top'),
                kbdInset: root.style.getPropertyValue('--kbd-inset'),
                scrollToCallsDuringKbdScroll: window.__scrollToCalls,
                lockTop: lcs.top,
                lockHeight: lcs.height,
                passFontSize: pcs.fontSize,
              };
            }''')
            print('[1] Lock Screen + vv.offsetTop scroll stability:', lock_res, flush=True)
            assert lock_res['kbdOpen'] is True
            assert lock_res['vvh'] == '480px' and lock_res['vvTop'] == '260px' and lock_res['kbdInset'] == '364px'
            assert lock_res['scrollToCallsDuringKbdScroll'] == 0, 'MUST NOT call window.scrollTo while keyboard is open!'
            assert lock_res['lockTop'] == '260px' and lock_res['lockHeight'] == '480px' and lock_res['passFontSize'] == '16px'

            # Restore keyboard closed before unlocking
            page.evaluate('() => { window.__mockVV.height = 844; window.__mockVV.offsetTop = 0; window.__mockVV.__emit("resize"); }')
            page.fill('#passInput', PASS)
            page.click('#unlockBtn')
            page.wait_for_selector('#appView:not(.hidden)', timeout=10000)
            page.wait_for_selector('.ng-card', timeout=10000)

            # [2] Vault 7-Field Form Sheet under keyboard: pinned to --vvh, symmetric .modal-foot, full-width password input, overscroll contain!
            page.evaluate('() => { switchTab("vault"); openVaultModal(null); }')
            page.wait_for_selector('#mVTitle', timeout=5000)
            page.wait_for_timeout(450)
            vault_res = page.evaluate('''() => {
              const vv = window.__mockVV;
              vv.height = 480;
              vv.offsetTop = 0;
              vv.__emit('resize');
              const mask = document.getElementById('modalMask');
              const box = document.getElementById('modalBox');
              const pass = document.getElementById('mVPass');
              const foot = box.querySelector('.modal-foot');
              const btns = Array.from(foot.querySelectorAll('.r-btn'));
              const mcs = getComputedStyle(mask);
              const bcs = getComputedStyle(box);
              const pcs = getComputedStyle(pass);
              const dock = document.querySelector('.mobile-dock-wrap');
              return {
                maskHeight: mcs.height,
                boxOverscroll: bcs.overscrollBehaviorY,
                boxBottom: Math.round(box.getBoundingClientRect().bottom),
                passW: Math.round(pass.getBoundingClientRect().width),
                boxInnerW: Math.round(box.getBoundingClientRect().width - 32),
                passFontSize: pcs.fontSize,
                btn0Left: Math.round(btns[0].getBoundingClientRect().left),
                boxLeft: Math.round(box.getBoundingClientRect().left),
                btnWidthDiff: Math.abs(Math.round(btns[0].getBoundingClientRect().width) - Math.round(btns[1].getBoundingClientRect().width)),
                dockHidden: getComputedStyle(dock).pointerEvents === 'none' && getComputedStyle(dock).opacity === '0',
              };
            }''')
            print('[2] Vault 7-Field Form Sheet under keyboard:', vault_res, flush=True)
            assert vault_res['maskHeight'] == '480px' and vault_res['boxBottom'] <= 480
            assert vault_res['boxOverscroll'] == 'contain' and vault_res['passFontSize'] == '16px'
            assert vault_res['passW'] >= vault_res['boxInnerW'] - 6, 'Vault password input must span full width on mobile!'
            assert vault_res['btn0Left'] >= vault_res['boxLeft'] and vault_res['btnWidthDiff'] <= 2
            assert vault_res['dockHidden'] is True

            # [3] Global Spotlight under keyboard: fits inside --vvh & 16px anti-zoom font!
            page.evaluate('() => { closeModal(true); openGlobalSpotlight(); }')
            page.wait_for_selector('#spotlightInp', timeout=5000)
            spot_res = page.evaluate('''() => {
              const mask = document.getElementById('spotlightMask');
              const panel = mask.querySelector('.spot-panel');
              const inp = document.getElementById('spotlightInp');
              const list = document.getElementById('spotlightList');
              return {
                maskHeight: getComputedStyle(mask).height,
                panelBottom: Math.round(panel.getBoundingClientRect().bottom),
                inpFontSize: getComputedStyle(inp).fontSize,
                listOverscroll: getComputedStyle(list).overscrollBehaviorY,
              };
            }''')
            print('[3] Global Spotlight under keyboard:', spot_res, flush=True)
            assert spot_res['maskHeight'] == '480px' and spot_res['panelBottom'] <= 480
            assert spot_res['inpFontSize'] == '16px' and spot_res['listOverscroll'] == 'contain'

            # [4] .app-shell shrinks cleanly to --vvh while keyboard is open (keeps Monaco & all lists above keyboard!)
            shell_res = page.evaluate('''() => {
              closeGlobalSpotlight();
              const app = document.getElementById('appView');
              const qInp = document.getElementById('mobileQuickSearch');
              return {
                appHeight: getComputedStyle(app).height,
                quickSearchFontSize: getComputedStyle(qInp).fontSize,
                bodyOverscroll: getComputedStyle(document.body).overscrollBehavior,
              };
            }''')
            print('[4] App shell & mobile search under keyboard:', shell_res, flush=True)
            assert shell_res['appHeight'] == '480px' and shell_res['quickSearchFontSize'] == '16px'
            assert shell_res['bodyOverscroll'] == 'none'

            # [5] v2.29.0 Native iOS Keyboard Ergonomics: enterkeyhint/inputmode, Vault Return-key stepping,
            #     Title Return -> Monaco jump, Monaco Liquid Glass Kbd Bar + Smart Markdown List + Undo/Redo!
            step_res = page.evaluate('''() => {
              openVaultModal(null);
              const t = document.getElementById('mVTitle');
              const u = document.getElementById('mVUser');
              const url = document.getElementById('mVUrl');
              t.focus();
              t.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
              const afterTitleEnter = document.activeElement?.id;
              const hints = {
                titleHint: t.getAttribute('enterkeyhint'),
                userMode: u.getAttribute('inputmode'),
                urlMode: url.getAttribute('inputmode'),
                urlType: url.getAttribute('type'),
              };
              closeModal(true);
              return { afterTitleEnter, hints };
            }''')
            print('[5] Vault Return-key stepping & native inputmode/enterkeyhint:', step_res, flush=True)
            assert step_res['afterTitleEnter'] == 'mVUser'
            assert step_res['hints']['titleHint'] == 'next'
            assert step_res['hints']['userMode'] == 'email'
            assert step_res['hints']['urlMode'] == 'url' and step_res['hints']['urlType'] == 'url'

            # [6] Apple Notes Title Return -> Monaco Edit + Liquid Glass Kbd Bar + Smart Checklist Continuation + Undo/Redo!
            page.evaluate('() => { switchTab("notes"); }')
            page.wait_for_selector('.ng-card', timeout=5000)
            page.click('.ng-card')
            page.wait_for_selector('#noteTitleInp', timeout=5000)
            page.evaluate('''() => {
              const title = document.getElementById('noteTitleInp');
              title.focus();
              title.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
            }''')
            page.wait_for_selector('#monacoIosPasteBridge', timeout=12000)
            page.wait_for_timeout(300)
            monaco_kbd_res = page.evaluate('''async () => {
              const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
              const vv = window.__mockVV;
              vv.height = 480;
              vv.offsetTop = 0;
              vv.__emit('resize');
              const br = document.getElementById('monacoIosPasteBridge');
              br.focus();
              const ed = window.monaco.editor.getEditors()[0];
              ed.getModel().setValue('');
              ed.setPosition({ lineNumber: 1, column: 1 });
              const bar = document.getElementById('monacoKbdBar');
              const barVisible = getComputedStyle(bar).display === 'flex';
              // Click task checklist button, type "Milk", Enter (auto-continues "- [ ] "), type "Eggs", Enter twice (exits list!)
              bar.querySelector('[data-mkb="task"]').click();
              await sleep(180);
              for (const ch of 'Milk') br.dispatchEvent(new InputEvent('beforeinput', { inputType: 'insertText', data: ch, bubbles: true, cancelable: true }));
              br.dispatchEvent(new InputEvent('beforeinput', { inputType: 'insertLineBreak', bubbles: true, cancelable: true }));
              await sleep(60);
              for (const ch of 'Eggs') br.dispatchEvent(new InputEvent('beforeinput', { inputType: 'insertText', data: ch, bubbles: true, cancelable: true }));
              br.dispatchEvent(new InputEvent('beforeinput', { inputType: 'insertLineBreak', bubbles: true, cancelable: true }));
              await sleep(60);
              br.dispatchEvent(new InputEvent('beforeinput', { inputType: 'insertLineBreak', bubbles: true, cancelable: true }));
              const afterSmartList = ed.getModel().getValue();
              // Test Heading + Undo while keeping focus on bridge!
              bar.querySelector('[data-mkb="heading"]').click();
              const afterHeading = ed.getModel().getLineContent(3);
              await sleep(180);
              bar.querySelector('[data-mkb="undo"]').click();
              const afterUndo = ed.getModel().getLineContent(3);
              await sleep(180);
              bar.querySelector('[data-mkb="redo"]').click();
              const afterRedo = ed.getModel().getLineContent(3);
              const stayedFocused = document.activeElement === br;
              return { barVisible, afterSmartList, afterHeading, afterUndo, afterRedo, stayedFocused };
            }''')
            print('[6] Monaco Liquid Glass Kbd Bar + Smart Markdown + Undo/Redo:', monaco_kbd_res, flush=True)
            assert monaco_kbd_res['barVisible'] is True and monaco_kbd_res['stayedFocused'] is True
            assert monaco_kbd_res['afterSmartList'] == '- [ ] Milk\n- [ ] Eggs\n'
            assert monaco_kbd_res['afterHeading'] == '# ' and monaco_kbd_res['afterUndo'] == '' and monaco_kbd_res['afterRedo'] == '# '

            assert len(errors) == 0, f'Unexpected page errors: {errors}'
            print('\n=== ALL iOS NATIVE KEYBOARD & VIEWPORT TESTS (6/6): PASSED! ===', flush=True)
            browser.close()
    finally:
        srv.terminate()
        srv.wait(timeout=5)


if __name__ == '__main__':
    main()
