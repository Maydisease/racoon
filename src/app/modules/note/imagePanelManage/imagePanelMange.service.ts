import {EventEmitter, Injectable} from '@angular/core';
import {db, FileItem} from "../../../share/services/db.service";
import {FileService} from "../../../share/services/file.service";
import {dialog} from "@tauri-apps/api";

@Injectable({providedIn: 'root'})
export class ImagePanelMangeService {

  public fileAddEvent = new EventEmitter();

  constructor(
    public fileService: FileService,
  ) {
  }

  async uploadFileHandle(files: FileList | File[]) {
    return this.uploadImageFiles(files);
  }

  async uploadImageFiles(files: FileList | File[]): Promise<FileItem[]> {
    const time = Date.now();
    const existFileList = await db.getAllFileSummaries();
    const targetHashes: string[] = [];

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      if (!file) {
        continue;
      }
      const isImage = (
        file.type.includes('image/jpeg') ||
        file.type.includes('image/jpg') ||
        file.type.includes('image/png') ||
        file.type.includes('image/gif') ||
        file.type.includes('image/webp')
      );

      if (!isImage) {
        dialog.message(`The selected files contain non-image files. ${file.name}`);
        break;
      }

      const hash = await this.fileService.getHash(file);
      const existing = existFileList.find((item) => item.hash === hash);
      if (!existing) {
        await new Promise<void>((resolve) => {
          db.add('file', {
            name: file.name,
            data: file,
            createDate: time,
            updateDate: time,
            hash,
          }, () => {
            resolve();
          });
        });
        this.fileAddEvent.emit();
      }
      if (!targetHashes.includes(hash)) {
        targetHashes.push(hash);
      }
    }

    if (!targetHashes.length) {
      return [];
    }

    const allFiles = await db.getAllFileSummaries();
    return targetHashes
      .map((h) => allFiles.find((item) => item.hash === h))
      .filter((item): item is FileItem => !!item);
  }
}
