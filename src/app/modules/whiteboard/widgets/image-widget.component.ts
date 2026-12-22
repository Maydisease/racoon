import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  EventEmitter,
  Input,
  OnChanges,
  OnDestroy,
  Output,
  SimpleChanges,
} from '@angular/core';
import {Subscription} from 'rxjs';
import {ImageNodeData, WhiteboardNode} from '../whiteboard.types';
import {AssetSyncState, WhiteboardAssetService} from '../whiteboard-asset.service';
import {I18nService} from '../../../share/i18n';
import {WhiteboardWidgetComponent} from './whiteboard-widget.base';

@Component({
  selector: 'wb-image-widget',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="wb-image-card"
      [class.rounded]="node.data.rounded !== false"
      [class.shadow]="node.data.shadow !== false"
      (dblclick)="onDblClick($event)"
    >
      <img
        *ngIf="imageUrl; else loadingTpl"
        class="wb-image-el"
        [src]="imageUrl"
        [alt]="node.data.name || 'image'"
        decoding="async"
        draggable="false"
      />
      <ng-template #loadingTpl>
        <div class="wb-image-placeholder is-loading">
          <span class="wb-img-spin" *ngIf="syncState !== 'error'"></span>
          <span>{{ placeholderText }}</span>
        </div>
      </ng-template>
    </div>
  `,
  styles: [
    `
      :host {
        display: block;
        width: 100%;
        height: 100%;
      }
      .wb-image-card {
        width: 100%;
        height: 100%;
        overflow: hidden;
        contain: layout style;
        background: var(--rc-pane, #171A21);
        border: 1px solid rgba(var(--rc-ink-rgb), .09);
        box-sizing: border-box;
      }
      .wb-image-card.rounded {
        border-radius: 12px;
      }
      .wb-image-card.shadow {
        box-shadow: 0 14px 34px rgba(var(--rc-shadow-rgb), calc(.42 * var(--rc-shadow-strength))), 0 2px 8px rgba(var(--rc-shadow-rgb), calc(.24 * var(--rc-shadow-strength)));
      }
      .wb-image-el {
        width: 100%;
        height: 100%;
        display: block;
        object-fit: contain;
        user-select: none;
        -webkit-user-drag: none;
      }
      .wb-image-placeholder {
        width: 100%;
        height: 100%;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 8px;
        color: rgba(var(--rc-dim-rgb, 203, 214, 232), .65);
        font-size: 12px;
        background: linear-gradient(120deg, rgba(var(--rc-ink-rgb), .02) 30%, var(--rc-hover) 50%, rgba(var(--rc-ink-rgb), .02) 70%);
      }
      .wb-img-spin {
        width: 18px;
        height: 18px;
        border-radius: 50%;
        border: 2px solid rgba(var(--rc-dim-rgb, 148, 163, 184), .28);
        border-top-color: #60A5FA;
        animation: wbImgSpin .8s linear infinite;
      }
      @keyframes wbImgSpin {
        to { transform: rotate(360deg); }
      }
    `,
  ],
})
export class ImageWidgetComponent implements WhiteboardWidgetComponent<ImageNodeData>, OnChanges, OnDestroy {
  @Input() node!: WhiteboardNode<ImageNodeData>;
  @Input() selected = false;
  @Input() editing = false;
  @Output() dataChange = new EventEmitter<Partial<ImageNodeData>>();
  @Output() editingChange = new EventEmitter<boolean>();
  @Output() previewImage = new EventEmitter<{assetId: string; url: string; name: string}>();

  public imageUrl: string | null = null;
  public failed = false;
  public syncState: AssetSyncState | undefined = undefined;
  private loadedAssetId: string | null = null;
  private readySub: Subscription;
  private stateSub: Subscription;

  get placeholderText(): string {
    if (this.syncState === 'uploading') return this.i18n.t('whiteboard.image.syncUploading');
    if (this.syncState === 'downloading') return this.i18n.t('whiteboard.image.syncDownloading');
    if (this.syncState === 'error') return this.i18n.t('whiteboard.image.syncError');
    return this.i18n.t(this.failed ? 'whiteboard.image.syncPending' : 'whiteboard.image.loading');
  }

  constructor(
    private assets: WhiteboardAssetService,
    private cdr: ChangeDetectorRef,
    private i18n: I18nService,
  ) {
    this.readySub = this.assets.assetReady$.subscribe((readyId) => {
      if (readyId && readyId === this.node?.data?.assetId) {
        this.syncState = 'ready';
        this.loadedAssetId = null;
        this.loadCurrentAsset();
      }
    });
    this.stateSub = this.assets.assetState$.subscribe((ev) => {
      if (ev.assetId && ev.assetId === this.node?.data?.assetId) {
        this.syncState = ev.state;
        this.cdr.markForCheck();
      }
    });
  }

  ngOnDestroy(): void {
    this.readySub.unsubscribe();
    this.stateSub.unsubscribe();
  }

  ngOnChanges(_changes: SimpleChanges) {
    const assetId = this.node?.data?.assetId;
    if (assetId && assetId !== this.loadedAssetId) {
      this.syncState = this.assets.getSyncState(assetId);
      this.loadCurrentAsset();
    }
  }

  private loadCurrentAsset(): void {
    const assetId = this.node?.data?.assetId;
    if (!assetId) return;
    this.loadedAssetId = assetId;
    this.failed = false;
    const cached = this.assets.getCachedDisplayUrl(assetId);
    if (cached) {
      this.imageUrl = cached;
      this.cdr.markForCheck();
      return;
    }
    this.imageUrl = null;
    this.assets
      .resolveDisplayUrl(assetId, this.node.data.naturalWidth, this.node.data.naturalHeight)
      .then((url) => {
        if (this.loadedAssetId === assetId) {
          this.imageUrl = url;
          this.cdr.markForCheck();
        }
      })
      .catch(() => {
        if (this.loadedAssetId === assetId) {
          this.failed = true;
          this.cdr.markForCheck();
        }
      });
  }

  onDblClick(event: MouseEvent) {
    event.stopPropagation();
    const assetId = this.node?.data?.assetId;
    if (!assetId) return;
    this.assets
      .resolveUrl(assetId)
      .then((origUrl) => {
        this.previewImage.emit({
          assetId,
          url: origUrl,
          name: this.node.data.name || 'image',
        });
      })
      .catch(() => {
        if (this.imageUrl) {
          this.previewImage.emit({
            assetId,
            url: this.imageUrl,
            name: this.node.data.name || 'image',
          });
        }
      });
  }
}
