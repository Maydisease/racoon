import {Component, ViewChild} from '@angular/core';
import {Invoke} from "../../../share/services/invokeInterface.service";
import {EASY_EDITOR_USE_STATE, EditorComponent} from "../../../share/components/editor/editor.component";
import {HashUtil} from "../../../share/utils/hash.util";
import {I18nService} from "../../../share/i18n";

@Component({
  selector: 'text-2-sm4',
  templateUrl: './text2SM4.component.html',
  styleUrls: ['./text2SM4.component.scss']
})
export class Text2SM4Component {

  @ViewChild('skOutputContentEditRef', {static: true}) skOutputContentEditRef!: EditorComponent;
  @ViewChild('pkOutputContentEditRef', {static: true}) pkOutputContentEditRef!: EditorComponent;
  @ViewChild('inputContentEditRef', {static: true}) inputContentEditRef!: EditorComponent;
  @ViewChild('outputContentEditRef', {static: true}) outputContentEditRef!: EditorComponent;

  key: string | undefined = undefined;
  iv: string | undefined = undefined;

  currentMode: string = "ECB";
  currentOutputFormat: string = "hex";

  outputFormatEnums = [
    {name: "hex", code: "hex"},
    {name: "base64", code: "base64"},
  ]

  modeEnums = [
    {name: "ECB", code: "ECB"},
    {name: "CBC", code: "CBC"},
  ]

  constructor(private readonly i18n: I18nService) {}

  modeHandle({code}: any) {
    this.currentMode = code;
  }

  keyChangeHandle(value: string) {
    this.key = value;
  }

  createKeyRandomHandle() {
    const key = HashUtil.create(16);
    this.key = key;
    return key;
  }

  ivChangeHandle(value: string) {
    this.iv = value;
  }

  createIVRandomHandle() {
    const iv = HashUtil.create(16);
    this.iv = iv;
    return iv;
  }

  outputFormatHandle({code}: any) {
    this.currentOutputFormat = code;
  }

  encrypt() {
    Invoke.send<any, any>(`easy_util_for_aes_sm4_ctrl`, {
      run_type: "encode",
      input_format: this.currentOutputFormat,
      key: this.key || undefined,
      iv: this.currentMode === "CBC" ? this.iv : undefined,
      mode: this.currentMode,
      content: this.inputContentEditRef.get() || undefined,
    }).then(async ([err, response]) => {
      if (!err && response.content) {
        this.outputContentEditRef.update(response.content);
        this.outputContentEditRef.updateUseState(EASY_EDITOR_USE_STATE.SUCCESS, this.i18n.t('transform.common.encryptSuccess'));
      } else {
        this.outputContentEditRef.updateUseState(
          EASY_EDITOR_USE_STATE.FAIL,
          this.i18n.t('transform.sm4.encryptFailed', {code: err?.code ?? '', message: err?.message ?? ''}),
        );
      }
    });
  }

  decrypt() {
    Invoke.send<any, any>(`easy_util_for_aes_sm4_ctrl`, {
      run_type: "decode",
      key: this.key || undefined,
      iv: this.iv || undefined,
      input_format: this.currentOutputFormat,
      mode: this.currentMode,
      content: this.inputContentEditRef.get() || undefined,
    }).then(async ([err, response]) => {
      if (!err && response.content) {
        this.outputContentEditRef.update(response.content);
        this.outputContentEditRef.updateUseState(EASY_EDITOR_USE_STATE.SUCCESS, this.i18n.t('transform.common.decryptSuccess'));
      } else {
        this.outputContentEditRef.updateUseState(
          EASY_EDITOR_USE_STATE.FAIL,
          this.i18n.t('transform.sm4.decryptFailed', {code: err?.code ?? '', message: err?.message ?? ''}),
        );
      }
    });
  }

}
