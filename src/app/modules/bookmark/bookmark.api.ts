import {Injectable} from '@angular/core';
import {invoke} from '@tauri-apps/api/tauri';
import {i18nT, TranslationKey} from '../../share/i18n';

export type BookmarkColorKey =
  | 'sky'
  | 'violet'
  | 'emerald'
  | 'orange'
  | 'rose'
  | 'amber'
  | 'cyan'
  | 'slate';

export type BookmarkIconKey =
  | 'inbox'
  | 'bolt'
  | 'code'
  | 'spark'
  | 'bookmark'
  | 'star'
  | 'globe'
  | 'book'
  | 'tool'
  | 'palette'
  | 'folder'
  | 'heart';

export interface BookmarkSpace {
  id: string;
  name: string;
  color: string;
  sortOrder: number;
  createdAt: number;
  updatedAt: number;
}

export interface BookmarkCategory {
  id: string;
  spaceId: string;
  name: string;
  color: BookmarkColorKey | string;
  icon: BookmarkIconKey | string;
  collapsed: boolean;
  pinned: boolean;
  isInbox: boolean;
  sortOrder: number;
  source: string;
  sourceKey: string;
  createdAt: number;
  updatedAt: number;
}

export interface BookmarkItem {
  id: string;
  categoryId: string;
  url: string;
  normalizedUrl: string;
  title: string;
  description: string;
  note: string;
  favicon: string;
  pinned: boolean;
  sortOrder: number;
  visitCount: number;
  lastVisitedAt: number;
  source: string;
  sourceKey: string;
  createdAt: number;
  updatedAt: number;
}

export interface BookmarkBoard {
  spaces: BookmarkSpace[];
  categories: BookmarkCategory[];
  items: BookmarkItem[];
}

export interface BookmarkFetchedMeta {
  title: string;
  description: string;
  favicon: string;
  finalUrl: string;
}

export interface ChromeProfileInfo {
  profileDir: string;
  displayName: string;
  email: string;
  bookmarkCount: number;
  bookmarksPath: string;
}

export interface BookmarkImportReport {
  addedCategories: number;
  updatedCategories: number;
  addedItems: number;
  updatedItems: number;
  skippedItems: number;
}

export interface FaviconQueueStartResult {
  started: boolean;
  alreadyRunning: boolean;
  totalOrigins: number;
  propagatedItems: number;
}

export interface FaviconBatchEvent {
  itemIds: string[];
  favicon: string;
  doneOrigins: number;
  totalOrigins: number;
}

export interface FaviconDoneEvent {
  updatedItems: number;
  totalOrigins: number;
}

export interface BookmarkImportEngineInfo {
  enabled: boolean;
  configured: boolean;
  provider: string;
  isCodex: boolean;
  isLocal: boolean;
  hostLabel: string;
  model: string;
}

export interface BookmarkDraftItem {
  title: string;
  url: string;
  description: string;
  note: string;
  category: string;
}

export interface BookmarkDraft {
  id: string;
  item: BookmarkDraftItem;
  sourceStart: number;
}

export interface BookmarkReviewRange {
  id: number;
  start: number;
  end: number;
}

export interface BookmarkImportBatch {
  revision: number;
  scannedBytes: number;
  totalBytes: number;
  done: boolean;
  drafts: BookmarkDraft[];
  reviews: BookmarkReviewRange[];
}

export interface BookmarkColorOption {
  key: BookmarkColorKey;
  labelKey: TranslationKey;
  readonly label: string;
  hex: string;
}

export interface BookmarkIconOption {
  key: BookmarkIconKey;
  labelKey: TranslationKey;
  readonly label: string;
}

function makeColorOption(key: BookmarkColorKey, labelKey: TranslationKey, hex: string): BookmarkColorOption {
  return {
    key,
    labelKey,
    hex,
    get label(): string {
      return i18nT(labelKey);
    },
  };
}

function makeIconOption(key: BookmarkIconKey, labelKey: TranslationKey): BookmarkIconOption {
  return {
    key,
    labelKey,
    get label(): string {
      return i18nT(labelKey);
    },
  };
}

export const BOOKMARK_COLOR_OPTIONS: BookmarkColorOption[] = [
  makeColorOption('sky', 'bookmark.color.sky', '#38BDF8'),
  makeColorOption('violet', 'bookmark.color.violet', '#A78BFA'),
  makeColorOption('emerald', 'bookmark.color.emerald', '#34D399'),
  makeColorOption('orange', 'bookmark.color.orange', '#F39A56'),
  makeColorOption('rose', 'bookmark.color.rose', '#F2849E'),
  makeColorOption('amber', 'bookmark.color.amber', '#ECC468'),
  makeColorOption('cyan', 'bookmark.color.cyan', '#22D3EE'),
  makeColorOption('slate', 'bookmark.color.slate', '#94A3B8'),
];

export const BOOKMARK_ICON_OPTIONS: BookmarkIconOption[] = [
  makeIconOption('inbox', 'bookmark.icon.inbox'),
  makeIconOption('bolt', 'bookmark.icon.bolt'),
  makeIconOption('code', 'bookmark.icon.code'),
  makeIconOption('spark', 'bookmark.icon.spark'),
  makeIconOption('bookmark', 'bookmark.icon.bookmark'),
  makeIconOption('star', 'bookmark.icon.star'),
  makeIconOption('globe', 'bookmark.icon.globe'),
  makeIconOption('book', 'bookmark.icon.book'),
  makeIconOption('tool', 'bookmark.icon.tool'),
  makeIconOption('palette', 'bookmark.icon.palette'),
  makeIconOption('folder', 'bookmark.icon.folder'),
  makeIconOption('heart', 'bookmark.icon.heart'),
];

@Injectable({providedIn: 'root'})
export class BookmarkApi {
  getBoard(): Promise<BookmarkBoard> {
    return invoke<BookmarkBoard>('bookmark_get_board');
  }

  createSpace(name: string, color?: string): Promise<BookmarkSpace> {
    return invoke<BookmarkSpace>('bookmark_create_space', {name, color: color ?? null});
  }

  updateSpace(id: string, name: string, color?: string): Promise<BookmarkSpace> {
    return invoke<BookmarkSpace>('bookmark_update_space', {id, name, color: color ?? null});
  }

  deleteSpace(id: string): Promise<void> {
    return invoke<void>('bookmark_delete_space', {id});
  }

  createCategory(
    name: string,
    color: string,
    icon: string,
    spaceId?: string,
  ): Promise<BookmarkCategory> {
    return invoke<BookmarkCategory>('bookmark_create_category', {
      name,
      color,
      icon,
      space_id: spaceId ?? '',
    });
  }

  updateCategory(params: {
    id: string;
    name?: string;
    color?: string;
    icon?: string;
    spaceId?: string;
    pinned?: boolean;
    collapsed?: boolean;
  }): Promise<BookmarkCategory> {
    return invoke<BookmarkCategory>('bookmark_update_category', {
      id: params.id,
      name: params.name ?? null,
      color: params.color ?? null,
      icon: params.icon ?? null,
      space_id: params.spaceId !== undefined ? params.spaceId : null,
      pinned: params.pinned !== undefined ? params.pinned : null,
      collapsed: params.collapsed !== undefined ? params.collapsed : null,
    });
  }

  deleteCategory(id: string, moveToCategoryId?: string): Promise<void> {
    return invoke<void>('bookmark_delete_category', {
      id,
      move_to_category_id: moveToCategoryId ?? null,
    });
  }

  reorderCategories(orderedIds: string[]): Promise<void> {
    return invoke<void>('bookmark_reorder_categories', {ordered_ids: orderedIds});
  }

  createItem(params: {
    categoryId: string;
    url: string;
    title?: string;
    description?: string;
    note?: string;
    favicon?: string;
  }): Promise<BookmarkItem> {
    return invoke<BookmarkItem>('bookmark_create_item', {
      category_id: params.categoryId,
      url: params.url,
      title: params.title ?? null,
      description: params.description ?? null,
      note: params.note ?? null,
      favicon: params.favicon ?? null,
    });
  }

  updateItem(params: {
    id: string;
    categoryId?: string;
    url?: string;
    title?: string;
    description?: string;
    note?: string;
    favicon?: string;
    pinned?: boolean;
  }): Promise<BookmarkItem> {
    return invoke<BookmarkItem>('bookmark_update_item', {
      id: params.id,
      category_id: params.categoryId ?? null,
      url: params.url ?? null,
      title: params.title ?? null,
      description: params.description ?? null,
      note: params.note ?? null,
      favicon: params.favicon ?? null,
      pinned: params.pinned !== undefined ? params.pinned : null,
    });
  }

  deleteItem(id: string): Promise<void> {
    return invoke<void>('bookmark_delete_item', {id});
  }

  moveItem(id: string, targetCategoryId: string, targetIndex: number): Promise<void> {
    return invoke<void>('bookmark_move_item', {
      id,
      target_category_id: targetCategoryId,
      target_index: targetIndex,
    });
  }

  recordVisit(id: string): Promise<BookmarkItem> {
    return invoke<BookmarkItem>('bookmark_record_visit', {id});
  }

  fetchMeta(url: string): Promise<BookmarkFetchedMeta> {
    return invoke<BookmarkFetchedMeta>('bookmark_fetch_meta', {url});
  }

  refreshItemMeta(id: string, url: string, overwriteTitle = false): Promise<BookmarkItem> {
    return invoke<BookmarkItem>('bookmark_refresh_item_meta', {
      id,
      url,
      overwrite_title: overwriteTitle,
    });
  }

  listChromeProfiles(): Promise<ChromeProfileInfo[]> {
    return invoke<ChromeProfileInfo[]>('bookmark_list_chrome_profiles');
  }

  syncChromeProfile(profileDir: string, spaceId?: string): Promise<BookmarkImportReport> {
    return invoke<BookmarkImportReport>('bookmark_sync_chrome_profile', {
      profile_dir: profileDir,
      space_id: spaceId ?? '',
    });
  }

  importHtml(html: string, spaceId?: string): Promise<BookmarkImportReport> {
    return invoke<BookmarkImportReport>('bookmark_import_html', {
      html,
      space_id: spaceId ?? '',
    });
  }

  exportHtml(): Promise<string> {
    return invoke<string>('bookmark_export_html');
  }

  startFaviconQueue(forceRetry = false): Promise<FaviconQueueStartResult> {
    return invoke<FaviconQueueStartResult>('bookmark_start_favicon_queue', {
      force_retry: forceRetry,
    });
  }

  getTextImportEngineInfo(): Promise<BookmarkImportEngineInfo> {
    return invoke<BookmarkImportEngineInfo>('bookmark_text_import_engine_info');
  }

  startTextImport(jobId: string, text: string, categories: string[]): Promise<void> {
    return invoke<void>('bookmark_text_import_start', {
      job_id: jobId,
      text,
      categories,
    });
  }

  advanceTextImport(
    jobId: string,
    revision: number,
    reviewId: number | null = null,
  ): Promise<BookmarkImportBatch> {
    return invoke<BookmarkImportBatch>('bookmark_text_import_advance', {
      job_id: jobId,
      revision,
      review_id: reviewId,
    });
  }

  cancelTextImport(jobId: string): Promise<void> {
    return invoke<void>('bookmark_text_import_cancel', {
      job_id: jobId,
    });
  }
}
