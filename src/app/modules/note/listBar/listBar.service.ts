import {EventEmitter, Injectable} from '@angular/core';
import {db, FileItem, NoteItem} from "../../../share/services/db.service";
import {NoteService} from "../note.service";
import {NoteAssetService} from "../shared/note-asset.service";
import {Router} from "@angular/router";
import {markStartup} from "../../../share/utils/startup-trace";

export enum LIST_BAR_STATUS {
  CLOSE = 'close',
  OPEN = 'open'
}

export enum LIST_DATA_TYPE {
  ALL,
  DEL,
  HOT,
  NEW
}

type GetNoteListResponse = Promise<{ noteList: NoteItem[], firstNoteItem: NoteItem | null }>;

@Injectable({providedIn: 'root'})
export class ListBarService {


  isOpenListBar: LIST_BAR_STATUS = LIST_BAR_STATUS.OPEN;
  public activeTab = LIST_DATA_TYPE.ALL;

  public goToNoteItemEvent = new EventEmitter<number>();

  public counts = {
    note: {
      delete: 0,
      normal: 0
    }
  }

  constructor(
    public router: Router,
    public noteService: NoteService,
    private noteAssetService: NoteAssetService,
  ) {
  }


  public goToNoteItemElementPos(noteId: number) {
    this.goToNoteItemEvent.emit(noteId);
  }

  changeListBarStatus(status?: LIST_BAR_STATUS) {
    if (status) {
      this.isOpenListBar = status;
    } else {
      if (this.isOpenListBar === LIST_BAR_STATUS.CLOSE) {
        this.isOpenListBar = LIST_BAR_STATUS.OPEN;
      } else {
        this.isOpenListBar = LIST_BAR_STATUS.CLOSE;
      }
    }

  }

  dataTypeStatistics(data: NoteItem[]) {
    const deleteList = data.filter((note) => {
      return note.isDelete
    });
    const normalList = data.filter((note) => {
      return !note.isDelete
    })

    this.counts = {
      note: {
        delete: deleteList.length,
        normal: normalList.length
      }
    }
  }

  dataTypeFilter(data: NoteItem[]) {

    data = data.sort((aItem, bItem) => {
      return bItem.createDate! - aItem.createDate!;
    });

    if (this.activeTab === LIST_DATA_TYPE.ALL) {
      data = data.filter((note) => {
        return !note.isDelete
      })
    }

    if (this.activeTab === LIST_DATA_TYPE.DEL) {
      data = data.filter((note) => {
        return note.isDelete
      })
    }

    return data;
  }

  private thumbHydrateSeq = 0;

  async getNoteList(): GetNoteListResponse {
    const startMs = performance.now();
    markStartup('fe.note_list_start');
    let firstNoteItem: null | NoteItem = null;
    let response = await db.getAllNoteSummaries();
    const afterNotesMs = performance.now();
    markStartup('fe.note_list_idb_notes_done', {
      noteCount: response.length,
      durationMs: Math.round((afterNotesMs - startMs) * 100) / 100,
    });

    this.dataTypeStatistics(response);
    response = this.dataTypeFilter(response);

    if (response[0]) {
      firstNoteItem = response[0];
    }

    // Fast synchronous zero-copy thumbnail assignment (racoon-asset://localhost/note-thumb/<hash> or warm cache)
    const protocolReady = this.noteAssetService.isProtocolReady();
    for (const item of response) {
      if (item.thumbHash) {
        const fastUrl = this.noteAssetService.getThumbUrlSync(item.thumbHash);
        if (fastUrl) {
          item.thumbUrl = fastUrl;
        }
      } else if (!item.thumbUrl) {
        item.thumbUrl = '';
      }
    }

    this.noteService.noteList = response;
    markStartup('fe.note_list_done', {
      visibleNoteCount: response.length,
      thumbUrlCount: response.filter((item) => !!item.thumbUrl).length,
      fileCount: 0,
      totalFileBytes: 0,
      durationMs: Math.round((performance.now() - startMs) * 100) / 100,
    });

    const missingThumbItems = protocolReady
      ? []
      : response.filter((item) => !!item.thumbHash && !item.thumbUrl);
    if (missingThumbItems.length > 0) {
      const seq = ++this.thumbHydrateSeq;
      requestAnimationFrame(() => {
        void this.hydrateNoteThumbnails(missingThumbItems, seq);
      });
    }

    return {noteList: response, firstNoteItem};
  }

  private async hydrateNoteThumbnails(items: NoteItem[], seq: number) {
    const neededHashes = new Set<string>();
    for (const item of items) {
      if (item.thumbHash) {
        neededHashes.add(item.thumbHash);
      }
    }
    if (!neededHashes.size) {
      return;
    }
    const fileStartMs = performance.now();
    const fileList = await db.getFilesByHashes(neededHashes);
    if (seq !== this.thumbHydrateSeq) {
      return;
    }
    const fileMap = new Map<string, FileItem>();
    let totalFileBytes = 0;
    for (const file of fileList) {
      totalFileBytes += file.data?.size || 0;
      if (file.hash) {
        fileMap.set(file.hash, file);
      }
    }
    let thumbUrlCount = 0;
    for (const item of items) {
      if (item.thumbHash) {
        const findFile = fileMap.get(item.thumbHash);
        if (findFile) {
          item.thumbUrl = this.noteService.getOrCreateThumbUrl(findFile);
          thumbUrlCount++;
        }
      }
    }
    markStartup('fe.note_list_idb_files_done', {
      fileCount: fileList.length,
      thumbUrlCount,
      totalFileBytes,
      durationMs: Math.round((performance.now() - fileStartMs) * 100) / 100,
    });
  }

  getDataTypeCount(type: LIST_DATA_TYPE) {
    if (type === LIST_DATA_TYPE.ALL) {
      return this.counts.note.normal
    }
    if (type === LIST_DATA_TYPE.DEL) {
      return this.counts.note.delete
    }
    return 0;
  }

  jumpNoteDetail(id: number, moveHere = false) {
    return new Promise((resolve, reject) => {
      this.router.navigate(['/note', id], {queryParams: {isContentPreview: 1}}).then(() => {
        resolve(void 0);
        if (!moveHere) {
          return;
        }
        const element = document.getElementById(`listBarDateItemId_${id}`);
        if (element) {
          element.scrollIntoView({behavior: 'smooth'})
        }
      });
    })
  }
}
