#!/usr/bin/env node
/**
 * Static AST scope guard for modular web-shell scripts.
 * Prevents ReferenceError regressions caused by forgetting to inject dependencies into createController(deps).
 */
import fs from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ts = require('typescript');

const BROWSER_GLOBALS = new Set([
  'window', 'document', 'navigator', 'console', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval',
  'requestAnimationFrame', 'cancelAnimationFrame', 'performance', 'Date', 'Math', 'JSON', 'Array', 'Object',
  'String', 'Number', 'Boolean', 'Map', 'Set', 'WeakMap', 'WeakSet', 'Promise', 'Error', 'TypeError', 'RegExp',
  'Symbol', 'URL', 'URLSearchParams', 'Blob', 'File', 'FileReader', 'Uint8Array', 'Int8Array', 'Uint16Array',
  'Uint32Array', 'Int32Array', 'Float32Array', 'ArrayBuffer', 'DataView', 'TextEncoder', 'TextDecoder', 'crypto',
  'btoa', 'atob', 'fetch', 'Response', 'Request', 'Headers', 'WebSocket', 'AbortController', 'Event', 'CustomEvent',
  'MouseEvent', 'PointerEvent', 'TouchEvent', 'KeyboardEvent', 'ResizeObserver', 'IntersectionObserver',
  'MutationObserver', 'Image', 'Audio', 'MediaRecorder', 'HTMLCanvasElement', 'Element', 'HTMLElement', 'Node',
  'DOMParser', 'localStorage', 'sessionStorage', 'indexedDB', 'location', 'history', 'screen', 'devicePixelRatio',
  'getComputedStyle', 'matchMedia', 'encodeURIComponent', 'decodeURIComponent', 'parseInt', 'parseFloat',
  'isNaN', 'isFinite', 'Infinity', 'NaN', 'undefined', 'globalThis', 'self', 'alert', 'confirm', 'prompt',
  'CSS', 'Intl', 'Reflect', 'Proxy', 'BigInt', 'queueMicrotask', 'structuredClone', 'open', 'close', 'focus',
  'blur', 'scrollTo', 'requestIdleCallback', 'cancelIdleCallback', 'ClipboardItem', 'FileList', 'FormData',
  'XMLHttpRequest', 'AudioContext', 'webkitAudioContext', 'OffscreenCanvas', 'Path2D', 'DOMMatrix', 'DOMPoint',
  'SVGGElement', 'SVGElement',
]);

const FILES = [
  'cloud/web-shell/bookmarks-web.js',
  'cloud/web-shell/vault-web.js',
  'cloud/web-shell/crypto-idb.js',
  'cloud/web-shell/ios-keyboard.js',
  'cloud/web-shell/offline-sync.js',
  'cloud/web-shell/whiteboard-web.js',
];

let failed = false;
for (const file of FILES) {
  const src = fs.readFileSync(file, 'utf8');
  const sf = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true);
  const declared = new Set();
  const undeclared = new Map();

  function collectDecl(node) {
    if (ts.isVariableDeclaration(node) || ts.isParameter(node) || ts.isBindingElement(node)) {
      if (ts.isIdentifier(node.name)) declared.add(node.name.text);
    } else if (ts.isFunctionDeclaration(node) || ts.isFunctionExpression(node) || ts.isClassDeclaration(node)) {
      if (node.name && ts.isIdentifier(node.name)) declared.add(node.name.text);
    } else if (ts.isCatchClause(node) && node.variableDeclaration && ts.isIdentifier(node.variableDeclaration.name)) {
      declared.add(node.variableDeclaration.name.text);
    }
    ts.forEachChild(node, collectDecl);
  }
  collectDecl(sf);

  function walk(node) {
    if (ts.isIdentifier(node)) {
      const p = node.parent;
      const isPropName = (ts.isPropertyAccessExpression(p) && p.name === node)
        || (ts.isPropertyAssignment(p) && p.name === node)
        || (ts.isMethodDeclaration(p) && p.name === node)
        || (ts.isLabeledStatement(p) && p.label === node)
        || (ts.isBreakOrContinueStatement(p) && p.label === node)
        || (ts.isVariableDeclaration(p) && p.name === node)
        || (ts.isParameter(p) && p.name === node)
        || (ts.isBindingElement(p) && (p.name === node || p.propertyName === node))
        || (ts.isFunctionDeclaration(p) && p.name === node)
        || (ts.isFunctionExpression(p) && p.name === node)
        || (ts.isClassDeclaration(p) && p.name === node);
      if (!isPropName && !declared.has(node.text) && !BROWSER_GLOBALS.has(node.text)) {
        const line = sf.getLineAndCharacterOfPosition(node.getStart()).line + 1;
        if (!undeclared.has(node.text)) undeclared.set(node.text, []);
        undeclared.get(node.text).push(line);
      }
    }
    ts.forEachChild(node, walk);
  }
  walk(sf);

  if (undeclared.size > 0) {
    failed = true;
    console.error(`[SCOPE FAIL] ${file}:`);
    for (const [k, lines] of undeclared) {
      console.error(`  undeclared identifier "${k}" at lines ${lines.join(', ')}`);
    }
  }
}

if (failed) process.exit(1);
console.log(`Web-shell modular AST scope check: 0 undeclared identifiers across ${FILES.length} modules!`);

// Cross-check every entity_type pushed by Rust engine.rs and PWA web-shell against cloud/worker.mjs ALLOWED_ENTITY_TYPES
const workerSrc = fs.readFileSync('cloud/worker.mjs', 'utf8');
const allowMatch = workerSrc.match(/const ALLOWED_ENTITY_TYPES = new Set\(\[([\s\S]*?)\]\);/);
if (!allowMatch) {
  console.error('[ENTITY GUARD FAIL] Could not parse ALLOWED_ENTITY_TYPES from cloud/worker.mjs');
  process.exit(1);
}
const allowedTypes = new Set(Array.from(allowMatch[1].matchAll(/"([a-z0-9_]+)"/g), (m) => m[1]));
const pushedTypes = new Set();
const rustEngine = fs.readFileSync('src-tauri/src/services/cloud_sync/engine.rs', 'utf8');
for (const m of rustEngine.matchAll(/entity_type:\s*"([a-z0-9_]+)"\.into\(\)/g)) pushedTypes.add(m[1]);
for (const wf of ['cloud/web-shell/app.js', 'cloud/web-shell/bookmarks-web.js', 'cloud/web-shell/vault-web.js', 'cloud/web-shell/whiteboard-web.js']) {
  const s = fs.readFileSync(wf, 'utf8');
  for (const m of s.matchAll(/pushMutation\(\s*['"]([a-z0-9_]+)['"]/g)) pushedTypes.add(m[1]);
}
const missingTypes = Array.from(pushedTypes).filter((t) => !allowedTypes.has(t));
if (missingTypes.length > 0) {
  console.error(`[ENTITY GUARD FAIL] entity_type(s) pushed by clients but MISSING from cloud/worker.mjs ALLOWED_ENTITY_TYPES: ${missingTypes.join(', ')}`);
  process.exit(1);
}
console.log(`Worker ALLOWED_ENTITY_TYPES consistency check: all ${pushedTypes.size} pushed client entity types allowed!`);
