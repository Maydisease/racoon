import {computed, inject, Injectable, signal} from '@angular/core';
import {environment} from '../../../environments/environment';
import {ThemeService} from '../theme/theme.service';
import {i18nT, TranslationKey} from '../i18n';

export type MainModuleId = 'note' | 'whiteboard' | 'bookmark' | 'transform' | 'vault' | 'com';

export interface MainModuleNavItem {
  id: MainModuleId;
  route: string;
  labelKey: TranslationKey;
  readonly label: string;
  toneClass: string;
  domId?: string;
  devOnly?: boolean;
}

const STORAGE_KEY = 'racoon_module_nav_order_v1';

function createNavItem(
  item: Omit<MainModuleNavItem, 'label'>,
): MainModuleNavItem {
  return {
    ...item,
    get label(): string {
      return i18nT(item.labelKey);
    },
  };
}

const ALL_MODULES: readonly MainModuleNavItem[] = [
  createNavItem({id: 'note', route: 'note', labelKey: 'nav.note', toneClass: 'tone-note', domId: 'window-menu-note'}),
  createNavItem({id: 'whiteboard', route: 'whiteboard', labelKey: 'nav.whiteboard', toneClass: 'tone-whiteboard'}),
  createNavItem({id: 'bookmark', route: 'bookmark', labelKey: 'nav.bookmark', toneClass: 'tone-bookmark'}),
  createNavItem({id: 'transform', route: 'transform', labelKey: 'nav.transform', toneClass: 'tone-transform'}),
  createNavItem({id: 'com', route: 'com', labelKey: 'nav.com', toneClass: 'tone-com', devOnly: true}),
  createNavItem({id: 'vault', route: 'vault', labelKey: 'nav.vault', toneClass: 'tone-vault'}),
];

const MODULE_MAP = new Map<MainModuleId, MainModuleNavItem>(
  ALL_MODULES.map((m) => [m.id, m]),
);

function getAvailableCatalog(): MainModuleNavItem[] {
  return ALL_MODULES.filter((m) => !m.devOnly || !environment.production);
}

function readStoredOrderIds(): MainModuleId[] {
  const catalog = getAvailableCatalog();
  const allowed = new Set<MainModuleId>(catalog.map((m) => m.id));
  const result: MainModuleId[] = [];
  const seen = new Set<MainModuleId>();

  if (typeof localStorage !== 'undefined') {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          for (const item of parsed) {
            if (typeof item === 'string' && allowed.has(item as MainModuleId) && !seen.has(item as MainModuleId)) {
              const id = item as MainModuleId;
              seen.add(id);
              result.push(id);
            }
          }
        }
      }
    } catch {
      // ignore corrupted storage
    }
  }

  for (const mod of catalog) {
    if (!seen.has(mod.id)) {
      seen.add(mod.id);
      result.push(mod.id);
    }
  }

  return result;
}

@Injectable({providedIn: 'root'})
export class ModuleNavOrderService {
  private readonly theme = inject(ThemeService);
  private readonly orderedIds = signal(readStoredOrderIds());

  // 默认启动、导航渲染和拖动排序共用同一份可见列表。
  readonly modules = computed(() => {
    const showDev = !this.theme.activeSignal().chrome.hideDebugDot;
    return this.orderedIds()
      .map((id) => MODULE_MAP.get(id))
      .filter((m): m is MainModuleNavItem => !!m && (showDev || !m.devOnly));
  });

  getDefaultModule(): MainModuleNavItem {
    return this.modules()[0] || ALL_MODULES[0];
  }

  reorder(
    fromIndex: number,
    toIndex: number,
  ): {
    modules: MainModuleNavItem[];
    changed: boolean;
    defaultChanged: boolean;
    defaultModule: MainModuleNavItem;
  } {
    const visible = this.modules();
    const len = visible.length;
    if (
      fromIndex < 0 ||
      fromIndex >= len ||
      toIndex < 0 ||
      toIndex >= len ||
      fromIndex === toIndex
    ) {
      return {
        modules: visible,
        changed: false,
        defaultChanged: false,
        defaultModule: this.getDefaultModule(),
      };
    }

    const next = visible.map(m => m.id);
    const [moved] = next.splice(fromIndex, 1);
    next.splice(toIndex, 0, moved);
    // 只重排可见位置，切换回其他主题时保留开发入口原有的槽位。
    let index = 0;
    this.orderedIds.update(ids => ids.map(id => next.includes(id) ? next[index++] : id));
    this.persist();

    return {
      modules: this.modules(),
      changed: true,
      defaultChanged: next[0] !== visible[0].id,
      defaultModule: this.getDefaultModule(),
    };
  }

  private persist(): void {
    if (typeof localStorage === 'undefined') return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.orderedIds()));
    } catch {
      // ignore storage quota errors
    }
  }
}
