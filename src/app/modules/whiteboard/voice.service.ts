import {Injectable} from '@angular/core';
import {invoke} from '@tauri-apps/api/tauri';
import {listen, UnlistenFn} from '@tauri-apps/api/event';

export type VoiceEngineKind = 'apple_speech' | 'sherpa_sensevoice' | 'sherpa_paraformer';

export interface VoiceConfig {
  engine: VoiceEngineKind;
  locale: 'zh-CN' | 'en-US' | string;
  saveAudio: boolean;
  sensevoiceRefine: boolean;
}

export interface AppleSpeechStatus {
  available: boolean;
  speechAnalyzerAvailable: boolean;
  installed: boolean;
  micAuth: string;
  speechAuth: string;
  detail: string;
}

export interface ParaformerStatus {
  runtimeInstalled: boolean;
  modelInstalled: boolean;
  ready: boolean;
  modelDir: string;
  diskBytes: number;
  version: string;
}

export interface SenseVoiceStatus {
  runtimeInstalled: boolean;
  modelInstalled: boolean;
  ready: boolean;
  modelDir: string;
  diskBytes: number;
}

export interface VoiceStatus {
  config: VoiceConfig;
  apple: AppleSpeechStatus;
  paraformer: ParaformerStatus;
  sensevoice: SenseVoiceStatus;
  recording: boolean;
  downloading: boolean;
  downloadingTarget: string | null;
}

export interface VoiceLiveUpdate {
  sessionId: string;
  engine: VoiceEngineKind | string;
  engineDetail: string;
  confirmedText: string;
  partialText: string;
  level: number;
  elapsedMs: number;
  state: string;
  error?: string | null;
}

export interface VoiceStartResult {
  sessionId: string;
  engine: VoiceEngineKind | string;
  locale: string;
}

export interface VoiceStopResult {
  sessionId: string;
  engine: VoiceEngineKind | string;
  engineDetail: string;
  text: string;
  assetId: string | null;
  durationMs: number;
}

export interface VoiceModelProgress {
  target: string;
  stage: string;
  downloadedBytes: number;
  totalBytes: number;
  percent: number;
  message: string;
}

export function formatVoiceDuration(ms: number): string {
  const totalSec = Math.max(0, Math.round((ms || 0) / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function formatVoiceBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function mergeVoiceText(base: string, confirmed: string, partial: string): string {
  const live = [confirmed.trim(), partial.trim()].filter(Boolean).join('');
  if (!live) return base;
  const b = base || '';
  if (!b.trim()) return live;
  const sep = b.endsWith('\n') || b.endsWith(' ') ? '' : '\n';
  return `${b}${sep}${live}`;
}

@Injectable({providedIn: 'root'})
export class VoiceService {
  getStatus(): Promise<VoiceStatus> {
    return invoke<VoiceStatus>('voice_get_status');
  }

  setConfig(
    engine: VoiceEngineKind,
    locale: string,
    saveAudio: boolean,
    sensevoiceRefine = true,
  ): Promise<VoiceConfig> {
    return invoke<VoiceConfig>('voice_set_config', {
      engine,
      locale,
      save_audio: saveAudio,
      sensevoice_refine: sensevoiceRefine,
    });
  }

  prewarm(): Promise<void> {
    return invoke<void>('voice_prewarm');
  }

  start(opts?: {
    engine?: VoiceEngineKind;
    locale?: string;
    saveAudio?: boolean;
  }): Promise<VoiceStartResult> {
    return invoke<VoiceStartResult>('voice_start', {
      engine: opts?.engine ?? null,
      locale: opts?.locale ?? null,
      save_audio: opts?.saveAudio ?? null,
    });
  }

  stop(): Promise<VoiceStopResult> {
    return invoke<VoiceStopResult>('voice_stop');
  }

  cancel(): Promise<void> {
    return invoke<void>('voice_cancel');
  }

  downloadParaformer(): Promise<ParaformerStatus> {
    return invoke<ParaformerStatus>('voice_download_paraformer');
  }

  downloadSensevoice(): Promise<SenseVoiceStatus> {
    return invoke<SenseVoiceStatus>('voice_download_sensevoice');
  }

  cancelDownload(): Promise<void> {
    return invoke<void>('voice_cancel_download');
  }

  deleteParaformer(): Promise<void> {
    return invoke<void>('voice_delete_paraformer');
  }

  deleteSensevoice(): Promise<void> {
    return invoke<void>('voice_delete_sensevoice');
  }

  installAppleAsset(locale: string): Promise<AppleSpeechStatus> {
    return invoke<AppleSpeechStatus>('voice_install_apple_asset', {locale});
  }

  openModelDir(): Promise<void> {
    return invoke<void>('voice_open_model_dir');
  }

  onLiveUpdate(cb: (payload: VoiceLiveUpdate) => void): Promise<UnlistenFn> {
    return listen<VoiceLiveUpdate>('VOICE_LIVE_UPDATE', (ev) => {
      if (ev.payload) cb(ev.payload);
    });
  }

  onModelProgress(cb: (payload: VoiceModelProgress) => void): Promise<UnlistenFn> {
    return listen<VoiceModelProgress>('VOICE_MODEL_PROGRESS', (ev) => {
      if (ev.payload) cb(ev.payload);
    });
  }
}
