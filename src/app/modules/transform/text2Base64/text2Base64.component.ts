import {Component, OnInit, ViewChild} from '@angular/core';
import {EASY_EDITOR_USE_STATE, EditorComponent} from "../../../share/components/editor/editor.component";
import {Invoke} from "../../../share/services/invokeInterface.service";
import {I18nService, TranslationKey} from "../../../share/i18n";

@Component({
  selector: '',
  templateUrl: 'text2Base64.component.html',
  styleUrls: ['./text2Base64.component.scss']
})

export class Text2Base64Component implements OnInit {

  @ViewChild('runEditorRef') runEditorRef?: EditorComponent;
  @ViewChild('resultEditorRef') resultEditorRef?: EditorComponent;

  public isSuccess = false;
  public resultTipsKey: TranslationKey | '' = '';
  public resultContentLen?: number;
  public runContentLen?: number;
  public resultTime: number | null = null;

  constructor(private readonly i18n: I18nService) {
  }

  ngOnInit() {
  }

  runDecodeHandle() {
    const content = this.runEditorRef?.get();
    if (!content) {
      return;
    }
    Invoke.send<{ run_type: string, content: string }, {
      run_type: string,
      content: string
    }>('easy_util_for_base64_ctrl', {
      run_type: "decode",
      content
    }).then(([err, response]) => {

      if (err) {
        this.isSuccess = false;
        this.resultTipsKey = 'transform.common.decodeFailed';
        this.resultTime = new Date().getTime()
        this.resultEditorRef?.updateUseState(EASY_EDITOR_USE_STATE.FAIL, this.i18n.t('transform.base64.decodeFailed'))
        return;
      }

      if (!err) {
        this.resultEditorRef?.update(response.content);
        this.isSuccess = true;
        this.resultTipsKey = 'transform.common.decodeSuccess';
        this.resultTime = new Date().getTime()
        this.resultEditorRef?.updateUseState(EASY_EDITOR_USE_STATE.SUCCESS, this.i18n.t('transform.base64.decodeSuccess'))
      }
    })
  }

  reverseHandle() {
    const runContent = this.runEditorRef?.get();
    const resultContent = this.resultEditorRef?.get();

    if (resultContent) {
      this.runEditorRef?.update(resultContent);
    }
    if (runContent) {
      this.resultEditorRef?.update(runContent);
    }
  }

  runEditorChange() {
    this.runContentLen = this.runEditorRef?.get().length
  }

  resultEditorChange() {
    this.resultContentLen = this.resultEditorRef?.get().length
  }

  runEncodeHandle() {

    const content = this.runEditorRef?.get();
    console.log('content:', content)
    if (!content) {
      return;
    }
    Invoke.send<{ run_type: string, content: string }, {
      run_type: string,
      content: string
    }>('easy_util_for_base64_ctrl', {
      run_type: "encode",
      content
    }).then(([err, response]) => {

      if (err) {
        this.isSuccess = false;
        this.resultTipsKey = 'transform.common.encodeFailed';
        this.resultTime = new Date().getTime();
        this.resultEditorRef?.updateUseState(EASY_EDITOR_USE_STATE.FAIL, this.i18n.t('transform.base64.encodeFailed'))
        return;
      }

      if (!err) {
        this.resultEditorRef?.update(response.content);
        this.isSuccess = true;
        this.resultTipsKey = 'transform.common.encodeSuccess';
        this.resultTime = new Date().getTime()
        this.resultEditorRef?.updateUseState(EASY_EDITOR_USE_STATE.SUCCESS, this.i18n.t('transform.base64.encodeSuccess'), 2000)
      }
    })
  }
}
