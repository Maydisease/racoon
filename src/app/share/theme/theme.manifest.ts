import type {TranslationKey} from '../i18n/locales';

/**
 * Racoon 多皮肤核心契约（ThemeManifest）。
 *
 * 架构红线：
 * 1. 业务组件只消费 Manifest 声明的能力枚举（controlStyle / iconPack / layouts / chrome / vaultCanvas），
 *    严禁在业务代码里直接写死具体皮肤名（如 `theme.active.id === 'snow'`）。
 * 2. 新增一套主题只需在 `theme.registry.ts` 注册一份 Manifest + 对应 Token 样式表，
 *    无需修改 Rust 枚举、首屏防闪白脚本或业务模板。
 */

export type ColorScheme = 'dark' | 'light';
export type ControlStyle = 'liquid-glass' | 'comic-paper' | 'minimal';
export type IconPackId = 'line' | 'snow-comic';
export type SettingsNavLayout = 'top-tabs' | 'sidebar-tree';
export type AuditDockVariant = 'glow-card' | 'quiet-link';
export type NewsEmptyVariant = 'editorial-card' | 'first-issue';
export type LockSceneVariant = 'star-trails' | 'snowfall';
export type VaultCanvasMode = 'flat' | 'snow-glass';

export interface MonacoThemeRule {
  readonly token: string;
  readonly foreground?: string;
  readonly background?: string;
  readonly fontStyle?: string;
}

export interface MonacoThemeSpec {
  readonly name: string;
  readonly base: 'vs' | 'vs-dark' | 'hc-black';
  readonly inherit: boolean;
  readonly rules: readonly MonacoThemeRule[];
  readonly colors: Readonly<Record<string, string>>;
}

export interface ThemeLayouts {
  /** 设置页导航形态：顶部模块胶囊 Tab 或左侧全部分组树 */
  readonly settingsNav: SettingsNavLayout;
  /** 笔记侧栏 AI 清理入口形态：底部圆钮流光卡 或 整行静默入口 */
  readonly auditDock: AuditDockVariant;
}

export interface ThemeChrome {
  /** 启动锁屏与密码库锁屏共用的背景场景 */
  readonly lockScene: LockSceneVariant;
  /** 松林插画同时提供枝头落雪的位置，按原图坐标取样。 */
  readonly lockForest?: string;
  /** 隐藏开发模式设置齿轮上的红点 */
  readonly hideDebugDot: boolean;
  /** 在纯本地模式下给云图标加柔和本地标记 */
  readonly showLocalCloudBadge: boolean;
  /** 笔记侧栏顶部展示「浣熊日报」快捷入口行 */
  readonly noteSidebarDailyLink: boolean;
  /** 笔记列表选中行启用液态玻璃贴片（需开启液态玻璃效果） */
  readonly noteListActiveGlass: boolean;
  /** 笔记顶栏采用紧凑元信息（「更新于…」+「对比」按钮） */
  readonly noteCompactMeta: boolean;
  /** 笔记侧栏空状态展示插画与新建引导按钮 */
  readonly noteIllustratedEmpty: boolean;
  /** 日报顶栏左侧无同步摘要时显示日期徽章 */
  readonly newsTopbarDate: boolean;
  /** 日报空状态版面风格 */
  readonly newsEmptyVariant: NewsEmptyVariant;
}

export interface ThemeVaultCanvasSpec {
  readonly mode: VaultCanvasMode;
  readonly cardRadius?: number;
}

export interface ThemeManifest {
  readonly id: string;
  readonly label: string;
  readonly labelKey: TranslationKey;
  readonly scheme: ColorScheme;
  /** 窗口冷启动背景色（#RRGGBB），同步给 Rust NSWindow 与 index.html 首屏防闪白 */
  readonly windowBg: string;
  /** LiquidGlassScene 采样面色；缺省时沿用调用方暗色基准 */
  readonly glassSurfaceColor?: string;
  /** 基础控件视觉语言（映射为 html[data-control="..."]） */
  readonly controlStyle: ControlStyle;
  /** 侧栏与设置导航图标包 */
  readonly iconPack: IconPackId;
  readonly layouts: ThemeLayouts;
  readonly chrome: ThemeChrome;
  readonly vaultCanvas: ThemeVaultCanvasSpec;
  /** 编辑器 Monaco 配色；为 null 时浅色用 vs，深色沿用调用方默认主题 */
  readonly monaco: MonacoThemeSpec | null;
}

export interface Appearance {
  mode: string;
}

export interface AppearanceNativePayload extends Appearance {
  resolvedScheme: ColorScheme;
  resolvedBgHex: string;
}
