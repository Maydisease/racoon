import {Injectable} from '@angular/core';
import {i18nT, TranslationKey} from '../share/i18n';

interface ShortcutConfigItem {
  id: string;
  type: string;
  labelKey: TranslationKey;
  readonly desc: string;
  readonly desc_han: string;
  key: string;
}

export enum SHORTCUT_CONF_ENUM {
  NOTE_ADD_NOTE = "NOTE.ADD_NOTE",
  NOTE_CHANGE_SEARCH_MODE = "NOTE.CHANGE_SEARCH_MODE",
  NOTE_FOCUS_SEARCH_WIDGET = "NOTE.FOCUS_SEARCH_WIDGET",
  NOTE_MANAGER_IMAGE = "NOTE.MANAGER_IMAGE",
  NOTE_EDIT_SET_HEADING_1_TEXT = "NOTE.EDIT.SET_HEADING_1_TEXT",
  NOTE_EDIT_SET_HEADING_2_TEXT = "NOTE.EDIT.SET_HEADING_2_TEXT",
  NOTE_EDIT_SET_HEADING_3_TEXT = "NOTE.EDIT.SET_HEADING_3_TEXT",
  NOTE_EDIT_SET_HEADING_4_TEXT = "NOTE.EDIT.SET_HEADING_4_TEXT",
  NOTE_EDIT_SET_HEADING_5_TEXT = "NOTE.EDIT.SET_HEADING_5_TEXT",
  NOTE_EDIT_SET_HEADING_6_TEXT = "NOTE.EDIT.SET_HEADING_6_TEXT",
  NOTE_EDIT_INSERT_LINK = "NOTE.EDIT.INSERT_LINK",
  NOTE_EDIT_INSERT_ITALIC_TEXT = "NOTE.EDIT.INSERT_ITALIC_TEXT",
  NOTE_EDIT_INSERT_STRIKETHROUGH_TEXT = "NOTE.EDIT.INSERT_STRIKETHROUGH_TEXT",
  NOTE_EDIT_INSERT_BOLD_TEXT = "NOTE.EDIT.INSERT_BOLD_TEXT",
  NOTE_EDIT_INSERT_TABLE = "NOTE.EDIT.INSERT_TABLE",
  NOTE_EDIT_CHANGE_FULLSCREEN_MODE = "NOTE.EDIT.CHANGE_FULLSCREEN_MODE",
  NOTE_ZEN_MODE = "NOTE.ZEN_MODE",
}

function createShortcutItem(
  id: SHORTCUT_CONF_ENUM,
  type: string,
  labelKey: TranslationKey,
  key: string,
): ShortcutConfigItem {
  return {
    id,
    type,
    labelKey,
    key,
    get desc(): string {
      return i18nT(labelKey);
    },
    get desc_han(): string {
      return i18nT(labelKey);
    },
  };
}

@Injectable({providedIn: 'root'})
export class ShortcutService {

  SHORTCUT_CONF: Map<any, any> = new Map();
  list: ShortcutConfigItem[] = [];

  constructor() {
    const entries: Array<[SHORTCUT_CONF_ENUM, string, TranslationKey, string]> = [
      [SHORTCUT_CONF_ENUM.NOTE_ADD_NOTE, 'common', 'common.shortcut.addNote', '⌃ + N'],
      [SHORTCUT_CONF_ENUM.NOTE_FOCUS_SEARCH_WIDGET, 'common', 'common.shortcut.focusSearch', '⇧ + ⌘ + F'],
      [SHORTCUT_CONF_ENUM.NOTE_CHANGE_SEARCH_MODE, 'common', 'common.shortcut.toggleSearchMode', '⌘ + E'],
      [SHORTCUT_CONF_ENUM.NOTE_MANAGER_IMAGE, 'common', 'common.shortcut.imageManager', ''],
      [SHORTCUT_CONF_ENUM.NOTE_EDIT_SET_HEADING_1_TEXT, 'edit', 'common.shortcut.heading1', '⌘ + 1'],
      [SHORTCUT_CONF_ENUM.NOTE_EDIT_SET_HEADING_2_TEXT, 'edit', 'common.shortcut.heading2', '⌘ + 2'],
      [SHORTCUT_CONF_ENUM.NOTE_EDIT_SET_HEADING_3_TEXT, 'edit', 'common.shortcut.heading3', '⌘ + 3'],
      [SHORTCUT_CONF_ENUM.NOTE_EDIT_SET_HEADING_4_TEXT, 'edit', 'common.shortcut.heading4', '⌘ + 4'],
      [SHORTCUT_CONF_ENUM.NOTE_EDIT_SET_HEADING_5_TEXT, 'edit', 'common.shortcut.heading5', '⌘ + 5'],
      [SHORTCUT_CONF_ENUM.NOTE_EDIT_SET_HEADING_6_TEXT, 'edit', 'common.shortcut.heading6', '⌘ + 6'],
      [SHORTCUT_CONF_ENUM.NOTE_EDIT_INSERT_LINK, 'edit', 'common.shortcut.insertLink', '⌃ + L'],
      [SHORTCUT_CONF_ENUM.NOTE_EDIT_INSERT_ITALIC_TEXT, 'edit', 'common.shortcut.insertItalic', '⌃ + I'],
      [SHORTCUT_CONF_ENUM.NOTE_EDIT_INSERT_STRIKETHROUGH_TEXT, 'edit', 'common.shortcut.insertStrike', '⌃ + U'],
      [SHORTCUT_CONF_ENUM.NOTE_EDIT_INSERT_BOLD_TEXT, 'edit', 'common.shortcut.insertBold', '⌃ + B'],
      [SHORTCUT_CONF_ENUM.NOTE_EDIT_INSERT_TABLE, 'edit', 'common.shortcut.insertTable', '⌃ + T'],
      [SHORTCUT_CONF_ENUM.NOTE_EDIT_CHANGE_FULLSCREEN_MODE, 'edit', 'common.shortcut.toggleFullscreen', '⌘ + \\'],
      [SHORTCUT_CONF_ENUM.NOTE_ZEN_MODE, 'common', 'common.shortcut.zenMode', '⌘ + \\'],
    ];

    for (const [id, type, labelKey, key] of entries) {
      this.SHORTCUT_CONF.set(id, createShortcutItem(id, type, labelKey, key));
    }
    this.init();
  }

  init() {
    this.list = Array.from(this.SHORTCUT_CONF.values());
  }

}
