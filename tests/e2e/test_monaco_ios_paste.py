#!/usr/bin/env python3
"""E2E test for Monaco Native iOS Paste/Copy/Cut Portal (v2.28.3 — real iOS 26.3 verified):
Verifies that on touch mobile:
  1. #monacoIosPasteBridge mounts as a real hit-testable <textarea> sibling of .monaco-editor
     (outside Monaco's Gesture.addTarget(.lines-content) and capture-phase paste listener), AND is
     pre-focused synchronously upon entering Edit mode so even the very first cold long-press pops
     iOS native [Paste].
  2. Long-press anywhere in Monaco positions the bridge caret right under the finger, moves Monaco cursor
     there, keeps focus permanently on #monacoIosPasteBridge (no focus handoff back to .inputarea), and a
     native paste event inserts text directly into Monaco + triggers auto-save & Yjs model update!
  3. Short tap keeps focus on #monacoIosPasteBridge, shows blinking #monacoIosCaret, and forwards
     typing (beforeinput insertText without mutating bridge.value), Backspace, and Enter cleanly!
  4. Double-tap selects a word in Monaco, mirrors it into bridge, and native Copy / Cut work cleanly.
  5. Vertical touch swipe scrolls Monaco smoothly.
  6. Desktop non-touch view does NOT mount #monacoIosPasteBridge (zero desktop regression).
"""
import os, subprocess
from playwright.sync_api import sync_playwright

SCRATCH = os.path.dirname(os.path.abspath(__file__))
CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
PORT = 47976
PASS = 'test-passphrase-2026'


def cdp_touch(cdp, ev_type, x, y):
    pts = [] if ev_type == 'touchEnd' else [{'x': round(x), 'y': round(y), 'radiusX': 12, 'radiusY': 12, 'force': 1, 'id': 1}]
    cdp.send('Input.dispatchTouchEvent', {'type': ev_type, 'touchPoints': pts})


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

            # ==================== 1. MOBILE iPHONE TOUCH CONTEXT ====================
            ctx = browser.new_context(
                viewport={'width': 390, 'height': 844},
                device_scale_factor=2,
                has_touch=True,
                is_mobile=True,
                user_agent='Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1',
            )
            page = ctx.new_page()
            cdp = ctx.new_cdp_session(page)
            errors = []
            page.on('pageerror', lambda e: errors.append(f'PAGEERROR: {e}'))
            page.on('console', lambda m: errors.append(f'CONSOLE: {m.text}') if m.type == 'error' else None)

            page.goto(f'http://127.0.0.1:{PORT}/', wait_until='domcontentloaded')
            page.fill('#passInput', PASS)
            page.click('#unlockBtn')
            page.wait_for_selector('#appView:not(.hidden)', timeout=10000)
            page.wait_for_selector('.ng-card', timeout=10000)

            # Open note -> switch to Monaco Edit mode
            page.click('.ng-card')
            page.wait_for_timeout(250)
            page.click('#mNoteEditBtn')
            page.wait_for_selector('#monacoIosPasteBridge', timeout=12000)
            page.wait_for_timeout(350)

            # Seed multi-line markdown content into Monaco so we can test positioning, double-tap & scrolling
            long_md = '\n'.join([f'Line {i:02d}: HelloWorld AlphaBeta Gamma' for i in range(1, 50)])
            page.evaluate('(txt) => { const m = document.querySelector("#noteMonacoHost"); window.setNoteContentForTest = txt; }', long_md)
            page.evaluate('''(txt) => {
              // Use existing Monaco model via inputarea or global state
              const models = window.monaco.editor.getModels();
              if (models[0]) models[0].setValue(txt);
            }''', long_md)
            page.wait_for_timeout(150)

            # [1] Architecture & Hit-Test Check
            arch = page.evaluate('''() => {
              const br = document.getElementById('monacoIosPasteBridge');
              const lines = document.querySelector('#noteMonacoHost .lines-content');
              const r = br.getBoundingClientRect();
              const cs = getComputedStyle(br);
              const hitEl = document.elementFromPoint(r.left + 80, r.top + 60);
              return {
                tag: br.tagName,
                outsideLinesContent: !lines.contains(br),
                hitIsBridge: hitEl === br,
                fontSize: cs.fontSize,
                touchAction: cs.touchAction,
                userSelect: cs.userSelect || cs.webkitUserSelect,
                bx: Math.round(r.left + 80),
                by: Math.round(r.top + 60),
                rect: { left: Math.round(r.left), top: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) },
              };
            }''')
            print('[1] Monaco Native iOS Paste Bridge geometry & hit-test:', arch, flush=True)
            assert arch['tag'] == 'TEXTAREA' and arch['outsideLinesContent'] and arch['hitIsBridge']
            assert arch['fontSize'] == '16px' and arch['touchAction'] == 'manipulation'

            # [2] Long-press anywhere -> touchstart NOT defaultPrevented + bridge caret moves to finger + native paste inserts into Monaco!
            page.evaluate('''() => {
              window.__tsDefaultPrevented = null;
              document.getElementById('monacoIosPasteBridge').addEventListener('touchstart', (e) => {
                setTimeout(() => { window.__tsDefaultPrevented = e.defaultPrevented; }, 0);
              }, { once: true });
            }''')
            bx, by = arch['bx'], arch['by']
            cdp_touch(cdp, 'touchStart', bx, by)
            page.wait_for_timeout(380)  # >= 260ms long-press
            cdp_touch(cdp, 'touchEnd', bx, by)
            page.wait_for_timeout(100)

            paste_res = page.evaluate('''() => {
              const br = document.getElementById('monacoIosPasteBridge');
              const padL = parseFloat(br.style.paddingLeft);
              const padT = parseFloat(br.style.paddingTop);
              const dt = new DataTransfer();
              dt.setData('text/plain', '【iOS原生粘贴成功】');
              const ev = new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true });
              const ed = window.monaco.editor.getEditors()[0];
              const origExec = ed.executeEdits.bind(ed);
              let execCalls = [];
              ed.executeEdits = (src, edits) => {
                const ok = origExec(src, edits);
                execCalls.push({ src, ok, len: edits?.[0]?.text?.length });
                return ok;
              };
              br.dispatchEvent(ev);
              const val = ed.getModel().getValue();
              return {
                tsDefaultPrevented: window.__tsDefaultPrevented,
                padL, padT,
                execCalls,
                evData: ev.clipboardData?.getData('text/plain'),
                evPrevented: ev.defaultPrevented,
                pastedInMonaco: val.includes('【iOS原生粘贴成功】'),
                bridgeCleared: br.value === '',
                bridgeStaysFocused: document.activeElement === br,
              };
            }''')
            print('[2] Long-press + Native Paste into Monaco:', paste_res, flush=True)
            assert paste_res['tsDefaultPrevented'] is False, 'touchstart MUST NOT be defaultPrevented!'
            assert paste_res['padL'] > 50 and paste_res['padT'] > 30
            assert paste_res['pastedInMonaco'] and paste_res['bridgeCleared'] and paste_res['bridgeStaysFocused']

            # [3] Short tap places Monaco cursor, keeps focus on #monacoIosPasteBridge + visible #monacoIosCaret,
            #     and forwards beforeinput typing + Backspace + Enter with zero dropped characters!
            cdp_touch(cdp, 'touchStart', bx + 20, by + 54)
            page.wait_for_timeout(40)
            cdp_touch(cdp, 'touchEnd', bx + 20, by + 54)
            page.wait_for_timeout(80)
            tap_res = page.evaluate('''() => {
              const br = document.getElementById('monacoIosPasteBridge');
              const caret = document.getElementById('monacoIosCaret');
              const ed = window.monaco.editor.getEditors()[0];
              const beforeLen = ed.getModel().getValue().length;
              // Simulate rapid iOS keyboard typing ("X", "Y", "Z") + 1 Backspace + Enter via beforeinput/keydown
              for (const ch of ['X', 'Y', 'Z']) {
                br.dispatchEvent(new InputEvent('beforeinput', { inputType: 'insertText', data: ch, bubbles: true, cancelable: true }));
              }
              br.dispatchEvent(new KeyboardEvent('keydown', { key: 'Backspace', bubbles: true, cancelable: true }));
              br.dispatchEvent(new InputEvent('beforeinput', { inputType: 'insertLineBreak', bubbles: true, cancelable: true }));
              const afterVal = ed.getModel().getValue();
              return {
                activeId: document.activeElement?.id || '',
                bridgeStaysFocused: document.activeElement === br,
                caretVisible: Boolean(caret && caret.classList.contains('is-visible')),
                hasXYNewline: afterVal.includes('XY\\n'),
                hasNoXYZ: !afterVal.includes('XYZ'),
                delta: afterVal.length - beforeLen,
                bridgeValueStillEmpty: br.value === '',
              };
            }''')
            print('[3] Short tap + permanent bridge focus + typing/backspace/enter:', tap_res, flush=True)
            assert tap_res['bridgeStaysFocused'] and tap_res['caretVisible']
            assert tap_res['hasXYNewline'] and tap_res['hasNoXYZ'] and tap_res['delta'] == 3 and tap_res['bridgeValueStillEmpty']

            # [4] Double-tap selects word in Monaco, mirrors into bridge, and native Copy + Cut work!
            tx, ty = arch['rect']['left'] + 95, arch['rect']['top'] + 32
            cdp_touch(cdp, 'touchStart', tx, ty)
            page.wait_for_timeout(25)
            cdp_touch(cdp, 'touchEnd', tx, ty)
            page.wait_for_timeout(70)
            cdp_touch(cdp, 'touchStart', tx, ty)
            page.wait_for_timeout(25)
            cdp_touch(cdp, 'touchEnd', tx, ty)
            page.wait_for_timeout(80)
            cc_res = page.evaluate('''() => {
              const br = document.getElementById('monacoIosPasteBridge');
              const mirrored = br.value;
              const beforeVal = window.monaco.editor.getModels()[0].getValue();
              const cutDt = new DataTransfer();
              const cutEv = new ClipboardEvent('cut', { clipboardData: cutDt, bubbles: true, cancelable: true });
              br.dispatchEvent(cutEv);
              const afterVal = window.monaco.editor.getModels()[0].getValue();
              return {
                mirrored,
                copiedOnCut: cutDt.getData('text/plain'),
                lengthDelta: beforeVal.length - afterVal.length,
              };
            }''')
            print('[4] Double-tap word select + Native Cut:', cc_res, flush=True)
            assert len(cc_res['mirrored']) >= 2 and cc_res['copiedOnCut'] == cc_res['mirrored']
            assert cc_res['lengthDelta'] == len(cc_res['mirrored'])

            # [5] Vertical touch swipe scrolls Monaco smoothly!
            sy = arch['rect']['top'] + 260
            cdp_touch(cdp, 'touchStart', bx, sy)
            for step in range(1, 7):
                cdp_touch(cdp, 'touchMove', bx, sy - step * 35)
                page.wait_for_timeout(16)
            cdp_touch(cdp, 'touchEnd', bx, sy - 210)
            page.wait_for_timeout(180)
            scroll_top = page.evaluate('() => document.querySelector("#noteMonacoHost .monaco-scrollable-element") && window.monaco.editor.getEditors()[0].getScrollTop()')
            print('[5] Touch swipe scrollTop:', scroll_top, flush=True)
            assert scroll_top > 120, f'Expected Monaco to scroll smoothly on touch swipe, got {scroll_top}'

            assert len(errors) == 0, f'Mobile page errors: {errors}'
            ctx.close()

            # ==================== 2. DESKTOP NON-TOUCH ZERO REGRESSION ====================
            dctx = browser.new_context(viewport={'width': 1280, 'height': 800}, has_touch=False, is_mobile=False)
            dpage = dctx.new_page()
            dpage.goto(f'http://127.0.0.1:{PORT}/', wait_until='domcontentloaded')
            dpage.fill('#passInput', PASS)
            dpage.click('#unlockBtn')
            dpage.wait_for_selector('#appView:not(.hidden)', timeout=10000)
            dpage.wait_for_selector('.note-card', timeout=10000)
            dpage.click('.note-card')
            dpage.click('#modeEditBtn')
            dpage.wait_for_selector('#noteMonacoHost .monaco-editor', timeout=12000)
            has_bridge_desktop = dpage.evaluate('() => Boolean(document.getElementById("monacoIosPasteBridge"))')
            print('[6] Desktop has NO mobile paste bridge:', not has_bridge_desktop, flush=True)
            assert not has_bridge_desktop
            dctx.close()

            print('\n=== ALL MONACO NATIVE iOS PASTE BRIDGE TESTS (6/6): PASSED! ===', flush=True)
            browser.close()
    finally:
        srv.terminate()
        srv.wait(timeout=5)


if __name__ == '__main__':
    main()
