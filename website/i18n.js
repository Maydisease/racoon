/* Racoon website zero-dependency tri-lingual i18n engine (zh-CN / zh-TW / en). */
(() => {
  'use strict';

  const STORAGE_KEY = 'racoon.website.locale';
  const LOCALES = ['zh-CN', 'zh-TW', 'en'];
  const IDX = { 'zh-CN': 0, 'zh-TW': 1, en: 2 };

  const DICT = {
    /* ---------- Meta & A11y ---------- */
    'meta.title': [
      'Racoon · 本地优先 Mac 工作台 — 笔记、无限白板、书签与密码库',
      'Racoon · 本機優先 Mac 工作台 — 筆記、無限白板、書籤與密碼庫',
      'Racoon · Local-First Mac Workspace — Notes, Whiteboard, Bookmarks & Vault',
    ],
    'meta.description': [
      'Racoon 是一款开源免费的 macOS 本地优先桌面工作台，集 Markdown / 所见即所得笔记、无限白板、书签整理、离线密码库（支持 Touch ID 与 2FA）与 12 个开发小工具于一体，支持自托管 Cloudflare 端到端加密云同步与手机 Web 实时协同。',
      'Racoon 是一款開源免費的 macOS 本機優先桌面工作台，集 Markdown / 所見即所得筆記、無限白板、書籤整理、離線密碼庫（支援 Touch ID 與 2FA）與 12 個開發小工具於一體，支援自託管 Cloudflare 端到端加密雲端同步與手機 Web 即時協作。',
      'Racoon is a free, open-source, local-first macOS workspace combining Markdown & WYSIWYG notes, an infinite whiteboard, bookmarks, an offline password vault (Touch ID & 2FA), and 12 dev utilities—with self-hosted Cloudflare E2EE sync and mobile Web PWA.',
    ],
    'meta.ogTitle': [
      'Racoon · 本地优先 Mac 工作台 — 笔记、无限白板、书签与密码库',
      'Racoon · 本機優先 Mac 工作台 — 筆記、無限白板、書籤與密碼庫',
      'Racoon · Local-First Mac Workspace — Notes, Whiteboard, Bookmarks & Vault',
    ],
    'meta.ogDescription': [
      '开源免费的 macOS 本地优先工作台：Markdown 笔记、无限白板、书签整理、离线密码库与自托管端到端加密云同步。',
      '開源免費的 macOS 本機優先工作台：Markdown 筆記、無限白板、書籤整理、離線密碼庫與自託管端到端加密雲端同步。',
      'Free, open-source, local-first macOS workspace: Markdown notes, infinite whiteboard, bookmarks, offline password vault, and self-hosted E2EE sync.',
    ],
    'meta.ogImageAlt': [
      'Racoon · 本地优先的 Mac 工作台界面预览',
      'Racoon · 本機優先的 Mac 工作台介面預覽',
      'Racoon · Local-First macOS Workspace Preview',
    ],
    'meta.ogLocale': ['zh_CN', 'zh_TW', 'en_US'],
    'a11y.skip': ['跳到正文', '跳到正文', 'Skip to content'],

    /* ---------- Navigation ---------- */
    'nav.aria': ['主导航', '主導覽', 'Primary navigation'],
    'nav.homeAria': ['Racoon 首页', 'Racoon 首頁', 'Racoon Home'],
    'nav.overview': ['概览', '概覽', 'Overview'],
    'nav.features': ['核心功能', '核心功能', 'Features'],
    'nav.note': ['笔记', '筆記', 'Notes'],
    'nav.whiteboard': ['无限白板', '無限白板', 'Whiteboard'],
    'nav.vault': ['密码库', '密碼庫', 'Vault'],
    'nav.more': ['书签与工具', '書籤與工具', 'Bookmarks & Tools'],
    'nav.cloud': ['云同步', '雲端同步', 'Cloud Sync'],
    'nav.collab': ['实时协同', '即時協作', 'Live Collab'],
    'nav.faq': ['常见问题', '常見問題', 'FAQ'],
    'nav.releases': ['更新日志', '更新日誌', 'Changelog'],
    'nav.githubAria': ['GitHub 开源仓库', 'GitHub 開源儲存庫', 'GitHub Repository'],
    'nav.download': ['下载', '下載', 'Download'],
    'nav.menuAria': ['导航菜单', '導覽選單', 'Navigation menu'],
    'nav.langAria': ['切换语言', '切換語言', 'Switch language'],

    /* ---------- Hero ---------- */
    'hero.h1a': ['一个顺手的', '順手好用的', 'A Calm, Native'],
    'hero.h1b': ['Mac 工作台', 'Mac 工作台', 'Mac Workspace'],
    'hero.leada': ['笔记、白板、书签和密码管理，', '筆記、白板、書籤與密碼管理，', 'Notes, whiteboard, bookmarks, and passwords — '],
    'hero.leadb': ['本地优先，按需同步。', '本機優先，按需同步。', 'local-first, sync on your terms.'],
    'hero.download': ['下载 Mac 版', '下載 Mac 版', 'Download for Mac'],
    'hero.watchDemo': ['观看演示', '觀看演示', 'Watch Demo'],
    'hero.dockAria': ['切换应用预览', '切換應用預覽', 'Switch app preview'],
    'hero.dock.note': ['笔记', '筆記', 'Notes'],
    'hero.dock.board': ['白板', '白板', 'Boards'],
    'hero.dock.bookmark': ['书签', '書籤', 'Bookmarks'],
    'hero.dock.vault': ['密码库', '密碼庫', 'Vault'],
    'hero.dock.tools': ['工具', '工具', 'Tools'],
    'hero.mascotAria': ['逗逗小浣熊', '逗逗小浣熊', 'Say hi to Racoon'],
    'hero.demoAria': ['Racoon 交互演示', 'Racoon 互動演示', 'Racoon interactive demo'],

    /* ---------- Note Section ---------- */
    'note.eyebrow': ['笔记', '筆記', 'Notes'],
    'note.h2a': ['写下想法，', '寫下想法，', 'Capture ideas,'],
    'note.h2b': ['随手排版', '隨手排版', 'format effortlessly'],
    'note.lead': [
      '输入 Markdown，格式随写随现。拖动段落就能调整顺序。',
      '輸入 Markdown，格式隨寫隨現。拖曳段落就能調整順序。',
      'Type Markdown and watch formatting appear live. Drag blocks to reorganize in seconds.',
    ],
    'note.demoAria': [
      '在笔记中编辑待办、代码块和表格',
      '在筆記中編輯待辦、程式碼區塊與表格',
      'Edit checklists, code blocks, and tables in Notes',
    ],
    'note.f1.title': ['两种编辑方式', '兩種編輯方式', 'Two Editing Modes'],
    'note.f1.desc': [
      '在所见即所得和 Markdown 源码之间随时切换。',
      '在所見即所得與 Markdown 原始碼之間隨時切換。',
      'Switch seamlessly between rich WYSIWYG editing and raw Markdown source.',
    ],
    'note.f2.title': ['AI 清理', 'AI 清理', 'AI Cleanup'],
    'note.f2.desc': [
      '找出重复、过期的笔记，逐篇决定去留。',
      '找出重複、過期的筆記，逐篇決定去留。',
      'Surface duplicate or stale notes and review every decision yourself.',
    ],
    'note.f3.title': ['浣熊日报', '浣熊日報', 'Racoon Daily'],
    'note.f3.desc': [
      '读到感兴趣的新闻，直接存为笔记。',
      '讀到感興趣的新聞，直接存為筆記。',
      'Read curated daily briefs and save any story straight to your notes.',
    ],

    /* ---------- Whiteboard Section ---------- */
    'wb.eyebrow': ['白板', '白板', 'Whiteboard'],
    'wb.h2a': ['想到哪，', '想到哪，', 'Think freely,'],
    'wb.h2b': ['画到哪', '畫到哪', 'map it out'],
    'wb.lead': [
      '15 种节点、5 套模板，从一张便签到一幅架构图。',
      '15 種節點、5 套範本，從一張便利貼到一幅架構圖。',
      '15 node types and 5 templates — from a quick sticky note to a full architecture diagram.',
    ],
    'wb.openBoards': ['打开看板列表', '開啟看板列表', 'Browse Boards'],
    'wb.sticky.title': ['发布前', '發布前', 'Before Release'],
    'wb.sticky.i1': ['✓ 核对更新日志', '✓ 核對更新日誌', '✓ Review changelog'],
    'wb.sticky.i2': ['✓ 生成安装包', '✓ 建置安裝包', '✓ Build installer'],
    'wb.sticky.i3': ['○ 在新 Mac 上验证', '○ 在新 Mac 上驗證', '○ Verify on fresh Mac'],
    'wb.palette.title': ['添加节点', '新增節點', 'Add Node'],
    'wb.palette.sticky': ['便签', '便利貼', 'Sticky'],
    'wb.palette.text': ['文本', '文字', 'Text'],
    'wb.palette.shape': ['形状', '形狀', 'Shape'],
    'wb.palette.image': ['图片', '圖片', 'Image'],
    'wb.palette.bookmark': ['书签', '書籤', 'Bookmark'],
    'wb.f1.title': ['全局便签', '全域便利貼', 'Global Sticky Notes'],
    'wb.f1.descHtml': [
      '在任何应用里按 <kbd>⌥</kbd><kbd>⇧</kbd><kbd>N</kbd> 就能记一笔，关掉后自动收进白板。',
      '在任何應用程式中按 <kbd>⌥</kbd><kbd>⇧</kbd><kbd>N</kbd> 就能記一筆，關閉後自動收進白板。',
      'Press <kbd>⌥</kbd><kbd>⇧</kbd><kbd>N</kbd> from any app to jot down a note — close it and it files into your board.',
    ],
    'wb.f2.title': ['离线语音', '離線語音', 'Offline Voice'],
    'wb.f2.desc': [
      '开口直接转文字，识别全程都在本机跑。',
      '開口直接轉文字，辨識全程都在本機執行。',
      'Speak naturally to transcribe ideas — speech recognition runs entirely on your Mac.',
    ],
    'wb.f3.title': ['与笔记互通', '與筆記互通', 'Connected to Notes'],
    'wb.f3.desc': [
      '可以把笔记拉进白板，也能把白板整理回一篇笔记。',
      '可以把筆記拉進白板，也能把白板整理回一篇筆記。',
      'Drop notes onto the canvas or distill an entire board back into a structured note.',
    ],

    /* ---------- Vault Section ---------- */
    'vault.eyebrow': ['密码库', '密碼庫', 'Password Vault'],
    'vault.h2a': ['账号和验证码，', '帳號與驗證碼，', 'Passwords & 2FA,'],
    'vault.h2b': ['一眼找到', '一眼找到', 'at a glance'],
    'vault.lead': [
      '用 Touch ID 解锁，在一张画布上查找、复制和填充密码。',
      '用 Touch ID 解鎖，在一張畫布上尋找、複製與填入密碼。',
      'Unlock with Touch ID to browse, copy, and autofill credentials on one spatial canvas.',
    ],
    'vault.cap1': [
      '全部条目，按列排在同一张画布',
      '全部項目，按欄排在同一張畫布',
      'Every entry arranged on one spatial canvas',
    ],
    'vault.cap2': [
      '点按显示密码，移开自动遮住',
      '點按顯示密碼，移開自動遮蔽',
      'Click to reveal, auto-masks when you leave',
    ],
    'vault.stat1.val': ['100,000', '100,000', '100,000'],
    'vault.stat1.label': ['条测试数据', '筆測試資料', 'Benchmark entries'],
    'vault.stat2.val': ['约 1.5 秒', '約 1.5 秒', '~1.5 s'],
    'vault.stat2.label': ['解锁并加载完成*', '解鎖並載入完成*', 'Unlock to ready*'],
    'vault.stat3.val': ['30 秒', '30 秒', '30 s'],
    'vault.stat3.label': ['后自动隐藏明文', '後自動隱藏明文', 'Auto-hide plaintext'],
    'vault.footnote': [
      '* 在搭载 M2 Max 的 Mac 上，正式构建从点击解锁到显示 10 万条测试数据约需 1.5 秒。实际用时随设备和数据而异。',
      '* 在搭載 M2 Max 的 Mac 上，正式建置從點擊解鎖到顯示 10 萬筆測試資料約需 1.5 秒。實際耗時依裝置與資料而異。',
      '* Measured on a Mac with M2 Max in a release build, from clicking unlock to rendering 100,000 benchmark entries (~1.5 s). Actual time varies by hardware and vault size.',
    ],
    'vault.f1.title': ['内置 2FA', '內建 2FA', 'Built-in 2FA'],
    'vault.f1.desc': [
      'TOTP 验证码和密码放在同一张卡上，不用再切手机。',
      'TOTP 驗證碼與密碼放在同一張卡上，不用再切手機。',
      'Live TOTP codes sit right beside your password — no reaching for your phone.',
    ],
    'vault.f2.title': ['浏览器填充', '瀏覽器填入', 'Browser Autofill'],
    'vault.f2.desc': [
      '搭配 Chrome 扩展自动填写，先过指纹再放行。',
      '搭配 Chrome 擴充功能自動填寫，先過指紋再放行。',
      'Pair with the Chrome extension to autofill only after Touch ID verification.',
    ],
    'vault.f3.title': ['密码体检', '密碼健檢', 'Security Audit'],
    'vault.f3.desc': [
      '在本机检查弱密码、重复密码和长期未换的密码。',
      '在本機檢查弱密碼、重複密碼與長期未換的密碼。',
      'Detect weak, reused, and aging passwords completely offline on your Mac.',
    ],
    'vault.f4.title': ['文本导入', '文字匯入', 'Smart Text Import'],
    'vault.f4.desc': [
      '用 AI 整理账号文本，核对原文后再导入。',
      '用 AI 整理帳號文字，核對原文後再匯入。',
      'Parse messy credential text with AI, verified line-by-line against your source.',
    ],

    /* ---------- More / Bento Section ---------- */
    'more.h2': ['还有这些常用工具', '還有這些常用工具', 'And Essential Everyday Tools'],
    'more.spot.titleHtml': [
      '按 <kbd>⌘</kbd><kbd>K</kbd> 全局搜索',
      '按 <kbd>⌘</kbd><kbd>K</kbd> 全域搜尋',
      'Press <kbd>⌘</kbd><kbd>K</kbd> to Search Everything',
    ],
    'more.spot.desc': [
      '笔记、白板、书签、密码库，敲几个字立刻定位。',
      '筆記、白板、書籤、密碼庫，敲幾個字立刻定位。',
      'Jump straight to any note, board, bookmark, or password in a few keystrokes.',
    ],
    'more.bm.title': ['书签整理', '書籤整理', 'Bookmark Manager'],
    'more.bm.desc': [
      '同步 Chrome 或导入其他浏览器书签，按工作和生活分开看。',
      '同步 Chrome 或匯入其他瀏覽器書籤，按工作與生活分開瀏覽。',
      'Sync Chrome or import from any browser, organized cleanly by workspace.',
    ],
    'more.tools.title': ['12 个开发小工具', '12 個開發小工具', '12 Developer Utilities'],
    'more.tools.desc': [
      '编解码、哈希、加解密、文本比对，全在本机运行。',
      '編解碼、雜湊、加解密、文字比對，全在本機執行。',
      'JSON, Base64, hashes, crypto, and text diff — all running locally.',
    ],
    'more.lock.title': ['离开自动上锁', '離開自動上鎖', 'Auto-Lock on Idle'],
    'more.lock.descHtml': [
      '支持 Touch ID 与主密码，按 <kbd>⇧</kbd><kbd>⌘</kbd><kbd>L</kbd> 立刻锁屏。',
      '支援 Touch ID 與主密碼，按 <kbd>⇧</kbd><kbd>⌘</kbd><kbd>L</kbd> 立刻鎖定。',
      'Supports Touch ID and master password. Press <kbd>⇧</kbd><kbd>⌘</kbd><kbd>L</kbd> to lock instantly.',
    ],
    'more.update.title': ['签名更新', '簽章更新', 'Signed Updates'],
    'more.update.desc': [
      '安装更新前，自动校验更新包的数字签名。',
      '安裝更新前，自動校驗更新包的數位簽章。',
      'Every update package is cryptographically verified before installing.',
    ],
    'more.backup.title': ['整库备份', '整庫備份', 'Full Encrypted Backup'],
    'more.backup.desc': [
      '一键把全部数据打个包，随时在本机恢复。',
      '一鍵將全部資料打包，隨時在本機還原。',
      'Export your entire workspace into one encrypted archive and restore anytime.',
    ],
    'more.md.title': ['Markdown 阅读', 'Markdown 閱讀', 'Markdown Reader'],
    'more.md.desc': [
      '设为 .md 默认应用，双击文件直接打开看。',
      '設為 .md 預設應用程式，雙擊檔案直接開啟閱讀。',
      'Set Racoon as your default .md viewer and open any file with a double-click.',
    ],

    /* ---------- Cloud Sync & E2EE ---------- */
    'cloud.eyebrow': ['云同步', '雲端同步', 'Cloud Sync'],
    'cloud.h2a': ['用自己的云，', '用自己的雲，', 'Your own cloud,'],
    'cloud.h2b': ['按需同步', '按需同步', 'synced on demand'],
    'cloud.lead': [
      '部署到自己的 Cloudflare 账号。设备先加密，云端只存密文。',
      '部署到自己的 Cloudflare 帳號。裝置先加密，雲端只存密文。',
      'Deploy to your own Cloudflare account. Encrypted on device — the cloud stores ciphertext only.',
    ],
    'cloud.chip': ['仅传输密文', '僅傳輸密文', 'Ciphertext only'],
    'cloud.privacySummary': ['了解端到端加密', '了解端對端加密', 'How End-to-End Encryption Works'],
    'cloud.e2eeAria': [
      '云同步端到端加密原理：明文在你的 Mac 上经 AES-256-GCM 加密后可选用 mTLS 设备验证后上传至你的 Cloudflare 账号，云端仅保存密文，另一台设备拉取后在本地使用主密码解密',
      '雲端同步端對端加密原理：明文在你的 Mac 上經 AES-256-GCM 加密後，可選用 mTLS 裝置驗證並上傳至你的 Cloudflare 帳號，雲端僅保存密文，另一台裝置拉取後在本機使用主密碼解密',
      'End-to-end encryption architecture: plaintext is encrypted with AES-256-GCM on your Mac, optionally verified via mTLS, and uploaded to your Cloudflare account as ciphertext only. Another device pulls and decrypts locally using your master password.',
    ],
    'cloud.e2eeTag': ['零知识端到端加密原理', '零知識端對端加密原理', 'Zero-Knowledge E2EE Architecture'],
    'cloud.e2eeSub': ['密钥留在设备上', '金鑰留在裝置上', 'Keys stay on your devices'],
    'cloud.svg.mac': ['你的 Mac', '你的 Mac', 'Your Mac'],
    'cloud.svg.enclave': ['本机安全区', '本機安全區', 'Local Zone'],
    'cloud.svg.plaintext': ['明文数据', '明文資料', 'Plaintext'],
    'cloud.svg.encrypt': ['本地加密', '本機加密', 'Local Encrypt'],
    'cloud.svg.keysLocal': ['主密码与密钥仅留本机', '主密碼與金鑰僅留本機', 'Keys stay on your device'],
    'cloud.svg.mtls': ['mTLS 证书', 'mTLS 憑證', 'mTLS Cert'],
    'cloud.svg.cf': ['你的 Cloudflare', '你的 Cloudflare', 'Your Cloudflare'],
    'cloud.svg.cfSub': ['Workers · D1 · R2（无密钥）', 'Workers · D1 · R2（無金鑰）', 'Workers · D1 · R2 (No Keys)'],
    'cloud.svg.d1': ['D1 同步记录', 'D1 同步紀錄', 'D1 Sync Records'],
    'cloud.svg.r2': ['R2 加密附件', 'R2 加密附件', 'R2 Encrypted Files'],
    'cloud.svg.noDecrypt': ['服务端始终无法还原明文', '伺服器始終無法還原明文', 'Server cannot read plaintext'],
    'cloud.svg.trusted': ['授权设备', '授權裝置', 'Trusted Device'],
    'cloud.svg.otherDevice': ['手机 / 另一台 Mac', '手機 / 另一台 Mac', 'Phone / Mac'],
    'cloud.svg.decrypt': ['本地解密', '本機解密', 'Local Decrypt'],
    'cloud.svg.restored': ['还原明文', '還原明文', 'Decrypted'],
    'cloud.svg.unlockLocal': ['输入主密码本地解密', '輸入主密碼本機解密', 'Decrypt locally with password'],
    'cloud.f1.title': ['自己的云空间', '自己的雲端空間', 'Your Own Cloud'],
    'cloud.f1.desc': [
      '使用 Cloudflare 的计算和存储服务，内置配额保护。',
      '使用 Cloudflare 的運算與儲存服務，內建配額保護。',
      'Runs on your own Cloudflare Workers, D1, and R2 with built-in quota protection.',
    ],
    'cloud.f2.title': ['手机浏览器可用', '手機瀏覽器可用', 'Mobile Web Ready'],
    'cloud.f2.desc': [
      '部署完自带专属网址，手机打开就是 Web 版，也能添加到主屏幕。',
      '部署完自帶專屬網址，手機開啟就是 Web 版，也能加到主畫面。',
      'Deploys with a private URL — open on your phone or add to Home Screen as a PWA.',
    ],
    'cloud.f3.title': ['设备证书门禁', '裝置憑證門禁', 'Device mTLS Gate'],
    'cloud.f3.desc': [
      '开启严格校验后，只有装了 mTLS 证书的设备能接入。',
      '開啟嚴格校驗後，只有安裝了 mTLS 憑證的裝置能接入。',
      'Enable strict verification so only devices with your mTLS client certificate can connect.',
    ],
    'cloud.f4.title': ['随时切回纯本地', '隨時切回純本機', 'Go Offline Anytime'],
    'cloud.f4.desc': [
      '关闭云同步后，Mac 上的内容仍能照常使用。',
      '關閉雲端同步後，Mac 上的內容仍能照常使用。',
      'Turn off cloud sync whenever you like — everything on your Mac keeps working.',
    ],

    /* ---------- Live Collab ---------- */
    'collab.eyebrow': ['实时协同', '即時協作', 'Live Collaboration'],
    'collab.h2a': ['接着写，', '接著寫，', 'Keep writing,'],
    'collab.h2b': ['一起画', '一起畫', 'sketch together'],
    'collab.lead': [
      '在 Mac 和手机上同步编辑笔记与白板，实时看到彼此的改动。',
      '在 Mac 與手機上同步編輯筆記與白板，即時看見彼此的變更。',
      'Co-edit notes and whiteboards across Mac and mobile Web with live presence.',
    ],
    'collab.tabsAria': ['切换协同场景', '切換協作場景', 'Switch collaboration scene'],
    'collab.tab.note': ['笔记', '筆記', 'Notes'],
    'collab.tab.wb': ['白板', '白板', 'Whiteboard'],
    'collab.badge.phone': ['手机 Web 端', '手機 Web 端', 'Mobile Web'],
    'collab.badge.mac': ['Mac 桌面端', 'Mac 桌面端', 'Mac Desktop'],
    'collab.stepsAria': ['协同步骤', '協作步驟', 'Collaboration steps'],
    'collab.step0.note': ['同屏光标定位', '同屏游標定位', 'Live peer cursor'],
    'collab.step0.wb': ['实时显示协作者光标', '即時顯示協作者游標', 'Live collaborator cursors'],
    'collab.step1.note': ['实时勾选与写入', '即時勾選與寫入', 'Live checks & edits'],
    'collab.step1.wb': ['跨列拖拽卡片同步', '跨欄拖曳卡片同步', 'Cross-column card sync'],
    'collab.step2.note': ['增量高亮自动合并', '增量高亮自動合併', 'Conflict-free delta merge'],
    'collab.step2.wb': ['清单进度双端一致', '清單進度雙端一致', 'Synced checklist progress'],
    'collab.f1.title': ['一起写笔记', '一起寫筆記', 'Co-Edit Notes'],
    'collab.f1.desc': [
      'Mac 与手机 Web 端同步编辑同一篇笔记，实时显示对方光标、选区与行号。',
      'Mac 與手機 Web 端同步編輯同一篇筆記，即時顯示對方游標、選區與行號。',
      'Edit the same note on Mac and mobile Web with live cursors, selections, and line indicators.',
    ],
    'collab.f2.title': ['一起画白板', '一起畫白板', 'Co-Sketch Boards'],
    'collab.f2.desc': [
      '拖动便签、勾选清单，在画布上看到对方的光标。',
      '拖曳便利貼、勾選清單，在畫布上看到對方的游標。',
      'Move sticky notes, check off items, and follow collaborator cursors in real time.',
    ],
    'collab.f3.title': ['加密同步', '加密同步', 'Encrypted Sync'],
    'collab.f3.desc': [
      '两边的改动自动合并。每次同步都先在设备上加密。',
      '兩邊的變更自動合併。每次同步都先在裝置上加密。',
      'Changes merge automatically, and every payload is encrypted before leaving your device.',
    ],

    /* ---------- FAQ ---------- */
    'faq.h2': ['常见问题', '常見問題', 'FAQ'],
    'faq.q1': ['哪些设备可以用 Racoon？', '哪些裝置可以使用 Racoon？', 'Which devices support Racoon?'],
    'faq.a1': [
      '桌面版提供适用于 Apple 芯片 Mac 的安装包。配置云同步后，还能在手机浏览器中打开自己的 Web 版，或把它添加到主屏幕。',
      '桌面版提供適用於 Apple 晶片 Mac 的安裝包。設定雲端同步後，還能在手機瀏覽器中開啟自己的 Web 版，或加到主畫面。',
      'The desktop app ships for Apple Silicon Macs. Once Cloud Sync is deployed, you can also open your private Web app in any mobile browser or add it to your Home Screen.',
    ],
    'faq.q2': ['不用云同步，断网也能用吗？', '不用雲端同步，離線也能用嗎？', 'Does Racoon work completely offline?'],
    'faq.a2': [
      '可以。笔记、白板、书签和密码库都保存在 Mac 上，离线也能打开和编辑。跨设备同步、浣熊日报和在线 AI 服务需要联网。',
      '可以。筆記、白板、書籤與密碼庫都保存在 Mac 上，離線也能開啟與編輯。跨裝置同步、浣熊日報與線上 AI 服務則需要連線。',
      'Yes. Notes, whiteboards, bookmarks, and your password vault all live locally on your Mac and work offline. Internet access is only needed for cloud sync, Racoon Daily, and online AI features.',
    ],
    'faq.q3': ['如何让手机和 Mac 上的内容保持同步？', '如何讓手機與 Mac 上的內容保持同步？', 'How do I sync between my phone and Mac?'],
    'faq.a3': [
      '在 Mac 的「设置」中打开「云同步」，按提示部署到自己的 Cloudflare 账号。用手机打开部署后生成的网址，解锁后就能查看和编辑。',
      '在 Mac 的「設定」中開啟「雲端同步」，依提示部署到自己的 Cloudflare 帳號。用手機開啟部署後產生的網址，解鎖後就能瀏覽與編輯。',
      'Open Settings → Cloud Sync on your Mac and follow the guided deployment to your Cloudflare account. Open your private URL on your phone and unlock to view and edit.',
    ],
    'faq.q4': ['换 Mac 时，怎样带走我的数据？', '換 Mac 時，如何帶走我的資料？', 'How do I move my data to a new Mac?'],
    'faq.a4': [
      '在旧 Mac 的备份设置中导出加密的 .racoonbak 文件，复制到新 Mac 后再从备份恢复。请妥善保管备份文件和解密所需的密码。',
      '在舊 Mac 的備份設定中匯出加密的 .racoonbak 檔案，複製到新 Mac 後再從備份還原。請妥善保管備份檔案與解密所需的密碼。',
      'Export an encrypted .racoonbak archive from Backup settings on your old Mac, copy it to your new Mac, and restore it there. Keep your backup file and encryption password safe.',
    ],

    /* ---------- Download CTA & Footer & Viewer ---------- */
    'get.h2': ['在 Mac 上打开 Racoon', '在 Mac 上開啟 Racoon', 'Get Racoon for Mac'],
    'get.lead': ['适用于搭载 Apple 芯片的 Mac', '適用於搭載 Apple 晶片的 Mac', 'Built for Apple Silicon Macs'],
    'foot.top': ['回到顶部', '回到頂部', 'Back to top'],
    'viewer.title': ['应用演示', '應用演示', 'App Demo'],
    'viewer.closeAria': ['关闭预览', '關閉預覽', 'Close preview'],
    'viewer.regionAria': ['应用演示', '應用演示', 'App demo'],
    'viewer.prevAria': ['上个功能', '上一個功能', 'Previous feature'],
    'viewer.playAria': ['播放', '播放', 'Play'],
    'viewer.pauseAria': ['暂停', '暫停', 'Pause'],
    'viewer.nextAria': ['下个功能', '下一個功能', 'Next feature'],

    /* ---------- Whiteboard Templates (app-ui.js) ---------- */
    'ui.color.amber': ['暖黄', '暖黃', 'Amber'],
    'ui.color.rose': ['玫粉', '玫粉', 'Rose'],
    'ui.color.mint': ['薄荷', '薄荷', 'Mint'],
    'ui.color.sky': ['天蓝', '天藍', 'Sky'],
    'ui.color.violet': ['丁香', '丁香', 'Violet'],
    'ui.color.slate': ['石墨', '石墨', 'Slate'],
    'ui.frame.slate': ['石墨', '石墨', 'Slate'],
    'ui.frame.sky': ['天蓝', '天藍', 'Sky'],
    'ui.frame.mint': ['薄荷', '薄荷', 'Mint'],
    'ui.frame.amber': ['琥珀', '琥珀', 'Amber'],
    'ui.frame.rose': ['玫粉', '玫粉', 'Rose'],
    'ui.frame.violet': ['紫罗兰', '紫羅蘭', 'Violet'],

    'ui.tpl.brainstorm.name': ['头脑风暴辐射图', '腦力激盪輻射圖', 'Brainstorm Radial Map'],
    'ui.tpl.brainstorm.sub': [
      '中心主题 + 四色分支，选中节点后按 Tab / Enter 可继续展开脑图',
      '中心主題 + 四色分支，選取節點後按 Tab / Enter 可繼續展開心智圖',
      'Central topic + 4 branches. Select a node and press Tab / Enter to expand.',
    ],
    'ui.tpl.brainstorm.badge': ['思维发散', '思維發散', 'Ideation'],
    'ui.tpl.brainstorm.center': ['核心主题', '核心主題', 'Core Theme'],
    'ui.tpl.brainstorm.s1': [
      '方向一：核心目标\n\n要解决什么本质问题？',
      '方向一：核心目標\n\n要解決什麼本質問題？',
      '1 · Core Goal\n\nWhat is the real\nproblem to solve?',
    ],
    'ui.tpl.brainstorm.s2': [
      '方向二：关键约束\n\n时间、资源与技术边界',
      '方向二：關鍵約束\n\n時間、資源與技術邊界',
      '2 · Constraints\n\nTime, resources, and\ntechnical bounds',
    ],
    'ui.tpl.brainstorm.s3': [
      '方向三：灵感与参考\n\n竞品亮点或用户原话',
      '方向三：靈感與參考\n\n競品亮點或用戶原話',
      '3 · Inspiration\n\nReference ideas and\nuser feedback',
    ],
    'ui.tpl.brainstorm.s4': [
      '方向四：下一步行动\n\n最小可验证方案 (MVP)',
      '方向四：下一步行動\n\n最小可驗證方案 (MVP)',
      '4 · Next Steps\n\nSmallest testable\nMVP approach',
    ],

    'ui.tpl.kanban.name': ['任务看板（Kanban）', '任務看板（Kanban）', 'Task Kanban Board'],
    'ui.tpl.kanban.sub': [
      '待办 / 进行中 / 已完成三列分区，拖动 Frame 即可整列移动',
      '待辦 / 進行中 / 已完成三欄分區，拖曳 Frame 即可整欄移動',
      'Backlog / In Progress / Done columns. Drag a frame to move an entire column.',
    ],
    'ui.tpl.kanban.badge': ['项目推进', '專案推進', 'Workflow'],
    'ui.tpl.kanban.f1': ['待办 Backlog', '待辦 Backlog', 'Backlog'],
    'ui.tpl.kanban.f2': ['进行中 In Progress', '進行中 In Progress', 'In Progress'],
    'ui.tpl.kanban.f3': ['已完成 Done', '已完成 Done', 'Done'],
    'ui.tpl.kanban.s1': [
      'P0 · 拆解核心需求与验收标准',
      'P0 · 拆解核心需求與驗收標準',
      'P0 · Break down core\nrequirements & criteria',
    ],
    'ui.tpl.kanban.s2': [
      'P1 · 补充设计稿与边界用例',
      'P1 · 補充設計稿與邊界用例',
      'P1 · Add mockups and\nedge-case coverage',
    ],
    'ui.tpl.kanban.clTitle': ['本周迭代重点', '本週迭代重點', 'Sprint Focus'],
    'ui.tpl.kanban.cl1': ['完成技术方案评审', '完成技術方案評審', 'Review technical design'],
    'ui.tpl.kanban.cl2': ['联调核心主流程', '聯調核心主流程', 'Verify core user flow'],
    'ui.tpl.kanban.cl3': ['回归关键路径与性能', '回歸關鍵路徑與效能', 'Regression & perf check'],
    'ui.tpl.kanban.s3': [
      '已上线 · 项目立项与环境准备完成',
      '已上線 · 專案立項與環境準備完成',
      'Shipped · Kickoff and\nenv setup complete',
    ],

    'ui.tpl.arch.name': ['系统架构蓝图', '系統架構藍圖', 'System Architecture'],
    'ui.tpl.arch.sub': [
      '接入层 / 核心服务 / 数据与存储三层拓扑，配合演示模式汇报方案',
      '接入層 / 核心服務 / 資料與儲存三層拓撲，搭配簡報模式匯報方案',
      'Edge, Core Services, and Storage layers ready for design reviews.',
    ],
    'ui.tpl.arch.badge': ['技术设计', '技術設計', 'Architecture'],
    'ui.tpl.arch.f1': ['01 · 客户端与接入层', '01 · 客戶端與接入層', '01 · Client & Edge Layer'],
    'ui.tpl.arch.f2': ['02 · 核心业务服务层', '02 · 核心業務服務層', '02 · Core Service Layer'],
    'ui.tpl.arch.f3': ['03 · 存储与基础设施层', '03 · 儲存與基礎設施層', '03 · Storage & Infrastructure'],
    'ui.tpl.arch.n1': ['Web / Desktop 客户端', 'Web / Desktop 客戶端', 'Web / Desktop Client'],
    'ui.tpl.arch.n2': ['API Gateway / 鉴权', 'API Gateway / 鑑權', 'API Gateway / Auth'],
    'ui.tpl.arch.n3': ['核心领域服务 A', '核心領域服務 A', 'Core Domain Service A'],
    'ui.tpl.arch.n4': ['异步任务 / 事件引擎', '非同步任務 / 事件引擎', 'Async Worker / Events'],
    'ui.tpl.arch.n5': ['主数据库 (SQLite / PG)', '主資料庫 (SQLite / PG)', 'Primary DB (SQLite / PG)'],
    'ui.tpl.arch.n6': ['缓存 / 对象存储 / 索引', '快取 / 物件儲存 / 索引', 'Cache / Object Store'],

    'ui.tpl.meeting.name': ['会议纪要与行动项', '會議紀要與行動項', 'Meeting Notes & Actions'],
    'ui.tpl.meeting.sub': [
      '议程背景 + 讨论记录 + 行动清单，会后可一键汇总沉淀为 Racoon 笔记',
      '議程背景 + 討論紀錄 + 行動清單，會後可一鍵彙整沉澱為 Racoon 筆記',
      'Agenda, notes, and action items — summarize into a Racoon note in one click.',
    ],
    'ui.tpl.meeting.badge': ['会议协同', '會議協作', 'Meetings'],
    'ui.tpl.meeting.f1': ['会议纪要 · YYYY-MM-DD', '會議紀要 · YYYY-MM-DD', 'Meeting Notes · YYYY-MM-DD'],
    'ui.tpl.meeting.mdTitle': ['会议背景与议程', '會議背景與議程', 'Context & Agenda'],
    'ui.tpl.meeting.mdBody': [
      '- **参会人**：@团队成员\n- **目标**：对齐方案边界与里程碑\n\n### 核心议题\n1. 现状痛点与数据复盘\n2. 下阶段优先级确认\n3. 风险与依赖项',
      '- **與會人**：@團隊成員\n- **目標**：對齊方案邊界與里程碑\n\n### 核心議題\n1. 現狀痛點與數據覆盤\n2. 下階段優先級確認\n3. 風險與依賴項',
      '- **Attendees**: @team\n- **Goal**: Align scope & milestones\n\n### Core Topics\n1. Current pain points & metrics\n2. Next-phase priorities\n3. Risks & dependencies',
    ],
    'ui.tpl.meeting.clTitle': ['Action Items 行动项', 'Action Items 行動項', 'Action Items'],
    'ui.tpl.meeting.cl1': ['确认第一版排期与负责人（截止本周五）', '確認第一版排程與負責人（截止本週五）', 'Confirm v1 schedule & owners (by Fri)'],
    'ui.tpl.meeting.cl2': ['整理相关截图与接口文档附到右侧', '整理相關截圖與介面文件附到右側', 'Attach mockups and API docs'],
    'ui.tpl.meeting.cl3': ['会后点击「汇总为笔记」发送纪要', '會後點擊「彙整為筆記」寄送紀要', 'Summarize into a Racoon note'],
    'ui.tpl.meeting.s1': [
      '关键结论\n\n记录本次会议达成的一致决策…',
      '關鍵結論\n\n記錄本次會議達成的一致決策…',
      'Key Decisions\n\nCapture agreed outcomes\nfrom this meeting…',
    ],
    'ui.tpl.meeting.s2': [
      '风险与待跟进\n\n需要跨团队确认的阻塞点…',
      '風險與待跟進\n\n需要跨團隊確認的阻塞點…',
      'Risks & Follow-ups\n\nCross-team blockers to\nresolve next…',
    ],
    'ui.tpl.meeting.s3': [
      '延伸想法 / Parking Lot\n\n暂不纳入本期但值得记录的灵感…',
      '延伸想法 / Parking Lot\n\n暫不納入本期但值得記錄的靈感…',
      'Parking Lot\n\nIdeas worth saving for\na future cycle…',
    ],

    'ui.tpl.swot.name': ['SWOT 四象限复盘', 'SWOT 四象限覆盤', 'SWOT Analysis Matrix'],
    'ui.tpl.swot.sub': [
      '优势 / 劣势 / 机会 / 威胁四色分区矩阵，适合方案评估与阶段复盘',
      '優勢 / 劣勢 / 機會 / 威脅四色分區矩陣，適合方案評估與階段覆盤',
      'Strengths, Weaknesses, Opportunities, and Threats matrix for reviews.',
    ],
    'ui.tpl.swot.badge': ['决策分析', '決策分析', 'Strategy'],
    'ui.tpl.swot.f1': ['S · 优势 Strengths', 'S · 優勢 Strengths', 'S · Strengths'],
    'ui.tpl.swot.f2': ['W · 劣势 Weaknesses', 'W · 劣勢 Weaknesses', 'W · Weaknesses'],
    'ui.tpl.swot.f3': ['O · 机会 Opportunities', 'O · 機會 Opportunities', 'O · Opportunities'],
    'ui.tpl.swot.f4': ['T · 威胁 Threats', 'T · 威脅 Threats', 'T · Threats'],
    'ui.tpl.swot.s1': ['核心壁垒与独特优势', '核心壁壘與獨特優勢', 'Core advantages &\nunique moat'],
    'ui.tpl.swot.s2': ['当前短板与资源瓶颈', '目前短板與資源瓶頸', 'Current gaps &\nbottlenecks'],
    'ui.tpl.swot.s3': ['外部趋势与增长切口', '外部趨勢與成長切口', 'Market trends &\ngrowth levers'],
    'ui.tpl.swot.s4': ['潜在竞争与外部风险', '潛在競爭與外部風險', 'Competition &\nexternal risks'],

    /* ---------- Demo Shell & Rail (demo.js) ---------- */
    'demo.mod.note': ['笔记', '筆記', 'Notes'],
    'demo.mod.board': ['白板', '白板', 'Whiteboard'],
    'demo.mod.bookmark': ['书签', '書籤', 'Bookmarks'],
    'demo.mod.tools': ['编解码工具', '編解碼工具', 'Dev Tools'],
    'demo.mod.vault': ['密码库', '密碼庫', 'Vault'],
    'demo.rail.searchAria': ['全局搜索', '全域搜尋', 'Global Search'],
    'demo.rail.searchLabel': ['全局搜索 (⌘K)', '全域搜尋 (⌘K)', 'Global Search (⌘K)'],
    'demo.rail.cloudAria': ['了解云同步', '了解雲端同步', 'Learn about Cloud Sync'],
    'demo.rail.cloudLabel': ['云同步', '雲端同步', 'Cloud Sync'],
    'demo.rail.lockAria': ['演示锁定', '演示鎖定', 'Lock Demo'],
    'demo.rail.lockLabel': ['锁定应用 (⇧⌘L)', '鎖定應用 (⇧⌘L)', 'Lock App (⇧⌘L)'],
    'demo.rail.settingAria': ['设置相关问题', '設定相關問題', 'Settings FAQ'],
    'demo.rail.settingLabel': ['设置', '設定', 'Settings'],
    'demo.expand': ['全屏演示', '全螢幕演示', 'Fullscreen Demo'],

    /* ---------- Demo Notes ---------- */
    'demo.note.0.title': ['发布清单', '發布清單', 'Release Checklist'],
    'demo.note.0.desc': [
      '每次发版前过一遍。能自动化的，交给流水线；不能自动化的，写在这里。',
      '每次發版前過一遍。能自動化的交給流水線；不能自動化的寫在這裡。',
      'Run through before every release. Automate what you can; track the rest right here.',
    ],
    'demo.note.0.sec': ['发布前', '發布前', 'Pre-Release'],
    'demo.note.0.t0': ['更新版本号与更新日志', '更新版本號與更新日誌', 'Bump version & update changelog'],
    'demo.note.0.t1': ['跑完 Rust 与前端测试', '跑完 Rust 與前端測試', 'Run Rust and frontend test suites'],
    'demo.note.0.t2': ['构建并签名安装包', '建置並簽章安裝包', 'Build and sign DMG installer'],
    'demo.note.0.t3': ['在干净的系统上安装验证', '在乾淨的系統上安裝驗證', 'Verify install on a clean Mac'],
    'demo.note.0.t4': ['发布公告', '發布公告', 'Publish release notes'],

    'demo.note.1.title': ['周会纪要 · 第 49 周', '週會紀要 · 第 49 週', 'Weekly Sync · Week 49'],
    'demo.note.1.desc': [
      '所见即所得编辑器合入主干，笔记切换延迟降到一帧以内。白板大画布压测通过。',
      '所見即所得編輯器合入主幹，筆記切換延遲降到一幀以內。白板大畫布壓測通過。',
      'WYSIWYG editor landed on main with sub-frame note switching. Large canvas stress test passed.',
    ],
    'demo.note.1.sec': ['下周安排', '下週安排', 'Next Week'],
    'demo.note.1.t0': ['验证图片加载', '驗證圖片載入', 'Verify async image loading'],
    'demo.note.1.t1': ['走查快捷键', '走查快捷鍵', 'Audit keyboard shortcuts'],
    'demo.note.1.t2': ['更新协同演示', '更新協作演示', 'Refresh live collab demo'],

    'demo.note.2.title': ['Rust 所有权速记', 'Rust 所有權速記', 'Rust Ownership Notes'],
    'demo.note.2.desc': [
      '每个值有且只有一个所有者。值超出作用域时，Rust 会自动释放它。',
      '每個值有且只有一個所有者。值超出作用域時，Rust 會自動釋放它。',
      'Each value has a single owner. When the owner goes out of scope, Rust drops it automatically.',
    ],
    'demo.note.2.sec': ['借用规则', '借用規則', 'Borrowing Rules'],
    'demo.note.2.t0': ['用引用传递参数', '用參考傳遞參數', 'Pass parameters by reference'],
    'demo.note.2.t1': ['区分不可变借用与可变借用', '區分不可變借用與可變借用', 'Separate shared vs mutable borrows'],
    'demo.note.2.t2': ['写一个生命周期示例', '寫一個生命週期範例', 'Add a lifetime annotation example'],

    'demo.note.3.title': ['读书笔记 · 设计中的设计', '讀書筆記 · 設計中的設計', 'Reading · Designing Design'],
    'demo.note.3.desc': [
      '设计是一种技能，也是捕捉事物本质的感受能力和洞察能力。',
      '設計是一種技能，也是捕捉事物本質的感受能力與洞察能力。',
      'Design is both craft and sensitivity — the ability to sense the essence of everyday objects.',
    ],
    'demo.note.3.sec': ['再读一遍', '再讀一遍', 'Highlights'],
    'demo.note.3.t0': ['重新认识日常用品', '重新認識日常用品', 'Re-examine everyday objects'],
    'demo.note.3.t1': ['从触觉开始设计', '從觸覺開始設計', 'Start from tactile experience'],
    'demo.note.3.t2': ['留白与信息密度', '留白與資訊密度', 'Balance whitespace and density'],

    'demo.note.4.title': ['京都旅行计划', '京都旅行計畫', 'Kyoto Trip Plan'],
    'demo.note.4.desc': [
      '留半天沿鸭川散步。行程不排满，给路边的小店留一点时间。',
      '留半天沿鴨川散步。行程不排滿，給路邊的小店留一點時間。',
      'Keep half a day for a slow walk along the Kamo River and unplanned stops at small cafes.',
    ],
    'demo.note.4.sec': ['行前准备', '行前準備', 'Prep'],
    'demo.note.4.t0': ['确认住宿', '確認住宿', 'Confirm hotel booking'],
    'demo.note.4.t1': ['整理地图书签', '整理地圖書籤', 'Organize map bookmarks'],
    'demo.note.4.t2': ['带上相机和充电器', '帶上相機與充電器', 'Pack camera and charger'],

    'demo.note.5.title': ['灵感收集', '靈感收集', 'Idea Inbox'],
    'demo.note.5.desc': [
      '做一套随手就能用的桌面工具，把找资料、记想法和执行连起来。',
      '做一套隨手就能用的桌面工具，把找資料、記想法與執行連起來。',
      'Build a calm desktop toolkit connecting research, quick capture, and daily execution.',
    ],
    'demo.note.5.sec': ['原型', '原型', 'Prototypes'],
    'demo.note.5.t0': ['全局搜索', '全域搜尋', 'Global quick search'],
    'demo.note.5.t1': ['白板上的语音便签', '白板上的語音便利貼', 'Voice stickies on canvas'],
    'demo.note.5.t2': ['本地 Markdown 阅读器', '本機 Markdown 閱讀器', 'Local Markdown reader'],

    'demo.note.6.title': ['SQL 常用片段', 'SQL 常用片段', 'SQL Snippets'],
    'demo.note.6.desc': [
      '给频繁查询的时间列建索引，先看执行计划，再决定怎么改。',
      '替頻繁查詢的時間欄位建索引，先看執行計畫，再決定怎麼改。',
      'Index frequently filtered timestamp columns and inspect EXPLAIN before tuning queries.',
    ],
    'demo.note.6.sec': ['检查项', '檢查項', 'Checklist'],
    'demo.note.6.t0': ['对比扫描行数', '對比掃描列數', 'Compare scanned row counts'],
    'demo.note.6.t1': ['记录冷启动时间', '記錄冷啟動時間', 'Measure cold-start latency'],
    'demo.note.6.t2': ['复查排序字段', '複查排序欄位', 'Verify ORDER BY index match'],

    'demo.note.updated': ['Updated', 'Updated', 'Updated'],
    'demo.note.updatedVal': ['约 1 小时前', '約 1 小時前', 'about 1 hour ago'],
    'demo.note.created': ['Created', 'Created', 'Created'],
    'demo.note.readTime': ['约 1 分钟', '約 1 分鐘', '~1 min read'],
    'demo.note.copyAll': ['复制全文', '複製全文', 'Copy All'],
    'demo.note.images': ['图片库', '圖片庫', 'Images'],
    'demo.note.diff': ['文本比对', '文字比對', 'Diff'],
    'demo.note.sync1': ['安装验证通过。', '安裝驗證通過。', 'Clean-install verification passed.'],
    'demo.note.sync2': ['公告已发布，归档本次记录。', '公告已發布，封存本次紀錄。', 'Release published and archived.'],
    'demo.note.verifyHeading': ['校验安装包', '校驗安裝包', 'Verify Installer'],
    'demo.note.lines2': ['2 lines', '2 lines', '2 lines'],
    'demo.note.cadenceHeading': ['版本节奏', '版本節奏', 'Release Cadence'],
    'demo.note.thVersion': ['版本', '版本', 'Version'],
    'demo.note.thFocus': ['重点', '重點', 'Highlight'],
    'demo.note.thStatus': ['状态', '狀態', 'Status'],
    'demo.note.r1': ['关于页与签名安装包', '關於頁與簽章安裝包', 'About page & signed installer'],
    'demo.note.r2': ['所见即所得编辑器', '所見即所得編輯器', 'WYSIWYG Markdown editor'],
    'demo.note.r3': ['白板实时协同', '白板即時協作', 'Live whiteboard collaboration'],
    'demo.note.shipped': ['已发布', '已發布', 'Shipped'],

    'demo.note.back': ['返回笔记', '返回筆記', 'Back to Note'],
    'demo.note.tabNote': ['笔记', '筆記', 'Notes'],
    'demo.note.tabTrash': ['回收站', '垃圾桶', 'Trash'],
    'demo.note.newDraft': ['新建临时笔记', '新增暫存筆記', 'New scratch note'],
    'demo.note.visitsWeek': ['本周访问', '本週造訪', 'Visited This Week'],
    'demo.note.allLogs': ['全部笔记', '全部筆記', 'All Notes'],
    'demo.note.trashEmpty': ['回收站为空', '垃圾桶為空', 'No deleted notes…'],
    'demo.note.aiAudit': ['AI 清理', 'AI 清理', 'AI Cleanup'],
    'demo.note.listAria': ['笔记列表', '筆記列表', 'Note List'],
    'demo.note.searchAria': ['搜索示例', '搜尋範例', 'Search Demo'],
    'demo.note.wideAria': ['切换专注模式', '切換專注模式', 'Toggle Focus Mode'],
    'demo.note.draftTitle': ['新笔记', '新筆記', 'New Note'],
    'demo.note.draftAria': ['临时笔记', '暫存筆記', 'Scratch note'],
    'demo.note.draftPlaceholder': ['在这里试写，切换后清空', '在這裡試寫，切換後清空', 'Type here — clears when you switch notes'],

    /* ---------- Demo Whiteboard ---------- */
    'demo.wb.boards': ['看板', '看板', 'Boards'],
    'demo.wb.collapse': ['收起侧栏', '收合側欄', 'Collapse Sidebar'],
    'demo.wb.expand': ['展开侧栏', '展開側欄', 'Expand Sidebar'],
    'demo.wb.catAria': ['看板分类', '看板分類', 'Board categories'],
    'demo.wb.cat.all': ['所有看板', '所有看板', 'All Boards'],
    'demo.wb.cat.sticky': ['便签白板', '便利貼白板', 'Sticky Boards'],
    'demo.wb.cat.recent': ['最近使用', '最近使用', 'Recent'],
    'demo.wb.cat.favorite': ['个人收藏', '個人收藏', 'Favorites'],
    'demo.wb.clean': ['清理闲置图片', '清理閒置圖片', 'Clean Unused Images'],
    'demo.wb.tplBtn': ['从场景模板新建看板', '從場景範本新增看板', 'New from Template'],
    'demo.wb.importBtn': ['导入看板', '匯入看板', 'Import Board'],
    'demo.wb.newBtn': ['新建看板', '新增看板', 'New Board'],
    'demo.wb.viewGrid': ['网格预览视图', '格狀預覽檢視', 'Grid View'],
    'demo.wb.viewList': ['列表视图', '列表檢視', 'List View'],
    'demo.wb.searchAria': ['搜索看板', '搜尋看板', 'Search boards'],
    'demo.wb.searchPh': ['搜看板、卡片或图中文字…', '搜看板、卡片或圖中文字…', 'Search boards, cards, or text…'],
    'demo.wb.past7': ['过去 7 天', '過去 7 天', 'Past 7 Days'],
    'demo.wb.past30': ['过去 30 天', '過去 30 天', 'Past 30 Days'],
    'demo.wb.date0': ['12/13/26 下午3:43', '12/13/26 下午3:43', 'Dec 13, 3:43 PM'],
    'demo.wb.date1': ['12/11/26 下午6:12', '12/11/26 下午6:12', 'Dec 11, 6:12 PM'],
    'demo.wb.date2': ['12/14/26 上午9:26', '12/14/26 上午9:26', 'Dec 14, 9:26 AM'],
    'demo.wb.date3': ['12/2/26 下午2:57', '12/2/26 下午2:57', 'Dec 2, 2:57 PM'],
    'demo.wb.date4': ['12/1/26 上午11:06', '12/1/26 上午11:06', 'Dec 1, 11:06 AM'],
    'demo.wb.favAria': ['收藏 {name}', '收藏 {name}', 'Favorite {name}'],
    'demo.wb.itemsCount': ['{n} 项', '{n} 項', '{n} items'],
    'demo.wb.empty': ['暂无匹配的看板', '暫無符合的看板', 'No matching boards'],
    'demo.wb.stickyBoard': ['随手便签', '隨手便利貼', 'Quick Stickies'],
    'demo.wb.untitled': ['无标题看板', '未命名看板', 'Untitled Board'],
    'demo.wb.sampleSticky1': ['发布前\n✓ 核对更新日志\n✓ 生成安装包', '發布前\n✓ 核對更新日誌\n✓ 建置安裝包', 'Before Release\n✓ Review changelog\n✓ Build installer'],
    'demo.wb.sampleSticky2': ['周会准备\n整理项目进度', '週會準備\n整理專案進度', 'Weekly Sync\nSummarize progress'],
    'demo.wb.backToBoards': ['返回看板列表', '返回看板列表', 'Back to Boards'],
    'demo.wb.favorite': ['收藏', '收藏', 'Favorite'],
    'demo.wb.tool.select': ['选择', '選取', 'Select'],
    'demo.wb.tool.pan': ['抓手平移', '抓手平移', 'Pan'],
    'demo.wb.tool.sticky': ['新建便签', '新增便利貼', 'New Sticky'],
    'demo.wb.tool.text': ['新建文本', '新增文字', 'New Text'],
    'demo.wb.tool.pen': ['手绘批注', '手繪標註', 'Draw'],
    'demo.wb.tool.laser': ['演示激光笔', '簡報雷射筆', 'Laser Pointer'],
    'demo.wb.tool.undo': ['撤销', '復原', 'Undo'],
    'demo.wb.tool.redo': ['重做', '重做', 'Redo'],
    'demo.wb.sharedTitle': ['发布检查', '發布檢查', 'Release Check'],
    'demo.wb.shared0': ['构建安装包', '建置安裝包', 'Build installer'],
    'demo.wb.shared1': ['验证签名', '驗證簽章', 'Verify signature'],
    'demo.wb.shared2': ['更新发布公告', '更新發布公告', 'Post release notes'],

    /* ---------- Demo Bookmarks ---------- */
    'demo.bm.searchPh': ['搜索分类、标题或网址', '搜尋分類、標題或網址', 'Search folders, titles, or URLs'],
    'demo.bm.searchAria': ['搜索书签', '搜尋書籤', 'Search bookmarks'],
    'demo.bm.spaceAll': ['全部', '全部', 'All'],
    'demo.bm.spaceWork': ['工作', '工作', 'Work'],
    'demo.bm.sort': ['排序与筛选', '排序與篩選', 'Sort & Filter'],
    'demo.bm.import': ['Chrome 同步与导入导出', 'Chrome 同步與匯入匯出', 'Chrome Sync & Import'],
    'demo.bm.new': ['新建', '新增', 'New'],
    'demo.bm.copyUrl': ['复制 {url}', '複製 {url}', 'Copy {url}'],
    'demo.bm.noResults': ['没有匹配的书签', '沒有符合的書籤', 'No matching bookmarks'],
    'demo.bm.shelf.dev': ['开发文档', '開發文件', 'Docs'],
    'demo.bm.shelf.ai': ['AI 工具', 'AI 工具', 'AI Tools'],
    'demo.bm.shelf.design': ['设计', '設計', 'Design'],
    'demo.bm.shelf.ops': ['运维', '維運', 'Ops'],
    'demo.bm.shelf.prod': ['效率工具', '效率工具', 'Utilities'],
    'demo.bm.shelf.read': ['阅读', '閱讀', 'Reading'],
    'demo.bm.cfDash': ['Cloudflare 控制台', 'Cloudflare 主控台', 'Cloudflare Dashboard'],
    'demo.bm.sspai': ['少数派', '少數派', 'SSPai'],

    /* ---------- Demo Vault ---------- */
    'demo.vault.acc.0': ['发布服务器', '發布伺服器', 'Release Server'],
    'demo.vault.acc.1': ['云控制台', '雲端主控台', 'Cloud Console'],
    'demo.vault.acc.2': ['工作邮箱', '工作信箱', 'Work Email'],
    'demo.vault.acc.3': ['代码仓库', '程式碼倉儲', 'Git Repository'],
    'demo.vault.acc.4': ['设计协作', '設計協作', 'Design Workspace'],
    'demo.vault.acc.5': ['开发社区', '開發社群', 'Dev Forum'],
    'demo.vault.acc.6': ['监控平台', '監控平台', 'Monitoring'],
    'demo.vault.acc.7': ['文档中心', '文件中心', 'Docs Portal'],
    'demo.vault.acc.8': ['团队日历', '團隊行事曆', 'Team Calendar'],
    'demo.vault.acc.9': ['笔记同步', '筆記同步', 'Notes Sync'],
    'demo.vault.acc.10': ['测试环境', '測試環境', 'Staging Env'],
    'demo.vault.acc.11': ['工单系统', '工單系統', 'Issue Tracker'],
    'demo.vault.cat.0': ['全部条目', '全部項目', 'All Items'],
    'demo.vault.cat.1': ['收藏', '收藏', 'Favorites'],
    'demo.vault.cat.2': ['两步验证', '兩步驟驗證', '2FA Codes'],
    'demo.vault.cat.3': ['回收站', '垃圾桶', 'Trash'],
    'demo.vault.cat.4': ['工作', '工作', 'Work'],
    'demo.vault.cat.5': ['工具', '工具', 'Tools'],
    'demo.vault.cat.6': ['个人', '個人', 'Personal'],
    'demo.vault.fUrl': ['网址', '網址', 'URL'],
    'demo.vault.fUser': ['用户名', '使用者名稱', 'Username'],
    'demo.vault.fPass': ['密码', '密碼', 'Password'],
    'demo.vault.fTotp': ['验证码', '驗證碼', '2FA'],
    'demo.vault.fEnv': ['环境', '環境', 'Env'],
    'demo.vault.envDev': ['开发', '開發', 'Dev'],
    'demo.vault.envDemo': ['演示', '演示', 'Demo'],
    'demo.vault.brand': ['密码库', '密碼庫', 'Vault'],
    'demo.vault.unlocked': ['已解锁', '已解鎖', 'Unlocked'],
    'demo.vault.tags': ['标签', '標籤', 'Tags'],
    'demo.vault.audit': ['安全审计', '安全稽核', 'Security Audit'],
    'demo.vault.touchId': ['Touch ID 演示', 'Touch ID 演示', 'Touch ID Demo'],
    'demo.vault.empty': ['暂无条目', '暫無項目', 'No items'],
    'demo.vault.searchPh': ['搜索标题、用户名、网址或字段', '搜尋標題、使用者名稱、網址或欄位', 'Search titles, usernames, URLs…'],
    'demo.vault.searchAria': ['搜索密码库', '搜尋密碼庫', 'Search vault'],
    'demo.vault.arrange': ['整理', '整理', 'Arrange'],
    'demo.vault.new': ['新建', '新增', 'New'],
    'demo.vault.import': ['文本导入', '文字匯入', 'Text Import'],
    'demo.vault.zoomOut': ['缩小', '縮小', 'Zoom Out'],
    'demo.vault.zoomIn': ['放大', '放大', 'Zoom In'],
    'demo.vault.zoomFit': ['适应画布', '符合畫布', 'Fit Canvas'],

    /* ---------- Demo Tools ---------- */
    'demo.tools.brand': ['编解码工具', '編解碼工具', 'Dev Tools'],
    'demo.tools.g0': ['图像与格式', '影像與格式', 'Images & Formats'],
    'demo.tools.g1': ['文本编解码', '文字編解碼', 'Text Encoding'],
    'demo.tools.g2': ['加解密与安全', '加解密與安全', 'Crypto & Security'],
    'demo.tools.diffDesc': [
      '左右双栏实时对比两段文本，高亮展示新增、删除与变更行。',
      '左右雙欄即時對比兩段文字，高亮展示新增、刪除與變更列。',
      'Compare two blocks of text side-by-side with live added and removed line highlights.',
    ],
    'demo.tools.jsonDesc': [
      '快速校验、美化缩进或一键压缩 JSON 文本。',
      '快速校驗、美化縮排或一鍵壓縮 JSON 文字。',
      'Validate, pretty-print, or minify JSON payloads in a single click.',
    ],
    'demo.tools.btnFormat': ['格式化 JSON', '格式化 JSON', 'Format JSON'],
    'demo.tools.btnMinify': ['压缩 JSON', '壓縮 JSON', 'Minify JSON'],
    'demo.tools.jsonAria': ['示例 JSON', '範例 JSON', 'Sample JSON'],
    'demo.tools.diff.0': ['发布前检查', '發布前檢查', 'Pre-release check'],
    'demo.tools.diff.1': ['1. 更新版本号', '1. 更新版本號', '1. Bump version'],
    'demo.tools.diff.2a': ['2. 手动打包', '2. 手動打包', '2. Manual package'],
    'demo.tools.diff.2b': ['2. 流水线构建', '2. 流水線建置', '2. CI pipeline build'],
    'demo.tools.diff.3': ['3. 安装验证', '3. 安裝驗證', '3. Install verify'],
    'demo.tools.diff.4b': ['4. 核对数字签名', '4. 核對數位簽章', '4. Verify signature'],
    'demo.tools.diff.5': ['发布完成', '發布完成', 'Release shipped'],

    /* ---------- Demo Lock Screen ---------- */
    'demo.lock.title': ['解锁 Racoon', '解鎖 Racoon', 'Unlock Racoon'],
    'demo.lock.phoneLead': ['输入云同步主密码', '輸入雲端同步主密碼', 'Enter Cloud Sync master password'],
    'demo.lock.backAria': ['返回演示', '返回演示', 'Return to demo'],
    'demo.lock.touchId': ['使用 Touch ID 解锁', '使用 Touch ID 解鎖', 'Unlock with Touch ID'],
    'demo.lock.unlock': ['解锁', '解鎖', 'Unlock'],
    'demo.lock.masterPw': ['使用主密码解锁', '使用主密碼解鎖', 'Unlock with Master Password'],

    /* ---------- Demo Spotlight ---------- */
    'demo.spot.aria': ['全局快速检索', '全域快速檢索', 'Global quick search'],
    'demo.spot.query': ['发布', '發布', 'Release'],
    'demo.spot.ph': ['搜索笔记、白板、书签、密码库…', '搜尋筆記、白板、書籤、密碼庫…', 'Search notes, boards, bookmarks, vault…'],
    'demo.spot.inputAria': ['搜索演示内容', '搜尋演示內容', 'Search demo content'],
    'demo.spot.closeAria': ['关闭搜索', '關閉搜尋', 'Close search'],
    'demo.spot.all': ['全部', '全部', 'All'],
    'demo.spot.empty': ['没有匹配的结果', '沒有符合的結果', 'No matching results'],
    'demo.spot.r0.title': ['发布清单', '發布清單', 'Release Checklist'],
    'demo.spot.r0.sub': ['每次发版前过一遍。能自动化的，交给流水线。', '每次發版前過一遍。能自動化的交給流水線。', 'Run through before every release. Automate what you can.'],
    'demo.spot.r1.title': ['发布计划', '發布計畫', 'Release Plan'],
    'demo.spot.r1.sub': ['任务看板（Kanban）', '任務看板（Kanban）', 'Task Kanban Board'],
    'demo.spot.r2.title': ['Racoon 发布记录', 'Racoon 發布紀錄', 'Racoon Releases'],
    'demo.spot.r2.sub': ['开发文档 · github.com', '開發文件 · github.com', 'Docs · github.com'],
    'demo.spot.r3.title': ['发布服务器', '發布伺服器', 'Release Server'],
    'demo.spot.r3.sub': ['demo1.example.com', 'demo1.example.com', 'demo1.example.com'],
    'demo.spot.hintSelect': ['选择', '選擇', 'Select'],
    'demo.spot.hintOpen': ['打开', '開啟', 'Open'],
    'demo.spot.hintClose': ['关闭', '關閉', 'Close'],

    /* ---------- Demo Collab, Tips & Notices ---------- */
    'demo.collab.online': ['2 台在线', '2 台線上', '2 online'],
    'demo.tip.0': ['选择一篇笔记，勾选待办', '選擇一篇筆記，勾選待辦', 'Select a note and toggle checklists'],
    'demo.tip.1': ['打开看板，切换网格与列表', '開啟看板，切換格狀與列表', 'Open a board or toggle grid and list views'],
    'demo.tip.2': ['在书签里搜索', '在書籤中搜尋', 'Filter bookmarks by keyword or workspace'],
    'demo.tip.3': ['点按卡片查看示例密码', '點按卡片查看範例密碼', 'Click any card to reveal sample credentials'],
    'demo.tip.4': ['试试压缩或格式化 JSON', '試試壓縮或格式化 JSON', 'Try minifying or formatting the JSON'],

    'demo.notice.copiedUrl': ['已复制示例网址', '已複製範例網址', 'Sample URL copied'],
    'demo.notice.editSticky': ['双击编辑便签', '雙擊編輯便利貼', 'Click to edit sticky'],
    'demo.notice.enterText': ['输入文本', '輸入文字', 'Type text'],
    'demo.notice.demoMode': ['{tool} · 演示模式', '{tool} · 演示模式', '{tool} · Demo mode'],
    'demo.notice.arranged': ['已按名称整理', '已按名稱整理', 'Sorted by name'],
    'demo.notice.macOnly': ['{name} · 请在 Mac 版中使用', '{name} · 請在 Mac 版中使用', '{name} · Available in the Mac app'],
    'demo.notice.toolsSupport': ['演示支持 Format JSON 和 Text Diff', '演示支援 Format JSON 與 Text Diff', 'Demo supports Format JSON and Text Diff'],
    'demo.notice.minified': ['已压缩', '已壓縮', 'Minified'],
    'demo.notice.formatted': ['已格式化', '已格式化', 'Formatted'],
    'demo.notice.invalidJson': ['请检查 JSON 语法', '請檢查 JSON 語法', 'Invalid JSON syntax'],
    'demo.notice.copiedNote': ['已复制全文', '已複製全文', 'Full note copied'],
    'demo.notice.selectToCopy': ['请选中文字后复制', '請選取文字後複製', 'Select text to copy'],
    'demo.notice.noImages': ['这篇示例笔记没有图片', '這篇範例筆記沒有圖片', 'This sample note has no images'],
    'demo.act.audit': ['AI 清理', 'AI 清理', 'AI Cleanup'],
    'demo.act.clean': ['清理闲置图片', '清理閒置圖片', 'Clean Unused Images'],
    'demo.act.import': ['导入', '匯入', 'Import'],
    'demo.act.check': ['安全审计', '安全稽核', 'Security Audit'],
    'demo.act.newItem': ['新建条目', '新增項目', 'New Entry'],
    'demo.act.newBookmark': ['新建书签', '新增書籤', 'New Bookmark'],
  };

  function normalizeLocale(raw) {
    if (!raw || typeof raw !== 'string') return null;
    const s = raw.trim().toLowerCase().replaceAll('_', '-');
    if (!s) return null;
    if (s === 'en' || s.startsWith('en-')) return 'en';
    if (/^zh-(tw|hk|mo|hant)/.test(s)) return 'zh-TW';
    if (s === 'zh' || s.startsWith('zh-')) return 'zh-CN';
    return null;
  }

  function detectInitialLocale() {
    try {
      const fromUrl = normalizeLocale(new URLSearchParams(location.search).get('lang'));
      if (fromUrl) return fromUrl;
    } catch {}
    try {
      const saved = normalizeLocale(localStorage.getItem(STORAGE_KEY));
      if (saved) return saved;
    } catch {}
    const candidates = Array.isArray(navigator.languages) && navigator.languages.length
      ? navigator.languages
      : [navigator.language || ''];
    for (const lang of candidates) {
      const match = normalizeLocale(lang);
      if (match) return match;
    }
    return 'en';
  }

  let locale = detectInitialLocale();
  const listeners = new Set();

  function t(key, vars) {
    const entry = DICT[key];
    let text = entry ? (entry[IDX[locale]] ?? entry[0]) : key;
    if (vars) {
      for (const [k, v] of Object.entries(vars)) {
        text = text.replaceAll(`{${k}}`, String(v));
      }
    }
    return text;
  }

  function applyDom(root = document) {
    if (root === document) {
      document.documentElement.lang = locale;
      document.title = t('meta.title');
      const setMeta = (sel, key) => {
        const el = document.querySelector(sel);
        if (el) el.setAttribute('content', t(key));
      };
      setMeta('meta[name="description"]', 'meta.description');
      setMeta('meta[property="og:title"]', 'meta.ogTitle');
      setMeta('meta[property="og:description"]', 'meta.ogDescription');
      setMeta('meta[property="og:locale"]', 'meta.ogLocale');
      setMeta('meta[property="og:image:alt"]', 'meta.ogImageAlt');
      setMeta('meta[name="twitter:title"]', 'meta.ogTitle');
      setMeta('meta[name="twitter:description"]', 'meta.ogDescription');
      setMeta('meta[name="twitter:image:alt"]', 'meta.ogImageAlt');
    }

    for (const el of root.querySelectorAll('[data-i18n]')) {
      el.textContent = t(el.dataset.i18n);
    }
    for (const el of root.querySelectorAll('[data-i18n-html]')) {
      el.innerHTML = t(el.dataset.i18nHtml);
    }
    for (const el of root.querySelectorAll('[data-i18n-aria]')) {
      el.setAttribute('aria-label', t(el.dataset.i18nAria));
    }
    for (const el of root.querySelectorAll('[data-i18n-title]')) {
      el.setAttribute('title', t(el.dataset.i18nTitle));
    }
    for (const el of root.querySelectorAll('[data-i18n-placeholder]')) {
      el.setAttribute('placeholder', t(el.dataset.i18nPlaceholder));
    }
    for (const el of root.querySelectorAll('[data-i18n-note]')) {
      el.dataset.note = t(el.dataset.i18nNote);
    }
    for (const el of root.querySelectorAll('[data-i18n-wb]')) {
      el.dataset.wb = t(el.dataset.i18nWb);
    }
    for (const btn of root.querySelectorAll('.lang-switch [data-lang]')) {
      btn.setAttribute('aria-pressed', String(btn.dataset.lang === locale));
    }
  }

  function setLocale(next, { persist = true } = {}) {
    const normalized = normalizeLocale(next);
    if (!normalized || normalized === locale) return locale;
    locale = normalized;
    if (persist) {
      try { localStorage.setItem(STORAGE_KEY, locale); } catch {}
    }
    applyDom(document);
    for (const fn of listeners) {
      try { fn(locale); } catch {}
    }
    window.dispatchEvent(new CustomEvent('racoon:localechange', { detail: { locale } }));
    return locale;
  }

  function onChange(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  document.addEventListener('click', e => {
    const btn = e.target.closest('.lang-switch [data-lang]');
    if (!btn) return;
    setLocale(btn.dataset.lang, { persist: true });
  });

  window.RacoonI18n = {
    LOCALES,
    DICT,
    getLocale: () => locale,
    setLocale,
    t,
    applyDom,
    onChange,
  };

  applyDom(document);
})();
