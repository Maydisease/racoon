import {Component, ElementRef, OnInit, ViewChild} from '@angular/core';
import {Invoke} from "../../../share/services/invokeInterface.service";
import {dialog} from "@tauri-apps/api";
import {ButtonComponent} from "../../../share/components/button/button.component";

interface FilePreviewInfo {
  type: string;
  size: number;
  url: string;
}


const defaultDataList = [
  {size: 16, type: '', url: '', is2x: false, blob: null},
  {size: 32, type: '', url: '', is2x: false, blob: null},
  {size: 64, type: '', url: '', is2x: false, blob: null},
  {size: 128, type: '', url: '', is2x: false, blob: null},
  {size: 256, type: '', url: '', is2x: false, blob: null},
  {size: 512, type: '', url: '', is2x: false, blob: null},
];

const defaultDataList2x = [
  {size: 16, type: '', url: '', is2x: true, blob: null},
  {size: 32, type: '', url: '', is2x: true, blob: null},
  {size: 64, type: '', url: '', is2x: true, blob: null},
  {size: 128, type: '', url: '', is2x: true, blob: null},
  {size: 256, type: '', url: '', is2x: true, blob: null},
  {size: 512, type: '', url: '', is2x: true, blob: null},
]

@Component({
  selector: '',
  templateUrl: 'png2Icon.component.html',
  styleUrls: ['./png2Icon.component.scss']
})

export class Png2IconComponent implements OnInit {
  @ViewChild('image') imageElement!: ElementRef;
  @ViewChild('startToIconBtnRef') startToIconBtnRef!: ButtonComponent

  public outputAddress = "";
  public outputDate?: number;
  public descShowState = true;
  public isSelectedFile = false;
  public transformDone = false;

  public dataList: {
    size: number;
    type: string;
    blob: Blob | null;
    is2x: boolean;
    url: string;
  }[] = defaultDataList;

  public dataList2x: {
    size: number;
    type: string;
    blob: Blob | null;
    is2x: boolean;
    url: string;
  }[] = defaultDataList2x;

  async uploadFileHandle(event: Event) {
    this.transformDone = false;
    const files = (event.target as HTMLInputElement).files;
    const file = files && files[0];
    if (file) {

      if (file.type && file.type.indexOf('image/') !== 0) {
        dialog.message('不受支持的文件格式，仅支持32位PNG格式');
        return;
      }

      const {img, is2x, isSizeValid} = await this.createImageContext(file);

      if (!isSizeValid) {
        dialog.message('图片尺寸不符合规范');
        return;
      }

      const sourceList: { size: number, obj: FilePreviewInfo }[] = [];

      for (let item of [16, 32, 64, 128, 256, 512, is2x ? 1024 : null]) {
        if (item) {
          const previewInfo = await this.resizeImage(img, file.type, item);
          sourceList.push({size: item, obj: previewInfo});
        }
      }

      if (is2x) {
        this.dataList2x = this.dataList2x.map((item) => {
          const sourceItem = sourceList.find((_item) => _item.size === (item.size * 2));
          console.log('sourceItem:', item.size, sourceItem)
          if (sourceItem) {
            item.type = sourceItem.obj.type;
            item.url = sourceItem.obj.url;
          }
          return item;
        })
      }

      this.dataList = this.dataList.map((item) => {
        const sourceItem = sourceList.find((_item) => _item.size === item.size);
        if (sourceItem) {
          item.type = sourceItem.obj.type;
          item.url = sourceItem.obj.url;
        }
        return item;
      });

      this.isSelectedFile = true;

    }
  }

  changeDescShowHandle() {
    this.descShowState = !this.descShowState;
  }

  resetInitState() {
    this.dataList = defaultDataList;
    this.dataList2x = defaultDataList2x;
    this.isSelectedFile = false;
  }

  createImageContext(file: File): Promise<{
    isSizeValid: boolean,
    is2x: boolean,
    img: HTMLImageElement
  }
  > {
    return new Promise((resolve) => {
      const reader = new FileReader();
      // 读取文件作为 Data URL
      reader.readAsDataURL(file);
      reader.onload = (event) => {
        const img = new Image();
        img.onload = () => {

          let is2x = false;
          let isSizeValid = false;

          if (img.width === img.height) {
            if (img.width >= 512) {
              isSizeValid = true;
            }

            if (img.width >= 1024) {
              isSizeValid = true;
              is2x = true;
            }

          }

          resolve({img, is2x, isSizeValid});
        }
        if (event.target) {
          img.src = event.target.result as string;
        }
      }
    })
  }

  resizeImage(img: HTMLImageElement, fileType: string, size: number): Promise<FilePreviewInfo> {

    return new Promise((resolve) => {
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        return;
      }

      ctx.drawImage(img, 0, 0, size, size);
      // 将 canvas 转换为 Data URL
      canvas.toBlob((blob) => {
        // 使用回调函数返回新的图片文件
        blob && resolve({
          url: canvas.toDataURL(),
          size,
          type: fileType
        });
      }, fileType);
    })


  }

  submitHandle() {

    if (!this.isSelectedFile) {
      return;
    }

    this.startToIconBtnRef.isLoading = true;
    let submitList: any[] = [];
    [...this.dataList2x, ...this.dataList].forEach((item) => {
      const label = `${item.size}x${item.size}${item.is2x ? "@2x" : ''}`

      const base64 = item.url.replace('data:image/png;base64,', '');

      submitList.push({
        label: label,
        filename: `${label}.${item.type.replace('image/', '')}`,
        file_type: item.type,
        file_base64: base64
      });
    });

    submitList = submitList.filter((item) => {
      return item.file_base64
    });

    if (submitList.length > 0) {
      Invoke.send<any, any>('easy_util_for_icons_ctrl', submitList).then((response) => {
        console.log('easy_util_for_icons_ctrl:res:::')
        const [err, {path}] = response;
        if (path) {
          this.outputAddress = path;
        }
        this.startToIconBtnRef.isLoading = false;
        this.outputDate = Date.now();
        this.resetInitState();
        this.transformDone = true;
      });
    } else {
      dialog.message('暂未发现有可转换的图片资源');
      this.startToIconBtnRef.isLoading = false;
    }


  }

  openOutputFolder() {
    if (!this.outputAddress) {
      return;
    }
    Invoke.send('easy_util_for_open_folder_ctl', {path: this.outputAddress});
  }

  ngOnInit() {
  }
}
