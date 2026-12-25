import {Injectable} from '@angular/core';
import {BehaviorSubject, combineLatest, distinctUntilChanged, map} from 'rxjs';

export type CollapsibleSidebarModule = 'note' | 'transform' | 'vault' | 'whiteboard';
export type ResizableSidebarModule = 'note' | 'transform' | 'vault';

export interface SidebarResizeSpec {
  defaultWidth: number;
  minWidth: number;
  maxWidth: number;
  collapseThreshold: number;
}

export const SIDEBAR_RESIZE_SPECS: Record<ResizableSidebarModule, SidebarResizeSpec> = {
  note: {defaultWidth: 260, minWidth: 224, maxWidth: 420, collapseThreshold: 148},
  transform: {defaultWidth: 260, minWidth: 184, maxWidth: 340, collapseThreshold: 124},
  vault: {defaultWidth: 204, minWidth: 188, maxWidth: 340, collapseThreshold: 126},
};

const STORAGE_COLLAPSED_KEY = 'racoon:sidebar:collapsed';
const STORAGE_WIDTHS_KEY = 'racoon:sidebar:widths';

@Injectable({providedIn: 'root'})
export class SidebarLayoutService {
  private readonly collapsedSubject: BehaviorSubject<boolean>;
  private readonly collapsePreviewSubject = new BehaviorSubject<boolean>(false);
  private readonly hasActiveSidebarSubject = new BehaviorSubject<boolean>(false);
  private readonly widths: Record<ResizableSidebarModule, number>;
  private readonly modulePresence = new Map<CollapsibleSidebarModule, boolean>();
  private presenceFlushScheduled = false;

  readonly collapsed$;
  readonly collapsePreview$ = this.collapsePreviewSubject.asObservable().pipe(distinctUntilChanged());
  readonly hasActiveSidebar$ = this.hasActiveSidebarSubject.asObservable().pipe(distinctUntilChanged());
  readonly showExpandButton$;

  constructor() {
    this.widths = this.loadWidths();
    const initialCollapsed = this.loadCollapsed();
    this.collapsedSubject = new BehaviorSubject<boolean>(initialCollapsed);
    this.collapsed$ = this.collapsedSubject.asObservable().pipe(distinctUntilChanged());
    this.showExpandButton$ = combineLatest([this.collapsed$, this.hasActiveSidebar$]).pipe(
      map(([collapsed, active]) => collapsed && active),
      distinctUntilChanged(),
    );
    this.syncNoteOffsetVar(initialCollapsed ? 0 : this.widths.note);
    this.syncSavedWidthVars();
  }

  get isCollapsed(): boolean {
    return this.collapsedSubject.value;
  }

  get isCollapsePreview(): boolean {
    return this.collapsePreviewSubject.value;
  }

  get showExpandButton(): boolean {
    return this.collapsedSubject.value && this.hasActiveSidebarSubject.value;
  }

  getSpec(module: ResizableSidebarModule): SidebarResizeSpec {
    return SIDEBAR_RESIZE_SPECS[module];
  }

  getWidth(module: ResizableSidebarModule): number {
    return this.widths[module];
  }

  setWidth(module: ResizableSidebarModule, width: number): number {
    const spec = SIDEBAR_RESIZE_SPECS[module];
    const clamped = Math.round(Math.min(spec.maxWidth, Math.max(spec.minWidth, width)));
    this.widths[module] = clamped;
    this.saveWidths();
    this.syncSavedWidthVar(module, clamped);
    if (module === 'note' && !this.collapsedSubject.value) {
      this.syncNoteOffsetVar(clamped);
    }
    return clamped;
  }

  resetWidth(module: ResizableSidebarModule): number {
    return this.setWidth(module, SIDEBAR_RESIZE_SPECS[module].defaultWidth);
  }

  collapse(): void {
    this.setCollapsePreview(false);
    if (this.collapsedSubject.value) return;
    this.collapsedSubject.next(true);
    this.saveCollapsed(true);
    this.syncNoteOffsetVar(0);
  }

  expand(): void {
    this.setCollapsePreview(false);
    if (!this.collapsedSubject.value) return;
    this.collapsedSubject.next(false);
    this.saveCollapsed(false);
    this.syncNoteOffsetVar(this.widths.note);
  }

  toggle(): void {
    if (this.collapsedSubject.value) {
      this.expand();
    } else {
      this.collapse();
    }
  }

  setCollapsePreview(armed: boolean): void {
    if (this.collapsePreviewSubject.value === armed) return;
    this.collapsePreviewSubject.next(armed);
  }

  setModuleAvailable(module: CollapsibleSidebarModule, available: boolean): void {
    if (available) {
      this.modulePresence.set(module, true);
    } else {
      this.modulePresence.delete(module);
    }
    // Defer flush by a microtask so switching between Note/Transform/Vault/Whiteboard
    // keeps the top-left expand button rock-steady with zero 1-frame flicker.
    if (!this.presenceFlushScheduled) {
      this.presenceFlushScheduled = true;
      queueMicrotask(() => {
        this.presenceFlushScheduled = false;
        const anyActive = this.modulePresence.size > 0;
        if (this.hasActiveSidebarSubject.value !== anyActive) {
          this.hasActiveSidebarSubject.next(anyActive);
        }
      });
    }
  }

  setResizing(module: ResizableSidebarModule, resizing: boolean, liveWidth?: number): void {
    if (typeof document === 'undefined') return;
    document.body.classList.toggle('racoon-sidebar-resizing', resizing);
    if (module === 'note') {
      document.documentElement.classList.toggle('is-note-sidebar-resizing', resizing);
      if (resizing && liveWidth != null) {
        this.syncNoteOffsetVar(liveWidth);
      } else if (!resizing) {
        this.syncNoteOffsetVar(this.collapsedSubject.value ? 0 : this.widths.note);
      }
    }
  }

  syncNoteOffsetVar(px: number): void {
    if (typeof document === 'undefined') return;
    document.documentElement.style.setProperty('--note-sidebar-offset', `${Math.max(0, Math.round(px))}px`);
  }

  private syncSavedWidthVar(module: ResizableSidebarModule, px: number): void {
    if (typeof document === 'undefined') return;
    document.documentElement.style.setProperty(`--sb-${module}-w`, `${Math.max(0, Math.round(px))}px`);
  }

  private syncSavedWidthVars(): void {
    for (const mod of ['note', 'transform', 'vault'] as const) {
      this.syncSavedWidthVar(mod, this.widths[mod]);
    }
  }

  private loadCollapsed(): boolean {
    try {
      return localStorage.getItem(STORAGE_COLLAPSED_KEY) === '1';
    } catch {
      return false;
    }
  }

  private saveCollapsed(value: boolean): void {
    try {
      localStorage.setItem(STORAGE_COLLAPSED_KEY, value ? '1' : '0');
    } catch {
      // ignore storage errors
    }
  }

  private loadWidths(): Record<ResizableSidebarModule, number> {
    const out: Record<ResizableSidebarModule, number> = {
      note: SIDEBAR_RESIZE_SPECS.note.defaultWidth,
      transform: SIDEBAR_RESIZE_SPECS.transform.defaultWidth,
      vault: SIDEBAR_RESIZE_SPECS.vault.defaultWidth,
    };
    try {
      const raw = localStorage.getItem(STORAGE_WIDTHS_KEY);
      if (!raw) return out;
      const parsed = JSON.parse(raw);
      for (const key of ['note', 'transform', 'vault'] as const) {
        const val = Number(parsed?.[key]);
        if (Number.isFinite(val)) {
          const spec = SIDEBAR_RESIZE_SPECS[key];
          out[key] = Math.round(Math.min(spec.maxWidth, Math.max(spec.minWidth, val)));
        }
      }
    } catch {
      // ignore malformed cache
    }
    return out;
  }

  private saveWidths(): void {
    try {
      localStorage.setItem(STORAGE_WIDTHS_KEY, JSON.stringify(this.widths));
    } catch {
      // ignore storage errors
    }
  }
}
