import json
import os
import subprocess
import time
import urllib.request
from playwright.sync_api import sync_playwright

SCRATCH_DIR = os.environ.get('E2E_OUT_DIR', '/tmp/racoon-e2e-artifacts')
CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
PORT = 47945
BASE_URL = f'http://127.0.0.1:{PORT}'
PASS = 'test-passphrase-2026'

results = []

def record(name, ok, detail=''):
    print(f'[{"PASS" if ok else "FAIL"}] {name}' + (f' — {detail}' if detail else ''), flush=True)
    results.append((name, ok))
    if not ok:
        raise AssertionError(f'{name} FAILED: {detail}')

def api_get(path):
    with urllib.request.urlopen(f'{BASE_URL}{path}') as r:
        return json.loads(r.read().decode('utf-8'))

def api_post(path, obj):
    req = urllib.request.Request(f'{BASE_URL}{path}', data=json.dumps(obj).encode('utf-8'), headers={'Content-Type': 'application/json'}, method='POST')
    with urllib.request.urlopen(req) as r:
        return json.loads(r.read().decode('utf-8'))

def main():
    env = os.environ.copy()
    env['MOCK_PORT'] = str(PORT)
    srv = subprocess.Popen(['node', os.path.join(SCRATCH_DIR, 'test_cross_platform_desktop_web.mjs')], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, env=env)
    try:
        ready = False
        for _ in range(50):
            line = srv.stdout.readline()
            if 'XPLAT_READY' in line:
                ready = True
                break
        if not ready:
            raise RuntimeError('Cross-platform server failed to start')

        with sync_playwright() as p:
            browser = p.chromium.launch(executable_path=CHROME_PATH, headless=True)
            errors = []
            try:
                ctx = browser.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=3, is_mobile=True, has_touch=True)
                page = ctx.new_page()
                page.on('pageerror', lambda e: errors.append(f'pageerror: {e}'))
                page.on('console', lambda m: errors.append(f'console: {m.text}') if m.type == 'error' else None)

                page.goto(BASE_URL, wait_until='domcontentloaded')
                page.wait_for_selector('#passInput', state='visible', timeout=15000)
                page.fill('#passInput', PASS)
                page.click('#unlockBtn')
                page.wait_for_selector('#appView:not(.hidden)', timeout=15000)
                page.wait_for_timeout(400)
                page.evaluate("() => switchTab('whiteboards')")
                page.wait_for_timeout(300)

                # 1. Exact user flow: Web creates a brand-new '无标题看板' -> Desktop receives it via board:_index!
                page.evaluate('() => RacoonWb.createNewBoard()')
                page.wait_for_selector('#wbCanvasStage', timeout=8000)
                board_id = page.evaluate('() => RacoonWb.getActiveBoardId()')
                page.wait_for_timeout(250)

                desk = api_get('/__desktop/state')
                got_idx = any(e.get('id') == board_id for e in desk['indexEvents'])
                record('Cross-Platform board:_index: Web create reaches Desktop yjs@13.6.33 immediately', got_idx, f'board_id={board_id}')

                # 2. Web draws BLUE stroke + adds shape node while Desktop joins the exact same room!
                page.evaluate('() => RacoonWb.addNode("checklist")')
                page.wait_for_timeout(120)
                page.locator('.wbc-cap-btn[data-wb-tool="pen"]').click()
                page.mouse.move(100, 320); page.mouse.down(); page.mouse.move(220, 380, steps=5); page.mouse.up()
                page.wait_for_timeout(200)

                # Desktop joins board:{id} with its own local pre-existing purple stroke + sticky 'xxxx' (testing merge on join!)
                api_post('/__desktop/join_board', {
                    'boardId': board_id,
                    'title': '无标题看板',
                    'initialDoc': {
                        'version': 1,
                        'nodes': [{'id': 'n_xxxx', 'type': 'sticky', 'x': 420, 'y': 140, 'width': 220, 'height': 150, 'zIndex': 5, 'data': {'text': 'xxxx', 'color': 'amber', 'fontSize': 14}}],
                        'edges': [],
                        'strokes': [{'id': 'st_purple', 'tool': 'pen', 'color': '#A78BFA', 'width': 4, 'opacity': 0.95, 'points': [{'x': 80, 'y': 80}, {'x': 180, 'y': 160}]}],
                        'settings': {'showGrid': True},
                    },
                })

                # 3. Verify Web receives Desktop's sticky 'xxxx' + purple stroke + live 'Mac 桌面端' cursor in <1s!
                page.wait_for_function('() => RacoonWb.getDebugState().nodeCount === 2 && RacoonWb.getDebugState().strokeCount === 2', timeout=4000)
                page.wait_for_selector('.wbc-peer-cursor', timeout=4000)
                desk2 = api_get('/__desktop/state')
                desk_nodes = len(desk2['boardDoc']['nodes'])
                desk_strokes = len(desk2['boardDoc']['strokes'])
                record('Cross-Platform Yjs Merge (Desktop yjs@13.6.33 <-> Web yjs.bundle.js): BOTH converge to 2 nodes + 2 strokes (purple+blue)',
                       desk_nodes == 2 and desk_strokes == 2,
                       f'Desktop=({desk_nodes}n,{desk_strokes}s), Web=({page.evaluate("() => RacoonWb.getDebugState().nodeCount")}n,{page.evaluate("() => RacoonWb.getDebugState().strokeCount")}s)')

                # 4. Desktop mutates live (adds '节点00') -> Web sees 3 nodes immediately!
                t0 = time.time()
                api_post('/__desktop/mutate', {
                    'title': '无标题看板',
                    'cursorX': 300, 'cursorY': 260,
                    'doc': {
                        'version': 1,
                        'nodes': [{'id': 'n_00', 'type': 'shape', 'x': 120, 'y': 80, 'width': 180, 'height': 90, 'zIndex': 6, 'data': {'shape': 'rounded', 'text': '节点00', 'fill': 'rgba(35,42,56,0.78)', 'stroke': '#60A5FA', 'strokeWidth': 2, 'textColor': '#EDF2FA', 'fontSize': 14}}],
                        'edges': [], 'strokes': [], 'settings': {'showGrid': True},
                    },
                })
                page.wait_for_function('() => RacoonWb.getDebugState().nodeCount === 3', timeout=4000)
                dt_live = int((time.time() - t0) * 1000)
                record('Desktop live edit ("节点00") syncs to Web in real time', True, f'{dt_live}ms, nodeCount=3')

                # 5. Simulate stale D1 pull arriving on Web while Web is live in collab room -> MUST NOT clobber live 3-node canvas!
                api_post('/__desktop/d1_push_stale', {
                    'id': board_id, 'title': '无标题看板', 'kind': 'normal', 'pinned': False,
                    'node_count': 1, 'thumbnail': '', 'viewport_json': '{"x":0,"y":0,"zoom":1}',
                    'doc_json': '{"version":1,"nodes":[{"id":"n_stale"}],"edges":[],"strokes":[],"settings":{"showGrid":true}}',
                    'created_at': int(time.time() * 1000) - 5000, 'updated_at': int(time.time() * 1000),
                })
                page.evaluate('() => syncFromCloud(true)')
                page.wait_for_timeout(450)
                still_3 = page.evaluate('() => RacoonWb.getDebugState().nodeCount === 3 && RacoonWb.getDebugState().strokeCount === 2')
                record('D1 Pull Guard: Periodic D1 sync NEVER clobbers active live collab canvas on Web', still_3, f'dbg={page.evaluate("() => RacoonWb.getDebugState()")}')

                # 6. Desktop drops an image -> Web IMMEDIATELY shows loading shimmer ("对端正在加密上传图片…"), then hydrates real E2EE image once R2 upload finishes!
                api_post('/__desktop/drop_image_start', {'nodeId': 'n_img_live', 'assetId': 'wb_asset_chart_1.svg'})
                page.wait_for_selector('.wbc-node[data-node-id="n_img_live"] .wbc-img-ph:not(.is-hidden)', timeout=4000)
                ph_txt = page.locator('.wbc-node[data-node-id="n_img_live"] .wbc-img-ph-txt').inner_text()
                record('Real-Time Image Drop (Phase 1): Web immediately displays loading shimmer & upload status',
                       '上传' in ph_txt or '同步' in ph_txt, f'placeholder="{ph_txt}"')
                page.screenshot(path=os.path.join(SCRATCH_DIR, 'wb_collab_img_uploading.png'))

                t0 = time.time()
                api_post('/__desktop/drop_image_finish', {'assetId': 'wb_asset_chart_1.svg'})
                page.wait_for_selector('.wbc-node[data-node-id="n_img_live"] img.wbc-img-el.loaded', timeout=4000)
                page.wait_for_timeout(150)
                nat_w = page.evaluate('() => document.querySelector(\'.wbc-node[data-node-id="n_img_live"] img\')?.naturalWidth || 0')
                ph_hidden = page.evaluate('() => document.querySelector(\'.wbc-node[data-node-id="n_img_live"] .wbc-img-ph\')?.classList.contains("is-hidden")')
                dt_img = int((time.time() - t0) * 1000)
                record('Real-Time Image Drop (Phase 2): Web decrypts RCS1 R2 blob & fades in photo automatically',
                       nat_w > 0 and ph_hidden, f'naturalWidth={nat_w} phHidden={ph_hidden} in {dt_img}ms')
                page.screenshot(path=os.path.join(SCRATCH_DIR, 'wb_collab_img_loaded.png'))

                # 7. PWA Optimistic Image Upload: portrait 400x880 image IMMEDIATELY places proportional loading placeholder BEFORE R2 PUT completes, then fills in-place!
                def delay_asset_put(route):
                    if route.request.method == 'PUT':
                        time.sleep(0.45)
                    route.continue_()
                page.route('**/api/assets/*', delay_asset_put)

                portrait_svg = b'<svg xmlns="http://www.w3.org/2000/svg" width="400" height="880" viewBox="0 0 400 880"><rect width="400" height="880" rx="24" fill="#1E293B"/><rect x="30" y="60" width="340" height="760" rx="16" fill="#3B82F6"/></svg>'
                page.evaluate('() => { window.RacoonWb.triggerImageUpload(); }')
                page.locator('#wbImageUploadInp').set_input_files({
                    'name': 'iphone_portrait.svg',
                    'mimeType': 'image/svg+xml',
                    'buffer': portrait_svg,
                })
                # Immediately (while PUT is delayed 450ms!) proportional portrait image renders optimistically with top-right upload ring
                page.wait_for_function('() => RacoonWb.getDebugState().nodeCount === 5', timeout=2000)
                ph_info = page.evaluate('''() => {
                  const nodes = Array.from(document.querySelectorAll('.wbc-node.wbc-image'));
                  const last = nodes[nodes.length - 1];
                  if (!last) return null;
                  const img = last.querySelector('img.wbc-img-el');
                  const ring = last.querySelector(':scope > .img-up-ring');
                  return {
                    id: last.getAttribute('data-node-id'),
                    w: parseFloat(last.style.width),
                    h: parseFloat(last.style.height),
                    imgVisible: Boolean(img && img.classList.contains('loaded') && img.getAttribute('src')),
                    ringState: ring?.dataset?.state || null,
                    ringLabel: ring?.getAttribute('aria-label') || '',
                  };
                }''')
                ratio_ok = bool(ph_info and ph_info['w'] < ph_info['h'] and abs((ph_info['w'] / ph_info['h']) - (400 / 880)) < 0.03)
                record('PWA Optimistic Upload (Phase 1): Proportional portrait image displays immediately with top-right ring while uploading',
                       bool(ph_info and ph_info['imgVisible'] and ph_info['ringState'] in ('encrypting', 'uploading') and ratio_ok),
                       f'ph_info={ph_info}')

                # Wait for PUT to finish -> ring transitions to emerald .is-done with zero duplicate nodes
                nid = ph_info['id']
                page.wait_for_selector(f'.wbc-node[data-node-id="{nid}"] > .img-up-ring.is-done', timeout=4000)
                page.wait_for_timeout(120)
                done_info = page.evaluate(f'''() => {{
                  const el = document.querySelector('.wbc-node[data-node-id="{nid}"]');
                  return {{
                    nodeCount: RacoonWb.getDebugState().nodeCount,
                    natW: el?.querySelector('img')?.naturalWidth || 0,
                    natH: el?.querySelector('img')?.naturalHeight || 0,
                    phHidden: Boolean(el?.querySelector('.wbc-img-ph')?.classList.contains('is-hidden')),
                    ringDone: Boolean(el?.querySelector(':scope > .img-up-ring.is-done')),
                  }};
                }}''')
                record('PWA Optimistic Upload (Phase 2): Background upload finishes cleanly to emerald check in-place',
                       done_info['nodeCount'] == 5 and done_info['natW'] == 400 and done_info['natH'] == 880 and done_info['phHidden'] and done_info['ringDone'],
                       f'done_info={done_info}')
                page.unroute('**/api/assets/*')

                # 8. iOS PWA Long Suspension & Interrupted Gesture Recovery:
                # Simulate mid-touch minimize (pointerdown without pointerup + persisted pagehide + blur + visibility hidden->visible + pageshow)
                ios_res = page.evaluate('''() => {
                  const stage = document.getElementById('wbCanvasStage');
                  const r = stage.getBoundingClientRect();
                  RacoonWb.setTool('select');
                  // 1. Mid-touch swipe without pointerup (classic iOS home-bar minimize)
                  stage.dispatchEvent(new PointerEvent('pointerdown', {
                    bubbles: true, cancelable: true, pointerId: 77, pointerType: 'touch', isPrimary: true,
                    clientX: r.left + 80, clientY: r.top + 120,
                  }));
                  const stuckBefore = RacoonWb.getDebugState();
                  // 2. iOS persisted pagehide + blur + visibility hidden -> visible + pageshow
                  window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }));
                  window.dispatchEvent(new Event('blur'));
                  RacoonWb.onAppSuspend();
                  window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
                  RacoonWb.onAppResume();
                  const afterResume = RacoonWb.getDebugState();
                  // 3. Verify toolbar tool switching & HUD stay synchronized
                  RacoonWb.setTool('pen');
                  const penHudVisible = !document.getElementById('wbSelectionHud').classList.contains('hidden');
                  const penBtnActive = document.querySelector('[data-wb-tool="pen"]').classList.contains('active');
                  RacoonWb.setTool('select');
                  // 4. Verify single-finger drag pans cleanly without false pinch-zoom!
                  const zoomBefore = RacoonWb.getDebugState().vp.zoom;
                  const xBefore = RacoonWb.getDebugState().vp.x;
                  stage.dispatchEvent(new PointerEvent('pointerdown', {
                    bubbles: true, cancelable: true, pointerId: 88, pointerType: 'touch', isPrimary: true,
                    clientX: r.left + 40, clientY: r.top + 90,
                  }));
                  stage.dispatchEvent(new PointerEvent('pointermove', {
                    bubbles: true, cancelable: true, pointerId: 88, pointerType: 'touch', isPrimary: true,
                    clientX: r.left + 110, clientY: r.top + 130,
                  }));
                  const midDrag = RacoonWb.getDebugState();
                  stage.dispatchEvent(new PointerEvent('pointerup', {
                    bubbles: true, cancelable: true, pointerId: 88, pointerType: 'touch', isPrimary: true,
                    clientX: r.left + 110, clientY: r.top + 130,
                  }));
                  const afterDrag = RacoonWb.getDebugState();
                  return {
                    stuckPtrs: stuckBefore.activePointerCount,
                    resumedPtrs: afterResume.activePointerCount,
                    resumedMode: afterResume.gestureMode,
                    penHudVisible, penBtnActive,
                    midMode: midDrag.gestureMode,
                    zoomSame: Math.abs(afterDrag.vp.zoom - zoomBefore) < 0.001,
                    pannedDx: Math.round(afterDrag.vp.x - xBefore),
                    finalPtrs: afterDrag.activePointerCount,
                    appStillUnlocked: !document.getElementById('appView').classList.contains('hidden'),
                  };
                }''')
                record('iOS PWA Suspend/Resume Recovery: Purges leaked pointers, keeps session intact, toolbar & pan work cleanly',
                       ios_res['stuckPtrs'] == 1 and ios_res['resumedPtrs'] == 0 and ios_res['resumedMode'] is None
                       and ios_res['penHudVisible'] and ios_res['penBtnActive']
                       and ios_res['midMode'] == 'pan' and ios_res['zoomSame'] and abs(ios_res['pannedDx'] - 70) <= 2
                       and ios_res['finalPtrs'] == 0 and ios_res['appStillUnlocked'],
                       f'ios_res={ios_res}')

                # 9. Live Thumbnail Regeneration on Close: draw a new stroke & immediately return to Gallery -> card thumbnail MUST update synchronously!
                page.evaluate('''() => {
                  RacoonWb.closeBoard();
                }''')
                page.wait_for_selector(f'.wbg-card[data-board-id="{board_id}"] img.wbg-thumb-img', timeout=3000)
                thumb_before = page.evaluate(f'() => document.querySelector(\'.wbg-card[data-board-id="{board_id}"] img.wbg-thumb-img\')?.getAttribute("src") || ""')

                # Re-open board, draw a bright pink stroke, and immediately tap Back without waiting for 700ms debounce!
                page.click(f'.wbg-card[data-board-id="{board_id}"]')
                page.wait_for_selector('#wbCanvasStage', timeout=4000)
                page.evaluate('() => { RacoonWb.setTool("pen"); RacoonWb.setPenColor("#F43F5E"); }')
                box = page.locator('#wbCanvasStage').bounding_box()
                page.mouse.move(box['x'] + 60, box['y'] + 180)
                page.mouse.down()
                page.mouse.move(box['x'] + 220, box['y'] + 320, steps=6)
                page.mouse.up()
                page.evaluate('() => RacoonWb.closeBoard()')
                page.wait_for_selector(f'.wbg-card[data-board-id="{board_id}"] img.wbg-thumb-img', timeout=3000)
                page.wait_for_timeout(120)
                thumb_after = page.evaluate(f'''() => {{
                  const img = document.querySelector('.wbg-card[data-board-id="{board_id}"] img.wbg-thumb-img');
                  return {{ src: img?.getAttribute('src') || '', w: img?.naturalWidth || 0, h: img?.naturalHeight || 0 }};
                }}''')
                record('PWA Whiteboard Gallery Thumbnail: Immediately regenerates & reflects newly drawn stroke on return',
                       thumb_after['src'].startswith('data:image/') and thumb_after['src'] != thumb_before and thumb_after['w'] == 440 and thumb_after['h'] == 270,
                       f'changed={thumb_after["src"] != thumb_before}, size={thumb_after["w"]}x{thumb_after["h"]}, len={len(thumb_after["src"])}')

                record('Zero JS console/page errors', len(errors) == 0, str(errors))
            finally:
                browser.close()
    finally:
        srv.terminate()
        srv.wait(timeout=5)

    passed = sum(1 for _, ok in results if ok)
    print(f'\n=== CROSS-PLATFORM DESKTOP<->WEB E2E: {passed}/{len(results)} PASSED ===')

if __name__ == '__main__':
    main()
