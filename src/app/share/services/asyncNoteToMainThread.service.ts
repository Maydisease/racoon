import {Injectable} from '@angular/core';
import {NoteItem} from "./db.service";
import {Invoke} from "./invokeInterface.service";

interface Payload {
  [key: string]: any;
}

@Injectable({providedIn: 'root'})
export class AsyncNoteToMainThreadService {

  constructor() {
  }

  send(ctrlName: string, payload: Payload) {
    Invoke.send(ctrlName, payload).then(() => {

    });
  }

  add(_note: NoteItem) {
    // 笔记主存储已统一由 Rust SQLite (note_store) 承载，不再重复写入旧镜像命令
  }

  update(_note: NoteItem) {
    // 同上：避免重复写入
  }

  delete(_noteHash: string) {
    // 同上：避免重复删除
  }
}
