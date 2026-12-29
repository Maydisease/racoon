#!/usr/bin/env node
// Exercise the actual registry, compiled styles and first paint. No desktop or database required.
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import vm from 'node:vm';
import * as sass from 'sass';
import postcss from 'postcss';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const require = createRequire(import.meta.url);
require('ts-node').register({
  project: path.join(ROOT, 'tsconfig.app.json'), transpileOnly: true, compilerOptions: {module: 'CommonJS'},
});
const {ThemeRegistry, THEME_MANIFESTS, themeAttributes} = require('../../src/app/share/theme/theme.registry.ts');
const {renderThemeIndex} = require('../../build/theme-index.ts');
const {LOCALE_DICTS} = require('../../src/app/share/i18n/locales/index.ts');
const ids = THEME_MANIFESTS.map(t => t.id).join('|');
const themeComparison = new RegExp(`(?:===|!==)\\s*['"](?:${ids})['"]|['"](?:${ids})['"]\\s*(?:===|!==)`);

function walk(dir, exts, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full, exts, out);
    } else if (exts.some((ext) => entry.name.endsWith(ext))) {
      out.push(full);
    }
  }
  return out;
}

const rel = (p) => path.relative(ROOT, p);

// 1 & 2: Business code must consume ThemeManifest capabilities, never concrete skin IDs or raw mode checks.
const businessRoots = [
  path.join(ROOT, 'src/app/modules'),
  path.join(ROOT, 'src/app/share/services'),
  path.join(ROOT, 'src/app/share/components'),
];
const businessFiles = [
  path.join(ROOT, 'src/app/app.component.ts'),
  path.join(ROOT, 'src/app/app.component.html'),
  ...businessRoots.flatMap((d) => walk(d, ['.ts', '.html'])),
];

const skinIdViolations = [];
const rawModeViolations = [];

for (const file of businessFiles) {
  const r = rel(file);

  const lines = fs.readFileSync(file, 'utf8').split('\n');
  lines.forEach((line, idx) => {
    if (themeComparison.test(line)) {
      skinIdViolations.push(`${r}:${idx + 1}: ${line.trim()}`);
    }
    if (!r.startsWith('src/app/modules/setting/appearance/') && /preferences\(\)\.mode\s*(?:===|!==)/.test(line)) {
      rawModeViolations.push(`${r}:${idx + 1}: ${line.trim()}`);
    }
  });
}

assert.deepEqual(
  skinIdViolations,
  [],
  `Invariant 1 failed — hardcoded concrete theme IDs found in business code:\n${skinIdViolations.join('\n')}`,
);
console.log('[1] Zero concrete theme ID checks in business modules: OK');

assert.deepEqual(
  rawModeViolations,
  [],
  `Invariant 2 failed — raw preferences().mode checks break System Light mode:\n${rawModeViolations.join('\n')}`,
);
console.log('[2] Zero raw preferences().mode checks in business modules: OK');

// 3 & 4: WKWebView compositor redlines inside theme stylesheets.
const themeScssFiles = walk(path.join(ROOT, 'src/app/share/theme'), ['.scss']);
const reverseViolations = [];
const negZViolations = [];
for (const file of themeScssFiles) {
  const r = rel(file);
  const text = fs.readFileSync(file, 'utf8');
  if (/animation-direction\s*:\s*reverse/i.test(text)) {
    reverseViolations.push(r);
  }
  if (/isolation\s*:\s*isolate[\s\S]{0,200}z-index\s*:\s*-1/i.test(text)) {
    negZViolations.push(r);
  }
}
assert.deepEqual(reverseViolations, [], `Invariant 3 failed — animation-direction: reverse in ${reverseViolations}`);
console.log('[3] Zero animation-direction: reverse in theme SCSS: OK');
assert.deepEqual(negZViolations, [], `Invariant 4 failed — isolation + negative z-index in ${negZViolations}`);
console.log('[4] Zero isolation + negative z-index glass redlines in theme SCSS: OK');

// Execute the same TS registration and first-paint transform as Angular.
const registry = new ThemeRegistry(THEME_MANIFESTS);
for (const theme of registry.themes) {
  assert.ok(['light', 'dark'].includes(theme.scheme));
  assert.ok(['liquid-glass', 'comic-paper', 'minimal'].includes(theme.controlStyle));
  assert.ok(['line', 'snow-comic'].includes(theme.iconPack));
  assert.ok(['sidebar-tree', 'top-tabs'].includes(theme.layouts.settingsNav));
  assert.ok(['flat', 'snow-glass'].includes(theme.vaultCanvas.mode));
  assert.ok(['star-trails', 'snowfall', 'petals', 'illustration', 'procedural'].includes(theme.chrome.lockScene));
  assert.equal(typeof theme.chrome.lockMotion === 'function',
    ['illustration', 'procedural'].includes(theme.chrome.lockScene), theme.id);
  assert.equal(registry.resolve(theme.id, false), theme);
  assert.equal(registry.resolve(theme.id, true), theme);
  assert.ok(Object.values(LOCALE_DICTS).every(dict => dict[theme.labelKey]?.trim()), theme.labelKey);
}
const dark = registry.resolve('system', true);
const light = registry.resolve('system', false);
assert.equal(light.chrome.lockScene, 'snowfall');
assert.equal(dark.chrome.lockScene, 'star-trails');
const fixture = {...dark, id: 'test-ink', layouts: {...dark.layouts, settingsNav: 'sidebar-tree'}, windowBg: '#202838'};
const withFixture = new ThemeRegistry([...registry.themes, fixture]);
assert.equal(withFixture.choices.at(-2).previews[0], fixture);
assert.deepEqual(withFixture.choices.at(-1).previews, [light, dark]);
assert.equal(registry.resolve(fixture.id, false), dark);
for (const id of ['system', 'glacier', light.id, 'a'.repeat(33), 'Upper', '-invalid']) {
  assert.throws(() => new ThemeRegistry([...registry.themes, {...fixture, id}]), /theme id/);
}
assert.throws(() => new ThemeRegistry([...registry.themes, {...fixture, windowBg: '#fff'}]), /background/);
const html = renderThemeIndex(fs.readFileSync(path.join(ROOT, 'src/index.html'), 'utf8'), withFixture);
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
for (const prefersDark of [true, false]) {
  for (const mode of [...withFixture.themes.map(t => t.id), 'system', ' Glacier ', 'unknown', 'constructor', null, 1, undefined]) {
    const expected = withFixture.resolve(mode, prefersDark);
    const root = {dataset: {}, style: {}};
    vm.runInNewContext(script, {
      document: {documentElement: root}, navigator: {language: 'en'}, window: {},
      localStorage: {getItem: key => key === 'racoon.appearance.v1'
        ? mode === undefined ? 'invalid json' : JSON.stringify({mode}) : null},
      matchMedia: () => ({matches: prefersDark}),
    });
    assert.deepEqual(root.dataset, {...themeAttributes(expected), locale: 'en'}, String(mode));
    assert.equal(root.style.backgroundColor, expected.windowBg);
    assert.equal(root.lang, 'en');
  }
}
console.log('[5] Registered themes, third theme, first paint, defaults, aliases and malformed cache: OK');

// 6: Rust appearance controller must stay skin-agnostic (no hardcoded enum Mode).
const rustAppearance = fs.readFileSync(path.join(ROOT, 'src-tauri/src/controller/appearance.rs'), 'utf8');
assert.doesNotMatch(rustAppearance, /\benum\s+Mode\b/, 'Invariant 6 failed — Rust appearance.rs must not hardcode enum Mode');
assert.match(rustAppearance, /resolved_bg_hex/, 'Rust appearance.rs must support dynamic resolved_bg_hex');
assert.match(rustAppearance, /window\.windows\(\)/, 'Rust appearance.rs must broadcast appearance updates to all secondary windows');
console.log('[6] Rust appearance.rs skin-agnostic & multi-window broadcast check: OK');

// No private theme selectors or variables outside the theme directory.
const businessScssFiles = walk(path.join(ROOT, 'src'), ['.scss'])
  .filter(file => !rel(file).startsWith('src/app/share/theme/'));
const privateToken = new RegExp(`--(?:${ids})-`);
const businessScssViolations = [];
for (const file of businessScssFiles) {
  const r = rel(file);
  const lines = fs.readFileSync(file, 'utf8').split('\n');
  lines.forEach((line, idx) => {
    if (/\[data-(?:theme|preview)\s*=/.test(line) || privateToken.test(line)) {
      businessScssViolations.push(`${r}:${idx + 1}: ${line.trim()}`);
    }
  });
}
assert.deepEqual(
  businessScssViolations,
  [],
  `Invariant 7 failed — hardcoded [data-theme] selector in business SCSS (use [data-scheme] or [data-control]):\n${businessScssViolations.join('\n')}`,
);
console.log('[7] Zero hardcoded [data-theme] selectors in business SCSS: OK');

// Check required tokens on each palette separately. A missing light value would inherit dark.
const css = sass.compile(path.join(ROOT, 'src/app/share/theme/_themes.scss')).css;
const palettes = postcss.parse(css);
const required = [
  'bg-app', 'bg-sidebar', 'bg-panel', 'text-primary', 'text-secondary', 'accent', 'border',
  'surface', 'hover', 'selected', 'focus-ring', 'pressed', 'disabled', 'match-ink', 'match-bg',
  'preview', 'choice-face', 'choice-hover', 'choice-selected', 'choice-border', 'panel-border',
  'tree-ink', 'tree-muted', 'tree-hover', 'tree-selected', 'tree-selected-ink', 'tree-focus',
  'tree-outline', 'sidebar-field', 'sidebar-field-focus', 'canvas', 'dot', 'wb-dot', 'wb-dot-far',
];
for (const scheme of ['dark', 'light']) {
  const palette = palettes.nodes.find(node => node.selector?.replace(/["']/g, '').includes(`[data-preview-scheme=${scheme}]`));
  assert.ok(palette, scheme);
  const tokens = new Map(palette.nodes.map(d => [d.prop, d.value]));
  for (const key of required) assert.ok(tokens.get('--rc-' + key)?.trim(), scheme + ' missing ' + key);
  assert.equal(tokens.get('color-scheme'), scheme);
  assert.equal(tokens.get('--rc-bg-app'), registry.resolve('system', scheme === 'dark').windowBg);
}
console.log('[8] Dark and light interaction tokens, previews and backgrounds: OK');

// Skins share one stylesheet. Check each expanded selector, including the last
// selector in a comma-separated list, before a stray rule can affect other skins.
const skins = path.join(ROOT, 'src/app/share/theme/skins');
const mainStyles = fs.readFileSync(path.join(ROOT, 'src/styles.scss'), 'utf8');
const shellStyles = fs.readFileSync(path.join(ROOT, 'src/app/app.component.scss'), 'utf8');
const editorNames = new Set();
for (const name of fs.readdirSync(skins)) {
  if (!fs.existsSync(path.join(skins, name, 'manifest.ts'))) continue;
  assert.ok(registry.themes.some(t => t.id === name), 'Unregistered skin: ' + name);
}
for (const theme of registry.themes) {
  const dir = path.join(skins, theme.id);
  if (!fs.existsSync(dir)) continue;
  // A palette can compile by itself while the application still renders the
  // fallback rail, or another skin's cached Monaco colors.
  assert.ok(mainStyles.includes('skins/' + theme.id + '/index'), theme.id + ' missing global styles');
  assert.ok(shellStyles.includes('skins/' + theme.id + '/rail'), theme.id + ' missing navigation styles');
  assert.equal(LOCALE_DICTS['zh-CN'][theme.labelKey], theme.label);
  assert.ok(theme.monaco?.name && !editorNames.has(theme.monaco.name), theme.id + ' editor palette');
  editorNames.add(theme.monaco.name);
  for (const asset of [theme.chrome.lockForest, theme.vaultCanvas.sceneUrl].filter(Boolean)) {
    assert.ok(fs.existsSync(path.join(ROOT, 'src', asset)), theme.id + ' missing ' + asset);
  }
  if (theme.chrome.lockScene === 'procedural') {
    assert.equal(theme.chrome.lockForest, undefined, theme.id + ' must draw its still frame too');
    const source = fs.readFileSync(path.join(dir, 'motion.ts'), 'utf8');
    assert.match(source, /export const motion\b/, theme.id + ' missing scene');
    for (const file of walk(dir, ['.ts', '.scss', '.glsl'])) {
      assert.doesNotMatch(fs.readFileSync(file, 'utf8'),
        /\.(?:png|jpe?g|avif|webp|gif)\b|data:image\/[^;,]+;base64|new Image\(/i,
        rel(file) + ' references raster artwork');
    }
  }
  if (theme.chrome.lockScene === 'illustration') {
    assert.ok(theme.chrome.lockForest, theme.id + ' needs a reduced-motion poster');
    const art = path.join(ROOT, 'src/assets/themes', theme.id, 'motion');
    const source = fs.readFileSync(path.join(dir, 'motion.ts'), 'utf8');
    const files = [...source.matchAll(/['"]([\w.-]+\.webp)['"]/g)].map(m => m[1]);
    assert.ok(files.length, theme.id + ' missing motion art');
    for (const file of files) {
      const data = fs.readFileSync(path.join(art, file));
      assert.equal(data.toString('ascii', 8, 12), 'WEBP', theme.id + '/' + file);
    }
  }
  const active = new Map();
  const preview = new Map();
  for (const name of ['index.scss', 'rail.scss']) {
    const css = sass.compile(path.join(dir, name), {loadPaths: [path.join(ROOT, 'src')]}).css;
    postcss.parse(css).walkRules(rule => {
      if (rule.parent.type === 'atrule' && rule.parent.name.endsWith('keyframes')) return;
      // Angular 17 splits selector lists inside :host-context even inside
      // pseudo-classes. An unbalanced rule swallows the rest of the app shell.
      if (name === 'rail.scss') {
        assert.doesNotMatch(rule.selector, /:(?:is|not|where|has)\([^)]*,/,
          theme.id + ' rail needs separate selectors: ' + rule.selector);
      }
      for (const selector of rule.selectors) {
        const normalized = selector.replace(/["']/g, '');
        const ownTheme = `[data-theme=${theme.id}]`;
        const ownPreview = `[data-preview=${theme.id}]`;
        assert.ok(normalized.includes(ownTheme) || normalized.includes(ownPreview),
          `${theme.id}/${name} leaks out of its scope: ${selector}`);
        const tokens = normalized === ':root' + ownTheme ? active : normalized === ownPreview ? preview : null;
        if (tokens) rule.walkDecls(d => tokens.set(d.prop, d.value));
      }
    });
    for (const [, asset] of css.matchAll(/url\(["']?\/?(assets\/themes\/[^)"'?#]+)/g)) {
      assert.ok(fs.existsSync(path.join(ROOT, 'src', asset)), `${theme.id} missing artwork: ${asset}`);
    }
  }
  for (const key of required) assert.ok(active.get('--rc-' + key)?.trim(), theme.id + ' missing ' + key);
  // PetalsScene builds translucent canvas stops by appending two alpha digits.
  if (theme.chrome.lockScene === 'petals' && ['ember', 'leaf'].includes(theme.chrome.lockSceneTone)) {
    for (const key of ['--rc-petal-a', '--rc-petal-b', '--rc-petal-c']) {
      if (active.has(key)) assert.match(active.get(key), /^#[\da-f]{6}$/i, theme.id + ' invalid ' + key);
    }
  }
  if (theme.vaultCanvas.glassTone) {
    for (const key of ['face', 'label', 'title', 'value', 'badge', 'badge-ink', 'star', 'selection']) {
      assert.ok(active.get('--rc-vault-' + key)?.trim(), theme.id + ' missing vault ' + key);
    }
  }
  for (const key of ['bg-app', 'bg-sidebar', 'bg-panel', 'text-primary', 'accent', 'preview']) {
    assert.equal(preview.get('--rc-' + key), active.get('--rc-' + key), theme.id + ' preview mismatch: ' + key);
  }
  assert.equal(active.get('--rc-bg-app').toLowerCase(), theme.windowBg.toLowerCase(), theme.id + ' first paint');
  assert.equal(active.get('color-scheme'), theme.scheme, theme.id + ' scheme');
}
console.log('[9] Scoped skin selectors, asset URLs, palettes and first paint: OK');
await import('./test-theme-stories.mjs');
await import('./test-theme-features.mjs');
