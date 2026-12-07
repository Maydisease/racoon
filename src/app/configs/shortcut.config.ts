import {Injectable} from '@angular/core';

interface ShortcutConfigItem {
  id: string;
  type: string;
  desc: string;
  desc_han: string;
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

@Injectable({providedIn: 'root'})
export class ShortcutService {

  SHORTCUT_CONF = new Map();
  list: ShortcutConfigItem[] = [];

  constructor() {
    this.SHORTCUT_CONF.set(SHORTCUT_CONF_ENUM.NOTE_ADD_NOTE, {
      type: "common",
      desc: "Add Note",
      desc_han: "添加一篇日志",
      key: "⌃ + N"
    });
    this.SHORTCUT_CONF.set(SHORTCUT_CONF_ENUM.NOTE_FOCUS_SEARCH_WIDGET, {
      type: "common",
      desc: "Auto-focus on the search ",
      desc_han: "自动聚焦搜索组件",
      key: "⇧ + ⌘ + F"
    });
    this.SHORTCUT_CONF.set(SHORTCUT_CONF_ENUM.NOTE_CHANGE_SEARCH_MODE, {
      type: "common",
      desc: "Toggle Global/Content Search",
      desc_han: "切换搜索模式",
      key: "⌘ + E"
    });
    this.SHORTCUT_CONF.set(SHORTCUT_CONF_ENUM.NOTE_MANAGER_IMAGE, {
      type: "common",
      desc: "Image Manager",
      desc_han: "管理图片",
      key: ""
    });
    this.SHORTCUT_CONF.set(SHORTCUT_CONF_ENUM.NOTE_EDIT_SET_HEADING_1_TEXT, {
      type: "edit",
      desc: "Set Heading Text 1",
      desc_han: "编辑器设置1级标题",
      key: "⌘ + 1",
    });
    this.SHORTCUT_CONF.set(SHORTCUT_CONF_ENUM.NOTE_EDIT_SET_HEADING_2_TEXT, {
      type: "edit",
      desc: "Set Heading Text 2",
      desc_han: "编辑器设置2级标题",
      key: "⌘ + 2",
    });
    this.SHORTCUT_CONF.set(SHORTCUT_CONF_ENUM.NOTE_EDIT_SET_HEADING_3_TEXT, {
      type: "edit",
      desc: "Set Heading Text 1 3",
      desc_han: "编辑器设置3级标题",
      key: "⌘ + 3",
    });
    this.SHORTCUT_CONF.set(SHORTCUT_CONF_ENUM.NOTE_EDIT_SET_HEADING_4_TEXT, {
      type: "edit",
      desc: "Set Heading Text 4",
      desc_han: "编辑器设置4级标题",
      key: "⌘ + 4",
    });
    this.SHORTCUT_CONF.set(SHORTCUT_CONF_ENUM.NOTE_EDIT_SET_HEADING_5_TEXT, {
      type: "edit",
      desc: "Set Heading Text 5",
      desc_han: "编辑器设置5级标题",
      key: "⌘ + 5",
    });
    this.SHORTCUT_CONF.set(SHORTCUT_CONF_ENUM.NOTE_EDIT_SET_HEADING_6_TEXT, {
      type: "edit",
      desc: "Set Heading Text 6",
      desc_han: "编辑器设置6级标题",
      key: "⌘ + 6",
    });
    this.SHORTCUT_CONF.set(SHORTCUT_CONF_ENUM.NOTE_EDIT_INSERT_LINK, {
      type: "edit",
      desc: "Insert link",
      desc_han: "编辑器插入链接",
      key: "⌃ + L",
    });
    this.SHORTCUT_CONF.set(SHORTCUT_CONF_ENUM.NOTE_EDIT_INSERT_ITALIC_TEXT, {
      type: "edit",
      desc: "Insert italic text",
      desc_han: "编辑器插入斜体文字",
      key: "⌃ + I",
    });
    this.SHORTCUT_CONF.set(SHORTCUT_CONF_ENUM.NOTE_EDIT_INSERT_STRIKETHROUGH_TEXT, {
      type: "edit",
      desc: "Insert strikethrough text",
      desc_han: "编辑器插入贯穿线文字",
      key: "⌃ + U",
    });
    this.SHORTCUT_CONF.set(SHORTCUT_CONF_ENUM.NOTE_EDIT_INSERT_BOLD_TEXT, {
      type: "edit",
      desc: "Insert bold text",
      desc_han: "编辑器插入粗体文字",
      key: "⌃ + B",
    });
    this.SHORTCUT_CONF.set(SHORTCUT_CONF_ENUM.NOTE_EDIT_INSERT_TABLE, {
      type: "edit",
      desc: "Insert table",
      desc_han: "编辑器插入表格",
      key: "⌃ + T",
    });
    this.SHORTCUT_CONF.set(SHORTCUT_CONF_ENUM.NOTE_EDIT_CHANGE_FULLSCREEN_MODE, {
      type: "edit",
      desc: "InFullscreen/exitFullScreen",
      desc_han: "编辑器进入全屏/退出全屏",
      key: "⌘ + \\",
    });
    this.SHORTCUT_CONF.set(SHORTCUT_CONF_ENUM.NOTE_ZEN_MODE, {
      type: "common",
      desc: "Toggle Immersive Zen Mode",
      desc_han: "切换超级沉浸禅定模式",
      key: "⌘ + \\",
    });
    this.init();
  }

  init() {
    this.list = [];
    this.SHORTCUT_CONF.forEach((value, key) => {
      this.list.push({
        id: key,
        ...value,
      })
    })
  }

}
