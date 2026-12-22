import {Component, OnInit, ViewChild} from '@angular/core';
import {EASY_EDITOR_USE_STATE, EditorComponent} from "../../../share/components/editor/editor.component";
import {FileUtil} from "../../../share/utils/file.util";
import {ImageUtil} from "../../../share/utils/image.util";
import {prettyBytes} from "../../../share/utils/prettyBytes";
import {format} from "date-fns";
import {HashUtil} from "../../../share/utils/hash.util";
import {I18nService} from "../../../share/i18n";
import type {editor} from "monaco-editor";
type IModelContentChangedEvent = editor.IModelContentChangedEvent;

@Component({
  templateUrl: './image2Base64.component.html',
  styleUrls: ['./image2Base64.component.scss']
})

export class Image2Base64Component implements OnInit {

  @ViewChild('base64StoreRef') base64StoreRef?: EditorComponent;

  public imageUrl: string | undefined = undefined;
  public imageInfo = {
    fileSize: "",
    fileName: "",
    base64Len: 0,
    fileType: "",
    fileHash: "",
    lastModified: "",
    dims: {
      width: 0,
      height: 0,
    }
  }

  constructor(private readonly i18n: I18nService) {
  }

  ngOnInit() {
  }

  timer: any = null;

  resultEditorChange(model: IModelContentChangedEvent) {
    clearTimeout(this.timer);
    this.timer = setTimeout(async () => {
      const content = this.base64StoreRef?.get();
      if (!model.isFlush) {
        if (!content) {
          this.imageUrl = undefined;
          return;
        }
        const imageType = ImageUtil.getBase64ImageType(content);
        if (content && imageType && ImageUtil.checkBase64IsImage(content)) {
          this.imageUrl = content;
          const file = FileUtil.base64ToFile(content, `${this.i18n.t('transform.imgBase64.untitled')}.${imageType}`, imageType);
          this.imageInfo = await this.getFileInfo(content, file);
        } else {
          this.base64StoreRef?.updateUseState(EASY_EDITOR_USE_STATE.FAIL, this.i18n.t('transform.imgBase64.invalidBase64'))
          this.imageUrl = undefined;
        }
      }
    }, 200)

  }

  async getFileInfo(base64: string, file: File) {
    const dism = await ImageUtil.getBase64Size(base64);

    const info = {
      fileSize: prettyBytes(file.size, {}),
      fileName: file.name || `${this.i18n.t('transform.imgBase64.untitled')}.${file.type}`,
      fileHash: await HashUtil.getFileHash(file),
      lastModified: format(new Date(file.lastModified), 'yyyy-MM-dd HH:ss:mm'),
      fileType: file.type,
      base64Len: base64.length,
      dims: {
        width: dism ? dism.width : 0,
        height: dism ? dism.height : 0,
      }
    }

    console.log('info:', info);

    return info
  }

  async fileUploadHandle(event: FileList | Event) {

    let file: File | null = null;

    if (event instanceof FileList) {
      file = event[0];
    } else {
      const input = event.target as HTMLInputElement;
      const files = input.files;
      if (files && files.length) {
        file = files[0];
      }
      input.value = '';
    }

    const isImage = !!file && (
      file.type.indexOf('image/') === 0 ||
      /\.(png|jpe?g|gif|webp|svg|bmp|ico|avif)$/i.test(file.name || '')
    );

    if (file && isImage) {
      const base64 = await ImageUtil.fileToBase64(file);
      this.imageUrl = base64;
      this.base64StoreRef?.update(base64);
      this.imageInfo = await this.getFileInfo(base64, file);
    }
  }

}
