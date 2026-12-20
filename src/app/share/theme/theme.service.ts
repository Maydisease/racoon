import {updateMonacoTheme} from './monaco-theme';
import {Injectable, OnDestroy, signal} from '@angular/core';
import {listen, UnlistenFn} from '@tauri-apps/api/event';
import {BehaviorSubject} from 'rxjs';
import {Invoke} from '../services/invokeInterface.service';

export const themes = [
  {id: 'obsidian', label: '深邃黑曜', scheme: 'dark'},
  {id: 'snow', label: '松间雪', scheme: 'light'},
] as const;

type Theme = typeof themes[number];
export interface Appearance {
  mode: Theme['id'] | 'system';
  glass: boolean;
  spotlight: boolean;
  reduceMotion: boolean;
}

const cacheKey = 'racoon.appearance.v1';
// Previous releases stored "glacier" in the startup cache and the desktop preferences.
type SavedAppearance = Partial<Omit<Appearance, 'mode'>> & {mode?: Appearance['mode'] | 'glacier'};
function normalize(raw?: SavedAppearance | null): Appearance {
  const mode = raw?.mode === 'glacier' ? 'snow' : raw?.mode;
  return {
    mode: mode === 'system' || mode === 'snow' ? mode : 'obsidian',
    glass: raw?.glass !== false,
    spotlight: raw?.spotlight !== false,
    reduceMotion: raw?.reduceMotion === true,
  };
}

function cached(): Appearance {
  try { return normalize(JSON.parse(localStorage.getItem(cacheKey) || 'null')); }
  catch { return normalize(); }
}

@Injectable({providedIn: 'root'})
export class ThemeService implements OnDestroy {
  private readonly system = matchMedia('(prefers-color-scheme: dark)');
  private readonly native = !!(window as any).__TAURI_IPC__;
  private readonly prefs = signal(cached());
  readonly preferences = this.prefs.asReadonly();
  readonly error = signal('');
  private readonly current = new BehaviorSubject(this.resolve());
  readonly theme$ = this.current.asObservable();
  private revision = 0;
  private unlisten?: UnlistenFn;
  private readonly systemChanged = () => {
    if (this.prefs().mode === 'system') this.apply(this.prefs());
  };

  constructor() {
    this.apply(this.prefs());
    this.system.addEventListener('change', this.systemChanged);
    if (this.native) void this.restore();
  }

  get active(): Theme { return this.current.value; }

  private resolve(): Theme {
    const mode = this.prefs().mode;
    const id = mode === 'system' ? (this.system.matches ? 'obsidian' : 'snow') : mode;
    return themes.find(t => t.id === id)!;
  }

  private async restore() {
    const start = this.revision;
    if (location.hash.startsWith('#/vault-quick-fill')) {
      this.unlisten = await listen<Appearance>('RACOON_APPEARANCE', event => {
        this.revision++;
        this.apply(normalize(event.payload));
      });
    }
    const [err, raw] = await Invoke.send<{}, Appearance>('appearance_get_ctrl', {});
    if (!err && raw?.mode && this.revision === start) this.apply(normalize(raw));
  }

  async change(patch: Partial<Appearance>) {
    const next = normalize({...this.prefs(), ...patch});
    const revision = ++this.revision;
    this.error.set('');
    this.apply(next);
    if (this.native) {
      const [err] = await Invoke.send('appearance_set_ctrl', next);
      if (err && revision === this.revision) {
        this.error.set('外观保存失败，已恢复上次设置。');
        await this.restore();
      }
    }
  }

  private apply(value: Appearance) {
    this.prefs.set(value);
    const theme = this.resolve();
    const root = document.documentElement;
    root.dataset['theme'] = theme.id;
    root.dataset['scheme'] = theme.scheme;
    root.classList.toggle('flat-controls', !value.glass);
    root.classList.toggle('no-spotlight', !value.spotlight);
    root.classList.toggle('reduce-motion', value.reduceMotion);
    if (theme !== this.active) {
      updateMonacoTheme(theme.scheme === 'light');
      this.current.next(theme);
    }
    // SQLite is authoritative on desktop. This cache is also read before the first paint.
    try { localStorage.setItem(cacheKey, JSON.stringify(value)); } catch {}
  }

  ngOnDestroy() {
    this.unlisten?.();
    this.system.removeEventListener('change', this.systemChanged);
    this.current.complete();
  }
}
