import {ChangeDetectorRef, Component, EventEmitter, OnDestroy, OnInit, Output} from '@angular/core';
import {Subscription, debounceTime} from 'rxjs';
import {db, FileItem} from '../../../share/services/db.service';
import {MenuDataItem} from '../../../share/components/contextMenu/contextMenu.component';
import {EditorService} from '../../../share/services/editor.service';
import {ImagePanelMangeService} from './imagePanelMange.service';
import {NoteService} from '../note.service';
import {NoteAssetService} from '../shared/note-asset.service';
import {ImageLightboxService} from '../../../share/components/imageLightbox/image-lightbox.service';
import {LiquidGlassScene} from '../../../share/components/liquidGlass/liquid-glass.component';
import {I18nService} from '../../../share/i18n';

export interface GalleryImageViewItem {
  file: FileItem;
  thumbUrl: string;
  fullUrl: string;
  extLabel: string;
  sizeBytes: number;
  dateLabel: string;
}

@Component({
  selector: 'image-panel-mange-component',
  providers: [LiquidGlassScene],
  templateUrl: 'imagePanelMange.component.html',
  styleUrls: ['./imagePanelMange.component.scss'],
})
export class ImagePanelMangeComponent implements OnInit, OnDestroy {
  @Output('closeEvent') closeEvent = new EventEmitter<void>();

  public fileList: GalleryImageViewItem[] = [];
  public selectedItem: FileItem | null = null;
  public confirmingId: number | null = null;
  public searchKeyword = '';
  public loading = true;

  private readonly subs = new Subscription();
  private readonly ownedBlobUrls: string[] = [];
  private destroyed = false;

  get filteredList(): GalleryImageViewItem[] {
    const q = this.searchKeyword.trim().toLowerCase();
    if (!q) {
      return this.fileList;
    }
    return this.fileList.filter((item) => (item.file.name || '').toLowerCase().includes(q));
  }

  get contextMenuConfig(): MenuDataItem[] {
    return [
      {
        label: this.i18n.t('note.gallery.insertTip'),
        action: '',
        iconName: 'plus',
        disabled: !this.isContentEdit,
        handle: () => {
          if (this.selectedItem) {
            this.insertHandle(this.selectedItem);
          }
        },
      },
      {
        label: this.i18n.t('note.gallery.viewLarge'),
        action: '',
        iconName: 'image',
        disabled: !this.selectedItem,
        handle: () => {
          const matched = this.fileList.find((x) => x.file.id === this.selectedItem?.id);
          if (matched) {
            this.previewHandle(matched);
          }
        },
      },
      {
        label: this.i18n.t('note.gallery.deleteTip'),
        action: '',
        disabled: false,
        iconName: 'delete',
        handle: () => {
          void this.deleteHandle();
        },
      },
    ];
  }

  constructor(
    public editorService: EditorService,
    public noteService: NoteService,
    public imagePanelMangeService: ImagePanelMangeService,
    private noteAssetService: NoteAssetService,
    private imageLightboxService: ImageLightboxService,
    private cdr: ChangeDetectorRef,
    private i18n: I18nService,
    glass: LiquidGlassScene,
  ) {
    // 复用登录/解锁页同款 WebGL2 磨砂液态玻璃场景参数
    glass.bindSurface('#1c1d20');
    glass.set({tint: 3, rim: 27, width: 8, angle: 326});
    glass.setRenderer('webgl');
  }

  ngOnInit(): void {
    const cached = db.getCachedFileSummariesSync();
    if (cached) {
      this.applyFileSummaries(cached);
      this.loading = false;
    }
    this.getFileList();
    this.subs.add(
      this.imagePanelMangeService.fileAddEvent.pipe(debounceTime(260)).subscribe(() => {
        this.getFileList();
      })
    );
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.subs.unsubscribe();
    this.revokeOwnedBlobUrls();
  }

  trackByFileId(_index: number, item: GalleryImageViewItem): number | string {
    return item.file.id ?? item.file.hash ?? _index;
  }

  getFileList(): void {
    db.createTable(async () => {
      try {
        const response = await db.getAllFileSummaries();
        if (this.destroyed) {
          return;
        }
        this.applyFileSummaries(response);
      } finally {
        this.loading = false;
        this.cdr.markForCheck();
      }
    });
  }

  private applyFileSummaries(response: FileItem[]): void {
    this.revokeOwnedBlobUrls();
    const protocolReady = this.noteAssetService.isProtocolReady();
    const sorted = [...response].sort((a, b) => (b.createDate || 0) - (a.createDate || 0));
    this.fileList = sorted.map((file) => {
      let thumbUrl = '';
      let fullUrl = '';
      if (protocolReady && file.hash) {
        thumbUrl = this.noteAssetService.getThumbUrlSync(file.hash) || '';
        fullUrl = this.noteAssetService.getImageUrlSync(file.hash) || thumbUrl;
      }
      if (!thumbUrl && file.data && file.data.size > 0) {
        const blobUrl = URL.createObjectURL(file.data);
        this.ownedBlobUrls.push(blobUrl);
        thumbUrl = blobUrl;
        fullUrl = blobUrl;
      }
      const sizeBytes = file.fileData?.size || file.data?.size || 0;
      return {
        file,
        thumbUrl,
        fullUrl: fullUrl || thumbUrl,
        extLabel: this.extractExtLabel(file),
        sizeBytes,
        dateLabel: this.formatShortDate(file.createDate),
      };
    });
  }

  get isContentEdit(): boolean {
    return this.noteService.isEditableMode();
  }

  async deleteHandle(id = this.selectedItem?.id): Promise<void> {
    if (!id) {
      return;
    }
    await db.delete('file', id, true);
    if (this.selectedItem?.id === id) {
      this.selectedItem = null;
    }
    this.getFileList();
  }

  insertHandle(file: FileItem, event?: MouseEvent): void {
    event?.stopPropagation();
    this.editorService.insertImage(file.hash, file.name);
  }

  previewHandle(item: GalleryImageViewItem, event?: MouseEvent): void {
    event?.stopPropagation();
    const list = this.filteredList;
    const idx = Math.max(
      0,
      list.findIndex((x) => x.file.id === item.file.id)
    );
    const images = list.map((x) => ({
      src: x.fullUrl,
      alt: x.file.name || this.i18n.t('note.gallery.imgAlt'),
    }));
    const target = event?.currentTarget as HTMLElement | null;
    const rect = target?.getBoundingClientRect();
    this.imageLightboxService.open(images, idx, {
      owner: this,
      singleImageHint: this.i18n.t('note.gallery.singleImgHint'),
      sourceRect: rect
        ? {
            left: rect.left,
            top: rect.top,
            width: rect.width,
            height: rect.height,
          }
        : null,
    });
  }

  menuPanelCloseEventHandle(): void {
    setTimeout(() => {
      this.selectedItem = null;
    });
  }

  contextMenuHandle(selectedItem: FileItem): void {
    setTimeout(() => {
      this.selectedItem = selectedItem;
    }, 60);
  }

  uploadFileHandle(files: FileList): void {
    void this.imagePanelMangeService.uploadFileHandle(files);
  }

  manualUploadHandle($event: Event): void {
    const input = $event.target as HTMLInputElement;
    const files = input.files;
    if (files?.length) {
      this.uploadFileHandle(files);
    }
    input.value = '';
  }

  dragstartHandle(item: FileItem, ev: DragEvent): void {
    ev.dataTransfer?.setData('txt', JSON.stringify({name: item.name, hash: item.hash}));
  }

  clearSearch(): void {
    this.searchKeyword = '';
  }

  private revokeOwnedBlobUrls(): void {
    while (this.ownedBlobUrls.length > 0) {
      const url = this.ownedBlobUrls.pop();
      if (url) {
        try {
          URL.revokeObjectURL(url);
        } catch {
          // ignore
        }
      }
    }
  }

  private extractExtLabel(file: FileItem): string {
    const name = file.name || '';
    const dot = name.lastIndexOf('.');
    if (dot > 0 && dot < name.length - 1) {
      const ext = name.slice(dot + 1).toUpperCase();
      if (ext.length <= 5) {
        return ext === 'JPEG' ? 'JPG' : ext;
      }
    }
    const mime = file.data?.type || file.fileData?.type || '';
    if (mime.includes('png')) return 'PNG';
    if (mime.includes('webp')) return 'WEBP';
    if (mime.includes('gif')) return 'GIF';
    if (mime.includes('jpeg') || mime.includes('jpg')) return 'JPG';
    return 'IMG';
  }

  private formatShortDate(ts?: number): string {
    if (!ts) {
      return '';
    }
    const d = new Date(ts);
    if (Number.isNaN(d.getTime())) {
      return '';
    }
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${mm}-${dd}`;
  }
}
