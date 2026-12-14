# Racoon

Local-first, zero-knowledge encrypted macOS desktop workspace built with **Tauri (Rust)** and **Angular**, paired with an optional self-hosted **Cloudflare Workers + D1 + R2** sync backend & mobile PWA.

> **Platform**: macOS (Apple Silicon / Intel) + Mobile/Desktop Web PWA

---

## Core Features

- **Notes**：支持所见即所得（WYSIWYG）与 Monaco Markdown 双模式编辑、本地 Markdown 阅读器、自定义 `racoon-asset://` 异步加密图片管道、AI 笔记审计与多端实时协同（Yjs E2EE）。
- **Whiteboard**：无限画布白板（15 种节点类型、5 套内置模板、连线/手绘笔迹、本地图片/OCR、语音便签与实时协同）。
- **Password Vault**：基于 Argon2id + XChaCha20-Poly1305 的本地密码管理器，支持 10 万级条目的 Canvas 2D 无限画布渲染、TOTP 动态验证码、Touch ID 解锁、剪贴板防记录自动清空与 AI 文本结构化导入。
- **Bookmarks & Transform**：多空间瀑布流书签管理（支持 Chrome 书签同步）与 12 种常用编解码/加解密开发者工具。
- **Unified Backup**：本机定时/手动加密快照（`.racoonbak` 导出与去重存储）与云端每日快照统一时间线，一键恢复并自动同步多端。
- **Zero-Knowledge Cloud Sync & Web PWA**：一键部署到个人 Cloudflare 账号（Workers + D1 + R2 + Durable Objects，内置免费额度止损护盾），支持 Passkey (WebAuthn PRF) 生物识别解锁、mTLS 设备双向证书门禁与离线优先同步。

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

# Run desktop app in development mode (starts Angular dev server on :4200 + Tauri)
yarn tauri-dev

# Build production macOS .app and .dmg
yarn tauri-build

# Frontend typecheck (including Angular templates)
./node_modules/.bin/ngc -p tsconfig.app.json --noEmit

# Rust unit tests (Vault, Cloud Sync, Backup, Updater, OCR, Voice)
cd src-tauri && cargo test --locked -- --test-threads=1

# Note-switch performance anti-regression guard
node tests/e2e/test-note-switch-invariants.mjs
```

---

## Project Structure

```text
├── src/                  # Angular 17 desktop frontend (notes, whiteboard, vault, bookmarks, settings)
├── src-tauri/            # Rust backend (SQLCipher, Vault crypto, Cloud Sync engine, Backup, Updater)
├── cloud/
│   ├── worker.mjs        # Self-hosted Cloudflare Worker + D1 + R2 + Durable Object collab room
│   └── web-shell/        # Zero-knowledge Web / iOS PWA client
├── build/                # Release build scripts & WKWebView benchmark tools
├── scripts/              # Version bump & maintenance utilities
└── .github/workflows/    # Signed macOS release workflow
```

---

## Security

Please read [SECURITY.md](./SECURITY.md) for our encryption architecture, self-compiled Touch ID security boundary, and private vulnerability disclosure process.

## License

[Apache-2.0](./LICENSE) — see [NOTICE](./NOTICE) for copyright and third-party preview asset attribution.
