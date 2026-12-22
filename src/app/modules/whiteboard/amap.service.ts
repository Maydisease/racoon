import {Injectable} from '@angular/core';
import {invoke} from '@tauri-apps/api/tauri';
import {BehaviorSubject} from 'rxjs';
import {getActiveLocale, i18nT} from '../../share/i18n';
import {MapStyleKind} from './whiteboard.types';

export interface AmapConfig {
  key: string;
  securityJsCode: string;
}

export const MAP_STYLE_OPTIONS: Array<{
  kind: MapStyleKind;
  labelKey: string;
  readonly label: string;
  amapStyle?: string;
}> = [
  {kind: 'dark', labelKey: 'whiteboard.map.style.dark', get label() { return i18nT(this.labelKey); }, amapStyle: 'amap://styles/dark'},
  {kind: 'darkblue', labelKey: 'whiteboard.map.style.darkblue', get label() { return i18nT(this.labelKey); }, amapStyle: 'amap://styles/darkblue'},
  {kind: 'normal', labelKey: 'whiteboard.map.style.normal', get label() { return i18nT(this.labelKey); }, amapStyle: 'amap://styles/normal'},
  {kind: 'whitesmoke', labelKey: 'whiteboard.map.style.whitesmoke', get label() { return i18nT(this.labelKey); }, amapStyle: 'amap://styles/whitesmoke'},
  {kind: 'satellite', labelKey: 'whiteboard.map.style.satellite', get label() { return i18nT(this.labelKey); }},
];

export const MAP_ANNOTATION_COLORS = [
  '#EF4444',
  '#F59E0B',
  '#10B981',
  '#3B82F6',
  '#8B5CF6',
  '#EC4899',
];

const KEY_AMAP_KEY = 'CONFIG_AMAP_KEY';
const KEY_AMAP_SECURITY = 'CONFIG_AMAP_SECURITY_CODE';
const LS_AMAP_KEY = 'racoon_amap_key';
const LS_AMAP_SECURITY = 'racoon_amap_security_code';

@Injectable({providedIn: 'root'})
export class AmapService {
  private readonly configSubject = new BehaviorSubject<AmapConfig>({
    key: '',
    securityJsCode: '',
  });

  readonly config$ = this.configSubject.asObservable();

  private loadedFromStore = false;
  private loadConfigPromise: Promise<AmapConfig> | null = null;

  get currentConfig(): AmapConfig {
    return this.configSubject.value;
  }

  async ensureConfig(): Promise<AmapConfig> {
    if (this.loadedFromStore) {
      return this.configSubject.value;
    }
    if (this.loadConfigPromise) {
      return this.loadConfigPromise;
    }
    this.loadConfigPromise = this.fetchConfigFromStore().finally(() => {
      this.loadConfigPromise = null;
    });
    return this.loadConfigPromise;
  }

  private async fetchConfigFromStore(): Promise<AmapConfig> {
    let key = '';
    let securityJsCode = '';
    try {
      const raw = await invoke<string>('get_config_ctrl', {msg: '{}'});
      if (raw) {
        const parsed = JSON.parse(raw);
        const data = parsed?.data || {};
        key = typeof data[KEY_AMAP_KEY] === 'string' ? data[KEY_AMAP_KEY].trim() : '';
        securityJsCode =
          typeof data[KEY_AMAP_SECURITY] === 'string' ? data[KEY_AMAP_SECURITY].trim() : '';
      }
    } catch {
      // Fallback for plain browser preview
      try {
        key = (localStorage.getItem(LS_AMAP_KEY) || '').trim();
        securityJsCode = (localStorage.getItem(LS_AMAP_SECURITY) || '').trim();
      } catch {
        // ignore
      }
    }

    this.loadedFromStore = true;
    const next: AmapConfig = {key, securityJsCode};
    this.configSubject.next(next);
    return next;
  }

  async saveConfig(key: string, securityJsCode: string): Promise<AmapConfig> {
    const cleanKey = (key || '').trim();
    const cleanSec = (securityJsCode || '').trim();

    try {
      await invoke('update_config_ctrl', {
        msg: JSON.stringify({
          config: {
            [KEY_AMAP_KEY]: cleanKey,
            [KEY_AMAP_SECURITY]: cleanSec,
          },
        }),
      });
    } catch {
      // Ignore outside Tauri
    }

    try {
      localStorage.setItem(LS_AMAP_KEY, cleanKey);
      localStorage.setItem(LS_AMAP_SECURITY, cleanSec);
    } catch {
      // ignore
    }

    this.loadedFromStore = true;
    const next: AmapConfig = {key: cleanKey, securityJsCode: cleanSec};
    this.configSubject.next(next);
    return next;
  }

  /**
   * 在零权限独立沙箱 iframe 内测试高德地图 JS API 2.0 连通性，不在主窗口注入任何第三方脚本。
   */
  async probeSdk(): Promise<void> {
    const cfg = await this.ensureConfig();
    const key = cfg.key.trim();
    if (!key) {
      throw new Error(i18nT('whiteboard.map.errMissingKey'));
    }
    const bridgeToken = `probe_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;

    await new Promise<void>((resolve, reject) => {
      const iframe = document.createElement('iframe');
      iframe.src = 'assets/amap-sandbox.html';
      iframe.setAttribute('sandbox', 'allow-scripts');
      iframe.setAttribute('referrerpolicy', 'no-referrer');
      iframe.style.cssText =
        'position:fixed;width:1px;height:1px;left:-9999px;top:-9999px;opacity:0;pointer-events:none;border:0;';

      let settled = false;
      const cleanup = () => {
        window.clearTimeout(timer);
        window.removeEventListener('message', onMessage);
        if (iframe.parentNode) {
          iframe.parentNode.removeChild(iframe);
        }
      };
      const done = (err?: Error) => {
        if (settled) return;
        settled = true;
        cleanup();
        if (err) reject(err);
        else resolve();
      };

      const timer = window.setTimeout(() => {
        done(new Error(i18nT('whiteboard.map.errTimeout')));
      }, 15000);

      const onMessage = (event: MessageEvent) => {
        if (event.source !== iframe.contentWindow) return;
        const msg = event.data;
        if (!msg || !msg.__racoonAmapSandbox) return;
        if (msg.type === 'boot') {
          iframe.contentWindow?.postMessage(
            {
              __racoonAmapHost: true,
              type: 'probe',
              bridgeToken,
              payload: {key, securityJsCode: cfg.securityJsCode || '', locale: getActiveLocale()},
            },
            '*',
          );
          return;
        }
        if (msg.bridgeToken !== bridgeToken) return;
        if (msg.type === 'probe_ok') {
          done();
        } else if (msg.type === 'error') {
          done(new Error(String(msg.payload?.message || i18nT('whiteboard.map.errSdkLoad'))));
        }
      };

      window.addEventListener('message', onMessage);
      document.body.appendChild(iframe);
    });
  }
}
