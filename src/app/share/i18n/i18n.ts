import {LocaleId, LocaleMode, TranslationParams} from './i18n.types';
import {LOCALE_DICTS, TranslationKey} from './locales';

export const LOCALE_CACHE_KEY = 'racoon.locale.v1';

export const LOCALE_NATIVE_NAMES: Readonly<Record<LocaleId, string>> = {
  'zh-CN': '简体中文',
  'zh-TW': '繁體中文',
  'en': 'English',
};

export function normalizeLocaleMode(raw?: string | null): LocaleMode {
  if (!raw) return 'system';
  const trimmed = String(raw).trim();
  const lower = trimmed.toLowerCase();
  if (lower === 'system' || lower === 'auto') return 'system';
  if (lower === 'zh-cn' || lower === 'zh-hans' || lower === 'zh-hans-cn' || lower === 'zh') return 'zh-CN';
  if (lower === 'zh-tw' || lower === 'zh-hk' || lower === 'zh-mo' || lower.startsWith('zh-hant')) return 'zh-TW';
  if (lower === 'en' || lower.startsWith('en-')) return 'en';
  return 'system';
}

export function resolveSystemLocale(navigatorLang?: string | null): LocaleId {
  const raw = (navigatorLang ?? (typeof navigator !== 'undefined' ? navigator.language : '') ?? '').trim().toLowerCase();
  if (!raw) return 'zh-CN';
  if (raw.startsWith('zh')) {
    if (
      raw.includes('hant') ||
      raw.includes('-tw') ||
      raw.includes('-hk') ||
      raw.includes('-mo') ||
      raw.includes('_tw') ||
      raw.includes('_hk') ||
      raw.includes('_mo')
    ) {
      return 'zh-TW';
    }
    return 'zh-CN';
  }
  return 'en';
}

export function resolveLocale(mode: LocaleMode, navigatorLang?: string | null): LocaleId {
  if (mode === 'system') {
    return resolveSystemLocale(navigatorLang);
  }
  return mode;
}

export function toIntlLocale(locale: LocaleId): string {
  switch (locale) {
    case 'zh-CN': return 'zh-CN';
    case 'zh-TW': return 'zh-TW';
    case 'en': return 'en-US';
  }
}

export function readCachedLocaleMode(): LocaleMode {
  try {
    const raw = localStorage.getItem(LOCALE_CACHE_KEY);
    if (!raw) return 'system';
    const parsed = JSON.parse(raw);
    return normalizeLocaleMode(typeof parsed === 'string' ? parsed : parsed?.mode);
  } catch {
    return 'system';
  }
}

let activeLocaleBridge: LocaleId = resolveLocale(readCachedLocaleMode());

export function setActiveLocaleBridge(locale: LocaleId): void {
  activeLocaleBridge = locale;
}

export function getActiveLocale(): LocaleId {
  return activeLocaleBridge;
}

export function getIntlLocale(): string {
  return toIntlLocale(activeLocaleBridge);
}

export function formatTemplate(template: string, params?: TranslationParams): string {
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (match, name) => {
    const val = params[name];
    return val === null || val === undefined ? match : String(val);
  });
}

export function translateForLocale(
  locale: LocaleId,
  key: TranslationKey | (string & {}),
  params?: TranslationParams,
): string {
  const dict = LOCALE_DICTS[locale] ?? LOCALE_DICTS['zh-CN'];
  const raw = dict[key] ?? LOCALE_DICTS['zh-CN'][key] ?? key;
  return formatTemplate(raw, params);
}

/**
 * Non-DI translation bridge for pure utility modules, canvas renderers, and static registries.
 * Always reflects the live locale managed by I18nService.
 */
export function i18nT(key: TranslationKey | (string & {}), params?: TranslationParams): string {
  return translateForLocale(activeLocaleBridge, key, params);
}
