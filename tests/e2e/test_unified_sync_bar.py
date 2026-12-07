import os, subprocess
from playwright.sync_api import sync_playwright

SCRATCH = os.path.dirname(os.path.abspath(__file__))
OUT_DIR = os.environ.get("E2E_OUT_DIR", "/tmp/racoon-e2e-artifacts")
os.makedirs(OUT_DIR, exist_ok=True)
CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
PORT = 47949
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
            ctx = browser.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True, device_scale_factor=2)
            page = ctx.new_page()
            errors = []
            page.on('pageerror', lambda e: errors.append(str(e)))

            # Non-blocking route hold: keep /api/sync/pull pending while we inspect & screenshot all 4 tabs!
            held = []
            page.route('**/api/sync/pull*', lambda route: held.append(route))

            page.goto(f'http://127.0.0.1:{PORT}/', wait_until='domcontentloaded')
            page.fill('#passInput', PASS)
            page.click('#unlockBtn')
            page.wait_for_selector('#appView:not(.hidden)', timeout=8000)
            page.wait_for_timeout(300)

            metrics = {}
            for tab in ['notes', 'whiteboards', 'bookmarks', 'vault']:
                page.evaluate(f"() => switchTab('{tab}')")
                page.wait_for_timeout(320)
                page.screenshot(path=os.path.join(OUT_DIR, f'sync_bar_{tab}.png'))
                m = page.evaluate(f'''() => {{
                  const pane = document.getElementById('tab-{tab}');
                  const box = pane.querySelector('.sync-stage-box');
                  const br = box ? box.getBoundingClientRect() : null;
                  const parentBg = box?.parentElement ? getComputedStyle(box.parentElement).backgroundColor : '';
                  const parentRad = box?.parentElement ? getComputedStyle(box.parentElement).borderRadius : '';
                  return {{
                    hasBox: Boolean(box),
                    title: box?.querySelector('.sync-stage-title')?.textContent || '',
                    pct: box?.querySelector('.sync-stage-pct')?.textContent || '',
                    sub: box?.querySelector('.sync-stage-sub')?.textContent || '',
                    boxTop: br ? Math.round(br.top) : -1,
                    boxW: br ? Math.round(br.width) : -1,
                    parentBg, parentRad,
                  }};
                }}''')
                metrics[tab] = m
                print(f'[{tab}] {m}', flush=True)
                assert m['hasBox'], f'{tab} missing .sync-stage-box!'
                assert m['parentBg'] in ('rgba(0, 0, 0, 0)', 'rgb(0, 0, 0)'), f'{tab} has clunky container bg: {m["parentBg"]}'

            tops = [metrics[t]['boxTop'] for t in ['notes', 'whiteboards', 'bookmarks', 'vault']]
            widths = [metrics[t]['boxW'] for t in ['notes', 'whiteboards', 'bookmarks', 'vault']]
            print(f'TOPS={tops} WIDTHS={widths}', flush=True)
            assert max(tops) - min(tops) <= 10, f'Inconsistent vertical positions across tabs: {tops}'
            assert len(set(widths)) == 1, f'Inconsistent box widths across tabs: {widths}'

            # Release held pull routes so sync completes cleanly
            for r in held:
                r.continue_()
            page.unroute('**/api/sync/pull*')
            page.wait_for_timeout(400)
            assert len(errors) == 0, f'Page errors: {errors}'
            print('ALL 4 TABS UNIFIED SYNC PROGRESS BAR: PASSED!', flush=True)
            browser.close()
    finally:
        srv.terminate()
        srv.wait(timeout=5)

if __name__ == '__main__':
    main()
