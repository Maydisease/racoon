import { Injectable } from '@angular/core';
import { BehaviorSubject } from 'rxjs';

export type NoteEditorEngineMode = 'block' | 'monaco';

const STORAGE_EDITOR_ENGINE_MODE_KEY = 'racoon.note.editorEngineMode';
const LEGACY_PREFERRED_ENGINE_KEY = 'racoon.note.preferredEditEngine';
const STORAGE_BLOCK_OUTLINE_OPACITY_KEY = 'racoon.note.blockOutlineOpacity';
const DEFAULT_BLOCK_OUTLINE_OPACITY = 100;

@Injectable({ providedIn: 'root' })
export class NoteEditorModeService {
  private readonly modeSubject: BehaviorSubject<NoteEditorEngineMode>;
  public readonly mode$;

  private readonly blockOutlineOpacitySubject: BehaviorSubject<number>;
  public readonly blockOutlineOpacity$;

  constructor() {
    const initial = this.readInitialMode();
    this.modeSubject = new BehaviorSubject<NoteEditorEngineMode>(initial);
    this.mode$ = this.modeSubject.asObservable();

    const initialOpacity = this.readInitialBlockOutlineOpacity();
    this.blockOutlineOpacitySubject = new BehaviorSubject<number>(initialOpacity);
    this.blockOutlineOpacity$ = this.blockOutlineOpacitySubject.asObservable();
    this.applyBlockOutlineOpacityCssVar(initialOpacity);
  }

  private readInitialMode(): NoteEditorEngineMode {
    try {
      const saved = localStorage.getItem(STORAGE_EDITOR_ENGINE_MODE_KEY);
      if (saved === 'block' || saved === 'monaco') {
        return saved;
      }
      const legacy = localStorage.getItem(LEGACY_PREFERRED_ENGINE_KEY);
      if (legacy === 'source') {
        return 'monaco';
      }
    } catch {}
    return 'block';
  }

  private readInitialBlockOutlineOpacity(): number {
    try {
      const raw = localStorage.getItem(STORAGE_BLOCK_OUTLINE_OPACITY_KEY);
      if (raw !== null && raw !== '') {
        const parsed = Number(raw);
        if (Number.isFinite(parsed)) {
          return Math.max(0, Math.min(100, Math.round(parsed)));
        }
      }
    } catch {}
    return DEFAULT_BLOCK_OUTLINE_OPACITY;
  }

  private applyBlockOutlineOpacityCssVar(percent: number): void {
    if (typeof document === 'undefined' || !document.documentElement) {
      return;
    }
    const clamped = Math.max(0, Math.min(100, Math.round(percent)));
    document.documentElement.style.setProperty('--rc-blk-tone-pct', `${clamped}%`);
    document.documentElement.setAttribute('data-rc-blk-ink', clamped <= 52 ? 'light' : 'dark');
  }

  public get mode(): NoteEditorEngineMode {
    return this.modeSubject.value;
  }

  public get isBlockMode(): boolean {
    return this.modeSubject.value === 'block';
  }

  public get isMonacoMode(): boolean {
    return this.modeSubject.value === 'monaco';
  }

  public get blockOutlineOpacity(): number {
    return this.blockOutlineOpacitySubject.value;
  }

  public setMode(next: NoteEditorEngineMode): void {
    if (next !== 'block' && next !== 'monaco') {
      return;
    }
    if (this.modeSubject.value === next) {
      return;
    }
    try {
      localStorage.setItem(STORAGE_EDITOR_ENGINE_MODE_KEY, next);
      localStorage.setItem(LEGACY_PREFERRED_ENGINE_KEY, next === 'block' ? 'wysiwyg' : 'source');
    } catch {}
    this.modeSubject.next(next);
  }

  public setBlockOutlineOpacity(percent: number): void {
    if (!Number.isFinite(percent)) {
      return;
    }
    const clamped = Math.max(0, Math.min(100, Math.round(percent)));
    this.applyBlockOutlineOpacityCssVar(clamped);
    if (this.blockOutlineOpacitySubject.value === clamped) {
      return;
    }
    try {
      localStorage.setItem(STORAGE_BLOCK_OUTLINE_OPACITY_KEY, String(clamped));
    } catch {}
    this.blockOutlineOpacitySubject.next(clamped);
  }
}
