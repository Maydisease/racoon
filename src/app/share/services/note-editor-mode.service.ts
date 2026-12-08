import { Injectable } from '@angular/core';
import { BehaviorSubject } from 'rxjs';

export type NoteEditorEngineMode = 'block' | 'monaco';

const STORAGE_EDITOR_ENGINE_MODE_KEY = 'racoon.note.editorEngineMode';
const LEGACY_PREFERRED_ENGINE_KEY = 'racoon.note.preferredEditEngine';

@Injectable({ providedIn: 'root' })
export class NoteEditorModeService {
  private readonly modeSubject: BehaviorSubject<NoteEditorEngineMode>;
  public readonly mode$;

  constructor() {
    const initial = this.readInitialMode();
    this.modeSubject = new BehaviorSubject<NoteEditorEngineMode>(initial);
    this.mode$ = this.modeSubject.asObservable();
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

  public get mode(): NoteEditorEngineMode {
    return this.modeSubject.value;
  }

  public get isBlockMode(): boolean {
    return this.modeSubject.value === 'block';
  }

  public get isMonacoMode(): boolean {
    return this.modeSubject.value === 'monaco';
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
}
