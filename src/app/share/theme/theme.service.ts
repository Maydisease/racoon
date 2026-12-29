import {Injectable, OnDestroy, signal} from '@angular/core';
import {listen, UnlistenFn} from '@tauri-apps/api/event';
import {BehaviorSubject} from 'rxjs';
import {Invoke} from '../services/invokeInterface.service';
import {i18nT} from '../i18n';
import {updateMonacoTheme} from './monaco-theme';
import {
  Appearance,
  AppearanceNativePayload,
  ThemeManifest,
} from './theme.manifest';
import {themeAttributes, themeRegistry} from './theme.registry';

export type {Appearance, ThemeManifest};

const cacheKey = 'racoon.appearance.v1';

function cached(): Appearance {
  try {
    const raw = JSON.parse(localStorage.getItem(cacheKey) || 'null');
    return {mode: themeRegistry.normalize(raw?.mode)};
  } catch {
    return {mode: themeRegistry.normalize()};
  }
}

@Injectable({providedIn: 'root'})
export class ThemeService implements OnDestroy {
  readonly registry = themeRegistry;
  private readonly system = matchMedia('(prefers-color-scheme: dark)');
  private readonly native = !!(window as any).__TAURI_IPC__;
  private readonly prefs = signal(cached());
  readonly preferences = this.prefs.asReadonly();
  readonly error = signal('');
  private readonly current = new BehaviorSubject<ThemeManifest>(this.resolve(this.prefs()));
  private readonly currentSignal = signal<ThemeManifest>(this.current.value);
  readonly activeSignal = this.currentSignal.asReadonly();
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

  get active(): ThemeManifest {
    return this.current.value;
  }

  private resolve(value: Appearance): ThemeManifest {
    return this.registry.resolve(value.mode, this.system.matches);
  }

  private buildNativePayload(value: Appearance, theme: ThemeManifest): AppearanceNativePayload {
    return {
      ...value,
      resolvedScheme: theme.scheme,
      resolvedBgHex: theme.windowBg,
    };
  }

  private async restore() {
    const start = this.revision;
    if (location.hash.startsWith('#/vault-quick-fill') || location.hash.startsWith('#/quick-sticky')) {
      this.unlisten = await listen<Appearance>('RACOON_APPEARANCE', event => {
        this.revision++;
        this.apply({mode: this.registry.normalize(event.payload?.mode)});
      });
    }
    const [err, raw] = await Invoke.send<{}, Appearance>('appearance_get_ctrl', {});
    if (!err && raw?.mode && this.revision === start) this.apply({mode: this.registry.normalize(raw.mode)});
  }

  async change(patch: Partial<Appearance>) {
    const next = {mode: this.registry.normalize(patch.mode ?? this.prefs().mode)};
    const revision = ++this.revision;
    this.error.set('');
    const resolved = this.apply(next);
    if (this.native) {
      const payload = this.buildNativePayload(next, resolved);
      const [err] = await Invoke.send('appearance_set_ctrl', payload);
      if (err && revision === this.revision) {
        this.error.set(i18nT('setting.appearance.saveFailed'));
        await this.restore();
      }
    }
  }

  private apply(value: Appearance): ThemeManifest {
    this.prefs.set(value);
    const theme = this.resolve(value);
    const root = document.documentElement;
    const changing = root.dataset['theme'] && root.dataset['theme'] !== theme.id;
    if (changing) {
      root.classList.add('rc-theme-switching');
    }
    Object.assign(root.dataset, themeAttributes(theme));
    root.style.backgroundColor = theme.windowBg;
    if (changing) {
      void root.offsetWidth;
      requestAnimationFrame(() => root.classList.remove('rc-theme-switching'));
    }
    if (theme !== this.active) {
      updateMonacoTheme(theme);
      this.currentSignal.set(theme);
      this.current.next(theme);
    }
    // SQLite is authoritative on desktop. The cached mode powers zero-flash first paint.
    try {
      localStorage.setItem(cacheKey, JSON.stringify(value));
    } catch {}
    return theme;
  }

  ngOnDestroy() {
    this.unlisten?.();
    this.system.removeEventListener('change', this.systemChanged);
    this.current.complete();
  }
}
