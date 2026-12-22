import {Injectable} from '@angular/core';
import {EditorService} from "../../../share/services/editor.service";
import type * as monaco from "monaco-editor";
import type {MonacoNamespace} from "../../../share/utils/monaco-loader";
import {MarkdownCheckUtil} from "../../../share/utils/markdownCheck.util";
import {MarkdownTableFormatter} from "../../../share/utils/MarkdownTableFormatter.util";
import {CONTENT_MODE, NoteService} from "../note.service";
import clipboard from 'tauri-plugin-clipboard-api';
import {Invoke} from "../../../share/services/invokeInterface.service";
import MarkdownIt from "markdown-it";
import {I18nService} from "../../../share/i18n";



type EditorInst = monaco.editor.IStandaloneCodeEditor;

@Injectable({providedIn: 'root'})
export class EditorToolService {

  constructor(
    public editorService: EditorService,
    public noteService: NoteService,
    private i18n: I18nService,
  ) {
  }

  loadActions(ed: EditorInst, monacoApi: MonacoNamespace) {
    ed.addAction({
      id: "edit-set-heading-1",
      label: this.i18n.t('note.editor.action.h1'),
      keybindings: [
        monacoApi.KeyMod.CtrlCmd | monacoApi.KeyCode.Digit1,
      ],
      run: (ed) => {
        console.log('edit-set-heading-1 1')
        this.editorService.insertHeadingText.bind(this.editorService)(1)
      },
    });
    ed.addAction({
      id: "edit-set-heading-2",
      label: this.i18n.t('note.editor.action.h2'),
      keybindings: [
        monacoApi.KeyMod.CtrlCmd | monacoApi.KeyCode.Digit2,
      ],
      run: (ed) => {
        this.editorService.insertHeadingText.bind(this.editorService)(2)
      },
    });
    ed.addAction({
      id: "edit-set-heading-3",
      label: this.i18n.t('note.editor.action.h3'),
      keybindings: [
        monacoApi.KeyMod.CtrlCmd | monacoApi.KeyCode.Digit3,
      ],
      run: (ed) => {
        this.editorService.insertHeadingText.bind(this.editorService)(3)
      },
    });
    ed.addAction({
      id: "edit-set-heading-4",
      label: this.i18n.t('note.editor.action.h4'),
      keybindings: [
        monacoApi.KeyMod.CtrlCmd | monacoApi.KeyCode.Digit4,
      ],
      run: (ed) => {
        this.editorService.insertHeadingText.bind(this.editorService)(4)
      },
    });
    ed.addAction({
      id: "edit-set-heading-5",
      label: this.i18n.t('note.editor.action.h5'),
      keybindings: [
        monacoApi.KeyMod.CtrlCmd | monacoApi.KeyCode.Digit5,
      ],
      run: (ed) => {
        this.editorService.insertHeadingText.bind(this.editorService)(5)
      },
    });
    ed.addAction({
      id: "edit-set-heading-6",
      label: this.i18n.t('note.editor.action.h6'),
      keybindings: [
        monacoApi.KeyMod.CtrlCmd | monacoApi.KeyCode.Digit6,
      ],
      run: (ed) => {
        this.editorService.insertHeadingText.bind(this.editorService)(6)
      },
    });
    ed.addAction({
      id: "edit-insert-link",
      label: this.i18n.t('note.editor.action.link'),
      keybindings: [
        monacoApi.KeyMod.CtrlCmd | monacoApi.KeyCode.KeyL,
      ],
      run: (ed) => {
        this.editorService.insertLinkText.bind(this.editorService)();
      },
    });
    ed.addAction({
      id: "edit-insert-italic",
      label: this.i18n.t('note.editor.action.italic'),
      keybindings: [
        monacoApi.KeyMod.CtrlCmd | monacoApi.KeyCode.KeyI,
      ],
      run: (ed) => {
        this.editorService.insertItalicText.bind(this.editorService)();
      },
    });
    ed.addAction({
      id: "edit-insert-underline",
      label: this.i18n.t('note.editor.action.strike'),
      keybindings: [
        monacoApi.KeyMod.CtrlCmd | monacoApi.KeyCode.KeyU,
      ],
      run: (ed) => {
        this.editorService.insertStrikethroughText.bind(this.editorService)();
      },
    });
    ed.addAction({
      id: "edit-insert-bold",
      label: this.i18n.t('note.editor.action.bold'),
      keybindings: [
        monacoApi.KeyMod.CtrlCmd | monacoApi.KeyCode.KeyB,
      ],
      run: (ed) => {
        this.editorService.insertBoldText.bind(this.editorService)();
      },
    });
    ed.addAction({
      id: "edit-insert-table",
      label: this.i18n.t('note.editor.action.table'),
      keybindings: [
        monacoApi.KeyMod.CtrlCmd | monacoApi.KeyCode.KeyT,
      ],
      run: (ed) => {
        this.editorService.insertTable.bind(this.editorService)();
      },
    });
    // Context menu action
    ed.addAction({
      id: "markdown-format-table",
      label: this.i18n.t('note.editor.action.formatTable'),
      keybindings: [
        monacoApi.KeyMod.CtrlCmd | monacoApi.KeyCode.KeyK,
      ],
      contextMenuGroupId: "navigation",
      contextMenuOrder: 1.5,
      run: (ed) => {
        const selectedText = ed.getModel()!.getValueInRange(ed!.getSelection()!);
        if (MarkdownCheckUtil.isSelectedTable(selectedText)) {
          let newTableText = "";
          const mtf = new (MarkdownTableFormatter as any)();
          mtf.format_table(selectedText);
          newTableText = mtf.output_table;
          this.editorService.insert.bind(this.editorService)(newTableText);
        }
      },
    });
  }
}
