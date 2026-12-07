import {Injectable} from '@angular/core';
import {clipboard} from '@tauri-apps/api';
import {FileService} from "./file.service";

@Injectable()
export class ClipboardService {

  constructor(
    public fileService: FileService,
  ) {

  }

  async read() {
    const currentClipboardContent = await clipboard.readText();
  }


}
