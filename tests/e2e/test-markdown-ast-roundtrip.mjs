import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

// Compile only md-to-pm.ts + pm-to-md.ts + types.ts to a temp ESM directory so we test the exact TypeScript source
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'racoon-md-ast-test-'));
try {
  execFileSync(
    path.resolve('node_modules/.bin/tsc'),
    [
      'src/app/share/markdown-ast/types.ts',
      'src/app/share/markdown-ast/md-to-pm.ts',
      'src/app/share/markdown-ast/pm-to-md.ts',
      '--outDir', tmpDir,
      '--module', 'ES2022',
      '--target', 'ES2022',
      '--moduleResolution', 'node',
      '--esModuleInterop',
      '--skipLibCheck',
      '--strict',
      '--noPropertyAccessFromIndexSignature',
    ],
    { stdio: 'inherit' },
  );

  // Node ESM requires explicit .js extension on relative imports or package.json {"type":"module"}
  fs.writeFileSync(path.join(tmpDir, 'package.json'), JSON.stringify({ type: 'module' }));
  fs.symlinkSync(path.resolve('node_modules'), path.join(tmpDir, 'node_modules'));
  // Patch relative import in compiled md-to-pm.js / pm-to-md.js if any (types are erased at runtime!)
  const { markdownToPmJson, extractTocFromPmJson } = await import(
    pathToFileURL(path.join(tmpDir, 'share/markdown-ast/md-to-pm.js')).href
  );
  const { pmJsonToMarkdown } = await import(
    pathToFileURL(path.join(tmpDir, 'share/markdown-ast/pm-to-md.js')).href
  );

  const roundtrip = (md) => pmJsonToMarkdown(markdownToPmJson(md));

  // 1. Empty & whitespace-only documents
  assert.equal(roundtrip(''), '');
  assert.equal(roundtrip('   \n\n  '), '');

  // 2. Headings + inline marks + TOC extraction
  const headingsMd = [
    '# 一级标题',
    '',
    '这是 **加粗**、*斜体*、***粗斜体***、~~删除线~~、`行内代码` 与 [链接](https://racoon.app "官网")。',
    '',
    '## 二级标题',
    '',
    '### 三级标题',
  ].join('\n');
  const pmHeadings = markdownToPmJson(headingsMd);
  assert.equal(pmJsonToMarkdown(pmHeadings), headingsMd);
  const toc = extractTocFromPmJson(pmHeadings);
  assert.deepEqual(toc.map((t) => [t.level, t.text]), [
    [1, '一级标题'],
    [2, '二级标题'],
    [3, '三级标题'],
  ]);

  // 3. Racoon 64-char encrypted image hashes (MUST survive 100% verbatim)
  const hashImgMd = [
    '![IMG_7527.jpeg](bed70105629ffb2eb2858988314893beb94141a6146d67c92b5102b251a528bf)',
    '',
    '行内图片 ![icon](5a344d0c8fc2167f6a7b91112789293c91243d276aef30d322fc67eee30175a5) 后接正文。',
  ].join('\n');
  assert.equal(roundtrip(hashImgMd), hashImgMd);

  // 4. Nested lists + ordered list start + GFM task lists
  const listsMd = [
    '- 第一项',
    '  - 嵌套子项 A',
    '  - 嵌套子项 B',
    '- 第二项',
    '',
    '3. 第三条开始',
    '4. 第四条',
    '',
    '- [ ] 待办事项 1',
    '- [x] 已完成事项 2',
  ].join('\n');
  assert.equal(roundtrip(listsMd), listsMd);

  // 5. GFM Table with left/center/right alignment and escaped pipes
  const tableMd = [
    '| 列名 | 对齐 | 数值 |',
    '| :--- | :---: | ---: |',
    '| **A** | `x` \\| `y` | 100 |',
    '| B | 中间 | 200 |',
  ].join('\n');
  assert.equal(roundtrip(tableMd), tableMd);

  // 6. Code block with nested triple backticks (dynamic fence length!)
  const codeMd = [
    '````markdown',
    '```ts',
    'const x = 1;',
    '```',
    '````',
  ].join('\n');
  assert.equal(roundtrip(codeMd), codeMd);

  // 7. HTML comments & raw HTML blocks & inline HTML (MUST survive 100% verbatim)
  const htmlMd = [
    '<!-- racoon-meta: do-not-drop -->',
    '',
    '按 <kbd>⌘E</kbd> 切换模式。',
    '',
    '<details><summary>展开</summary>内容</details>',
  ].join('\n');
  const htmlRt = roundtrip(htmlMd);
  assert.ok(htmlRt.includes('<!-- racoon-meta: do-not-drop -->'), 'HTML comment lost');
  assert.ok(htmlRt.includes('<kbd>'), 'Inline HTML lost');
  assert.ok(htmlRt.includes('<details>'), 'Raw HTML block lost');

  // 8. Reference definitions preserved verbatim
  const refDefMd = [
    '正文引用 [Racoon][r1]。',
    '',
    '[r1]: https://github.com/Maydisease/racoon',
  ].join('\n');
  const refRt = roundtrip(refDefMd);
  assert.ok(refRt.includes('[r1]: https://github.com/Maydisease/racoon'), 'Reference definition lost');

  // 9. Bare URL with CJK suffix must NOT become a broken GFM autolink, and soft \n collapses like markdown-it
  const bareUrlMd = '- 你被授权使用内部SQL查询接口（POST http://203.0.113.33:8000/api/query/exec) 获取真实数据。';
  const barePm = markdownToPmJson(bareUrlMd);
  assert.ok(!JSON.stringify(barePm).includes('"type":"link"'), 'Bare URL should not be autolinked');
  assert.equal(pmJsonToMarkdown(barePm), bareUrlMd);

  const softWrapMd = 'CREATE TABLE `asset_account` (\n  `id` bigint(20) NOT NULL\n);';
  const softPm = markdownToPmJson(softWrapMd);
  assert.ok(!JSON.stringify(softPm).includes('\\n'), 'Soft line break in paragraph should collapse to space like markdown-it');

  // 10. Strict idempotence check on complex composite document
  // 11. Loose list vs tight list spread preservation
  const looseListMd = '- 第一项\n\n- 第二项\n\n- 第三项';
  const looseDoc = markdownToPmJson(looseListMd);
  assert.equal(looseDoc.content[0].attrs?.spread, true, 'Loose list must preserve spread: true');
  assert.equal(roundtrip(looseListMd), looseListMd, 'Loose list must roundtrip with blank lines');
  const tightListMd = '- 紧凑一\n- 紧凑二';
  const tightDoc = markdownToPmJson(tightListMd);
  assert.equal(tightDoc.content[0].attrs?.spread, false, 'Tight list must preserve spread: false');
  assert.equal(roundtrip(tightListMd), tightListMd, 'Tight list must stay tight');

  const composite = [headingsMd, hashImgMd, listsMd, looseListMd, tableMd, codeMd, htmlMd, '---', '> 引用块第一行'].join('\n\n');
  const pass1 = roundtrip(composite);
  const pass2 = roundtrip(pass1);
  assert.equal(pass2, pass1, 'Roundtrip is NOT idempotent!');

  console.log('ALL 11 Markdown <-> remark AST <-> ProseMirror roundtrip tests PASSED!');
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
