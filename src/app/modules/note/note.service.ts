import {EventEmitter, Injectable} from '@angular/core';
import {skip} from 'rxjs';
import {db, FileItem, NoteItem, NoteVisits} from "../../share/services/db.service";
import {AppService} from "../../app.service";
import {NoteEditorModeService} from "../../share/services/note-editor-mode.service";
import {NoteAssetService} from "./shared/note-asset.service";

export enum CONTENT_MODE {
  IS_EDIT = 0,
  IS_PREVIEW = 1,
  IS_WYSIWYG = 2
}

export type PreferredEditEngine = 'wysiwyg' | 'source';

export interface ModeSwitchOrigin {
  clientX: number;
  clientY: number;
}

export interface ModeSwitchPayload {
  prevMode: CONTENT_MODE;
  nextMode: CONTENT_MODE;
  origin?: ModeSwitchOrigin;
}

export type ReadingWidthMode = 'standard' | 'wide';

export type DockSnapZone =
  | 'top-center'
  | 'top-left'
  | 'top-right'
  | 'bottom-left'
  | 'bottom-center'
  | 'bottom-right';

export interface DockPlacementState {
  rx: number;
  ry: number;
  snapZone: DockSnapZone | null;
}

const STORAGE_WIDTH_KEY = 'racoon.note.readingWidth';
const STORAGE_DOCK_PLACEMENT_KEY = 'racoon.note.dockPlacement';
const STORAGE_TABS_PLACEMENT_KEY = 'racoon.note.tabsPlacement';
const STORAGE_TABS_COLLAPSED_KEY = 'racoon.note.tabsCollapsed';
const STORAGE_EDIT_ENGINE_KEY = 'racoon.note.preferredEditEngine';

@Injectable()
export class NoteService {

  public value = 0;
  public noteList: NoteItem[] = [];
  readonly pendingNoteSaves = new Map<number, Promise<void>>();
  public isContentPreviewMode = CONTENT_MODE.IS_PREVIEW;
  public preferredEditEngine: PreferredEditEngine = 'wysiwyg';
  public isZenMode = false;
  public isZenDrawerPeeking = false;
  public isTopBarAutoHidden = false;
  public isImageLightboxOpen = false;
  public readingWidth: ReadingWidthMode = 'standard';
  public dockPlacement: DockPlacementState = {
    rx: 0.5,
    ry: 0,
    snapZone: 'top-center',
  };
  public tabsPlacement: DockPlacementState = {
    rx: 0,
    ry: 0,
    snapZone: 'top-left',
  };
  public tabsCollapsed = true;

  public contentModeChangeEvent = new EventEmitter<ModeSwitchPayload | undefined>();
  public zenModeChangeEvent = new EventEmitter<boolean>();
  public topBarAutoHideChangeEvent = new EventEmitter<boolean>();
  public immersiveSettingChangeEvent = new EventEmitter<void>();
  public requestOpenDiffEvent = new EventEmitter<any>();
  public requestOpenImageGalleryEvent = new EventEmitter<any>();
  public requestOpenConflictMergeEvent = new EventEmitter<NoteItem>();
  public deleteNoteItemEvent = new EventEmitter<number>();
  public nodeListChangeEvent = new EventEmitter();
  public noteTitleUpdatedEvent = new EventEmitter<{ id: number; title: string; updateDate: number }>();
  private thumbUrlByHash = new Map<string, string>();
  private zenDrawerCloseTimer: any = null;
  private visitCountDebounceTimer: any = null;
  private visitDateDebounceTimer: any = null;

  constructor(
    public appService: AppService,
    public editorModeService: NoteEditorModeService,
    private noteAssetService: NoteAssetService,
  ) {
    this.isContentPreviewMode = this.editorModeService.isBlockMode
      ? CONTENT_MODE.IS_WYSIWYG
      : CONTENT_MODE.IS_PREVIEW;
    this.preferredEditEngine = this.editorModeService.isBlockMode ? 'wysiwyg' : 'source';

    this.editorModeService.mode$.pipe(skip(1)).subscribe((engineMode) => {
      this.preferredEditEngine = engineMode === 'block' ? 'wysiwyg' : 'source';
      if (engineMode === 'block') {
        if (this.isContentPreviewMode !== CONTENT_MODE.IS_WYSIWYG) {
          this.changeContentPreviewModeHandle(CONTENT_MODE.IS_WYSIWYG);
        }
      } else {
        if (this.isContentPreviewMode === CONTENT_MODE.IS_WYSIWYG) {
          this.changeContentPreviewModeHandle(CONTENT_MODE.IS_PREVIEW);
        }
      }
    });

    try {
      const savedWidth = localStorage.getItem(STORAGE_WIDTH_KEY);
      if (savedWidth === 'wide' || savedWidth === 'standard') {
        this.readingWidth = savedWidth;
      }
      localStorage.removeItem('racoon.note.dockCollapsed');
      const rawPlacement = localStorage.getItem(STORAGE_DOCK_PLACEMENT_KEY);
      if (rawPlacement) {
        const parsed = JSON.parse(rawPlacement);
        if (parsed && Number.isFinite(parsed.rx) && Number.isFinite(parsed.ry)) {
          this.dockPlacement = {
            rx: Math.min(1, Math.max(0, Number(parsed.rx))),
            ry: Math.min(1, Math.max(0, Number(parsed.ry))),
            snapZone: typeof parsed.snapZone === 'string' ? parsed.snapZone : null,
          };
        }
      }
      const rawTabsPlacement = localStorage.getItem(STORAGE_TABS_PLACEMENT_KEY);
      if (rawTabsPlacement) {
        const parsed = JSON.parse(rawTabsPlacement);
        if (parsed && Number.isFinite(parsed.rx) && Number.isFinite(parsed.ry)) {
          this.tabsPlacement = {
            rx: Math.min(1, Math.max(0, Number(parsed.rx))),
            ry: Math.min(1, Math.max(0, Number(parsed.ry))),
            snapZone: typeof parsed.snapZone === 'string' ? parsed.snapZone : null,
          };
        }
      }
      const savedTabsCollapsed = localStorage.getItem(STORAGE_TABS_COLLAPSED_KEY);
      if (savedTabsCollapsed === '0') {
        this.tabsCollapsed = false;
      } else if (savedTabsCollapsed === '1') {
        this.tabsCollapsed = true;
      }
    } catch {
    }
  }

  get isDockInBottomHalf(): boolean {
    return this.dockPlacement.ry > 0.5;
  }

  get isTabsInBottomHalf(): boolean {
    return this.tabsPlacement.ry > 0.5;
  }

  get isDockNearTopLeft(): boolean {
    return this.dockPlacement.rx < 0.22 && this.dockPlacement.ry < 0.14;
  }

  public setDockPlacement(rx: number, ry: number, snapZone: DockSnapZone | null) {
    const clampedRx = Math.round(Math.min(1, Math.max(0, rx)) * 10000) / 10000;
    const clampedRy = Math.round(Math.min(1, Math.max(0, ry)) * 10000) / 10000;
    this.dockPlacement = {
      rx: clampedRx,
      ry: clampedRy,
      snapZone,
    };
    try {
      localStorage.setItem(STORAGE_DOCK_PLACEMENT_KEY, JSON.stringify(this.dockPlacement));
    } catch {
    }
    this.immersiveSettingChangeEvent.emit();
  }

  public setTabsPlacement(rx: number, ry: number, snapZone: DockSnapZone | null) {
    const clampedRx = Math.round(Math.min(1, Math.max(0, rx)) * 10000) / 10000;
    const clampedRy = Math.round(Math.min(1, Math.max(0, ry)) * 10000) / 10000;
    this.tabsPlacement = {
      rx: clampedRx,
      ry: clampedRy,
      snapZone,
    };
    try {
      localStorage.setItem(STORAGE_TABS_PLACEMENT_KEY, JSON.stringify(this.tabsPlacement));
    } catch {
    }
    this.immersiveSettingChangeEvent.emit();
  }

  public setTabsCollapsed(collapsed: boolean) {
    if (this.tabsCollapsed === collapsed) return;
    this.tabsCollapsed = collapsed;
    try {
      localStorage.setItem(STORAGE_TABS_COLLAPSED_KEY, collapsed ? '1' : '0');
    } catch {
    }
    this.immersiveSettingChangeEvent.emit();
  }

  public toggleZenMode(force?: boolean) {
    const next = force !== undefined ? force : !this.isZenMode;
    if (this.isZenMode === next) {
      return;
    }
    this.isZenMode = next;
    if (!next) {
      this.cancelCloseZenDrawerPeek();
      this.isZenDrawerPeeking = false;
      this.isTopBarAutoHidden = false;
    }
    this.zenModeChangeEvent.emit(next);
  }

  public openZenDrawerPeek() {
    if (!this.isZenMode) {
      return;
    }
    this.cancelCloseZenDrawerPeek();
    if (!this.isZenDrawerPeeking) {
      this.isZenDrawerPeeking = true;
    }
  }

  public cancelCloseZenDrawerPeek() {
    if (this.zenDrawerCloseTimer) {
      clearTimeout(this.zenDrawerCloseTimer);
      this.zenDrawerCloseTimer = null;
    }
  }

  public scheduleCloseZenDrawerPeek(delayMs = 220) {
    this.cancelCloseZenDrawerPeek();
    if (!this.isZenMode || !this.isZenDrawerPeeking) {
      return;
    }
    this.zenDrawerCloseTimer = setTimeout(() => {
      this.zenDrawerCloseTimer = null;
      this.isZenDrawerPeeking = false;
    }, delayMs);
  }

  public setTopBarAutoHidden(hidden: boolean) {
    if (this.isTopBarAutoHidden === hidden) {
      return;
    }
    this.isTopBarAutoHidden = hidden;
    this.topBarAutoHideChangeEvent.emit(hidden);
  }

  public setLightboxOpen(open: boolean) {
    if (this.isImageLightboxOpen === open) {
      return;
    }
    this.isImageLightboxOpen = open;
    this.immersiveSettingChangeEvent.emit();
  }

  public toggleReadingWidth() {
    this.readingWidth = this.readingWidth === 'standard' ? 'wide' : 'standard';
    try {
      localStorage.setItem(STORAGE_WIDTH_KEY, this.readingWidth);
    } catch {
    }
    this.immersiveSettingChangeEvent.emit();
  }

  public getOrCreateThumbUrl(file: FileItem): string {
    if (!file.hash) {
      return '';
    }
    if (this.noteAssetService.isProtocolReady()) {
      return this.noteAssetService.getThumbUrlSync(file.hash) || '';
    }
    let url = this.thumbUrlByHash.get(file.hash);
    if (!url && file.data) {
      url = URL.createObjectURL(file.data);
      this.thumbUrlByHash.set(file.hash, url);
    }
    return url || '';
  }

  async updateNoteVisitDate(noteId?: number) {
    if (!noteId) {
      return;
    }
    const date = Date.now();
    const inMemory = this.noteList.find((item) => item.id === noteId);
    const wasUnread = inMemory?.unread === 1;
    if (inMemory) {
      inMemory.lastVisitDate = date;
      if (wasUnread) {
        inMemory.unread = 0;
        this.appService.unreadEvent.emit();
      }
    }

    clearTimeout(this.visitDateDebounceTimer);
    this.visitDateDebounceTimer = setTimeout(async () => {
      this.visitDateDebounceTimer = null;
      const note = inMemory ?? await db.get('note', noteId);
      const payload: Partial<NoteItem> = { lastVisitDate: date };
      if (wasUnread || note?.unread === 1) {
        payload.unread = 0;
      }
      await db.update('note', noteId, payload);
      if (!wasUnread && note?.unread === 1) {
        this.appService.unreadEvent.emit();
      }
    }, 450);
  }

  async getNodeVisitList(): Promise<NoteVisits[]> {
    return new Promise(async (resolve, reject) => {
      db.createTable(async () => {
        resolve(await db.getAll('note_visits'));
      });
    })
  }

  async deleteNodeVisitByNoteId(noteId: number) {
    const node = this.noteList.find((item) => {
      return item.id === noteId;
    });
    if (node && node.hash) {
      const nodeVisitList = await this.getNodeVisitList();
      const findNodeVisit = nodeVisitList.find((visit) => visit.nodeHash === node.hash);
      if (findNodeVisit && findNodeVisit.id) {
        await db.delete('note_visits', findNodeVisit.id, true);
      }
    }
  }

  async updateNodeVisitCount(id: number) {

    const node = this.noteList.find((item) => {
      return item.id === id;
    });

    if (node) {
      const nodeVisitList = await this.getNodeVisitList();
      const nodeVisit = nodeVisitList.find((item) => item.nodeHash === node.hash);
      // 如果存在当前note访问count条目,那么更新count
      if (nodeVisit && nodeVisit.id) {
        db.createTable(async () => {
          await db.update('note_visits', nodeVisit.id!, {
            count: nodeVisit.count + 1,
            updateDate: new Date().getTime()
          });
        });
      }

      if (!nodeVisit) {
        db.createTable(async () => {
          // 如果不存在在当前note访问count条目,那么添加count
          db.add('note_visits', {
            nodeHash: node.hash,
            updateDate: new Date().getTime(),
            count: 0,
          });
        });
      }

    }
  }

  public scheduleVisitCountUpdate(id: number) {
    clearTimeout(this.visitCountDebounceTimer);
    this.visitCountDebounceTimer = setTimeout(() => {
      this.visitCountDebounceTimer = null;
      void this.updateNodeVisitCount(id);
    }, 450);
  }

  getByIdNoteItem(id: number) {
    return this.noteList.find((item) => item.id === id);
  }

  async setByIdNoteItem(id: number, payload: Partial<NoteItem>): Promise<null | NoteItem> {
    let matchedFile: FileItem | undefined;
    const protocolReady = this.noteAssetService.isProtocolReady();
    if (payload.thumbHash && !protocolReady && !this.thumbUrlByHash.has(payload.thumbHash)) {
      const files = await db.getFilesByHashes(new Set([payload.thumbHash]));
      matchedFile = files[0];
    }
    const {content: rawContent, ...metaPayload} = payload;
    let data: NoteItem | null = null;
    for (const item of this.noteList) {
      if (item.id === id) {
        Object.assign(item, metaPayload);
        if (typeof rawContent === 'string') {
          item.contentLength = rawContent.length;
        }
        item.content = '';
        item.__contentDeferred = true;
        if (item.thumbHash) {
          if (protocolReady) {
            item.thumbUrl = this.noteAssetService.getThumbUrlSync(item.thumbHash) || '';
          } else {
            let url = this.thumbUrlByHash.get(item.thumbHash);
            if (!url && matchedFile) {
              url = this.getOrCreateThumbUrl(matchedFile);
            }
            item.thumbUrl = url || '';
          }
        } else {
          item.thumbUrl = '';
        }
        data = item;
        break;
      }
    }
    return data;
  }

  public isEditableMode(mode: CONTENT_MODE = this.isContentPreviewMode): boolean {
    return mode === CONTENT_MODE.IS_EDIT || mode === CONTENT_MODE.IS_WYSIWYG;
  }

  public getPreferredEditMode(): CONTENT_MODE {
    return this.editorModeService.isBlockMode ? CONTENT_MODE.IS_WYSIWYG : CONTENT_MODE.IS_EDIT;
  }

  public toggleWysiwygSourceMode(origin?: ModeSwitchOrigin) {
    if (this.editorModeService.isBlockMode) {
      const next = this.isContentPreviewMode === CONTENT_MODE.IS_WYSIWYG
        ? CONTENT_MODE.IS_EDIT
        : CONTENT_MODE.IS_WYSIWYG;
      this.changeContentPreviewModeHandle(next, origin);
      return;
    }
    const next = this.isContentPreviewMode === CONTENT_MODE.IS_EDIT
      ? CONTENT_MODE.IS_PREVIEW
      : CONTENT_MODE.IS_EDIT;
    this.changeContentPreviewModeHandle(next, origin);
  }

  changeContentPreviewModeHandle(status?: CONTENT_MODE, origin?: ModeSwitchOrigin) {
    const prevMode = this.isContentPreviewMode;
    if (status === undefined) {
      if (this.editorModeService.isBlockMode) {
        this.isContentPreviewMode = prevMode === CONTENT_MODE.IS_WYSIWYG
          ? CONTENT_MODE.IS_EDIT
          : CONTENT_MODE.IS_WYSIWYG;
      } else {
        this.isContentPreviewMode = prevMode === CONTENT_MODE.IS_PREVIEW
          ? CONTENT_MODE.IS_EDIT
          : CONTENT_MODE.IS_PREVIEW;
      }
    } else {
      this.isContentPreviewMode = status;
    }
    this.contentModeChangeEvent.emit({
      prevMode,
      nextMode: this.isContentPreviewMode,
      origin,
    });
  }
}
