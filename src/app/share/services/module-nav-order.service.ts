import {Injectable} from '@angular/core';
import {environment} from '../../../environments/environment';

export type MainModuleId = 'note' | 'whiteboard' | 'bookmark' | 'transform' | 'vault' | 'com';

export interface MainModuleNavItem {
  id: MainModuleId;
  route: string;
  label: string;
  toneClass: string;
  domId?: string;
  devOnly?: boolean;
}

const STORAGE_KEY = 'racoon_module_nav_order_v1';

const ALL_MODULES: readonly MainModuleNavItem[] = [
  {id: 'note', route: 'note', label: '笔记', toneClass: 'tone-note', domId: 'window-menu-note'},
  {id: 'whiteboard', route: 'whiteboard', label: '白板', toneClass: 'tone-whiteboard'},
  {id: 'bookmark', route: 'bookmark', label: '书签', toneClass: 'tone-bookmark'},
  {id: 'transform', route: 'transform', label: '编解码工具', toneClass: 'tone-transform'},
  {id: 'com', route: 'com', label: '组件演示', toneClass: 'tone-com', devOnly: true},
  {id: 'vault', route: 'vault', label: '密码库', toneClass: 'tone-vault'},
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

/**
 * 同步读取当前排在第一位的模块路由（用于应用启动时的默认路由跳转）。
 */
export function getDefaultModuleRoute(): string {
  const ids = readStoredOrderIds();
  const first = ids[0] ? MODULE_MAP.get(ids[0]) : undefined;
  return first?.route || 'note';
}

@Injectable({providedIn: 'root'})
export class ModuleNavOrderService {
  private orderedIds: MainModuleId[] = readStoredOrderIds();

  getModules(): MainModuleNavItem[] {
    return this.orderedIds
      .map((id) => MODULE_MAP.get(id))
      .filter((m): m is MainModuleNavItem => !!m);
  }

  getDefaultModule(): MainModuleNavItem {
    return this.getModules()[0] || ALL_MODULES[0];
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
    const len = this.orderedIds.length;
    if (
      fromIndex < 0 ||
      fromIndex >= len ||
      toIndex < 0 ||
      toIndex >= len ||
      fromIndex === toIndex
    ) {
      const modules = this.getModules();
      return {
        modules,
        changed: false,
        defaultChanged: false,
        defaultModule: modules[0] || ALL_MODULES[0],
      };
    }

    const prevFirst = this.orderedIds[0];
    const next = [...this.orderedIds];
    const [moved] = next.splice(fromIndex, 1);
    next.splice(toIndex, 0, moved);
    this.orderedIds = next;
    this.persist();

    const modules = this.getModules();
    return {
      modules,
      changed: true,
      defaultChanged: this.orderedIds[0] !== prevFirst,
      defaultModule: modules[0] || ALL_MODULES[0],
    };
  }

  private persist(): void {
    if (typeof localStorage === 'undefined') return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.orderedIds));
    } catch {
      // ignore storage quota errors
    }
  }
}
