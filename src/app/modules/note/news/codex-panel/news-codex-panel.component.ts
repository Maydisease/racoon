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
import { NewsWritingPenComponent } from './news-writing-pen.component';
import { NewsReaderComponent } from './news-reader.component';
import { AiGateService } from '../../../../share/services/ai-gate.service';

const MODEL_PREF_KEY = 'racoon.news.codex.model';

@Component({
  selector: 'racoon-news-codex-panel',
  standalone: true,
  imports: [CommonModule, FormsModule, NewsWritingPenComponent, NewsReaderComponent],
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

  readonly quickPrompts = [
    '用三句话讲清这篇报道',
    '举个例子，讲讲背后的原理',
    '这件事会影响谁？',
    '哪些说法还需要核实？',
  ];
  readonly excerptPrompts = [
    '用通俗的话解释这段',
    '能举个具体的例子吗？',
    '这段话的依据是什么？',
  ];

  private changes?: Subscription;
  private destroyed = false;
  private copiedTimer?: ReturnType<typeof setTimeout>;
  private scrollFrame = 0;

  constructor(
    public aiGate: AiGateService,
    private conversation: NewsConversationService,
    private cdr: ChangeDetectorRef,
    private zone: NgZone,
  ) {}

  ngOnInit(): void {
    try {
      this.selectedModel = localStorage.getItem(MODEL_PREF_KEY) || '';
    } catch {
      this.selectedModel = '';
    }

    this.changes = this.conversation.changed.subscribe(session => {
      if (session !== this.currentSession || !this.open) return;
      this.cdr.markForCheck();
      if (!this.showJump) this.jumpToLatest();
    });
    void this.checkStatus();
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (!this.open || !this.article) return;
    const switched = this.currentSession?.articleId !== this.article.id;
    if (switched) {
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
    cancelAnimationFrame(this.scrollFrame);
    if (this.copiedTimer) clearTimeout(this.copiedTimer);
  }

  get selectedModelName(): string {
    const model = this.status?.models.find((entry) => entry.id === this.selectedModel);
    return this.modelLabel(model?.display_name || this.selectedModel);
  }

  modelLabel(name: string): string {
    // 只改显示名，切换、保存及调用仍使用原始模型 ID。
    return name.replace(/codex/gi, '编程版');
  }

  get canSend(): boolean {
    const sess = this.currentSession;
    return !!this.article && !!sess && !sess.turn && this.isReady && !!sess.draft.trim();
  }

  get connectionLabel(): string {
    if (this.connecting) return '正在连接…';
    return this.status?.available ? '登录后即可提问' : '连接后即可提问';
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
        error: String(err || '伴读连接失败'),
      };
    } finally {
      this.connecting = false;
      if (this.isReady) this.autoResizeAfterRender();
      this.cdr.markForCheck();
    }
  }

  onModelChange(next: string): void {
    if (!next) return;
    this.selectedModel = next;
    try {
      localStorage.setItem(MODEL_PREF_KEY, next);
    } catch {
      // ignore
    }
    this.cdr.markForCheck();
  }

  onComposerKeydown(ev: KeyboardEvent): void {
    if (ev.key === 'Enter' && !ev.shiftKey && !ev.isComposing && ev.keyCode !== 229) {
      ev.preventDefault();
      this.sendDraft();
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
    const text = (question ?? session?.draft ?? '').trim();
    if (!this.open || !article || !session || !text || session.turn || !this.isReady) return;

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
