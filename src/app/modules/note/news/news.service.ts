import { Injectable } from '@angular/core';
import { Router } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import { db, NoteItem } from '../../../share/services/db.service';
import { HashUtil } from '../../../share/utils/hash.util';
import { AsyncNoteToMainThreadService } from '../../../share/services/asyncNoteToMainThread.service';
import { ListBarService } from '../listBar/listBar.service';
import { NoteIndexCollabService } from '../shared/note-index-collab.service';
import { getIntlLocale, I18nService } from '../../../share/i18n';
import {
  LocalNewsItem,
  NewsApi,
  NewsConnectionStatus,
  NewsSyncResult,
} from './news.api';

@Injectable({ providedIn: 'root' })
export class NewsService {
  readonly items$ = new BehaviorSubject<LocalNewsItem[]>([]);
  readonly allTags$ = new BehaviorSubject<string[]>([]);
  readonly totalCount$ = new BehaviorSubject<number>(0);
  readonly unreadCount$ = new BehaviorSubject<number>(0);
  readonly connection$ = new BehaviorSubject<NewsConnectionStatus | null>(null);
  readonly syncing$ = new BehaviorSubject<boolean>(false);
  readonly lastError$ = new BehaviorSubject<string>('');
  readonly lastSyncSummary$ = new BehaviorSubject<string>('');

  selectedTag: string | null = null;
  unreadOnly = false;
  private lastAutoSyncAt = 0;

  constructor(
    private api: NewsApi,
    private router: Router,
    private asyncNoteToMainThread: AsyncNoteToMainThreadService,
    private listBarService: ListBarService,
    private noteIndexCollab: NoteIndexCollabService,
    private i18n: I18nService,
  ) {}

  getCoverUrl(item: LocalNewsItem): string | null {
    return this.api.getCoverAssetUrl(item);
  }

  private computeItemsFingerprint(items: ReadonlyArray<LocalNewsItem>): string {
    let out = String(items.length);
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      out += `|${it.id}:${it.seq}:${it.is_read ? 1 : 0}:${it.is_saved_note ? 1 : 0}:${it.cover_status || ''}:${it.cover_local_key || ''}:${it.content_md?.length || 0}`;
    }
    return out;
  }

  async refreshConnectionStatus(): Promise<NewsConnectionStatus | null> {
    try {
      const st = await this.api.getConnectionStatus();
      const prev = this.connection$.value;
      if (!prev || JSON.stringify(prev) !== JSON.stringify(st)) {
        this.connection$.next(st);
      }
      return st;
    } catch {
      return null;
    }
  }

  async loadLocal(): Promise<void> {
    try {
      const res = await this.api.listLocal({
        tag: this.selectedTag,
        unreadOnly: this.unreadOnly,
        limit: 120,
        offset: 0,
      });
      const nextItems = res.items || [];
      const nextTotal = res.total_count || 0;
      const nextUnread = res.unread_count || 0;
      const nextTags = res.all_tags || [];

      if (
        this.computeItemsFingerprint(this.items$.value) !==
        this.computeItemsFingerprint(nextItems)
      ) {
        this.items$.next(nextItems);
      }
      if (this.totalCount$.value !== nextTotal) {
        this.totalCount$.next(nextTotal);
      }
      if (this.unreadCount$.value !== nextUnread) {
        this.unreadCount$.next(nextUnread);
      }
      const prevTags = this.allTags$.value;
      if (
        prevTags.length !== nextTags.length ||
        prevTags.some((t, idx) => t !== nextTags[idx])
      ) {
        this.allTags$.next(nextTags);
      }
    } catch (e: any) {
      this.lastError$.next(String(e?.message || e || this.i18n.t('news.sync.loadLocalErr')));
    }
  }

  async enterDesk(): Promise<void> {
    const [st] = await Promise.all([this.refreshConnectionStatus(), this.loadLocal()]);
    // Auto-sync at most once every 3 minutes when entering the newspaper desk
    const now = Date.now();
    if (st?.configured && now - this.lastAutoSyncAt > 3 * 60 * 1000) {
      this.lastAutoSyncAt = now;
      void this.syncNow(true);
    }
  }

  async syncNow(silent = false): Promise<NewsSyncResult | null> {
    if (this.syncing$.value) return null;
    this.syncing$.next(true);
    if (!silent) {
      this.lastError$.next('');
      this.lastSyncSummary$.next('');
    }
    try {
      const res = await this.api.syncNow();
      await Promise.all([this.loadLocal(), this.refreshConnectionStatus()]);
      if (!silent) {
        if (res.inserted_count > 0) {
          this.lastSyncSummary$.next(
            res.covers_cached > 0
              ? this.i18n.t('news.sync.pulledWithCovers', { count: res.inserted_count, covers: res.covers_cached })
              : this.i18n.t('news.sync.pulled', { count: res.inserted_count }),
          );
        } else {
          this.lastSyncSummary$.next(this.i18n.t('news.sync.upToDate'));
        }
      }
      this.lastError$.next('');
      return res;
    } catch (e: any) {
      const msg = String(e?.message || e || this.i18n.t('news.sync.failed'));
      if (!silent || this.items$.value.length === 0) {
        this.lastError$.next(msg);
      }
      return null;
    } finally {
      this.syncing$.next(false);
    }
  }

  async setFilter(tag: string | null, unreadOnly: boolean): Promise<void> {
    this.selectedTag = tag;
    this.unreadOnly = unreadOnly;
    await this.loadLocal();
  }

  async markRead(item: LocalNewsItem, isRead = true): Promise<void> {
    if (item.is_read === isRead) return;
    await this.api.markRead(item.id, isRead);
    const next = this.items$.value.map((x) => (x.id === item.id ? { ...x, is_read: isRead } : x));
    this.items$.next(next);
    const delta = isRead ? -1 : 1;
    this.unreadCount$.next(Math.max(0, this.unreadCount$.value + delta));
  }

  async markAllRead(): Promise<void> {
    await this.api.markAllRead();
    await this.loadLocal();
  }

  async dislikeItem(item: LocalNewsItem, reason: string): Promise<void> {
    await this.api.dislikeItem(item.id, reason);
    const next = this.items$.value.filter((x) => x.id !== item.id);
    this.items$.next(next);
    this.totalCount$.next(Math.max(0, this.totalCount$.value - 1));
    if (!item.is_read) {
      this.unreadCount$.next(Math.max(0, this.unreadCount$.value - 1));
    }
  }

  /**
   * Saves a news item as a permanent local Racoon note, including its locally cached cover image.
   * Strictly obeys NoteSwitchGuard invariants (zero `db.getAll('file')` scans).
   */
  async saveAsNote(item: LocalNewsItem, navigateToNote = false): Promise<number | null> {
    const now = Date.now();
    let coverMdLine = '';

    if (item.cover_status === 'ready' && item.cover_local_key) {
      try {
        const cover = await this.api.readCoverBase64(item.cover_local_key);
        if (cover && cover.data_b64) {
          const binStr = atob(cover.data_b64);
          const bytes = new Uint8Array(binStr.length);
          for (let i = 0; i < binStr.length; i++) {
            bytes[i] = binStr.charCodeAt(i);
          }
          const fileName = `news-cover-${item.id}.${cover.ext}`;
          const file = new File([bytes], fileName, { type: cover.mime, lastModified: now });
          const fileHash = HashUtil.get(cover.data_b64);
          const existing = await db.getFilesByHashes(new Set([fileHash]));
          if (!existing || existing.length === 0) {
            await new Promise<void>((resolve) => {
              db.add(
                'file',
                {
                  name: fileName,
                  data: file,
                  createDate: now,
                  updateDate: now,
                  hash: fileHash,
                },
                () => resolve(),
              );
            });
          }
          coverMdLine = `![${item.title}](${fileHash})\n\n`;
        }
      } catch {
        // Cover import is best-effort; never block saving the text note
      }
    }

    const metaParts: string[] = [];
    if (item.source) metaParts.push(this.i18n.t('news.noteExport.source', { source: item.source }));
    if (item.published_at) {
      metaParts.push(this.i18n.t('news.noteExport.time', { time: new Date(item.published_at).toLocaleString(getIntlLocale()) }));
    }
    if (item.tags?.length) metaParts.push(this.i18n.t('news.noteExport.tags', { tags: item.tags.join(' / ') }));
    if (item.url) metaParts.push(this.i18n.t('news.noteExport.url', { url: item.url }));

    const headerQuote = metaParts.length > 0 ? `> ${metaParts.join(' · ')}\n\n` : '';
    const descBlock = item.desc ? `${this.i18n.t('news.noteExport.summary', { desc: item.desc })}\n\n---\n\n` : '';
    const fullContent = `${coverMdLine}${headerQuote}${descBlock}${item.content_md || ''}`;

    const created = await new Promise<NoteItem | undefined>((resolve) => {
      db.add(
        'note',
        {
          title: item.title,
          content: fullContent,
          createDate: now,
          updateDate: now,
          contentHash: HashUtil.get(fullContent),
          hash: HashUtil.create(),
        },
        (resp) => resolve(resp),
      );
    });

    if (created) {
      this.asyncNoteToMainThread.add(created);
      this.noteIndexCollab.publishUpsert(created, true);
      await this.api.markSavedNote(item.id);
      const next = this.items$.value.map((x) =>
        x.id === item.id ? { ...x, is_saved_note: true, is_read: true } : x,
      );
      this.items$.next(next);
      await this.listBarService.getNoteList();
      if (navigateToNote && created.id) {
        void this.router.navigate(['/note', created.id], {
          queryParams: { isContentPreview: 1 },
        });
      }
      return created.id ?? null;
    }
    return null;
  }
}
