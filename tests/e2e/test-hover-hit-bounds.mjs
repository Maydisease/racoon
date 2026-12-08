import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'racoon-hover-bounds-test-'));

function makeRect(left, top, width, height) {
  return { left, top, width, height, right: left + width, bottom: top + height };
}

function makeEl({ tagName = 'DIV', rect, closestMap = {}, queryMap = {} }) {
  return {
    tagName,
    getBoundingClientRect: () => rect,
    closest: (sel) => closestMap[sel] ?? null,
    querySelector: (sel) => queryMap[sel] ?? null,
    querySelectorAll: (sel) => queryMap[sel] ?? [],
  };
}

try {
  execFileSync(
    path.resolve('node_modules/.bin/tsc'),
    [
      'src/app/modules/note/content/wysiwyg/block-inspector.util.ts',
      'src/app/modules/note/content/wysiwyg/table-controls.util.ts',
      '--outDir', tmpDir,
      '--module', 'ES2022',
      '--target', 'ES2022',
      '--moduleResolution', 'node',
      '--esModuleInterop',
      '--skipLibCheck',
    ],
    { stdio: 'inherit' },
  );

  fs.writeFileSync(path.join(tmpDir, 'package.json'), JSON.stringify({ type: 'module' }));
  fs.symlinkSync(path.resolve('node_modules'), path.join(tmpDir, 'node_modules'));

  // Note: tsc preserves relative directory structure when compiling multiple inputs that pull sibling files
  const findJs = (dir, name) => {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, ent.name);
      if (ent.isDirectory() && ent.name !== 'node_modules') {
        const hit = findJs(full, name);
        if (hit) return hit;
      } else if (ent.isFile() && ent.name === name) {
        return full;
      }
    }
    return null;
  };

  // Fix extensionless relative imports in emitted JS if needed for Node ESM
  const blockJs = findJs(tmpDir, 'block-inspector.util.js');
  const tableJs = findJs(tmpDir, 'table-controls.util.js');
  assert(blockJs && tableJs, 'Expected compiled util JS files');

  const tableMod = await import(pathToFileURL(tableJs).href);

  // Stub minimal import for block-inspector (only needs BLOCK_DRAG_ANIM_KEY unused by hover helpers)
  const blockSrc = fs
    .readFileSync(blockJs, 'utf8')
    .replace(/import\s+\{[^}]*\}\s+from\s+['"][^'"]*markdown-ast['"];?/, 'const BLOCK_DRAG_ANIM_KEY = null;');
  fs.writeFileSync(blockJs, blockSrc);
  const blockMod = await import(pathToFileURL(blockJs).href);

  // 1. Narrow table inside full-width .tableWrapper (user's exact bug!)
  const wrapperEl = makeEl({ tagName: 'DIV', rect: makeRect(200, 100, 900, 300) });
  const tableEl = makeEl({
    tagName: 'TABLE',
    rect: makeRect(200, 100, 240, 300), // right = 440, wrapper right = 1100
    closestMap: { '.tableWrapper': wrapperEl },
  });
  const tableInfo = {
    nodeType: 'table',
    parentType: 'doc',
    badge: 'Table',
    dom: tableEl,
    flushFrame: true,
  };

  assert.equal(blockMod.isPointWithinBlockHoverZone(tableInfo, 300, 250), true, 'Inside narrow table');
  assert.equal(blockMod.isPointWithinBlockHoverZone(tableInfo, 160, 120), true, 'Left gutter of narrow table');
  assert.equal(blockMod.isPointWithinBlockHoverZone(tableInfo, 465, 115), true, 'Top-right grid button of narrow table');
  assert.equal(blockMod.isPointWithinBlockHoverZone(tableInfo, 465, 250), false, 'Right side mid-height of narrow table must NOT hover');
  assert.equal(blockMod.isPointWithinBlockHoverZone(tableInfo, 700, 250), false, 'Far right empty space beside narrow table must NOT hover');
  assert.equal(blockMod.isPointWithinBlockHoverZone(tableInfo, 100, 250), false, 'Far left blank margin must NOT hover');

  assert.equal(tableMod.isPointInTableControlZone(tableEl, 300, 250), true, 'Inside table control zone');
  assert.equal(tableMod.isPointInTableControlZone(tableEl, 465, 115), true, 'Top-right grid button control zone');
  assert.equal(tableMod.isPointInTableControlZone(tableEl, 465, 250), false, 'Right side mid-height must NOT keep table controls');
  assert.equal(tableMod.isPointInTableControlZone(tableEl, 700, 250), false, 'Far right empty space must NOT keep table controls');
  console.log('PASS 1: Narrow table hover & control bounds');

  // 2. Single narrow image (dom = <img>, width 220 inside 900px prose column)
  const imgEl = makeEl({ tagName: 'IMG', rect: makeRect(200, 420, 220, 160) });
  const imgInfo = {
    nodeType: 'paragraph',
    parentType: 'doc',
    badge: 'Image',
    dom: imgEl,
    flushFrame: true,
  };
  assert.equal(blockMod.isPointWithinBlockHoverZone(imgInfo, 300, 500), true, 'Inside image');
  assert.equal(blockMod.isPointWithinBlockHoverZone(imgInfo, 165, 440), true, 'Left gutter of image');
  assert.equal(blockMod.isPointWithinBlockHoverZone(imgInfo, 430, 500), false, 'Just right of image must NOT hover');
  assert.equal(blockMod.isPointWithinBlockHoverZone(imgInfo, 700, 500), false, 'Blank space right of image must NOT hover');
  console.log('PASS 2: Single image hover bounds');

  // 3. Multi-image paragraph (<p> width 900 containing two 180px images -> union right = 570)
  const w1 = makeEl({
    tagName: 'SPAN',
    rect: makeRect(200, 600, 180, 120),
    queryMap: { 'img.rc-pm-img': makeEl({ tagName: 'IMG', rect: makeRect(200, 600, 180, 120) }) },
  });
  const w2 = makeEl({
    tagName: 'SPAN',
    rect: makeRect(390, 600, 180, 120),
    queryMap: { 'img.rc-pm-img': makeEl({ tagName: 'IMG', rect: makeRect(390, 600, 180, 120) }) },
  });
  const multiImgP = makeEl({
    tagName: 'P',
    rect: makeRect(200, 600, 900, 120),
    queryMap: { '.rc-pm-img-wrap': [w1, w2] },
  });
  const multiImgInfo = {
    nodeType: 'paragraph',
    parentType: 'doc',
    badge: 'Image',
    dom: multiImgP,
    flushFrame: true,
  };
  assert.equal(blockMod.isPointWithinBlockHoverZone(multiImgInfo, 450, 660), true, 'Inside 2nd inline image');
  assert.equal(blockMod.isPointWithinBlockHoverZone(multiImgInfo, 600, 660), false, 'Right of multi-image group must NOT hover');
  console.log('PASS 3: Multi-image paragraph hover bounds');

  // 4. Full-width blocks (codeBlock, blockquote, paragraph, heading): reject blank window margins outside prose column
  const codeInfo = {
    nodeType: 'codeBlock',
    parentType: 'doc',
    badge: 'Code',
    dom: makeEl({ tagName: 'DIV', rect: makeRect(200, 740, 760, 140) }), // right = 960
    flushFrame: true,
  };
  assert.equal(blockMod.isPointWithinBlockHoverZone(codeInfo, 500, 800), true, 'Inside code block');
  assert.equal(blockMod.isPointWithinBlockHoverZone(codeInfo, 975, 800), false, 'Outside right edge of code block must NOT hover');
  assert.equal(blockMod.isPointWithinBlockHoverZone(codeInfo, 120, 800), false, 'Far left of code block gutter must NOT hover');

  const pInfo = {
    nodeType: 'paragraph',
    parentType: 'doc',
    badge: 'P',
    dom: makeEl({ tagName: 'P', rect: makeRect(200, 900, 760, 32) }), // right = 960, padRight = 14
    flushFrame: false,
  };
  assert.equal(blockMod.isPointWithinBlockHoverZone(pInfo, 965, 916), true, 'Inside paragraph right padding');
  assert.equal(blockMod.isPointWithinBlockHoverZone(pInfo, 990, 916), false, 'Outside prose right margin must NOT hover paragraph');
  console.log('PASS 4: Full-width blocks & page margin bounds');

  // 5. Horizontally scrolled wide table (table width 1200 clipped by 760px wrapper -> visRight = 960)
  const scrollWrap = makeEl({ tagName: 'DIV', rect: makeRect(200, 1000, 760, 200) });
  const wideTable = makeEl({
    tagName: 'TABLE',
    rect: makeRect(80, 1000, 1200, 200), // scrolled left by 120px, extends past wrapper right
    closestMap: { '.tableWrapper': scrollWrap },
  });
  const wideTableInfo = {
    nodeType: 'table',
    parentType: 'doc',
    badge: 'Table',
    dom: wideTable,
    flushFrame: true,
  };
  const vis = blockMod.getBlockVisualRect(wideTableInfo);
  assert.equal(vis.left, 200, 'Scrolled table visLeft clamped to wrapper left');
  assert.equal(vis.right, 960, 'Scrolled table visRight clamped to wrapper right');
  assert.equal(blockMod.isPointWithinBlockHoverZone(wideTableInfo, 1050, 1100), false, 'Beyond visible wrapper right must NOT hover');
  console.log('PASS 5: Horizontally scrolled wide table clamping');

  console.log('ALL 5 Hover Hit-Bounds Tests PASSED!');
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
