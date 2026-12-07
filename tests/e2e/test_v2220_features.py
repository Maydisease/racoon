import os, subprocess
from playwright.sync_api import sync_playwright

SCRATCH = os.path.dirname(os.path.abspath(__file__))
OUT_DIR = os.environ.get("E2E_OUT_DIR", "/tmp/racoon-e2e-artifacts")
os.makedirs(OUT_DIR, exist_ok=True)
CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
PORT = 47952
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
        assert ready, 'Mock server failed'

        with sync_playwright() as p:
            browser = p.chromium.launch(executable_path=CHROME_PATH, headless=True)

            # ---- PART 1: Mobile PWA Tests (sync:_signal, Toast positioning, Hot Update Pill, Offline Outbox, Batch Cleanup) ----
            ctx_m = browser.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True, device_scale_factor=2)
            page_m = ctx_m.new_page()
            errors_m = []
            page_m.on('pageerror', lambda e: errors_m.append(str(e)))
            ws_urls = []
            page_m.on('websocket', lambda ws: ws_urls.append(ws.url))

            # Intercept /api/sync/status once with newer server version to verify Hot Update Pill!
            bump_ver = {'once': True}
            def handle_status(route):
                resp = route.fetch()
                body = resp.json()
                if bump_ver['once']:
                    bump_ver['once'] = False
                    body['version'] = '9.9.9'
                route.fulfill(response=resp, json=body)
            page_m.route('**/api/sync/status*', handle_status)

            page_m.goto(f'http://127.0.0.1:{PORT}/', wait_until='domcontentloaded')
            page_m.fill('#passInput', PASS)
            page_m.click('#unlockBtn')
            page_m.wait_for_selector('#appView:not(.hidden)', timeout=10000)
            page_m.wait_for_timeout(1200)

            # 1. Verify sync:_signal real-time trigger room joined
            has_signal_ws = any('sync%3A_signal' in u or 'sync:_signal' in u for u in ws_urls)
            print('[1] WS rooms:', len(ws_urls), 'has sync:_signal=', has_signal_ws, flush=True)
            assert has_signal_ws, f'Missing sync:_signal WS room! Got: {ws_urls}'

            # 2. Verify mobile toast sits cleanly BELOW mobile topbar title (trigger real sync toast)
            page_m.evaluate("() => switchTab('whiteboards')")
            page_m.wait_for_timeout(300)
            page_m.evaluate("() => syncFromCloud(false)")
            page_m.wait_for_timeout(350)
            toast_metrics = page_m.evaluate('''() => {
              const t = document.getElementById('toast').getBoundingClientRect();
              const title = document.getElementById('mobileTabTitle').getBoundingClientRect();
              const toastEl = document.getElementById('toast');
              const shown = Number(getComputedStyle(toastEl).opacity) > 0.5 || toastEl.classList.contains('show') || toastEl.classList.contains('visible');
              return { shown, cls: toastEl.className, toastTop: Math.round(t.top), titleBottom: Math.round(title.bottom) };
            }''')
            print('[2] Mobile toast metrics:', toast_metrics, flush=True)
            assert toast_metrics['shown'] and toast_metrics['toastTop'] >= toast_metrics['titleBottom'], f'Toast overlaps title: {toast_metrics}'

            # 3. Verify Hot Update Pill triggered by /api/sync/status version mismatch (9.9.9) & dismisses cleanly
            page_m.wait_for_timeout(1600)
            pill_ok = page_m.evaluate('''() => {
              const el = document.getElementById('pwaUpdatePill');
              const vis = Boolean(el && !el.classList.contains('hidden') && el.textContent.includes('9.9.9'));
              if (typeof dismissPwaUpdatePill === 'function') dismissPwaUpdatePill();
              const hid = Boolean(el && el.classList.contains('hidden'));
              return { vis, hid, text: el?.textContent?.trim() || '' };
            }''')
            print('[3] Hot update pill:', pill_ok, flush=True)
            assert pill_ok['vis'] and pill_ok['hid'], f'Update pill failed: {pill_ok}'
            page_m.unroute('**/api/sync/status*')

            # 4. Verify Offline Outbox queues failed pushMutation & flushes on reconnect!
            fail_push = {'on': True}
            push_succeeded = {'count': 0}
            def handle_push(route):
                if fail_push['on']:
                    route.abort('internetdisconnected')
                else:
                    push_succeeded['count'] += 1
                    route.continue_()
            page_m.route('**/api/sync/push', handle_push)

            page_m.evaluate("() => RacoonWb.createNewBoard()")
            page_m.wait_for_selector('#wbCanvasStage', timeout=5000)
            page_m.wait_for_timeout(500)
            page_m.evaluate("() => RacoonWb.closeBoard()")
            page_m.wait_for_timeout(350)
            sub_offline = page_m.evaluate("() => document.getElementById('mobileTabSubText')?.textContent || ''")
            print('[4a] Offline outbox header sub:', sub_offline, flush=True)
            assert '待发' in sub_offline, f'Expected pending outbox badge in header sub, got: {sub_offline}'

            # Reconnect -> dispatch online event -> outbox flushes automatically!
            fail_push['on'] = False
            page_m.evaluate("() => window.dispatchEvent(new Event('online'))")
            page_m.wait_for_timeout(900)
            sub_online = page_m.evaluate("() => document.getElementById('mobileTabSubText')?.textContent || ''")
            print('[4b] After online reconnect:', sub_online, 'push_succeeded=', push_succeeded['count'], flush=True)
            assert '待发' not in sub_online and push_succeeded['count'] >= 1, f'Outbox did not auto-flush: sub={sub_online}, pushes={push_succeeded}'
            page_m.unroute('**/api/sync/push')

            # 5. Verify Gallery Conflict-Copy Cleanup & Batch Multi-Select Delete
            batch_res = page_m.evaluate('''async () => {
              // Create 2 boards, rename one to contain '冲突副本'
              await RacoonWb.createNewBoard();
              const cfId = RacoonWb.getActiveBoardId();
              RacoonWb.promptRenameBoard(cfId);
              document.getElementById('wbRenameInp').value = '看板 X（冲突副本 12-04 14:19）';
              await RacoonWb.commitRenameBoard(cfId);
              RacoonWb.closeBoard();
              await RacoonWb.createNewBoard();
              const delId = RacoonWb.getActiveBoardId();
              RacoonWb.closeBoard();
              await new Promise(r => setTimeout(r, 200));
              const cfBefore = RacoonWb.getConflictCount();
              // Execute conflict cleanup (override confirm modal cleanly by calling confirm/execute)
              const cardsBefore = document.querySelectorAll('.wbg-card').length;
              RacoonWb.toggleBatchMode(true);
              const inBatchChecks = document.querySelectorAll('.wbg-batch-check').length;
              RacoonWb.toggleBatchSelect(delId);
              const selCount = document.querySelectorAll('.wbg-card.is-batch-sel').length;
              await RacoonWb.executeBatchDelete();
              await new Promise(r => setTimeout(r, 250));
              const cardsAfter = document.querySelectorAll('.wbg-card').length;
              return { cfBefore, cardsBefore, inBatchChecks, selCount, cardsAfter };
            }''')
            print('[5] Gallery batch & conflict cleanup:', batch_res, flush=True)
            assert batch_res['cfBefore'] >= 1 and batch_res['inBatchChecks'] >= 2 and batch_res['selCount'] == 1 and batch_res['cardsAfter'] == batch_res['cardsBefore'] - 1, f'Batch failed: {batch_res}'

            # ---- PART 2: Desktop Web Whiteboard Power Features (Snap Guides, E2EE Snapshots, Sticky Photo) ----
            ctx_d = browser.new_context(viewport={'width': 1280, 'height': 840}, device_scale_factor=2)
            page_d = ctx_d.new_page()
            errors_d = []
            page_d.on('pageerror', lambda e: errors_d.append(str(e)))
            page_d.goto(f'http://127.0.0.1:{PORT}/', wait_until='domcontentloaded')
            page_d.fill('#passInput', PASS)
            page_d.click('#unlockBtn')
            page_d.wait_for_selector('#appView:not(.hidden)', timeout=10000)
            page_d.wait_for_timeout(900)

            page_d.evaluate("() => switchTab('whiteboards')")
            page_d.wait_for_timeout(300)

            # Create a fresh board & insert 2 sticky nodes via public API
            page_d.evaluate('''async () => {
              await RacoonWb.createNewBoard();
              RacoonWb.addNode('sticky');
              closeModal();
              RacoonWb.addNode('sticky');
              closeModal();
            }''')
            page_d.wait_for_timeout(400)

            # A. Verify Snap Alignment Guides appear when dragging node 2 near node 1!
            nodes_boxes = page_d.evaluate('''() => {
              return [...document.querySelectorAll('.wbc-node')].map(el => {
                const r = el.getBoundingClientRect();
                return { id: el.getAttribute('data-node-id'), x: r.x, y: r.y, w: r.width, h: r.height };
              });
            }''')
            print('[6a] Nodes boxes:', nodes_boxes, flush=True)
            assert len(nodes_boxes) == 2
            n1, n2 = nodes_boxes[0], nodes_boxes[1]
            # Drag n2 vertically so its top aligns with n1.y!
            start_x, start_y = n2['x'] + 40, n2['y'] + 40
            target_y = start_y + (n1['y'] - n2['y']) + 2  # within 7px snap threshold!
            page_d.mouse.move(start_x, start_y)
            page_d.mouse.down()
            page_d.mouse.move(start_x + 40, target_y, steps=6)
            page_d.wait_for_timeout(120)
            snap_lines = page_d.locator('.wbc-snap-line').count()
            page_d.screenshot(path=os.path.join(OUT_DIR, 'v2220_snap_guides.png'))
            page_d.mouse.up()
            page_d.wait_for_timeout(120)
            snap_lines_after = page_d.locator('.wbc-snap-line').count()
            print(f'[6b] Snap guides during drag={snap_lines}, after release={snap_lines_after}', flush=True)
            assert snap_lines >= 1 and snap_lines_after == 0, f'Snap guides failed: during={snap_lines}, after={snap_lines_after}'

            # B. Verify E2EE Whiteboard Snapshot Create -> Mutate -> Restore
            snap_res = page_d.evaluate('''async () => {
              await RacoonWb.createBoardSnapshot('V1 基线快照');
              await new Promise(r => setTimeout(r, 300));
              const beforeNodes = RacoonWb.getDebugState().nodeCount;
              // Add a 3rd node to mutate state
              RacoonWb.addNode('shape');
              const mutatedNodes = RacoonWb.getDebugState().nodeCount;
              // Open snapshots modal and click Restore on V1
              RacoonWb.openSnapshotsModal();
              await new Promise(r => setTimeout(r, 150));
              const modalText = document.getElementById('modalMask')?.textContent || '';
              const restoreBtn = [...document.querySelectorAll('#modalMask button')].find(b => b.textContent.includes('恢复'));
              const onclickAttr = restoreBtn?.getAttribute('onclick') || '';
              const m = onclickAttr.match(/restoreBoardSnapshot\('([^']+)'\)/);
              if (m) {
                window.confirm = () => true;
                await RacoonWb.restoreBoardSnapshot(m[1]);
              }
              closeModal();
              await new Promise(r => setTimeout(r, 300));
              const restoredNodes = RacoonWb.getDebugState().nodeCount;
              return { beforeNodes, mutatedNodes, restoredNodes, hasTitle: modalText.includes('V1 基线快照') || modalText.includes('历史快照'), hasRestoreBtn: Boolean(m) };
            }''')
            print('[7] E2EE Snapshots:', snap_res, flush=True)
            assert snap_res['beforeNodes'] == 2 and snap_res['mutatedNodes'] == 3 and snap_res['restoredNodes'] == 2 and snap_res['hasTitle'] and snap_res['hasRestoreBtn'], f'Snapshots failed: {snap_res}'

            # C. Verify Sticky Note Editor Modal has '+ 插入加密附图' button!
            sticky_photo_ok = page_d.evaluate('''async () => {
              const firstNode = document.querySelector('.wbc-node');
              firstNode.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
              await new Promise(r => setTimeout(r, 150));
              const txt = document.getElementById('modalMask')?.textContent || '';
              closeModal();
              return txt.includes('插入加密附图');
            }''')
            print('[8] Sticky photo attachment button present:', sticky_photo_ok, flush=True)
            assert sticky_photo_ok, 'Missing + 插入加密附图 in sticky editor modal!'

            assert len(errors_m) == 0, f'Mobile page errors: {errors_m}'
            assert len(errors_d) == 0, f'Desktop page errors: {errors_d}'
            print('\n=== ALL v2.22.0 NEW FEATURE E2E TESTS (8/8): PASSED! ===', flush=True)
            browser.close()
    finally:
        srv.terminate()
        srv.wait(timeout=5)

if __name__ == '__main__':
    main()
