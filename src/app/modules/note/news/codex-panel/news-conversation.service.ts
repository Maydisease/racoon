import { Injectable, NgZone, OnDestroy } from '@angular/core';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { listen, UnlistenFn } from '@tauri-apps/api/event';
import { Subject } from 'rxjs';
import { renderSafeNewsMarkdown } from '../news-markdown.util';
import { CodexNewsApi, CodexNewsArticleContext, CodexNewsStreamEvent } from './codex-news.api';
import { I18nService } from '../../../../share/i18n';

export interface CodexChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  excerpt?: string;
  html?: SafeHtml;
  reasoning?: string;
  reasoningOpen?: boolean;
  error?: string;
}

interface ReadingTurn {
  id: string | null;
  answer: CodexChatMessage;
  activity: string;
  parts: Map<string, string>;
  earlyEvents: CodexNewsStreamEvent[];
}

export interface ArticleCodexSession {
  articleId: string;
  threadId: string | null;
  turn: ReadingTurn | null;
  draft: string;
  excerpt: string;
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

  constructor(
    private sanitizer: DomSanitizer,
    private zone: NgZone,
    private i18n: I18nService,
  ) {}

  connect(): Promise<UnlistenFn> {
    return this.listener ??= listen<CodexNewsStreamEvent>('CODEX_NEWS_EVENT', ({ payload }) => {
      if (payload) this.zone.run(() => this.receive(payload));
    }).catch(error => {
      this.listener = undefined;
      throw error;
    });
  }

  ngOnDestroy(): void {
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
    const session = { articleId, threadId: null, turn: null, draft: '', excerpt: '', messages: [] };
    this.sessions.set(articleId, session);
    return session;
  }

  async send(session: ArticleCodexSession, article: CodexNewsArticleContext, question: string, model: string | null): Promise<void> {
    if (session.turn) return;
    const excerpt = session.excerpt;
    const message = excerpt ? `报道选段\n> ${excerpt.replace(/\n/g, '\n> ')}\n\n${question}` : question;
    session.excerpt = '';
    const answer: CodexChatMessage = { id: `a-${++this.msgSeq}`, role: 'assistant', text: '' };
    session.messages.push({ id: `u-${++this.msgSeq}`, role: 'user', text: question, excerpt }, answer);
    const turn: ReadingTurn = {
      id: null, answer, activity: this.i18n.t('news.companion.reading'), parts: new Map(), earlyEvents: [],
    };
    session.turn = turn;
    this.changed.next(session);

    try {
      // 本地服务重启后，过期的临时会话仅重建一次。
      for (let attempt = 0; attempt < 2; attempt++) {
        if (!session.threadId) {
          const started = await CodexNewsApi.startThread(article, model);
          if (session.turn !== turn) {
            void CodexNewsApi.closeThread(started.thread_id).catch(() => {});
            return;
          }
          session.threadId = started.thread_id;
          this.byThread.set(started.thread_id, session);
        }
        const threadId = session.threadId;
        try {
          const started = await CodexNewsApi.sendTurn(threadId, message, model, null);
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
          if (attempt || !/not found|unknown thread|disconnected|断开|退出/i.test(String(err))) throw err;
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
    session.messages = [];
    this.changed.next(session);
  }

  private closeThread(session: ArticleCodexSession): void {
    if (!session.threadId) return;
    this.byThread.delete(session.threadId);
    void CodexNewsApi.closeThread(session.threadId).catch(() => {});
    session.threadId = null;
  }

  private receive(event: CodexNewsStreamEvent): void {
    const session = this.byThread.get(event.thread_id);
    if (!session) return;
    if (event.kind === 'thread_closed') {
      this.byThread.delete(event.thread_id);
      session.threadId = null;
      this.finish(session, 'failed', this.i18n.t('news.companion.disconnected'));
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
    const { answer } = session.turn;
    session.turn = null;
    if (status === 'interrupted') {
      if (!answer.text) this.setText(answer, this.i18n.t('news.companion.stopped'));
    } else if (error || status === 'failed' || !answer.text) {
      answer.error = this.serviceMessage(error || this.i18n.t('news.companion.failedFallback'));
    }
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
