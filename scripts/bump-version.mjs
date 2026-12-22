#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';

const raw = (process.argv[2] || '').trim().replace(/^v/i, '');
if (!/^\d+\.\d+\.\d+$/.test(raw)) {
  console.error('Usage: node scripts/bump-version.mjs <X.Y.Z>');
  process.exit(1);
}

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');

function replaceInFile(relPath, regex, replacement) {
  const full = path.join(root, relPath);
  const before = fs.readFileSync(full, 'utf8');
  if (!regex.test(before)) {
    throw new Error(`Pattern not found in ${relPath}`);
  }
  const after = before.replace(regex, replacement);
  fs.writeFileSync(full, after, 'utf8');
  console.log(`Updated ${relPath} -> ${raw}`);
}

replaceInFile('package.json', /"version":\s*"[^"]+"/, `"version": "${raw}"`);
replaceInFile('src-tauri/tauri.conf.json', /"version":\s*"[^"]+"/, `"version": "${raw}"`);
replaceInFile('src-tauri/Cargo.toml', /(^\[package\][\s\S]*?^version\s*=\s*)"[^"]+"/m, `$1"${raw}"`);
replaceInFile('src-tauri/Cargo.lock', /(name = "raccon_v3"\nversion = )"[^"]+"/, `$1"${raw}"`);
replaceInFile('cloud/worker.mjs', /const API_VERSION = "[^"]+";/, `const API_VERSION = "${raw}";`);
replaceInFile('cloud/web-shell/app.js', /serverVersion:\s*'[^']+'/, `serverVersion: '${raw}'`);
replaceInFile('cloud/web-shell/index.html', /\/app\.css\?v=[^"]+/, `/app.css?v=${raw}`);
replaceInFile('cloud/web-shell/index.html', /\/i18n\.js\?v=[^"]+/, `/i18n.js?v=${raw}`);
replaceInFile('cloud/web-shell/sw.js', /Service Worker \(v[^)]+\)/, `Service Worker (v${raw})`);
replaceInFile('cloud/web-shell/sw.js', /const SHELL_CACHE = 'racoon-pwa-shell-v[^']+';/, `const SHELL_CACHE = 'racoon-pwa-shell-v${raw}';`);
replaceInFile('src-tauri/src/services/cloud_sync/mod.rs', /pub const BUNDLED_CLOUD_VERSION: &str = "[^"]+";/, `pub const BUNDLED_CLOUD_VERSION: &str = "${raw}";`);
replaceInFile('src/app/share/app-version.ts', /export const APP_VERSION = '[^']+';/, `export const APP_VERSION = '${raw}';`);
replaceInFile('website/index.html', /<span data-release-version>v?[^<]+<\/span>/g, `<span data-release-version>v${raw}</span>`);

console.log(`\nAll version files synced to v${raw}!`);
console.log(`Next:\n  git commit -am "chore: release v${raw}" && git tag v${raw} && git push origin main --tags`);
