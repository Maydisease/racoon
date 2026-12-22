import {LocaleId, TranslationPack} from '../i18n.types';
import {COMMON_PACK} from './packs/common.pack';
import {NAV_PACK} from './packs/nav.pack';
import {SETTING_PACK} from './packs/setting.pack';
import {NOTE_PACK} from './packs/note.pack';
import {NEWS_PACK} from './packs/news.pack';
import {VAULT_PACK} from './packs/vault.pack';
import {WHITEBOARD_PACK} from './packs/whiteboard.pack';
import {BOOKMARK_PACK} from './packs/bookmark.pack';
import {TRANSFORM_PACK} from './packs/transform.pack';

export const ALL_PACKS = {
  ...COMMON_PACK,
  ...NAV_PACK,
  ...SETTING_PACK,
  ...NOTE_PACK,
  ...NEWS_PACK,
  ...VAULT_PACK,
  ...WHITEBOARD_PACK,
  ...BOOKMARK_PACK,
  ...TRANSFORM_PACK,
} as const satisfies TranslationPack;

export type TranslationKey = keyof typeof ALL_PACKS;

const zhCN: Record<string, string> = {};
const zhTW: Record<string, string> = {};
const en: Record<string, string> = {};

for (const [key, tuple] of Object.entries(ALL_PACKS)) {
  zhCN[key] = tuple[0];
  zhTW[key] = tuple[1];
  en[key] = tuple[2];
}

export const LOCALE_DICTS: Readonly<Record<LocaleId, Readonly<Record<string, string>>>> = {
  'zh-CN': zhCN,
  'zh-TW': zhTW,
  'en': en,
};
