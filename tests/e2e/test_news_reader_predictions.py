#!/usr/bin/env python3
"""Test the built companion in WebKit or Chromium with controllable Tauri replies."""
import os
from pathlib import Path
import sys
from urllib.parse import urlparse

from playwright.sync_api import sync_playwright
from test_news_reader import FIXTURE


PREDICTIONS = """
(() => {
  const ipc = window.__TAURI_IPC__;
  let listener;
  const article = {id:'a', title:'海港客运量回升', seq:2, source:'本地测试', tags:[],
    desc:'晨间阅读', content_md:'海港客运量同比增长。', is_read:true, published_at:Date.now()};
  const other = {...article, id:'b', title:'另一篇报道', seq:1, published_at:Date.now()-60000};
  Object.assign(window, {starts:[], sent:[], predictions:[], cancelled:[], closedThreads:[]});
  window.__TAURI_IPC__ = r => {
    const reply = value => queueMicrotask(() => window['_' + r.callback](value));
    if (r.message?.event === 'CODEX_NEWS_EVENT') listener = r.message.handler;
    switch (r.cmd) {
      case 'news_list_local':
        return reply({items:[article,other],total_count:2,unread_count:0,all_tags:[]});
      case 'codex_harness_probe':
        return ipc({...r,cmd:'codex_harness_status'});
      case 'codex_news_start_thread':
        starts.push(r);
        return reply({thread_id:'thread-' + starts.length, model:r.model});
      case 'codex_news_send_turn':
        sent.push({...r,turn_id:'turn-' + (sent.length + 1)});
        return reply(sent.at(-1));
      case 'codex_news_predict':
        predictions.push(r);
        return;
      case 'codex_news_cancel_prediction':
        cancelled.push(r);
        return reply(null);
      case 'codex_news_close_thread':
        closedThreads.push(r.thread_id);
        return reply(null);
      default: return ipc(r);
    }
  };
  window.complete = (status='completed') => {
    const {thread_id, turn_id} = sent.at(-1);
    for (const kind of ['delta','turn_completed']) {
      window['_' + listener]({event:'CODEX_NEWS_EVENT', id:1,
        payload:{kind,thread_id,turn_id,status,text:'报道提到，客运量同比增长了 12%。'}});
    }
  };
  window.resolvePrediction = (value, idx=-1) => {
    const req = predictions.at(idx);
    window['_' + (value === false ? req.error : req.callback)](value);
  };
})();
"""


def check(browser, root, engine):
    page = browser.new_page(viewport={'width': 1640, 'height': 930}, locale='zh-CN')
    page.set_default_timeout(10000)
    errors = []
    page.on('pageerror', lambda exc: errors.append(str(exc)))

    def serve(route):
        url = urlparse(route.request.url)
        path = (root / (url.path.lstrip('/') or 'index.html')).resolve()
        if url.hostname == 'reader.test' and root in path.parents and path.is_file():
            return route.fulfill(path=path)
        route.abort()

    def snapshot(name, target):
        if os.environ.get('READER_SHOTS'):
            target.screenshot(path=str(Path(os.environ['READER_SHOTS']) / f'{engine}-{name}.png'),
                              animations='disabled')

    page.route('**/*', serve)
    page.add_init_script(script=FIXTURE + PREDICTIONS)
    box, send = page.locator('.cp-textarea'), page.locator('.cp-send')
    preview = page.locator('.cp-prediction')
    new_chat = page.locator('button[aria-label="新对话"]')

    def open_reader():
        page.goto('http://reader.test/index.html#/note')
        page.locator('.news-item').first.click(position={'x': 40, 'y': 60})
        page.wait_for_selector('.paper-layer.is-detail:not(.is-animating)')
        page.locator('.nr-reader-tab').click()
        page.wait_for_selector('.has-codex-dock:not(.is-opening-reader) .cp-textarea:enabled')

    def ask(text='增长了多少？'):
        box.fill(text)
        box.press('Enter')
        page.wait_for_selector('.cp-thinking')

    def finish(status='completed'):
        page.evaluate('status => complete(status)', status)
        page.wait_for_selector('.cp-thinking', state='detached')

    def predict(value):
        page.evaluate('v => resolvePrediction(v)', value)
        if value:
            preview.wait_for()
            assert preview.locator('span').text_content() == value

    open_reader()
    ask()
    assert page.evaluate('starts[0].persist_history === true && !predictions.length')
    finish()
    assert page.evaluate("predictions.length === 1 && predictions[0].thread_id === 'thread-1' && predictions[0].turn_id === 'turn-1'")
    suggestion = '增长主要来自哪些航线？'
    predict(suggestion)
    assert not box.input_value() and send.is_disabled() and not box.get_attribute('placeholder')
    assert page.locator('.cp-user-bubble').count() == 1
    snapshot('suggestion', page.locator('.codex-panel'))
    snapshot('composer', page.locator('.cp-composer'))
    # Candidate selection and modifier shortcuts must never insert or send text.
    box.dispatch_event('compositionstart')
    assert not preview.count()
    box.dispatch_event('keydown', {'key': 'Enter', 'isComposing': True})
    box.dispatch_event('compositionend')
    box.dispatch_event('keydown', {'key': 'Tab', 'shiftKey': True})
    assert not box.input_value() and preview.is_visible()
    box.press('Tab')
    assert not preview.count() and send.is_enabled() and box.input_value() == suggestion
    assert box.evaluate('e => e.selectionStart === e.value.length && e === document.activeElement')
    assert page.evaluate('sent.length === 1')
    page.keyboard.insert_text('给出占比。')
    box.press('Enter')
    page.wait_for_selector('.cp-thinking')
    assert page.evaluate('sent.at(-1).message') == suggestion + '给出占比。'
    finish()
    predict('上年同期呢？')
    box.press('Escape')
    assert not preview.count() and box.is_visible() and not box.input_value()

    # Typing and clearing a draft still cancels the old request.
    ask()
    finish()
    box.fill('自己写')
    box.fill('')
    assert page.evaluate("cancelled.length === 1 && cancelled[0].turn_id === 'turn-3'")
    page.evaluate("resolvePrediction('过期建议')")
    assert not preview.count() and not box.input_value()
    before = page.evaluate('predictions.length')
    ask()
    box.fill('回答完成前已经有草稿')
    finish()
    assert box.input_value() == '回答完成前已经有草稿'
    for status in ['failed', 'interrupted']:
        ask()
        finish(status)
    assert page.evaluate('predictions.length') == before

    # Reset while sampling. A late response cannot replace the next suggestion.
    ask()
    finish()
    new_chat.click()
    ask()
    finish()
    predict('哪些数据可以验证这个判断？')
    page.evaluate("resolvePrediction('上个对话', -2)")
    assert preview.locator('span').inner_text() == '哪些数据可以验证这个判断？'
    assert page.evaluate("cancelled.at(-1).turn_id === 'turn-7' && closedThreads.includes('thread-1')")
    preview.locator('button').click()
    assert box.input_value() == '哪些数据可以验证这个判断？'
    for invalid in [None, False]:
        ask()
        finish()
        predict(invalid)
        assert not preview.count() and send.is_disabled() and not box.input_value()

    # A delayed prediction remains local to its article, even across switches.
    ask()
    finish()
    page.locator('.pendant-btn').last.click()
    page.wait_for_selector('.cp-context:has-text("另一篇报道")')
    box.fill('另一篇的草稿')
    page.evaluate("resolvePrediction('第一篇的建议')")
    assert not preview.count() and box.input_value() == '另一篇的草稿'
    page.wait_for_selector('.paper-layer.is-detail:not(.is-animating)')
    page.locator('.pendant-btn').first.click()
    preview.wait_for()
    assert preview.locator('span').inner_text() == '第一篇的建议'
    box.fill('手打问题')
    assert not preview.count() and box.input_value() == '手打问题'

    page.set_viewport_size({'width': 970, 'height': 684})
    page.evaluate("document.documentElement.dataset.theme = 'velvet'")
    ask()
    finish()
    long = '请按时间梳理各条航线的客流变化，并标注数据来源。' * 8
    predict(long)
    assert page.locator('.cp-composer').evaluate('e => e.scrollWidth <= e.clientWidth')
    snapshot('long-dark', page.locator('.cp-composer'))
    box.press('Tab')
    assert box.input_value() == long and not preview.count()

    # A fresh install uses an isolated thread/sample source. Retain explicit
    # temporary/off choices across restarts and switch cached threads both ways.
    page.set_viewport_size({'width': 1440, 'height': 900})
    for mode in ['temporary', 'native', 'off']:
        page.goto('http://reader.test/index.html#/setting?tab=llm')
        choice = page.locator('#reader-prediction')
        choice.wait_for()
        if mode == 'temporary':
            assert choice.input_value() == 'native'
            field = page.locator('[data-setting="setting.llm.prediction.label"]')
            assert '独立目录' in field.inner_text()
            search = page.locator('app-setting-search input')
            search.fill('下一句预测')
            search.press('Enter')
            page.wait_for_selector('.setting-found[data-setting="setting.llm.prediction.label"]')
            search.press('Escape')
            snapshot('settings', field)
        choice.select_option(mode)
        assert page.evaluate("localStorage.getItem('racoon.news.predictions')") == mode
        if mode in ['native', 'off']:
            assert page.evaluate('cancelled.at(-1)?.turn_id') == 'turn-1'
            page.evaluate("resolvePrediction('上一种模式的建议')")
            open_reader()
            assert not preview.count()
            ask()
            finish()
            assert page.evaluate("closedThreads.includes('thread-1') && sent.at(-1).thread_id === 'thread-2'")
            assert page.evaluate('starts.at(-1).persist_history') == (mode == 'native')
            assert page.evaluate('predictions.length') == (2 if mode == 'native' else 1)
            assert page.locator('.cp-new-context').is_visible()
            page.goto('http://reader.test/index.html#/setting?tab=llm')
            choice.wait_for()
        page.reload()
        assert choice.input_value() == mode
        open_reader()
        ask()
        finish()
        assert page.evaluate('starts.at(-1).persist_history') == (mode == 'native')
        assert page.evaluate('predictions.length') == int(mode != 'off')

    # Older versions called this setting "history". It must migrate to isolation.
    page.evaluate("localStorage.setItem('racoon.news.predictions', 'history')")
    page.goto('http://reader.test/index.html#/setting?tab=llm')
    page.reload()
    assert choice.input_value() == 'native'
    assert not errors, errors


if __name__ == '__main__':
    dist = Path(sys.argv[1] if len(sys.argv) > 1 else 'dist/chrome_for_racoon').resolve()
    with sync_playwright() as playwright:
        engine = os.environ.get('READER_BROWSER', 'chromium')
        options = {'args': ['--enable-unsafe-swiftshader']} if engine == 'chromium' else {}
        if os.environ.get('READER_BROWSER_PATH'):
            options['executable_path'] = os.environ['READER_BROWSER_PATH']
        with getattr(playwright, engine).launch(**options) as browser:
            check(browser, dist, engine)
        print(f'News reader predictions passed in {engine}')
