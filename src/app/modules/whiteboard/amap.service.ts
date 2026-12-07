import {Injectable} from '@angular/core';
import {invoke} from '@tauri-apps/api/tauri';
import {BehaviorSubject} from 'rxjs';
import {MapStyleKind} from './whiteboard.types';

export interface AmapConfig {
  key: string;
  securityJsCode: string;
}

export const MAP_STYLE_OPTIONS: Array<{
  kind: MapStyleKind;
  label: string;
  amapStyle?: string;
}> = [
  {kind: 'dark', label: '暗夜黑', amapStyle: 'amap://styles/dark'},
  {kind: 'darkblue', label: '极夜蓝', amapStyle: 'amap://styles/darkblue'},
  {kind: 'normal', label: '标准', amapStyle: 'amap://styles/normal'},
  {kind: 'whitesmoke', label: '远山黛', amapStyle: 'amap://styles/whitesmoke'},
  {kind: 'satellite', label: '卫星影像'},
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
  private sdkLoadPromise: Promise<any> | null = null;
  private loadedSignature = '';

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

    const nextSig = `${cleanKey}::${cleanSec}`;
    if (this.loadedSignature && this.loadedSignature !== nextSig) {
      this.resetSdkScript();
    }

    this.loadedFromStore = true;
    const next: AmapConfig = {key: cleanKey, securityJsCode: cleanSec};
    this.configSubject.next(next);
    return next;
  }

  private resetSdkScript(): void {
    this.sdkLoadPromise = null;
    this.loadedSignature = '';
    const existing = document.querySelectorAll('script[data-racoon-amap-sdk="1"]');
    existing.forEach((el) => el.remove());
    try {
      delete (window as any).AMap;
    } catch {
      (window as any).AMap = undefined;
    }
  }

  async loadSdk(): Promise<any> {
    const cfg = await this.ensureConfig();
    if (!cfg.key) {
      throw new Error('尚未配置高德地图 Web 端 (JS API) Key');
    }

    const sig = `${cfg.key}::${cfg.securityJsCode}`;
    if ((window as any).AMap && this.loadedSignature === sig) {
      return (window as any).AMap;
    }

    if (this.sdkLoadPromise && this.loadedSignature === sig) {
      return this.sdkLoadPromise;
    }

    if (this.loadedSignature && this.loadedSignature !== sig) {
      this.resetSdkScript();
    }

    this.loadedSignature = sig;

    this.sdkLoadPromise = new Promise<any>((resolve, reject) => {
      if (cfg.securityJsCode) {
        (window as any)._AMapSecurityConfig = {
          securityJsCode: cfg.securityJsCode,
        };
      } else {
        try {
          delete (window as any)._AMapSecurityConfig;
        } catch {
          (window as any)._AMapSecurityConfig = undefined;
        }
      }

      const cbName = `__racoonAmapInit_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const timeoutId = window.setTimeout(() => {
        cleanup();
        this.sdkLoadPromise = null;
        reject(new Error('高德地图 SDK 加载超时，请检查网络连接或 Key 是否有效'));
      }, 16000);

      const cleanup = () => {
        window.clearTimeout(timeoutId);
        try {
          delete (window as any)[cbName];
        } catch {
          (window as any)[cbName] = undefined;
        }
      };

      (window as any)[cbName] = () => {
        cleanup();
        if ((window as any).AMap) {
          resolve((window as any).AMap);
        } else {
          this.sdkLoadPromise = null;
          reject(new Error('高德地图 SDK 初始化失败，请确认使用「Web端(JS API)」类型 Key'));
        }
      };

      const script = document.createElement('script');
      script.type = 'text/javascript';
      script.async = true;
      script.setAttribute('data-racoon-amap-sdk', '1');
      script.src = `https://webapi.amap.com/maps?v=2.0&key=${encodeURIComponent(cfg.key)}&callback=${cbName}`;
      script.onerror = () => {
        cleanup();
        script.remove();
        this.sdkLoadPromise = null;
        reject(new Error('无法加载高德地图脚本（请检查网络与 Key 配置）'));
      };
      document.head.appendChild(script);
    });

    return this.sdkLoadPromise;
  }

  loadPlugins(AMap: any, plugins: string[]): Promise<void> {
    return new Promise((resolve) => {
      if (!AMap || typeof AMap.plugin !== 'function') {
        resolve();
        return;
      }
      AMap.plugin(plugins, () => resolve());
    });
  }
}
