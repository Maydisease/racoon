import type {TranslationKey} from '../i18n/locales';
import type {LoadLockMotion} from './lock-motion';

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
export type LockSceneVariant = 'star-trails' | 'snowfall' | 'petals' | 'illustration' | 'procedural';
export type LockPetalTone = 'petal' | 'leaf' | 'ember';
export type VaultCanvasMode = 'flat' | 'snow-glass';
export type VaultGlassTone = 'light' | 'dark';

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
  /** 插画在减动模式下保留 lockForest。纯绘制场景没有海报，按需绘出一帧。 */
  readonly lockMotion?: LoadLockMotion;
  /** petals 锁屏场景的粒子形态（樱瓣 / 茗叶 / 暖光尘） */
  readonly lockSceneTone?: LockPetalTone;
  /** 锁屏场景自定义主色调（CSS RGB 三元组如 "140, 238, 224"） */
  readonly lockSceneColor?: string;
  /** 松林/地平线插画（snowfall 同时提供枝头落雪位置，按原图坐标取样） */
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
  /** 密码库 WebGL2 玻璃折射背景 SVG 路径；缺省沿用松间雪背景 */
  readonly sceneUrl?: string;
  /** 玻璃卡片明暗基调：浅色磨砂或深色烟熏折射玻璃 */
  readonly glassTone?: VaultGlassTone;
  /** 8 色和谐玻璃微染色盘（缺省沿用松间雪 8 色） */
  readonly tints?: readonly string[];
}

export interface ThemeManifest {
  readonly id: string;
  readonly label: string;
  readonly labelKey: TranslationKey;
  /** 只用于外观搜索的别名，不参与主题 ID 解析或持久化。 */
  readonly searchNames?: readonly string[];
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
