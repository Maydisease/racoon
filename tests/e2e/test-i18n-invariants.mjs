#!/usr/bin/env node
/**
 * Racoon Multi-Language (i18n) Architecture Anti-Regression Invariants
 *
 * 守住全站三语（简体中文 / 繁體中文 / English）系统 7 条不变量：
 * 1. 所有词包（locales/packs/*.pack.ts）每条词条均为合法的非空三元组 [zh-CN, zh-TW, en]。
 * 2. 跨词包不存在重复键名。
 * 3. 每条词条的 {placeholder} 占位符在三语中完全一致。
 * 4. 英文（en）翻译中不夹杂遗漏的汉字。
 * 5. 前端模板与代码中引用的全部字面量翻译键（'xxx.yyy' | t / i18n.t('...') / i18nT('...')）均存在于词典中。
 * 6. src/app 全部 .html 模板（剥离 HTML 注释后）不存在硬编码中文文案。
 * 7. 主题与语言彻底解耦：源码中不再残留 noteChineseLabels。
 */

import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import ts from 'typescript';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const PACKS_DIR = path.join(ROOT, 'src/app/share/i18n/locales/packs');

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

function extractPackEntries(filePath) {
  const source = fs.readFileSync(filePath, 'utf8');
  const sf = ts.createSourceFile(filePath, source, ts.ScriptTarget.Latest, true);
  const entries = [];

  function readStringLiteral(node) {
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
      return node.text;
    }
    return null;
  }

  function visit(node) {
    if (ts.isPropertyAssignment(node) && ts.isArrayLiteralExpression(node.initializer)) {
      const key =
        ts.isStringLiteral(node.name) || ts.isIdentifier(node.name)
          ? node.name.text
          : null;
      if (key && key.includes('.')) {
        const elems = node.initializer.elements.map(readStringLiteral);
        entries.push({ key, elems, file: rel(filePath) });
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(sf);
  return entries;
}

const packFiles = walk(PACKS_DIR, ['.pack.ts']).sort();
assert.ok(packFiles.length >= 9, `Expected >= 9 translation packs, got ${packFiles.length}`);

const allKeys = new Map();
const tupleErrors = [];
const duplicateKeys = [];
const placeholderErrors = [];
const enHanErrors = [];

const extractPlaceholders = (s) =>
  [...new Set([...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]))].sort().join(',');

for (const file of packFiles) {
  const entries = extractPackEntries(file);
  assert.ok(entries.length > 0, `Pack file ${rel(file)} has 0 parsed entries`);
  for (const { key, elems, file: rf } of entries) {
    if (allKeys.has(key)) {
      duplicateKeys.push(`${key} (in ${allKeys.get(key)} and ${rf})`);
    } else {
      allKeys.set(key, rf);
    }
    if (elems.length !== 3 || elems.some((v) => typeof v !== 'string' || v.length === 0)) {
      tupleErrors.push(`${rf}: "${key}" must be a non-empty 3-tuple [zhCN, zhTW, en]`);
      continue;
    }
    const [zhCN, zhTW, en] = elems;
    const p0 = extractPlaceholders(zhCN);
    const p1 = extractPlaceholders(zhTW);
    const p2 = extractPlaceholders(en);
    if (p0 !== p1 || p0 !== p2) {
      placeholderErrors.push(`${rf}: "${key}" placeholders mismatch -> zh-CN:[${p0}] zh-TW:[${p1}] en:[${p2}]`);
    }
    if (/\p{Script=Han}/u.test(en)) {
      enHanErrors.push(`${rf}: "${key}" English string contains Han characters: ${JSON.stringify(en)}`);
    }
  }
}

assert.deepEqual(tupleErrors, [], `Invariant 1 failed:\n${tupleErrors.slice(0, 30).join('\n')}`);
console.log(`[1] All ${allKeys.size} keys across ${packFiles.length} packs are valid non-empty 3-tuples: OK`);

assert.deepEqual(duplicateKeys, [], `Invariant 2 failed — duplicate keys:\n${duplicateKeys.join('\n')}`);
console.log('[2] Zero duplicate keys across packs: OK');

assert.deepEqual(placeholderErrors, [], `Invariant 3 failed — placeholder mismatches:\n${placeholderErrors.slice(0, 30).join('\n')}`);
console.log('[3] 100% placeholder parity across zh-CN / zh-TW / en: OK');

assert.deepEqual(enHanErrors, [], `Invariant 4 failed — Han chars leaked in English:\n${enHanErrors.slice(0, 30).join('\n')}`);
console.log('[4] Zero Han characters leaked in English entries: OK');

// 5: Check all literal translation key references across src/app/**/*.{html,ts}
const appFiles = walk(path.join(ROOT, 'src/app'), ['.html', '.ts']);
const missingRefs = [];
const keyRefPatterns = [
  /['"]([a-z][a-zA-Z0-9_-]*(?:\.[a-zA-Z0-9_-]+)+)['"]\s*\|\s*t\b/g,
  /\bi18n\.t\(\s*['"]([a-z][a-zA-Z0-9_-]*(?:\.[a-zA-Z0-9_-]+)+)['"]/g,
  /\bi18nT\(\s*['"]([a-z][a-zA-Z0-9_-]*(?:\.[a-zA-Z0-9_-]+)+)['"]/g,
];

for (const file of appFiles) {
  const r = rel(file);
  if (r.startsWith('src/app/share/i18n/')) continue;
  const text = fs.readFileSync(file, 'utf8');
  for (const pattern of keyRefPatterns) {
    pattern.lastIndex = 0;
    let m;
    while ((m = pattern.exec(text)) !== null) {
      const k = m[1];
      if (!allKeys.has(k)) {
        const lineNo = text.slice(0, m.index).split('\n').length;
        missingRefs.push(`${r}:${lineNo}: missing key "${k}"`);
      }
    }
  }
}

assert.deepEqual(missingRefs, [], `Invariant 5 failed — missing translation key references:\n${missingRefs.slice(0, 40).join('\n')}`);
console.log('[5] 100% of referenced literal translation keys exist in packs: OK');

// 6: Zero hardcoded rendered Chinese text in src/app/**/*.html (comments stripped)
const htmlFiles = walk(path.join(ROOT, 'src/app'), ['.html']);
const htmlHanViolations = [];
for (const file of htmlFiles) {
  const r = rel(file);
  const stripped = fs.readFileSync(file, 'utf8').replace(/<!--[\s\S]*?-->/g, (comment) =>
    comment.replace(/[^\n]/g, ' '),
  );
  const lines = stripped.split('\n');
  lines.forEach((line, idx) => {
    if (/\p{Script=Han}/u.test(line)) {
      htmlHanViolations.push(`${r}:${idx + 1}: ${line.trim()}`);
    }
  });
}

assert.deepEqual(
  htmlHanViolations,
  [],
  `Invariant 6 failed — hardcoded Chinese found in HTML templates:\n${htmlHanViolations.slice(0, 40).join('\n')}`,
);
console.log(`[6] Zero hardcoded Chinese strings in all ${htmlFiles.length} HTML templates: OK`);

// 7: Theme <-> i18n decoupling: noteChineseLabels must be completely gone.
const allSrcFiles = walk(path.join(ROOT, 'src'), ['.ts', '.html', '.scss']);
const legacyLabelFlag = [];
for (const file of allSrcFiles) {
  const text = fs.readFileSync(file, 'utf8');
  if (text.includes('noteChineseLabels')) {
    legacyLabelFlag.push(rel(file));
  }
}
assert.deepEqual(legacyLabelFlag, [], `Invariant 7 failed — noteChineseLabels still present in: ${legacyLabelFlag.join(', ')}`);
console.log('[7] Zero theme-coupled noteChineseLabels references remain: OK');

console.log(`\nALL 7 Multi-Language (i18n) Anti-Regression Invariants PASSED! (${allKeys.size} tri-lingual keys)`);
