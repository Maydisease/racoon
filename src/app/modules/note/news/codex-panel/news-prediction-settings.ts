import { Injectable } from '@angular/core';
import { Subject } from 'rxjs';

export type PredictionMode = 'native' | 'temporary' | 'off';
const KEY = 'racoon.news.predictions';

// Device-local, like the reader's model picker. Respect explicit choices on upgrade.
@Injectable({ providedIn: 'root' })
export class NewsPredictionSettings {
  readonly changed = new Subject<void>();
  mode: PredictionMode = 'native';

  constructor() {
    try {
      const saved = localStorage.getItem(KEY);
      // Both an unset preference and the old 'history' choice now use private native sampling.
      if (saved === 'temporary' || saved === 'off') this.mode = saved;
    } catch {
      // If we cannot read a previous opt-out, avoid persisting the conversation.
      this.mode = 'temporary';
    }
  }

  setMode(mode: PredictionMode): void {
    if (mode === this.mode) return;
    this.mode = mode;
    try { localStorage.setItem(KEY, mode); } catch { /* Session only. */ }
    this.changed.next();
  }
}
