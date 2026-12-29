// Run against yarn dev on macOS. The WKWebView harness uses an ephemeral store and mock vault.
import {strict as assert} from 'node:assert';
import {execFileSync} from 'node:child_process';
import {mkdtempSync, readFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'racoon-theme-'));
const bench = join(dir, 'webkit');
const base = process.env.RACOON_TEST_URL ?? 'http://localhost:4200';
function run(page, setup, check, wait = 1.2) {
  const selector = page === 'vault' ? 'vault-canvas' : page === 'note'
    ? 'racoon-news-desk' : '.set-panel-stage [data-setting]';
  const output = execFileSync(bench, [
    '--url', base + '/#/' + page, '--scale', process.env.RACOON_TEST_SCALE ?? '2',
    '--width', '1280', '--height', '824', '--focus', '0', '--items', '50',
    '--snapshot', join(dir, 'test.png'), '--delay', '1', '--wait', String(wait), '--timeout', '26',
    '--ready', `!!window.ng && !!document.querySelector('${selector}')`,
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
    const registered = app.theme.registry.themes;
    const ordered = ['light', 'dark'].flatMap(scheme => registered.filter(t => t.scheme === scheme));
    const expected = [...ordered.map(t => t.id), 'system'];
    if (choices.map(el => el.dataset.mode).join() !== expected.join() ||
        !choices.every(el => el.querySelector('.preview .window') && el.querySelector('.caption .radio')) ||
        choices.find(el => el.dataset.mode === 'snow').querySelector('.caption').textContent.trim() !== '松间雪') {
      throw new Error('Unexpected theme choices: ' + choices.map(el => el.dataset.mode));
    }
    const layout = () => choices.flatMap(button =>
      ['.preview', '.caption', '.radio'].map(selector => {
        const {x, y, width, height} = button.querySelector(selector).getBoundingClientRect();
        return [x, y, width, height];
      })
    );
    const initialLayout = JSON.stringify(layout());
    for (const mode of [...expected, 'snow', 'obsidian']) {
      document.querySelector('button[data-mode=' + mode + ']').click();
      ng.applyChanges(app);
      states.push(root.dataset.theme);
      if (!choices.every(el => el.isConnected) || JSON.stringify(layout()) !== initialLayout) {
        throw new Error('Theme cards moved or were replaced: ' + mode);
      }
      // An invalid component-scoped selector can truncate the rest of the rail stylesheet.
      const rail = document.querySelector('nav.module-bar');
      const icon = rail.querySelector('.tone-setting .rail-svg');
      if (!icon?.clientWidth || icon.clientWidth > rail.clientWidth || rail.clientWidth > 100) {
        throw new Error('Main navigation lost its layout: ' + mode);
      }
      const tree = app.theme.active.layouts.settingsNav === 'sidebar-tree';
      if (document.querySelector('.snow-hero') ||
          tree === !!document.querySelector('.set-top-tabs') ||
          (mode !== 'system' && root.dataset.theme !== mode) ||
          document.querySelector('.choice[aria-pressed=true]')?.dataset.mode !== mode ||
          JSON.parse(localStorage.getItem('racoon.appearance.v1')).mode !== mode) {
        throw new Error('Theme switch incomplete: ' + mode);
      }
    }
    window.observed = states;
    window.expected = expected;
  `, `({
    states: window.observed,
    expected: window.expected,
    system: matchMedia('(prefers-color-scheme: dark)').matches ? 'obsidian' : 'snow',
    selected: document.querySelector('.choice[aria-pressed=true]').dataset.mode,
    scheme: getComputedStyle(document.documentElement).colorScheme,
    prefs: JSON.parse(localStorage.getItem('racoon.appearance.v1')),
    switches: document.querySelectorAll('appearance-setting [role=switch]').length
  })`);
  assert.ok(settings.expected?.length && settings.expected.at(-1) === 'system');
  assert.deepEqual(settings.states, ['obsidian', ...settings.expected.slice(0,-1), settings.system, 'snow', 'obsidian']);
  assert.equal(settings.selected, 'obsidian');
  assert.equal(settings.scheme, 'dark');
  assert.equal(settings.switches, 0);
  assert.deepEqual(settings.prefs, {mode:'obsidian'});

  // Only this ephemeral WebView gets the extra registrations. Exercise the real
  // picker, search, service, preview colors and CSS with the opposite layouts.
  const mixed = run('setting?tab=appearance', `
    const $ = selector => document.querySelector(selector);
    const app = ng.getComponent($('app-root'));
    const service = app.theme;
    const original = service.registry;
    const dark = original.resolve('system', true);
    const light = original.resolve('system', false);
    const root = document.documentElement;
    const token = name => getComputedStyle(root).getPropertyValue('--rc-' + name).trim();
    const select = id => {
      $('.choice[data-mode="' + id + '"]').click();
      ng.applyChanges(app);
      if (root.dataset.theme !== id) throw new Error('theme was not selected: ' + id);
    };
    const preview = id => getComputedStyle($('.mini[data-preview="' + id + '"] .window')).backgroundColor;
    service.registry = new original.constructor([...original.themes,
      {...dark, id: 'test-ink', layouts: {...dark.layouts, settingsNav: 'sidebar-tree'}},
      {...dark, id: 'test-day', scheme: 'light', windowBg: light.windowBg, controlStyle: 'comic-paper'}
    ]);
    ng.applyChanges(app);
    select('snow');
    const previews = [preview('test-ink'), preview('test-day')];
    const sidebarWidth = $('.set-sidebar').offsetWidth;
    select('test-ink');
    const input = $('app-setting-search.sidebar input');
    const tree = !!input && sidebarWidth === $('.set-sidebar').offsetWidth &&
      getComputedStyle($('.tree-group')).display === 'flex' && !$('.set-topbar') &&
      getComputedStyle($('.side-nav-item .nav-desc')).display === 'none';
    const isolated = !token('button-primary') && !token('vault-face') &&
      !getComputedStyle(root).getPropertyValue('--snow-art');
    input.focus();
    input.value = 'test-ink';
    input.dispatchEvent(new Event('input', {bubbles: true}));
    const found = $('.matches .match.current')?.id;
    const inkSelection = getComputedStyle($('.matches .current')).backgroundColor;
    select('test-day');
    const tabs = !!$('.set-topbar app-setting-search.toolbar') && !$('.tree-group') &&
      token('button-primary') && !token('vault-face') && !getComputedStyle(root).getPropertyValue('--snow-art');
    const noArtwork = !getComputedStyle($('.mini[data-preview=test-day]')).backgroundImage.includes('dawn.webp');
    select('obsidian');
    window.mixed = {tree, isolated, found, inkSelection, tabs, noArtwork,
      stable: previews[0] !== previews[1] && preview('test-ink') === previews[0] && preview('test-day') === previews[1],
      clean: !token('button-primary') && !token('vault-face') && root.dataset.settingsNav === 'top-tabs'};
  `, 'window.mixed');
  assert.deepEqual(mixed, {
    tree: true, isolated: true, found: 'setting-option-setting.appearance.themeHeading',
    inkSelection: 'rgba(255, 255, 255, 0.13)', tabs: true, noArtwork: true, stable: true, clean: true,
  });

  // Password fields and easy-select are separate components in the security panel.
  const security = run('setting?tab=security', `
    const app = ng.getComponent(document.querySelector('app-root'));
    const panel = document.querySelector('vault-settings');
    const geometry = () => {
      const sizes = selector => [...panel.querySelectorAll(selector)].map(el =>
        [el.offsetHeight, getComputedStyle(el).borderRadius]);
      return {
        fields: sizes('vault-secret-input input'),
        actions: sizes('button.rg-button'),
        cards: [...panel.querySelectorAll('.section > .card')].map(el => getComputedStyle(el).borderRadius)
      };
    };
    const dark = geometry();
    void app.theme.change({mode:'snow'});
    ng.applyChanges(app);
    const snow = geometry();
    const field = panel.querySelector('vault-secret-input.narrow');
    field.querySelector('button').click();
    ng.applyChanges(ng.getComponent(field));
    const revealed = field.querySelector('input').type === 'text' &&
      JSON.stringify(geometry()) === JSON.stringify(snow);
    void app.theme.change({mode:'obsidian'});
    ng.applyChanges(app);
    window.securityCheck = {snow, revealed, restored: JSON.stringify(geometry()) === JSON.stringify(dark)};
  `, 'window.securityCheck');
  assert.deepEqual(security.snow.fields, Array(4).fill([36, '10px']));
  assert.ok(security.snow.actions.length >= 4);
  assert.ok(security.snow.actions.every(([height, radius]) => height === 36 && radius === '10px'));
  assert.deepEqual(security.snow.cards, Array(3).fill('18px'));
  assert.ok(security.revealed && security.restored);

  // Simulate a pending update locally. Do not contact a Worker or run a deployment.
  const cloud = run('setting?tab=cloud_sync', `
    const app = ng.getComponent(document.querySelector('app-root'));
    const view = ng.getComponent(document.querySelector('app-cloud-sync-setting'));
    view.loading = false;
    view.status = {enabled:true, configured:true, account_id:'demo', r2_enabled:true, sync_initialized:true,
      deployed_version:'1.0.0', bundled_version:'1.1.0', endpoint_url:'https://example.org'};
    for (const [deployed, bundled, expected] of [
      ['2.9.0', '2.10.0', true], ['2.46.0', '2.45.0', false], ['2.47.0', '2.47.0', false]
    ]) {
      view.status.deployed_version = deployed;
      view.status.bundled_version = bundled;
      if (view.hasUpgradeAvailable !== expected) throw new Error('Cloud upgrade comparison: ' + deployed + ' -> ' + bundled);
    }
    Object.assign(view.status, {deployed_version:'1.0.0', bundled_version:'1.1.0'});
    const color = selector => getComputedStyle(document.querySelector(selector)).color;
    window.cloudColors = ['snow', 'obsidian'].map(mode => {
      void app.theme.change({mode});
      view.wizardActive = false;
      view.loading = true;
      ng.applyChanges(app);
      const loader = document.querySelector('.cs-root > racoon-loader.page');
      const art = loader?.querySelector('svg');
      const head = art?.querySelector('path.head');
      if (!head || document.querySelector('.cs-root .cs-card')) {
        throw new Error('Expected a standalone loading mark for cloud settings');
      }
      // The brush sweeps over a still outline before the contour changes shape.
      art.pauseAnimations();
      const mask = art.querySelector('mask');
      const strokes = [...mask.querySelectorAll('path')];
      const tip = path => path.transform.animVal.getItem(0).matrix.e;
      art.setCurrentTime(0);
      if (!art.querySelector('.sketch') || art.querySelector('.paint').getAttribute('mask') !== 'url(#' + mask.id + ')' ||
          strokes.length < 2 || strokes.some(path => tip(path) > 0)) {
        throw new Error('Expected an unpainted outline in ' + mode);
      }
      art.setCurrentTime(.86);
      if (tip(strokes[0]) < 120 || tip(strokes.at(-1)) > 0) {
        throw new Error('Brush strokes did not advance independently in ' + mode);
      }
      art.setCurrentTime(1.65);
      const crouch = head.getBBox();
      art.setCurrentTime(1.86);
      const leap = head.getBBox();
      if (crouch.width < leap.width * 1.4 || leap.height < crouch.height * 1.8) {
        throw new Error('Loading mark did not change shape in ' + mode);
      }
      view.loading = false;
      ng.applyChanges(app);
      const fields = [...document.querySelectorAll('.mib-row > :is(input, select, button)')];
      if (fields.length !== 3) throw new Error('Missing device pairing controls');
      if (mode === 'snow') {
        const top = fields[0].getBoundingClientRect().top;
        if (fields.some(el => el.offsetHeight !== 36 || el.getBoundingClientRect().top !== top ||
            getComputedStyle(el).borderRadius !== '10px') || getComputedStyle(fields[1]).backgroundImage === 'none') {
          throw new Error('Snow device controls lost alignment or the dropdown indicator');
        }
      } else if (fields[2].offsetHeight !== 28 || getComputedStyle(fields[1]).appearance === 'none' ||
                 getComputedStyle(fields[0]).getPropertyValue('--snow-field-radius')) {
        throw new Error('Snow field styles leaked into the dark theme');
      }
      const health = document.querySelector('.dash-left-btns button');
      const idleWidth = health.offsetWidth;
      view.healthLoading = true;
      ng.applyChanges(view);
      if (!health.disabled || health.querySelector('racoon-loader svg')?.getBoundingClientRect().width !== 20 ||
          health.getAttribute('aria-busy') !== 'true' || health.offsetWidth !== idleWidth) {
        throw new Error('Unstable loading button in ' + mode);
      }
      view.healthLoading = false;
      ng.applyChanges(view);
      if (health.querySelector('racoon-loader') || health.hasAttribute('aria-busy')) {
        throw new Error('Stale cloud loader');
      }
      const colors = ['.upgrade-summary strong', '.upgrade-summary .mono', '.upgrade-scope',
        '.upgrade-snapshot span'].map(color);
      view.wizardActive = true;
      ng.applyChanges(view);
      return [...colors, color('.step-pill.active .step-label')];
    });
  `, 'window.cloudColors');
  assert.deepEqual(cloud, [
    Array(5).fill('rgb(25, 47, 54)'),
    [...Array(4).fill('rgb(224, 242, 254)'), 'rgb(241, 245, 249)']
  ]);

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
    const select = (mode) => {
      void app.theme.change({mode});
      ng.applyChanges(app);
    };
    const marker = () => getComputedStyle(actions[0]).getPropertyValue('--rc-button-primary');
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
    select('obsidian');
    void (window.buttons = () => ({...data, restored: !marker() && getComputedStyle(actions[0]).borderRadius === original}));
  `, 'window.buttons()');
  assert.deepEqual(buttons, {
    active: ['false','true','false','false'], distinct: true, noGlint: true,
    color: '#287769', stable: true, restored: true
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
    const scene = () => host.querySelector('.lock-scene').dataset.scene;
    if (scene() !== 'snowfall' || host.querySelector('.lock-arc')) throw new Error('Unexpected lock backdrop');
    // Advance the mock clock with the window minimized. Check actual landings, not elapsed time.
    gate.setWindowMinimized(true);
    const snow = gate.scene;
    const depth = () => snow.mass.reduce((sum, value) => sum + value, 0);
    const initialDepth = depth();
    for (let i = 0; i < 30; i++) gate.drawScene(.1);
    if (gate.sceneFrame || depth() <= initialDepth || Math.max(...snow.mass) > 1) {
      throw new Error('Snow must accumulate in a bounded layer and pause while minimized');
    }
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
    const layers = [...host.querySelectorAll('.lock-opaque canvas')];
    // StarTrails attaches its own WebGL surface beside the base 2D canvas.
    if (scene() !== 'star-trails' || host.querySelectorAll('.lock-arc').length !== 2 ||
        layers.length !== (gate.scene.uses2dCanvas ? 1 : 2) ||
        layers.some(layer => layer.dataset.scene !== 'star-trails') || snow.bank.width) {
      throw new Error('Theme change must dispose the snowfall and restore both arcs');
    }
    window.lockColors = {caption, thumb, caret, submit, reset, restored: style('.label-idle').color === original};
  `, 'window.lockColors');
  const pine = 'rgb(40, 119, 105)';
  assert.deepEqual(lock, {
    caption: 'rgb(37, 70, 83)', thumb: pine, caret: pine, submit: pine, reset: pine, restored: true
  });

  const forest = run('setting?tab=appearance', `
    const app = ng.getComponent(document.querySelector('app-root'));
    void app.theme.change({mode:'snow'});
    app.appGateRequired = true;
    app.vault.status = {...app.vault.status, initialized:true, unlocked:false};
    ng.applyChanges(app);
    const host = document.querySelector('vault-lock');
    const gate = ng.getComponent(host);
    gate.setWindowMinimized(true);
    const image = host.querySelector('img.lock-forest');
    image.addEventListener('load', async () => {
      await image.decode();
      for (let i = 0; i < 10 && !gate.scene.branches; i++) await new Promise(requestAnimationFrame);
      const layers = [...host.querySelectorAll('canvas.lock-forest')];
      const cover = layer => {
        const pixels = layer.getContext('2d').getImageData(0, 0, layer.width, layer.height).data;
        let total = 0;
        for (let i = 3; i < pixels.length; i += 4) total += pixels[i];
        return total;
      };
      const before = layers.map(cover);
      for (let i = 0; i < 50; i++) gate.drawScene(.1);
      const grew = layers.map((layer, i) => before[i] > 0 && cover(layer) > before[i] &&
        layer.offsetTop === image.offsetTop && layer.clientHeight === image.clientHeight);
      void app.theme.change({mode:'obsidian'});
      ng.applyChanges(app);
      window.forestCheck = {grew, cleared: !host.querySelector('.lock-forest')};
    }, {once:true});
  `, 'window.forestCheck');
  assert.deepEqual(forest, {grew:[true, true], cleared:true});

  // The outgoing glass must not reveal a solid white row, even for one frame.
  const selection = run('note', `
    const app = ng.getComponent(document.querySelector('app-root'));
    const list = ng.getComponent(document.querySelector('list-bar'));
    const row = id => document.getElementById('listBarDateItemId_' + id);
    const glass = el => el.querySelector('.note-selection-glass');
    const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
    const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
    app.zone.run(() => {
      void app.theme.change({mode:'snow'});
      list.noteService.noteList = [1, 2].map(i => ({
        id:9000+i, title:'笔记 ' + i, desc:'摘要', status:0, content:'正文',
        hash:'ada4f2b7-d9a6-4467-b533-b2200075441'+i, createDate:Date.now(), updateDate:Date.now(),
      }));
      ng.applyChanges(list);
    });
    (async () => {
      const a = row(9001), b = row(9002);
      const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
      a.click();
      await wait(280);
      b.click();
      let last = 1, faded = false;
      for (const start = performance.now(); performance.now() - start < 290;) {
        await frame();
        const opacity = glass(a) ? Number(getComputedStyle(glass(a)).opacity) : 0;
        if (opacity > last + .01) throw new Error('Outgoing glass flashed');
        if (getComputedStyle(a).backgroundColor === 'rgb(255, 255, 255)') throw new Error('White backing exposed');
        if (opacity > 0 && opacity < 1) faded = true;
        last = opacity;
      }
      if ((!reduced && !faded) || glass(a) || !glass(b)) throw new Error('Selection fade failed');
      const original = glass(b);
      a.click();
      await frame();
      await frame();
      const returning = glass(b);
      b.click();
      await frame();
      if (returning && glass(b) !== original) throw new Error('Duplicate glass on quick return');
      await wait(260);
      const settled = !glass(a) && b.querySelectorAll('.note-selection-glass').length === 1;
      for (const theme of app.theme.registry.themes.filter(t => t.scheme === 'dark' && t.chrome.noteListActiveGlass)) {
        void app.theme.change({mode:theme.id});
        ng.applyChanges(app);
        await frame();
        await frame();
        if (!glass(b) || glass(b).hasAttribute('data-lg-light')) throw new Error('Missing dark selection: ' + theme.id);
      }
      void app.theme.change({mode:'obsidian'});
      ng.applyChanges(app);
      window.selectionResult = settled && !document.querySelector('.note-selection-glass');
    })().catch(e => window.selectionResult = String(e));
    void 0;
  `, 'window.selectionResult', 2.5);
  assert.equal(selection, true);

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
      outline.getAnimations().forEach(animation => animation.finish());
      const style = getComputedStyle(outline);
      const ctx = document.createElement('canvas').getContext('2d');
      const rgb = color => {
        ctx.fillStyle = color;
        ctx.fillRect(0,0,1,1);
        return ctx.getImageData(0,0,1,1).data.slice(0,3).join(',');
      };
      ctx.clearRect(0,0,1,1);
      ctx.fillStyle = style.backgroundColor;
      ctx.fillRect(0,0,1,1);
      const [r,g,b,a] = ctx.getImageData(0,0,1,1).data;
      const badge = host.querySelector('.rc-blk-badge');
      if (intensity === 100 && rgb(style.borderTopColor) !== rgb(style.getPropertyValue('--blk-solid'))) {
        return 'light border lost the editor block color';
      }
      if (badge) {
        badge.getAnimations().forEach(animation => animation.finish());
        if (rgb(getComputedStyle(badge).backgroundColor) !== rgb(style.borderTopColor)) {
          return 'badge and frame colors differ';
        }
        const r = badge.getBoundingClientRect();
        const frame = outline.getBoundingClientRect();
        if (r.left !== frame.left || r.bottom !== frame.top ||
            getComputedStyle(badge).borderRadius !== '0px' || style.borderRadius !== '0px') {
          return 'badge and frame do not share a straight left edge and a flush seam';
        }
        if (outline.dataset.tone === 'text' &&
            (r.right > box.left || document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) !== badge)) {
          return 'paragraph badge overlaps text or is obstructed';
        }
      }
      return [outline.dataset.tone, a === 0 ? 'clear' : Math.min(r,g,b) > 220 ? 'light' : 'dark',
        style.borderTopWidth, style.boxShadow, !!badge];
    };
    const samples = [0,30,100].map(n => sample('h1', n));
    samples.push(sample('p',100), sample('blockquote',100), sample('.rc-pm-code-wrap',100));
    editor.clearHoverState();
    ng.applyChanges(editor);
    // A retained OnPush editor must update its own toolbar when the appearance changes.
    const app = ng.getComponent(document.querySelector('app-root'));
    for (const mode of ['obsidian','snow']) {
      void app.theme.change({mode});
      ng.applyChanges(app);
      const headers = [...document.querySelectorAll('.doc-meta-row')];
      if (!headers.length || headers.some(el =>
        Boolean(el.querySelector('.compact-updated')) !== app.theme.active.chrome.noteCompactMeta
      )) throw new Error('Stale editor metadata: ' + mode);
    }
    return {samples, cleared: !host.querySelector('.rc-blk-outline,.rc-blk-badge,.rc-blk-gutter')};
  })()`);
  for (const sectioned of [false, true]) {
    const hover = checkHover(sectioned);
    assert.equal(hover.cleared, true);
    assert.deepEqual(hover.samples, [
      ...Array(3).fill(['heading','light','2px','none',true]),
      ['text','light','2px','none',true],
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
    const registry = app.theme.registry;
    const dark = registry.resolve('system', true);
    app.theme.registry = new registry.constructor([...registry.themes, {
      ...dark, id: 'test-links', layouts: {...dark.layouts, auditDock: 'quiet-link'},
      chrome: {...dark.chrome, noteSidebarDailyLink: true, newsEmptyVariant: 'first-issue'},
    }]);
    select('test-links');
    const display = selector => getComputedStyle(document.querySelector(selector)).display;
    if (display('.quiet-audit-link') !== 'flex' || display('.daily-link') !== 'flex' ||
        display('.first-issue') !== 'flex' || display('.issue-art') !== 'none') {
      throw new Error('Note and news layout must work independently of Snow artwork');
    }
    select('snow');
    const hasIssue = display('.first-issue .issue-art') === 'block';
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
    // The top face should have the same pixels with or without another card
    // behind it. Its transparent corners must still show the lower card.
    const stack = document.createElement('canvas');
    stack.width = 300;
    stack.height = 200;
    const ctx = stack.getContext('2d');
    const interior = () => ctx.getImageData(62, 12, 128, 46).data;
    board.drawCard(ctx, regular, 48, 0);
    const alone = interior();
    ctx.clearRect(0, 0, stack.width, stack.height);
    board.drawCard(ctx, favorite, 0, 0);
    const corner = ctx.getImageData(53, 5, 1, 1).data[3];
    board.drawCard(ctx, regular, 48, 0);
    const stacked = interior();
    const occluded = alone.every((value, i) => value === stacked[i]) &&
      corner > 0 && ctx.getImageData(53, 5, 1, 1).data[3] === corner;
    // A dark-looking RGBA sample can still wash out over a bright illustration.
    // Composite the painted pane with the least favourable possible backdrop.
    const lum = rgb => {
      const [r,g,b] = Array.from(rgb, n => n / 255).map(n => n <= .04045 ? n / 12.92 : ((n + .055) / 1.055) ** 2.4);
      return .2126 * r + .7152 * g + .0722 * b;
    };
    const rgb = color => {
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, 1, 1);
      return ctx.getImageData(0, 0, 1, 1).data;
    };
    const contrast = (a, b) => (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
    board.hover = board.layout.cards.get(regular.item.id);
    board.syncLift();
    board.tintOpen = true;
    for (const skin of theme.registry.themes.filter(t => t.vaultCanvas.glassTone)) {
      change({mode:skin.id});
      const pane = board.glassFace(regular.height);
      const dark = skin.vaultCanvas.glassTone === 'dark';
      const ink = board.cardStyle;
      const lift = document.querySelector('vault-canvas .lift:not(.leaving)');
      const panel = getComputedStyle(document.querySelector('vault-canvas .tint-panel'));
      const expectedFace = getComputedStyle(document.documentElement).getPropertyValue('--rc-vault-face').trim();
      if (board.glass.backgroundColor !== expectedFace || board.cardFace(regular) !== expectedFace ||
          lum(rgb(getComputedStyle(lift).backgroundColor)) !== lum(rgb(expectedFace))) {
        throw new Error('Canvas and floating card surfaces disagree: ' + skin.id);
      }
      ctx.fillStyle = dark ? '#fff' : '#000';
      ctx.fillRect(0, 0, 240, regular.height);
      ctx.drawImage(pane, 0, 0, 240, regular.height);
      for (const [x,y] of [[46,24], [14,46], [220,regular.height-16]]) {
        const bg = lum(ctx.getImageData(x, y, 1, 1).data);
        for (const key of ['title','label','value','dim']) {
          const ratio = contrast(bg, lum(rgb(ink[key])));
          if (ratio < 4.5) throw new Error(skin.id + ' vault ' + key + ' contrast: ' + ratio);
        }
      }
      if (contrast(lum(rgb(ink.check)), lum(rgb(ink.checkInk))) < 3 ||
          contrast(lum(rgb(panel.color)), lum(rgb(panel.backgroundColor))) < 4.5) {
        throw new Error('Unreadable selection or tint control: ' + skin.id);
      }
    }
    board.hover = null;
    board.syncLift();
    change({mode:'obsidian'});
    const restored = board.cardColors === old.colors && !board.glassFace && !landscape() &&
      board.cardFace(favorite) === old.colors[favorite.palette];
    // Legacy preferences must restore the snow theme including its glass canvas.
    change({mode:'glacier'});
    window.verify = () => [
      glass, translucent, occluded, restored, !!board.glassFace && !!landscape(),
      board.cards.size, board.cards === old.cards, board.dotStrip !== old.strip,
      theme.preferences().mode === 'snow', board.k === old.zoom
    ];
    void 0;
  `, 'window.verify()');
  assert.deepEqual(vault, [true, true, true, true, true, 50, true, true, true, true]);
  const entry = run('vault', `
    const board = () => ng.getComponent(document.querySelector('vault-canvas'));
    const first = board();
    const change = prefs => { void first.theme.change(prefs); ng.applyChanges(first); };
    change({mode: 'snow'});
    const result = [];
    const waitFor = async predicate => {
      while (!predicate()) await new Promise(requestAnimationFrame);
    };
    const ready = () => document.querySelector('vault-canvas') && board().landscape?.scene.gpu;
    (async () => {
      // The GPU exists before the first draw has allocated a card buffer.
      await waitFor(() => ready() && first.landscape.length > 0 && first.landscape.revealed);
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
      // Repeated drawing while a different illustration decodes must not keep
      // replacing the in-flight request with another identical revision.
      const next = second.theme.registry.themes.find(t => t.vaultCanvas.sceneUrl && t.id !== 'snow');
      if (next) {
        void second.theme.change({mode:next.id});
        ng.applyChanges(second);
        const land = second.landscape;
        const revision = land.revision;
        for (let i = 0; i < 5; i++) land.begin(second.viewportWidth, second.viewportHeight, second.k, second.dpr);
        if (land.revision !== revision) result.push('duplicate illustration decode');
        // Fallback must hide the old surface even if the previous theme was cached.
        land.showFallback();
        if (wall.isConnected || !land.host.style.backgroundImage.includes(next.vaultCanvas.sceneUrl)) {
          result.push('stale fallback illustration');
        }
        void second.theme.change({mode:'snow'});
        ng.applyChanges(second);
        if (land.failed || land.host.style.backgroundImage || !land.scene.canvas.isConnected ||
            !land.scene.wall.isConnected || land.scene.canvas === canvas) result.push('lost glass surface');
      }
    })();
    window.entryResult = result;
    void 0;
  `, 'window.entryResult');
  assert.deepEqual(entry, [true, true, true, true, true, true, true, 0]);
  console.log('Appearance controls, mixed layouts, Snow buttons, lock screen, editor hover, navigation, first issue and vault canvas passed in WKWebView');
} finally {
  rmSync(dir, {recursive: true, force: true});
}
