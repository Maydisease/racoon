import {Component, OnInit, ViewChild} from "@angular/core";
import type * as monaco from "monaco-editor";
import {EditorComponent} from "../../../share/components/editor/editor.component";
import {loadMonaco} from "../../../share/utils/monaco-loader";

type IStandaloneDiffEditor = monaco.editor.IStandaloneDiffEditor;

@Component({
  selector: '',
  templateUrl: './textDiff.component.html',
  styleUrls: ['./textDiff.component.scss']
})

export class TextDiffComponent implements OnInit {

  @ViewChild('originalRef', {static: true}) originalRef?: EditorComponent;

  ngOnInit() {
    void this.init();
  }

  originalChangeHandle() {

  }

  async init() {
    if (this.originalRef) {
      await this.originalRef.readyPromise;
    }
    const monacoApi = await loadMonaco();
    const editor = this.originalRef?.editor as IStandaloneDiffEditor | undefined;
    if (!editor) {
      return;
    }
    const originalModel = monacoApi.editor.createModel(
      /* set from `originalModel`: */ `hello world`,
      "text/plain"
    );
    const modifiedModel = monacoApi.editor.createModel(
      /* set from `modifiedModel`: */ `Hello World!`,
      "text/plain"
    );
    editor.setModel({
      original: originalModel,
      modified: modifiedModel,
    });
  }

  modifiedChangeHandle() {

  }
}
