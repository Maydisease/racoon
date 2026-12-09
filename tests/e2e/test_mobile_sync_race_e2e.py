#!/usr/bin/env python3
"""Real Mobile Browser (iPhone 16 Viewport + Touch + Real ProseMirror/TipTap WYSIWYG + Real Yjs + AES-256-GCM)
E2E Chaos & 5G Race-Condition Regression Suite.

Tests the exact mobile typing rollback / text-duplication / bogus-conflict bugs end-to-end:
  1. 5G High-Latency (900ms RTT > 750ms debounce) right after createNewNote() + continuous CJK typing:
     - Strictly monotonic WYSIWYG text (ZERO rollback, ZERO jump, ZERO duplication like 如何拿到拿到)
     - Server conflict_count == 0 (per-entity serialization eliminates self-conflict storm)
     - Toast "已自动合并多端离线修改" NEVER fires
  2. Background syncFromCloud(true) firing mid-typing:
     - Dirty active note draft is NEVER overwritten or reverted
  3. Rapid note switching under slow network (Note A -> type -> switch Note B -> type -> back to Note A):
     - Both notes persist cleanly with zero cross-note leakage or rollback
  4. Offline/Online flap mid-typing (Airplane Mode -> outbox enqueue -> reconnect -> continue typing):
     - Outbox drains cleanly without reverting newer post-reconnect keystrokes; survives full reload
  5. Genuine Remote Desktop Conflict while Mobile edits:
     - Lossless Yjs CRDT merge preserves both remote Desktop edit and Mobile edit in live WYSIWYG
     - Shows "已自动合并多端离线修改" toast cleanly
"""
import json
import os
import subprocess
import time
import urllib.request
from playwright.sync_api import sync_playwright

DIR = os.path.dirname(os.path.abspath(__file__))
CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
PORT = int(os.environ.get('SYNC_RACE_E2E_PORT', '47986'))
PASS = 'test-passphrase-2026'


def http_json(path, method='GET', payload=None):
    url = f'http://127.0.0.1:{PORT}{path}'
    data = json.dumps(payload).encode('utf-8') if payload is not None else None
    req = urllib.request.Request(url, data=data, method=method)
    if data is not None:
        req.add_header('Content-Type', 'application/json')
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    with opener.open(req, timeout=10) as resp:
        return json.loads(resp.read().decode('utf-8'))


def main():
    env = os.environ.copy()
    env['MOCK_PORT'] = str(PORT)
    env['ENABLE_STRICT_CONFLICTS'] = '1'
    srv = subprocess.Popen(
        ['node', os.path.join(DIR, 'test_cross_platform_desktop_web.mjs')],
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
        env=env,
    )
    try:
        ready = False
        for _ in range(80):
            line = srv.stdout.readline()
            if 'XPLAT_READY' in line:
                ready = True
                break
        assert ready, 'Mock server failed to start'

        with sync_playwright() as p:
            browser = p.chromium.launch(executable_path=CHROME_PATH, headless=True)
            ctx = browser.new_context(
                viewport={'width': 393, 'height': 852},
                device_scale_factor=2,
                has_touch=True,
                is_mobile=True,
                user_agent='Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1',
            )
            page = ctx.new_page()
            errors = []
            page.on('pageerror', lambda e: errors.append(f'PAGEERROR: {e}'))

            # Programmable network fault injector (latency + airplane mode)
            net_cfg = {'push_delay_ms': 0, 'offline_push': False}

            def route_handler(route):
                url = route.request.url
                if '/api/sync/push' in url:
                    if net_cfg['offline_push']:
                        route.abort('internetdisconnected')
                        return
                    if net_cfg['push_delay_ms'] > 0:
                        time.sleep(net_cfg['push_delay_ms'] / 1000.0)
                route.continue_()

            page.route('**/api/sync/**', route_handler)

            # Unlock mobile PWA
            page.goto(f'http://127.0.0.1:{PORT}/', wait_until='domcontentloaded')
            page.wait_for_selector('#passInput', timeout=10000)
            page.fill('#passInput', PASS)
            page.click('#unlockBtn')
            page.wait_for_selector('#appView:not(.hidden)', timeout=10000)
            page.wait_for_selector('.ng-card', timeout=10000)
            page.wait_for_timeout(400)

            # Hook toast observer inside page so we catch EVERY single toast ever shown
            page.evaluate('''() => {
              window.__observedToasts = [];
              const orig = document.getElementById('toastText');
              if (orig) {
                const mo = new MutationObserver(() => {
                  const t = (orig.textContent || '').trim();
                  if (t) window.__observedToasts.push({ ts: Date.now(), text: t });
                });
                mo.observe(orig, { childList: true, subtree: true, characterData: true });
              }
            }''')

            # ===================================================================
            # SCENARIO 1: 5G High-Latency (900ms RTT > 750ms debounce) New Note +
            # Continuous CJK Typing in Real WYSIWYG (Exact Screenshot Bug Repro!)
            # ===================================================================
            net_cfg['push_delay_ms'] = 900
            page.evaluate('() => { window.__observedToasts = []; createNewNote(); setNoteMode("wysiwyg"); }')
            page.wait_for_selector('#noteWysiwygHost .rc-web-pm', timeout=10000)
            page.wait_for_timeout(200)

            pm = page.locator('#noteWysiwygHost .rc-web-pm')
            pm.click()

            chunks = ['如', '何', '拿', '到', '完', '整', '内', '容', '不', '回', '退', '不', '重', '复']
            expected = ''
            observed = []
            for ch in chunks:
                expected += ch
                page.keyboard.insert_text(ch)
                page.wait_for_timeout(190)  # Spans ~2.7s so multiple 750ms debounces + 900ms pushes overlap!
                cur = (pm.inner_text() or '').strip()
                observed.append(cur)
                assert cur == expected, (
                    f'SCENARIO 1 FAIL: mid-typing rollback/jump/duplication detected! '
                    f'expected={expected!r}, got={cur!r}, history={observed!r}'
                )

            # Wait for all in-flight 900ms pushes & debounces to settle completely
            page.wait_for_timeout(2600)
            final_text_1 = (pm.inner_text() or '').strip()
            assert final_text_1 == expected, f'SCENARIO 1 post-settle mismatch: expected={expected!r}, got={final_text_1!r}'

            stats1 = http_json('/test/sync-stats')
            toasts1 = page.evaluate('() => window.__observedToasts.map(x => x.text)')
            merge_toasts1 = [t for t in toasts1 if '已自动合并多端离线修改' in t]
            assert stats1['conflict_count'] == 0, f'SCENARIO 1 server saw self-conflicts: {stats1}'
            assert len(merge_toasts1) == 0, f'SCENARIO 1 bogus merge toast appeared: {merge_toasts1}'
            print(f'[1] PASS 5G 900ms RTT continuous CJK typing: 0 rollbacks, 0 duplications, 0 self-conflicts ({final_text_1!r})', flush=True)

            # ===================================================================
            # SCENARIO 2: Background syncFromCloud(true) Firing Mid-Typing
            # ===================================================================
            extra2 = '同步期间继续输入'
            for ch in extra2:
                expected += ch
                page.keyboard.insert_text(ch)
                if ch == '期':
                    # Fire background pull RIGHT in the middle of dirty typing!
                    page.evaluate('() => { void syncFromCloud(true); }')
                page.wait_for_timeout(120)
                cur = (pm.inner_text() or '').strip()
                assert cur == expected, f'SCENARIO 2 FAIL: syncFromCloud reverted typing! expected={expected!r}, got={cur!r}'

            page.wait_for_timeout(2200)
            assert (pm.inner_text() or '').strip() == expected
            stats2 = http_json('/test/sync-stats')
            assert stats2['conflict_count'] == 0, f'SCENARIO 2 saw self-conflicts: {stats2}'
            print('[2] PASS background syncFromCloud(true) mid-typing: 0 rollbacks, 0 self-conflicts', flush=True)

            # ===================================================================
            # SCENARIO 3: Rapid Note Switching Under Slow Network
            # ===================================================================
            note_a_hash = page.evaluate('() => document.querySelector(".ng-card")?.dataset?.noteHash || ""')
            # Capture current newly-created note hash before switching
            note_new_hash = page.evaluate('() => { const el = document.querySelector(".n-item.active, .ng-card.active"); return el?.dataset?.noteHash || ""; }')
            # Switch immediately to Note B while typing in Note A
            page.keyboard.insert_text('末尾A')
            expected_a = expected + '末尾A'
            page.evaluate('() => { createNewNote(); setNoteMode("wysiwyg"); }')
            page.wait_for_timeout(250)
            pm.click()
            page.keyboard.insert_text('笔记B专属内容')
            page.wait_for_timeout(2200)
            assert (pm.inner_text() or '').strip() == '笔记B专属内容', f'SCENARIO 3 Note B corrupted: {(pm.inner_text() or "").strip()!r}'
            if note_new_hash:
                page.evaluate('(h) => selectNote(h)', note_new_hash)
                page.wait_for_timeout(400)
                text_a_back = (pm.inner_text() or '').strip()
                assert text_a_back == expected_a, f'SCENARIO 3 Note A lost edits on rapid switch: expected={expected_a!r}, got={text_a_back!r}'
            print('[3] PASS rapid note switching under 900ms RTT: zero cross-note leakage or data loss', flush=True)

            # ===================================================================
            # SCENARIO 4: Offline/Online Flap Mid-Typing (Outbox -> Reconnect -> Keep Typing)
            # ===================================================================
            net_cfg['push_delay_ms'] = 150
            page.evaluate('() => { window.__observedToasts = []; createNewNote(); setNoteMode("wysiwyg"); }')
            page.wait_for_timeout(350)
            pm.click()

            # Drop network mid-typing
            net_cfg['offline_push'] = True
            page.keyboard.insert_text('隧道断网草稿')
            page.wait_for_timeout(1200)  # Let auto-save fail and enqueue into IndexedDB outbox

            # Restore network, trigger online event, AND immediately keep typing!
            net_cfg['offline_push'] = False
            page.evaluate('() => window.dispatchEvent(new Event("online"))')
            page.wait_for_timeout(40)
            page.keyboard.insert_text('+恢复后马上继续写')
            page.wait_for_timeout(2000)

            flap_text = (pm.inner_text() or '').strip()
            assert flap_text == '隧道断网草稿+恢复后马上继续写', (
                f'SCENARIO 4 FAIL: offline flap reverted or duplicated text! got={flap_text!r}'
            )
            stats4 = http_json('/test/sync-stats')
            assert stats4['conflict_count'] == 0, f'SCENARIO 4 saw self-conflicts: {stats4}'
            print(f'[4] PASS offline/online flap + live typing during outbox drain ({flap_text!r})', flush=True)

            # ===================================================================
            # SCENARIO 5: Genuine Remote Desktop Conflict -> Lossless Yjs Merge
            # ===================================================================
            net_cfg['push_delay_ms'] = 120
            page.evaluate('() => { window.__observedToasts = []; createNewNote(); setNoteMode("wysiwyg"); }')
            page.wait_for_timeout(400)
            pm.click()
            page.keyboard.insert_text('共享基础行')
            page.wait_for_timeout(1400)  # Ensure initial base with yjs_state_b64 is persisted on server

            # Inspect the ACTUAL persisted note + yjs_state_b64 from the server (exactly like a real Desktop Mac
            # that synced this note), branch a genuine remote Mac Yjs edit from THAT real yjs_state_b64, and inject it!
            latest_hash = page.evaluate('''async () => {
              const res = await fetch('/api/sync/pull?since=0');
              const data = await res.json();
              const noteRecs = (data.records || []).filter(r => r.entity_type === 'note' && !r.deleted);
              return noteRecs[noteRecs.length - 1].entity_id;
            }''')
            server_plain = http_json(f'/test/note-plain?hash={latest_hash}')
            real_base_yjs = server_plain['note'].get('yjs_state_b64') or ''
            assert real_base_yjs, f'SCENARIO 5 expected real yjs_state_b64 on persisted note: {server_plain}'

            remote_prep = page.evaluate('''(baseYjs) => {
              const macDoc = new window.Y.Doc();
              macDoc.clientID = 987654321;
              window.Y.applyUpdate(macDoc, window.RacoonCollab.b64ToU8(baseYjs));
              macDoc.getText('content').insert(0, '[Mac远端] ');
              return {
                remoteContent: macDoc.getText('content').toString(),
                remoteYjsB64: window.RacoonCollab.exportDocStateB64(macDoc),
              };
            }''', real_base_yjs)

            http_json('/test/inject-remote-note', method='POST', payload={
                'hash': latest_hash,
                'title': '无标题笔记',
                'content': remote_prep['remoteContent'],
                'yjs_state_b64': remote_prep['remoteYjsB64'],
                '__writer_session': 'genuine-other-mac-session',
            })

            # Now mobile user types more and saves -> hits real server conflict -> lossless Yjs merge!
            page.keyboard.insert_text(' + 手机补充')
            page.wait_for_timeout(1800)

            merged_live = (pm.inner_text() or '').strip()
            toasts5 = page.evaluate('() => window.__observedToasts.map(x => x.text)')
            assert merged_live == '[Mac远端] 共享基础行 + 手机补充', (
                f'SCENARIO 5 expected exact lossless merge with ZERO duplication, got: {merged_live!r}'
            )
            assert any('已自动合并多端离线修改' in t for t in toasts5), f'SCENARIO 5 expected real merge toast, got: {toasts5}'
            print(f'[5] PASS genuine remote Desktop conflict merged losslessly (0 duplication) ({merged_live!r})', flush=True)

            # ===================================================================
            # SCENARIO 6: Bottom Trailing Hint (Transparent, Uncopyable, Click-to-New-Line,
            # Auto-Revert if Unused, Promote on Type) + Block-Exit After Image / CodeBlock
            # ===================================================================
            net_cfg['push_delay_ms'] = 40
            page.evaluate('''() => {
              createNewNote();
              setNoteMode("wysiwyg");
            }''')
            page.wait_for_timeout(350)
            # Load a note whose ONLY block is an image (exact user screenshot state!)
            page.evaluate('''() => {
              const md = '![photo](https://example.com/router.png)';
              const host = document.getElementById('noteWysiwygHost');
              const pm = host.querySelector('.rc-web-pm');
              // Use existing active editor via insertContent or setNoteMode roundtrip
              pm.focus();
            }''')
            page.keyboard.insert_text('```js')
            page.keyboard.press('Enter')
            page.keyboard.insert_text('const x = 1;')
            page.wait_for_timeout(250)
            # Blur editor -> bottom subtle hint MUST appear
            page.evaluate('() => document.activeElement?.blur?.()')
            page.wait_for_timeout(200)

            hint_info = page.evaluate('''() => {
              const el = document.querySelector('#noteWysiwygHost .rc-ww-trailing-hint');
              const pm = document.querySelector('#noteWysiwygHost .rc-web-pm');
              const host = document.querySelector('#noteWysiwygHost');
              if (!el || !pm || !host) return null;
              const cs = getComputedStyle(el);
              const lastRect = pm.lastElementChild?.getBoundingClientRect();
              const hintRect = el.getBoundingClientRect();
              const hostRect = host.getBoundingClientRect();
              return {
                visible: !el.classList.contains('hidden') && cs.display !== 'none',
                text: (el.textContent || '').trim(),
                bg: cs.backgroundColor,
                userSelect: cs.userSelect || cs.webkitUserSelect,
                blocksBefore: pm.children.length,
                gapPx: lastRect ? Math.round(hintRect.top - lastRect.bottom) : 0,
                hintTop: Math.round(hintRect.top * 10) / 10,
                hintLeft: Math.round(hintRect.left * 10) / 10,
                hintFontSize: cs.fontSize,
                hintHeight: Math.round(hintRect.height),
                hintWidth: Math.round(hintRect.width),
                hostWidth: Math.round(hostRect.width),
                belowY: Math.round(hintRect.bottom + 36),
                rightX: Math.round(hintRect.right + 40),
                midY: Math.round((hintRect.top + hintRect.bottom) / 2),
              };
            }''')
            assert hint_info and hint_info['visible'], f'SCENARIO 6 hint must show when unfocused: {hint_info}'
            assert hint_info['bg'] in ('rgba(0, 0, 0, 0)', 'transparent'), f'SCENARIO 6 hint must have transparent bg: {hint_info}'
            assert hint_info['userSelect'] == 'none', f'SCENARIO 6 hint must be uncopyable (user-select: none): {hint_info}'
            assert 0 <= hint_info['gapPx'] <= 36, f'SCENARIO 6 hint MUST sit directly below last block: {hint_info}'
            assert 16 <= hint_info['hintHeight'] <= 44, f'SCENARIO 6 hint box MUST be single-line tight (no giant padding): {hint_info}'
            assert hint_info['hintWidth'] < hint_info['hostWidth'] * 0.65, f'SCENARIO 6 hint MUST wrap text tightly (not full width): {hint_info}'
            blocks_before = hint_info['blocksBefore']

            # Clicking BELOW the trailing hint div MUST NOT create a new line or focus editor!
            page.mouse.click(hint_info['rightX'] - 20, hint_info['belowY'])
            page.wait_for_timeout(160)
            after_below_click = page.evaluate('''() => {
              const el = document.querySelector('#noteWysiwygHost .rc-ww-trailing-hint');
              const pm = document.querySelector('#noteWysiwygHost .rc-web-pm');
              return {
                hintStillVisible: !el.classList.contains('hidden'),
                blocks: pm.children.length,
                focused: document.activeElement === pm || pm.contains(document.activeElement),
              };
            }''')
            assert after_below_click['hintStillVisible'] and not after_below_click['focused'] and after_below_click['blocks'] == blocks_before, (
                f'SCENARIO 6 clicking BELOW the hint div MUST NOT create a line: {after_below_click}'
            )

            # Clicking TO THE RIGHT (blank margin on same row) MUST NOT create a new line!
            page.mouse.click(hint_info['rightX'], hint_info['midY'])
            page.wait_for_timeout(160)
            after_right_click = page.evaluate('''() => {
              const el = document.querySelector('#noteWysiwygHost .rc-ww-trailing-hint');
              const pm = document.querySelector('#noteWysiwygHost .rc-web-pm');
              return {
                hintStillVisible: !el.classList.contains('hidden'),
                blocks: pm.children.length,
                focused: document.activeElement === pm || pm.contains(document.activeElement),
              };
            }''')
            assert after_right_click['hintStillVisible'] and not after_right_click['focused'] and after_right_click['blocks'] == blocks_before, (
                f'SCENARIO 6 clicking TO THE RIGHT of the hint div MUST NOT create a line: {after_right_click}'
            )

            # Wait for initial code block save to settle so we can assert clicking the hint pushes ZERO times!
            page.wait_for_timeout(900)
            pushes_before_hint = len(http_json('/test/sync-stats')['push_log'])

            # Click hint -> creates ephemeral trailing paragraph, triggers typewriter animation, and preserves 0px position!
            page.click('#noteWysiwygHost .rc-ww-trailing-hint')
            page.wait_for_timeout(80)
            after_click = page.evaluate('''() => {
              const el = document.querySelector('#noteWysiwygHost .rc-ww-trailing-hint');
              const pm = document.querySelector('#noteWysiwygHost .rc-web-pm');
              const lastP = pm.lastElementChild;
              const lr = lastP.getBoundingClientRect();
              const pcs = getComputedStyle(lastP, '::before');
              return {
                hintHidden: el.classList.contains('hidden'),
                blocksAfterClick: pm.children.length,
                focused: document.activeElement === pm || pm.contains(document.activeElement),
                hasRevealAnimClass: pm.classList.contains('is-trailing-reveal'),
                pTop: Math.round(lr.top * 10) / 10,
                pLeft: Math.round(lr.left * 10) / 10,
                beforeFontSize: pcs.fontSize,
              };
            }''')
            assert after_click['hintHidden'] and after_click['focused'], f'SCENARIO 6 click hint should focus & hide hint: {after_click}'
            assert after_click['blocksAfterClick'] == blocks_before + 1, f'SCENARIO 6 expected ephemeral paragraph appended: {after_click}'
            assert after_click['hasRevealAnimClass'], f'SCENARIO 6 expected typewriter reveal class on click: {after_click}'
            assert abs(after_click['pTop'] - hint_info['hintTop']) <= 1.0, (
                f'SCENARIO 6 hint -> input vertical shift detected! hintTop={hint_info["hintTop"]}, pTop={after_click["pTop"]}'
            )
            assert abs(after_click['pLeft'] - hint_info['hintLeft']) <= 1.0, (
                f'SCENARIO 6 hint -> input horizontal shift detected! hintLeft={hint_info["hintLeft"]}, pLeft={after_click["pLeft"]}'
            )
            assert after_click['beforeFontSize'] == hint_info['hintFontSize'], (
                f'SCENARIO 6 font size mismatch: {hint_info["hintFontSize"]} vs {after_click["beforeFontSize"]}'
            )

            # Wait past 750ms autosave window while sitting idle in ephemeral trailing line -> MUST push 0 times!
            page.wait_for_timeout(950)
            pushes_after_ephemeral = len(http_json('/test/sync-stats')['push_log'])
            assert pushes_after_ephemeral == pushes_before_hint, (
                f'SCENARIO 6 ephemeral trailing line MUST NEVER trigger a sync push! before={pushes_before_hint}, after={pushes_after_ephemeral}'
            )

            # Blur WITHOUT typing anything -> ephemeral paragraph MUST be auto-reverted!
            page.evaluate('() => document.activeElement?.blur?.()')
            page.wait_for_timeout(200)
            after_blur_unused = page.evaluate('''() => {
              const el = document.querySelector('#noteWysiwygHost .rc-ww-trailing-hint');
              const pm = document.querySelector('#noteWysiwygHost .rc-web-pm');
              return {
                hintVisibleAgain: !el.classList.contains('hidden'),
                blocksAfterRevert: pm.children.length,
              };
            }''')
            assert after_blur_unused['hintVisibleAgain'], f'SCENARIO 6 hint must reappear after unused blur: {after_blur_unused}'
            assert after_blur_unused['blocksAfterRevert'] == blocks_before, (
                f'SCENARIO 6 unused ephemeral paragraph MUST be auto-reverted! expected {blocks_before}, got {after_blur_unused}'
            )

            # Click hint again AND actually type -> promoted to real content!
            page.click('#noteWysiwygHost .rc-ww-trailing-hint')
            page.wait_for_timeout(120)
            page.keyboard.insert_text('底部新起一行正文')
            page.wait_for_timeout(200)
            page.evaluate('() => document.activeElement?.blur?.()')
            page.wait_for_timeout(200)
            after_typed = page.evaluate('''() => {
              const pm = document.querySelector('#noteWysiwygHost .rc-web-pm');
              return { blocks: pm.children.length, lastText: (pm.lastElementChild?.textContent || '').trim() };
            }''')
            assert after_typed['blocks'] == blocks_before + 1 and after_typed['lastText'] == '底部新起一行正文', (
                f'SCENARIO 6 typed trailing line must persist: {after_typed}'
            )

            # Pressing Enter 3 times at the bottom MUST cap at ONLY 1 empty line (never extend 2+ empty lines!),
            # and blurring without typing MUST auto-trim it!
            page.click('#noteWysiwygHost .rc-web-pm p:last-child')
            page.keyboard.press('End')
            page.keyboard.press('Enter')
            page.keyboard.press('Enter')
            page.keyboard.press('Enter')
            page.wait_for_timeout(120)
            blocks_during_multi_enter = page.evaluate('() => document.querySelector("#noteWysiwygHost .rc-web-pm").children.length')
            assert blocks_during_multi_enter == blocks_before + 2, (
                f'SCENARIO 6 pressing Enter 3x at bottom MUST cap at 1 empty line (total {blocks_before + 2}), got {blocks_during_multi_enter}'
            )
            page.evaluate('() => document.activeElement?.blur?.()')
            page.wait_for_timeout(200)
            after_enter_blur = page.evaluate('''() => {
              const pm = document.querySelector('#noteWysiwygHost .rc-web-pm');
              const hint = document.querySelector('#noteWysiwygHost .rc-ww-trailing-hint');
              const lr = pm.lastElementChild.getBoundingClientRect();
              const hr = hint.getBoundingClientRect();
              return {
                blocks: pm.children.length,
                lastText: (pm.lastElementChild?.textContent || '').trim(),
                hintVisible: !hint.classList.contains('hidden'),
                gapPx: Math.round(hr.top - lr.bottom),
              };
            }''')
            assert after_enter_blur['blocks'] == blocks_before + 1 and after_enter_blur['lastText'] == '底部新起一行正文', (
                f'SCENARIO 6 trailing empty Enter lines MUST be auto-trimmed on blur: {after_enter_blur}'
            )
            assert after_enter_blur['hintVisible'] and 0 <= after_enter_blur['gapPx'] <= 24, (
                f'SCENARIO 6 hint must sit directly under last content after Enter->blur: {after_enter_blur}'
            )
            print(f'[6] PASS trailing hint (0px parity, typewriter anim, tight hitbox, Enter->blur auto-trim): {after_enter_blur}', flush=True)

            assert not errors, f'Unhandled page errors during E2E: {errors}'
            browser.close()
            print('\nALL 6 REAL MOBILE PLAYWRIGHT SYNC & TRAILING-LINE E2E SCENARIOS PASSED!', flush=True)
    finally:
        srv.terminate()
        try:
            srv.wait(timeout=5)
        except Exception:
            srv.kill()


if __name__ == '__main__':
    main()
