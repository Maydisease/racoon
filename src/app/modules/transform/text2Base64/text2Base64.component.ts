import {Component, ComponentRef, ElementRef, OnInit, ViewChild} from '@angular/core';
import {EASY_EDITOR_USE_STATE, EditorComponent} from "../../../share/components/editor/editor.component";
import {Invoke} from "../../../share/services/invokeInterface.service";

@Component({
  selector: '',
  templateUrl: 'text2Base64.component.html',
  styleUrls: ['./text2Base64.component.scss']
})

export class Text2Base64Component implements OnInit {

  @ViewChild('runEditorRef') runEditorRef?: EditorComponent;
  @ViewChild('resultEditorRef') resultEditorRef?: EditorComponent;

  public isSuccess = false;
  public resultTips = "";
  public resultContentLen?: number;
  public runContentLen?: number;
  public resultTime: number | null = null;

  constructor() {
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
        console.log('解码失败')
        this.isSuccess = false;
        this.resultTips = "解码失败";
        this.resultTime = new Date().getTime()
        this.resultEditorRef?.updateUseState(EASY_EDITOR_USE_STATE.FAIL, "base64解码失败")
        return;
      }

      if (!err) {
        this.resultEditorRef?.update(response.content);
        this.isSuccess = true;
        this.resultTips = "解码成功";
        this.resultTime = new Date().getTime()
        this.resultEditorRef?.updateUseState(EASY_EDITOR_USE_STATE.SUCCESS, "base64解码成功")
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
        console.log('编码失败')
        this.isSuccess = false;
        this.resultTips = "编码失败";
        this.resultTime = new Date().getTime();
        this.resultEditorRef?.updateUseState(EASY_EDITOR_USE_STATE.FAIL, `base64编码失败`)
        return;
      }

      if (!err) {
        this.resultEditorRef?.update(response.content);
        this.isSuccess = true;
        this.resultTips = "编码成功";
        this.resultTime = new Date().getTime()
        this.resultEditorRef?.updateUseState(EASY_EDITOR_USE_STATE.SUCCESS, "base64编码成功", 2000)
      }
    })
  }
}
