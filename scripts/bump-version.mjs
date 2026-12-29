#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const check = process.argv[2] === '--check';
const raw = check
  ? JSON.parse(fs.readFileSync(path.join(root, 'src-tauri/tauri.conf.json'), 'utf8')).package.version
  : (process.argv[2] || '').trim().replace(/^v/i, '');
if (!/^\d+\.\d+\.\d+$/.test(raw)) {
  console.error('Usage: node scripts/bump-version.mjs <X.Y.Z> | --check');
  process.exit(1);
}

const changes = new Map();

function replaceInFile(relPath, regex, replacement) {
  const full = path.join(root, relPath);
  const before = changes.get(relPath) ?? fs.readFileSync(full, 'utf8');
  if (!regex.test(before)) {
    throw new Error(`Pattern not found in ${relPath}`);
  }
  const after = before.replace(regex, replacement);
  if (after !== before) changes.set(relPath, after);
}

replaceInFile('package.json', /"version":\s*"[^"]+"/, `"version": "${raw}"`);
replaceInFile('src-tauri/tauri.conf.json', /"version":\s*"[^"]+"/, `"version": "${raw}"`);
replaceInFile('src-tauri/Cargo.toml', /(^\[package\][\s\S]*?^version\s*=\s*)"[^"]+"/m, `$1"${raw}"`);
replaceInFile('src-tauri/Cargo.lock', /(name = "raccon_v3"\nversion = )"[^"]+"/, `$1"${raw}"`);
replaceInFile('cloud/worker.mjs', /const API_VERSION = "[^"]+";/, `const API_VERSION = "${raw}";`);
replaceInFile('cloud/web-shell/app.js', /serverVersion:\s*'[^']+'/, `serverVersion: '${raw}'`);
// Include the lazy-loaded editors and all versioned shell assets.
for (const file of ['cloud/web-shell/index.html', 'cloud/web-shell/app.js']) {
  replaceInFile(file, /(\/[\w.-]+\.(?:css|js)\?v=)\d+\.\d+\.\d+/g, (_, prefix) => prefix + raw);
}
replaceInFile('cloud/web-shell/sw.js', /Service Worker \(v[^)]+\)/, `Service Worker (v${raw})`);
replaceInFile('cloud/web-shell/sw.js', /const SHELL_CACHE = 'racoon-pwa-shell-v[^']+';/, `const SHELL_CACHE = 'racoon-pwa-shell-v${raw}';`);
replaceInFile('src/app/share/app-version.ts', /export const APP_VERSION = '[^']+';/, `export const APP_VERSION = '${raw}';`);

// Local Tauri builds use the same checks as release builds, without rewriting the checkout.
if (check) {
  if (changes.size) {
    console.error(`Version mismatch for v${raw}: ${[...changes.keys()].join(', ')}`);
    console.error(`Run node scripts/bump-version.mjs ${raw} to synchronize the bundle.`);
    process.exit(1);
  }
  console.log(`Desktop, Worker and PWA versions match v${raw}.`);
  process.exit(0);
}

replaceInFile('website/index.html', /<span data-release-version>v?[^<]+<\/span>/g, `<span data-release-version>v${raw}</span>`);
replaceInFile('website/index.html', /"softwareVersion":\s*"[^"]+"/, `"softwareVersion": "${raw}"`);

for (const [file, contents] of changes) {
  fs.writeFileSync(path.join(root, file), contents, 'utf8');
  console.log(`Updated ${file} -> ${raw}`);
}

console.log(`\nAll version files synced to v${raw}!`);
console.log(`Next:\n  git commit -am "chore: release v${raw}" && git tag v${raw} && git push origin main --tags`);
