import json
import os
import subprocess
import sys
import time
import urllib.request
from playwright.sync_api import sync_playwright

SCRATCH_DIR = os.environ.get('E2E_OUT_DIR', '/tmp/racoon-e2e-artifacts')
CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
PORT = 47921
BASE_URL = f'http://127.0.0.1:{PORT}'
PASS = 'test-passphrase-2026'

results = []

def record(suite, name, ok, detail=''):
    status = 'PASS' if ok else 'FAIL'
    results.append((suite, name, ok, detail))
    print(f'[{status}] [{suite}] {name}' + (f' — {detail}' if detail else ''), flush=True)
    if not ok:
        raise AssertionError(f'[{suite}] {name} FAILED: {detail}')

def get_stats():
    with urllib.request.urlopen(f'{BASE_URL}/__test_stats') as r:
        return json.loads(r.read().decode('utf-8'))

def unlock_app(page):
    page.goto(BASE_URL, wait_until='domcontentloaded')
    page.wait_for_selector('#passInput', state='visible', timeout=15000)
    page.fill('#passInput', PASS)
    page.click('#unlockBtn')
    page.wait_for_selector('#appView:not(.hidden)', timeout=15000)
    # Wait for initial pull to populate whiteboards
    page.wait_for_function("() => window.RacoonWb || document.querySelectorAll('.wbg-card').length >= 0", timeout=10000)
    page.wait_for_timeout(400)

def touch_tap(cdp, x, y):
    cdp.send('Input.dispatchTouchEvent', {
        'type': 'touchStart',
        'touchPoints': [{'x': x, 'y': y, 'id': 1}],
    })
    time.sleep(0.05)
    cdp.send('Input.dispatchTouchEvent', {
        'type': 'touchEnd',
        'touchPoints': [],
    })
    time.sleep(0.12)

def touch_drag(cdp, x1, y1, x2, y2, steps=8):
    cdp.send('Input.dispatchTouchEvent', {
        'type': 'touchStart',
        'touchPoints': [{'x': x1, 'y': y1, 'id': 1}],
    })
    time.sleep(0.04)
    for i in range(1, steps + 1):
        t = i / steps
        x = x1 + (x2 - x1) * t
        y = y1 + (y2 - y1) * t
        cdp.send('Input.dispatchTouchEvent', {
            'type': 'touchMove',
            'touchPoints': [{'x': x, 'y': y, 'id': 1}],
        })
        time.sleep(0.025)
    cdp.send('Input.dispatchTouchEvent', {
        'type': 'touchEnd',
        'touchPoints': [],
    })
    time.sleep(0.15)

def run_desktop_suite(browser):
    suite = 'Desktop'
    ctx = browser.new_context(viewport={'width': 1280, 'height': 800}, device_scale_factor=2)
    page = ctx.new_page()
    errors = []
    page.on('pageerror', lambda e: errors.append(f'pageerror: {e}'))
    page.on('console', lambda m: errors.append(f'console.error: {m.text}') if (m.type == 'error' and '/api/collab/room/' not in m.text and 'status of 404' not in m.text) else None)

    unlock_app(page)
    page.evaluate("() => switchTab('whiteboards')")
    page.wait_for_selector('.wbg-card', timeout=10000)
    page.wait_for_timeout(300)

    cards = page.locator('.wbg-card').count()
    record(suite, 'Gallery renders seeded whiteboards', cards >= 2, f'cards={cards}')

    # Verify SVG mini previews rendered
    svgs = page.locator('.wbg-card .wb-mini-svg').count()
    record(suite, 'Gallery SVG mini-previews rendered', svgs >= 2, f'svgs={svgs}')

    # Screenshot desktop gallery
    page.screenshot(path=os.path.join(SCRATCH_DIR, 'wb_desktop_gallery.png'))

    # Search filtering
    page.fill('#wbgSearchInp', 'RAG')
    page.wait_for_timeout(150)
    filtered = page.locator('.wbg-card').count()
    record(suite, 'Gallery search filters cards', filtered == 1, f'filtered={filtered}')
    page.fill('#wbgSearchInp', '')
    page.wait_for_timeout(150)

    # Open board wb_arch
    page.locator('.wbg-card[data-board-id="wb_arch"]').click()
    page.wait_for_selector('#wbCanvasStage', timeout=10000)
    page.wait_for_timeout(300)

    dbg = page.evaluate('() => RacoonWb.getDebugState()')
    record(suite, 'Open infinite canvas & fit content',
           dbg['activeBoardId'] == 'wb_arch' and dbg['nodeCount'] == 5 and dbg['edgeCount'] == 1,
           f"nodes={dbg['nodeCount']} edges={dbg['edgeCount']} zoom={dbg['vp']['zoom']:.2f}")

    # 1. Click node -> selects node, shows 8 resize handles + 4 connector anchors + Liquid Glass capsule
    n1 = page.locator('.wbc-node[data-node-id="n_s1"]')
    box1 = n1.bounding_box()
    page.mouse.click(box1['x'] + box1['width'] / 2, box1['y'] + box1['height'] / 2)
    page.wait_for_timeout(150)

    dbg = page.evaluate('() => RacoonWb.getDebugState()')
    rh_cnt = page.locator('.wbc-node[data-node-id="n_s1"] .wbc-rh').count()
    an_cnt = page.locator('.wbc-node[data-node-id="n_s1"] .wbc-anchor').count()
    se_box = page.locator('.wbc-node[data-node-id="n_s1"] .rh-se').bounding_box()
    an_r_box = page.locator('.wbc-node[data-node-id="n_s1"] .an-right').bounding_box()
    hud_vis = page.locator('#wbSelectionHud .wbc-sel-capsule').is_visible()
    record(suite, 'Click node selects + 8 handles + 4 anchors + Liquid Glass HUD',
           dbg['selectedNodeIds'] == ['n_s1'] and rh_cnt == 8 and an_cnt == 4 and se_box and se_box['width'] > 5 and an_r_box and an_r_box['x'] > box1['x'] + box1['width'] - 2 and hud_vis,
           f"sel={dbg['selectedNodeIds']} rh={rh_cnt} an={an_cnt} hud={hud_vis}")

    # 2. Drag node -> updates x, y
    before_pos = page.evaluate("() => ({x: document.querySelector('[data-node-id=\"n_s1\"]').style.left, y: document.querySelector('[data-node-id=\"n_s1\"]').style.top})")
    b1 = page.locator('.wbc-node[data-node-id="n_s1"]').bounding_box()
    page.mouse.move(b1['x'] + b1['width'] / 2, b1['y'] + b1['height'] / 2)
    page.mouse.down()
    page.mouse.move(b1['x'] + b1['width'] / 2 - 28, b1['y'] + b1['height'] / 2 - 22, steps=6)
    page.mouse.up()
    page.wait_for_timeout(150)
    after_pos = page.evaluate("() => ({x: document.querySelector('[data-node-id=\"n_s1\"]').style.left, y: document.querySelector('[data-node-id=\"n_s1\"]').style.top})")
    record(suite, 'Mouse drag moves node',
           before_pos['x'] != after_pos['x'] and before_pos['y'] != after_pos['y'],
           f"{before_pos} -> {after_pos}")

    # 3. Resize node via .rh-se handle
    before_sz = page.evaluate("() => ({w: parseFloat(document.querySelector('[data-node-id=\"n_s1\"]').style.width), h: parseFloat(document.querySelector('[data-node-id=\"n_s1\"]').style.minHeight)})")
    se_box = page.locator('.wbc-node[data-node-id="n_s1"] .rh-se').bounding_box()
    page.mouse.move(se_box['x'] + se_box['width'] / 2, se_box['y'] + se_box['height'] / 2)
    page.mouse.down()
    page.mouse.move(se_box['x'] + se_box['width'] / 2 + 34, se_box['y'] + se_box['height'] / 2 + 24, steps=6)
    page.mouse.up()
    page.wait_for_timeout(150)
    after_sz = page.evaluate("() => ({w: parseFloat(document.querySelector('[data-node-id=\"n_s1\"]').style.width), h: parseFloat(document.querySelector('[data-node-id=\"n_s1\"]').style.minHeight)})")
    record(suite, 'Drag .rh-se handle resizes node',
           after_sz['w'] > before_sz['w'] + 15 and after_sz['h'] > before_sz['h'] + 10,
           f"{before_sz} -> {after_sz}")

    # 4. Connector anchor drag from n_s1.an-bottom -> n_chk1
    edges_before = page.evaluate('() => RacoonWb.getDebugState().edgeCount')
    an_b = page.locator('.wbc-node[data-node-id="n_s1"] .an-bottom').bounding_box()
    chk_box = page.locator('.wbc-node[data-node-id="n_chk1"]').bounding_box()
    page.mouse.move(an_b['x'] + an_b['width'] / 2, an_b['y'] + an_b['height'] / 2)
    page.mouse.down()
    page.mouse.move(chk_box['x'] + chk_box['width'] / 2, chk_box['y'] + chk_box['height'] / 2, steps=8)
    page.mouse.up()
    page.wait_for_timeout(180)
    edges_after = page.evaluate('() => RacoonWb.getDebugState().edgeCount')
    record(suite, 'Drag connector anchor creates new edge',
           edges_after == edges_before + 1,
           f"edges {edges_before} -> {edges_after}")

    # 5. Deselect then click edge hit path -> selects edge -> delete edge
    page.mouse.click(20, 400)
    page.wait_for_timeout(120)
    page.evaluate("""() => {
      const p = document.querySelectorAll('.wbc-edge-hit')[document.querySelectorAll('.wbc-edge-hit').length - 1];
      const pt = p.getPointAtLength(p.getTotalLength() * 0.5);
      const ctm = p.getScreenCTM();
      window.__edgeMid = { x: pt.x * ctm.a + pt.y * ctm.c + ctm.e, y: pt.x * ctm.b + pt.y * ctm.d + ctm.f };
    }""")
    em = page.evaluate('() => window.__edgeMid')
    page.mouse.click(em['x'], em['y'])
    page.wait_for_timeout(150)
    dbg = page.evaluate('() => RacoonWb.getDebugState()')
    record(suite, 'Click edge selects edge & opens Edge HUD',
           dbg['selectedEdgeId'] is not None and page.locator('#wbSelectionHud .wbc-cap-txt').count() >= 3,
           f"selectedEdgeId={dbg['selectedEdgeId']}")

    page.locator('#wbSelectionHud .wbc-cap-btn.is-del').click()
    page.wait_for_timeout(150)
    edges_post_del = page.evaluate('() => RacoonWb.getDebugState().edgeCount')
    record(suite, 'Delete selected edge works', edges_post_del == edges_before, f'edges={edges_post_del}')

    # 6. Checklist toggle
    chk_row = page.locator('.wbc-node[data-node-id="n_chk1"] .wbc-chk-row').nth(1)
    was_done = 'done' in (chk_row.get_attribute('class') or '')
    chk_row.click()
    page.wait_for_timeout(150)
    now_done = 'done' in (page.locator('.wbc-node[data-node-id="n_chk1"] .wbc-chk-row').nth(1).get_attribute('class') or '')
    record(suite, 'Checklist item click toggles done state', was_done != now_done, f'{was_done} -> {now_done}')

    # 7. Pen tool draw + Eraser tool erase + Undo/Redo
    strokes_before = page.evaluate('() => RacoonWb.getDebugState().strokeCount')
    page.locator('.wbc-cap-btn[data-wb-tool="pen"]').click()
    page.wait_for_timeout(100)
    page.mouse.move(780, 220)
    page.mouse.down()
    page.mouse.move(880, 260, steps=6)
    page.mouse.move(950, 230, steps=6)
    page.mouse.up()
    page.wait_for_timeout(150)
    strokes_after_pen = page.evaluate('() => RacoonWb.getDebugState().strokeCount')
    record(suite, 'Pen tool draws freehand stroke', strokes_after_pen == strokes_before + 1, f'{strokes_before} -> {strokes_after_pen}')

    page.locator('.wbc-cap-btn[data-wb-tool="eraser"]').click()
    page.wait_for_timeout(100)
    page.mouse.move(860, 230)
    page.mouse.down()
    page.mouse.move(900, 275, steps=6)
    page.mouse.up()
    page.wait_for_timeout(150)
    strokes_after_erase = page.evaluate('() => RacoonWb.getDebugState().strokeCount')
    record(suite, 'Eraser tool erases stroke', strokes_after_erase == strokes_before, f'{strokes_after_pen} -> {strokes_after_erase}')

    # Undo -> restores erased stroke
    page.locator('#wbUndoBtn').click()
    page.wait_for_timeout(150)
    strokes_after_undo = page.evaluate('() => RacoonWb.getDebugState().strokeCount')
    record(suite, 'Undo button restores erased stroke', strokes_after_undo == strokes_after_pen, f'strokes={strokes_after_undo}')

    # Redo -> re-applies erase
    page.locator('#wbRedoBtn').click()
    page.wait_for_timeout(150)
    strokes_after_redo = page.evaluate('() => RacoonWb.getDebugState().strokeCount')
    record(suite, 'Redo button re-applies erase', strokes_after_redo == strokes_before, f'strokes={strokes_after_redo}')

    # Switch back to select tool
    page.locator('.wbc-cap-btn[data-wb-tool="select"]').click()
    page.wait_for_timeout(100)

    # 8. Marquee multi-select on empty canvas
    # Start from top-left empty space of stage and drag across n_s1 and n_sh1
    b_s1 = page.locator('.wbc-node[data-node-id="n_s1"]').bounding_box()
    b_sh1 = page.locator('.wbc-node[data-node-id="n_sh1"]').bounding_box()
    sx = max(20, min(b_s1['x'], b_sh1['x']) - 45)
    sy = max(70, min(b_s1['y'], b_sh1['y']) - 45)
    ex = max(b_s1['x'] + b_s1['width'], b_sh1['x'] + b_sh1['width']) + 20
    ey = max(b_s1['y'] + b_s1['height'], b_sh1['y'] + b_sh1['height']) + 20
    page.mouse.move(sx, sy)
    page.mouse.down()
    page.mouse.move(ex, ey, steps=8)
    page.mouse.up()
    page.wait_for_timeout(150)
    dbg = page.evaluate('() => RacoonWb.getDebugState()')
    record(suite, 'Marquee box-select selects multiple nodes',
           len(dbg['selectedNodeIds']) >= 2,
           f"selected={dbg['selectedNodeIds']}")

    # Select single node n_s1 from multi-selection without dragging -> collapses cleanly to ['n_s1']
    b_s1 = page.locator('.wbc-node[data-node-id="n_s1"]').bounding_box()
    page.mouse.click(b_s1['x'] + b_s1['width'] / 2, b_s1['y'] + b_s1['height'] / 2)
    page.wait_for_timeout(200)
    dbg = page.evaluate('() => RacoonWb.getDebugState()')
    record(suite, 'Click node inside multi-selection collapses to single-select',
           dbg['selectedNodeIds'] == ['n_s1'], f"selected={dbg['selectedNodeIds']}")
    page.screenshot(path=os.path.join(SCRATCH_DIR, 'wb_desktop_canvas.png'))

    # 9. Insert '+' menu -> create new node
    nodes_before = page.evaluate('() => RacoonWb.getDebugState().nodeCount')
    page.locator('.wbc-cap-btn[aria-label="插入元素"]').click()
    page.wait_for_selector('.ios-sheet-row', timeout=5000)
    page.wait_for_timeout(150)
    page.locator('.ios-sheet-row', has_text='待办清单').click()
    page.wait_for_timeout(200)
    nodes_after = page.evaluate('() => RacoonWb.getDebugState().nodeCount')
    record(suite, 'Insert (+) Action Sheet creates new node', nodes_after == nodes_before + 1, f'{nodes_before} -> {nodes_after}')

    # Wait for debounced E2EE push to server
    page.wait_for_timeout(1000)
    stats = get_stats()
    record(suite, 'Debounced E2EE push syncs edits to server', stats['pushCount'] >= 1, f"pushCount={stats['pushCount']}")

    record(suite, 'Zero console/page JS errors', len(errors) == 0, '; '.join(errors))
    ctx.close()


def run_mobile_suite(browser):
    suite = 'Mobile-iPhone'
    ctx = browser.new_context(
        viewport={'width': 390, 'height': 844},
        device_scale_factor=3,
        is_mobile=True,
        has_touch=True,
        user_agent='Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
    )
    page = ctx.new_page()
    cdp = ctx.new_cdp_session(page)
    errors = []
    page.on('pageerror', lambda e: errors.append(f'pageerror: {e}'))
    page.on('console', lambda m: errors.append(f'console.error: {m.text}') if (m.type == 'error' and '/api/collab/room/' not in m.text and 'status of 404' not in m.text) else None)

    unlock_app(page)
    # Switch to Whiteboard tab via the Half-Submerged 360° Rotating Wheel (press center orb -> rotate clockwise +28px to bring Whiteboards into 12 o'clock pointer -> release!)
    orb = page.locator('#mobileWheelOrb')
    ob = orb.bounding_box()
    cx, cy = ob['x'] + ob['width'] / 2, ob['y'] + ob['height'] / 2
    touch_drag(cdp, cx, cy, cx + 28, cy, steps=6)
    page.wait_for_selector('.wbg-card', timeout=10000)
    page.wait_for_timeout(350)

    # Check ZERO overlap between .mobile-topbar and first .wbg-time-label / .wbg-card
    overlap = page.evaluate("""() => {
      const topbar = document.querySelector('.mobile-topbar')?.getBoundingClientRect();
      const firstSec = document.querySelector('.wbg-time-label, .wbg-card')?.getBoundingClientRect();
      const dockWrap = document.querySelector('#tab-whiteboards .glass-dock-wrap');
      const dockHidden = !dockWrap || getComputedStyle(dockWrap).display === 'none';
      return {
        topbarBottom: topbar ? topbar.bottom : 0,
        firstSecTop: firstSec ? firstSec.top : 0,
        dockHidden,
      };
    }""")
    record(suite, 'Mobile gallery has ZERO topbar overlap & desktop dock hidden',
           overlap['dockHidden'] and overlap['firstSecTop'] >= overlap['topbarBottom'] - 4,
           str(overlap))

    page.screenshot(path=os.path.join(SCRATCH_DIR, 'wb_mobile_gallery.png'))

    # Tap board card wb_arch via real touch
    card_box = page.locator('.wbg-card[data-board-id="wb_arch"]').bounding_box()
    touch_tap(cdp, card_box['x'] + card_box['width'] / 2, card_box['y'] + card_box['height'] / 2)
    page.wait_for_selector('#wbCanvasStage', timeout=10000)
    page.wait_for_timeout(350)

    # Verify chrome hidden & bottom Liquid Glass dock fits cleanly inside 390px viewport!
    layout_ok = page.evaluate("""() => {
      const topHidden = getComputedStyle(document.querySelector('.mobile-topbar')).display === 'none';
      const botHidden = getComputedStyle(document.querySelector('.mobile-dock-wrap')).display === 'none';
      const backR = document.querySelector('.wbc-glass-orb[aria-label="返回看板列表"]').getBoundingClientRect();
      const moreR = document.querySelector('.wbc-glass-orb[aria-label="更多"]').getBoundingClientRect();
      const capR = document.querySelector('.wbc-dock-inner .wbc-glass-capsule').getBoundingClientRect();
      return {
        topHidden, botHidden,
        fitsWidth: backR.left >= 0 && moreR.right <= 390.5 && capR.left >= backR.right - 1 && capR.right <= moreR.left + 1,
        backLeft: Math.round(backR.left), capW: Math.round(capR.width), moreRight: Math.round(moreR.right),
      };
    }""")
    record(suite, 'Mobile canvas hides main chrome & Liquid Glass dock fits 390px',
           layout_ok['topHidden'] and layout_ok['botHidden'] and layout_ok['fitsWidth'],
           str(layout_ok))

    # CRITICAL: Single touch tap on node n_s1 MUST select it immediately!
    n1_box = page.locator('.wbc-node[data-node-id="n_s1"]').bounding_box()
    touch_tap(cdp, n1_box['x'] + n1_box['width'] / 2, n1_box['y'] + n1_box['height'] / 2)
    page.wait_for_timeout(200)
    dbg = page.evaluate('() => RacoonWb.getDebugState()')
    rh_cnt = page.locator('.wbc-node[data-node-id="n_s1"] .wbc-rh').count()
    an_cnt = page.locator('.wbc-node[data-node-id="n_s1"] .wbc-anchor').count()
    hud_vis = page.locator('#wbSelectionHud .wbc-sel-capsule').is_visible()
    record(suite, 'CRITICAL: Touch tap immediately selects node + handles + anchors + HUD',
           dbg['selectedNodeIds'] == ['n_s1'] and rh_cnt == 8 and an_cnt == 4 and hud_vis,
           f"sel={dbg['selectedNodeIds']} rh={rh_cnt} an={an_cnt} hud={hud_vis}")

    page.screenshot(path=os.path.join(SCRATCH_DIR, 'wb_mobile_canvas_selected.png'))

    # Touch drag on already-selected node n_s1 moves node!
    before_xy = page.evaluate("() => ({x: parseFloat(document.querySelector('[data-node-id=\"n_s1\"]').style.left), y: parseFloat(document.querySelector('[data-node-id=\"n_s1\"]').style.top)})")
    b1 = page.locator('.wbc-node[data-node-id="n_s1"]').bounding_box()
    cx, cy = b1['x'] + b1['width'] / 2, b1['y'] + b1['height'] / 2
    touch_drag(cdp, cx, cy, cx + 45, cy + 35, steps=8)
    after_xy = page.evaluate("() => ({x: parseFloat(document.querySelector('[data-node-id=\"n_s1\"]').style.left), y: parseFloat(document.querySelector('[data-node-id=\"n_s1\"]').style.top)})")
    record(suite, 'Touch drag on selected node moves node cleanly',
           abs(after_xy['x'] - before_xy['x']) > 10 and abs(after_xy['y'] - before_xy['y']) > 10,
           f"{before_xy} -> {after_xy}")

    # Touch drag on resize handle .rh-se resizes node!
    before_sz = page.evaluate("() => ({w: parseFloat(document.querySelector('[data-node-id=\"n_s1\"]').style.width), h: parseFloat(document.querySelector('[data-node-id=\"n_s1\"]').style.minHeight)})")
    se = page.locator('.wbc-node[data-node-id="n_s1"] .rh-se').bounding_box()
    touch_drag(cdp, se['x'] + se['width'] / 2, se['y'] + se['height'] / 2, se['x'] + se['width'] / 2 + 35, se['y'] + se['height'] / 2 + 25, steps=8)
    after_sz = page.evaluate("() => ({w: parseFloat(document.querySelector('[data-node-id=\"n_s1\"]').style.width), h: parseFloat(document.querySelector('[data-node-id=\"n_s1\"]').style.minHeight)})")
    record(suite, 'Touch drag on .rh-se handle resizes node cleanly',
           after_sz['w'] > before_sz['w'] + 10 and after_sz['h'] > before_sz['h'] + 8,
           f"{before_sz} -> {after_sz}")

    # Touch drag on empty canvas pans viewport!
    vp_before = page.evaluate('() => RacoonWb.getDebugState().vp')
    touch_drag(cdp, 340, 620, 260, 560, steps=8)
    vp_after = page.evaluate('() => RacoonWb.getDebugState().vp')
    record(suite, 'Touch drag on empty canvas pans viewport smoothly',
           abs(vp_after['x'] - vp_before['x']) > 20 and abs(vp_after['y'] - vp_before['y']) > 20,
           f"vp ({vp_before['x']:.0f},{vp_before['y']:.0f}) -> ({vp_after['x']:.0f},{vp_after['y']:.0f})")

    # Touch tap on '+' opens Liquid Glass Insert Action Sheet!
    add_box = page.locator('.wbc-cap-btn[aria-label="插入元素"]').bounding_box()
    touch_tap(cdp, add_box['x'] + add_box['width'] / 2, add_box['y'] + add_box['height'] / 2)
    page.wait_for_selector('.ios-sheet-row', timeout=5000)
    page.wait_for_timeout(350)
    sheet_btns = page.locator('.ios-sheet-row').count()
    record(suite, 'Touch tap (+) opens Liquid Glass Insert Action Sheet', sheet_btns >= 8, f'actions={sheet_btns}')
    page.screenshot(path=os.path.join(SCRATCH_DIR, 'wb_mobile_insert_sheet.png'))

    # Close sheet & tap Back orb -> returns to gallery
    cancel_box = page.locator('.ios-sheet-cancel').bounding_box()
    touch_tap(cdp, cancel_box['x'] + cancel_box['width'] / 2, cancel_box['y'] + cancel_box['height'] / 2)
    page.wait_for_timeout(350)
    back_box = page.locator('.wbc-glass-orb[aria-label="返回看板列表"]').bounding_box()
    touch_tap(cdp, back_box['x'] + back_box['width'] / 2, back_box['y'] + back_box['height'] / 2)
    page.wait_for_selector('.wbg-card', timeout=8000)
    page.wait_for_timeout(200)
    restored = page.evaluate("() => getComputedStyle(document.querySelector('.mobile-topbar')).display !== 'none'")
    record(suite, 'Touch tap (←) returns cleanly to Gallery', restored, f'topbarRestored={restored}')

    record(suite, 'Zero console/page JS errors', len(errors) == 0, '; '.join(errors))
    ctx.close()


def main():
    srv = subprocess.Popen(
        ['node', os.path.join(SCRATCH_DIR, 'mock_wb_server.mjs')],
        stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True,
    )
    try:
        ready = False
        for _ in range(50):
            line = srv.stdout.readline()
            if 'MOCK_READY' in line:
                ready = True
                break
        if not ready:
            raise RuntimeError('Mock server failed to start')

        with sync_playwright() as p:
            browser = p.chromium.launch(executable_path=CHROME_PATH, headless=True)
            try:
                run_desktop_suite(browser)
                run_mobile_suite(browser)
            finally:
                browser.close()
    finally:
        srv.terminate()
        srv.wait(timeout=5)

    passed = sum(1 for _, _, ok, _ in results if ok)
    print(f'\n=== SUMMARY: {passed}/{len(results)} E2E assertions PASSED ===')

if __name__ == '__main__':
    main()
