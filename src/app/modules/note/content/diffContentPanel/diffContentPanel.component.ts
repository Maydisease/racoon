import {ChangeDetectorRef, Component, EventEmitter, Input, OnDestroy, OnInit, Output} from '@angular/core';
import {Router} from '@angular/router';
import {ListBarService} from '../../listBar/listBar.service';
import {db, NoteItem} from '../../../../share/services/db.service';
import {Invoke} from '../../../../share/services/invokeInterface.service';
import {MarkdownService} from '../../../../share/services/markdown.service';
import {LiquidGlassScene} from '../../../../share/components/liquidGlass/liquid-glass.component';
import {I18nService} from '../../../../share/i18n';

export interface DiffContentTargetDataItem {
  id: number;
  hash: string;
  title: string;
  score: number;
}

enum DATA_STATE {
  INIT,
  EXIST,
  EMPTY,
}

export type DiffContentTargetData = DiffContentTargetDataItem[];

const MAX_DIFF_SOURCE_CHARS = 12000;

@Component({
  selector: 'diff-content-panel',
  providers: [LiquidGlassScene],
  templateUrl: 'diffContentPanel.component.html',
  styleUrls: ['./diffContentPanel.component.scss'],
})
export class DiffContentPanelComponent implements OnInit, OnDestroy {
  @Input('noteItem') noteItem: NoteItem | null = null;
  @Input('target') targetData: DiffContentTargetDataItem[] = [];
  @Output('closeEvent') closeEvent = new EventEmitter<void>();

  public dataState = DATA_STATE.INIT;
  public diffList: DiffContentTargetDataItem[] = [];

  private destroyed = false;

  constructor(
    public markdownService: MarkdownService,
    public listBarService: ListBarService,
    public router: Router,
    private cdr: ChangeDetectorRef,
    private i18n: I18nService,
    glass: LiquidGlassScene,
  ) {
    // 复用登录/解锁页与图片库同款 WebGL2 磨砂液态玻璃场景参数
    glass.bindSurface('#1c1d20');
    glass.set({tint: 3, rim: 27, width: 8, angle: 326});
    glass.setRenderer('webgl');
  }

  ngOnInit(): void {
    void this.diffTask();
  }

  ngOnDestroy(): void {
    this.destroyed = true;
  }

  goToHandle(id: number): void {
    this.listBarService.jumpNoteDetail(id, true).then(() => {
      this.closeEvent.emit();
    });
  }

  async diffTask(): Promise<void> {
    this.dataState = DATA_STATE.INIT;
    this.diffList = [];
    this.cdr.markForCheck();

    if (!this.noteItem) {
      this.dataState = DATA_STATE.EMPTY;
      this.cdr.markForCheck();
      return;
    }

    try {
      // 使用截断摘要接口避免把 20MB 超大文档与 Yjs 状态搬入 WebView 主线程
      const noteListAll = await db.getNoteAuditInputs();
      if (this.destroyed) {
        return;
      }

      const noteList = noteListAll.filter((item) => item.id !== this.noteItem?.id && !item.isDelete);
      if (!noteList.length) {
        this.dataState = DATA_STATE.EMPTY;
        this.cdr.markForCheck();
        return;
      }

      const keyByNote = new Map<string, NoteItem>();
      const rawCurrent = this.noteItem.content || '';
      const cappedCurrent =
        rawCurrent.length > MAX_DIFF_SOURCE_CHARS
          ? rawCurrent.slice(0, 8000) + '\n\n' + rawCurrent.slice(-2000)
          : rawCurrent;

      const payload = {
        current: this.markdownService.getPlaintext(cappedCurrent),
        target: noteList.map((item) => {
          // 严禁修改已有笔记的 hash（hash 是跨端云同步/协同/标签/访问统计的唯一不可变主键）
          const key = (item.hash || '').trim() || `note-id-${item.id}`;
          keyByNote.set(key, item);
          return {
            hash: key,
            content: this.markdownService.getPlaintext(item.content || ''),
          };
        }),
      };

      const [, data] = await Invoke.send<any, {hash: string; score: number}[]>(
        'search_content_diff_ctrl',
        payload,
      );
      if (this.destroyed) {
        return;
      }

      let list = (data || [])
        .map((item) => {
          const findItem = keyByNote.get(item.hash);
          return {
            id: findItem?.id ?? 0,
            hash: item.hash,
            score: Number((item.score * 100).toFixed(2)),
            title: findItem?.title || this.i18n.t('note.unnamed'),
          };
        })
        .filter((item) => Boolean(item.id) && item.score >= 55)
        .sort((aItem, bItem) => bItem.score - aItem.score);

      if (list.length > 10) {
        list = list.slice(0, 10);
      }

      this.diffList = list;
      this.dataState = list.length ? DATA_STATE.EXIST : DATA_STATE.EMPTY;
      this.cdr.markForCheck();
    } catch {
      if (!this.destroyed) {
        this.diffList = [];
        this.dataState = DATA_STATE.EMPTY;
        this.cdr.markForCheck();
      }
    }
  }

  protected readonly DATA_STATE = DATA_STATE;
}
