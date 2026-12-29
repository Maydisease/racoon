import { Injectable, NgZone, OnDestroy } from '@angular/core';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { listen, UnlistenFn } from '@tauri-apps/api/event';
import { Subject, Subscription } from 'rxjs';
import { renderSafeNewsMarkdown } from '../news-markdown.util';
import { NewsApi } from '../news.api';
import { CodexNewsApi, CodexNewsArticleContext, CodexNewsStreamEvent } from './codex-news.api';
import { ImageTooLarge, MAX_NEWS_IMAGES, NewsImageDraft, NewsImageSource, prepareNewsImage } from './news-image-attachment';
import { I18nService } from '../../../../share/i18n';
import { NewsPredictionSettings } from './news-prediction-settings';
import { AiGateService } from '../../../../share/services/ai-gate.service';

export interface CodexChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  startsNewContext?: boolean;
  excerpt?: string;
  imagePreviews?: string[];
  html?: SafeHtml;
  reasoning?: string;
  reasoningOpen?: boolean;
  error?: string;
}

interface ReadingTurn {
  id: string | null;
  answer: CodexChatMessage;
  user: CodexChatMessage;
  images: NewsImageDraft[];
  activity: string;
  parts: Map<string, string>;
  earlyEvents: CodexNewsStreamEvent[];
}

export interface ArticleCodexSession {
  articleId: string;
  threadId: string | null;
  persistHistory: boolean;
  prediction: { threadId: string; turnId: string; text: string } | null;
  turn: ReadingTurn | null;
  draft: string;
  excerpt: string;
  images: NewsImageDraft[];
  imageError: string;
  messages: CodexChatMessage[];
}

// 事件监听和文章缓存同寿命。离开日报或收起副页时仍须接收这一轮的结束事件。
@Injectable({ providedIn: 'root' })
export class NewsConversationService implements OnDestroy {
  readonly changed = new Subject<ArticleCodexSession>();
  private readonly sessions = new Map<string, ArticleCodexSession>();
  private readonly byThread = new Map<string, ArticleCodexSession>();
  private listener?: Promise<UnlistenFn>;
  private msgSeq = 0;
  private readonly subscriptions = new Subscription();

  constructor(
    private sanitizer: DomSanitizer,
    private newsApi: NewsApi,
    private zone: NgZone,
    private i18n: I18nService,
    private preferences: NewsPredictionSettings,
    private aiGate: AiGateService,
  ) {
    this.subscriptions.add(preferences.changed.subscribe(() => {
      for (const session of this.sessions.values()) {
        this.dismissPrediction(session);
        this.changed.next(session);
      }
    }));
    this.subscriptions.add(aiGate.config$.subscribe(config => {
      if (!config) return;
      for (const session of this.sessions.values()) {
        if (session.prediction && (!config.enabled ||
            session.threadId?.startsWith('custom-') !== (config.provider === 'custom'))) {
          this.dismissPrediction(session);
          this.changed.next(session);
        }
      }
    }));
  }

  connect(): Promise<UnlistenFn> {
    return this.listener ??= listen<CodexNewsStreamEvent>('CODEX_NEWS_EVENT', ({ payload }) => {
      if (payload) this.zone.run(() => this.receive(payload));
    }).catch(error => {
      this.listener = undefined;
      throw error;
    });
  }

  ngOnDestroy(): void {
    this.subscriptions.unsubscribe();
    for (const session of this.sessions.values()) this.closeThread(session);
    void this.listener?.then(unlisten => unlisten()).catch(() => {});
    this.changed.complete();
  }

  sessionFor(articleId: string): ArticleCodexSession {
    const cached = this.sessions.get(articleId);
    if (cached) return cached;
    if (this.sessions.size >= 24) {
      const oldest = Array.from(this.sessions.values()).find(s => !s.turn);
      if (oldest) {
        this.closeThread(oldest);
        this.sessions.delete(oldest.articleId);
      }
    }
    const session: ArticleCodexSession = {
      articleId, threadId: null, persistHistory: false, prediction: null, turn: null,
      draft: '', excerpt: '', images: [], imageError: '', messages: [],
    };
    this.sessions.set(articleId, session);
    return session;
  }

  async addImages(session: ArticleCodexSession, sources: NewsImageSource[]): Promise<void> {
    this.dismissPrediction(session);
    const accepted = sources.slice(0, MAX_NEWS_IMAGES - session.images.length);
    session.imageError = accepted.length < sources.length ? 'news.companion.imageLimit' : '';
    // Reserve the slots before decoding so separate drops keep their original order.
    const slots = accepted.map(() => ({ preview: '', dataUrl: '' }));
    session.images.push(...slots);
    this.changed.next(session);
    for (const [index, slot] of slots.entries()) {
      if (!session.images.includes(slot)) continue;
      try {
        const prepared = await prepareNewsImage(accepted[index], this.newsApi);
        if (!session.images.includes(slot)) continue;
        Object.assign(slot, prepared);
      } catch (error) {
        if (!session.images.includes(slot)) continue;
        session.images.splice(session.images.indexOf(slot), 1);
        session.imageError = error instanceof ImageTooLarge
          ? 'news.companion.imageTooLarge' : 'news.companion.imageReadFailed';
      }
      this.changed.next(session);
    }
  }

  private get useNativeSampling(): boolean {
    return this.preferences.mode === 'native' && this.aiGate.config$.value?.provider === 'codex';
  }

  async send(session: ArticleCodexSession, article: CodexNewsArticleContext, question: string, model: string | null): Promise<void> {
    if (session.turn || session.images.some(image => !image.dataUrl)) return;
    this.dismissPrediction(session);
    // Switching between ephemeral and isolated native threads needs a new source.
    if (session.threadId && session.persistHistory !== this.useNativeSampling) this.closeThread(session);
    const excerpt = session.excerpt;
    const images = session.images;
    const message = excerpt ? `报道选段\n> ${excerpt.replace(/\n/g, '\n> ')}\n\n${question}` : question;
    session.excerpt = '';
    session.images = [];
    session.imageError = '';
    const answer: CodexChatMessage = { id: `a-${++this.msgSeq}`, role: 'assistant', text: '' };
    const user: CodexChatMessage = {
      id: `u-${++this.msgSeq}`, role: 'user', text: question, excerpt,
      imagePreviews: images.map(image => image.preview),
    };
    session.messages.push(user, answer);
    const turn: ReadingTurn = {
      id: null, answer, user, images, activity: this.i18n.t('news.companion.reading'), parts: new Map(), earlyEvents: [],
    };
    session.turn = turn;
    this.changed.next(session);

    try {
      // 本地服务重启后，过期的会话仅重建一次。
      for (let attempt = 0; attempt < 2; attempt++) {
        if (!session.threadId) {
          let persist = this.useNativeSampling;
          let started = await CodexNewsApi.startThread(article, model, persist);
          // Settings can change while the CLI starts. Never send the question or
          // its attachments to a saved thread after the user has opted out.
          if (persist && !this.useNativeSampling && session.turn === turn) {
            void CodexNewsApi.closeThread(started.thread_id).catch(() => {});
            persist = false;
            started = await CodexNewsApi.startThread(article, model, false);
          }
          if (session.turn !== turn) {
            void CodexNewsApi.closeThread(started.thread_id).catch(() => {});
            return;
          }
          session.threadId = started.thread_id;
          session.persistHistory = persist && !started.thread_id.startsWith('custom-');
          user.startsNewContext = session.messages.length > 2;
          this.byThread.set(started.thread_id, session);
        }
        const threadId = session.threadId;
        try {
          const started = await CodexNewsApi.sendTurn(threadId, message, model, null, images.map(image => image.dataUrl));
          if (session.turn !== turn) {
            // 在 turn/start 应答前用户已经点了停止。
            void CodexNewsApi.interrupt(threadId, started.turn_id).catch(() => {});
            return;
          }
          turn.id = started.turn_id;
          for (const event of turn.earlyEvents.splice(0)) this.receive(event);
          return;
        } catch (err) {
          if (session.turn !== turn) return;
          if (attempt || !/not found|unknown thread|disconnected|session has expired|断开|斷開|退出|已失效/i.test(String(err))) throw err;
          this.closeThread(session);
          turn.earlyEvents.length = 0;
          turn.activity = this.i18n.t('news.companion.reconnecting');
          this.changed.next(session);
        }
      }
    } catch (err) {
      if (session.turn === turn) this.finish(session, 'failed', String(err || this.i18n.t('news.companion.sendFailed')));
    }
  }

  stop(session: ArticleCodexSession): void {
    const turn = session.turn;
    if (!turn) return;
    if (session.threadId && turn.id) {
      void CodexNewsApi.interrupt(session.threadId, turn.id).catch(() => {});
    }
    this.finish(session, 'interrupted');
  }

  reset(session: ArticleCodexSession): void {
    this.stop(session);
    this.closeThread(session);
    session.draft = '';
    session.excerpt = '';
    session.images = [];
    session.imageError = '';
    session.messages = [];
    this.changed.next(session);
  }

  private closeThread(session: ArticleCodexSession): void {
    this.dismissPrediction(session);
    if (!session.threadId) return;
    this.byThread.delete(session.threadId);
    void CodexNewsApi.closeThread(session.threadId).catch(() => {});
    session.threadId = null;
    session.persistHistory = false;
  }

  private receive(event: CodexNewsStreamEvent): void {
    const session = this.byThread.get(event.thread_id);
    if (!session) return;
    if (event.kind === 'thread_closed') {
      this.dismissPrediction(session);
      this.byThread.delete(event.thread_id);
      session.threadId = null;
      session.persistHistory = false;
      if (session.turn) this.finish(session, 'failed', this.i18n.t('news.companion.disconnected'));
      else this.changed.next(session);
      return;
    }
    const turn = session.turn;
    if (!turn) return;
    // 事件和 turn/start 回执走不同 IPC 通道。按回执的轮次重放，避免旧的完成事件收掉新一轮。
    if (!turn.id) {
      turn.earlyEvents.push(event);
      return;
    }
    if (event.turn_id && event.turn_id !== turn.id) return;
    const { answer } = turn;
    switch (event.kind) {
      case 'activity':
        if (event.text) turn.activity = this.serviceMessage(event.text);
        break;
      case 'reasoning_delta':
        answer.reasoning = (answer.reasoning || '') + (event.text || '');
        turn.activity = this.i18n.t('news.companion.thinking');
        break;
      case 'delta':
      case 'item_done': {
        // 一轮可以先有进度说明、再有正式答复。完整快照只覆盖同一条消息的增量。
        const done = event.kind === 'item_done';
        turn.activity = done
          ? this.i18n.t('news.companion.organizing')
          : this.i18n.t('news.companion.writing');
        if (event.text) {
          const id = event.item_id || '';
          const previous = turn.parts.get(id) || '';
          turn.parts.set(id, done ? event.text : previous + event.text);
          const text = Array.from(turn.parts.values()).join('\n\n');
          if (text !== answer.text) this.setText(answer, text);
        }
        break;
      }
      case 'turn_completed':
        this.finish(session, event.status, event.error);
        return;
      case 'error':
        this.finish(session, 'failed', event.error);
        return;
      default:
        return;
    }
    this.changed.next(session);
  }

  private finish(session: ArticleCodexSession, status: string | null, error?: string | null): void {
    if (!session.turn) return;
    const { id, answer, user, images } = session.turn;
    session.turn = null;
    if (status === 'interrupted') {
      if (!answer.text) this.setText(answer, this.i18n.t('news.companion.stopped'));
    } else if (error || status === 'failed' || !answer.text) {
      answer.error = this.serviceMessage(error || this.i18n.t('news.companion.failedFallback'));
      if (images.length && !session.images.length && !session.draft && !session.excerpt) {
        session.images = images;
        session.draft = user.text;
        session.excerpt = user.excerpt || '';
      }
    } else if (id && status === 'completed' && answer.text.trim() && session.threadId) {
      void this.predict(session, session.threadId, id);
    }
    this.changed.next(session);
  }

  dismissPrediction(session: ArticleCodexSession): void {
    const pending = session.prediction;
    session.prediction = null;
    if (pending && !pending.text) {
      void CodexNewsApi.cancelPrediction(pending.threadId, pending.turnId).catch(() => {});
    }
  }

  private async predict(session: ArticleCodexSession, threadId: string, turnId: string): Promise<void> {
    const config = this.aiGate.config$.value;
    if (this.preferences.mode === 'off' || !config?.enabled || !config.configured ||
        threadId.startsWith('custom-') !== (config.provider === 'custom') ||
        session.persistHistory !== this.useNativeSampling ||
        session.draft || session.excerpt || session.images.length) return;
    const pending = { threadId, turnId, text: '' };
    session.prediction = pending;
    const text = await CodexNewsApi.predict(threadId, turnId).catch(() => null);
    // A result belongs to this exact request, even if the reader has since cleared their draft.
    if (session.prediction !== pending || session.threadId !== threadId || session.turn) return;
    if (typeof text !== 'string' || !text.trim() || session.draft || session.excerpt || session.images.length) {
      session.prediction = null;
      return;
    }
    pending.text = text.trim();
    this.changed.next(session);
  }

  private setText(answer: CodexChatMessage, text: string): void {
    answer.text = text;
    answer.html = this.sanitizer.bypassSecurityTrustHtml(renderSafeNewsMarkdown(text));
  }

  private serviceMessage(message: string): string {
    return message.replace(/codex(?:[ -]+(?:app-server|harness|cli))?/gi, this.i18n.t('news.companion.serviceName'));
  }
}
