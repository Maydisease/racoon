#!/usr/bin/env python3
"""Real CDP Touch Physics, Half-Submerged 360° Rotating Dial, Fixed 12 o'clock Pointer Beam & Visual E2E test (v2.27.1)."""
import os, subprocess, sys
from playwright.sync_api import sync_playwright

SCRATCH = os.path.dirname(os.path.abspath(__file__))
CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
PORT = 47972
PASS = 'test-passphrase-2026'
OUT_DIR = os.environ.get('E2E_OUT_DIR', '/tmp/racoon-e2e-artifacts')
os.makedirs(OUT_DIR, exist_ok=True)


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
            ctx = browser.new_context(
                viewport={'width': 390, 'height': 844},
                device_scale_factor=2,
                has_touch=True,
                is_mobile=True,
            )
            page = ctx.new_page()
            cdp = ctx.new_cdp_session(page)
            errors = []
            page.on('pageerror', lambda e: errors.append(f'PAGEERROR: {e}'))
            page.on('console', lambda m: errors.append(f'CONSOLE: {m.text}') if m.type == 'error' else None)

            # 0. Verify iOS Lock Screen: Frameless Square Glowing Face ID, Centered Short PWA Link & 0ms Challenge Prefetch!
            ios_ctx = browser.new_context(
                viewport={'width': 390, 'height': 844},
                device_scale_factor=2,
                has_touch=True,
                is_mobile=True,
                user_agent='Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1',
            )
            ios_page = ios_ctx.new_page()
            opt_hits = {'count': 0}

            def intercept_boot(route):
                resp = route.fetch()
                import json as _json
                data = _json.loads(resp.text())
                data['passkey_enabled'] = True
                route.fulfill(status=200, content_type='application/json', body=_json.dumps(data))

            def intercept_pk_opts(route):
                opt_hits['count'] += 1
                route.fulfill(
                    status=200,
                    content_type='application/json',
                    body='{"ok":true,"challenge_b64u":"AQIDBAUGBwgJCgsMDQ4PEA","prf_salt_b64":"AQIDBAUGBwgJCgsMDQ4PEA==","allow_credentials":["AQIDBA=="]}',
                )

            ios_page.route('**/api/sync/bootstrap', intercept_boot)
            ios_page.route('**/api/passkey/auth/options', intercept_pk_opts)
            ios_page.goto(f'http://127.0.0.1:{PORT}/', wait_until='domcontentloaded')
            ios_page.wait_for_selector('#authModeFaceId:not(.hidden)', timeout=8000)
            ios_page.wait_for_timeout(350)

            lock_ui = ios_page.evaluate('''() => {
              const btn = document.getElementById('faceIdBtn');
              const bR = btn.getBoundingClientRect();
              const bCs = getComputedStyle(btn);
              const svgR = btn.querySelector('svg').getBoundingClientRect();
              const pwa = document.getElementById('pwaLockBtn');
              pwa.classList.remove('hidden');
              const pR = pwa.getBoundingClientRect();
              return {
                btnW: Math.round(bR.width), btnH: Math.round(bR.height),
                btnCenterX: Math.round(bR.left + bR.width / 2),
                frameless: bCs.backgroundColor === 'rgba(0, 0, 0, 0)' && parseFloat(bCs.borderTopWidth) === 0,
                svgW: Math.round(svgR.width),
                label: document.getElementById('faceIdBtnTxt').textContent.trim(),
                pwaTxt: pwa.textContent.trim(),
                pwaCenterX: Math.round(pR.left + pR.width / 2),
              };
            }''')
            ios_page.screenshot(path=os.path.join(OUT_DIR, 'lock_faceid_v2281.png'))
            prefetched_before_click = opt_hits['count']
            # Click Face ID and verify navigator.credentials.get fires SYNCHRONOUSLY (0ms, zero network wait!)
            fast_click = ios_page.evaluate('''async () => {
              let getCalledAt = 0;
              let gotTransports = null;
              navigator.credentials.get = (opts) => {
                getCalledAt = performance.now();
                gotTransports = opts?.publicKey?.allowCredentials?.[0]?.transports || null;
                return Promise.resolve(null);
              };
              const t0 = performance.now();
              document.getElementById('faceIdBtn').click();
              await new Promise((r) => setTimeout(r, 40));
              return {
                latencyMs: getCalledAt ? Number((getCalledAt - t0).toFixed(2)) : -1,
                gotTransports,
              };
            }''')
            print('[0] iOS Lock Screen & 0ms Face ID Prefetch:', {**lock_ui, 'prefetchedBeforeClick': prefetched_before_click, **fast_click}, flush=True)
            assert lock_ui['frameless'] and 115 <= lock_ui['btnW'] <= 145 and 115 <= lock_ui['btnH'] <= 145
            assert lock_ui['svgW'] >= 42 and lock_ui['label'] == 'Face ID'
            assert lock_ui['pwaTxt'] == '添加到主屏幕' and abs(lock_ui['pwaCenterX'] - 195) <= 2
            assert prefetched_before_click >= 1, f'Expected background prefetch before click, got {prefetched_before_click}'
            assert 0 <= fast_click['latencyMs'] < 25, f'Face ID sheet should fire synchronously (<25ms), got {fast_click}'
            assert fast_click['gotTransports'] == ['internal', 'hybrid']
            ios_ctx.close()

            page.goto(f'http://127.0.0.1:{PORT}/', wait_until='domcontentloaded')
            page.fill('#passInput', PASS)
            page.click('#unlockBtn')
            page.wait_for_selector('#appView:not(.hidden)', timeout=10000)
            page.wait_for_timeout(800)

            # 1. Verify resting geometry: +30% 76x76 centered orb, bottom-right FAB retired, inline dashed `+` card present
            geo = page.evaluate('''() => {
              const orb = document.getElementById('mobileWheelOrb').getBoundingClientRect();
              const fabHidden = getComputedStyle(document.getElementById('mobileFabBtn')).display === 'none';
              const navVis = getComputedStyle(document.getElementById('mobileNav')).display !== 'none';
              const items = Array.from(document.querySelectorAll('#mobileWheelFan .m-wheel-item'));
              const tabs = items.map(el => el.getAttribute('data-tab'));
              const setBtn = document.getElementById('mobileSettingsOrb').getBoundingClientRect();
              const title = document.getElementById('mobileTabTitle').getBoundingClientRect();
              const createCard = document.querySelector('#notesList .ng-create-card');
              const createRect = createCard ? createCard.getBoundingClientRect() : null;
              const scrollAddWAtTop = Math.round(document.getElementById('mobileScrollAddBtn').getBoundingClientRect().width);
              return {
                orbW: Math.round(orb.width), orbH: Math.round(orb.height),
                orbCenterX: Math.round(orb.left + orb.width / 2),
                orbBottomGap: Math.round(window.innerHeight - orb.bottom),
                fabHidden,
                hasInlineNoteCreate: Boolean(createCard && createRect && createRect.width >= 90),
                scrollAddWAtTop,
                classicHidden: !navVis,
                tabs,
                cx: orb.left + orb.width / 2, cy: orb.top + orb.height / 2,
                setBtnW: Math.round(setBtn.width),
                titleCenterX: Math.round(title.left + title.width / 2),
                noTopOverlap: title.right < setBtn.left - 8,
              };
            }''')
            print('[1] Resting +30% 76px Pure Centered Orb & Inline Dashed Create:', geo, flush=True)
            assert geo['classicHidden'] and geo['orbW'] == 76 and geo['orbH'] == 76
            assert abs(geo['orbCenterX'] - 195) <= 2
            assert geo['orbBottomGap'] >= 42, f'Orb should be safely raised above bottom: {geo}'
            assert geo['fabHidden'], f'Bottom-right orphan FAB should be hidden: {geo}'
            assert geo['hasInlineNoteCreate'], f'Inline dashed + create card should be in Notes gallery: {geo}'
            assert geo['scrollAddWAtTop'] == 0, f'Topbar scroll-reveal + should be collapsed at top: {geo}'
            assert geo['tabs'] == ['notes', 'whiteboards', 'bookmarks', 'vault']
            assert geo['noTopOverlap'] and abs(geo['titleCenterX'] - 195) <= 4
            # Verify iOS Standalone PWA (html.is-standalone + 34px Home Indicator) does NOT crush bottom padding!
            standalone_gap = page.evaluate('''() => {
              const root = document.documentElement;
              root.classList.add('is-standalone');
              root.style.setProperty('--safe-bottom', '34px');
              const gap = Math.round(window.innerHeight - document.getElementById('mobileWheelOrb').getBoundingClientRect().bottom);
              root.classList.remove('is-standalone');
              root.style.removeProperty('--safe-bottom');
              return gap;
            }''')
            print('[1b] iOS Standalone PWA (safe-bottom=34px) orbBottomGap:', standalone_gap, flush=True)
            assert standalone_gap >= 58, f'iOS standalone PWA orb too close to Home Bar (was crushed to 14px before!): {standalone_gap}'
            page.screenshot(path=os.path.join(OUT_DIR, 'wheel_turn_1_closed.png'))

            cx, cy = geo['cx'], geo['cy']

            # 2. STRICT SINGLE CLICK DOES NOT OPEN WHEEL (<110ms, no move)
            cdp_touch(cdp, 'touchStart', cx, cy)
            page.wait_for_timeout(45)
            cdp_touch(cdp, 'touchEnd', cx, cy)
            page.wait_for_timeout(200)
            after_tap = page.evaluate('() => getMobileWheelDebug()')
            print('[2] Single tap does NOT open wheel:', after_tap, flush=True)
            assert not after_tap['open'], f'Single tap should NOT open wheel: {after_tap}'

            # 3. PRESS & HOLD (>=110ms) opens half-submerged 360° circle; all 4 large icons in upper half; fixed 12 o'clock beam
            cdp_touch(cdp, 'touchStart', cx, cy)
            page.wait_for_timeout(320)
            neutral_st = page.evaluate('''() => {
              const fan = document.getElementById('mobileWheelFan').getBoundingClientRect();
              const beam = document.getElementById('mobileWheelBeam');
              const crown = document.getElementById('mobileWheelCrown').getBoundingClientRect();
              const items = Array.from(document.querySelectorAll('#mobileWheelFan .m-wheel-item')).map(el => {
                const orbEl = el.querySelector('.m-wi-orb');
                const orbR = orbEl.getBoundingClientRect();
                const orbCs = getComputedStyle(orbEl);
                const svgR = el.querySelector('.rail-svg').getBoundingClientRect();
                return {
                  tab: el.getAttribute('data-tab'),
                  orbW: Math.round(orbR.width),
                  svgW: Math.round(svgR.width),
                  noBaseBg: orbCs.backgroundColor === 'rgba(0, 0, 0, 0)' && parseFloat(orbCs.borderTopWidth) === 0,
                  inUpperHalf: orbR.bottom <= window.innerHeight - 20 && orbR.top >= fan.top,
                  inViewport: orbR.left >= 0 && orbR.right <= window.innerWidth,
                };
              });
              return {
                dbg: getMobileWheelDebug(),
                readout: document.getElementById('mobileWheelReadoutText').textContent.trim(),
                fanW: Math.round(fan.width), fanH: Math.round(fan.height),
                visibleAboveBottom: Math.round(window.innerHeight - fan.top),
                buriedBelowBottom: Math.round(fan.bottom - window.innerHeight),
                beamOpacity: parseFloat(getComputedStyle(beam).opacity),
                crownCenterX: Math.round(crown.left + crown.width / 2),
                allInUpperHalf: items.every(i => i.inUpperHalf && i.inViewport),
                allNoBaseBg: items.every(i => i.noBaseBg),
                minOrbW: Math.min(...items.map(i => i.orbW)),
                minSvgW: Math.min(...items.map(i => i.svgW)),
                items,
              };
            }''')
            print('[3] Press-hold Neutral Half-Submerged 360° Disc:', {k: v for k, v in neutral_st.items() if k != 'items'}, flush=True)
            assert neutral_st['dbg']['open'] and neutral_st['dbg']['hoveredIdx'] == -1
            assert 370 <= neutral_st['fanW'] <= 374 and 370 <= neutral_st['fanH'] <= 374
            assert 170 <= neutral_st['visibleAboveBottom'] <= 210, f'Expected ~half visible above bottom: {neutral_st}'
            assert 160 <= neutral_st['buriedBelowBottom'] <= 200, f'Expected ~half buried below bottom: {neutral_st}'
            assert neutral_st['beamOpacity'] >= 0.9
            assert abs(neutral_st['crownCenterX'] - 195) <= 2
            assert neutral_st['allInUpperHalf'], f'All 4 icons must be in upper half: {neutral_st["items"]}'
            assert neutral_st['allNoBaseBg'], f'Module buttons should have NO glass base: {neutral_st["items"]}'
            assert neutral_st['minSvgW'] >= 38, f'Icons must be large: {neutral_st}'
            page.screenshot(path=os.path.join(OUT_DIR, 'wheel_turn_2_neutral.png'))

            # Release without rotating -> MUST immediately close and stay on notes!
            cdp_touch(cdp, 'touchEnd', cx, cy)
            page.wait_for_timeout(240)
            after_hold_rel = page.evaluate('() => getMobileWheelDebug()')
            assert not after_hold_rel['open'] and after_hold_rel['activeTab'] == 'notes'

            # 4. ROTATE DISC CLOCKWISE (drag RIGHT +28px -> +18° -> Whiteboards enters fixed 12 o'clock pointer!)
            cdp_touch(cdp, 'touchStart', cx, cy)
            page.wait_for_timeout(130)
            for step in range(1, 6):
                cdp_touch(cdp, 'touchMove', cx + 28 * (step / 5), cy)
                page.wait_for_timeout(22)
            page.wait_for_timeout(260)
            wb_st = page.evaluate('''() => {
              const rotorStyle = document.getElementById('mobileWheelRotor').style.getPropertyValue('--disc-deg');
              const wbOrb = document.querySelector('#mobileWheelFan .m-wheel-item[data-tab="whiteboards"] .m-wi-orb').getBoundingClientRect();
              return {
                dbg: getMobileWheelDebug(),
                rotorStyle,
                readout: document.getElementById('mobileWheelReadoutText').textContent.trim(),
                wbCenterX: Math.round(wbOrb.left + wbOrb.width / 2),
                wbOrbW: Math.round(wbOrb.width),
              };
            }''')
            print('[4] Rotate Clockwise (+28px -> Whiteboards into 12 o\'clock beam):', wb_st, flush=True)
            assert wb_st['dbg']['open'] and wb_st['dbg']['hoveredIdx'] == 1
            assert wb_st['readout'] == '白板'
            assert wb_st['dbg']['physAngle'] > 12.0, f'Disc must physically rotate clockwise: {wb_st}'
            assert abs(wb_st['wbCenterX'] - 195) <= 10, f'Whiteboards icon must rotate into top 12 o\'clock center: {wb_st}'
            page.screenshot(path=os.path.join(OUT_DIR, 'wheel_turn_3_rot_wb.png'))

            # Continue rotating clockwise (+84px -> +54° -> Notes enters 12 o'clock pointer!)
            for step in range(1, 6):
                cdp_touch(cdp, 'touchMove', cx + 28 + 56 * (step / 5), cy)
                page.wait_for_timeout(22)
            page.wait_for_timeout(240)
            notes_st = page.evaluate('''() => {
              const nOrb = document.querySelector('#mobileWheelFan .m-wheel-item[data-tab="notes"] .m-wi-orb').getBoundingClientRect();
              return {
                dbg: getMobileWheelDebug(),
                readout: document.getElementById('mobileWheelReadoutText').textContent.trim(),
                notesCenterX: Math.round(nOrb.left + nOrb.width / 2),
              };
            }''')
            print('[4b] Rotate Further Clockwise (+84px -> Notes into 12 o\'clock beam):', notes_st, flush=True)
            assert notes_st['dbg']['hoveredIdx'] == 0 and notes_st['readout'] == '笔记'
            assert abs(notes_st['notesCenterX'] - 195) <= 10
            page.screenshot(path=os.path.join(OUT_DIR, 'wheel_turn_4_rot_notes.png'))

            # Sweep counter-clockwise (-84px -> -54° -> Vault enters 12 o'clock pointer!) -> Release switches to Vault & closes!
            for x_off in [40, 0, -28, -56, -84]:
                cdp_touch(cdp, 'touchMove', cx + x_off, cy)
                page.wait_for_timeout(35)
            page.wait_for_timeout(260)
            vault_st = page.evaluate('''() => {
              const vOrb = document.querySelector('#mobileWheelFan .m-wheel-item[data-tab="vault"] .m-wi-orb').getBoundingClientRect();
              return {
                dbg: getMobileWheelDebug(),
                readout: document.getElementById('mobileWheelReadoutText').textContent.trim(),
                vaultCenterX: Math.round(vOrb.left + vOrb.width / 2),
              };
            }''')
            print('[4c] Rotate Counter-Clockwise (-84px -> Vault into 12 o\'clock beam):', vault_st, flush=True)
            assert vault_st['dbg']['hoveredIdx'] == 3 and vault_st['readout'] == '密码库'
            assert vault_st['dbg']['physAngle'] < -45.0
            assert abs(vault_st['vaultCenterX'] - 195) <= 10
            page.screenshot(path=os.path.join(OUT_DIR, 'wheel_turn_5_rot_vault.png'))

            cdp_touch(cdp, 'touchEnd', cx - 84, cy)
            page.wait_for_timeout(300)
            after_vault = page.evaluate('() => getMobileWheelDebug()')
            assert not after_vault['open'] and after_vault['activeTab'] == 'vault'

            # 5. RELAXED DAMPING CHECK: effortless boundary crossing between Whiteboards (+18°) & Notes (+54°) at +36°!
            cdp_touch(cdp, 'touchStart', cx, cy)
            page.wait_for_timeout(30)
            cdp_touch(cdp, 'touchMove', cx + 52, cy)  # +33.8° -> inside Whiteboards
            page.wait_for_timeout(100)
            idx_before = page.evaluate('() => getMobileWheelDebug().hoveredIdx')
            cdp_touch(cdp, 'touchMove', cx + 60, cy)  # +39.0° (just +3° past +36° border) -> effortlessly crosses to Notes!
            page.wait_for_timeout(120)
            idx_after = page.evaluate('() => getMobileWheelDebug().hoveredIdx')
            cdp_touch(cdp, 'touchEnd', cx + 60, cy)
            page.wait_for_timeout(260)
            print('[5] Relaxed damping boundary crossing (+33.8deg -> +39.0deg):', {'before': idx_before, 'after': idx_after}, flush=True)
            assert idx_before == 1 and idx_after == 0, f'Damping too stiff across +36deg boundary: {idx_before} -> {idx_after}'
            assert page.evaluate('() => getMobileWheelDebug().activeTab') == 'notes'

            # 6. OUTER-EXIT CANCEL (slide above/outside the 360° glass rim -> cancel, release does NOT switch!)
            cdp_touch(cdp, 'touchStart', cx, cy)
            page.wait_for_timeout(30)
            cdp_touch(cdp, 'touchMove', cx - 28, cy)  # engage Bookmarks (-18°)
            page.wait_for_timeout(120)
            engaged_bm = page.evaluate('() => getMobileWheelDebug().hoveredIdx')
            # Drag upward far outside the half-submerged wheel top rim (y = cy - 260)
            cdp_touch(cdp, 'touchMove', cx - 28, cy - 260)
            page.wait_for_timeout(240)
            out_st = page.evaluate('''() => ({
              dbg: getMobileWheelDebug(),
              outCls: document.getElementById('mobileDockWrap').classList.contains('wheel-out'),
              readout: document.getElementById('mobileWheelReadoutText').textContent.trim(),
            })''')
            page.screenshot(path=os.path.join(OUT_DIR, 'wheel_turn_6_outer_cancel.png'))
            cdp_touch(cdp, 'touchEnd', cx - 28, cy - 260)
            page.wait_for_timeout(260)
            after_cancel = page.evaluate('() => getMobileWheelDebug()')
            print('[6] Outer-exit cancel:', {'engaged_bm': engaged_bm, 'out_st': out_st, 'after': after_cancel}, flush=True)
            assert engaged_bm == 2
            assert out_st['dbg']['hoveredIdx'] == -1 and out_st['dbg']['cancelReason'] == 'outside' and out_st['outCls']
            assert '移出轮盘' in out_st['readout']
            assert not after_cancel['open'] and after_cancel['activeTab'] == 'notes'

            # 7. Top-Right Settings Orb 1-Tap Toggle + Nav Style Switcher
            page.click('#mobileSettingsOrb')
            page.wait_for_timeout(300)
            set_st = page.evaluate('''() => {
              const btn = document.getElementById('mobileSettingsOrb');
              const txt = document.getElementById('quotaScroll')?.textContent || '';
              setMobileNavStyle('capsule');
              const capVis = getComputedStyle(document.getElementById('mobileNav')).display !== 'none';
              setMobileNavStyle('wheel');
              const wheelVis = getComputedStyle(document.getElementById('mobileWheelOrb')).display !== 'none';
              return {
                tab: getMobileWheelDebug().activeTab,
                btnActive: btn.classList.contains('is-active'),
                hasSettingRow: txt.includes('底部导航样式'),
                capVis, wheelVis,
              };
            }''')
            page.click('#mobileSettingsOrb')
            page.wait_for_timeout(280)
            returned_tab = page.evaluate('() => getMobileWheelDebug().activeTab')
            print('[7] Top-Right Settings 1-tap toggle:', {**set_st, 'returned_tab': returned_tab}, flush=True)
            assert set_st['tab'] == 'quota' and set_st['btnActive'] and set_st['hasSettingRow'] and set_st['capVis'] and set_st['wheelVis']
            assert returned_tab == 'notes'

            # 8. Regression: Switch Whiteboards -> Colored Bookmarks via instant 0ms drag left (-28px -> Bookmarks)
            page.evaluate('''async () => {
              await fetch('/test/seed-colored-bookmarks', { method: 'POST' });
              await syncFromCloud(false);
              switchTab('whiteboards');
            }''')
            page.wait_for_timeout(320)
            cdp_touch(cdp, 'touchStart', cx, cy)
            page.wait_for_timeout(20)
            cdp_touch(cdp, 'touchMove', cx - 28, cy)
            page.wait_for_timeout(90)
            cdp_touch(cdp, 'touchEnd', cx - 28, cy)
            page.wait_for_timeout(380)
            bm_check = page.evaluate('''() => {
              const bmTab = document.getElementById('tab-bookmarks');
              const wbTab = document.getElementById('tab-whiteboards');
              const card = document.querySelector('#bmScroll .bm-cat-card.tone-sky');
              return {
                activeTab: getMobileWheelDebug().activeTab,
                bmVisible: getComputedStyle(bmTab).visibility === 'visible' && bmTab.classList.contains('m-active'),
                wbHidden: getComputedStyle(wbTab).visibility === 'hidden' && !wbTab.classList.contains('m-active'),
                hasColoredCard: Boolean(card && card.textContent.includes('Cloudflare')),
              };
            }''')
            print('[8] Whiteboards -> Colored Bookmarks regression:', bm_check, flush=True)
            assert bm_check['activeTab'] == 'bookmarks' and bm_check['bmVisible'] and bm_check['wbHidden'] and bm_check['hasColoredCard']

            # 9. Verify all 7 UX polish items (v2.28.0) on 390px iPhone Retina + capture visual screenshots!
            # (a) Notes card has NO .ng-folder ("备忘录" + folder icon) & bottom padding >= 150px
            page.evaluate("() => switchTab('notes')")
            page.wait_for_timeout(240)
            ux_notes = page.evaluate('''() => {
              const folderCount = document.querySelectorAll('.ng-folder').length;
              const notesPadB = parseFloat(getComputedStyle(document.querySelector('.notes-list-wrap')).paddingBottom);
              const wbgPadB = parseFloat(getComputedStyle(document.querySelector('.wbg-scroll')).paddingBottom);
              const bmPadB = parseFloat(getComputedStyle(document.querySelector('.bm-scroll')).paddingBottom);
              const vPadB = parseFloat(getComputedStyle(document.querySelector('.vault-scroll')).paddingBottom);
              const qPadB = parseFloat(getComputedStyle(document.querySelector('.quota-stage')).paddingBottom);
              return { folderCount, notesPadB, wbgPadB, bmPadB, vPadB, qPadB };
            }''')
            assert ux_notes['folderCount'] == 0, f'Notes card should have no .ng-folder: {ux_notes}'
            assert min(ux_notes['notesPadB'], ux_notes['wbgPadB'], ux_notes['bmPadB'], ux_notes['vPadB'], ux_notes['qPadB']) >= 150, f'Bottom safe area too small: {ux_notes}'

            # (b) Note detail dock has NO create-new-note button (#mNoteComposeBtn)
            page.click('.ng-card')
            page.wait_for_timeout(260)
            has_compose = page.evaluate("() => Boolean(document.getElementById('mNoteComposeBtn'))")
            page.screenshot(path=os.path.join(OUT_DIR, 'polish_1_note_detail.png'))
            assert not has_compose, 'Note detail dock must NOT have #mNoteComposeBtn'
            page.click('#mNoteBackBtn')
            page.wait_for_timeout(220)

            # (c) Settings: snug 2-col segmented tabs (no 3rd empty column) & bottom-right refresh FAB HIDDEN
            page.click('#mobileSettingsOrb')
            page.wait_for_timeout(320)
            ux_set = page.evaluate('''() => {
              const seg = document.querySelector('.ios-seg.is-2col');
              const segR = seg.getBoundingClientRect();
              const btns = Array.from(seg.querySelectorAll('.ios-seg-btn')).map(b => b.getBoundingClientRect());
              const sumW = btns.reduce((a, b) => a + b.width, 0);
              const fabHidden = getComputedStyle(document.getElementById('mobileFabBtn')).display === 'none';
              return {
                segW: Math.round(segR.width),
                sumW: Math.round(sumW),
                extraEmptyW: Math.round(segR.width - sumW),
                fabHidden,
              };
            }''')
            page.screenshot(path=os.path.join(OUT_DIR, 'polish_2_settings.png'))
            assert ux_set['extraEmptyW'] <= 10, f'Settings nav-style tabs still have empty trailing gap: {ux_set}'
            assert ux_set['fabHidden'], f'Settings tab bottom-right refresh FAB must be hidden: {ux_set}'

            # (d) Global Spotlight: 5 category chips cleanly laid out on 390px with ZERO squishing / text leak!
            page.evaluate('() => openGlobalSpotlight()')
            page.wait_for_timeout(220)
            ux_spot = page.evaluate('''() => {
              const bar = document.querySelector('.spot-chips').getBoundingClientRect();
              const chips = Array.from(document.querySelectorAll('.spot-chip')).map(el => {
                const r = el.getBoundingClientRect();
                return {
                  txt: el.textContent.trim(),
                  w: Math.round(r.width), h: Math.round(r.height),
                  noOverflow: el.scrollWidth <= el.clientWidth + 1 && r.top >= bar.top - 1 && r.bottom <= bar.bottom + 1,
                };
              });
              return { barH: Math.round(bar.height), chips, allClean: chips.every(c => c.noOverflow && c.h >= 26) };
            }''')
            page.screenshot(path=os.path.join(OUT_DIR, 'polish_3_spotlight.png'))
            page.evaluate('() => closeGlobalSpotlight()')
            assert ux_spot['allClean'] and ux_spot['barH'] >= 42, f'Spotlight chips squished or overflowing: {ux_spot}'

            # (e) Wheel press sets body.is-wheel-touching (blocks iOS text selection) and clears on release!
            page.click('#mobileSettingsOrb')
            page.wait_for_timeout(240)
            cdp_touch(cdp, 'touchStart', cx, cy)
            page.wait_for_timeout(130)
            touching_on = page.evaluate("() => document.body.classList.contains('is-wheel-touching')")
            cdp_touch(cdp, 'touchEnd', cx, cy)
            page.wait_for_timeout(120)
            touching_off = not page.evaluate("() => document.body.classList.contains('is-wheel-touching')")
            assert touching_on and touching_off
            print('[9] All 7 v2.28.0 UX polish checks:', {'notes': ux_notes, 'settings': ux_set, 'spot': ux_spot['barH'], 'touchSelectLock': True}, flush=True)

            assert len(errors) == 0, f'Page errors: {errors}'
            print('\n=== ALL HALF-SUBMERGED 360° ROTATING WHEEL & v2.28.0 POLISH TESTS (9/9): PASSED! ===', flush=True)
            browser.close()
    finally:
        srv.terminate()
        srv.wait(timeout=5)


if __name__ == '__main__':
    main()
