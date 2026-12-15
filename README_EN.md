<div align="center">
  <img src="website/assets/app-icon.png" width="96" height="96" alt="Racoon App Icon" />
  <h1>Racoon</h1>
  <p><strong>A local-first macOS workspace built for speed and privacy</strong></p>
  <p>Notes, infinite whiteboard, bookmarks, and a 100k-entry password vault — local by default, zero-knowledge sync when you need it.</p>

  <p>
    <a href="./README.md">简体中文</a> · <strong>English</strong>
  </p>

  <p>
    <a href="https://maydisease.github.io/racoon/">Website & Interactive Demo</a> ·
    <a href="https://github.com/Maydisease/racoon-releases/releases/latest">Download for macOS</a> ·
    <a href="https://github.com/Maydisease/racoon-releases/releases">Changelog</a> ·
    <a href="./SECURITY.md">Security</a> ·
    <a href="./LICENSE">Apache-2.0</a>
  </p>

  <p>
    <img src="https://img.shields.io/badge/platform-macOS%20(Apple%20Silicon)%20%2B%20Web%20PWA-111111?style=flat-square" alt="Platform" />
    <img src="https://img.shields.io/badge/stack-Tauri%20(Rust)%20%2B%20Angular-111111?style=flat-square" alt="Tech Stack" />
    <img src="https://img.shields.io/badge/license-Apache--2.0-111111?style=flat-square" alt="License" />
  </p>

  <br />
  <img src="website/assets/shots/win-note.webp" alt="Racoon Workspace Preview" width="92%" />
</div>

<br />

## Why Racoon

Writing notes, sketching architecture diagrams, organizing bookmarks, and managing passwords on macOS usually means juggling four or five separate apps and trusting multiple third-party clouds. **Racoon** brings these daily workflows into a single native desktop app: **everything stays encrypted on your Mac and works offline out of the box; when you want cross-device access, deploy the sync backend to your own Cloudflare account for zero-knowledge E2EE sync and a mobile Web PWA.**

---

## Core Features

### Notes — Write freely, format effortlessly
- **Dual Editing Modes**: Switch seamlessly between a live WYSIWYG editor and Monaco Markdown source mode, with drag-to-reorder blocks.
- **AI Audit Workbench**: Detect duplicate or stale notes and review them one by one before trashing.
- **Racoon Daily**: Built-in AI news briefing with one-click saving to your local notes.
- **Local Markdown Reader**: Register Racoon as your default `.md` handler to open local Markdown files directly from Finder.

---

### Infinite Whiteboard — Think visually without walls
<p align="center">
  <img src="website/assets/shots/win-whiteboard.webp" alt="Racoon Infinite Whiteboard" width="90%" />
</p>

- **15 Node Types & 5 Built-in Templates**: Go from quick sticky notes and Kanban lists to full system architecture diagrams on one infinite canvas.
- **Global Quick Sticky**: Press `⌥⇧N` from any app to jot down a floating note; close it and it files itself into your whiteboard.
- **Offline Speech-to-Text**: Dictate directly onto the board — transcription runs locally on your Mac.
- **Connected with Notes**: Pull notes onto a whiteboard or turn a whiteboard back into a structured note.

---

### Password Vault — Credentials and 2FA at a glance
<p align="center">
  <img src="website/assets/shots/win-vault.webp" alt="Racoon Password Vault" width="90%" />
</p>

- **Canvas 2D Infinite Grid & Parallel Decryption**: Encrypted locally with **Argon2id + XChaCha20-Poly1305** and rendered via offscreen Canvas 2D tiles. On an M2 Max Mac, a release build unlocks and renders **100,000 test entries in ~1.5 seconds**.
- **Touch ID & Shoulder-Surfing Protection**: Unlock with Touch ID; secrets stay masked on the canvas and only appear inside a focused overlay card, automatically re-masking on mouse-out or after **30 seconds**, with concealed auto-clearing clipboard copies.
- **Built-in 2FA (TOTP)**: Live one-time codes sit alongside credentials on the same card.
- **Browser Auto-Fill, Security Audit & AI Text Import**: Pair with the Chrome extension behind Touch ID approval; audit weak, reused, or aged passwords locally; import messy credential notes with AI + strict verbatim source verification.

---

### Everyday Utilities

| Module | Highlights |
| :--- | :--- |
| **`⌘K` Global Search** | Jump straight to any note, whiteboard, bookmark, or vault item in milliseconds |
| **Bookmarks** | Sync Chrome profiles or import browser bookmarks, separated into custom workspaces |
| **12 Offline Dev Tools** | JSON formatter, Text Diff, Base64 / URL / MD5, AES / SM2 / SM3 / SM4, 2FA, and PNG-to-`.icns` converter with macOS 26 live previews |
| **Auto-Lock** | Touch ID & master password lock with instant `⇧⌘L` lock shortcut |
| **Signed Updates & Backups** | Ed25519 signature verification before installing updates; one-click encrypted `.racoonbak` snapshots and scheduled local backups |

<p align="center">
  <img src="website/assets/shots/win-bookmark.webp" alt="Bookmarks" width="48%" />
  &nbsp;
  <img src="website/assets/shots/win-tools.webp" alt="Developer Tools" width="48%" />
</p>

---

## Zero-Knowledge Cloud Sync & Real-Time Collaboration

### Your own cloud, strictly encrypted
- **Self-Hosted on Cloudflare Free Tier**: Deploy directly to your personal Cloudflare account (**Workers + D1 + R2 + Durable Objects**) with built-in free-tier quota stop-loss protection.
- **Client-Side Encryption Only**: Master passwords and keys never leave your device (`AES-256-GCM` / `XChaCha20-Poly1305`); Cloudflare only stores opaque ciphertext.
- **Instant Mobile Web PWA**: Deployment automatically ships your personal Web PWA with Passkey (WebAuthn PRF) biometric unlock and Add-to-Home-Screen support.
- **Optional mTLS Device Gate**: Enforce mutual TLS client certificates so only your enrolled devices can even reach the sync endpoints — or turn sync off anytime and stay 100% local.

### Real-Time Collaboration
- **Edit Together Across Mac & Phone**: Co-edit notes and whiteboards between macOS and the mobile Web PWA with live cursors, selections, and card drags.
- **Encrypted CRDT Merging**: Powered by end-to-end encrypted Yjs updates that converge cleanly even after offline edits.

---

## FAQ

<details>
<summary><strong>Which platforms are supported?</strong></summary>

Signed native builds are provided for **Apple Silicon macOS**. Once you configure self-hosted cloud sync, you can also access your workspace from any mobile or desktop browser as a **Web PWA**.
</details>

<details>
<summary><strong>Does Racoon work completely offline?</strong></summary>

Yes. Notes, whiteboards, bookmarks, the password vault, and all 12 developer utilities are stored locally on your Mac and work fully offline. Internet access is only required for optional cloud sync, Racoon Daily briefings, and online AI tools.
</details>

<details>
<summary><strong>How do I sync between my Mac and phone?</strong></summary>

Open **Settings → Cloud Sync** on your Mac and follow the guided deployment to your personal Cloudflare account. Then open your generated URL on your phone and unlock with your master password (or Passkey).
</details>

<details>
<summary><strong>How do I migrate data to a new Mac?</strong></summary>

Export an encrypted `.racoonbak` snapshot from your old Mac's backup settings, copy it to your new Mac, and restore in one click. Keep your backup file and master password safe.
</details>

---

## Development

### Prerequisites
- macOS 13+ with Xcode Command Line Tools
- Node.js 20+ and **Yarn 1.x** (`yarn`)
- Rust toolchain (`rustup` / `cargo`)

### Commands

```bash
# Install frontend dependencies
yarn install

# Run desktop app in development mode (Angular dev server :4200 + Tauri)
yarn tauri-dev

# Build production macOS .app and .dmg
yarn tauri-build

# Frontend type & template check
./node_modules/.bin/ngc -p tsconfig.app.json --noEmit

# Run Rust unit tests (Vault, Cloud Sync, Backup, Note Store, Updater, etc.)
cd src-tauri && cargo test --locked -- --test-threads=1

# Run sync race / chaos & note-switch anti-regression suites
yarn test:sync-races

# Preview the static website locally (http://127.0.0.1:4311)
python3 -m http.server 4311 --bind 127.0.0.1 --directory website
```

---

## Project Structure

```text
├── src/                  # Angular 17 desktop frontend (notes, whiteboard, bookmarks, dev tools, vault, settings)
├── src-tauri/            # Rust backend (SQLCipher, Vault crypto, Cloud Sync engine, Backup, Updater)
├── cloud/
│   ├── worker.mjs        # Self-hosted Cloudflare Worker + D1 + R2 + Durable Objects sync & collab backend
│   └── web-shell/        # Zero-knowledge Web / mobile PWA client
├── website/              # Static official website (auto-deployed to GitHub Pages)
├── build/                # Release build scripts, website UI sync & WKWebView benchmark tools
├── tests/                # End-to-end invariant, chaos sync & Worker test suites
└── .github/workflows/    # Signed macOS release & GitHub Pages deployment workflows
```

---

## Security & License

- See [SECURITY.md](./SECURITY.md) for the encryption architecture, self-compiled Touch ID security boundaries, and vulnerability disclosure process.
- Source code is licensed under the [Apache License 2.0](./LICENSE). See [NOTICE](./NOTICE) for copyright and third-party preview asset attribution.

---

## Community

- [LINUX DO](https://linux.do/): Share tips, discuss workflows, and report feedback.
