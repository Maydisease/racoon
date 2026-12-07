import {Injectable} from '@angular/core';
import {invoke} from '@tauri-apps/api/tauri';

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

export const BOOKMARK_COLOR_OPTIONS: { key: BookmarkColorKey; label: string; hex: string }[] = [
  {key: 'sky', label: '天青', hex: '#38BDF8'},
  {key: 'violet', label: '薰衣草', hex: '#A78BFA'},
  {key: 'emerald', label: '薄荷', hex: '#34D399'},
  {key: 'orange', label: '暖橙', hex: '#F39A56'},
  {key: 'rose', label: '珊瑚粉', hex: '#F2849E'},
  {key: 'amber', label: '琥珀金', hex: '#ECC468'},
  {key: 'cyan', label: '冰川青', hex: '#22D3EE'},
  {key: 'slate', label: '岩灰', hex: '#94A3B8'},
];

export const BOOKMARK_ICON_OPTIONS: { key: BookmarkIconKey; label: string }[] = [
  {key: 'inbox', label: '收件箱'},
  {key: 'bolt', label: '高频'},
  {key: 'code', label: '开发'},
  {key: 'spark', label: '灵感'},
  {key: 'bookmark', label: '书签'},
  {key: 'star', label: '精选'},
  {key: 'globe', label: '网页'},
  {key: 'book', label: '阅读'},
  {key: 'tool', label: '工具'},
  {key: 'palette', label: '设计'},
  {key: 'folder', label: '合集'},
  {key: 'heart', label: '收藏'},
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
}
