import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  ElementRef,
  EventEmitter,
  Input,
  OnChanges,
  Output,
  SimpleChanges,
  ViewChild,
} from '@angular/core';
import {
  STICKY_PALETTES,
  StickyAttachment,
  StickyNodeData,
  StickyVoiceClip,
  TextColorSpan,
  WhiteboardNode,
} from '../whiteboard.types';
import {WhiteboardAssetService} from '../whiteboard-asset.service';
import {I18nService} from '../../../share/i18n';
import {WhiteboardWidgetComponent} from './whiteboard-widget.base';

const STICKY_PREVIEW_CHUNK = 9000;

@Component({
  selector: 'wb-sticky-widget',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="wb-sticky"
      [class.is-light]="palette.appearance === 'light'"
      [class.is-no-fill]="isNoFill"
      [class.has-attachments]="attachments.length > 0 || voiceClips.length > 0"
      [style.background]="resolvedBg"
      [style.border-color]="resolvedBorder"
      [style.color]="resolvedTextColor"
    >
      <div class="sticky-content-area" [style.justify-content]="verticalAlignCss">
        <wb-rich-text
          class="sticky-rich-text"
          [nodeId]="node.id"
          [text]="node.data.text || ''"
          [textSpans]="node.data.textSpans"
          [baseColor]="resolvedTextColor"
          [editing]="editing"
          [fontSize]="node.data.fontSize || 15"
          [fontWeight]="450"
          [lineHeight]="1.55"
          [letterSpacing]="'-0.005em'"
          [textAlign]="node.data.textAlign || 'left'"
          [placeholder]="'whiteboard.sticky.placeholder' | t"
          [emptyHint]="(attachments.length > 0 || voiceClips.length > 0) ? '' : ('whiteboard.sticky.emptyHint' | t)"
          [scrollMoreHint]="'whiteboard.scrollToLoadMore' | t"
          (richChange)="onRichChange($event)"
          (editingChange)="editingChange.emit($event)"
          (imagePaste)="onEditorPaste($event)"
        ></wb-rich-text>
      </div>

      <div
        *ngIf="voiceClips.length > 0"
        class="sticky-voice-wrap"
      >
        <wb-voice-clip-strip
          [clips]="voiceClips"
          [removable]="selected || editing"
          [lightSurface]="palette.appearance === 'light'"
          (removeClip)="onRemoveVoiceClip($event)"
        ></wb-voice-clip-strip>
      </div>

      <div
        *ngIf="attachments.length > 0"
        class="sticky-attach-strip"
        (mousedown)="$event.stopPropagation()"
        (pointerdown)="$event.stopPropagation()"
        (dblclick)="$event.stopPropagation()"
        (wheel)="$event.stopPropagation()"
      >
        <div
          *ngFor="let att of attachments; let i = index; trackBy: trackByAtt"
          class="sticky-thumb"
          [attr.title]="att.name || ('whiteboard.imageAttachment' | t)"
        >
          <img
            *ngIf="thumbUrls.get(att.assetId) as src; else thumbLoadingTpl"
            class="sticky-thumb-img"
            [src]="src"
            [alt]="att.name || ('whiteboard.imageAttachment' | t)"
            decoding="async"
            draggable="false"
          />
          <ng-template #thumbLoadingTpl>
            <div class="sticky-thumb-loading"></div>
          </ng-template>

          <button
            type="button"
            class="sticky-thumb-zoom"
            [attr.title]="'whiteboard.qs.zoomAttachmentTip' | t"
            (click)="onZoomAttachment(att, $event)"
          >
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round">
              <circle cx="7" cy="7" r="4.1"/>
              <path d="m10.2 10.2 2.9 2.9"/>
              <path d="M5.4 7h3.2M7 5.4v3.2" stroke-width="1.4"/>
            </svg>
          </button>

          <button
            *ngIf="selected || editing"
            type="button"
            class="sticky-thumb-del"
            [attr.title]="'whiteboard.qs.removeAttachmentTip' | t"
            (click)="onRemoveAttachment(i, $event)"
          >
            <svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round">
              <path d="M3 3 9 9M9 3 3 9"/>
            </svg>
          </button>
        </div>
      </div>
    </div>
  `,
  styles: [
    `
      :host {
        display: block;
        width: 100%;
        height: 100%;
      }
      .wb-sticky {
        position: relative;
        width: 100%;
        height: 100%;
        padding: 0;
        box-sizing: border-box;
        border-radius: 10px;
        border: 1.5px solid;
        box-shadow:
          0 10px 26px rgba(0, 0, 0, .34),
          0 2px 6px rgba(0, 0, 0, .18),
          inset 0 1px 0 rgba(255, 255, 255, .09);
        overflow: hidden;
        contain: strict;
        display: flex;
        flex-direction: column;
        -webkit-font-smoothing: antialiased;
      }
      .wb-sticky.is-no-fill {
        box-shadow: none;
      }
      .wb-sticky.is-light {
        box-shadow:
          0 10px 26px rgba(0, 0, 0, .32),
          0 2px 6px rgba(0, 0, 0, .16),
          inset 0 1px 0 rgba(255, 255, 255, .72);
      }
      .wb-sticky.is-light.is-no-fill {
        box-shadow: none;
      }
      .sticky-rich-text {
        --wb-rt-pad: 16px 18px;
        font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", sans-serif;
      }
      .wb-sticky.has-attachments .sticky-rich-text {
        --wb-rt-pad: 16px 18px 10px;
      }
      :host-context(.wb-node.is-resizing) .wb-sticky {
        box-shadow: none;
      }
      .sticky-content-area {
        flex: 1;
        min-height: 0;
        width: 100%;
        display: flex;
        flex-direction: column;
      }
      .sticky-edit-wrap {
        display: grid;
        width: 100%;
        max-height: 100%;
      }
      .sticky-text,
      .sticky-mirror,
      .sticky-editor {
        width: 100%;
        margin: 0;
        padding: 16px 18px;
        border: none;
        box-sizing: border-box;
        background: transparent;
        color: inherit;
        font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", sans-serif;
        font-weight: 450;
        letter-spacing: -0.005em;
        line-height: 1.55;
        white-space: pre-wrap;
        word-break: break-word;
      }
      .sticky-editor::placeholder {
        color: currentColor;
        opacity: .4;
      }
      .wb-sticky.has-attachments .sticky-text,
      .wb-sticky.has-attachments .sticky-mirror,
      .wb-sticky.has-attachments .sticky-editor {
        padding-bottom: 10px;
      }
      .sticky-text {
        max-height: 100%;
        overflow-y: auto;
      }
      .sticky-mirror,
      .sticky-editor {
        grid-area: 1 / 1;
      }
      .sticky-mirror {
        visibility: hidden;
        pointer-events: none;
        overflow: hidden;
      }
      .sticky-editor {
        height: 100%;
        overflow-y: auto;
        outline: none;
        resize: none;
      }
      .sticky-text::-webkit-scrollbar,
      .sticky-editor::-webkit-scrollbar {
        width: 7px;
        height: 7px;
      }
      .sticky-text::-webkit-scrollbar-track,
      .sticky-editor::-webkit-scrollbar-track {
        background: transparent;
        margin: 8px 0;
      }
      .sticky-text::-webkit-scrollbar-thumb,
      .sticky-editor::-webkit-scrollbar-thumb {
        border-radius: 999px;
        background: rgba(255, 255, 255, 0.22);
        border: 1.5px solid transparent;
        background-clip: padding-box;
      }
      .sticky-text::-webkit-scrollbar-thumb:hover,
      .sticky-editor::-webkit-scrollbar-thumb:hover {
        background: rgba(255, 255, 255, 0.38);
        border: 1.5px solid transparent;
        background-clip: padding-box;
      }
      .wb-sticky.is-light .sticky-text::-webkit-scrollbar-thumb,
      .wb-sticky.is-light .sticky-editor::-webkit-scrollbar-thumb {
        background: rgba(15, 23, 42, 0.16);
      }
      .wb-sticky.is-light .sticky-text::-webkit-scrollbar-thumb:hover,
      .wb-sticky.is-light .sticky-editor::-webkit-scrollbar-thumb:hover {
        background: rgba(15, 23, 42, 0.3);
      }
      .sticky-text.empty {
        opacity: .4;
      }
      .sticky-voice-wrap {
        flex-shrink: 0;
        margin: 0 14px 10px;
      }
      .sticky-attach-strip {
        flex-shrink: 0;
        display: flex;
        align-items: center;
        gap: 6px;
        margin: 0 14px 12px;
        padding-top: 8px;
        border-top: 1px solid rgba(255, 255, 255, 0.1);
        overflow-x: auto;
        overflow-y: hidden;
      }
      .wb-sticky.is-light .sticky-attach-strip {
        border-top-color: rgba(15, 23, 42, 0.1);
      }
      .sticky-attach-strip::-webkit-scrollbar {
        height: 5px;
      }
      .sticky-attach-strip::-webkit-scrollbar-track {
        background: transparent;
      }
      .sticky-attach-strip::-webkit-scrollbar-thumb {
        border-radius: 999px;
        background: rgba(255, 255, 255, 0.24);
      }
      .wb-sticky.is-light .sticky-attach-strip::-webkit-scrollbar-thumb {
        background: rgba(15, 23, 42, 0.18);
      }
      .sticky-thumb {
        position: relative;
        width: 50px;
        height: 50px;
        flex-shrink: 0;
        border-radius: 7px;
        overflow: hidden;
        background: rgba(0, 0, 0, 0.26);
        border: 1px solid rgba(255, 255, 255, 0.16);
        box-shadow: 0 2px 8px rgba(0, 0, 0, 0.24);
      }
      .wb-sticky.is-light .sticky-thumb {
        background: rgba(15, 23, 42, 0.06);
        border-color: rgba(15, 23, 42, 0.12);
        box-shadow: 0 2px 6px rgba(15, 23, 42, 0.1);
      }
      .sticky-thumb:hover {
        border-color: rgba(255, 255, 255, 0.42);
      }
      .wb-sticky.is-light .sticky-thumb:hover {
        border-color: rgba(15, 23, 42, 0.3);
      }
      .sticky-thumb:hover .sticky-thumb-zoom,
      .sticky-thumb:hover .sticky-thumb-del {
        visibility: visible;
      }
      .sticky-thumb-img {
        width: 100%;
        height: 100%;
        object-fit: cover;
        display: block;
        user-select: none;
        -webkit-user-select: none;
      }
      .sticky-thumb-loading {
        width: 100%;
        height: 100%;
        background: rgba(255, 255, 255, 0.08);
      }
      .sticky-thumb-zoom {
        position: absolute;
        top: 3px;
        right: 3px;
        width: 21px;
        height: 21px;
        padding: 0;
        border-radius: 50%;
        border: 1px solid rgba(255, 255, 255, 0.28);
        background: rgba(14, 17, 24, 0.82);
        color: #F8FAFC;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        visibility: hidden;
        transition: background 0.14s ease, border-color 0.14s ease, color 0.14s ease;
      }
      .sticky-thumb-zoom svg {
        width: 12px;
        height: 12px;
      }
      .sticky-thumb-zoom:hover {
        background: rgba(59, 130, 246, 0.94);
        border-color: rgba(255, 255, 255, 0.55);
      }
      .sticky-thumb-del {
        position: absolute;
        top: 3px;
        left: 3px;
        width: 17px;
        height: 17px;
        padding: 0;
        border-radius: 50%;
        border: 1px solid rgba(255, 255, 255, 0.2);
        background: rgba(14, 17, 24, 0.72);
        color: rgba(248, 250, 252, 0.85);
        display: inline-flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        visibility: hidden;
        transition: background 0.14s ease, border-color 0.14s ease, color 0.14s ease;
      }
      .sticky-thumb-del svg {
        width: 9px;
        height: 9px;
      }
      .sticky-thumb-del:hover {
        background: rgba(244, 63, 94, 0.9);
        color: #FFFFFF;
      }
    `,
  ],
})
export class StickyWidgetComponent implements WhiteboardWidgetComponent<StickyNodeData>, OnChanges {
  @Input() node!: WhiteboardNode<StickyNodeData>;
  @Input() selected = false;
  @Input() editing = false;
  @Output() dataChange = new EventEmitter<Partial<StickyNodeData>>();
  @Output() editingChange = new EventEmitter<boolean>();
  @Output() previewImage = new EventEmitter<{assetId: string; url: string; name: string}>();

  @ViewChild('editorRef') editorRef?: ElementRef<HTMLTextAreaElement>;

  thumbUrls = new Map<string, string>();
  private previewLimit = STICKY_PREVIEW_CHUNK;
  private lastTextRef = '';

  constructor(
    private assets: WhiteboardAssetService,
    private cdr: ChangeDetectorRef,
    private i18n: I18nService,
  ) {}

  get attachments(): StickyAttachment[] {
    const list = this.node?.data?.attachments;
    return Array.isArray(list) ? list : [];
  }

  get voiceClips(): StickyVoiceClip[] {
    const list = this.node?.data?.voiceClips;
    return Array.isArray(list) ? list : [];
  }

  get displayText(): string {
    const raw = this.node?.data?.text;
    if (!raw) {
      return (this.attachments.length > 0 || this.voiceClips.length > 0) ? '' : this.i18n.t('whiteboard.sticky.emptyHint');
    }
    if (raw.length <= this.previewLimit) return raw;
    return raw.slice(0, this.previewLimit) + '\n' + this.i18n.t('whiteboard.scrollToLoadMore');
  }

  get palette() {
    return STICKY_PALETTES[this.node?.data?.color] || STICKY_PALETTES.amber;
  }

  get isNoFill(): boolean {
    return this.node?.data?.fill === 'transparent';
  }

  get resolvedBg(): string {
    const f = this.node?.data?.fill;
    if (f === 'transparent') return 'transparent';
    return f || this.palette.bg;
  }

  get resolvedBorder(): string {
    const s = this.node?.data?.stroke;
    if (s === 'transparent') return 'transparent';
    return s || this.palette.border;
  }

  get resolvedTextColor(): string {
    return this.node?.data?.textColor || this.palette.text;
  }

  onRichChange(payload: {text: string; textSpans: TextColorSpan[]}): void {
    this.dataChange.emit({text: payload.text, textSpans: payload.textSpans});
  }

  get verticalAlignCss(): string {
    switch (this.node?.data?.verticalAlign) {
      case 'middle': return 'center';
      case 'bottom': return 'flex-end';
      default: return 'flex-start';
    }
  }

  ngOnChanges(changes: SimpleChanges) {
    const text = this.node?.data?.text ?? '';
    if (text !== this.lastTextRef) {
      this.lastTextRef = text;
      if (text.length <= STICKY_PREVIEW_CHUNK) {
        this.previewLimit = STICKY_PREVIEW_CHUNK;
      }
    }
    this.ensureThumbUrls();
    if (changes['editing']?.currentValue === true) {
      setTimeout(() => {
        const el = this.editorRef?.nativeElement;
        if (el) {
          el.focus();
          el.setSelectionRange(el.value.length, el.value.length);
        }
      });
    }
  }

  private ensureThumbUrls(): void {
    for (const att of this.attachments) {
      if (!att?.assetId || this.thumbUrls.has(att.assetId)) continue;
      const cached =
        this.assets.getCachedDisplayUrl(att.assetId) ||
        this.assets.getCachedUrl(att.assetId);
      if (cached) {
        this.thumbUrls.set(att.assetId, cached);
        continue;
      }
      this.assets
        .resolveDisplayUrl(att.assetId, att.naturalWidth, att.naturalHeight)
        .then((url) => {
          this.thumbUrls.set(att.assetId, url);
          this.cdr.markForCheck();
        })
        .catch(() => {});
    }
  }

  onViewScroll(event: Event): void {
    const raw = this.node?.data?.text;
    if (!raw || raw.length <= this.previewLimit) return;
    const el = event.currentTarget as HTMLElement;
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 140) {
      this.previewLimit += 16000;
    }
  }

  onInput(event: Event) {
    const val = (event.target as HTMLTextAreaElement).value;
    this.dataChange.emit({text: val});
  }

  async onEditorPaste(event: ClipboardEvent): Promise<void> {
    const items = event.clipboardData?.items;
    if (!items) return;
    const files: File[] = [];
    for (const item of Array.from(items)) {
      if (item.kind === 'file' && item.type.startsWith('image/')) {
        const f = item.getAsFile();
        if (f) files.push(f);
      }
    }
    if (!files.length) return;
    event.preventDefault();
    event.stopPropagation();

    const next = [...this.attachments];
    let added = false;
    for (const file of files) {
      try {
        const name = file.name && file.name !== 'image.png'
          ? file.name
          : `${this.i18n.t('whiteboard.stickyImagePrefix')}-${new Date().toTimeString().slice(0, 8).replace(/:/g, '')}.png`;
        const saved = await this.assets.saveBlob(file, name);
        this.thumbUrls.set(saved.assetId, saved.url);
        next.push({
          assetId: saved.assetId,
          name: saved.name,
          naturalWidth: saved.naturalWidth,
          naturalHeight: saved.naturalHeight,
        });
        added = true;
      } catch (err) {
        console.error('[StickyWidget] paste image failed:', err);
      }
    }
    if (added) {
      this.dataChange.emit({attachments: next});
      this.cdr.markForCheck();
    }
  }

  async onZoomAttachment(att: StickyAttachment, event: MouseEvent): Promise<void> {
    event.stopPropagation();
    try {
      const url = await this.assets.resolveUrl(att.assetId);
      this.previewImage.emit({
        assetId: att.assetId,
        url,
        name: att.name || this.i18n.t('whiteboard.stickyImagePrefix'),
      });
    } catch (err) {
      console.error('[StickyWidget] open lightbox failed:', err);
    }
  }

  onRemoveAttachment(index: number, event: MouseEvent): void {
    event.stopPropagation();
    const next = this.attachments.filter((_, i) => i !== index);
    this.dataChange.emit({attachments: next});
  }

  onRemoveVoiceClip(index: number): void {
    const next = this.voiceClips.filter((_, i) => i !== index);
    this.dataChange.emit({voiceClips: next});
  }

  trackByAtt(index: number, att: StickyAttachment): string {
    return `${att.assetId}-${index}`;
  }

  onKeyDown(event: KeyboardEvent) {
    event.stopPropagation();
    if (event.key === 'Escape' || (event.key === 'Enter' && (event.metaKey || event.ctrlKey))) {
      event.preventDefault();
      this.editingChange.emit(false);
    }
  }
}
