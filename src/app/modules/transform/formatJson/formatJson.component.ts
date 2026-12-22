import {Component, OnInit, ViewChild} from '@angular/core';
import {EASY_EDITOR_USE_STATE, EditorComponent} from "../../../share/components/editor/editor.component";
import {I18nService} from "../../../share/i18n";
import type {editor} from "monaco-editor";
type IStandaloneCodeEditor = editor.IStandaloneCodeEditor;

@Component({
  templateUrl: 'formatJson.component.html',
  styleUrls: ['./formatJson.component.scss']
})

export class FormatJsonComponent implements OnInit {

  @ViewChild('runEditorRef') runEditorRef?: EditorComponent;

  constructor(private readonly i18n: I18nService) {
  }

  ngOnInit() {
  }

  resultEditorChange() {

  }

  runMinifyHandle() {
    const content = this.runEditorRef?.get();
    if (content) {
      let minifyContent = "";
      try {
        minifyContent = JSON.stringify(JSON.parse(content));
        this.runEditorRef?.update(minifyContent);
        this.runEditorRef?.updateUseState(EASY_EDITOR_USE_STATE.SUCCESS, this.i18n.t('transform.json.minifySuccess'))
      } catch (err) {
        this.runEditorRef?.updateUseState(EASY_EDITOR_USE_STATE.FAIL, this.i18n.t('transform.json.minifyInvalid'))
      }
    } else {
      return;
    }
  }

  runFormatHandle() {

    if (!(this.runEditorRef && this.runEditorRef.editor)) {
      return;
    }

    const content = this.runEditorRef?.get();
    if (content) {
      try {
        JSON.stringify(JSON.parse(content));
      } catch (err) {
        this.runEditorRef?.updateUseState(EASY_EDITOR_USE_STATE.FAIL, this.i18n.t('transform.json.formatInvalid'))
        return;
      }
    } else {
      return;
    }

    const editor = this.runEditorRef.editor as IStandaloneCodeEditor;
    const command = editor.getAction!('editor.action.formatDocument');
    command && command.run();
    this.runEditorRef?.updateUseState(EASY_EDITOR_USE_STATE.SUCCESS, this.i18n.t('transform.json.formatSuccess'))
  }
}
