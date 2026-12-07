import {Component, OnInit, ViewChild} from '@angular/core';
import {EASY_EDITOR_USE_STATE, EditorComponent} from "../../../share/components/editor/editor.component";
import type {editor} from "monaco-editor";
type IStandaloneCodeEditor = editor.IStandaloneCodeEditor;

@Component({
  templateUrl: 'formatJson.component.html',
  styleUrls: ['./formatJson.component.scss']
})

export class FormatJsonComponent implements OnInit {

  @ViewChild('runEditorRef') runEditorRef?: EditorComponent;

  constructor() {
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
        this.runEditorRef?.updateUseState(EASY_EDITOR_USE_STATE.SUCCESS, "压缩成功~")
      } catch (err) {
        this.runEditorRef?.updateUseState(EASY_EDITOR_USE_STATE.FAIL, "压缩失败，不是一个有效的JSON")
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
        this.runEditorRef?.updateUseState(EASY_EDITOR_USE_STATE.FAIL, "格式化失败，不是一个有效的JSON")
        return;
      }
    } else {
      return;
    }

    const editor = this.runEditorRef.editor as IStandaloneCodeEditor;
    const command = editor.getAction!('editor.action.formatDocument');
    command && command.run();
    this.runEditorRef?.updateUseState(EASY_EDITOR_USE_STATE.SUCCESS, "格式化成功~")
  }
}
