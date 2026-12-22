import {dialog} from "@tauri-apps/api";
import {Component, OnDestroy, OnInit, ViewChild} from '@angular/core';
import {ChangeParams, SelectMenus} from "../../../share/components/select/baseList/baseList.component";
import {EASY_EDITOR_USE_STATE, EditorComponent} from "../../../share/components/editor/editor.component";
import {Invoke} from "../../../share/services/invokeInterface.service";
import {HashUtil} from "../../../share/utils/hash.util";
import {I18nService} from "../../../share/i18n";

@Component({
  selector: 'text2Aes',
  templateUrl: 'text2Aes.component.html',
  styleUrls: ['./text2Aes.component.scss']
})

export class Text2AesComponent implements OnInit, OnDestroy {

  @ViewChild('inputContentEditRef', {static: true}) inputContentEditRef!: EditorComponent;
  @ViewChild('outputContentEditRef', {static: true}) outputContentEditRef!: EditorComponent;

  form = this.initForm();
  contentLen? = 0;
  resultContentLen? = 0;


  initForm() {

    const content = "hello, world";

    return {
      mode: "cbc",
      paddingMode: "pkcs7padding",
      keyLength: 128,
      outputFormat: "base64",
      key: "8e2e49070ed8e54d",
      iv: "0000000000000000",
      content: content
    }
  }

  public paddingEnums: SelectMenus = [
    {name: "pkcs7padding", code: "pkcs7padding"},
    {name: "zeropadding", code: "zeropadding"},
    {name: "iso10126", code: "iso10126"},
    {name: "ansix923", code: "ansix923"},
  ];

  public modeEnums: SelectMenus = [
    {name: "CBC", code: "cbc"},
    {name: "GCM", code: "gcm"},
  ]

  public keyLengthEnums: SelectMenus = [
    {name: "128", code: 128},
    {name: "192", code: 192},
    {name: "256", code: 256},
  ]

  public outputFormatEnums: SelectMenus = [
    {name: "base64", code: 'base64'},
    {name: "hex", code: 'hex'},
  ]

  modeChangeHandle(params: ChangeParams) {
    this.form.mode = params.code;
    if (params.code === 'gcm') {
      this.form.iv = "000000000000";
    }
    if (params.code === 'cbc') {
      this.form.iv = "0000000000000000";
    }
  }

  keyLengthChangeHandle(params: ChangeParams) {
    this.form.keyLength = params.code;
  }

  paddingChangeHandle(params: ChangeParams) {
    this.form.paddingMode = params.code;
  }

  outputFormatChangeHandle(params: ChangeParams) {
    this.form.outputFormat = params.code;
  }

  keyChangeHandle(value: string) {
    this.form.key = value;
  }

  ivChangeHandle(value: string) {
    this.form.iv = value;
  }

  runEncodeHandle() {

    if (!this.form.key) {
      dialog.message(this.i18n.t('transform.aes.keyRequired'));
      return;
    }

    if (!this.form.iv) {
      dialog.message(this.i18n.t(this.form.mode === 'gcm' ? 'transform.aes.nonceRequired' : 'transform.aes.ivRequired'));
      return;
    }

    if (!this.form.content) {
      dialog.message(this.i18n.t('transform.aes.contentRequired'));
      return;
    }

    const payload = {
      run_type: "encode",
      mode: this.form.mode,
      key: this.form.key,
      iv: this.form.iv,
      padding: this.form.paddingMode,
      key_length: this.form.keyLength,
      content: this.form.content,
      output_format: this.form.outputFormat,
    }

    // cbc gcm
    Invoke.send<any, any>(`easy_util_for_aes_${this.form.mode}_ctrl`, payload).then(async ([err, response]) => {
      if (!err) {
        this.outputContentEditRef?.update(response.content);
        this.resultContentLen = response.content.length;
        this.inputContentEditRef.updateUseState(EASY_EDITOR_USE_STATE.SUCCESS, this.i18n.t('transform.aes.encryptSuccess'));
      } else {
        console.log('err:response', err)
        this.inputContentEditRef.updateUseState(EASY_EDITOR_USE_STATE.FAIL, this.i18n.t('transform.aes.encryptFailed', {error: err.message}));
        this.outputContentEditRef.update("");
      }
    });

  }

  runDecodeHandle() {

    const payload = {
      run_type: "decode",
      mode: this.form.mode,
      key: this.form.key,
      iv: this.form.iv,
      padding: this.form.paddingMode,
      key_length: this.form.keyLength,
      content: this.form.content,
      output_format: this.form.outputFormat,
    };

    console.log('payload:', payload);

    // cbc gcm
    Invoke.send<any, any>(`easy_util_for_aes_${this.form.mode}_ctrl`, payload).then(async ([err, response]) => {
      if (!err) {
        this.outputContentEditRef?.update(response.content)
        this.resultContentLen = response.content.length;
        this.inputContentEditRef.updateUseState(EASY_EDITOR_USE_STATE.SUCCESS, this.i18n.t('transform.aes.decryptSuccess'));
      } else {
        this.inputContentEditRef.updateUseState(EASY_EDITOR_USE_STATE.FAIL, this.i18n.t('transform.aes.decryptFailed', {error: err.message}));
        this.outputContentEditRef.update("");
      }
    });
  }

  contentUpdateChange() {
    this.form.content = this.inputContentEditRef.get();
    this.contentLen = this.form.content.length;
  }

  constructor(private readonly i18n: I18nService) {
  }

  ngOnInit() {
  }

  ngAfterViewInit() {
    setTimeout(() => {
      this.form = this.initForm();
      this.inputContentEditRef && this.inputContentEditRef.update(this.form.content);
    })
  }

  createKeyRandomHandle() {
    const len = {
      128: 16,
      192: 24,
      256: 32,
    }[this.form.keyLength];

    if (len !== undefined) {
      this.form.key = HashUtil.create(len);
    }
  }

  createIVRandomHandle() {

    let len = 0;

    if (this.form.mode === 'cbc') {
      len = 16;
    }

    if (this.form.mode === 'gcm') {
      len = 12;
    }

    this.form.iv = HashUtil.create(len);
  }

  ngOnDestroy() {
    this.form = this.initForm();
  }
}
