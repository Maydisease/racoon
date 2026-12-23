"""Run with yarn dev running. Pass a local URL as the first argument if needed.
The Tauri command mock keeps notes and all edits in an isolated browser context.
"""
import os
import sys
from time import monotonic
from playwright.sync_api import sync_playwright

FIXTURE = r"""
(() => {
  const names = ['产品设计周会', '阅读清单', '旅行日记', '使用手册与常见问题', '草稿'];
  const rows = window.testNotes = Array.from({length: 13}, (_, i) => {
    const id = i + 1;
    const content = '正文 ' + id + '，记录不同想法。\n\n' +
      ('这一段用来测试多栏阅读时，每篇笔记都可以单独滚动。\n\n').repeat(42);
    return {id, title: names[i] || '笔记 ' + id, content, contentLength: content.length,
      hash: 'test-note-' + id, createDate: Date.now() - id * 3600000, updateDate: Date.now(),
      desc: '第 ' + id + ' 篇笔记的摘要', isDelete: id === 13};
  });
  window.__TAURI_METADATA__ = {__windows: [{label: 'MAIN'}], __currentWindow: {label: 'MAIN'}};
  let eventId = 0;
  window.readIds = [];
  window.__TAURI_IPC__ = ({cmd, callback, id, patch}) => {
    const replies = {
      vault_status: {initialized: true, unlocked: true},
      note_audit_get_llm_config: {enabled: true, configured: true, provider: 'codex'},
      note_store_get_note_summaries: rows,
      note_store_get_all_visits: [],
      note_store_get_all_image_configs: [],
      note_store_get_note: rows[id - 1],
      news_list_local: {items: [], total_count: 0, unread_count: 0, all_tags: []},
      news_get_connection_status: {configured: false},
    };
    if (cmd === 'note_store_get_note') window.readIds.push(id);
    if (cmd === 'note_store_delete_note') rows[id - 1].isDelete = true;
    if (cmd === 'note_store_update_note') Object.assign(rows[id - 1], patch);
    const result = cmd === 'tauri' ? ++eventId : replies[cmd] ?? JSON.stringify({code: 1, data: []});
    queueMicrotask(() => window['_' + callback]?.(JSON.parse(JSON.stringify(result))));
  };
})();
"""


def check(browser, url, theme):
    page = browser.new_page(viewport={'width': 1440, 'height': 840}, locale='zh-CN')
    page.set_default_timeout(8000)

    def wait_until(test):
        # WebKit can return an unsettled ZoneAwarePromise from wait_for_function.
        deadline = monotonic() + 6
        while page.evaluate(test) is not True:
            if monotonic() > deadline:
                raise AssertionError(test)
            page.wait_for_timeout(32)

    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('console', lambda msg: errors.append(msg.text[:450]) if msg.type == 'error' else None)
    page.add_init_script(script=FIXTURE + """
      localStorage.setItem('racoon.appearance.v1', JSON.stringify({mode: '%s'}));
    """ % theme)
    page.goto(url.rstrip('/') + '/#/note')
    row = lambda i: page.locator('#listBarDateItemId_' + str(i))
    tab = lambda i: page.locator(f'[data-tab-id="{i}"]')
    pane = lambda i: page.locator(f'[data-note-id="{i}"].column')
    body = lambda i: pane(i).locator('.ProseMirror').first
    row(1).click()
    body(1).wait_for()
    row(2).click(modifiers=['Meta'])
    assert tab(2).count() == 1 and pane(1).count() == 1
    assert 2 not in page.evaluate('readIds')
    tab(2).locator('.label').click(button='right')
    page.locator('context-menu button').first.click()
    body(2).wait_for()
    assert pane(1).count() == 1
    assert page.locator('html').get_attribute('data-theme') == theme
    print(theme)
    assert not errors, errors[:4]
    # Dragging the divider keeps both mounted editors and enforces the minimum.
    grip = pane(2).locator('.divider')
    rect = grip.bounding_box()
    x, y = rect['x'] + 2, rect['y'] + 240
    page.mouse.move(x, y)
    page.mouse.down()
    page.mouse.move(x + 240, y, steps=5)
    page.mouse.up()
    assert abs(pane(2).bounding_box()['width'] - 540) < 2, pane(2).bounding_box()
    grip.dblclick()
    scroller = lambda n: pane(n).locator('.wysiwyg-scroller')
    scroller(1).evaluate("el => el.scrollTop = 240")
    assert scroller(2).evaluate("el => el.scrollTop") == 0
    assert pane(2).get_attribute('class').endswith('current')
    scroller(1).evaluate("el => el.scrollTop = 0")
    body(1).locator('p').first.click()
    page.keyboard.insert_text('FIRST')
    body(2).locator('p').first.click()
    page.keyboard.insert_text('SECOND')
    page.keyboard.press('Meta+w')
    tab(2).wait_for(state='detached')
    page.keyboard.press('Meta+Shift+t')
    body(2).filter(has_text='SECOND').wait_for()
    assert 'SECOND' in body(2).inner_text(), body(2).inner_text()[:90]
    tab(1).locator('.label').click()
    body(1).wait_for()
    body(1).filter(has_text='FIRST').wait_for()
    assert 'FIRST' in body(1).inner_text() and 'SECOND' not in body(1).inner_text()
    assert page.evaluate("testNotes[1].content.includes('SECOND') && !testNotes[1].content.includes('FIRST')")
    print('Independent writes, resize, close/reopen OK')
    scroller(1).evaluate("el => el.scrollTop = 310")
    row(3).click()
    body(3).filter(has_text="正文 3").wait_for()
    tab(1).locator('.label').click()
    body(1).wait_for()
    page.wait_for_timeout(200)
    assert scroller(1).evaluate("el => el.scrollTop") == 310
    page.locator('note-tabs button.split').click()
    page.locator('[data-choice-id="2"]').click()
    body(2).wait_for()
    page.keyboard.press('Meta+Shift+m')
    pane(2).locator('.editor-container.active .monaco-editor').wait_for()
    assert body(1).is_visible()
    page.wait_for_timeout(450)
    tab(1).locator('.label').click()
    assert pane(2).locator('.editor-container.active').count() == 1
    tab(2).locator('.label').click()
    page.keyboard.press('Meta+Shift+m')
    pane(2).locator('.wysiwyg-container.active').wait_for()
    print('Scroll restoration, picker, per-pane source mode OK')
    for i in range(3, 11):
        row(i).click(modifiers=['Shift'])
        body(i).wait_for()
    assert page.locator('.column').count() == 10
    wait_until('''() => {
        const el = document.querySelector('.columns');
        return el.scrollWidth >= 5400 && el.scrollLeft >= el.scrollWidth - el.clientWidth - 1;
    }''')
    row(11).click(modifiers=['Shift'])
    assert page.locator('.column').count() == 10
    assert '10' in page.locator('.tab-picker .empty').inner_text()
    page.keyboard.press('Escape')
    page.locator('.tab-picker').wait_for(state='detached')
    row(11).click(modifiers=['Meta'])
    assert page.locator('note-tabs .tab').count() == 11
    assert page.locator('.column').count() == 10
    page.locator('note-tabs button.list').click()
    page.locator('[data-choice-id="1"]').click()
    wait_until('''() => document.querySelector('.columns').scrollLeft < 1 &&
        document.querySelector('note-tabs .strip').scrollLeft < 1''')
    assert page.locator('.columns').evaluate('el => el.scrollLeft') < 1
    assert page.locator('note-tabs .strip').evaluate('el => el.scrollLeft') < 1
    column = page.locator('.column').first.bounding_box()
    page.mouse.move(column['x'] + 220, column['y'] + 340)
    page.mouse.wheel(440, 0)
    wait_until("() => document.querySelector('.columns').scrollLeft > 200")
    assert 'current' in pane(1).get_attribute('class')
    print('10 columns, horizontal scroll, 11th background tab OK')
    page.locator('note-tabs button.split').click()
    page.locator('.tab-picker .extra').click()
    assert page.locator('.column').count() == 1
    assert page.locator('note-tabs .tab').count() == 11
    tab(1).locator('.label').click(button='right')
    page.locator('context-menu button').filter(has_text='关闭其他').click()
    assert page.locator('note-tabs .tab').count() == 1
    tab(1).locator('.label').click(button='middle')
    tab(1).wait_for(state='detached')
    assert page.url.endswith('#/note')
    print('Separate, close others and close last OK')
    row(1).click()
    body(1).wait_for()
    page.keyboard.press('Meta+t')
    page.locator('.tab-picker input').fill('阅读清单')
    page.locator('.tab-picker input').press('Enter')
    body(2).filter(has_text='SECOND').wait_for()
    tab(2).locator('.label').drag_to(tab(1).locator('.label'), target_position={'x': 8, 'y': 12})
    assert page.locator('note-tabs .tab').first.get_attribute('data-tab-id') == '2'
    tab(1).locator('.label').drag_to(pane(2), target_position={'x': 40, 'y': 200})
    body(1).wait_for()
    assert page.locator('.column').first.get_attribute('data-note-id') == '1'
    print('New tab, reorder and drag to split OK')
    page.keyboard.press('Meta+f')
    search = page.locator('#navTopBarSearchElement')
    search.fill('FIRST')
    page.locator('.search-count').filter(has_text='1/1').wait_for()
    tab(2).locator('.label').click()
    page.locator('.search-count').filter(has_text='0/0').wait_for()
    search.press('Escape')
    pane(1).locator('.wysiwyg-page .content-title').click()
    title = pane(1).locator('.wysiwyg-page .content-title-input')
    title.fill('改名后的笔记')
    title.press('Enter')
    tab(1).filter(has_text='改名后的笔记').wait_for()
    page.keyboard.press('Control+Tab')
    page.locator('.column.current[data-note-id="2"]').wait_for()
    assert 'current' in pane(2).get_attribute('class')
    row(2).click(button='right')
    page.locator('context-menu button').filter(has_text='移入回收站').click()
    tab(2).wait_for(state='detached')
    assert pane(1).count() == 1
    page.locator('list-bar .tab-item').last.click()
    row(13).click()
    page.locator('.preview-container.active .content-title').wait_for()
    assert page.locator('note-tabs, .ProseMirror').count() == 0
    page.locator('list-bar .tab-item').first.click()
    tab(1).locator('.label').click()
    body(1).filter(has_text='FIRST').wait_for()
    assert not errors, errors[:4]
    print('Search, rename, keyboard switching, deletion and trash isolation OK')


if __name__ == '__main__':
    with sync_playwright() as pw:
        for engine, theme in [(pw.chromium, 'obsidian'), (pw.webkit, 'snow')]:
            browser = engine.launch(executable_path=os.getenv('WEBKIT_PATH') if engine == pw.webkit else None)
            check(browser, sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:4200', theme)
            browser.close()
