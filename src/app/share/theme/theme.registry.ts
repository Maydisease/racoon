import type {ThemeManifest} from './theme.manifest';
import {SAKURA_THEME} from './skins/sakura/manifest';
import {PARCHMENT_THEME} from './skins/parchment/manifest';
import {PORCELAIN_THEME} from './skins/porcelain/manifest';
import {MATCHA_THEME} from './skins/matcha/manifest';
import {AURORA_THEME} from './skins/aurora/manifest';
import {AMBER_THEME} from './skins/amber/manifest';
import {VELVET_THEME} from './skins/velvet/manifest';
import {NORDIC_THEME} from './skins/nordic/manifest';
import {RIVIERA_THEME} from './skins/riviera/manifest';
import {IRIS_THEME} from './skins/iris/manifest';
import {ATLAS_THEME} from './skins/atlas/manifest';
import {SAFFRON_THEME} from './skins/saffron/manifest';
import {ABYSS_THEME} from './skins/abyss/manifest';
import {CINNABAR_THEME} from './skins/cinnabar/manifest';
import {ORBIT_THEME} from './skins/orbit/manifest';
import {METRO_THEME} from './skins/metro/manifest';
import {ECLIPSE_THEME} from './skins/eclipse/manifest';
import {EVA_THEME} from './skins/eva/manifest';

export const OBSIDIAN_THEME: ThemeManifest = {
  id: 'obsidian',
  label: '深邃黑曜',
  labelKey: 'setting.appearance.theme.obsidian',
  scheme: 'dark',
  windowBg: '#1e1f22',
  controlStyle: 'liquid-glass',
  iconPack: 'line',
  layouts: {
    settingsNav: 'top-tabs',
    auditDock: 'glow-card',
  },
  chrome: {
    lockScene: 'star-trails',
    hideDebugDot: false,
    showLocalCloudBadge: false,
    noteSidebarDailyLink: false,
    noteListActiveGlass: false,
    noteCompactMeta: false,
    noteIllustratedEmpty: false,
    newsTopbarDate: false,
    newsEmptyVariant: 'editorial-card',
  },
  vaultCanvas: {
    mode: 'flat',
  },
  monaco: null,
};

export const SNOW_THEME: ThemeManifest = {
  id: 'snow',
  label: '松间雪',
  labelKey: 'setting.appearance.theme.snow',
  scheme: 'light',
  windowBg: '#e7eeef',
  glassSurfaceColor: '#fbfdfc',
  controlStyle: 'comic-paper',
  iconPack: 'snow-comic',
  layouts: {
    settingsNav: 'sidebar-tree',
    auditDock: 'quiet-link',
  },
  chrome: {
    lockScene: 'snowfall',
    lockForest: 'assets/themes/snow/alpine.webp',
    hideDebugDot: true,
    showLocalCloudBadge: true,
    noteSidebarDailyLink: true,
    noteListActiveGlass: true,
    noteCompactMeta: true,
    noteIllustratedEmpty: true,
    newsTopbarDate: true,
    newsEmptyVariant: 'first-issue',
  },
  vaultCanvas: {
    mode: 'snow-glass',
    cardRadius: 14,
  },
  monaco: {
    name: 'racoon-snow',
    base: 'vs',
    inherit: true,
    rules: [
      {token: 'string', foreground: '925033'},
      {token: 'string.key.json', foreground: '246550'},
      {token: 'keyword', foreground: '345F87'},
      {token: 'number', foreground: '345F87'},
    ],
    colors: {
      'editor.background': '#FBFDFC',
      'editor.foreground': '#202E2A',
      'editorGutter.background': '#FBFDFC',
      'editor.lineHighlightBackground': '#F1F4ED',
      'editor.lineHighlightBorder': '#00000000',
      'editorLineNumber.foreground': '#69776C',
      'editor.selectionBackground': '#C7DECF',
      'editorCursor.foreground': '#306853',
      'scrollbar.shadow': '#00000000',
    },
  },
};

export const THEME_MANIFESTS: readonly ThemeManifest[] = [
  OBSIDIAN_THEME,
  SNOW_THEME,
  SAKURA_THEME,
  PARCHMENT_THEME,
  PORCELAIN_THEME,
  MATCHA_THEME,
  AURORA_THEME,
  AMBER_THEME,
  VELVET_THEME,
  NORDIC_THEME,
  RIVIERA_THEME,
  IRIS_THEME,
  ATLAS_THEME,
  SAFFRON_THEME,
  ABYSS_THEME,
  CINNABAR_THEME,
  ORBIT_THEME,
  METRO_THEME,
  ECLIPSE_THEME,
  EVA_THEME,
] as const;

export const DEFAULT_DARK_THEME_ID = OBSIDIAN_THEME.id;
export const DEFAULT_LIGHT_THEME_ID = SNOW_THEME.id;

/** 历史版本遗留主题别名兼容映射 */
export const LEGACY_THEME_ALIASES: Readonly<Record<string, string>> = {
  glacier: SNOW_THEME.id,
};

// Angular 与构建时的首屏脚本共享同一份属性映射。仅写入确定的标量，切换时全量覆盖。
export function themeAttributes(theme: ThemeManifest) {
  return {
    theme: theme.id,
    scheme: theme.scheme,
    control: theme.controlStyle,
    iconPack: theme.iconPack,
    settingsNav: theme.layouts.settingsNav,
    vaultCanvas: theme.vaultCanvas.mode,
    vaultTone: theme.vaultCanvas.glassTone ?? 'default',
  };
}

export class ThemeRegistry {
  readonly choices;
  private readonly byId = new Map<string, ThemeManifest>();

  constructor(readonly themes: readonly ThemeManifest[]) {
    for (const theme of themes) {
      const id = theme.id;
      // 与 Rust is_valid_theme_id 保持一致。system 和兼容别名不能成为主题 ID。
      if (!/^[a-z0-9][a-z0-9_-]{0,31}$/.test(id) || id === 'system' ||
          Object.hasOwn(LEGACY_THEME_ALIASES, id) || this.byId.has(id)) {
        throw new Error(`Invalid or duplicate theme id: ${id}`);
      }
      if (!/^#[0-9a-f]{6}$/i.test(theme.windowBg)) {
        throw new Error(`Invalid window background for ${id}`);
      }
      this.byId.set(id, theme);
    }
    if (this.byId.get(DEFAULT_DARK_THEME_ID)?.scheme !== 'dark' ||
        this.byId.get(DEFAULT_LIGHT_THEME_ID)?.scheme !== 'light' ||
        Object.values(LEGACY_THEME_ALIASES).some(id => !this.byId.has(id))) {
      throw new Error('Missing theme default or alias target');
    }
    this.choices = [
      ...this.themes.map(t => ({id: t.id, labelKey: t.labelKey, searchNames: t.searchNames ?? [], previews: [t]})),
      {id: 'system', labelKey: 'setting.appearance.theme.system' as const, searchNames: [],
        previews: [this.resolve('system', false), this.resolve('system', true)]},
    ];
  }

  normalize(raw?: string | null): string {
    const id = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
    if (id === 'system' || this.byId.has(id)) return id;
    return Object.hasOwn(LEGACY_THEME_ALIASES, id) ? LEGACY_THEME_ALIASES[id] : DEFAULT_DARK_THEME_ID;
  }

  resolve(mode: string, systemPrefersDark: boolean): ThemeManifest {
    const id = this.normalize(mode);
    const system = systemPrefersDark ? DEFAULT_DARK_THEME_ID : DEFAULT_LIGHT_THEME_ID;
    return this.byId.get(id === 'system' ? system : id)!;
  }
}

export const themeRegistry = new ThemeRegistry(THEME_MANIFESTS);
