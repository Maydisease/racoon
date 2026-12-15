<div align="center">
  <img src="website/assets/app-icon.png" width="96" height="96" alt="Racoon App Icon" />
  <h1>Racoon</h1>
  <p><strong>一个顺手的 Mac 工作台</strong></p>
  <p>笔记、白板、书签和密码管理，本地优先，按需同步。</p>

  <p>
    <strong>简体中文</strong> · <a href="./README_EN.md">English</a>
  </p>

  <p>
    <a href="https://maydisease.github.io/racoon/">官网与交互演示</a> ·
    <a href="https://github.com/Maydisease/racoon-releases/releases/latest">下载 Mac 版</a> ·
    <a href="https://github.com/Maydisease/racoon-releases/releases">更新日志</a> ·
    <a href="./SECURITY.md">安全架构</a> ·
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

## 为什么做 Racoon

在 Mac 上写笔记、画白板、整理书签和管理密码，往往要在四五个应用之间来回切换，数据也被分散托管在各家服务器上。**Racoon** 把这些高频工作流整合进一个原生轻量的桌面工作台：**默认全部数据保存在本机，断网即用；需要跨设备时，部署到你自己的 Cloudflare 账号即可实现零知识端到端加密同步与手机 Web PWA 访问。**

---

## 核心功能

### 笔记 · 写下想法，随手排版
- **两种编辑方式**：在所见即所得（WYSIWYG）与 Monaco Markdown 源码之间随时切换，输入 Markdown 格式随写随现，拖动段落即可调整顺序。
- **AI 清理工作台**：自动找出重复、过期的笔记，逐篇预览并由你决定去留。
- **浣熊日报**：内置 AI 每日新闻简报，读到感兴趣的内容一键存为本地笔记。
- **本地 Markdown 阅读器**：可设为 `.md` 默认应用，双击系统里的 Markdown 文件直接打开阅读。

---

### 无限白板 · 想到哪，画到哪
<p align="center">
  <img src="website/assets/shots/win-whiteboard.webp" alt="Racoon Infinite Whiteboard" width="90%" />
</p>

- **15 种节点与 5 套内置模板**：从一张随手便签、看板清单到完整系统架构图，全在一张无限画布里完成。
- **全局桌面便签**：在任意应用里按 `⌥⇧N` 即可呼出独立便签记一笔，关闭后自动收进白板。
- **本机离线语音**：开口直接转文字，语音识别全程在本地运行。
- **与笔记互通**：可以把笔记拉进白板，也能把白板内容一键整理回一篇笔记。

---

### 密码库 · 账号和验证码，一眼找到
<p align="center">
  <img src="website/assets/shots/win-vault.webp" alt="Racoon Password Vault" width="90%" />
</p>

- **Canvas 2D 无限画布 & 极速解密**：全部条目按列平铺在同一张画布上，采用 Argon2id + XChaCha20-Poly1305 加密；在搭载 M2 Max 的 Mac 上，正式构建从点击解锁到加载 **100,000 条**测试数据约需 **1.5 秒**。
- **Touch ID 与安全防偷窥**：支持 Touch ID 解锁，点击浮起卡片查看明文，移开鼠标或 **30 秒**后自动遮住，剪贴板自动防记录清空。
- **内置 2FA（TOTP）**：动态验证码与账号密码同卡展示，无需再切手机找验证码。
- **浏览器填充 & 密码体检 & AI 文本导入**：搭配 Chrome 扩展经指纹验证自动填充；本地检测弱密码/重复密码/长期未换密码；支持 AI 结构化解析任意账号文本，逐条核对原文后安全入库。

---

### 更多常用工具

| 模块 | 简介 |
| :--- | :--- |
| **`⌘K` 全局搜索** | 笔记、白板、书签、密码库统一检索，敲几个字立刻定位 |
| **书签整理** | 同步 Chrome 或导入其他浏览器书签，按工作与生活多空间分组管理 |
| **12 个开发小工具** | JSON 格式化、文本 Diff、Base64 / URL / MD5、AES / SM2 / SM3 / SM4、2FA、PNG To Icon（含 macOS 26 实景预览），全部离线运行 |
| **离开自动上锁** | 支持 Touch ID 与主密码保护，按 `⇧⌘L` 随时锁屏 |
| **签名更新与整库备份** | 更新前自动校验数字签名；支持一键导出加密 `.racoonbak` 整库快照与定时备份 |

<p align="center">
  <img src="website/assets/shots/win-bookmark.webp" alt="Bookmarks" width="48%" />
  &nbsp;
  <img src="website/assets/shots/win-tools.webp" alt="Developer Tools" width="48%" />
</p>

---

## 零知识云同步与实时协同

### 用自己的云，按需同步
- **部署到个人 Cloudflare 账号**：基于 Workers + D1 + R2 + Durable Objects，内置免费额度止损保护。
- **设备端先加密，云端仅存密文**：主密码与密钥始终留在设备本地（AES-256-GCM 加密同步），服务端无法还原任何明文。
- **手机浏览器即开即用**：部署完成后自动附带专属 Web PWA 网址，支持 Passkey（WebAuthn PRF）生物识别解锁，可添加到手机主屏幕。
- **mTLS 设备证书门禁**：开启严格校验后，仅安装个人设备证书的终端可接入云端；随时关闭云同步即可切回纯本地模式。

### 接着写，一起画（实时协同）
- **多端同屏编辑**：Mac 桌面端与手机 Web 端同步编辑同一篇笔记或白板，实时显示协作者光标、选区与清单拖拽状态。
- **加密增量合并**：基于 Yjs 的端到端加密增量同步，每次变更先在本地加密再传输，双端自动无冲突合并。

---

## 常见问题

<details>
<summary><strong>哪些设备可以用 Racoon？</strong></summary>

桌面版提供适用于 Apple 芯片 Mac 的原生安装包。配置云同步后，还可以在手机浏览器中打开专属 Web 版，或添加到主屏幕作为 PWA 使用。
</details>

<details>
<summary><strong>不用云同步，断网也能用吗？</strong></summary>

可以。笔记、白板、书签、密码库与开发小工具全部保存在 Mac 本机，完全离线可用。仅跨设备云同步、浣熊日报和在线 AI 服务需要联网。
</details>

<details>
<summary><strong>如何让手机和 Mac 上的内容保持同步？</strong></summary>

在 Mac 的「设置 → 云同步」中按引导一键部署到你自己的 Cloudflare 账号，随后用手机打开生成的专属网址，输入主密码解锁即可查看与编辑。
</details>

<details>
<summary><strong>换 Mac 时，怎样带走我的数据？</strong></summary>

在旧 Mac 的备份设置中导出加密的 `.racoonbak` 整库备份文件，复制到新 Mac 后从备份一键恢复即可（请妥善保管备份文件与主密码）。
</details>

---

## 本地开发与构建

### 环境要求
- macOS 13+ 与 Xcode Command Line Tools
- Node.js 20+ 与 **Yarn 1.x**（`yarn`）
- Rust 工具链（`rustup` / `cargo`）

### 常用命令

```bash
# 安装前端依赖
yarn install

# 启动开发环境（自动启动 Angular 开发服务器 :4200 + Tauri 窗口）
yarn tauri-dev

# 构建 macOS 正式版 .app 与 .dmg
yarn tauri-build

# 前端类型与模板检查
./node_modules/.bin/ngc -p tsconfig.app.json --noEmit

# 运行 Rust 单元测试（密码库、云同步、备份、更新器等）
cd src-tauri && cargo test --locked -- --test-threads=1

# 笔记切换性能防回归测试
node tests/e2e/test-note-switch-invariants.mjs

# 预览本地官网（http://127.0.0.1:4311）
python3 -m http.server 4311 --bind 127.0.0.1 --directory website
```

---

## 项目结构

```text
├── src/                  # Angular 17 桌面端前端（笔记、白板、书签、编解码工具、密码库、设置）
├── src-tauri/            # Rust 原生后端（SQLCipher、密码库加密、云同步引擎、备份、更新器）
├── cloud/
│   ├── worker.mjs        # 自托管 Cloudflare Worker + D1 + R2 + Durable Objects 协同与同步后端
│   └── web-shell/        # 零知识 Web / 移动端 PWA 客户端
├── website/              # 官网静态站点（自动部署至 GitHub Pages）
├── build/                # 打包脚本、官网资源同步脚本与 WKWebView 压测工具
├── tests/                # 端到端不变量与 Worker 自动化测试
└── .github/workflows/    # macOS 签名发版与 GitHub Pages 自动部署工作流
```

---

## 安全与协议

- 安全模型、加密架构与漏洞披露流程请参阅 [SECURITY.md](./SECURITY.md)。
- 本项目源代码采用 [Apache License 2.0](./LICENSE) 开源，版权及第三方预览素材说明见 [NOTICE](./NOTICE)。

---

## 社区支持

- [LINUX DO](https://linux.do/)：交流使用经验、反馈问题与建议。
