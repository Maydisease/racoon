#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$ROOT_DIR"

# Auto-detect a Python interpreter with Playwright installed
PY_BIN="${PLAYWRIGHT_PYTHON:-}"
if [ -z "$PY_BIN" ]; then
  for cand in \
    "$(command -v python3 2>/dev/null || true)" \
    "$HOME/.pyenv/versions/3.11.4/bin/python3" \
    "$HOME/.pyenv/shims/python3" \
    /opt/homebrew/bin/python3; do
    if [ -n "$cand" ] && [ -x "$cand" ] && "$cand" -c "import playwright" >/dev/null 2>&1; then
      PY_BIN="$cand"
      break
    fi
  done
fi

if [ -z "$PY_BIN" ]; then
  echo "ERROR: No Python with 'playwright' installed found. Set PLAYWRIGHT_PYTHON=/path/to/python3" >&2
  exit 1
fi

export NO_PROXY="127.0.0.1,localhost"
export no_proxy="127.0.0.1,localhost"
export E2E_OUT_DIR="${E2E_OUT_DIR:-/tmp/racoon-e2e-artifacts}"
mkdir -p "$E2E_OUT_DIR"

echo "==> JS syntax checks"
node --check cloud/worker.mjs
node --check cloud/web-shell/crypto-idb.js
node --check cloud/web-shell/ios-keyboard.js
node --check cloud/web-shell/offline-sync.js
node --check cloud/web-shell/bookmarks-web.js
node --check cloud/web-shell/vault-web.js
node --check cloud/web-shell/whiteboard-web.js
node --check cloud/web-shell/collab-core.js
node --check cloud/web-shell/app.js
node --check cloud/web-shell/sw.js
echo "==> Modular web-shell AST scope guard"
node tests/e2e/check-web-shell-scope.mjs
echo "==> Sync & concurrency race-condition static invariants"
node tests/e2e/test-sync-race-invariants.mjs
echo "==> Sync & collab chaos / boundary / 100-op fuzz unit tests"
node tests/e2e/test-sync-chaos-races.mjs
echo "==> Desktop theme registry, boot and interaction tokens"
node tests/e2e/test-theme-invariants.mjs
echo "==> Note-switch & media pipeline anti-regression invariants"
node tests/e2e/test-note-switch-invariants.mjs
echo "==> Desktop whiteboard diff-based history & Yjs undo/redo unit tests"
node tests/e2e/test_whiteboard_history_desktop.mjs

for suite in \
  tests/e2e/test_web_whiteboard.py \
  tests/e2e/test_unified_sync_bar.py \
  tests/e2e/test_cross_platform_e2e.py \
  tests/e2e/test_whiteboard_undo_redo.py \
  tests/e2e/test_v2220_features.py \
  tests/e2e/test_v2230_features.py \
  tests/e2e/test_v2240_features.py \
  tests/e2e/test_radial_wheel.py \
  tests/e2e/test_monaco_ios_paste.py \
  tests/e2e/test_ios_keyboard_layout.py \
  tests/e2e/test_offline_first_sync.py \
  tests/e2e/test_mobile_sync_race_e2e.py; do
  echo "==> Running $suite"
  "$PY_BIN" "$suite"
done

echo "==> ALL E2E SUITES PASSED!"
