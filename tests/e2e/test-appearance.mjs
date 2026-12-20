// Run against yarn dev on macOS. The WKWebView harness uses an ephemeral store and mock vault.
import {strict as assert} from 'node:assert';
import {execFileSync} from 'node:child_process';
import {mkdtempSync, readFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'racoon-theme-'));
const bench = join(dir, 'webkit');
const base = process.env.RACOON_TEST_URL ?? 'http://localhost:4200';
function run(page, setup, check) {
  const output = execFileSync(bench, [
    '--url', base + '/#/' + page, '--scale', process.env.RACOON_TEST_SCALE ?? '2',
    '--width', '1280', '--height', '824', '--focus', '0', '--items', '50',
    '--snapshot', join(dir, 'test.png'), '--delay', '6', '--wait', '1.2',
    '--eval', setup, '--probe', 'JSON.stringify(' + check + ')',
  ], {encoding: 'utf8', timeout: 30000});
  return JSON.parse(output.trim().split('\n').at(-1));
}
try {
  execFileSync('swiftc', ['-O', 'build/vault-bench-webkit.swift', '-o', bench]);
  const settings = run('setting?tab=appearance', `
    const root = document.documentElement;
    const states = [root.dataset.theme];
    const app = ng.getComponent(document.querySelector('app-root'));
    const choices = [...document.querySelectorAll('appearance-setting .choices > .choice')];
    if (choices.map(el => el.dataset.mode).join() !== 'obsidian,snow,system' ||
        !choices.every(el => el.querySelector('.preview .window') && el.querySelector('.caption .radio')) ||
        choices[1].querySelector('.caption').textContent.trim() !== '松间雪') {
      throw new Error('Unexpected theme choices: ' + choices.map(el => el.dataset.mode));
    }
    const layout = () => choices.flatMap(button =>
      ['.preview', '.caption', '.radio'].map(selector => {
        const {x, y, width, height} = button.querySelector(selector).getBoundingClientRect();
        return [x, y, width, height];
      })
    );
    const initialLayout = JSON.stringify(layout());
    for (const mode of ['snow','obsidian','system','snow','obsidian']) {
      document.querySelector('button[data-mode=' + mode + ']').click();
      ng.applyChanges(app);
      states.push(root.dataset.theme);
      if (!choices.every(el => el.isConnected) || JSON.stringify(layout()) !== initialLayout) {
        throw new Error('Theme cards moved or were replaced: ' + mode);
      }
      const snow = root.dataset.theme === 'snow';
      if (document.querySelector('.snow-hero') ||
          snow === !!document.querySelector('.set-top-tabs') ||
          document.querySelector('.choice[aria-pressed=true]')?.dataset.mode !== mode ||
          JSON.parse(localStorage.getItem('racoon.appearance.v1')).mode !== mode) {
        throw new Error('Theme switch incomplete: ' + mode);
      }
    }
    document.querySelectorAll('appearance-setting [role=switch]').forEach(e => e.click());
    window.observed = states;
  `, `({
    states: window.observed,
    system: matchMedia('(prefers-color-scheme: dark)').matches ? 'obsidian' : 'snow',
    selected: document.querySelector('.choice[aria-pressed=true]').dataset.mode,
    scheme: getComputedStyle(document.documentElement).colorScheme,
    prefs: JSON.parse(localStorage.getItem('racoon.appearance.v1')),
    flat: (() => {
      const tabs = document.querySelector('.set-top-tabs');
      // Read the final shadow even if WKWebView suspended the transition between frames.
      tabs.getAnimations().filter(a => a.transitionProperty === 'box-shadow').forEach(a => a.finish());
      return getComputedStyle(tabs).boxShadow === 'none';
    })()
  })`);
  assert.deepEqual(settings.states, ['obsidian', 'snow', 'obsidian', settings.system, 'snow', 'obsidian']);
  assert.equal(settings.selected, 'obsidian');
  assert.equal(settings.scheme, 'dark');
  assert.equal(settings.flat, true);
  assert.deepEqual(settings.prefs, {mode:'obsidian', glass:false, spotlight:false, reduceMotion:true});

  const buttons = run('setting?tab=llm', `
    const app = ng.getComponent(document.querySelector('app-root'));
    const view = ng.getComponent(document.querySelector('app-llm'));
    // Only the enabled custom provider renders the preset and action buttons.
    view.aiEnabled = true;
    view.selectedProvider = 'custom';
    ng.applyChanges(view);
    const providers = document.querySelectorAll('.provider-pills button');
    const actions = [...document.querySelectorAll('.chat-actions button')];
    const widths = () => actions.map(el => el.offsetWidth);
    const select = (mode, glass = true) => {
      void app.theme.change({mode, glass});
      ng.applyChanges(app);
    };
    const marker = () => getComputedStyle(actions[0]).getPropertyValue('--snow-key-pine');
    const original = getComputedStyle(actions[0]).borderRadius;
    select('snow');
    providers[1].click();
    ng.applyChanges(view);
    const data = {
      active: [...providers].map(el => el.getAttribute('aria-pressed')),
      distinct: getComputedStyle(providers[0]).backgroundColor !== getComputedStyle(providers[1]).backgroundColor,
      noGlint: actions.every(el => getComputedStyle(el,'::after').display === 'none'),
      color: marker().trim()
    };
    const idle = widths();
    view.chatSaving = view.chatTesting = true;
    ng.applyChanges(view);
    data.stable = actions.every((el,i) => el.disabled && el.offsetWidth === idle[i]);
    select('snow', false);
    data.flat = actions.every(el => getComputedStyle(el).boxShadow === 'none');
    select('obsidian');
    void (window.buttons = () => ({...data, restored: !marker() && getComputedStyle(actions[0]).borderRadius === original}));
  `, 'window.buttons()');
  assert.deepEqual(buttons, {
    active: ['false','true','false','false'], distinct: true, noGlint: true,
    color: '#287769', stable: true, flat: true, restored: true
  });

  // Exercise the three screens on the mock gate without submitting credentials.
  const lock = run('setting?tab=appearance', `
    const app = ng.getComponent(document.querySelector('app-root'));
    app.appGateRequired = true;
    app.vault.status = {...app.vault.status, initialized:true, unlocked:false,
      touch_id_enabled:true, touch_id_available:true, has_recovery:true};
    ng.applyChanges(app);
    const host = document.querySelector('vault-lock');
    const gate = ng.getComponent(host);
    const style = selector => getComputedStyle(host.querySelector(selector));
    const original = style('.label-idle').color;
    void app.theme.change({mode:'snow'});
    ng.applyChanges(app);
    // Finish the thumb's background transition before reading its destination color.
    host.querySelector('.slider-thumb').getAnimations().forEach(animation => animation.finish());
    const caption = style('.label-idle').color;
    const thumb = style('.slider-thumb').backgroundColor;
    gate.switchMode('password');
    gate.password = 'fixture';
    ng.applyChanges(gate);
    const caret = style('.field input').caretColor;
    const submit = style('.submit:enabled').backgroundColor;
    gate.switchMode('recover');
    gate.recoveryKey = 'fixture';
    gate.newPassword = gate.confirmPassword = 'mock-password-fixture';
    ng.applyChanges(gate);
    const reset = style('.pill:enabled').backgroundColor;
    gate.switchMode('touch');
    void app.theme.change({mode:'obsidian'});
    ng.applyChanges(app);
    window.lockColors = {caption, thumb, caret, submit, reset, restored: style('.label-idle').color === original};
  `, 'window.lockColors');
  const pine = 'rgb(40, 119, 105)';
  assert.deepEqual(lock, {
    caption: 'rgb(37, 70, 83)', thumb: pine, caret: pine, submit: pine, reset: pine, restored: true
  });

  // Exercise the real block hit test. The light paper used to mix with a dark
  // surface at low intensity, while flush blocks picked up a second shadow.
  const checkHover = (sectioned) => run('note', `
    const app = ng.getComponent(document.querySelector('app-root'));
    const list = ng.getComponent(document.querySelector('list-bar'));
    const notes = list.noteService;
    app.zone.run(() => {
      void app.theme.change({mode:'snow'});
      notes.noteList = [{
        id:9001, title:'悬停测试', desc:'正文', status:0,
        hash:'ada4f2b7-d9a6-4467-b533-b22000754410', createDate:Date.now(), updateDate:Date.now(),
        content:'# 标题\\n\\n正文\\n\\n> 引用\\n\\n~~~js\\nconst x = 1\\n~~~\\n\\n'
          + ('## 分节\\n\\n' + '长文测试。'.repeat(180) + '\\n\\n').repeat(${sectioned ? 200 : 0})
      }];
      ng.applyChanges(list);
      void app.router.navigateByUrl('/note/9001?isContentPreview=2');
    });
  `, `(() => {
    const host = document.querySelector('${sectioned ? ".md-section-editor-mount" : "wysiwyg-editor"}');
    const editor = ng.getComponent(host);
    const mode = ng.getComponent(document.querySelector('list-bar')).noteService.editorModeService;
    const sample = (selector, intensity) => {
      mode.setBlockOutlineOpacity(intensity);
      const box = host.querySelector('.ProseMirror ' + selector).getBoundingClientRect();
      editor.hoverAtCoords(box.left + 12, box.top + box.height / 2);
      ng.applyChanges(editor);
      const outline = host.querySelector('.rc-blk-outline');
      const style = getComputedStyle(outline);
      const ctx = document.createElement('canvas').getContext('2d');
      ctx.fillStyle = style.backgroundColor;
      ctx.fillRect(0,0,1,1);
      const [r,g,b,a] = ctx.getImageData(0,0,1,1).data;
      const badge = host.querySelector('.rc-blk-badge');
      if (badge && outline.dataset.tone === 'text') {
        const r = badge.getBoundingClientRect();
        if (r.right > box.left || document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) !== badge) {
          return 'paragraph badge overlaps text or is obstructed';
        }
      }
      return [outline.dataset.tone, a === 0 ? 'clear' : Math.min(r,g,b) > 220 ? 'light' : 'dark',
        style.borderTopWidth, style.boxShadow, !!badge];
    };
    const samples = [0,30,100].map(n => sample('h1', n));
    samples.push(sample('p',30), sample('blockquote',30), sample('.rc-pm-code-wrap',30));
    editor.clearHoverState();
    ng.applyChanges(editor);
    return {samples, cleared: !host.querySelector('.rc-blk-outline,.rc-blk-badge,.rc-blk-gutter')};
  })()`);
  for (const sectioned of [false, true]) {
    const hover = checkHover(sectioned);
    assert.equal(hover.cleared, true);
    assert.deepEqual(hover.samples, [
      ...Array(3).fill(['heading','light','1px','none',true]),
      ['text','light','1px','none',true],
      ['quote','clear','1px','none',false],
      ['code','clear','1px','none',false]
    ], sectioned ? 'virtual section hover' : 'full document hover');
  }

  const nav = run('note', `
    const app = ng.getComponent(document.querySelector('app-root'));
    const rail = document.querySelector('.module-bar');
    const entries = () => Array.from(rail.querySelectorAll('.module-nav-items .item'));
    const labels = () => entries().map(el => el.getAttribute('aria-label'));
    const select = mode => {
      void app.theme.change({mode});
      ng.applyChanges(app);
    };
    const original = labels();
    select('snow');
    const snow = labels();
    const glyphs = rail.querySelectorAll('.snow-glyph').length;
    const restored = () => {
      select('obsidian');
      return !rail.querySelector('.snow-glyph') && JSON.stringify(labels()) === JSON.stringify(original);
    };
    window.railCheck = {snow, glyphs, restored: restored()};
    select('snow');
    // Drag the last module across the hidden development entry to the startup slot.
    const last = entries().at(-1);
    const send = (target, type, y) => target.dispatchEvent(new PointerEvent(type, {
      bubbles:true, pointerId:17, button:0, clientY:y
    }));
    const targetY = entries()[0].getBoundingClientRect().top + 10;
    send(last, 'pointerdown', last.getBoundingClientRect().top + 10);
    send(window, 'pointermove', targetY);
    requestAnimationFrame(() => send(window, 'pointerup', targetY));
    void (window.navResult = () => ({
      ...window.railCheck, after: labels(), width: rail.offsetWidth,
      startup: app.moduleNavOrder.getDefaultModule().id,
      stored: JSON.parse(localStorage.getItem('racoon_module_nav_order_v1')).filter(id => id !== 'com')
    }));
  `, 'window.navResult()');
  assert.deepEqual(nav, {
    snow: ['笔记','白板','书签','编解码工具','密码库'], glyphs: 5, restored: true,
    after: ['密码库','笔记','白板','书签','编解码工具'], width: 84, startup: 'vault',
    stored: ['vault','note','whiteboard','bookmark','transform']
  });

  const issue = run('note', `
    const app = ng.getComponent(document.querySelector('app-root'));
    const desk = ng.getComponent(document.querySelector('racoon-news-desk'));
    const select = mode => {
      void app.theme.change({mode});
      ng.applyChanges(app);
    };
    select('snow');
    const hasIssue = !!document.querySelector('.first-issue .issue-art');
    const button = document.querySelector('.first-issue button');
    const sidebar = document.querySelector('.daily-link').innerText.trim();
    // The desk controls share the add button's glass, including its optical rim.
    const add = document.querySelector('.tab-add-btn');
    const tools = [...document.querySelectorAll('.desk-topbar button')];
    for (const el of [add, ...tools]) el.getAnimations().forEach(a => a.finish());
    const orb = getComputedStyle(add);
    const glass = tools.length === 3 && orb.boxShadow !== 'none' && tools.every(el => {
      const style = getComputedStyle(el);
      return style.backgroundImage === orb.backgroundImage && style.boxShadow === orb.boxShadow &&
        getComputedStyle(el, '::before').display !== 'none';
    });
    const refresh = document.querySelector('.spin-ico').closest('button');
    const width = refresh.offsetWidth;
    desk.syncing = true;
    ng.applyChanges(desk);
    const stable = refresh.disabled && refresh.offsetWidth === width;
    desk.syncing = false;
    select('obsidian');
    const restored = !document.querySelector('.daily-link,.first-issue') &&
      !!document.querySelector('.empty-paper-inner');
    select('snow');
    desk.connection = {configured:true};
    ng.applyChanges(desk);
    const configured = document.querySelector('.first-issue button').innerText.trim();
    desk.connection = null;
    ng.applyChanges(desk);
    window.result = [hasIssue, button.textContent.trim(), sidebar, restored, configured, {glass, stable}];
    document.querySelector('.first-issue button').click();
  `, '[...window.result,location.hash]');
  assert.deepEqual(issue, [true, '设置订阅', '浣熊日报', true, '刷新日报', {glass:true, stable:true}, '#/setting?tab=news']);

  const illustration = readFileSync('src/assets/themes/snow/snow-landscape.svg', 'utf8');
  assert.match(illustration, /<path\b/);
  assert.doesNotMatch(illustration, /<image\b/);
  const vault = run('vault', `
    const board = ng.getComponent(document.querySelector('vault-canvas'));
    const old = {strip: board.dotStrip, cards: board.cards, colors: board.cardColors, zoom: board.k};
    const theme = ng.getComponent(document.querySelector('app-root')).theme;
    const regular = [...board.cards.values()].find(c => !c.item.favorite && c.item.has_password);
    const favorite = [...board.cards.values()].find(c => c.item.favorite && c.item.has_password);
    const change = prefs => { void theme.change(prefs); ng.applyChanges(board); };
    change({mode:'snow'});
    const landscape = () => document.querySelector('vault-canvas vault-snow-landscape');
    const face = board.glassFace(regular.height);
    const glass = board.cardFace(regular) === board.cardFace(favorite) &&
      board.glassFace(regular.height) === face && landscape()?.querySelectorAll('canvas').length === 2;
    const sample = face.getContext('2d').getImageData(100, 45, 1, 1).data;
    // The 37% transparency applies to the pane only. The 94° light
    // remains brighter at the right edge than the left.
    const alpha = x => face.getContext('2d').getImageData(x, face.height / 2, 1, 1).data[3];
    const translucent = Math.abs(sample[3] - .63 * 255) <= 1 &&
      alpha(face.width - 9) > alpha(8) && board.cardStyle.radius === 14;
    change({glass:false});
    const flat = !board.glassFace && !landscape();
    change({glass:true});
    const resumed = !!board.glassFace && !!landscape();
    change({mode:'obsidian'});
    const restored = board.cardColors === old.colors && !board.glassFace && !landscape() &&
      board.cardFace(favorite) === old.colors[favorite.palette];
    // Legacy preferences must restore the snow theme including its glass canvas.
    change({mode:'glacier'});
    window.verify = () => [
      glass, translucent, flat, resumed, restored, !!board.glassFace && !!landscape(),
      board.cards.size, board.cards === old.cards, board.dotStrip !== old.strip,
      theme.preferences().mode === 'snow', board.k === old.zoom
    ];
    void 0;
  `, 'window.verify()');
  assert.deepEqual(vault, [true, true, true, true, true, true, 50, true, true, true, true]);
  const entry = run('vault', `
    const board = () => ng.getComponent(document.querySelector('vault-canvas'));
    const first = board();
    const change = prefs => { void first.theme.change(prefs); ng.applyChanges(first); };
    change({mode: 'snow', glass: true});
    const result = [];
    const waitFor = async predicate => {
      while (!predicate()) await new Promise(requestAnimationFrame);
    };
    const ready = () => document.querySelector('vault-canvas') && board().landscape?.scene.gpu;
    (async () => {
      await waitFor(ready);
      const {wall, canvas} = first.landscape.scene;
      const foreground = first.ctx.canvas;
      const pane = first.glassFace(120);
      result.push(wall.width === Math.ceil(first.viewportWidth * first.dpr));
      location.hash = '/bookmark';
      await waitFor(() => !document.querySelector('vault-canvas'));
      const gl = canvas.getContext('webgl2');
      const buffer = gl.getParameter(gl.ARRAY_BUFFER_BINDING);
      result.push(!wall.isConnected && !canvas.isConnected && !foreground.isConnected,
        !!buffer && gl.getBufferParameter(gl.ARRAY_BUFFER, gl.BUFFER_SIZE) === 0);
      location.hash = '/vault';
      await waitFor(() => ready() && board().landscape.length > 0);
      const second = board();
      result.push(second.landscape.scene.wall === wall, second.landscape.scene.canvas === canvas,
        second.ctx.canvas !== foreground && second.landscape !== first.landscape,
        second.glassFace(120) === pane);
      // At the first paint with glass rectangles, every visible tile must already
      // be resolved, including empty tiles. Waiting for idle would miss the tear.
      const {width, height} = second.ctx.canvas;
      const range = second.tileRange(second.tileScale, width, height);
      let missing = 0;
      for (let y = range.fromY; y <= range.toY; y++) {
        for (let x = range.fromX; x <= range.toX; x++) {
          if (!second.tiles.has(x + ':' + y)) missing++;
        }
      }
      result.push(missing);
    })();
    window.entryResult = result;
    void 0;
  `, 'window.entryResult');
  assert.deepEqual(entry, [true, true, true, true, true, true, true, 0]);
  console.log('Appearance controls, Snow buttons, lock screen, editor hover, navigation, first issue and vault canvas passed in WKWebView');
} finally {
  rmSync(dir, {recursive: true, force: true});
}
