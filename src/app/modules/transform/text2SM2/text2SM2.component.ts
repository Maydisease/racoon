import {Component, ViewChild} from '@angular/core';
import {Invoke} from "../../../share/services/invokeInterface.service";
import {EASY_EDITOR_USE_STATE, EditorComponent} from "../../../share/components/editor/editor.component";
import {I18nService} from "../../../share/i18n";

@Component({
  selector: 'text-2-sm2',
  templateUrl: './text2SM2.component.html',
  styleUrls: ['./text2SM2.component.scss']
})
export class Text2SM2Component {

  @ViewChild('skOutputContentEditRef', {static: true}) skOutputContentEditRef!: EditorComponent;
  @ViewChild('pkOutputContentEditRef', {static: true}) pkOutputContentEditRef!: EditorComponent;
  @ViewChild('inputContentEditRef', {static: true}) inputContentEditRef!: EditorComponent;
  @ViewChild('outputContentEditRef', {static: true}) outputContentEditRef!: EditorComponent;

  currentFormatType: string = "hex"

  outputFormatEnums = [
    {name: "hex", code: "hex"},
    {name: "base64", code: "base64"},
  ]

  constructor(private readonly i18n: I18nService) {}

  outputFormatChangeHandle({code}: any) {
    this.currentFormatType = code;
  }

  generateKeyHandle() {
    Invoke.send<any, any>(`easy_util_for_rsa_sm2_ctrl`, {
      run_type: "generate",
    }).then(async ([err, response]) => {
      if (!err) {
        const {sk, pk} = response;
        this.skOutputContentEditRef?.update(sk);
        this.pkOutputContentEditRef?.update(pk);
        this.skOutputContentEditRef.updateUseState(EASY_EDITOR_USE_STATE.SUCCESS, this.i18n.t('transform.sm2.skGenerated'));
        this.pkOutputContentEditRef.updateUseState(EASY_EDITOR_USE_STATE.SUCCESS, this.i18n.t('transform.sm2.pkGenerated'));
      }
    });
  }

  encrypt() {
    Invoke.send<any, any>(`easy_util_for_rsa_sm2_ctrl`, {
      run_type: "encode",
      content: this.inputContentEditRef.get() || undefined,
      pk: this.pkOutputContentEditRef.get() || undefined,
      input_format: this.currentFormatType,
    }).then(async ([err, response]) => {
      if (!err && response.content) {
        this.outputContentEditRef.update(response.content);
        this.outputContentEditRef.updateUseState(EASY_EDITOR_USE_STATE.SUCCESS, this.i18n.t('transform.common.encryptSuccess'));
      } else if (err) {
        this.outputContentEditRef.updateUseState(EASY_EDITOR_USE_STATE.FAIL, `code:${err.code} | ${err.message}`);
      }
    });
  }

  decrypt() {
    Invoke.send<any, any>(`easy_util_for_rsa_sm2_ctrl`, {
      run_type: "decode",
      content: this.inputContentEditRef.get() || undefined,
      sk: this.skOutputContentEditRef.get() || undefined,
      input_format: this.currentFormatType,
    }).then(async ([err, response]) => {
      if (!err && response.content) {
        this.outputContentEditRef.update(response.content);
        this.outputContentEditRef.updateUseState(EASY_EDITOR_USE_STATE.SUCCESS, this.i18n.t('transform.common.decryptSuccess'));
      } else if (err) {
        this.outputContentEditRef.updateUseState(EASY_EDITOR_USE_STATE.FAIL, `code:${err.code} | ${err.message}`);
      }
    });
  }
}
