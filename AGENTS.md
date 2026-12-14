# Racoon v3

macOS 桌面应用：Tauri 1.x（Rust，`src-tauri/`）+ Angular 17（NgModule + webpack custom builder，`src/`）。
功能模块（`src/app/modules/`）：note 笔记（含默认主页「浣熊日报」、AI 清理工作台、本地 Markdown 阅读器）、whiteboard 无限白板（含桌面便利贴独立窗）、bookmark 书签、transform 编解码工具、vault 密码管理器（含全局快速填充独立窗）、setting 设置。

## 命令

- 包管理器用 yarn 1.x（`tauri.conf.json` 的 beforeDevCommand 是 `yarn dev`；`package-lock.json` 是脚手架遗留，已过期）。
- 开发：`yarn tauri-dev`（复制调试图标 → `tauri dev` → 自动起 `ng serve` 于 :4200）。
- 打包：`yarn tauri-build`。
- 前端类型检查（含模板，不产出文件）：`./node_modules/.bin/ngc -p tsconfig.app.json --noEmit`。
- Rust 测试：`cd src-tauri && cargo test --locked vault`（密码管理器完整测试，约 25 秒）。
- AI 新闻 Worker 测试：`node tests/e2e/test-worker-news.mjs`（真 SQLite 测 `cloud/worker.mjs` 隔离、入职链接、兴趣 diff、`editorial_guide`、`422` 质检、媒体与 7 天清理）。
- 笔记切换防回归测试：`node tests/e2e/test-note-switch-invariants.mjs`。
- 后端压测（2 万条）：`cd src-tauri && cargo test --release --locked vault_stress -- --ignored --nocapture`。首次会完整编译 release 依赖，`target/release` 约 2.5 GB。
- 没有 lint 配置；`ng test` 只有脚手架自带的 `app.component.spec.ts`。
- Node 22 下 Angular CLI 17 会提示 Unsupported，但可以正常工作。
- `ng serve` 运行期间新增或删除文件，可能一直报 `is missing from the TypeScript compilation`、`does not appear to be an NgModule class`，改文件也不会恢复，需要重启 `yarn tauri-dev`。

## 添加 Rust 依赖

- `~/.cargo/config` 里的 `[source.crates-io] registry = "https://github.com/rust-lang/crates.io-index"` 会让 cargo 改用 git 索引，`cargo add` 要先拉几百 MB，实测只有十几 KB/s，会卡住几个小时。
- 不改用户配置的做法：`RUSTC_BOOTSTRAP=1 cargo -Z no-index-update add <crate>@<version>`，用本地已有的索引快照解析；之后 `cargo build --locked` 正常下载 crate。
- 选的版本必须早于本地索引快照（`~/.cargo/registry/index/github.com-*/.git/FETCH_HEAD` 的修改时间），否则用户下次构建会触发同样的慢更新。
- 不要为了走 sparse 索引而在命令行覆盖 registry：依赖源码会解压到另一个目录，预计约 700 个依赖要全部重编译，并且和用户自己的构建来回切换时每次都重编（未实测，按 cargo 的指纹机制推断）。

## 前后端调用约定

- 前端统一走 `Invoke.send(ctrlName, data)`（`src/app/share/services/invokeInterface.service.ts`），实际发送 `invoke(ctrlName, {msg: JSON.stringify(data)})`，返回 `[err, data]`。
- Rust 命令签名为 `fn xxx_ctrl(msg: String) -> String`：用 `msg_unpack!` 解析入参，用 `msg_echo!(data, 1)` 返回 `{code, message, data}`，`code == 1` 表示成功（宏在 `src-tauri/src/macros/msg.rs`）。
- 新增命令要改三处：`controller/*.rs` 写函数、`controller/mod.rs` 声明模块、`main.rs` 的 `generate_handler!` 注册。
- `Invoke.send` 没有 catch：命令未注册或 Rust 侧 panic 时，Promise 永远不会 resolve，界面表现为无响应。

## 密码管理器（vault）

- 代码位置：`src-tauri/src/services/vault/`（加密、会话、TOTP、生成器、审计、剪贴板）、`src-tauri/src/model/vault.rs`（SQLite 存储）、`src-tauri/src/controller/vault.rs`（31 个命令）、`src/app/modules/vault/`（界面）。
- 不走上面的 `Invoke.send`/`msg` 约定：命令用 `#[tauri::command(rename_all = "snake_case")]` 加带类型的参数，返回 `Result<T, VaultError>`；前端统一经 `vault.api.ts` 的 `VaultApi` 调用。原因是 `Invoke.send` 会把返回值打到控制台，`msg_unpack!` 解析失败会打印内容。
- 这部分代码不要加 `println!`、`console.log`，也不要给含密码的结构体派生 `Debug`；`VaultError::internal` 的参数不能带条目明文。
- 含密码的结构体派生了 `ZeroizeOnDrop`，因此不能用 `..base` 结构体更新语法，serde 的 `default` 只能写在字段上。
- 库文件是数据目录下的 `vault.sqlite3`，备份在 `vault_backups/`；库文件格式有 `format_version`，改动密文结构要考虑旧库。
- Touch ID 解锁（`services/vault/touch_id.rs`）：开启时生成 256 位随机密钥存进登录钥匙串（服务名 `com.medivh-racoon.vault.touch-id`，账户是 vault_id），再用它包裹库密钥写成 `touch_id` 钥匙槽；单独拿到钥匙串条目或库文件都解不开。指纹校验是应用调 LocalAuthentication 自己把关的，不是硬件强制：带生物识别权限的钥匙串条目要放进 data-protection keychain，需要描述文件和 entitlements，ad-hoc 签名会报 -34018（已实测，开发证书签名但不带 entitlements 也一样）。开启时记下 `evaluatedPolicyDomainState`，指纹增删后不一致就删掉槽位，要求主密码。改主密码、用恢复密钥都不影响 Touch ID（库密钥不变）。开启、解锁会弹系统指纹框，自动化测试只能 mock；`vault_disable_touch_id` 和"未开启时解锁"不弹框，IPC 测试覆盖了。
- ad-hoc 签名每次重编译签名都会变，之后第一次读钥匙串条目时 macOS 可能弹一次"允许访问钥匙串"的密码框，属预期。
- 主密码解锁后顺带开启 Touch ID 时，指纹框必须在 `vault_unlock` 成功后立刻请求（`VaultService.unlock` 里先发 `enableTouchId` 再 `refreshStatus`），不能等条目加载完：调试构建加载 10 万条要十几秒，用户在这期间重新锁定，开启步骤就被静默跳过了（实际发生过）。
- 排查"系统指纹框没弹出"：`log show --last 30m --predicate 'subsystem BEGINSWITH "com.apple.LocalAuthentication"'`，看应用进程有没有 `Creating LAContext`、`evaluatePolicy`，coreauthd 有没有 `showing UI`。没有 `Creating LAContext` 说明前端根本没调到命令。
- 真实前端对真实 Rust 命令的端到端测试（不碰真实数据，用临时目录）：先 `cd src-tauri && cargo test --locked ipc_bridge_for_webkit -- --ignored --nocapture`（在 127.0.0.1:47812 用 Tauri 的 mock runtime 提供全部密码库命令，POST `{"cmd","args"}`，`{"cmd":"__shutdown"}` 结束并清理），再运行 `/tmp/vault-bench-webkit --bridge http://127.0.0.1:47812 --snapshot x.png --eval '<js>' --wait <秒> --probe '<js>'`。会弹真实的系统指纹框。只想单独确认指纹框能弹出：`cargo test --locked touch_id_prompt_probe -- --ignored --nocapture`。
- 主界面是无限画布（`canvas/`），手势和 macOS 原生一致：触控板双指滑动（或鼠标滚轮）平移，双指捏合缩放，⌘ 或 Ctrl 加滚轮也是缩放，都以光标为中心（25%–200%）；拖空白处、空格加拖拽或中键拖拽也能平移。WKWebView 里双指滑动是普通 `wheel` 事件（像素增量，`ctrlKey` 为假），捏合是 `gesturestart`/`gesturechange`（不是 `wheel`）；Chrome 里捏合是带 `ctrlKey` 的 `wheel`。所以不能把普通 `wheel` 当缩放处理。滚动和缩放期间悬停的浮起卡片会先收起，停下约 140 ms 后再按光标位置重新浮起。
- 压测工具可以注入原生手势：`--scroll "dx,dy,次数,x,y"` 走 `scrollWheel:`，`--pinch "总放大量,次数,x,y"` 走 `magnifyWithEvent:`（坐标是页面坐标）。
- 卡片是扁平色块，高度随内容变化：标题、网址（最多 2 条）、用户名、密码和验证码（只画圆点）、自定义字段（最多 4 个，隐藏字段只画圆点）。备注不上卡片，因为可能含敏感内容。为此 `vault_list` 的摘要带 `urls` 和 `fields`（隐藏字段的值为 null）；密码、隐藏字段、备注、TOTP 密钥仍然只在显式查看时离开 Rust，IPC 测试里有断言。
- 布局是按列堆叠的瀑布流：列宽固定，每列的卡片从上到下紧贴。`vault_layout` 表的 `cell_col` 是列号、`cell_row` 是列内顺序（只比较大小，允许有空号）。拖动卡片是换列或调整列内顺序；自动整理是按标题排序后依次放进当前最矮的列，列数按整体宽高比约 1.6 计算。只有"全部条目"且没有搜索词时才用保存的布局，其余筛选是临时排布。
- 悬停的卡片不是 Canvas 画的，而是一个真实的 DOM 元素（`.lift`），放在 `.viewport` 层里，盖在 Canvas 卡片上，同一时间最多一个（离开时有一个正在落下的）。浮起动画、眼睛按钮、每行的打开/复制按钮都在它上面；它的尺寸和字体必须和 `drawCard` 一致，改一边要改另一边。明文只出现在这个 DOM 元素里，离开卡片或 30 秒后遮回，Canvas 瓦片永远不画明文。打开网址用共享的 `popConfirm` 确认；确认框打开期间悬停被冻结（`pin`），点画布别处、滚轮会关掉它。
- 浮起卡片静止时不能带任何 `transform`（它自己和所有祖先都不能）：WKWebView 会把带 transform 的合成层按原始尺寸光栅化一次再拉伸位图，文字发糊（放大 1.035 倍、画布缩放 120% 时实测文字边缘对比度只有正常的 72%）。所以 `.viewport` 用 `left/top` 跟随视口并对齐到设备像素，卡片的每个尺寸都写成"世界单位 × `--u`"（`--vu` 是缩放比例，由 `applyView` 设置；`--u = --vu × 1.035`；SCSS 里用 `u(n)`），字号直接按最终大小排版。transform 只出现在进入和离开的动画里，动画不能用 `forwards` 停在带 transform 的状态。WebKit 会把 `line-height` 取整，所以每行文字另外写了 `height`。
- 检查"屏幕上实际显示的样子"要用压测工具的 `--capture x.png`（取窗口服务器合成后的画面）；`--snapshot`（`takeSnapshot`）是软件重绘，看不出合成层造成的模糊。
- 卡片高度在布局前就要算出来，10 万条不能逐条 `measureText`：值用等宽字体，只量一次半角和全角字符的宽度，换行按字符累加（`wrap`），算高度和实际画字共用这一个函数。
- 画布用 Canvas 2D 绘制，不是 DOM：卡片先画进 512px 的离屏瓦片并缓存，每帧只把可见瓦片贴到主画布；缩放时先拉伸旧瓦片，停下后再按新比例重绘。原因是 WKWebView 用 CPU 绘制 DOM 卡片的渐变和阴影，10 万条时实测平移只有 7–21 fps。命中检测靠网格坐标查表。
- 所有缩放级别画同一种卡片样式，和 React Flow 一致，不要按缩放级别简化卡片。
- 旧比例的瓦片绝不能垫在新瓦片下面：瓦片有透明区域（卡片缝隙、圆角、空白），垫着画会让旧内容透出来。`drawFrame` 只在新瓦片还没画好的区域（裁剪）里显示旧瓦片。
- 画布背景点阵：间距和点的大小都乘以缩放（同 React Flow 的 `<Background>`）。画法是先渲染一行点的长条，再每行贴一次。两种写法在 WKWebView 里都不能用：把所有点放进一条 path 再 `fill()`（上万个子路径会掉到 4 fps）；`createPattern` 后带缩放填充（某些非整数缩放下会出现 1px 白色竖线）。这两个问题 Chrome 里都看不出来。
- 帧率必须在真实 WKWebView 里测，Chrome 的结果不可信，JS 里的 `performance.now()` 也量不出 Canvas 开销（绘制在 GPU 进程执行）。两种测法，都需要 `yarn tauri-dev` 或 `yarn dev` 在 4200 端口提供页面：
  - 独立压测（不碰真实数据）：`swiftc -O build/vault-bench-webkit.swift -o /tmp/vault-bench-webkit && /tmp/vault-bench-webkit --scale 1 --items 100000`。它会开一个 WKWebView 窗口，用模拟数据跑平移和缩放后输出逐帧统计并自动关闭；`--scale 2` 放到 Retina 屏，`--scenarios '<json>'` 自定义场景，`--snapshot x.png --eval '<js>'` 截图。
  - 在应用里测真实数据：先运行 `node build/vault-bench.js`，再在开发构建里打开画布，探针会自动跑并把结果发回。
- 解锁后加载 10 万条的实测（M2 Max，真实前端在 WKWebView 里经桥接连真实命令，点击解锁到卡片出现）：正式构建约 1.5 秒，调试构建约 1.7 秒。`vault::list` 按 CPU 核数分块并行解密（`par_map`，少于 4,000 条时不开线程），正式构建 100k 约 0.11 秒（单线程约 0.33 秒）。剩下的时间主要是把约 33 MB 的 JSON 响应送进 WebView（Tauri 先 `to_value` 再转字符串，WKWebView 执行约 0.25 秒）和前端排版（量卡片高度 0.14 秒、恢复布局 0.09 秒）。分阶段计时：`cd src-tauri && cargo test --release --locked vault_list_profile -- --ignored --nocapture`。
- `Cargo.toml` 里 `[profile.dev] opt-level = 1` 加 `[profile.dev.package."*"] opt-level = 3` 是有意设置的，不要删：不开优化时调试构建解锁 10 万条要约 7 秒（最初约 14 秒），开了之后约 1.7 秒，和正式构建的 1.5 秒接近。只优化依赖不够（单线程解密仍要 2.8 秒，因为加密库的泛型代码是在本项目的 crate 里实例化的）。代价：依赖全量重编一次约 200 秒，`target/debug` 从 5.3 GB 涨到 8.3 GB；改一个源文件后的增量编译仍约 5 秒。
- 加载期间画布显示"正在解密并加载条目…"（`VaultService.loading`）。
- 测试数据：开发构建下，密码库"设置 → 开发测试"可批量生成或清除测试卡片（ID 以 `test-` 开头，标签"测试数据"）；对应命令在正式构建里直接报错。
- 改卡片尺寸、字体、显示哪些字段，都在 `canvas.component.ts` 顶部的常量和 `eachRow` 里。
- 新建、编辑、详情都用通用弹窗 `easy-dialog`（`src/app/share/components/dialog/`），右键菜单用通用的 `context-menu`。
- 前后端字段和参数名靠 `controller/vault.rs` 里的 `frontend_payloads_round_trip_through_tauri_ipc` 测试守住，改 DTO 时要同步改 `vault.api.ts` 和这个测试。
- 文本导入（`services/vault/import_text.rs`、`deepseek.rs`、前端 `vault/import/`）：完全靠提示词让 LLM 适应任意格式文本（不写标签/分隔符正则），输入带行号 `[line, text]`，按约 1.6 KB 切窗口、最多 6 个窗口并发流式请求（SSE，45 秒无数据或总计 240 秒超时；生成中途超时就对半切窗口重试）。防幻觉只做与格式无关的原文子串与词边界校验：密码、TOTP、隐藏字段、用户名必须在对应行附近原样出现且未被截断，已通过的条目立即展示，未通过的只针对该几行单独复核一次，仍不行标"待核对"。进度事件 `VAULT_IMPORT_PROGRESS` 只带已生成字数。
- reqwest 会走 macOS 系统代理（若开启了本地代理，连 127.0.0.1 的请求也可能被代理并返回 502）；本地模拟服务器的测试要用 `.no_proxy()` 的客户端。

## 液态玻璃基础视图规范（`<racoon-glass>` / `[racoonGlass]`）

- 统一组件：`src/app/share/components/glassView/glass-view.component.ts`（已由 `ComponentsModule` / `ShareModule` 导出），配套 SCSS 规范：`src/app/share/styles/_liquid-glass.scss` 与 `src/app/share/directives/_card-spotlight.scss`（`@mixin glass-spotlight`）。
- macOS 26 切面光学玻璃结构（杜绝“顶部白球 + 均匀灰边”塑料感）：内部保持深邃通透（不画大面积白色顶球渐变）；`::before`（`z-index: 4`，常驻 `opacity: 1`，`mask-composite: exclude`）绘制 `1px` 非对称对角菲涅尔光学棱（左上高光 → 中段隐入透明 → 右下内折射二次反光）；`::after`（`z-index: 5`，`mask-composite: exclude`）仅在 `1px` 切面上随光标流动动态镜面反光。**严禁对 `[racoonGlass]` 使用 `isolation: isolate` + `::after { z-index: -1 }`**：WKWebView 对负 `z-index` 伪元素做 `opacity` 过渡时会触发重叠合成层升降，导致文字亚像素抖动（已实测）。
- 支持 `variant="capsule | orb | card | pill | ghost | button"`（按钮形态另支持 `tone="default | primary | subtle | ghost | danger"` 与 `size="xs | sm | md | lg"`）、`[frosted]`（仅最外层浮层开启 `backdrop-filter`，严禁嵌套）、`[spotlight]`（父级有 `cardSpotlightGroup` 自动邻近溢光，否则自动退化为单元素 rAF 探照灯）、`spotlightTone="normal | subtle"`、`[active]`、`[indicator]`、`[interactive]`。

## 笔记侧栏的 AI 清理卡片（流光动效）

- 位置：`src/app/modules/note/listBar/` 模板底部的 `.audit-dock`，样式在同目录 SCSS 的末尾。层次从下到上：`.ad-halo`（边框外的模糊光晕）、`.ad-ring`（1px 流光描边，`:before` 是两束绕行的光，`:after` 是整圈色环）、`.ad-surface`（不透明底，里面是 `.ad-sheen` 扫光和内容）。
- 流光只放在边框上，卡片内部保持干净（用户明确要求过）：不加色块晕染和辉光，进度条用纯色（`--ad-blue`），文字不用渐变色。
- 常驻动画只能动 `transform` 和 `opacity`，这样在 WKWebView 里完全由合成器执行。实测常态和扫描状态下 WebContent、GPU、宿主进程的 CPU 都是 0.0%。改动效后要重新量。
- `animation-direction: reverse` 在 WKWebView 里不走合成器：只留一个反向旋转的动画，WebContent 就常驻约 3%、宿主进程约 2%。反向要另写一个关键帧（`adOrbitBack`）。
- 带 `filter: blur()` 的元素宽度缩小后，原来占的区域会留下残影（不带过渡也一样），所以会变尺寸的元素不要用 blur；尺寸不变的 `.ad-halo` 用 blur 没有问题。
- `background-position` 动画（渐变文字流动）每帧重绘，实测 WebContent 约 5%、GPU 约 3.6%，不要用在常驻状态。
- 预览各状态（需要 4200 端口的页面）：`/tmp/vault-bench-webkit --url 'http://localhost:4200/#/note' --capture x.png --eval '<js>'`，在 `--eval` 里用 `ng.getComponent(document.querySelector('list-bar'))` 改 `audit*` 字段，再 `ng.applyChanges(el)`。量 CPU：页面开着时用 `top -pid` 看新起的 `com.apple.WebKit.WebContent`、`com.apple.WebKit.GPU` 和宿主进程，逐个 `animation: none` 二分；WindowServer 的读数受其他窗口影响（本机 50%–80%），不能用来比较。

## 笔记切换与图片媒体架构约束（防卡顿回退）

- **禁止在笔记切换/渲染热路径调用全表扫描**：`content/`、`wysiwyg/`、`markdown/`、`listBar/`、`note.service.ts` 严禁调用 `db.getAll('file')`、`db.getAll('note')` 或按图调用 `db.getAll('image_config')`；运行时 `DbService` 已接入 `[NoteSwitchGuard]` 告警，提交前务必跑 `node tests/e2e/test-note-switch-invariants.mjs` 守住。
- **所有笔记激活后的新功能必须接入 `NoteActivationScheduler`**（`src/app/modules/note/shared/note-activation.scheduler.ts`）：
  - Tier 0（`activate(noteId)`）：同步仅做列表高亮与取消上一篇所有 timer/rAF/AbortSignal（预算 ≤ 4ms）。
  - Tier 1（`waitUntilSettled` / `runInteractive`）：单次点击走下一帧 rAF，连续高频点切（<140ms）自动合并 75ms 稳定窗口，跳过所有中间笔记的 DB 读取、AST 解析与图片解码。
  - Tier 2（`runWhenSettled`）：协同房间、访问统计、未来新增的 AI 摘要/反链/扩展面板等必须放进 Tier 2，切走自动取消。
- **所有笔记图片与缩略图必须统一走 `NoteAssetService` + 原生协议 `racoon-asset://`**：
  - 桌面端正文图走 `racoon-asset://localhost/note/<hash>`，侧栏 40×40 缩略图走 `racoon-asset://localhost/note-thumb/<hash>`（Rust 侧异步后台缩放 160px 并加密缓存到 `note_thumbs/` + 内存 LRU），彻底绕开 Base64 JSON IPC 与主线程解码。
  - `<img>` 统一带 `decoding="async"` 与 `loading="lazy"`；NodeView `destroy()` 必须清除 `src` 立即中止在途解码。
  - 侧栏缩略图 `thumb_hash` 与摘要 `desc` 由 Rust `note_store.rs` 在写入、更新与摘要查询时自动从正文推导并自愈回填，避免云同步/PWA 同步来的图片笔记缺失缩略图或露出原始 `![...](hash)` 文本。

## 浣熊日报（AI 新闻简报）

- 代码位置：Worker 端 `cloud/worker.mjs`（隔离的 `NEWS_DB` D1 与 `_news/` R2 前缀），Rust 端 `src-tauri/src/{controller,model,services}/news.rs`（本地独立 `news.sqlite3` + `news_covers/`），前端 `src/app/modules/note/news/`。
- 排版与转场：首页采用 `@chenglou/pretext` 3 栏瀑布流（`templates/times-waterfall/`），每篇栏目标签旁展示不含年份的新闻发生时间（优先 `published_at`，无则回退 `created_at`），悬停右上角浮现无底座双图标（存为笔记 / 不感兴趣，均接 `[popHover]`）；列表按 `ORDER BY seq DESC, created_at DESC` 保证最新推送排最前。
- 详情页与动效：进入详情时外框由宽版（1408px）平滑收拢为窄版（940px），与纸面内 WebGL2 有机消融转场同步，期间三层统一锁定居中宽幅坐标系以防列表重排与竖直硬接缝；顶部报头采用单一全高滚动容器内的 `position: sticky` 半透明暖白磨砂（`blur(18px)`，无嵌套 `backdrop-filter`），左侧居中悬挂手刻朱红「返回」印章 + 书签翻页器 + 青白玉佩，右侧贴边为自定义朱砂内芯滑块与细丝线轨道滚动条（`NgZone` 外 `rAF` + `translate3d` 60fps 同步）。
- AI 采编质量闭环：`GET /api/news/agent/context` 实时下发 `editorial_guide v5`（不缩水高保真编译 + 分信源合规 + 去 AI 腔）；`POST /api/news/agent/push` 内置服务端质量校验（剔除文末参考链接与 URL 后，常规稿实质正文 < 900 字或正文 `< 2` 个 `##`/`###` 分节即返回 `422 CONTENT_TOO_SHALLOW` 打回重写，仅极简公告允许传 `is_brief: true`）；客户端 `preprocessNewsMarkdown` 自动剥离正文首行重复标题、复读导语段与双冒号毛刺。

## 数据存储

- 笔记、白板、书签、标签、配置均由 Rust 侧 SQLite 持久化（`database.sqlite3`，见 `src-tauri/src/services/app_db.rs` 与 `model/note_store.rs`）；密码库独立存在 `vault.sqlite3`（备份在 `vault_backups/`），浣熊日报独立存在 `news.sqlite3`（封面缓存在 `news_covers/`）。
- 数据目录：`~/Library/Application Support/com.medivh-racoon.dev/racoon/{debug|release}/`，按 `cfg!(debug_assertions)` 隔离。`release/` 是已安装的 `/Applications/racoon.app` 的真实数据，不要动。

## 现状与坑

- `services/flowchart_migration.rs` 为旧流程图迁入无限白板的一次性迁移逻辑，仍由 `controller/whiteboard.rs` 暴露迁移命令。
- 只支持 macOS：`main.rs` 的 Windows 分支引用了未定义变量，`controller/output.rs` 依赖 `std::os::unix`。

## 官网（website/）

- 纯静态页面：`index.html`、`styles.css`、`main.js`，没有构建步骤，不加载任何外部资源（字体用系统字体栈）。预览：`python3 -m http.server 4311 --bind 127.0.0.1 --directory website`。
- 风格约束（用户明确要求）：只用黑、白和中性灰；液态玻璃质感；文案简短。应用图标用的是去色版（`assets/icon.webp`，由 `src-tauri/icons/icon.icns` 按 0.15R + 0.15G + 0.70B 混合得到，这样橙色铅笔变深、纸面保持白）。
- 界面展示采用真实应用截图（`assets/shots/*.webp`，由隔离数据目录截取并裁切为整窗、分屏长图与浮层切片），外包液态玻璃画框（`.bezel.glass`）并结合单 rAF 滚动/鼠标视差引擎（首屏 3D 倾角与 Dock 切换、笔记长文滚屏阅读、白板五层景深错位、密码库 Sticky Pin 镜头推进与明文交叉溶解、Bento 图内视差、云同步三层硬件景深）。
- 玻璃的边缘折射只有 Chromium 有：`main.js` 的 `initLens` 给带 `data-lens` 的元素生成位移贴图，通过 `backdrop-filter: url(#…)` 引用。WKWebView 里实测没有折射，显示的是 CSS 里的模糊与高光。地址加 `?lens=0` 可以关掉折射做对比。
- 玻璃元素不能嵌套：Chromium 里带 `backdrop-filter` 的元素内部再放一个带 `backdrop-filter` 的子元素，子元素模糊不到页面上更靠后的内容（实测）。需要叠放时做成兄弟节点，首屏的画框和 Dock 就是这样；`.sec.vault` 必须用 `overflow: clip`（不要用 `overflow: hidden`），以免破坏内部 `.pin-inner` 的 `position: sticky`。
- 文案里的数字要和代码对得上：白板 15 种节点、5 套模板，12 个编解码工具，密码库"100,000 条约 1.5 秒"来自上面密码库一节的实测（页脚有脚注）。功能增减后要同步改。
- 下载按钮指向 `https://github.com/Maydisease/racoon-releases/releases/latest`。
- 检查 WebKit 里的样子：`/tmp/vault-bench-webkit --url http://127.0.0.1:4311/ --scale 2 --focus 0 --width 1440 --height 928 --eval '<js>' --snapshot a.png --capture b.png`。必须带 `--snapshot`，否则 `--eval` 和 `--capture` 都不会执行。
