import {computed, Injectable, OnDestroy, signal} from '@angular/core';
import {listen, UnlistenFn} from '@tauri-apps/api/event';
import {BehaviorSubject, Subject} from 'rxjs';
import {Invoke} from '../services/invokeInterface.service';
import {LocaleChoice, LocaleId, LocaleMode, LocalePrefs, TranslationParams} from './i18n.types';
import {TranslationKey} from './locales';
import {
  LOCALE_CACHE_KEY,
  LOCALE_NATIVE_NAMES,
  normalizeLocaleMode,
  readCachedLocaleMode,
  resolveLocale,
  resolveSystemLocale,
  setActiveLocaleBridge,
  toIntlLocale,
  translateForLocale,
} from './i18n';

export const LOCALE_CHOICES: readonly LocaleChoice[] = [
  {id: 'system', labelKey: 'setting.language.system'},
  {id: 'zh-CN', nativeLabel: LOCALE_NATIVE_NAMES['zh-CN']},
  {id: 'zh-TW', nativeLabel: LOCALE_NATIVE_NAMES['zh-TW']},
  {id: 'en', nativeLabel: LOCALE_NATIVE_NAMES['en']},
] as const;

function currentNavigatorLanguage(): string {
  return typeof navigator !== 'undefined' ? (navigator.language || '') : '';
}

@Injectable({providedIn: 'root'})
export class I18nService implements OnDestroy {
  private readonly native = !!(window as any).__TAURI_IPC__;
  private readonly modeSig = signal<LocaleMode>(readCachedLocaleMode());
  private readonly systemLangSig = signal<string>(currentNavigatorLanguage());

  readonly mode = this.modeSig.asReadonly();
  readonly locale = computed<LocaleId>(() => resolveLocale(this.modeSig(), this.systemLangSig()));
  readonly systemLocale = computed<LocaleId>(() => resolveSystemLocale(this.systemLangSig()));
  readonly intlLocale = computed<string>(() => toIntlLocale(this.locale()));
  readonly error = signal('');
  readonly choices = LOCALE_CHOICES;

  private readonly localeSubject = new BehaviorSubject<LocaleId>(this.locale());
  readonly locale$ = this.localeSubject.asObservable();
  private readonly rustSyncedSubject = new Subject<LocaleId>();
  /** Fires after Rust backend confirms locale_set_ctrl / locale_get_ctrl so Rust-generated strings refresh cleanly. */
  readonly rustSynced$ = this.rustSyncedSubject.asObservable();

  private revision = 0;
  private unlisten?: UnlistenFn;
  private readonly onSystemLangChange = () => {
    this.systemLangSig.set(currentNavigatorLanguage());
    this.applyDocumentAndBridge(this.modeSig());
  };

  constructor() {
    this.applyDocumentAndBridge(this.modeSig());
    window.addEventListener('languagechange', this.onSystemLangChange);
    if (this.native) {
      void this.restore();
    }
  }

  get current(): LocaleId {
    return this.locale();
  }

  t(key: TranslationKey | (string & {}), params?: TranslationParams): string {
    const loc = this.locale();
    return translateForLocale(loc, key, params);
  }

  choiceLabel(choice: LocaleChoice): string {
    if (choice.id === 'system') {
      return this.t('setting.language.systemHint', {
        resolved: LOCALE_NATIVE_NAMES[this.systemLocale()],
      });
    }
    return choice.nativeLabel ?? choice.id;
  }

  async setMode(rawMode: LocaleMode | string): Promise<void> {
    const next = normalizeLocaleMode(rawMode);
    const revision = ++this.revision;
    this.error.set('');
    this.modeSig.set(next);
    this.applyDocumentAndBridge(next);

    if (this.native) {
      const [err] = await Invoke.send<LocalePrefs, LocalePrefs>('locale_set_ctrl', {
        mode: next,
        resolvedLocale: this.locale(),
      });
      if (err && revision === this.revision) {
        this.error.set(this.t('setting.language.saveFailed'));
        await this.restore();
      } else if (!err && revision === this.revision) {
        this.rustSyncedSubject.next(this.locale());
      }
    } else {
      this.rustSyncedSubject.next(this.locale());
    }
  }

  private async restore(): Promise<void> {
    const start = this.revision;
    if (!this.unlisten) {
      this.unlisten = await listen<LocalePrefs>('RACOON_LOCALE', event => {
        this.revision++;
        const next = normalizeLocaleMode(event.payload?.mode);
        this.modeSig.set(next);
        this.applyDocumentAndBridge(next);
      });
    }
    const [err, raw] = await Invoke.send<{}, LocalePrefs>('locale_get_ctrl', {});
    if (!err && raw?.mode && this.revision === start) {
      const next = normalizeLocaleMode(raw.mode);
      this.modeSig.set(next);
      this.applyDocumentAndBridge(next);
    }
  }

  private applyDocumentAndBridge(mode: LocaleMode): void {
    const resolved = resolveLocale(mode, this.systemLangSig());
    setActiveLocaleBridge(resolved);
    const root = document.documentElement;
    root.lang = resolved;
    root.dataset['locale'] = resolved;
    if (this.localeSubject.value !== resolved) {
      this.localeSubject.next(resolved);
    }
    try {
      localStorage.setItem(LOCALE_CACHE_KEY, JSON.stringify({mode}));
    } catch {}
    // Keep pre-boot reader mask strings synchronized with active language.
    try {
      (window as any).__racoonReaderMaskCopy = {
        opening: translateForLocale(resolved, 'common.readerMask.opening'),
        openingPrefix: translateForLocale(resolved, 'common.readerMask.openingFile', {name: '__NAME__'}),
        subtitle: translateForLocale(resolved, 'common.readerMask.subtitle'),
      };
    } catch {}
  }

  ngOnDestroy(): void {
    this.unlisten?.();
    window.removeEventListener('languagechange', this.onSystemLangChange);
    this.localeSubject.complete();
    this.rustSyncedSubject.complete();
  }
}
