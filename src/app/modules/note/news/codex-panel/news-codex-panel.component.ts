import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  ElementRef,
  EventEmitter,
  Input,
  NgZone,
  OnChanges,
  OnDestroy,
  OnInit,
  Output,
  SimpleChanges,
  ViewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import { open as openExternal } from '@tauri-apps/api/shell';
import { LocalNewsItem } from '../news.api';
import { isValidExternalHttpUrl } from '../news-markdown.util';
import { CodexHarnessStatus, CodexNewsApi, CodexNewsArticleContext } from './codex-news.api';
import { ArticleCodexSession, CodexChatMessage, NewsConversationService } from './news-conversation.service';
import { IMAGE_TYPES, MAX_NEWS_IMAGES, NewsImageSource } from './news-image-attachment';
import { NewsWritingPenComponent } from './news-writing-pen.component';
import { NewsReaderComponent } from './news-reader.component';
import { AiGateService } from '../../../../share/services/ai-gate.service';
import { I18nService, TPipe } from '../../../../share/i18n';

const MODEL_PREF_KEY = 'racoon.news.codex.model';

@Component({
  selector: 'racoon-news-codex-panel',
  standalone: true,
  imports: [CommonModule, FormsModule, NewsWritingPenComponent, NewsReaderComponent, TPipe],
  templateUrl: './news-codex-panel.component.html',
  styleUrls: ['./news-codex-panel.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NewsCodexPanelComponent implements OnInit, OnChanges, OnDestroy {
  @Input() open = false;
  @Input() article: LocalNewsItem | null = null;
  @Input() publishedLabel = '';
  @Output() closePanel = new EventEmitter<void>();

  private messages?: HTMLElement;
  @ViewChild('messagesRef') private set messagesRef(ref: ElementRef<HTMLElement> | undefined) {
    this.messages?.removeEventListener('scroll', this.updateScrollState);
    this.messages = ref?.nativeElement;
    this.zone.runOutsideAngular(() => {
      this.messages?.addEventListener('scroll', this.updateScrollState, { passive: true });
    });
  }

  get scrollElement(): HTMLElement | undefined { return this.messages; }
  @ViewChild('composerInputRef') private composerInputRef?: ElementRef<HTMLTextAreaElement>;

  status: CodexHarnessStatus | null = null;
  connecting = false;
  selectedModel = '';
  currentSession: ArticleCodexSession | null = null;
  copiedMsgId = '';
  copyFailed = false;
  showJump = false;
  readonly imageTypes = IMAGE_TYPES;
  readonly maxImages = MAX_NEWS_IMAGES;
  dragDepth = 0;
  private draggedImage?: NewsImageSource;
  composing = false;

  get quickPrompts(): string[] {
    return [
      this.i18n.t('news.companion.quick1'),
      this.i18n.t('news.companion.quick2'),
      this.i18n.t('news.companion.quick3'),
      this.i18n.t('news.companion.quick4'),
    ];
  }

  get excerptPrompts(): string[] {
    return [
      this.i18n.t('news.companion.excerpt1'),
      this.i18n.t('news.companion.excerpt2'),
      this.i18n.t('news.companion.excerpt3'),
    ];
  }

  get imagePrompts(): string[] {
    return [
      this.i18n.t('news.companion.imageQuestion'),
      this.i18n.t('news.companion.imageEvidence'),
      this.i18n.t('news.companion.imageDetails'),
    ];
  }

  private changes?: Subscription;
  private localeSub?: Subscription;
  private destroyed = false;
  private copiedTimer?: ReturnType<typeof setTimeout>;
  private scrollFrame = 0;

  constructor(
    public aiGate: AiGateService,
    private conversation: NewsConversationService,
    private i18n: I18nService,
    private cdr: ChangeDetectorRef,
    private zone: NgZone,
  ) {}

  ngOnInit(): void {
    try {
      this.selectedModel = localStorage.getItem(MODEL_PREF_KEY) || '';
    } catch {
      this.selectedModel = '';
    }

    this.localeSub = this.i18n.locale$.subscribe(() => this.cdr.markForCheck());

    this.changes = this.conversation.changed.subscribe(session => {
      if (session !== this.currentSession || !this.open) return;
      this.cdr.markForCheck();
      if (!this.showJump) this.jumpToLatest();
    });
    void this.checkStatus();
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (!this.open || this.currentSession?.articleId !== this.article?.id) this.endImageDrag();
    if (!this.open || !this.article) return;
    const switched = this.currentSession?.articleId !== this.article.id;
    if (switched) {
      this.composing = false;
      this.currentSession = this.conversation.sessionFor(this.article.id);
      this.showJump = false;
    }
    if (switched || changes['open']) {
      if (changes['open'] && this.open) {
        void this.checkStatus();
      }
      this.autoResizeAfterRender();
      if (switched || !this.showJump) this.jumpToLatest();
    }
  }

  setExcerpt(text: string): void {
    if (!this.currentSession) return;
    this.conversation.dismissPrediction(this.currentSession);
    this.currentSession.excerpt = text;
    this.autoResizeAfterRender();
    this.cdr.markForCheck();
  }

  private autoResizeAfterRender(): void {
    requestAnimationFrame(() => {
      if (this.destroyed || !this.open) return;
      this.autoResizeComposer();
      this.composerInputRef?.nativeElement.focus({ preventScroll: true });
    });
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.messages?.removeEventListener('scroll', this.updateScrollState);
    this.changes?.unsubscribe();
    this.localeSub?.unsubscribe();
    cancelAnimationFrame(this.scrollFrame);
    if (this.copiedTimer) clearTimeout(this.copiedTimer);
  }

  get selectedModelName(): string {
    const model = this.status?.models.find((entry) => entry.id === this.selectedModel);
    return this.modelLabel(model?.display_name || this.selectedModel);
  }

  modelLabel(name: string): string {
    // Only adjust display name; switching, saving, and API calls still use raw model ID.
    return name.replace(/codex/gi, this.i18n.t('news.companion.codexEdition'));
  }

  get canSend(): boolean {
    const sess = this.currentSession;
    return !!sess && this.canAsk && (!!sess.draft.trim() || !!sess.images.length);
  }

  get imageUnsupported(): boolean {
    return !!this.currentSession?.images.length &&
      this.status?.models.find(model => model.id === this.selectedModel)?.supports_images === false;
  }

  get canAsk(): boolean {
    const session = this.currentSession;
    return !!this.article && !!session && !session.turn && this.isReady && !this.imageUnsupported
      && !session.images.some(image => !image.dataUrl);
  }

  get connectionLabel(): string {
    if (this.connecting) return this.i18n.t('news.companion.connecting');
    return this.status?.available
      ? this.i18n.t('news.companion.signInToAsk')
      : this.i18n.t('news.companion.connectToAsk');
  }

  get isReady(): boolean {
    return !this.connecting && !!this.status?.available && !!this.status?.authenticated;
  }

  async checkStatus(): Promise<void> {
    if (this.connecting) return;
    this.connecting = true;
    this.cdr.markForCheck();
    try {
      await this.conversation.connect();
      const st = await CodexNewsApi.status();
      if (this.destroyed) return;
      this.status = st;
      if (!st.models.some((m) => m.id === this.selectedModel)) {
        this.selectedModel = st.default_model || st.models[0]?.id || '';
      }
    } catch (err) {
      if (this.destroyed) return;
      this.status = {
        available: false,
        binary_path: null,
        version: null,
        authenticated: false,
        account_label: null,
        default_model: null,
        models: [],
        error: String(err || this.i18n.t('news.companion.connectFailed')),
      };
    } finally {
      this.connecting = false;
      if (this.isReady) this.autoResizeAfterRender();
      this.cdr.markForCheck();
    }
  }

  onModelChange(next: string): void {
    if (!next) return;
    if (this.currentSession) this.conversation.dismissPrediction(this.currentSession);
    this.selectedModel = next;
    try {
      localStorage.setItem(MODEL_PREF_KEY, next);
    } catch {
      // ignore
    }
    this.cdr.markForCheck();
  }

  startArticleImageDrag(event: DragEvent): void {
    const image = event.target;
    const transfer = event.dataTransfer;
    const article = this.article;
    if (!this.open || !article || !transfer || !(image instanceof HTMLImageElement)) return;
    if (image.closest('.nr-cover') && article.cover_local_key) {
      this.draggedImage = { coverKey: article.cover_local_key };
    } else if (image.closest('.nr-body') && isValidExternalHttpUrl(image.getAttribute('src'))) {
      this.draggedImage = { articleId: article.id, url: image.getAttribute('src')! };
    } else {
      return;
    }
    // Keep the source inside this panel. A drop from outside cannot supply a path or URL.
    transfer.clearData();
    transfer.setData('application/x-racoon-news-image', '1');
    transfer.effectAllowed = 'copy';
    if (image.naturalWidth && image.naturalHeight) {
      const ghost = document.createElement('canvas');
      const scale = Math.min(1, 132 / image.naturalWidth, 94 / image.naturalHeight);
      ghost.width = Math.max(1, image.naturalWidth * scale);
      ghost.height = Math.max(1, image.naturalHeight * scale);
      ghost.getContext('2d')?.drawImage(image, 0, 0, ghost.width, ghost.height);
      transfer.setDragImage(ghost, 12, 12);
    }
  }

  onDragOver(event: DragEvent): void {
    const transfer = event.dataTransfer;
    if (!this.open || !transfer || (!this.draggedImage && !transfer.types.includes('Files'))) return;
    event.preventDefault();
    transfer.dropEffect = 'copy';
    if (event.type === 'dragenter') this.dragDepth++;
  }

  onDragLeave(): void {
    this.dragDepth = Math.max(0, this.dragDepth - 1);
  }

  endImageDrag(): void {
    this.dragDepth = 0;
    this.draggedImage = undefined;
    this.cdr.markForCheck();
  }

  onDrop(event: DragEvent): void {
    const files = Array.from(event.dataTransfer?.files ?? []);
    const sources = this.draggedImage ? [this.draggedImage] : files;
    this.endImageDrag();
    if (!this.open || !sources.length) return;
    event.preventDefault();
    event.stopPropagation();
    this.attachImages(sources);
  }

  onPaste(event: ClipboardEvent): void {
    const images = Array.from(event.clipboardData?.files ?? []).filter(file => file.type.startsWith('image/'));
    if (!images.length) return;
    event.preventDefault();
    this.attachImages(images);
  }

  onChooseImages(input: HTMLInputElement): void {
    this.attachImages(Array.from(input.files ?? []));
    input.value = '';
  }

  private attachImages(sources: NewsImageSource[]): void {
    if (!this.currentSession || !sources.length) return;
    void this.conversation.addImages(this.currentSession, sources);
    this.autoResizeAfterRender();
  }

  removeImage(index: number): void {
    if (!this.currentSession) return;
    this.currentSession.images.splice(index, 1);
    this.currentSession.imageError = '';
    this.autoResizeAfterRender();
  }

  get predictionText(): string {
    const s = this.currentSession;
    return this.open && this.isReady && !this.composing && s && !s.turn && !s.draft &&
      !s.excerpt && !s.images.length ? s.prediction?.text || '' : '';
  }

  onComposerInput(): void {
    if (this.currentSession) this.conversation.dismissPrediction(this.currentSession);
    this.autoResizeComposer();
  }

  acceptPrediction(): void {
    const session = this.currentSession;
    const input = this.composerInputRef?.nativeElement;
    const text = this.predictionText;
    if (!session || !input || input.value || !text) return;
    this.conversation.dismissPrediction(session);
    session.draft = text;
    input.value = text;
    input.focus({ preventScroll: true });
    input.setSelectionRange(text.length, text.length);
    this.autoResizeComposer();
  }

  onComposerKeydown(ev: KeyboardEvent): void {
    if (this.composing || ev.isComposing || ev.keyCode === 229) return;
    if (this.predictionText && !ev.shiftKey && !ev.altKey && !ev.ctrlKey && !ev.metaKey) {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        this.conversation.dismissPrediction(this.currentSession!);
        return;
      }
      if (ev.key === 'Tab' || ev.key === 'ArrowRight' || ev.key === 'Enter') {
        ev.preventDefault();
        if (!ev.repeat) this.acceptPrediction();
        return;
      }
    }
    if (ev.key === 'Enter' && !ev.shiftKey) {
      ev.preventDefault();
      if (!ev.repeat) this.sendDraft();
    }
  }

  focusComposer(event: MouseEvent): void {
    if (event.target instanceof Element && !event.target.closest('textarea, button, label, select')) {
      this.composerInputRef?.nativeElement.focus({ preventScroll: true });
    }
  }

  autoResizeComposer(): void {
    const el = this.composerInputRef?.nativeElement;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }

  sendDraft(question?: string): void {
    const article = this.article;
    const session = this.currentSession;
    if (!this.open || !article || !session || !this.canAsk) return;
    const text = (question ?? session.draft).trim()
      || (session.images.length ? this.i18n.t('news.companion.imageQuestion') : '');
    if (!text) return;

    if (!question) session.draft = '';
    void this.conversation.send(session, this.buildArticleContext(article), text, this.selectedModel || null);
    this.autoResizeAfterRender();
    this.jumpToLatest();
  }

  stopStreaming(): void {
    if (this.currentSession) this.conversation.stop(this.currentSession);
  }

  resetCurrentThread(): void {
    if (!this.currentSession) return;
    this.conversation.reset(this.currentSession);
    this.showJump = false;
    this.autoResizeAfterRender();
  }

  toggleReasoning(msg: CodexChatMessage): void {
    msg.reasoningOpen = !msg.reasoningOpen;
    this.cdr.markForCheck();
  }

  async copyMessage(msg: CodexChatMessage): Promise<void> {
    if (!msg.text) return;
    try {
      await navigator.clipboard.writeText(msg.text);
      this.copyFailed = false;
    } catch {
      this.copyFailed = true;
    }
    if (this.destroyed) return;
    this.copiedMsgId = msg.id;
    if (this.copiedTimer) clearTimeout(this.copiedTimer);
    this.copiedTimer = setTimeout(() => {
      this.copiedMsgId = '';
      this.cdr.markForCheck();
    }, 1500);
    this.cdr.markForCheck();
  }

  onMessageBodyClick(ev: MouseEvent): void {
    const target = ev.target as HTMLElement | null;
    const anchor = target?.closest('a') as HTMLAnchorElement | null;
    if (!anchor) return;
    ev.preventDefault();
    const href = anchor.getAttribute('data-external-href') || anchor.getAttribute('href') || '';
    if (isValidExternalHttpUrl(href)) {
      void openExternal(href);
    }
  }

  private buildArticleContext(article: LocalNewsItem): CodexNewsArticleContext {
    return {
      id: article.id,
      title: article.title || '',
      desc: article.desc || '',
      content_md: article.content_md || '',
      source: article.source || '',
      url: article.url || '',
      tags: article.tags || [],
      published_label: this.publishedLabel || '',
    };
  }

  readonly updateScrollState = (): void => {
    if (this.scrollFrame) return;
    const el = this.messages;
    const show = !!el && el.scrollHeight - el.scrollTop - el.clientHeight > 64;
    if (show !== this.showJump) this.zone.run(() => {
      this.showJump = show;
      this.cdr.markForCheck();
    });
  };

  jumpToLatest(): void {
    this.showJump = false;
    if (this.scrollFrame) return;
    this.scrollFrame = requestAnimationFrame(() => {
      this.scrollFrame = 0;
      const el = this.messages;
      if (el && this.open && !this.showJump) el.scrollTop = el.scrollHeight;
    });
  }
}
