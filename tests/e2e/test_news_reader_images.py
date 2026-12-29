#!/usr/bin/env python3
"""Run after yarn build. Exercise the real reader UI without user data or a model account."""
import base64
import os
from pathlib import Path
import sys
from urllib.parse import urlparse

from playwright.sync_api import sync_playwright
from test_news_reader import FIXTURE

IMAGES = r"""
(() => {
  function chart(color, title) {
    const canvas = document.createElement('canvas');
    canvas.width = 960;
    canvas.height = 460;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#183147';
    ctx.fillRect(0, 0, 960, 460);
    ctx.fillStyle = '#fcf4e2';
    ctx.font = 'bold 32px sans-serif';
    ctx.fillText(title, 55, 68);
    ctx.font = '22px sans-serif';
    for (let i=0; i<12; i++) {
      const h = Math.round(157 + Math.cos(i/1.7) * 86 + 5*i);
      ctx.fillStyle = color;
      ctx.fillRect(55 + i*73, 398 - h, 43, h);
      ctx.fillStyle = '#fcf4e2';
      ctx.fillText(String(h), 56 + i*73, 385 - h);
    }
    return canvas.toDataURL();
  }
  const cover = window.cover = chart('#eda167', '海港月度客运量  /  2025');
  const inline = window.inline = chart('#8fcfc5', '海港月度客运量  /  2026');
  const article = {
    id: 'a', seq: 2, title: '海港的客运量在何时达到峰值？', source: '本地测试',
    cover_status: 'ready', cover_local_key: 'fixture.png', tags: [],
    desc: '这是一份用于验证带图提问的离线样报。',
    content_md: '图表展示了每月的客运量。\n\n![客运量](https://charts.test/chart.png)',
    is_read: true, published_at: Date.now()
  };
  const other = {...article, id: 'b', seq: 1, title: '另一篇报道', published_at: Date.now()-60000};
  // Serve the custom protocol with the same bytes as news_read_cover_base64.
  const src = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src');
  Object.defineProperty(HTMLImageElement.prototype, 'src', {...src, set(value) {
    src.set.call(this, value.startsWith('racoon-asset://localhost/news-cover/') ? cover : value);
  }});
  const ipc = window.__TAURI_IPC__;
  window.sent = [];
  window.reads = [];
  window.__TAURI_IPC__ = request => {
    const {cmd, callback, error} = request;
    const reply = result => queueMicrotask(() => window['_' + callback](result));
    if (cmd === 'news_list_local') return reply({items:[article, other], total_count:2, unread_count:0, all_tags:[]});
    if (cmd === 'codex_harness_status') return reply({
      available:true, authenticated:true, default_model:'vision', models:[
        {id:'vision',display_name:'Vision',supports_images:true},
        {id:'text',display_name:'Text',supports_images:false}]
    });
    if (cmd === 'news_read_cover_base64' || cmd === 'news_read_inline_image') {
      reads.push(request.cover_local_key || [request.article_id, request.url]);
      const data_b64 = (cmd === 'news_read_cover_base64' ? cover : inline).split(',')[1];
      const result = {data_b64, mime:'image/png', ext:'png'};
      if (window.hold) { window.releaseImage = () => reply(result); return; }
      return reply(result);
    }
    if (cmd === 'codex_news_send_turn') {
      sent.push(request);
      if (window.rejectNext) {
        window.rejectNext = false;
        return queueMicrotask(() => window['_' + error]('failed'));
      }
    }
    ipc(request);
  };
  window.droppedFile = (how, count=1, broken=false) => {
    const dt = new DataTransfer();
    const bytes = broken ? 'oops' : atob(cover.split(',')[1]);
    for (let i=0; i<count; i++) dt.items.add(new File(
      [Uint8Array.from(bytes, c => c.charCodeAt(0))], i + '.png', {type:'image/png'}));
    const box = document.querySelector('.cp-textarea');
    const event = new Event(how, {bubbles:true, cancelable:true});
    Object.defineProperty(event, how === 'paste' ? 'clipboardData' : 'dataTransfer', {value:dt});
    box.dispatchEvent(event);
  };
})();
"""


def check(browser, root, engine):
    page = browser.new_page(viewport={'width': 1620, 'height': 966}, locale='zh-CN')
    page.set_default_timeout(10000)
    errors = []
    page.on('pageerror', lambda exc: errors.append(str(exc)))

    def serve(route):
        url = urlparse(route.request.url)
        if url.scheme == 'blob':
            return route.continue_()
        if url.hostname == 'charts.test':
            return route.fulfill(body=base64.b64decode(page.evaluate("inline.split(',')[1]")), content_type='image/png')
        path = (root / (url.path.lstrip('/') or 'index.html')).resolve()
        if url.hostname == 'reader.test' and root in path.parents and path.is_file():
            return route.fulfill(path=path)
        route.abort()

    def snapshot(name):
        if os.environ.get('READER_SHOTS'):
            page.screenshot(path=str(Path(os.environ['READER_SHOTS']) / f'{engine}-{name}.png'))

    page.route('**/*', serve)
    page.add_init_script(script=FIXTURE + IMAGES)
    page.goto('http://reader.test/index.html#/note')
    page.locator('.news-item').first.click(position={'x': 40, 'y': 60})
    page.wait_for_selector('.paper-layer.is-detail:not(.is-animating)')
    page.locator('.nr-reader-tab').click()
    page.wait_for_selector('.has-codex-dock:not(.is-opening-reader) .codex-panel')
    page.wait_for_selector('.cp-textarea:enabled')
    page.wait_for_timeout(500)
    cover = page.locator('.nr-cover img')
    body = page.locator('.nr-body img')
    box = page.locator('.cp-textarea')
    send = page.locator('.cp-send')
    images = page.locator('.cp-photo img')
    assert cover.evaluate('el => el.naturalWidth') == 960
    assert send.is_disabled()
    # Start with a text-only turn, as when asking a follow-up about the article.
    box.fill('这篇报道讲了什么？')
    box.press('Enter')
    page.wait_for_selector('.cp-thinking')
    assert page.evaluate('sent.length === 1 && sent[0].images.length === 0 && !reads.length')
    page.evaluate('finishTurn()')
    page.wait_for_selector('.cp-assistant-md')
    box.fill('哪个月份最高？')
    cover.hover()
    page.mouse.down()
    target = box.bounding_box()
    page.mouse.move(target['x'] + 65, target['y'] + 24, steps=14)
    page.mouse.move(target['x'] + 75, target['y'] + 26)
    page.wait_for_selector('.cp-drop-hint')
    assert not page.evaluate('reads.length')
    snapshot('hover')
    page.mouse.up()
    images.first.wait_for()
    snapshot('draft')
    assert box.input_value() == '哪个月份最高？'
    assert page.evaluate('sent.length === 1 && reads[0] === "fixture.png"')
    assert not page.locator('.cp-dragging').count()
    page.evaluate("document.documentElement.dataset.theme = 'velvet'")
    page.wait_for_timeout(280)
    snapshot('dark')
    page.evaluate("document.documentElement.dataset.theme = 'obsidian'")
    page.locator('.cp-photo button').first.click()
    assert not images.count()
    box.fill('')
    assert send.is_disabled()
    cover.drag_to(page.locator('.cp-body'))
    images.first.wait_for()
    page.locator('.cp-model select').select_option('text')
    assert send.is_disabled() and page.locator('.cp-image-error').is_visible()
    page.locator('.cp-model select').select_option('vision')
    assert send.is_enabled()
    send.click()
    page.wait_for_selector('.cp-thinking')
    assert not images.count()
    assert page.evaluate('sent.length === 2 && sent[1].images[0] === cover && !!sent[1].message')
    assert page.locator('.cp-sent-images img').count() == 1
    page.evaluate('finishTurn()')
    page.wait_for_selector('.cp-thinking', state='detached')
    snapshot('sent')
    body.scroll_into_view_if_needed()
    body.drag_to(box)
    images.first.wait_for()
    assert page.evaluate("JSON.stringify(reads.at(-1)) === JSON.stringify(['a','https://charts.test/chart.png'])")
    box.fill('具体说说第二张图')
    box.press('Enter')
    page.wait_for_selector('.cp-thinking')
    assert page.evaluate("sent[2].message === '具体说说第二张图' && sent[2].images.length === 1 && sent[2].images[0].startsWith('data:image/png;base64,') && sent[2].images[0] !== cover")
    page.evaluate('finishTurn()')
    page.wait_for_selector('.cp-thinking', state='detached')
    # Cancel a pending decode, then verify that it cannot add an image after removal.
    page.evaluate('window.hold = true')
    cover.drag_to(box)
    page.wait_for_selector('.cp-photo span')
    box.fill('测试')
    assert send.is_disabled()
    page.locator('.cp-photo button').click()
    page.evaluate('window.hold = false; releaseImage()')
    page.wait_for_timeout(100)
    assert send.is_enabled() and not images.count()
    page.evaluate("droppedFile('paste')")
    images.first.wait_for()
    page.evaluate('window.rejectNext = true')
    box.press('Enter')
    page.wait_for_selector('.cp-msg-error')
    assert box.input_value() == '测试' and images.count() == 1
    # Switch articles and return. Neither history nor drafts may bleed between them.
    page.locator('.pendant-btn').last.click()
    page.wait_for_selector('.cp-context:has-text("另一篇报道")')
    assert not images.count() and not box.input_value()
    page.wait_for_selector('.paper-layer.is-detail:not(.is-animating)')
    page.locator('.pendant-btn').first.click()
    images.first.wait_for()
    assert box.input_value() == '测试'
    page.locator('button[aria-label="新对话"]').click()
    assert not images.count() and not box.input_value()
    # Files picked in the OS dialog and pasted screenshots use the same preparation path.
    with page.expect_file_chooser() as picker:
        page.locator('.cp-add-image').click()
    picker.value.set_files({'name': 'chart.png', 'mimeType': 'image/png',
                            'buffer': base64.b64decode(page.evaluate("cover.split(',')[1]"))})
    images.first.wait_for()
    page.locator('.cp-photo button').click()
    # URL-only drops must never trigger an attachment read.
    count = page.evaluate('reads.length')
    box.evaluate("""el => {
      const transfer = new DataTransfer();
      transfer.setData('text/uri-list', 'file:///not-a-user-attachment.png');
      const event = new Event('drop', {bubbles: true, cancelable: true});
      Object.defineProperty(event, 'dataTransfer', {value: transfer});
      el.dispatchEvent(event);
    }""")
    assert count == page.evaluate('reads.length') and not images.count()
    page.evaluate("droppedFile('drop', 1, true)")
    page.wait_for_selector('.cp-image-error')
    assert send.is_disabled() and not images.count()
    page.evaluate("droppedFile('drop', 5)")
    images.nth(3).wait_for()
    assert images.count() == 4 and '4' in page.locator('.cp-image-error').inner_text()
    page.set_viewport_size({'width': 960, 'height': 705})
    page.wait_for_timeout(500)
    snapshot('narrow')
    assert page.locator('.cp-composer').evaluate('e => e.scrollWidth <= e.clientWidth')
    assert send.is_enabled()
    page.locator('.cp-prompt').first.click()
    page.wait_for_selector('.cp-thinking')
    assert page.evaluate('sent.at(-1).images.length === 4')
    page.evaluate('finishTurn()')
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
        print(f'News reader image attachments passed in {engine}')
