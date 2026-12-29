#!/usr/bin/env node
/**
 * Real-WKWebView (Retina 2x) E2E, WCAG Contrast & 60fps Performance Verification Suite for Racoon Themes.
 *
 * Usage:
 *   node tests/e2e/test-theme-e2e.mjs --theme sakura --url http://127.0.0.1:4310 --out /tmp/theme-e2e/sakura
 *   node tests/e2e/test-theme-e2e.mjs --theme sakura --static-only
 */
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import {createRequire} from 'node:module';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import * as sass from 'sass';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const require = createRequire(import.meta.url);
require('ts-node').register({
  project: path.join(ROOT, 'tsconfig.app.json'),
  transpileOnly: true,
  compilerOptions: {module: 'CommonJS'},
});
const {themeRegistry} = require('../../src/app/share/theme/theme.registry.ts');

function arg(name, fallback = '') {
  const idx = process.argv.indexOf('--' + name);
  return idx >= 0 && idx + 1 < process.argv.length ? process.argv[idx + 1] : fallback;
}

const themeId = arg('theme');
const baseUrl = arg('url', 'http://127.0.0.1:4310').replace(/\/+$/, '');
const outDir = arg('out', path.join('/tmp/racoon-theme-e2e', themeId || 'unknown'));
const staticOnly = process.argv.includes('--static-only');
const webkitBin = arg('webkit', '/tmp/vault-bench-webkit');

if (!themeId) {
  console.error('Usage: node tests/e2e/test-theme-e2e.mjs --theme <id> [--url <base>] [--out <dir>] [--static-only]');
  process.exit(1);
}

const manifest = themeRegistry.themes.find(t => t.id === themeId);
assert.ok(manifest, `Theme "${themeId}" is not registered in THEME_MANIFESTS`);

console.log(`\n=== [${themeId}] (${manifest.label} / ${manifest.scheme}) Static & Asset Gate ===`);

const skinDir = path.join(ROOT, 'src/app/share/theme/skins', themeId);
const assetDir = path.join(ROOT, 'src/assets/themes', themeId);
const isCustomSkin = fs.existsSync(skinDir);

if (isCustomSkin) {
  for (const f of ['manifest.ts', 'index.scss', 'rail.scss']) {
    const full = path.join(skinDir, f);
    assert.ok(fs.existsSync(full), `Missing skin file: ${full}`);
  }

  // Compile SCSS independently to catch syntax / Sass errors early.
  sass.compile(path.join(skinDir, 'index.scss'), {loadPaths: [path.join(ROOT, 'src')]});
  sass.compile(path.join(skinDir, 'rail.scss'), {loadPaths: [path.join(ROOT, 'src')]});

  // Verify WKWebView compositor redlines.
  for (const f of ['index.scss', 'rail.scss']) {
    const text = fs.readFileSync(path.join(skinDir, f), 'utf8');
    assert.doesNotMatch(text, /animation-direction\s*:\s*reverse/i, `Forbidden animation-direction: reverse in ${f}`);
    assert.doesNotMatch(text, /isolation\s*:\s*isolate[\s\S]{0,200}z-index\s*:\s*-1/i, `Forbidden isolation + z-index:-1 in ${f}`);
  }

  // Verify bespoke artwork assets exist and stay lightweight.
  const drawn = manifest.chrome.lockScene === 'procedural';
  const expectedWebp = drawn ? [] : ['preview.webp', 'horizon.webp', 'first-issue.webp'];
  if (drawn) {
    assert.equal(manifest.chrome.lockForest, undefined);
    assert.equal(typeof manifest.chrome.lockMotion, 'function');
    for (const file of fs.readdirSync(assetDir, {recursive: true})) {
      const asset = path.join(assetDir, file);
      if (!fs.statSync(asset).isFile()) continue;
      assert.match(asset, /\.svg$/, 'Procedural themes only ship vector decorations');
      assert.doesNotMatch(fs.readFileSync(asset, 'utf8'), /<image\b|data:image\/|;base64,/i);
    }
  }
  for (const img of expectedWebp) {
    const full = path.join(assetDir, img);
    assert.ok(fs.existsSync(full), `Missing theme artwork: ${full}`);
    const bytes = fs.statSync(full).size;
    assert.ok(bytes > 3_000, `Artwork too small / corrupt (${bytes}B): ${full}`);
    assert.ok(bytes <= 550_000, `Artwork too heavy (${Math.round(bytes / 1024)}KB > 550KB): ${full}`);
    console.log(`  [asset] ${img}: ${Math.round(bytes / 1024)} KB OK`);
  }

  const svgPath = path.join(assetDir, 'vault-landscape.svg');
  assert.ok(fs.existsSync(svgPath), `Missing Vault landscape SVG: ${svgPath}`);
  const svgText = fs.readFileSync(svgPath, 'utf8');
  assert.match(svgText, /<svg\b/i, 'vault-landscape.svg must contain <svg>');
  assert.ok(svgText.includes('width="100%" height="100%"'), 'vault-landscape.svg must declare width="100%" height="100%"');
  assert.ok(Buffer.byteLength(svgText, 'utf8') <= 120_000, 'vault-landscape.svg should be <= 120KB');
  console.log(`  [asset] vault-landscape.svg: ${Math.round(Buffer.byteLength(svgText, 'utf8') / 1024)} KB OK`);

  // Ensure manifest references its own assets & Monaco theme.
  assert.ok(manifest.monaco, `Theme "${themeId}" must define a bespoke Monaco theme`);
  assert.equal(manifest.vaultCanvas.sceneUrl, `assets/themes/${themeId}/vault-landscape.svg`,
    `vaultCanvas.sceneUrl must point to assets/themes/${themeId}/vault-landscape.svg`);
  if (!drawn) {
    assert.equal(manifest.chrome.lockForest, `assets/themes/${themeId}/horizon.webp`,
      `chrome.lockForest must point to assets/themes/${themeId}/horizon.webp`);
  }
  assert.ok(Array.isArray(manifest.vaultCanvas.tints) && manifest.vaultCanvas.tints.length === 8,
    `vaultCanvas.tints must define 8 curated hex swatches`);
  console.log(`  [manifest] monaco=${manifest.monaco.name}, lockScene=${manifest.chrome.lockScene}, glassTone=${manifest.vaultCanvas.glassTone} OK`);
}

if (staticOnly) {
  console.log(`=== [${themeId}] Static gate PASSED ===`);
  process.exit(0);
}

assert.ok(fs.existsSync(webkitBin), `Missing WKWebView harness at ${webkitBin}`);
fs.mkdirSync(outDir, {recursive: true});

function runWebKit(opts) {
  const args = [
    '--url', opts.url,
    '--scale', '2', '--focus', '0', '--delay', '1',
    '--width', String(opts.width || 1380),
    '--height', String(opts.height || 900),
    '--items', String(opts.items || 400),
    '--ready', '!!window.ng && (' + opts.ready + ')',
    '--eval', opts.eval,
    '--wait', String(opts.wait ?? 1.0),
    '--probe', opts.probe,
    '--snapshot', opts.snapshot,
    '--capture', opts.capture,
    '--timeout', '60',
  ];
  if (opts.scroll) args.push('--scroll', opts.scroll);
  if (opts.pinch) args.push('--pinch', opts.pinch);
  const raw = execFileSync(webkitBin, args, {encoding: 'utf8', maxBuffer: 8 * 1024 * 1024});
  return raw;
}

function extractLastJson(output) {
  const idx = output.lastIndexOf('__PROBE_JSON__');
  if (idx < 0) throw new Error(`Missing __PROBE_JSON__ marker in WKWebView output:\n${output}`);
  const report = JSON.parse(output.slice(idx + '__PROBE_JSON__'.length).trim());
  assert.deepEqual(report.errors, [], 'Uncaught errors in WebKit: ' + report.errors);
  if ('frameCount' in report) {
    assert.ok(report.frameCount > 0,
      'No animation frame samples (visibility: ' + report.visibility + '). Run the benchmark with the window visible.');
  }
  return report;
}

const CONTRAST_HELPER = `
  function parseRgb(str) {
    const m = String(str || '').match(/rgba?\\((\\d+(?:\\.\\d+)?)[,\\s]+(\\d+(?:\\.\\d+)?)[,\\s]+(\\d+(?:\\.\\d+)?)/i);
    if (m) return [+m[1], +m[2], +m[3]];
    const h = String(str || '').trim().match(/^#([0-9a-f]{6})$/i);
    if (h) {
      const n = parseInt(h[1], 16);
      return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    }
    return null;
  }
  function resolveColor(val) {
    const el = document.createElement('span');
    el.style.color = val;
    document.body.appendChild(el);
    const out = getComputedStyle(el).color;
    el.remove();
    return parseRgb(out);
  }
  function lum(rgb) {
    return rgb.map(v => {
      const s = v / 255;
      return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    }).reduce((a, c, i) => a + c * [0.2126, 0.7152, 0.0722][i], 0);
  }
  function contrast(fg, bg) {
    if (!fg || !bg) return 0;
    const l1 = lum(fg), l2 = lum(bg);
    return Number(((Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)).toFixed(2));
  }
`;

const SWITCH_THEME_JS = `
  document.documentElement.classList.remove('rc-window-inactive');
  window.__themeErrors = [];
  window.addEventListener('error', (e) => window.__themeErrors.push(String(e.message || e)));
  window.addEventListener('unhandledrejection', (e) => window.__themeErrors.push(String(e.reason || e)));
  const appEl = document.querySelector('app-root');
  const app = ng.getComponent(appEl);
  const t0 = performance.now();
  app.zone.run(() => {
    void app.theme.change({mode: ${JSON.stringify(themeId)}});
    ng.applyChanges(appEl);
  });
  window.__switchMs = Number((performance.now() - t0).toFixed(2));
`;

// 1. Appearance Settings + WCAG contrast + Theme Switch Latency
console.log(`  [1/5] Appearance Gallery + WCAG Contrast + Switch Latency...`);
const appRaw = runWebKit({
  url: `${baseUrl}/#/setting?tab=appearance`,
  ready: `Boolean(document.querySelector('appearance-setting'))`,
  eval: `(() => {
    ${SWITCH_THEME_JS}
    // Gallery canvases paint lazily when their row is close to the viewport.
    document.querySelector('appearance-setting .choice[aria-pressed="true"]')?.scrollIntoView({block:'center'});
    return 'ok';
  })()`,
  wait: manifest.chrome.lockScene === 'procedural' ? 1.6 : 0.9,
  probe: `(() => {
    ${CONTRAST_HELPER}
    const cs = getComputedStyle(document.documentElement);
    const bgApp = resolveColor(cs.getPropertyValue('--rc-bg-app'));
    const bgPanel = resolveColor(cs.getPropertyValue('--rc-bg-panel'));
    const bgSidebar = resolveColor(cs.getPropertyValue('--rc-bg-sidebar'));
    const ink = resolveColor(cs.getPropertyValue('--rc-text-primary'));
    const muted = resolveColor(cs.getPropertyValue('--rc-text-secondary'));
    const accent = resolveColor(cs.getPropertyValue('--rc-accent'));
    const choice = document.querySelector('appearance-setting .choice[aria-pressed="true"]');
    const preview = choice?.querySelector('canvas');
    const previewPainted = preview && preview.getContext('2d').getImageData(preview.width/2, preview.height/2, 1, 1).data[3] > 0;
    const brokenImgs = Array.from(document.querySelectorAll('img')).filter(i => i.complete && i.naturalWidth === 0).map(i => i.src);
    return '__PROBE_JSON__' + JSON.stringify({
      theme: document.documentElement.dataset.theme,
      scheme: document.documentElement.dataset.scheme,
      pressed: choice?.getAttribute('data-mode'),
      previewPainted,
      switchMs: window.__switchMs,
      contrastInkOnPanel: contrast(ink, bgPanel),
      contrastInkOnApp: contrast(ink, bgApp),
      contrastInkOnSidebar: contrast(ink, bgSidebar),
      contrastMutedOnPanel: contrast(muted, bgPanel),
      contrastAccentOnPanel: contrast(accent, bgPanel),
      brokenImgs,
      errors: window.__themeErrors || [],
    });
  })()`,
  snapshot: path.join(outDir, 'snap-appearance.png'),
  capture: path.join(outDir, '01-appearance.png'),
});
const appReport = extractLastJson(appRaw);
assert.equal(appReport.theme, themeId);
assert.equal(appReport.scheme, manifest.scheme);
assert.equal(appReport.pressed, themeId);
if (manifest.chrome.lockScene === 'procedural') {
  assert.equal(appReport.previewPainted, true, 'The selected theme preview must have rendered its scene');
}
assert.equal(appReport.brokenImgs.length, 0, `Broken images in Appearance: ${appReport.brokenImgs}`);
assert.ok(appReport.contrastInkOnPanel >= 7.0, `Ink-on-panel contrast too low: ${appReport.contrastInkOnPanel}`);
assert.ok(appReport.contrastInkOnApp >= 5.5, `Ink-on-app contrast too low: ${appReport.contrastInkOnApp}`);
assert.ok(appReport.contrastInkOnSidebar >= 5.0, `Ink-on-sidebar contrast too low: ${appReport.contrastInkOnSidebar}`);
assert.ok(appReport.contrastMutedOnPanel >= 3.8, `Muted-on-panel contrast too low: ${appReport.contrastMutedOnPanel}`);
assert.ok(appReport.switchMs < 120, `Theme switch too slow: ${appReport.switchMs}ms`);
console.log(`    OK: switch=${appReport.switchMs}ms, contrast(ink/panel)=${appReport.contrastInkOnPanel}:1, contrast(muted/panel)=${appReport.contrastMutedOnPanel}:1`);

// 2. Notes + Racoon Daily (with realistic stories) + First-Issue Raccoon check
console.log(`  [2/5] Notes + Racoon Daily (broadsheet + sidebar + rail)...`);
const noteRaw = runWebKit({
  url: `${baseUrl}/#/note`,
  ready: `Boolean(document.querySelector('racoon-news-desk'))`,
  eval: `(() => {
    ${SWITCH_THEME_JS}
    const deskEl = document.querySelector('racoon-news-desk');
    const desk = ng.getComponent(deskEl);
    const now = Date.now();
    const mock = [
      { id: 't1', seq: 3, agent_id: 'a1', agent_name: 'Antigravity', title: 'Apple 展示新一代光学玻璃桌面交互设计语言', desc: '强调低对比噪点下的清晰文字层次、微折射切面与 60fps 硬件合成。', content_md: '正文详情示例，用来检验报刊纸面、标题层级与正文字重在当前主题下的阅读质感。', url: '', source: 'Design Weekly', tags: ['设计'], cover_url: '', cover_media_id: '', cover_ai: false, cover_local_key: '', cover_status: 'none', published_at: now - 3600000, created_at: now, is_read: false, is_saved_note: false, is_dismissed: false },
      { id: 't2', seq: 2, agent_id: 'a2', agent_name: 'ChatGpt-Dot', title: 'Rust WebGL2 渲染管线在桌面端实现零卡顿缩放', desc: '通过离屏瓦片缓存与合成器分离，十万级节点依然稳居 60fps 以上。', content_md: '正文详情示例，检验三栏瀑布流与竖向分栏线的对比度与呼吸感。', url: '', source: 'Systems Journal', tags: ['工程'], cover_url: '', cover_media_id: '', cover_ai: false, cover_local_key: '', cover_status: 'none', published_at: now - 7200000, created_at: now, is_read: false, is_saved_note: false, is_dismissed: false },
      { id: 't3', seq: 1, agent_id: 'a3', agent_name: 'AI 新闻助手', title: '本地优先加密工作台成为创作者新趋势', desc: '数据留在本机 SQLite 与端到端加密同步，兼顾隐私与离线可用性。', content_md: '正文详情示例，检验多栏排版下的行距、摘要盒与悬停操作条。', url: '', source: 'Tech Review', tags: ['效率'], cover_url: '', cover_media_id: '', cover_ai: false, cover_local_key: '', cover_status: 'none', published_at: now - 10800000, created_at: now, is_read: false, is_saved_note: false, is_dismissed: false },
    ];
    desk.waterfallReady = true;
    desk.deskLoading = false;
    desk.newsService.items$.next(mock);
    desk.newsService.totalCount$.next(mock.length);
    desk.newsService.unreadCount$.next(mock.length);
    ng.applyChanges(deskEl);
    return 'ok';
  })()`,
  wait: 0.9,
  probe: `(() => {
    const cards = document.querySelectorAll('racoon-times-waterfall .news-item').length;
    const railRect = document.querySelector('nav.module-bar')?.getBoundingClientRect();
    const brokenImgs = Array.from(document.querySelectorAll('img')).filter(i => i.complete && i.naturalWidth === 0).map(i => i.src);
    return '__PROBE_JSON__' + JSON.stringify({
      theme: document.documentElement.dataset.theme,
      cards,
      railWidth: Math.round(railRect?.width || 0),
      brokenImgs,
      errors: window.__themeErrors || [],
    });
  })()`,
  snapshot: path.join(outDir, 'snap-note-daily.png'),
  capture: path.join(outDir, '02-note-daily.png'),
});
const noteReport = extractLastJson(noteRaw);
assert.equal(noteReport.cards, 3);
assert.ok(noteReport.railWidth > 0 && noteReport.railWidth <= 100, 'Unexpected main navigation width');
assert.equal(noteReport.brokenImgs.length, 0);
console.log(`    OK: cards=${noteReport.cards}, rail=${noteReport.railWidth}px`);

// 3. Vault Lock Screen + Real 60fps Animation Frame Rate Measurement
console.log(`  [3/5] Vault Lock Screen + 60fps Scene Benchmark...`);
const lockRaw = runWebKit({
  url: `${baseUrl}/#/vault`,
  ready: `Boolean(document.querySelector('vault'))`,
  eval: `(() => {
    ${SWITCH_THEME_JS}
    const vaultEl = document.querySelector('vault');
    const vaultComp = ng.getComponent(vaultEl);
    vaultComp.vault.desktopGate = false;
    vaultComp.vault.status = {
      ...(vaultComp.vault.status || {}),
      initialized: true,
      unlocked: false,
      has_recovery: true,
      auto_lock_secs: 300,
      clipboard_clear_secs: 30,
      retry_after_secs: 0,
    };
    ng.applyChanges(vaultEl);
    window.__lockFrames = [];
    let prev = performance.now();
    function tick(now) {
      if (${manifest.chrome.lockScene === 'procedural'} && !document.querySelector('vault-lock .motion-surface')) {
        prev = now;
        requestAnimationFrame(tick);
        return;
      }
      window.__lockFrames.push(now - prev);
      prev = now;
      if (window.__lockFrames.length < 70) requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
    return 'ok';
  })()`,
  wait: manifest.chrome.lockScene === 'procedural' ? 3.5 : 1.5,
  probe: `(() => {
    const frames = (window.__lockFrames || []).slice(5);
    const avgMs = frames.length ? frames.reduce((a, b) => a + b, 0) / frames.length : 999;
    const sorted = frames.slice().sort((a, b) => a - b);
    const p95Ms = sorted.length ? sorted[Math.floor(sorted.length * 0.95)] : 999;
    const fps = avgMs > 0 ? Number((1000 / avgMs).toFixed(1)) : 0;
    const lockEl = document.querySelector('vault-lock');
    const forestImg = lockEl?.querySelector('img.lock-forest');
    const canvas = lockEl?.querySelector('canvas.lock-scene');
    const plate = lockEl?.querySelector('.motion-background');
    const surface = lockEl?.querySelector('canvas.motion-surface');
    const gl = surface?.getContext('webgl2');
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    // Worker ImageBitmaps can have straight alpha in WebKit. In that case
    // the translucent horizon turns white and the penumbra becomes a red disk.
    const samples = [];
    if (surface?.dataset.scene === 'procedural') {
      const gate = ng.getComponent(lockEl);
      gate.drawScene(0);
      const cells = document.createElement('canvas');
      cells.width = 96;
      cells.height = 60;
      const c = cells.getContext('2d');
      c.drawImage(surface, 0, 0, 96, 60);
      for (const [x,y] of [[32,7], [33,9], [32,11], [49,43], [54,43], [56,43]]) {
        samples.push([...c.getImageData(x,y,1,1).data].slice(0,3));
      }
    }
    return '__PROBE_JSON__' + JSON.stringify({
      hasLock: Boolean(lockEl),
      samples,
      reduced,
      plate: plate?.getAttribute('src') || '',
      surface: surface ? [gl?.isContextLost(), gl?.getError(), surface.width, surface.height] : null,
      animating: !!ng.getComponent(lockEl)?.sceneFrame,
      moving: Boolean(ng.getComponent(lockEl)?.scene?.seconds > 0 && canvas && getComputedStyle(canvas).opacity === '1'),
      sceneAttr: canvas?.getAttribute('data-scene') || '',
      forestLoaded: forestImg ? (forestImg.complete && forestImg.naturalWidth > 0) : null,
      forestWidth: forestImg?.naturalWidth || 0,
      visibility: document.visibilityState,
      frameCount: frames.length,
      avgMs: Number(avgMs.toFixed(2)),
      p95Ms: Number(p95Ms.toFixed(2)),
      fps,
      errors: window.__themeErrors || [],
    });
  })()`,
  snapshot: path.join(outDir, 'snap-lock.png'),
  capture: path.join(outDir, '03-lock.png'),
});
const lockReport = extractLastJson(lockRaw);
assert.equal(lockReport.hasLock, true, 'Lock screen failed to mount');
assert.equal(lockReport.sceneAttr, manifest.chrome.lockScene);
if (manifest.chrome.lockScene === 'procedural') {
  assert.equal(lockReport.plate, '');
  assert.equal(lockReport.forestLoaded, null);
  assert.ok(lockReport.surface, 'Procedural scenery failed to draw');
  const [lost, error, w, h] = lockReport.surface;
  assert.ok(w > 0 && h > 0 && lost !== true && !error, 'Invalid procedural surface');
  assert.equal(lockReport.animating, !lockReport.reduced);
  assert.equal(lockReport.moving, !lockReport.reduced);
  if (themeId === 'eva') {
    const sky = lockReport.samples.slice(3);
    assert.ok(sky.filter(([r,g,b]) => b > r + 22 && b > 140 && g > r).length >= 2,
      'Expected blue haze above the sea, got ' + JSON.stringify(sky));
  }
  if (themeId === 'eclipse') {
    const penumbra = lockReport.samples.slice(0,3);
    assert.ok(penumbra.filter(([r,g]) => r > g + 10 && r < 125).length >= 2,
      'Expected dark sky outside the rim, got ' + JSON.stringify(penumbra));
  }
}
if (manifest.chrome.lockScene === 'illustration') {
  if (lockReport.reduced) {
    assert.equal(lockReport.plate, '');
    assert.equal(lockReport.surface, null);
    assert.equal(lockReport.moving, false);
  } else {
    if (lockReport.surface) {
      const [lost, error, w, h] = lockReport.surface;
      assert.equal(lost, false);
      assert.equal(error, 0);
      assert.ok(w > 0 && h > 0, 'Empty WebGL illustration');
    } else {
      assert.ok(lockReport.plate.startsWith('assets/themes/' + themeId + '/motion/'), 'Incorrect motion backdrop');
    }
    assert.ok(lockReport.moving, 'Illustration failed to advance');
  }
}
if (manifest.chrome.lockForest) {
  assert.equal(lockReport.forestLoaded, true, `Lock forest image failed to load for ${themeId}`);
}
assert.ok(lockReport.fps >= 50, `Lock screen FPS too low: ${lockReport.fps} fps (avg ${lockReport.avgMs}ms, p95 ${lockReport.p95Ms}ms)`);
console.log(`    OK: scene=${lockReport.sceneAttr}, forest=${lockReport.forestWidth}px, fps=${lockReport.fps} (avg=${lockReport.avgMs}ms, p95=${lockReport.p95Ms}ms)`);

// 4. Vault Unlocked WebGL2 Glass Canvas + Pan/Zoom FPS Benchmark
console.log(`  [4/5] Vault WebGL2 Glass Canvas + Scroll/Pan 60fps Benchmark...`);
const vaultRaw = runWebKit({
  url: `${baseUrl}/#/vault`,
  items: 2000,
  ready: `Boolean(document.querySelector('vault-canvas canvas'))`,
  eval: `(() => {
    ${SWITCH_THEME_JS}
    window.__vaultFrames = [];
    let prev = performance.now();
    function tick(now) {
      window.__vaultFrames.push(now - prev);
      prev = now;
      if (window.__vaultFrames.length < 70) requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
    return 'ok';
  })()`,
  scroll: '0,-24,45,700,450',
  wait: 1.4,
  probe: `(() => {
    const frames = (window.__vaultFrames || []).slice(5);
    const avgMs = frames.length ? frames.reduce((a, b) => a + b, 0) / frames.length : 999;
    const sorted = frames.slice().sort((a, b) => a - b);
    const p95Ms = sorted.length ? sorted[Math.floor(sorted.length * 0.95)] : 999;
    const fps = avgMs > 0 ? Number((1000 / avgMs).toFixed(1)) : 0;
    const land = document.querySelector('vault-snow-landscape');
    const component = land && ng.getComponent(land);
    const landVisible = Boolean(land && getComputedStyle(land).visibility !== 'hidden' &&
      component.scene.gpu && component.scene.sceneUrl === component.activeUrl && !component.failed);
    return '__PROBE_JSON__' + JSON.stringify({
      hasLandscape: Boolean(land),
      landVisible,
      canvasCount: document.querySelectorAll('vault-canvas canvas').length,
      visibility: document.visibilityState,
      frameCount: frames.length,
      avgMs: Number(avgMs.toFixed(2)),
      p95Ms: Number(p95Ms.toFixed(2)),
      fps,
      errors: window.__themeErrors || [],
    });
  })()`,
  snapshot: path.join(outDir, 'snap-vault.png'),
  capture: path.join(outDir, '04-vault.png'),
});
const vaultReport = extractLastJson(vaultRaw);
if (manifest.vaultCanvas.mode === 'snow-glass') {
  assert.equal(vaultReport.hasLandscape, true, 'Missing vault-snow-landscape');
  assert.equal(vaultReport.landVisible, true, 'vault-snow-landscape stayed hidden');
}
assert.ok(vaultReport.fps >= 50, `Vault scroll FPS too low: ${vaultReport.fps} fps (avg ${vaultReport.avgMs}ms, p95 ${vaultReport.p95Ms}ms)`);
console.log(`    OK: landscape=${vaultReport.landVisible}, fps=${vaultReport.fps} (avg=${vaultReport.avgMs}ms, p95=${vaultReport.p95Ms}ms)`);

// 5. Transform (Monaco Theme) + Whiteboard + Bookmarks check
console.log(`  [5/5] Whiteboard + Bookmarks + Transform...`);
const wbRaw = runWebKit({
  url: `${baseUrl}/#/whiteboard`,
  ready: `Boolean(document.querySelector('app-whiteboard'))`,
  eval: `(() => { ${SWITCH_THEME_JS} return 'ok'; })()`,
  wait: 0.7,
  probe: `(() => '__PROBE_JSON__' + JSON.stringify({
    hasWb: Boolean(document.querySelector('app-whiteboard')),
    errors: window.__themeErrors || [],
  }))()`,
  snapshot: path.join(outDir, 'snap-whiteboard.png'),
  capture: path.join(outDir, '05-whiteboard.png'),
});
const wbReport = extractLastJson(wbRaw);
assert.equal(wbReport.hasWb, true);

const bmRaw = runWebKit({
  url: `${baseUrl}/#/bookmark`,
  ready: `Boolean(document.querySelector('app-bookmark'))`,
  eval: `(() => { ${SWITCH_THEME_JS} return 'ok'; })()`,
  wait: 0.7,
  probe: `(() => '__PROBE_JSON__' + JSON.stringify({
    hasBm: Boolean(document.querySelector('app-bookmark')),
    boardLoaded: !!ng.getComponent(document.querySelector('app-bookmark')).service.loaded,
    errors: window.__themeErrors || [],
  }))()`,
  snapshot: path.join(outDir, 'snap-bookmark.png'),
  capture: path.join(outDir, '06-bookmark.png'),
});
const bmReport = extractLastJson(bmRaw);
assert.equal(bmReport.hasBm, true);
assert.equal(bmReport.boardLoaded, true);

const tfRaw = runWebKit({
  url: `${baseUrl}/#/transform`,
  ready: `Boolean(document.querySelector('.module-transform-page-container'))`,
  eval: `(() => { ${SWITCH_THEME_JS} return 'ok'; })()`,
  wait: 0.9,
  probe: `(() => '__PROBE_JSON__' + JSON.stringify({
    hasTf: Boolean(document.querySelector('.module-transform-page-container')),
    errors: window.__themeErrors || [],
  }))()`,
  snapshot: path.join(outDir, 'snap-transform.png'),
  capture: path.join(outDir, '07-transform.png'),
});
const tfReport = extractLastJson(tfRaw);
assert.equal(tfReport.hasTf, true);

// Clean up intermediate software snapshots, keep high-DPI WindowServer captures
for (const name of fs.readdirSync(outDir)) {
  if (name.startsWith('snap-')) fs.unlinkSync(path.join(outDir, name));
}

const summary = {
  theme: themeId,
  label: manifest.label,
  scheme: manifest.scheme,
  appearance: appReport,
  noteDaily: noteReport,
  lock: lockReport,
  vault: vaultReport,
  whiteboard: wbReport,
  bookmark: bmReport,
  transform: tfReport,
};
fs.writeFileSync(path.join(outDir, 'report.json'), JSON.stringify(summary, null, 2));
console.log(`=== [${themeId}] ALL E2E & PERF GATES PASSED -> ${outDir} ===\n`);
