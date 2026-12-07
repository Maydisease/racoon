import {ChangeDetectorRef, Component, NgZone, OnDestroy, OnInit} from '@angular/core';
import {UnlistenFn} from '@tauri-apps/api/event';
import {
  VoiceEngineKind,
  VoiceLiveUpdate,
  VoiceModelProgress,
  VoiceService,
  VoiceStatus,
  formatVoiceBytes,
  formatVoiceDuration,
} from '../../whiteboard/voice.service';

@Component({
  selector: 'app-voice-setting',
  template: `
    <div class="vs-wrap">
      <!-- Engine & Options -->
      <div class="vs-card">
        <div class="vs-sec-head">
          <span class="vs-sec-label">语音引擎</span>
          <span class="vs-sec-hint">全离线本地转写，可随时切换对比</span>
        </div>

        <div class="vs-engines">
          <!-- Engine 1: Apple SpeechAnalyzer -->
          <div
            class="vs-engine"
            [class.active]="engine === 'apple_speech'"
            (click)="selectEngine('apple_speech')"
          >
            <div class="vs-eng-head">
              <span class="vs-radio" [class.checked]="engine === 'apple_speech'"></span>
              <span class="vs-eng-title">Apple Speech</span>
              <span class="vs-badge" [class.ready]="status?.apple?.installed">
                {{ status?.apple?.installed ? '已就绪' : (status?.apple?.speechAnalyzerAvailable ? '按需' : '内置') }}
              </span>
            </div>

            <div class="vs-eng-sub">macOS 26 原生 · 零体积</div>

            <div class="vs-eng-actions" (click)="$event.stopPropagation()">
              <div class="vs-seg">
                <button
                  type="button"
                  [class.active]="locale === 'zh-CN'"
                  (click)="selectLocale('zh-CN')"
                >普通话</button>
                <button
                  type="button"
                  [class.active]="locale === 'en-US'"
                  (click)="selectLocale('en-US')"
                >English</button>
              </div>

              @if (status?.apple?.speechAnalyzerAvailable && !status?.apple?.installed) {
                <button
                  type="button"
                  class="vs-btn"
                  [disabled]="installingApple"
                  (click)="installAppleAsset()"
                >{{ installingApple ? '准备中…' : '预装' }}</button>
              }
            </div>
          </div>

          <!-- Engine 2: SenseVoice Live 250ms -->
          <div
            class="vs-engine"
            [class.active]="engine === 'sherpa_sensevoice'"
            (click)="selectEngine('sherpa_sensevoice')"
          >
            <div class="vs-eng-head">
              <span class="vs-radio" [class.checked]="engine === 'sherpa_sensevoice'"></span>
              <span class="vs-eng-title">SenseVoice 极速</span>
              <span class="vs-badge" [class.ready]="status?.sensevoice?.ready">
                {{ status?.sensevoice?.ready ? formatBytes(status?.sensevoice?.diskBytes || 0) : '未下载' }}
              </span>
            </div>

            <div class="vs-eng-sub">250ms 滑窗 · 自动标点</div>

            @if (isDownloadingTarget('sensevoice')) {
              <div class="vs-prog" (click)="$event.stopPropagation()">
                <div class="vs-prog-bar">
                  <div class="vs-prog-fill" [style.width.%]="downloadProgress.percent"></div>
                </div>
                <div class="vs-prog-row">
                  <span>{{ downloadProgress.percent.toFixed(0) }}%</span>
                  <button type="button" class="vs-link danger" (click)="cancelDownload()">取消</button>
                </div>
              </div>
            } @else {
              <div class="vs-eng-actions" (click)="$event.stopPropagation()">
                @if (!status?.sensevoice?.ready) {
                  <button
                    type="button"
                    class="vs-btn primary"
                    [disabled]="downloading"
                    (click)="downloadSensevoice()"
                  >下载 (~228 MB)</button>
                } @else {
                  <div class="vs-seg">
                    <button
                      type="button"
                      [class.active]="locale === 'zh-CN'"
                      (click)="selectLocale('zh-CN')"
                    >中英</button>
                    <button
                      type="button"
                      [class.active]="locale === 'en-US'"
                      (click)="selectLocale('en-US')"
                    >EN</button>
                  </div>
                  <button type="button" class="vs-btn danger" (click)="deleteSensevoice()">删除</button>
                }
              </div>
            }
          </div>

          <!-- Engine 3: Paraformer Bilingual -->
          <div
            class="vs-engine"
            [class.active]="engine === 'sherpa_paraformer'"
            (click)="selectEngine('sherpa_paraformer')"
          >
            <div class="vs-eng-head">
              <span class="vs-radio" [class.checked]="engine === 'sherpa_paraformer'"></span>
              <span class="vs-eng-title">Paraformer 流式</span>
              <span class="vs-badge" [class.ready]="status?.paraformer?.ready">
                {{ status?.paraformer?.ready ? formatBytes(status?.paraformer?.diskBytes || 0) : '未下载' }}
              </span>
            </div>

            <div class="vs-eng-sub">600ms 块流式 · 中英双语</div>

            @if (isDownloadingTarget('sherpa_paraformer')) {
              <div class="vs-prog" (click)="$event.stopPropagation()">
                <div class="vs-prog-bar">
                  <div class="vs-prog-fill" [style.width.%]="downloadProgress.percent"></div>
                </div>
                <div class="vs-prog-row">
                  <span>{{ downloadProgress.percent.toFixed(0) }}%</span>
                  <button type="button" class="vs-link danger" (click)="cancelDownload()">取消</button>
                </div>
              </div>
            } @else {
              <div class="vs-eng-actions" (click)="$event.stopPropagation()">
                @if (!status?.paraformer?.ready) {
                  <button
                    type="button"
                    class="vs-btn primary"
                    [disabled]="downloading"
                    (click)="downloadParaformer()"
                  >下载 (~226 MB)</button>
                } @else {
                  <button type="button" class="vs-btn" (click)="openModelDir()">目录</button>
                  <button type="button" class="vs-btn danger" (click)="deleteParaformer()">删除</button>
                }
              </div>
            }
          </div>
        </div>

        <!-- Stop-time SenseVoice Polish (only shown when using Apple or Paraformer and SenseVoice is ready) -->
        @if (engine !== 'sherpa_sensevoice' && status?.sensevoice?.ready) {
          <div class="vs-row">
            <div class="vs-row-info">
              <span class="vs-row-label">停止时用 SenseVoice 精修</span>
              <span class="vs-row-hint">仅在结束录音瞬间 0.1s 补全标点与纠错，不影响说话时的流畅度</span>
            </div>
            <label class="vs-switch">
              <input
                type="checkbox"
                [checked]="sensevoiceRefine"
                (change)="onToggleSensevoiceRefine($event)"
              />
              <span class="vs-switch-track"></span>
            </label>
          </div>
        }

        <!-- Audio Retention Switch -->
        <div class="vs-row">
          <div class="vs-row-info">
            <span class="vs-row-label">保留原音回放</span>
            <span class="vs-row-hint">录音后在便签底部附带 .m4a 语音条，方便回听与随看板备份</span>
          </div>
          <label class="vs-switch">
            <input type="checkbox" [checked]="saveAudio" (change)="onToggleSaveAudio($event)" />
            <span class="vs-switch-track"></span>
          </label>
        </div>

        @if (message) {
          <div class="vs-msg" [class.error]="isError">{{ message }}</div>
        }
      </div>

      <!-- Compact Live Test -->
      <div class="vs-card">
        <div class="vs-test-head">
          <div class="vs-test-left">
            <span class="vs-sec-label">试说测试</span>
            <span class="vs-engine-chip">{{ activeEngineLabel }}</span>
          </div>
          <div class="vs-test-right">
            @if (testing) {
              <div class="vs-meter" aria-hidden="true">
                @for (bar of meterBars; track $index) {
                  <span class="vs-meter-col" [style.height.%]="bar"></span>
                }
              </div>
            }
            <button
              type="button"
              class="vs-mic-btn"
              [class.recording]="testing"
              [disabled]="refining"
              (click)="toggleTestRecording()"
            >
              <span class="vs-mic-dot" [class.pulse]="testing"></span>
              <span>{{ refining ? '精修中…' : (testing ? ('停止 · ' + formatDur(testElapsedMs)) : '开始试说') }}</span>
            </button>
          </div>
        </div>

        <div class="vs-test-box" [class.empty]="!testConfirmed && !testPartial">
          @if (testConfirmed || testPartial) {
            <span>{{ testConfirmed }}</span><span class="vs-partial">{{ testPartial }}</span>
          } @else {
            <span>点击「开始试说」实时转写，可切换上方引擎直接对比出字速度与准确度…</span>
          }
        </div>
      </div>
    </div>
  `,
  styles: [`
    :host {
      display: block;
      width: 100%;
    }

    .vs-wrap {
      width: 100%;
      display: flex;
      flex-direction: column;
      gap: 14px;
      color: #E2E8F0;
    }

    .vs-card {
      padding: 16px 18px;
      border-radius: 10px;
      background: #25272C;
      border: 1px solid rgba(255, 255, 255, 0.07);
      display: flex;
      flex-direction: column;
      gap: 14px;
    }

    .vs-sec-head {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 12px;
    }

    .vs-sec-label {
      font-size: 13px;
      font-weight: 600;
      color: rgba(241, 245, 249, 0.92);
      letter-spacing: 0.01em;
    }

    .vs-sec-hint {
      font-size: 11.5px;
      color: rgba(186, 198, 218, 0.56);
    }

    .vs-engines {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 10px;
    }

    .vs-engine {
      padding: 12px 13px;
      border-radius: 9px;
      border: 1px solid rgba(255, 255, 255, 0.09);
      background: rgba(17, 19, 24, 0.55);
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      gap: 9px;
      cursor: pointer;
      transition: border-color .15s ease, background .15s ease;

      &:hover {
        border-color: rgba(255, 255, 255, 0.18);
      }

      &.active {
        border-color: rgba(83, 155, 245, 0.72);
        background: rgba(83, 155, 245, 0.09);
      }
    }

    .vs-eng-head {
      display: flex;
      align-items: center;
      gap: 6px;
      min-width: 0;
    }

    .vs-eng-sub {
      font-size: 11.5px;
      color: rgba(186, 198, 218, 0.62);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .vs-radio {
      width: 14px;
      height: 14px;
      border-radius: 50%;
      border: 1.5px solid rgba(203, 213, 225, 0.42);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;

      &.checked {
        border-color: #539BF5;
        &::after {
          content: '';
          width: 6px;
          height: 6px;
          border-radius: 50%;
          background: #539BF5;
        }
      }
    }

    .vs-eng-title {
      font-size: 13px;
      font-weight: 600;
      color: #F3F7FD;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .vs-badge {
      margin-left: auto;
      font-size: 10.5px;
      padding: 1px 6px;
      border-radius: 999px;
      background: rgba(148, 163, 184, 0.14);
      color: rgba(203, 213, 225, 0.8);
      white-space: nowrap;
      flex-shrink: 0;

      &.ready {
        background: rgba(52, 211, 153, 0.15);
        color: #6EE7B7;
      }
    }

    .vs-eng-actions {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      min-height: 26px;
    }

    .vs-seg {
      display: inline-flex;
      padding: 2px;
      border-radius: 6px;
      background: rgba(255, 255, 255, 0.05);
      border: 1px solid rgba(255, 255, 255, 0.08);

      button {
        height: 22px;
        padding: 0 8px;
        border: none;
        border-radius: 4px;
        background: transparent;
        color: rgba(203, 213, 225, 0.72);
        font-size: 11px;
        cursor: pointer;

        &.active {
          background: rgba(83, 155, 245, 0.28);
          color: #F0F7FF;
        }
      }
    }

    .vs-btn {
      height: 26px;
      padding: 0 9px;
      border-radius: 6px;
      border: 1px solid rgba(255, 255, 255, 0.12);
      background: rgba(255, 255, 255, 0.05);
      color: #DCE6F5;
      font-size: 11.5px;
      cursor: pointer;
      white-space: nowrap;

      &:hover:not(:disabled) {
        background: rgba(255, 255, 255, 0.11);
      }

      &:disabled {
        opacity: .5;
        cursor: default;
      }

      &.primary {
        background: #3B82F6;
        border-color: transparent;
        color: #FFFFFF;
        &:hover:not(:disabled) {
          background: #2563EB;
        }
      }

      &.danger {
        color: #FCA5A5;
        border-color: rgba(248, 113, 113, 0.28);
        background: rgba(239, 68, 68, 0.1);
        &:hover:not(:disabled) {
          background: rgba(239, 68, 68, 0.2);
        }
      }
    }

    .vs-prog {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .vs-prog-bar {
      height: 5px;
      border-radius: 999px;
      background: rgba(255, 255, 255, 0.1);
      overflow: hidden;
    }

    .vs-prog-fill {
      height: 100%;
      border-radius: 999px;
      background: #539BF5;
      transition: width .16s linear;
    }

    .vs-prog-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-size: 11px;
      color: rgba(186, 204, 232, 0.78);
      font-variant-numeric: tabular-nums;
    }

    .vs-link {
      border: none;
      background: none;
      padding: 0;
      font-size: 11.5px;
      cursor: pointer;

      &.danger {
        color: #FCA5A5;
      }
    }

    .vs-row {
      padding-top: 12px;
      border-top: 1px solid rgba(255, 255, 255, 0.06);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
    }

    .vs-row-info {
      display: flex;
      flex-direction: column;
      gap: 2px;
      min-width: 0;
    }

    .vs-row-label {
      font-size: 13px;
      color: #DCE6F5;
    }

    .vs-row-hint {
      font-size: 11.5px;
      color: rgba(186, 198, 218, 0.56);
    }

    .vs-switch {
      position: relative;
      display: inline-flex;
      flex-shrink: 0;
      cursor: pointer;

      input {
        opacity: 0;
        width: 0;
        height: 0;
      }

      .vs-switch-track {
        width: 36px;
        height: 20px;
        border-radius: 999px;
        background: rgba(255, 255, 255, 0.16);
        transition: background 0.18s ease;
        position: relative;

        &::after {
          content: '';
          position: absolute;
          top: 2px;
          left: 2px;
          width: 16px;
          height: 16px;
          border-radius: 50%;
          background: #FFFFFF;
          transition: transform 0.18s ease;
        }
      }

      input:checked + .vs-switch-track {
        background: #3B82F6;
        &::after {
          transform: translateX(16px);
        }
      }
    }

    .vs-msg {
      padding: 7px 10px;
      border-radius: 7px;
      font-size: 12px;
      background: rgba(52, 211, 153, 0.1);
      border: 1px solid rgba(52, 211, 153, 0.24);
      color: #A7F3D0;

      &.error {
        background: rgba(248, 113, 113, 0.11);
        border-color: rgba(248, 113, 113, 0.28);
        color: #FECACA;
      }
    }

    .vs-test-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }

    .vs-test-left {
      display: inline-flex;
      align-items: center;
      gap: 8px;
    }

    .vs-engine-chip {
      font-size: 11px;
      padding: 2px 8px;
      border-radius: 999px;
      background: rgba(255, 255, 255, 0.06);
      color: rgba(203, 213, 225, 0.78);
    }

    .vs-test-right {
      display: inline-flex;
      align-items: center;
      gap: 12px;
    }

    .vs-mic-btn {
      height: 30px;
      padding: 0 12px;
      border-radius: 999px;
      border: 1px solid rgba(83, 155, 245, 0.45);
      background: rgba(83, 155, 245, 0.18);
      color: #F0F7FF;
      font-size: 12px;
      font-weight: 500;
      display: inline-flex;
      align-items: center;
      gap: 7px;
      cursor: pointer;

      &:hover:not(:disabled) {
        background: rgba(83, 155, 245, 0.28);
      }

      &.recording {
        border-color: rgba(244, 63, 94, 0.6);
        background: rgba(244, 63, 94, 0.2);
        color: #FFE4E8;
      }
    }

    .vs-mic-dot {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      background: #539BF5;

      &.pulse {
        background: #FB7185;
        box-shadow: 0 0 0 3px rgba(244, 63, 94, 0.28);
      }
    }

    .vs-meter {
      height: 16px;
      display: inline-flex;
      align-items: flex-end;
      gap: 2.5px;
    }

    .vs-meter-col {
      width: 2.5px;
      min-height: 3px;
      border-radius: 2px;
      background: #539BF5;
      transition: height .06s linear;
    }

    .vs-test-box {
      min-height: 76px;
      padding: 12px 14px;
      border-radius: 8px;
      border: 1px solid rgba(255, 255, 255, 0.06);
      background: rgba(15, 17, 22, 0.6);
      font-size: 13.5px;
      line-height: 1.65;
      color: #F3F7FD;
      white-space: pre-wrap;
      word-break: break-word;

      &.empty {
        color: rgba(164, 180, 206, 0.42);
        font-size: 12.5px;
      }
    }

    .vs-partial {
      color: rgba(147, 197, 253, 0.78);
    }
  `],
})
export class VoiceSettingComponent implements OnInit, OnDestroy {
  status: VoiceStatus | null = null;
  engine: VoiceEngineKind = 'apple_speech';
  locale = 'zh-CN';
  saveAudio = true;
  sensevoiceRefine = true;

  downloading = false;
  downloadingTarget: string | null = null;
  installingApple = false;
  downloadProgress: VoiceModelProgress = {
    target: '',
    stage: '',
    downloadedBytes: 0,
    totalBytes: 0,
    percent: 0,
    message: '',
  };

  testing = false;
  refining = false;
  testSessionId = '';
  testConfirmed = '';
  testPartial = '';
  testElapsedMs = 0;
  meterBars: number[] = Array(12).fill(14);

  message = '';
  isError = false;

  private unlistenLive: UnlistenFn | null = null;
  private unlistenProg: UnlistenFn | null = null;

  constructor(
    private voice: VoiceService,
    private zone: NgZone,
    private cdr: ChangeDetectorRef,
  ) {}

  get activeEngineLabel(): string {
    if (this.engine === 'sherpa_sensevoice') {
      return `SenseVoice 极速 · ${this.locale === 'en-US' ? 'English' : '中英'}`;
    }
    const base =
      this.engine === 'sherpa_paraformer'
        ? 'Paraformer 流式'
        : `Apple Speech · ${this.locale === 'en-US' ? 'English' : '普通话'}`;
    return this.sensevoiceRefine && this.status?.sensevoice?.ready
      ? `${base} + 停止精修`
      : base;
  }

  isDownloadingTarget(target: string): boolean {
    return this.downloading && this.downloadingTarget === target;
  }

  formatBytes(b: number): string {
    return formatVoiceBytes(b);
  }

  formatDur(ms: number): string {
    return formatVoiceDuration(ms);
  }

  async ngOnInit(): Promise<void> {
    await this.refreshStatus();
    void this.voice.prewarm().catch(() => {});
    this.unlistenLive = await this.voice.onLiveUpdate((ev) => {
      this.zone.run(() => this.handleLiveUpdate(ev));
    });
    this.unlistenProg = await this.voice.onModelProgress((p) => {
      this.zone.run(() => {
        this.downloadProgress = p;
        this.cdr.markForCheck();
      });
    });
  }

  ngOnDestroy(): void {
    if (this.testing) {
      void this.voice.cancel();
    }
    this.unlistenLive?.();
    this.unlistenProg?.();
  }

  async refreshStatus(): Promise<void> {
    try {
      const st = await this.voice.getStatus();
      this.status = st;
      this.engine =
        st.config.engine === 'sherpa_sensevoice'
          ? 'sherpa_sensevoice'
          : st.config.engine === 'sherpa_paraformer'
            ? 'sherpa_paraformer'
            : 'apple_speech';
      this.locale = st.config.locale || 'zh-CN';
      this.saveAudio = st.config.saveAudio;
      this.sensevoiceRefine = st.config.sensevoiceRefine ?? true;
      this.downloading = st.downloading;
      this.downloadingTarget = st.downloadingTarget || null;
      this.cdr.markForCheck();
    } catch (err) {
      this.setMsg(String(err), true);
    }
  }

  async selectEngine(next: VoiceEngineKind): Promise<void> {
    if (this.testing) {
      await this.voice.cancel();
      this.testing = false;
    }
    if (next === 'sherpa_sensevoice' && !this.status?.sensevoice?.ready) {
      this.setMsg('请先下载 SenseVoice 模型', true);
      return;
    }
    if (next === 'sherpa_paraformer' && !this.status?.paraformer?.ready) {
      this.setMsg('请先下载 Paraformer 模型', true);
      return;
    }
    this.engine = next;
    await this.persistConfig();
  }

  async selectLocale(loc: string): Promise<void> {
    this.locale = loc;
    await this.persistConfig();
    await this.refreshStatus();
  }

  async onToggleSaveAudio(event: Event): Promise<void> {
    this.saveAudio = (event.target as HTMLInputElement).checked;
    await this.persistConfig();
  }

  async onToggleSensevoiceRefine(event: Event): Promise<void> {
    this.sensevoiceRefine = (event.target as HTMLInputElement).checked;
    await this.persistConfig();
  }

  private async persistConfig(): Promise<void> {
    try {
      await this.voice.setConfig(this.engine, this.locale, this.saveAudio, this.sensevoiceRefine);
      this.message = '';
      await this.refreshStatus();
    } catch (err) {
      this.setMsg(`保存失败：${err}`, true);
    }
  }

  async downloadParaformer(): Promise<void> {
    if (this.downloading) return;
    this.downloading = true;
    this.downloadingTarget = 'sherpa_paraformer';
    this.downloadProgress = {
      target: 'sherpa_paraformer',
      stage: 'start',
      downloadedBytes: 0,
      totalBytes: 0,
      percent: 1,
      message: '',
    };
    this.message = '';
    this.cdr.markForCheck();
    try {
      await this.voice.downloadParaformer();
      this.downloading = false;
      this.downloadingTarget = null;
      this.engine = 'sherpa_paraformer';
      await this.voice.setConfig(this.engine, this.locale, this.saveAudio, this.sensevoiceRefine);
      await this.refreshStatus();
      this.setMsg('Paraformer 已就绪并切换为当前引擎', false);
    } catch (err) {
      this.downloading = false;
      this.downloadingTarget = null;
      this.setMsg(String(err), true);
      await this.refreshStatus();
    }
  }

  async downloadSensevoice(): Promise<void> {
    if (this.downloading) return;
    this.downloading = true;
    this.downloadingTarget = 'sensevoice';
    this.downloadProgress = {
      target: 'sensevoice',
      stage: 'start',
      downloadedBytes: 0,
      totalBytes: 0,
      percent: 1,
      message: '',
    };
    this.message = '';
    this.cdr.markForCheck();
    try {
      await this.voice.downloadSensevoice();
      this.downloading = false;
      this.downloadingTarget = null;
      this.engine = 'sherpa_sensevoice';
      await this.voice.setConfig(this.engine, this.locale, this.saveAudio, this.sensevoiceRefine);
      await this.refreshStatus();
      this.setMsg('SenseVoice 极速流式已就绪并切换为当前引擎', false);
    } catch (err) {
      this.downloading = false;
      this.downloadingTarget = null;
      this.setMsg(String(err), true);
      await this.refreshStatus();
    }
  }

  async cancelDownload(): Promise<void> {
    await this.voice.cancelDownload();
    this.downloading = false;
    this.downloadingTarget = null;
    this.message = '';
    this.cdr.markForCheck();
  }

  async deleteParaformer(): Promise<void> {
    try {
      await this.voice.deleteParaformer();
      if (this.engine === 'sherpa_paraformer') {
        this.engine = 'apple_speech';
        await this.voice.setConfig(this.engine, this.locale, this.saveAudio, this.sensevoiceRefine);
      }
      await this.refreshStatus();
      this.setMsg('已删除 Paraformer 模型', false);
    } catch (err) {
      this.setMsg(String(err), true);
    }
  }

  async deleteSensevoice(): Promise<void> {
    try {
      await this.voice.deleteSensevoice();
      if (this.engine === 'sherpa_sensevoice') {
        this.engine = 'apple_speech';
        await this.voice.setConfig(this.engine, this.locale, this.saveAudio, this.sensevoiceRefine);
      }
      await this.refreshStatus();
      this.setMsg('已删除 SenseVoice 模型', false);
    } catch (err) {
      this.setMsg(String(err), true);
    }
  }

  async openModelDir(): Promise<void> {
    try {
      await this.voice.openModelDir();
    } catch (err) {
      this.setMsg(String(err), true);
    }
  }

  async installAppleAsset(): Promise<void> {
    if (this.installingApple) return;
    this.installingApple = true;
    this.message = '';
    this.cdr.markForCheck();
    try {
      await this.voice.installAppleAsset(this.locale);
      await this.refreshStatus();
      this.setMsg('系统语音模型已就绪', false);
    } catch (err) {
      this.setMsg(String(err), true);
    } finally {
      this.installingApple = false;
      this.cdr.markForCheck();
    }
  }

  async toggleTestRecording(): Promise<void> {
    if (this.testing) {
      this.refining = true;
      this.cdr.markForCheck();
      try {
        const res = await this.voice.stop();
        this.testing = false;
        this.refining = false;
        this.testConfirmed = res.text || this.testConfirmed;
        this.testPartial = '';
        this.meterBars = Array(12).fill(14);
        this.cdr.markForCheck();
      } catch (err) {
        this.testing = false;
        this.refining = false;
        this.setMsg(String(err), true);
      }
      return;
    }

    this.testing = true;
    this.testSessionId = '';
    this.testConfirmed = '';
    this.testPartial = '';
    this.testElapsedMs = 0;
    this.message = '';
    this.cdr.markForCheck();
    try {
      const started = await this.voice.start({
        engine: this.engine,
        locale: this.locale,
        saveAudio: false,
      });
      this.testSessionId = started.sessionId;
      this.cdr.markForCheck();
    } catch (err) {
      this.testing = false;
      this.setMsg(String(err), true);
    }
  }

  private handleLiveUpdate(ev: VoiceLiveUpdate): void {
    if (!this.testing && !this.refining) return;
    if (this.testSessionId && ev.sessionId !== this.testSessionId) return;
    this.testConfirmed = ev.confirmedText;
    this.testPartial = ev.partialText;
    this.testElapsedMs = ev.elapsedMs;
    if (ev.state === 'refining') {
      this.refining = true;
    }
    const lvl = Math.max(0.08, Math.min(1, ev.level || 0));
    this.meterBars = this.meterBars.map((_, idx) => {
      const wave = 0.65 + 0.35 * Math.sin(Date.now() * 0.015 + idx * 0.7);
      return Math.round(Math.max(14, Math.min(100, lvl * 100 * wave)));
    });
    if (ev.error) {
      this.setMsg(ev.error, true);
    }
    this.cdr.markForCheck();
  }

  private setMsg(text: string, error: boolean): void {
    this.message = text;
    this.isError = error;
    this.cdr.markForCheck();
  }
}
