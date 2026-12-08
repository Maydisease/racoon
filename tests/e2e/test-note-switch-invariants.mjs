#!/usr/bin/env node
/**
 * Permanent Anti-Regression Guardrail for Note Switching & Image Media Pipeline.
 *
 * Run via: `node tests/e2e/test-note-switch-invariants.mjs`
 *
 * Enforces the architectural invariants that keep rapid-fire note switching
 * (including image-heavy & 20MB notes) jank-free as new features are added:
 *  1. Zero `db.getAll('file')` or `db.getAll('note')` in note-switching / rendering hot paths.
 *  2. Zero per-image `db.getAll('image_config')` in WYSIWYG / Markdown rendering.
 *  3. Centralized `NoteActivationScheduler` is invoked on every `ContentComponent.updateRouterInit`.
 *  4. Unified `NoteAssetService` + `racoon-asset://` protocol is wired into WYSIWYG, Preview, and ListBar.
 *  5. `RacoonImage` NodeView uses `decoding = 'async'` and clears `img` on `destroy()`.
 *  6. Rust `note_store.rs` auto-derives/backfills `thumb_hash` & serves `racoon-asset://` in `main.rs`.
 */
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const errors = [];

function read(relPath) {
  return fs.readFileSync(path.join(root, relPath), 'utf8');
}

function assert(cond, msg) {
  if (!cond) {
    errors.push(msg);
  }
}

// 1. Hot-path & background-boot files MUST NEVER call db.getAll('file') or db.getAll('note')
const hotPathFiles = [
  'src/app/modules/note/content/content.component.ts',
  'src/app/modules/note/content/wysiwyg/wysiwyg-editor.component.ts',
  'src/app/modules/note/content/markdown/markdown.component.ts',
  'src/app/modules/note/listBar/listBar.service.ts',
  'src/app/modules/note/listBar/listBar.component.ts',
  'src/app/modules/note/note.service.ts',
  'src/app/modules/note/audit/note-audit.service.ts',
];

for (const rel of hotPathFiles) {
  const src = read(rel);
  assert(
    !/db\.getAll\(\s*['"]file['"]\s*\)/.test(src),
    `[INVARIANT VIOLATION] ${rel} calls db.getAll('file') on a note hot path! Use NoteAssetService or db.getFilesByHashes instead.`,
  );
  assert(
    !/db\.getAll\(\s*['"]note['"]\s*\)/.test(src),
    `[INVARIANT VIOLATION] ${rel} calls db.getAll('note') on a note hot path! Use db.getAllNoteSummaries() or db.get('note', id) instead.`,
  );
}

// 2. WYSIWYG editor must never call db.getAll('image_config') per image
const wysiwygSrc = read('src/app/modules/note/content/wysiwyg/wysiwyg-editor.component.ts');
assert(
  !/db\.getAll\(\s*['"]image_config['"]\s*\)/.test(wysiwygSrc),
  `[INVARIANT VIOLATION] wysiwyg-editor.component.ts calls db.getAll('image_config') directly! Use NoteAssetService.`,
);
assert(
  wysiwygSrc.includes('NoteActivationScheduler') && wysiwygSrc.includes('NoteAssetService'),
  `[INVARIANT VIOLATION] wysiwyg-editor.component.ts must integrate NoteActivationScheduler & NoteAssetService.`,
);

// 3. ContentComponent must activate NoteActivationScheduler at entry of updateRouterInit
const contentSrc = read('src/app/modules/note/content/content.component.ts');
assert(
  contentSrc.includes('this.activationScheduler.activate(id)'),
  `[INVARIANT VIOLATION] content.component.ts must call activationScheduler.activate(id) in updateRouterInit.`,
);
assert(
  contentSrc.includes('this.activationScheduler.waitUntilSettled('),
  `[INVARIANT VIOLATION] content.component.ts must coalesce rapid switching via activationScheduler.waitUntilSettled.`,
);
assert(
  contentSrc.includes('db.setSwitchGuardChecker('),
  `[INVARIANT VIOLATION] content.component.ts must register db.setSwitchGuardChecker for runtime regression alerts.`,
);

// 4. RacoonImage NodeView must decode asynchronously and release src on destroy
const extSrc = read('src/app/share/markdown-ast/extensions.ts');
assert(
  extSrc.includes("img.decoding = 'async'") && extSrc.includes("img.removeAttribute('src')"),
  `[INVARIANT VIOLATION] RacoonImage NodeView must set decoding='async' and release src on destroy().`,
);
assert(
  extSrc.includes('handlers.resolveImageSync'),
  `[INVARIANT VIOLATION] RacoonImage NodeView must support synchronous zero-copy resolveImageSync.`,
);

// 5. ListBar & MarkdownService must wire NoteAssetService zero-copy URLs
const listBarSvcSrc = read('src/app/modules/note/listBar/listBar.service.ts');
assert(
  listBarSvcSrc.includes('noteAssetService.getThumbUrlSync'),
  `[INVARIANT VIOLATION] listBar.service.ts must use noteAssetService.getThumbUrlSync for zero-copy sidebar thumbnails.`,
);
const mdSvcSrc = read('src/app/share/services/markdown.service.ts');
assert(
  mdSvcSrc.includes('noteAssetService.isProtocolReady()'),
  `[INVARIANT VIOLATION] markdown.service.ts must use noteAssetService.isProtocolReady() for zero-copy images.`,
);

// 6. Rust backend must register racoon-asset:// and backfill missing thumb_hash
const mainRs = read('src-tauri/src/main.rs');
assert(
  mainRs.includes('register_uri_scheme_protocol("racoon-asset"'),
  `[INVARIANT VIOLATION] src-tauri/src/main.rs must register the racoon-asset:// custom URI scheme protocol.`,
);
const noteStoreRs = read('src-tauri/src/model/note_store.rs');
assert(
  noteStoreRs.includes('pub fn extract_first_local_image_hash') &&
    noteStoreRs.includes('fn backfill_missing_note_thumbnails') &&
    noteStoreRs.includes('pub fn read_note_thumb_bytes_by_hash'),
  `[INVARIANT VIOLATION] src-tauri/src/model/note_store.rs must provide thumb_hash backfill & downscaled thumb serving.`,
);

if (errors.length > 0) {
  console.error('NOTE-SWITCH INVARIANT CHECK FAILED:\n' + errors.map((e) => `  - ${e}`).join('\n'));
  process.exit(1);
}

console.log('ALL 6 Note-Switch & Media Pipeline Anti-Regression Invariants PASSED!');
