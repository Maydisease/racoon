export type LocaleId = 'zh-CN' | 'zh-TW' | 'en';
export type LocaleMode = LocaleId | 'system';

/**
 * Co-located tri-lingual translation tuple: [简体中文, 繁體中文, English].
 * Using a fixed 3-tuple guarantees compile-time parity across all supported locales.
 */
export type TranslationTuple = readonly [zhCN: string, zhTW: string, en: string];
export type TranslationPack = Readonly<Record<string, TranslationTuple>>;
export type TranslationParams = Record<string, string | number | null | undefined>;

export interface LocalePrefs {
  mode: LocaleMode;
  resolvedLocale?: LocaleId;
}

export interface LocaleChoice {
  readonly id: LocaleMode;
  readonly nativeLabel?: string;
  readonly labelKey?: string;
}
