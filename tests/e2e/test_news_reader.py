#!/usr/bin/env python3
"""Run after yarn build with python3 tests/e2e/test_news_reader.py [dist-directory].

Playwright serves the built app from disk and replaces Tauri IPC with one local
article and a simulated turn. No app data, account or live Codex call is used.
"""
import os
from pathlib import Path
import sys
from time import monotonic
from urllib.parse import urlparse

from playwright.sync_api import sync_playwright


FIXTURE = """
(() => {
  const article = {
    id: 'reader', title: '一份晨报', source: '本地测试', tags: [], seq: 1,
    desc: '晨间阅读', content_md: '这是一篇用于测试日报伴读的本地文章。',
    published_at: Date.now(), is_read: true
  };
  window.__TAURI_METADATA__ = {__windows: [{label: 'MAIN'}], __currentWindow: {label: 'MAIN'}};
  let listener, eventId = 0;
  window.__TAURI_IPC__ = ({cmd, callback, message}) => {
    const replies = {
      vault_status: {initialized: true, unlocked: true},
      note_audit_get_llm_config: {enabled: true, configured: true, provider: 'codex'},
      note_store_get_note_summaries: [],
      note_store_get_all_visits: [],
      news_list_local: {items: [article], total_count: 1, unread_count: 0, all_tags: []},
      news_get_connection_status: {configured: false},
      codex_harness_status: {available: true, authenticated: true, default_model: 'test',
        models: [{id: 'test', display_name: 'Test'}]},
      codex_news_start_thread: {thread_id: 'thread'},
      codex_news_send_turn: {thread_id: 'thread', turn_id: 'turn'}
    };
    if (message?.event === 'CODEX_NEWS_EVENT') listener = message.handler;
    const result = cmd === 'tauri' ? ++eventId : replies[cmd] ?? JSON.stringify({code: 1, data: []});
    queueMicrotask(() => window['_' + callback]?.(result));
  };
  window.finishTurn = (text = '已读完。') => {
    for (const kind of ['delta', 'turn_completed']) {
      window['_' + listener]({event: 'CODEX_NEWS_EVENT', id: 1,
        payload: {thread_id: 'thread', turn_id: 'turn', kind, text}});
    }
  };

  // Count renderer passes rather than UI frames from unrelated Angular components.
  window.draws = 0;
  window.earlyDraws = 0;
  const clear = WebGL2RenderingContext.prototype.clear;
  WebGL2RenderingContext.prototype.clear = function(...args) {
    if (this.canvas.classList.contains('reader-scene')) {
      window.draws++;
      if (this.canvas.closest('.is-opening-reader')) window.earlyDraws++;
    }
    return clear.apply(this, args);
  };
})();
"""


def check(browser, root):
    page = browser.new_page(viewport={'width': 1366, 'height': 808}, device_scale_factor=2, locale='zh-CN')
    page.set_default_timeout(15000)
    errors, models = [], []
    page.on('pageerror', lambda exc: errors.append(str(exc)))

    def wait_until(predicate, arg=None):
        # WebKit can return Angular's unsettled ZoneAwarePromise from
        # wait_for_function. Only accept the boolean result of a sync check.
        deadline = monotonic() + 15
        while page.evaluate(predicate, arg) is not True:
            if monotonic() >= deadline:
                raise AssertionError(f'Condition not met: {predicate}')
            page.wait_for_timeout(20)

    def serve(route):
        url = urlparse(route.request.url)
        path = (root / (url.path.lstrip('/') or 'index.html')).resolve()
        if url.hostname != 'reader.test' or root not in path.parents or not path.is_file():
            route.abort()
            return
        if path.name == 'reader.glb':
            models.append(path)
        route.fulfill(path=path)

    page.route('**/*', serve)
    page.add_init_script(script=FIXTURE)
    page.goto('http://reader.test/index.html#/note')
    page.locator('.news-item').first.click(position={'x': 40, 'y': 60})
    page.wait_for_selector('.paper-layer.is-detail:not(.is-animating)')
    assert not models
    tab = page.locator('.nr-reader-tab')
    # Pause the actual transition for longer than its normal duration. A fixed
    # timer or IntersectionObserver alone would now start the model too early.
    page.evaluate("""() => {
      const slot = document.querySelector('.reader-slot');
      const pause = e => {
        if (e.target !== slot || !['width', 'transform'].includes(e.propertyName)) return;
        slot.removeEventListener('transitionrun', pause);
        window.slide = slot.getAnimations().find(a => a.transitionProperty === e.propertyName);
        slide.pause();
        slide.currentTime = slide.effect.getTiming().duration / 2;
      };
      slot.addEventListener('transitionrun', pause);
    }""")
    tab.click()
    wait_until("() => window.slide?.playState === 'paused'")
    page.wait_for_timeout(640)
    assert not models and page.evaluate('draws') == 0
    assert not page.locator('.reader-loading, .reader-ready').count()
    # Local assets can finish between two selector polls. Inspect the actual
    # loading state on entry, even on a fast machine.
    page.evaluate("""() => {
      const reader = document.querySelector('racoon-news-reader');
      const observer = new MutationObserver(() => {
        if (!reader.classList.contains('reader-loading')) return;
        observer.disconnect();
        window.readerLoadSnapshot = {
          settled: !reader.closest('.is-opening-reader'),
          busy: reader.getAttribute('aria-busy'),
          landscape: reader.querySelectorAll('.reader-sun, .reader-hills, .reader-birds').length,
          figure: getComputedStyle(reader.querySelector('.reader-figure')).visibility
        };
      });
      observer.observe(reader, {attributeFilter: ['class']});
      slide.play();
    }""")
    wait_until('() => !!window.readerLoadSnapshot')
    assert page.evaluate('window.readerLoadSnapshot') == {
        'settled': True, 'busy': 'true', 'landscape': 3, 'figure': 'hidden'
    }
    canvas = page.locator('.reader-scene')
    page.wait_for_selector('.reader-ready .reader-scene.resting', state='attached')
    assert len(models) == 1
    assert page.locator('.cp-prompt').count() == 4
    assert page.locator('.cp-body').evaluate('n => n.scrollHeight <= n.clientHeight + 1')

    # The default dark app has a light newspaper. Only dark *paper* needs
    # normal compositing. Check the live artwork without reloading the model.
    dark_papers = ['velvet', 'amber', 'nordic', 'aurora', 'abyss', 'cinnabar', 'orbit', 'metro']
    blends = page.locator('.cp-engraving').evaluate("""(reader, themes) => {
      const root = document.documentElement.dataset;
      const {theme, scheme} = root;
      try {
        return themes.map(id => {
          root.theme = id;
          root.scheme = id === 'snow' ? 'light' : 'dark';
          const style = getComputedStyle(reader);
          return [id, style.filter, style.mixBlendMode, style.opacity];
        });
      } finally {
        Object.assign(root, {theme, scheme});
      }
    }""", dark_papers + ['obsidian', 'snow'])
    for theme, effect, blend, opacity in blends:
        assert (effect, blend, opacity) == ('none', 'normal' if theme in dark_papers else 'multiply', '1'), theme

    # Close while compositor animations are running, and reopen in the same scene.
    page.keyboard.press('Escape')
    page.wait_for_selector('.codex-panel', state='hidden')
    before = page.evaluate('draws')
    page.wait_for_timeout(500)
    assert page.evaluate('draws') == before
    assert page.locator('racoon-news-reader').evaluate(
        "n => n.getAnimations({subtree:true}).every(a => a.playState !== 'running')"
    )
    tab.click()
    wait_until('n => draws > n', before)
    assert len(models) == 1
    assert page.evaluate('earlyDraws') == 0

    # A question unmounts the renderer. New conversations need fresh deformation buffers.
    for attempt in range(2):
        canvas.focus()
        canvas.press('Enter')
        before = page.evaluate('draws')
        wait_until('n => draws > n + 3', before)
        assert not page.locator('.cp-user-bubble').count()
        page.locator('.cp-prompt').first.click()
        page.wait_for_selector('.cp-thinking')
        assert not canvas.count()
        page.evaluate('text => finishTurn(text)', '已读完。**重点**\n\n- 参见[数据](https://example.test)和 `示例`。')
        page.wait_for_selector('.cp-assistant-md')
        if attempt == 0:
            # Markdown nodes have no Angular scope attribute. They must use
            # the paper ink even when the surrounding app has a dark theme.
            page.evaluate("""() => {
              const md = document.querySelector('.cp-assistant-md');
              const range = document.createRange();
              range.selectNodeContents(md);
              getSelection().removeAllRanges();
              getSelection().addRange(range);
            }""")
            assert '重点' in page.evaluate('getSelection().toString()')
            selection = page.evaluate("""() => [
              '.nr-body p', '.cp-user-bubble', '.cp-textarea', '.cp-assistant-md p',
              '.cp-assistant-md strong', '.cp-assistant-md li', '.cp-assistant-md a', '.cp-assistant-md code'
            ].map(selector => {
              const style = getComputedStyle(document.querySelector(selector), '::selection');
              return [style.color, style.backgroundColor];
            })""")
            ink = page.locator('.nr-sheet-inner').evaluate('el => getComputedStyle(el).color')
            assert all(fg == ink and bg == selection[0][1] and bg != 'rgba(0, 0, 0, 0)'
                       for fg, bg in selection), selection
            page.evaluate('getSelection().removeAllRanges()')
        if attempt == 1:
            page.evaluate("""() => {
              const context = HTMLCanvasElement.prototype.getContext;
              HTMLCanvasElement.prototype.getContext = function(type, ...args) {
                if (type === 'webgl2' && this.classList.contains('reader-scene')) return null;
                return context.call(this, type, ...args);
              };
            }""")
        page.locator('button[aria-label="新对话"]').click()
        if attempt == 0:
            page.wait_for_selector('.reader-ready', state='attached')
        else:
            page.wait_for_selector('racoon-reader-fallback canvas')
            assert page.locator('.cp-prompt').count() == 4
    # Reproduce a press without movement first. The old resize styles changed
    # both sheets to a solid cream even before the first pointermove.
    def paper_styles():
        return page.evaluate("""() => [
          '.paper-viewport-frame', '.paper-layer.is-detail',
          '.nr-detail-scroll .nr-masthead-sticky', '.codex-panel'
        ].map(selector => {
          const el = document.querySelector(selector);
          const style = getComputedStyle(el);
          return [style.backgroundColor, style.backgroundImage, style.boxShadow,
                  getComputedStyle(el, '::before').boxShadow];
        })""")

    page.set_viewport_size({'width': 1760, 'height': 900})
    for theme in ('snow', 'obsidian'):
        page.evaluate("mode => localStorage.setItem('racoon.appearance.v1', JSON.stringify({mode}))", theme)
        page.reload()
        page.locator('.news-item').first.click(position={'x': 40, 'y': 60})
        page.wait_for_selector('.paper-layer.is-detail:not(.is-animating)')
        tab.click()
        page.wait_for_selector('.has-codex-dock:not(.is-opening-reader) .codex-panel')
        assert page.locator('html').get_attribute('data-theme') == theme
        grip = page.locator('.reader-grip')
        grip.hover()
        rect = grip.bounding_box()
        width = page.locator('.codex-panel').bounding_box()['width']
        original = paper_styles()
        page.mouse.down()
        page.wait_for_selector('.paper-stage.is-sizing')
        assert paper_styles() == original, (theme, 'press')
        page.mouse.move(rect['x'] - 80, rect['y'] + 100, steps=6)
        wait_until("w => document.querySelector('.codex-panel').clientWidth > w + 20", width)
        assert paper_styles() == original, (theme, 'drag')
        page.mouse.up()
        page.wait_for_selector('.paper-stage.is-sizing', state='detached')
        assert paper_styles() == original, (theme, 'release')
    assert not errors, errors


if __name__ == '__main__':
    dist = Path(sys.argv[1] if len(sys.argv) > 1 else 'dist/chrome_for_racoon').resolve()
    with sync_playwright() as playwright:
        engine = os.environ.get('READER_BROWSER', 'chromium')
        options = {'args': ['--enable-unsafe-swiftshader']} if engine == 'chromium' else {}
        if os.environ.get('READER_BROWSER_PATH'):
            options['executable_path'] = os.environ['READER_BROWSER_PATH']
        with getattr(playwright, engine).launch(**options) as browser:
            check(browser, dist)
        print(f'News reader lifecycle passed in {engine}')
