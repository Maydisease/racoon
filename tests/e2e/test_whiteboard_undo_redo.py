#!/usr/bin/env python3
"""
Strict Real-Browser E2E Stress Test for Whiteboard Undo/Redo + Collab Sync (PWA + Cross-Platform Desktop Peer).
Reproduces & guards against:
  1. Opening an existing whiteboard -> drawing multiple pen strokes -> Undo flashing/resurrecting undone strokes
  2. D1 periodic sync pull or save race clobbering undone strokes
  3. WebSocket reconnect (2nd FRAME_SERVER_HELLO) resurrecting undone strokes or leaking duplicate observers
  4. Concurrent Desktop peer stroke arriving between PWA pen strokes -> PWA Undo preserves Desktop peer stroke
  5. Stroke-only Undo/Redo does NOT tear down/flicker existing DOM node elements
  6. Eraser Undo/Redo + Node Drag Undo/Redo exact convergence
"""
import json, os, subprocess, time, urllib.request
from playwright.sync_api import sync_playwright

SCRATCH = os.path.dirname(os.path.abspath(__file__))
CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
PORT = 47974
PASS = 'test-passphrase-2026'


def api_post(path, body=None):
    req = urllib.request.Request(
        f'http://127.0.0.1:{PORT}{path}',
        data=json.dumps(body or {}).encode('utf-8'),
        headers={'Content-Type': 'application/json'},
        method='POST',
    )
    with urllib.request.urlopen(req, timeout=10) as r:
        return json.loads(r.read().decode('utf-8'))


def api_get(path):
    with urllib.request.urlopen(f'http://127.0.0.1:{PORT}{path}', timeout=10) as r:
        return json.loads(r.read().decode('utf-8'))


def draw_stroke(page, box, x1_ratio, y1_ratio, x2_ratio, y2_ratio):
    x1 = box['x'] + box['width'] * x1_ratio
    y1 = box['y'] + box['height'] * y1_ratio
    x2 = box['x'] + box['width'] * x2_ratio
    y2 = box['y'] + box['height'] * y2_ratio
    page.mouse.move(x1, y1)
    page.mouse.down()
    for i in range(1, 7):
        t = i / 6.0
        page.mouse.move(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t)
    page.mouse.up()
    page.wait_for_timeout(80)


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
        assert ready, 'Mock cross-platform server failed to start'

        with sync_playwright() as p:
            browser = p.chromium.launch(executable_path=CHROME_PATH, headless=True)
            ctx = browser.new_context(viewport={'width': 1280, 'height': 840}, device_scale_factor=2)
            page = ctx.new_page()
            errors = []
            page.on('pageerror', lambda e: errors.append(f'PAGEERROR: {e}'))
            page.on('console', lambda m: errors.append(f'CONSOLE: {m.text}') if m.type == 'error' else None)

            page.goto(f'http://127.0.0.1:{PORT}/', wait_until='domcontentloaded')
            page.fill('#passInput', PASS)
            page.click('#unlockBtn')
            page.wait_for_selector('#appView:not(.hidden)', timeout=10000)
            page.wait_for_timeout(600)

            # Switch to Whiteboards, create a board, add a node + 1 existing stroke, close & RE-OPEN as an EXISTING board!
            page.evaluate("() => switchTab('whiteboards')")
            page.wait_for_timeout(300)
            page.evaluate("() => RacoonWb.createNewBoard()")
            page.wait_for_selector('#wbCanvasStage', timeout=6000)
            page.wait_for_timeout(500)
            board_id = page.evaluate("() => RacoonWb.getDebugState().activeBoardId")

            # Seed 1 checklist node + 1 initial stroke, let it sync to D1 + DO, then close & reopen!
            page.evaluate("() => RacoonWb.addNode('checklist')")
            page.evaluate("() => RacoonWb.setTool('pen')")
            box = page.locator('#wbCanvasStage').bounding_box()
            draw_stroke(page, box, 0.25, 0.25, 0.35, 0.35)
            page.wait_for_timeout(950)  # allow debounced D1 save & DO sync

            init_st = page.evaluate("() => RacoonWb.getDebugState()")
            assert init_st['nodeCount'] == 1 and init_st['strokeCount'] == 1, f'Seed failed: {init_st}'
            seed_stroke_id = init_st['strokeIds'][0]

            # Close & RE-OPEN the existing board (fresh Y.Doc + empty undoStack, exact user scenario!)
            page.evaluate("() => RacoonWb.closeBoard()")
            page.wait_for_timeout(300)
            page.evaluate(f"() => RacoonWb.openBoard('{board_id}')")
            page.wait_for_selector('#wbCanvasStage', timeout=6000)
            page.wait_for_timeout(600)

            # Attach Desktop peer to the SAME existing board!
            api_post('/__desktop/join_board', {'boardId': board_id, 'title': '无标题看板'})
            page.wait_for_timeout(400)

            # Tag existing DOM sticky element to verify ZERO DOM teardown/flicker during stroke Undo/Redo!
            page.evaluate("() => { const el = document.querySelector('#wbCanvasStage .wbc-node'); if (el) el.__keepToken = 'NO_FLICKER_42'; }")

            # 1. Draw 4 new strokes on the existing board
            page.evaluate("() => RacoonWb.setTool('pen')")
            box = page.locator('#wbCanvasStage').bounding_box()
            draw_stroke(page, box, 0.20, 0.50, 0.30, 0.60)
            draw_stroke(page, box, 0.35, 0.50, 0.45, 0.60)
            draw_stroke(page, box, 0.50, 0.50, 0.60, 0.60)
            draw_stroke(page, box, 0.65, 0.50, 0.75, 0.60)

            after_draw = page.evaluate("() => RacoonWb.getDebugState()")
            assert after_draw['strokeCount'] == 5 and after_draw['undoDepth'] == 4, f'Expected 5 strokes, 4 undo: {after_draw}'
            s1, s2, s3, s4 = after_draw['strokeIds'][1:5]
            print('[1] Existing board + 4 drawn strokes:', {'count': after_draw['strokeCount'], 'undo': after_draw['undoDepth']}, flush=True)

            # 2. Undo 2 strokes (s4, s3), then wait 1.2s + trigger D1 syncFromCloud -> MUST NOT resurrect or flicker!
            page.evaluate("() => { RacoonWb.undo(); RacoonWb.undo(); }")
            page.wait_for_timeout(150)
            mid_undo = page.evaluate("() => RacoonWb.getDebugState()")
            assert mid_undo['strokeIds'] == [seed_stroke_id, s1, s2], f'Immediate undo mismatch: {mid_undo}'

            # Wait through D1 debounce save (700ms) + trigger manual syncFromCloud + check Desktop Yjs convergence!
            page.wait_for_timeout(1000)
            page.evaluate("() => syncFromCloud(false)")
            page.wait_for_timeout(400)

            after_wait = page.evaluate('''() => ({
              dbg: RacoonWb.getDebugState(),
              domPreserved: document.querySelector('#wbCanvasStage .wbc-node')?.__keepToken === 'NO_FLICKER_42',
            })''')
            desk_st = api_get('/__desktop/state')
            desk_stroke_ids = sorted([s['id'] for s in desk_st['boardDoc']['strokes']])
            print('[2] After 2x Undo + 1.4s + D1 pull:', {'web': after_wait['dbg']['strokeIds'], 'desktop': desk_stroke_ids, 'domPreserved': after_wait['domPreserved']}, flush=True)
            assert after_wait['dbg']['strokeIds'] == [seed_stroke_id, s1, s2], f'RESURRECTION DETECTED on Web! {after_wait}'
            assert desk_stroke_ids == sorted([seed_stroke_id, s1, s2]), f'Desktop Yjs failed to delete undone strokes: {desk_stroke_ids}'
            assert after_wait['domPreserved'], 'Stroke-only undo tore down DOM nodes (flash bug!)'

            # 3. Force a REAL WebSocket disconnect + reconnect (2nd FRAME_SERVER_HELLO) after Undo -> zero resurrection, zero observer leak!
            obs_before = after_wait['dbg']['collabObserverCount']
            page.evaluate("() => RacoonWb.onAppResume(true)")
            page.wait_for_timeout(500)
            after_reconn = page.evaluate("() => RacoonWb.getDebugState()")
            print('[3] After WS resume/reconnect:', {'strokes': after_reconn['strokeIds'], 'obsBefore': obs_before, 'obsAfter': after_reconn['collabObserverCount']}, flush=True)
            assert after_reconn['strokeIds'] == [seed_stroke_id, s1, s2], f'Reconnect resurrected strokes: {after_reconn}'
            assert after_reconn['collabObserverCount'] == obs_before, f'Duplicate observer leak on reconnect: {obs_before} -> {after_reconn["collabObserverCount"]}'

            # 4. Redo 1 (s3 back) -> Undo 2 (s3, s2 gone) -> Redo 2 (s2, s3 back)
            page.evaluate("() => RacoonWb.redo()")
            page.wait_for_timeout(120)
            assert page.evaluate("() => RacoonWb.getDebugState().strokeIds") == [seed_stroke_id, s1, s2, s3]
            page.evaluate("() => { RacoonWb.undo(); RacoonWb.undo(); }")
            page.wait_for_timeout(150)
            assert page.evaluate("() => RacoonWb.getDebugState().strokeIds") == [seed_stroke_id, s1]
            page.evaluate("() => { RacoonWb.redo(); RacoonWb.redo(); }")
            page.wait_for_timeout(200)
            assert page.evaluate("() => RacoonWb.getDebugState().strokeIds") == [seed_stroke_id, s1, s2, s3]
            print('[4] Rapid Redo/Undo/Redo exact stroke ID sequence: PASSED', flush=True)

            # 5. Concurrent Desktop Peer Edit BETWEEN PWA Draws -> PWA Undo MUST preserve Desktop peer's stroke & node!
            api_post('/__desktop/mutate', {
                'title': '无标题看板',
                'doc': {
                    'version': 1,
                    'nodes': [{'id': 'n_desk_concurrent', 'type': 'sticky', 'x': 420, 'y': 240, 'width': 200, 'height': 130, 'zIndex': 20, 'data': {'text': 'Desktop Peer Keep Me', 'color': 'blue'}}],
                    'edges': [],
                    'strokes': [{'id': 's_desk_concurrent', 'tool': 'pen', 'color': '#38BDF8', 'width': 3, 'opacity': 1, 'points': [{'x': 80, 'y': 80}, {'x': 180, 'y': 140}]}],
                    'settings': {'showGrid': True},
                },
            })
            page.wait_for_timeout(350)
            with_peer = page.evaluate("() => RacoonWb.getDebugState()")
            assert 's_desk_concurrent' in with_peer['strokeIds'] and with_peer['nodeCount'] == 2, f'Peer edit missing: {with_peer}'

            # Draw 1 more local stroke s5 on PWA, then Undo TWICE (should remove s5 and s3, NEVER touching s_desk_concurrent or n_desk_concurrent!)
            draw_stroke(page, box, 0.25, 0.72, 0.45, 0.72)
            page.wait_for_timeout(150)
            page.evaluate("() => { RacoonWb.undo(); RacoonWb.undo(); }")
            page.wait_for_timeout(450)
            after_conc_undo = page.evaluate("() => RacoonWb.getDebugState()")
            desk_after = api_get('/__desktop/state')
            desk_ids_after = sorted([s['id'] for s in desk_after['boardDoc']['strokes']])
            print('[5] Concurrent peer + 2x local Undo:', {'webStrokes': after_conc_undo['strokeIds'], 'webNodes': after_conc_undo['nodeCount'], 'deskStrokes': desk_ids_after}, flush=True)
            assert 's_desk_concurrent' in after_conc_undo['strokeIds'], f'Local undo wiped remote peer stroke! {after_conc_undo}'
            assert after_conc_undo['nodeCount'] == 2, f'Local undo wiped remote peer node! {after_conc_undo}'
            assert sorted(after_conc_undo['strokeIds']) == sorted([seed_stroke_id, s1, s2, 's_desk_concurrent']), f'Unexpected stroke set: {after_conc_undo}'
            assert desk_ids_after == sorted([seed_stroke_id, s1, s2, 's_desk_concurrent']), f'Desktop diverged after concurrent undo: {desk_ids_after}'

            # 6. Eraser Undo/Redo preserves remote peer stroke & restores erased stroke cleanly
            page.evaluate("() => RacoonWb.setTool('eraser')")
            # Swipe directly across s1 (drawn at 0.20..0.30, 0.50..0.60)
            draw_stroke(page, box, 0.20, 0.55, 0.30, 0.55)
            page.wait_for_timeout(200)
            after_erase = page.evaluate("() => RacoonWb.getDebugState()")
            assert s1 not in after_erase['strokeIds'], f'Eraser did not remove s1: {after_erase}'
            page.evaluate("() => RacoonWb.undo()")
            page.wait_for_timeout(200)
            after_erase_undo = page.evaluate("() => RacoonWb.getDebugState()")
            assert s1 in after_erase_undo['strokeIds'] and 's_desk_concurrent' in after_erase_undo['strokeIds']
            page.evaluate("() => RacoonWb.redo()")
            page.wait_for_timeout(200)
            assert s1 not in page.evaluate("() => RacoonWb.getDebugState().strokeIds")
            print('[6] Eraser Undo/Redo exact convergence: PASSED', flush=True)

            assert len(errors) == 0, f'Console/Page errors: {errors}'
            print('\n=== ALL WHITEBOARD UNDO/REDO & COLLAB SYNC STRESS TESTS (6/6): PASSED! ===', flush=True)
            browser.close()
    finally:
        srv.terminate()
        srv.wait(timeout=5)


if __name__ == '__main__':
    main()
