import {Component, EventEmitter, Input, OnInit, Output} from '@angular/core';
import {Router} from "@angular/router";
import {ListBarService} from "../../listBar/listBar.service";
import {db, NoteItem} from "../../../../share/services/db.service";
import {HashUtil} from "../../../../share/utils/hash.util";
import {Invoke} from "../../../../share/services/invokeInterface.service";
import {MarkdownService} from "../../../../share/services/markdown.service";

export interface DiffContentTargetDataItem {
  id: number;
  hash: string;
  title: string;
  score: number;
}

enum DATA_STATE {
  INIT,
  EXIST,
  EMPTY
}

export type DiffContentTargetData = DiffContentTargetDataItem[];

@Component({
  selector: 'diff-content-panel',
  templateUrl: 'diffContentPanel.component.html',
  styleUrls: ['./diffContentPanel.component.scss']
})

export class DiffContentPanelComponent implements OnInit {

  @Input('noteItem') noteItem: NoteItem | null = null;
  @Input('target') targetData: DiffContentTargetDataItem[] = [];
  @Output('closeEvent') closeEvent = new EventEmitter();

  public dataState = 0;
  public diffList: DiffContentTargetDataItem[] = [];

  constructor(
    public markdownService: MarkdownService,
    public listBarService: ListBarService,
    public router: Router,
  ) {
  }

  ngOnInit() {
    this.diffTask();
  }

  goToHandle(id: number) {
    this.listBarService.jumpNoteDetail(id, true).then(() => {
      this.closeEvent.emit();
    });
  }

  async diffTask() {


    this.dataState = DATA_STATE.INIT;
    const noteListAll = (await db.getAll('note'));
    const noteList = noteListAll.filter((item) => item.id !== this.noteItem?.id && !item.isDelete);
    const keyByNote = new Map<string, NoteItem>();
    const payload = {
      current: this.markdownService.getPlaintext(this.noteItem!.content),
      target: noteList.map((item) => {
        // 严禁修改已有笔记的 hash（hash 是跨端云同步/协同/标签/访问统计的唯一不可变主键）
        const key = (item.hash || '').trim() || `note-id-${item.id}`;
        keyByNote.set(key, item);
        return {
          hash: key,
          content: this.markdownService.getPlaintext(item.content)
        }
      })
    };

    this.diffList = [];
    const response = await Invoke.send<any, { hash: string, score: number }[]>('search_content_diff_ctrl', payload);
    const [err, data] = response;
    let list = (data || []).map((item) => {
      const findItem = keyByNote.get(item.hash);
      return {
        id: findItem?.id!,
        hash: item.hash,
        score: Number((item.score * 100).toFixed(2)),
        title: findItem?.title!,
      }
    }).filter((item) => {
      return Boolean(item.id) && item.score >= 55
    }).sort((aItem, bItem) => {
      return bItem.score - aItem.score
    });

    if (list.length > 10) {
      list = list.splice(0, 10);
    }
    this.diffList = list;

    if (list.length) {
      this.dataState = DATA_STATE.EXIST;
    } else {
      this.dataState = DATA_STATE.EMPTY;
    }


    console.log('list::', list)
  }

  protected readonly DATA_STATE = DATA_STATE;
  protected readonly Date = Date;
}
