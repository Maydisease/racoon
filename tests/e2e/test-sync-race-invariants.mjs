#!/usr/bin/env node
/**
 * Sync & Concurrency Race-Condition Anti-Regression Invariants
 *
 * Permanently guards the 8 structural invariants in cloud/web-shell/offline-sync.js
 * and cloud/web-shell/app.js that prevent mobile 5G self-conflicts, Yjs text duplication,
 * mid-typing rollbacks/jumps, and stale handshake/pull overwrites.
 *
 * Run: node tests/e2e/test-sync-race-invariants.mjs
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../..');

const offlineSyncPath = path.join(ROOT, 'cloud/web-shell/offline-sync.js');
const appJsPath = path.join(ROOT, 'cloud/web-shell/app.js');
const deskWysiwygPath = path.join(ROOT, 'src/app/modules/note/content/wysiwyg/wysiwyg-editor.component.ts');
const webWysiwygPath = path.join(ROOT, 'build/web-wysiwyg-entry.ts');

const offlineSync = fs.readFileSync(offlineSyncPath, 'utf8');
const appJs = fs.readFileSync(appJsPath, 'utf8');
const deskWysiwyg = fs.readFileSync(deskWysiwygPath, 'utf8');
const webWysiwyg = fs.readFileSync(webWysiwygPath, 'utf8');

const failures = [];
let passed = 0;

function check(name, cond, detail) {
  if (cond) {
    passed += 1;
    console.log(`  [PASS] ${name}`);
  } else {
    failures.push({ name, detail });
    console.error(`  [FAIL] ${name}\n         ${detail}`);
  }
}

console.log('Checking Sync & Concurrency Race-Condition Invariants...');

// 1. Per-entity push serialization lock in offline-sync.js
check(
  '1. offline-sync.js serializes pushMutation & flushOfflineOutbox per entity',
  /const\s+entityPushChains\s*=\s*new\s+Map\(\)/.test(offlineSync) &&
    /function\s+serializeEntityOp\s*\(/.test(offlineSync) &&
    /async\s+function\s+pushMutation[\s\S]{0,220}return\s+serializeEntityOp\(key,\s*async/.test(offlineSync) &&
    /async\s+function\s+flushOfflineOutbox[\s\S]{0,600}await\s+serializeEntityOp\(item\.k,\s*async/.test(offlineSync),
  'pushMutation and flushOfflineOutbox MUST both run inside serializeEntityOp(key, ...) so overlapping pushes for the same note never race with identical stale base_rev.'
);

// 2. baseRev must be read INSIDE the serialization lock, never before acquiring it
{
  const pushFnMatch = offlineSync.match(/async\s+function\s+pushMutation[\s\S]*?\n    \}/);
  const pushBody = pushFnMatch ? pushFnMatch[0] : '';
  const lockIdx = pushBody.indexOf('serializeEntityOp(');
  const baseRevIdx = pushBody.indexOf('state.cursorMap.get(key)');
  check(
    '2. pushMutation reads baseRev INSIDE serializeEntityOp lock',
    lockIdx >= 0 && baseRevIdx > lockIdx,
    'Reading state.cursorMap.get(key) before serializeEntityOp allows concurrent calls to capture identical stale base_rev.'
  );
}

// 3. Same-session self-conflict + identicalText protection in mergeNoteConflictAndPush
check(
  '3. mergeNoteConflictAndPush guards sameSessionOlder, sameSessionNewer & identicalText',
  /__writer_session:\s*localWriterSessionId/.test(offlineSync) &&
    /sameSessionOlder/.test(offlineSync) &&
    /sameSessionNewer/.test(offlineSync) &&
    /identicalText/.test(offlineSync) &&
    /if\s*\(skipStaleOverwrite\)/.test(offlineSync) &&
    /remoteActuallyChanged/.test(offlineSync),
  'Self-conflicts from the same browser session must never invoke mergeOfflineNoteYjsStates (causes text duplication like 如何拿到拿到) or show bogus offline-merge toasts.'
);

// 4. Unified single note persistence path (forbid parallel pushMutation inside onPersistDebounced)
{
  const persistMatch = appJs.match(/onPersistDebounced:\s*async[\s\S]*?\n      \},/);
  const persistBody = persistMatch ? persistMatch[0] : '';
  check(
    '4. webCollab.onPersistDebounced delegates to saveActiveNote(true) (no parallel pushMutation)',
    Boolean(persistBody) &&
      /saveActiveNote\(true\)/.test(persistBody) &&
      !/pushMutation\s*\(/.test(persistBody),
    'onPersistDebounced must NOT run its own parallel pushMutation with a separate Yjs snapshot; delegate to saveActiveNote(true) so there is only ONE serialized note persistence pipeline.'
  );
}

// 5. RacoonOfflineSyncFactory wiring uses fromRemote=true and applyMergedNoteToEditor
{
  const factoryMatch = appJs.match(/RacoonOfflineSyncFactory\.createController\(\{[\s\S]*?\n    \}\);/);
  const factoryBody = factoryMatch ? factoryMatch[0] : '';
  check(
    '5. OfflineSyncFactory passes fromRemote=true & editGen-aware applyMergedNoteToEditor',
    Boolean(factoryBody) &&
      /setActiveNoteContent:\s*\(txt,\s*fromRemote\s*=\s*true\)\s*=>\s*setActiveNoteContent\(txt,\s*fromRemote\)/.test(factoryBody) &&
      /applyMergedNoteToEditor:\s*\(\{/.test(factoryBody) &&
      /Y\.applyUpdate\(webCollab\.session\.doc/.test(factoryBody) &&
      /activeNoteEditGen\s*!==\s*editGen/.test(factoryBody),
    'Conflict merge callback must preserve live typing via Yjs applyUpdate (when collab active) or editGen-aware merge (when offline), and pass fromRemote=true.'
  );
}

// 6. saveActiveNote coalesces concurrent saves & protects live typing during network RTT
{
  const saveMatch = appJs.match(/window\.saveActiveNote\s*=\s*async\s+function\s+saveActiveNote[\s\S]*?\n  \};/);
  const saveBody = saveMatch ? saveMatch[0] : '';
  check(
    '6. saveActiveNote coalesces in-flight saves & never clobbers live draft after await',
    Boolean(saveBody) &&
      /if\s*\(noteSaveInFlightHash\s*===\s*targetHash\)/.test(saveBody) &&
      /const\s+startGen\s*=\s*activeNoteEditGen/.test(saveBody) &&
      /pushMutation\('note',\s*updated\.hash,\s*updated,\s*false,\s*\{\s*editGen:\s*startGen\s*\}\)/.test(saveBody) &&
      /userEditedDuringFlight/.test(saveBody) &&
      /noteSavePendingAfterFlight/.test(saveBody),
    'saveActiveNote must coalesce overlapping saves per note, pass editGen, and avoid overwriting state.notes with a stale snapshot if the user typed during RTT.'
  );
}

// 7. startWebNoteCollab & loadActiveNoteIntoEditor guard against stale handshake/async snapshots
check(
  '7. startWebNoteCollab & loadActiveNoteIntoEditor guard live edits during WS/editor init',
  /const\s+collabStartGen\s*=\s*activeNoteEditGen/.test(appJs) &&
    /userTypedDuringConnect\s*=\s*state\.activeNoteHash\s*===\s*hash\s*&&\s*activeNoteEditGen\s*!==\s*collabStartGen/.test(appJs) &&
    /onSeedEmpty:\s*\(seedDoc\)\s*=>\s*\{[\s\S]{0,400}getActiveNoteContent\(\)/.test(appJs) &&
    /ensureWebWysiwyg\(\)\.then\(\(ctrl\)\s*=>\s*\{[\s\S]{0,300}webWysiwyg\.loadedHash\s*!==\s*hash/.test(appJs),
  'Collab WS handshake and async editor initialization must never overwrite characters typed immediately after opening/creating a note.'
);

// 8. Pull batch & note-index echo must never clobber an actively edited dirty note
check(
  '8. applyCipherRecordsBatch & applyNoteIndexEvents protect dirty active note drafts',
  /isEditingActiveNote\s*=[\s\S]{0,220}webAutoSaveDirty\s*\|\|\s*noteSaveInFlightHash/.test(appJs) &&
    /deferCursorAdvance\s*=\s*true/.test(appJs) &&
    /isEditingThisNote\s*=[\s\S]{0,220}webAutoSaveDirty\s*\|\|\s*noteSaveInFlightHash/.test(appJs),
  'Background pull/index sync must not overwrite an actively edited dirty note or silently advance cursorMap past an unmerged remote revision.'
);

// 9. flushOfflineOutbox re-verifies outbox item freshness INSIDE serializeEntityOp
check(
  '9. flushOfflineOutbox guards against replaying stale outbox item after newer live push',
  /lastLivePushTsByKey/.test(offlineSync) &&
    /latestLiveTs\s*>=\s*itemTs/.test(offlineSync) &&
    /stillQueued/.test(offlineSync),
  'flushOfflineOutbox reads pending outbox before acquiring serializeEntityOp; it MUST re-check freshness inside the lock so a stale outbox item never overwrites a newer live push.'
);

// 10. Ephemeral trailing paragraph never broadcasts ghost collab cursors & survives remote collab patches cleanly
check(
  '10. Desktop & Web WYSIWYG isolate ephemeral trailing lines from collab cursor broadcast & remote patch',
  /inEphemeralTail/.test(deskWysiwyg) &&
    /preserveEphemeralTail/.test(deskWysiwyg) &&
    /inEphemeralTail/.test(webWysiwyg) &&
    /preserveEphemeralTail/.test(webWysiwyg),
  'Ephemeral trailing empty paragraphs must never broadcast ghost awareness cursors to peers, and applyRemoteMarkdown must reset/restore ephemeral tail cleanly without dirtying.'
);

// 11. Note hash immutability: Differences panel must NEVER overwrite note.hash, and Rust note_store must preserve existing non-empty hash
{
  const diffPanel = fs.readFileSync(
    path.join(ROOT, 'src/app/modules/note/content/diffContentPanel/diffContentPanel.component.ts'),
    'utf8'
  );
  const noteStoreRs = fs.readFileSync(
    path.join(ROOT, 'src-tauri/src/model/note_store.rs'),
    'utf8'
  );
  check(
    '11. Note hash immutability guard (diffContentPanel read-only + Rust update_note_core preserves non-empty hash)',
    !/db\.update\(\s*['"]note['"]/.test(diffPanel) &&
      /if\s+!existing_hash\.is_empty\(\)\s*\{[\s\S]{0,240}existing_hash\.to_string\(\)/.test(noteStoreRs),
    'Overwriting an existing note.hash breaks cross-device sync/collab identity and duplicates notes; diffContentPanel must never mutate DB and note_store::update_note_core must treat non-empty hash as immutable.'
  );
}

if (failures.length > 0) {
  console.error(`\nFAILED: ${failures.length} sync/race invariant(s) violated!`);
  process.exit(1);
}
console.log(`\nALL ${passed} Sync & Concurrency Race-Condition Invariants PASSED!`);
