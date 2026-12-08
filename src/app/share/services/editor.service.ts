import {Injectable} from '@angular/core';
import type * as monaco from "monaco-editor";
import {FileItem} from "./db.service";

export interface RichEditorCommandTarget {
  focus(): void;
  insertText(content: string): void;
  toggleHeading(level: number): void;
  toggleBold(): void;
  toggleItalic(): void;
  toggleStrike(): void;
  insertLink(title?: string, url?: string): void;
  insertTable(): void;
  insertImage(src: string, alt?: string): void;
  insertImageFiles(files: FileItem[]): void;
}

@Injectable({providedIn: 'root'})
export class EditorService {

  public editorInst: null | monaco.editor.IStandaloneCodeEditor = null;
  public activeRichEditor: null | RichEditorCommandTarget = null;

  constructor() {
  }

  focusActive() {
    if (this.activeRichEditor) {
      this.activeRichEditor.focus();
      return;
    }
    this.editorInst?.focus();
  }

  insert(content: string) {
    if (this.activeRichEditor) {
      this.activeRichEditor.insertText(content);
      return;
    }

    if (!this.editorInst) {
      return;
    }

    const text = content;
    const range = this.editorInst.getSelection();

    if (!range) {
      return;
    }

    this.editorInst.executeEdits('', [{
      range: range!,
      text: text,
      forceMoveMarkers: true
    }]);

    // 选中刚插入的链接文字
    var endLineNumber = range.startLineNumber;
    var endColumn = range.startColumn + text.length;
    this.editorInst.setSelection({
      startLineNumber: endLineNumber,
      startColumn: range.startColumn,
      endLineNumber,
      endColumn,
    });
  }

  insertHeadingText(num: number = 1) {
    if (this.activeRichEditor) {
      this.activeRichEditor.toggleHeading(num);
      return;
    }
    let insertTitle = "example";
    let selectTextValue: undefined | string;

    if (!this.editorInst) {
      return;
    }

    const range = this.editorInst.getSelection();

    if (range) {
      selectTextValue = this.editorInst.getModel()?.getValueInRange(range);
    }

    if (selectTextValue) {
      insertTitle = selectTextValue;
    }

    let symbol = "#".repeat(num);
    this.insert(`${symbol} ${insertTitle}`);
  }

  insertLinkText(title = '', url = '') {
    if (this.activeRichEditor) {
      this.activeRichEditor.insertLink(title, url);
      return;
    }
    let insertTitle = "example";
    let insertUrl = "https://example.com";
    let selectTextValue: undefined | string;

    if (!this.editorInst) {
      return;
    }

    const range = this.editorInst.getSelection();

    if (range) {
      selectTextValue = this.editorInst.getModel()?.getValueInRange(range);
    }

    if (selectTextValue) {
      insertTitle = selectTextValue;
    }

    if (title) {
      insertTitle = title;
    }

    if (url) {
      insertUrl = url;
    }

    this.insert(`[${insertTitle}](${insertUrl})`);
  }

  insertBoldText(text: string = "") {
    if (this.activeRichEditor) {
      this.activeRichEditor.toggleBold();
      return;
    }
    let insertText = "example";
    let selectTextValue: undefined | string;

    if (!this.editorInst) {
      return;
    }

    const range = this.editorInst.getSelection();

    if (range) {
      selectTextValue = this.editorInst.getModel()?.getValueInRange(range);
    }

    if (selectTextValue) {
      insertText = selectTextValue;
    }

    if (text) {
      insertText = text;
    }

    this.insert(`**${insertText}**`);
  }

  insertItalicText(text: string = "") {
    if (this.activeRichEditor) {
      this.activeRichEditor.toggleItalic();
      return;
    }
    let insertText = "example";
    let selectTextValue: undefined | string;

    if (!this.editorInst) {
      return;
    }

    const range = this.editorInst.getSelection();

    if (range) {
      selectTextValue = this.editorInst.getModel()?.getValueInRange(range);
    }

    if (selectTextValue) {
      insertText = selectTextValue;
    }

    if (text) {
      insertText = text;
    }

    this.insert(`*${insertText}*`);
  }

  insertStrikethroughText(text: string = "") {
    if (this.activeRichEditor) {
      this.activeRichEditor.toggleStrike();
      return;
    }
    let insertText = "example";
    let selectTextValue: undefined | string;

    if (!this.editorInst) {
      return;
    }

    const range = this.editorInst.getSelection();

    if (range) {
      selectTextValue = this.editorInst.getModel()?.getValueInRange(range);
    }

    if (selectTextValue) {
      insertText = selectTextValue;
    }

    if (text) {
      insertText = text;
    }

    this.insert(`~~${insertText}~~`);
  }

  insertImage(url: string, title = "") {
    if (this.activeRichEditor) {
      this.activeRichEditor.insertImage(url, title);
      return;
    }

    console.log('999999999', url, title)

    let insertTitle = "example";
    let selectTextValue: undefined | string;

    if (!this.editorInst) {
      return;
    }

    const range = this.editorInst.getSelection();

    if (range) {
      selectTextValue = this.editorInst.getModel()?.getValueInRange(range);
    }

    if (selectTextValue) {
      insertTitle = selectTextValue;
    }

    if (title) {
      insertTitle = title;
    }

    // 优先级 传入的title > 选中的title > 默认title

    let rawText = `![${insertTitle}](${url})`;

    this.insert(rawText);
  }

  insertTable() {
    if (this.activeRichEditor) {
      this.activeRichEditor.insertTable();
      return;
    }

    let insertTitle = `
| Header 1 | Header 2 |
|----------|----------|
| Row 1    | Data 1   |
| Row 2    | Data 2   |
    `;

    // 优先级 传入的title > 选中的title > 默认title

    this.insert(`${insertTitle}`);
  }

  fileListToInsertImageList(files: FileItem[]) {
    if (this.activeRichEditor) {
      this.activeRichEditor.insertImageFiles(files);
      return;
    }
    let insertRawText = ``;
    files.forEach((item) => {
      insertRawText += `![${item.name}](${item.hash})\n`
    });
    this.insert(insertRawText.replace(/\n$/, ""));
  }
}
