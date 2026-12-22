import {
  DEFAULT_DARK_THEME_ID, DEFAULT_LIGHT_THEME_ID, LEGACY_THEME_ALIASES,
  themeAttributes, themeRegistry, ThemeRegistry,
} from '../src/app/share/theme/theme.registry';

// Inline the small, public first-paint subset only. No extra request or cached palette.
export function renderThemeIndex(html: string, registry: ThemeRegistry): string {
  const marker = '/* RACOON_THEMES */ null';
  if (!html.includes(marker)) throw new Error('Missing theme catalog in index.html');
  const catalog = {
    dark: DEFAULT_DARK_THEME_ID,
    light: DEFAULT_LIGHT_THEME_ID,
    themes: registry.themes.map(t => ({
      attrs: themeAttributes(t),
      bg: t.windowBg,
      aliases: Object.keys(LEGACY_THEME_ALIASES).filter(id => LEGACY_THEME_ALIASES[id] === t.id),
    })),
  };
  return html.replace(marker, () => JSON.stringify(catalog).replace(/</g, '\\u003c'));
}

export default function transform(_target: unknown, html: string): string {
  return renderThemeIndex(html, themeRegistry);
}
