import {Injectable} from '@angular/core';
import {db, FileItem, ImageConfigItem, NoteItem} from "./db.service";
import {Invoke} from "./invokeInterface.service";
import {OutputUtil} from "../utils/output.util";
import {HashUtil} from "../utils/hash.util";

interface NoteFailLog {
  title: string;
  failDate: number;
}

interface ImportBackupToDBRes<T> {
  success: number,
  fail: number,
  failLogs: T[]
}

export interface OutputBackupPayload {
  data: {
    note: NoteItem[],
    image_config: ImageConfigItem[],
    file: FileItem[]
  },
  backup_hash: string;
  create_time: number;
}

@Injectable({providedIn: 'root'})
export class OutputService {

  constructor() {
  }

  calcNoteHash(note: NoteItem[]) {
    return HashUtil.get(JSON.stringify(note))
  }

  calcImageConfigHash(image_config: ImageConfigItem[]) {
    return HashUtil.get(JSON.stringify(image_config))
  }

  async calcFileHash(file: FileItem[]) {
    let hashStr = "";
    for (let fileItem of file) {
      const {data, ...newObject} = fileItem;
      hashStr += HashUtil.get(JSON.stringify(newObject));
      if (fileItem.data) {
        hashStr += await HashUtil.getFileHash(fileItem.data);
      }
      hashStr += ""
    }
    return hashStr;
  }

  async outputNote(): Promise<OutputBackupPayload> {
    const noteResponse = await db.getAll('note');
    const imageConfigResponse = await db.getAll('image_config');
    const fileResponse = await db.getAll('file') as Partial<FileItem>[];

    let newFileResponse: Partial<FileItem>[] = [];
    for (let item of fileResponse) {
      let fileData = await OutputUtil.fileToBase64WithMeta(item.data!);
      delete item.data;
      newFileResponse.push({
        ...item,
        fileData
      })
    }

    const fileHash = await this.calcFileHash(newFileResponse as FileItem[]);
    const noteHash = this.calcNoteHash(noteResponse);
    const imageConfigHash = this.calcImageConfigHash(imageConfigResponse);

    const backupHash = HashUtil.get(`${fileHash}${noteHash}${imageConfigHash}`);

    return {
      data: {
        note: noteResponse,
        image_config: imageConfigResponse,
        file: newFileResponse as FileItem[],
      },
      backup_hash: backupHash,
      create_time: Date.now()
    }

  }

  outputImages() {

  }


  async importBackupFileToDB(files: FileItem[]) {
    const result: ImportBackupToDBRes<any> = {
      success: 0,
      fail: 0,
      failLogs: []
    }

    for (let fileItem of files) {
      let findItems = await db.find('file', (item) => {
        return item.hash === fileItem.hash;
      });
      if (!findItems.length) {
        if (fileItem.fileData) {
          let file = OutputUtil.base64WithMetaToFile(fileItem.fileData);

          const payload: FileItem = {
            createDate: fileItem.createDate,
            hash: fileItem.hash || "",
            name: fileItem.name || "",
            updateDate: fileItem.updateDate,
            data: file,
          };

          db.add('file', payload, () => {
            result.success++;
          })
        }
      } else {
        result.fail++;
      }
    }
  }

  async importBackupNoteToDB(notes: NoteItem[]) {

    const result: ImportBackupToDBRes<NoteFailLog> = {
      success: 0,
      fail: 0,
      failLogs: []
    }

    for (let note of notes) {
      let findNoteItem = await db.find('note', (item) => {
        return item.hash === note.hash;
      });

      if (!findNoteItem.length) {
        db.add('note', {
          id: note.id,
          title: note.title || "",
          content: note.content || "",
          desc: note.desc || "",
          hash: note.hash || "",
          isDelete: note.isDelete || false,
          thumbHash: note.thumbHash || "",
          createDate: note.createDate,
          unread: 0,
          updateDate: note.updateDate,
          contentHash: note.contentHash,
        }, () => {
          result.success++;
        })
      } else {
        result.fail++;
      }
    }

    return result;
  }

  async export() {
    const outputPayload = await this.outputNote();
    await Invoke.send('output_data_ctrl', outputPayload);
  }

  async import() {
    await Invoke.send('import_data_ctrl', {}).then(([err, response]) => {
      console.log('response:', response);
    });
  }

  async readBackupList() {
    Invoke.send('output_dir_list_ctrl', {}).then(([err, response]) => {
      console.log('response:', response);
    });
  }

  openBackupFileDir(path?: string) {

    if (!path) {
      return;
    }

    Invoke.send('easy_util_for_open_folder_ctl', {
      path
    }).then(([err, response]) => {

    });
  }
}
