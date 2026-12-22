import {Component, OnInit, ViewChild} from '@angular/core';
import {EASY_EDITOR_USE_STATE, EditorComponent} from "../../../share/components/editor/editor.component";
import {Invoke} from "../../../share/services/invokeInterface.service";
import {I18nService, TranslationKey} from "../../../share/i18n";

@Component({
  selector: '',
  templateUrl: './text2Md5.component.html',
  styleUrls: ['./text2Md5.component.scss']
})

export class Text2Md5Component implements OnInit {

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

  runEditorChange() {
    this.runContentLen = this.runEditorRef?.get().length
  }

  resultEditorChange() {
    this.resultContentLen = this.resultEditorRef?.get().length
  }

  runEncodeHandle() {

    const content = this.runEditorRef?.get();
    if (!content) {
      return;
    }
    Invoke.send<{ run_type: string, content: string }, {
      run_type: string,
      content: string
    }>('easy_util_for_md5_ctrl', {
      run_type: "encode",
      content
    }).then(([err, response]) => {

      if (err) {
        this.isSuccess = false;
        this.resultTipsKey = 'transform.md5.computeFailed';
        this.resultTime = new Date().getTime();
        this.resultEditorRef?.updateUseState(EASY_EDITOR_USE_STATE.FAIL, this.i18n.t('transform.md5.computeFailed'))
        return;
      }

      if (!err) {
        this.resultEditorRef?.update(response.content);
        this.isSuccess = true;
        this.resultTipsKey = 'transform.md5.computeSuccess';
        this.resultTime = new Date().getTime()
        this.resultEditorRef?.updateUseState(EASY_EDITOR_USE_STATE.SUCCESS, this.i18n.t('transform.md5.computeSuccess'), 2000)
      }
    })
  }
}
