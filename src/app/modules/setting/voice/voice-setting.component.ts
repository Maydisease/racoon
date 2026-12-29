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
import {I18nService} from '../../../share/i18n';

@Component({
  selector: 'app-voice-setting',
  template: `
    @if (initializing) {
      <racoon-loader mode="page" [label]="'setting.voice.loading' | t" />
    } @else {
    <div class="vs-wrap">
      <!-- Engine & Options -->
      <div class="vs-card">
        <div data-setting="setting.voice.engineHeading" class="vs-sec-head">
          <span class="vs-sec-label">{{ 'setting.voice.engineHeading' | t }} @if (pendingSaves) { <racoon-loader [label]="'setting.voice.savingConfig' | t" /> }</span>
          <span class="vs-sec-hint">{{ 'setting.voice.engineHint' | t }}</span>
        </div>

        <div class="vs-engines">
          <!-- Engine 1: Apple SpeechAnalyzer -->
          <div data-setting="setting.search.appleSpeech"
            class="vs-engine"
            [class.active]="engine === 'apple_speech'"
            (click)="selectEngine('apple_speech')"
          >
            <div class="vs-eng-head">
              <span class="vs-radio" [class.checked]="engine === 'apple_speech'"></span>
              <span class="vs-eng-title">Apple Speech</span>
              <span class="vs-badge" [class.ready]="status?.apple?.installed">
                {{ (status?.apple?.installed ? 'setting.voice.badgeReady' : (status?.apple?.speechAnalyzerAvailable ? 'setting.voice.badgeOnDemand' : 'setting.voice.badgeBuiltin')) | t }}
              </span>
            </div>

            <div class="vs-eng-sub">{{ 'setting.voice.appleSub' | t }}</div>

            <div class="vs-eng-actions" (click)="$event.stopPropagation()">
              <racoon-glass variant="capsule" [segmented]="true" class="vs-seg" cardSpotlightGroup>
                <button
                  type="button"
                  racoonGlass
                  variant="button"
                  tone="ghost"
                  size="xs"
                  spotlightTone="subtle"
                  [active]="locale === 'zh-CN'"
                  (click)="selectLocale('zh-CN')"
                >{{ 'setting.voice.langMandarin' | t }}</button>
                <button
                  type="button"
                  racoonGlass
                  variant="button"
                  tone="ghost"
                  size="xs"
                  spotlightTone="subtle"
                  [active]="locale === 'en-US'"
                  (click)="selectLocale('en-US')"
                >English</button>
              </racoon-glass>

              @if (status?.apple?.speechAnalyzerAvailable && !status?.apple?.installed) {
                <button
                  type="button"
                  racoonGlass
                  variant="button"
                  tone="default"
                  size="xs"
                  [disabled]="installingApple"
                  [busy]="installingApple"
                  (click)="installAppleAsset()"
                >{{ 'setting.voice.preinstall' | t }}</button>
              }
            </div>
          </div>

          <!-- Engine 2: SenseVoice Live 250ms -->
          <div data-setting="setting.voice.sensevoiceTitle"
            class="vs-engine"
            [class.active]="engine === 'sherpa_sensevoice'"
            (click)="selectEngine('sherpa_sensevoice')"
          >
            <div class="vs-eng-head">
              <span class="vs-radio" [class.checked]="engine === 'sherpa_sensevoice'"></span>
              <span class="vs-eng-title">{{ 'setting.voice.sensevoiceTitle' | t }}</span>
              <span class="vs-badge" [class.ready]="status?.sensevoice?.ready">
                {{ status?.sensevoice?.ready ? formatBytes(status?.sensevoice?.diskBytes || 0) : ('setting.voice.badgeNotDownloaded' | t) }}
              </span>
            </div>

            <div class="vs-eng-sub">{{ 'setting.voice.sensevoiceSub' | t }}</div>

            @if (isDownloadingTarget('sensevoice')) {
              <div class="vs-prog" (click)="$event.stopPropagation()">
                <div class="vs-prog-bar">
                  <div class="vs-prog-fill" [style.width.%]="downloadProgress.percent"></div>
                </div>
                <div class="vs-prog-row">
                  @if (downloadProgress.percent === 0) { <racoon-loader [label]="'setting.voice.preparingDownload' | t" /> }
                  <span>{{ downloadProgress.percent.toFixed(0) }}%</span>
                  <button type="button" class="vs-link danger" (click)="cancelDownload()">{{ 'common.cancel' | t }}</button>
                </div>
              </div>
            } @else {
              <div class="vs-eng-actions" (click)="$event.stopPropagation()">
                @if (!status?.sensevoice?.ready) {
                  <button
                    type="button"
                    racoonGlass
                    variant="button"
                    tone="primary"
                    size="xs"
                    [disabled]="downloading"
                    (click)="downloadSensevoice()"
                  >{{ 'setting.voice.downloadSize' | t:{ size: 228 } }}</button>
                } @else {
                  <racoon-glass variant="capsule" [segmented]="true" class="vs-seg" cardSpotlightGroup>
                    <button
                      type="button"
                      racoonGlass
                      variant="button"
                      tone="ghost"
                      size="xs"
                      spotlightTone="subtle"
                      [active]="locale === 'zh-CN'"
                      (click)="selectLocale('zh-CN')"
                    >{{ 'setting.voice.langZhEn' | t }}</button>
                    <button
                      type="button"
                      racoonGlass
                      variant="button"
                      tone="ghost"
                      size="xs"
                      spotlightTone="subtle"
                      [active]="locale === 'en-US'"
                      (click)="selectLocale('en-US')"
                    >EN</button>
                  </racoon-glass>
                  <button type="button" racoonGlass variant="button" tone="danger" size="xs" [busy]="deletingModel === 'sensevoice'" [disabled]="deletingModel === 'sensevoice'" (click)="deleteSensevoice()">{{ 'common.delete' | t }}</button>
                }
              </div>
            }
          </div>

          <!-- Engine 3: Paraformer Bilingual -->
          <div data-setting="setting.voice.paraformerTitle"
            class="vs-engine"
            [class.active]="engine === 'sherpa_paraformer'"
            (click)="selectEngine('sherpa_paraformer')"
          >
            <div class="vs-eng-head">
              <span class="vs-radio" [class.checked]="engine === 'sherpa_paraformer'"></span>
              <span class="vs-eng-title">{{ 'setting.voice.paraformerTitle' | t }}</span>
              <span class="vs-badge" [class.ready]="status?.paraformer?.ready">
                {{ status?.paraformer?.ready ? formatBytes(status?.paraformer?.diskBytes || 0) : ('setting.voice.badgeNotDownloaded' | t) }}
              </span>
            </div>

            <div class="vs-eng-sub">{{ 'setting.voice.paraformerSub' | t }}</div>

            @if (isDownloadingTarget('sherpa_paraformer')) {
              <div class="vs-prog" (click)="$event.stopPropagation()">
                <div class="vs-prog-bar">
                  <div class="vs-prog-fill" [style.width.%]="downloadProgress.percent"></div>
                </div>
                <div class="vs-prog-row">
                  @if (downloadProgress.percent === 0) { <racoon-loader [label]="'setting.voice.preparingDownload' | t" /> }
                  <span>{{ downloadProgress.percent.toFixed(0) }}%</span>
                  <button type="button" class="vs-link danger" (click)="cancelDownload()">{{ 'common.cancel' | t }}</button>
                </div>
              </div>
            } @else {
              <div class="vs-eng-actions" (click)="$event.stopPropagation()" cardSpotlightGroup>
                @if (!status?.paraformer?.ready) {
                  <button
                    type="button"
                    racoonGlass
                    variant="button"
                    tone="primary"
                    size="xs"
                    [disabled]="downloading"
                    (click)="downloadParaformer()"
                  >{{ 'setting.voice.downloadSize' | t:{ size: 226 } }}</button>
                } @else {
                  <button type="button" racoonGlass variant="button" tone="subtle" size="xs" (click)="openModelDir()">{{ 'setting.voice.openDir' | t }}</button>
                  <button type="button" racoonGlass variant="button" tone="danger" size="xs" [busy]="deletingModel === 'paraformer'" [disabled]="deletingModel === 'paraformer'" (click)="deleteParaformer()">{{ 'common.delete' | t }}</button>
                }
              </div>
            }
          </div>
        </div>

        <!-- Stop-time SenseVoice Polish (only shown when using Apple or Paraformer and SenseVoice is ready) -->
        @if (engine !== 'sherpa_sensevoice' && status?.sensevoice?.ready) {
          <div data-setting="setting.voice.refineTitle" class="vs-row">
            <div class="vs-row-info">
              <span class="vs-row-label">{{ 'setting.voice.refineTitle' | t }}</span>
              <span class="vs-row-hint">{{ 'setting.voice.refineHint' | t }}</span>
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
        <div data-setting="setting.voice.saveAudioTitle" class="vs-row">
          <div class="vs-row-info">
            <span class="vs-row-label">{{ 'setting.voice.saveAudioTitle' | t }}</span>
            <span class="vs-row-hint">{{ 'setting.voice.saveAudioHint' | t }}</span>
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
      <div data-setting="setting.voice.testHeading" class="vs-card">
        <div class="vs-test-head">
          <div class="vs-test-left">
            <span class="vs-sec-label">{{ 'setting.voice.testHeading' | t }}</span>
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
              racoonGlass
              variant="button"
              [tone]="testing ? 'danger' : 'primary'"
              size="sm"
              [disabled]="refining"
              [busy]="refining"
              (click)="toggleTestRecording()"
            >
              <span class="vs-mic-dot" [class.pulse]="testing"></span>
              <span>{{ testing ? ('setting.voice.stopTest' | t:{ dur: formatDur(testElapsedMs) }) : ('setting.voice.startTest' | t) }}</span>
            </button>
          </div>
        </div>

        <div class="vs-test-box" [class.empty]="!testConfirmed && !testPartial">
          @if (testConfirmed || testPartial) {
            <span>{{ testConfirmed }}</span><span class="vs-partial">{{ testPartial }}</span>
          } @else {
            <span>{{ 'setting.voice.testPlaceholder' | t }}</span>
          }
        </div>
      </div>
    </div>
    }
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
      color: var(--rc-ink, #E2E8F0);
    }

    .vs-card {
      padding: 16px 18px;
      border-radius: 10px;
      background: var(--rc-settings-card, #25272C);
      box-shadow: var(--rc-settings-shadow, none);
      border: 1px solid rgba(var(--rc-ink-rgb), 0.07);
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
      color: rgba(var(--rc-dim-rgb, 241, 245, 249), 0.92);
      letter-spacing: 0.01em;
    }

    .vs-sec-hint {
      font-size: 11.5px;
      color: rgba(var(--rc-dim-rgb, 186, 198, 218), 0.56);
    }

    .vs-engines {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 10px;
    }

    .vs-engine {
      padding: 12px 13px;
      border-radius: 9px;
      border: 1px solid rgba(var(--rc-ink-rgb), 0.09);
      background: rgba(var(--rc-layer-rgb, 17, 19, 24), 0.55);
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      gap: 9px;
      cursor: pointer;
      transition: border-color .15s ease, background .15s ease;

      &:hover {
        border-color: rgba(var(--rc-ink-rgb), 0.18);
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
      color: rgba(var(--rc-dim-rgb, 186, 198, 218), 0.62);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .vs-radio {
      width: 14px;
      height: 14px;
      border-radius: 50%;
      border: 1.5px solid rgba(var(--rc-dim-rgb, 203, 213, 225), 0.42);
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
      color: var(--rc-ink, #F3F7FD);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .vs-badge {
      margin-left: auto;
      font-size: 10.5px;
      padding: 1px 6px;
      border-radius: 999px;
      background: rgba(var(--rc-dim-rgb, 148, 163, 184), 0.14);
      color: rgba(var(--rc-dim-rgb, 203, 213, 225), 0.8);
      white-space: nowrap;
      flex-shrink: 0;

      &.ready {
        background: rgba(52, 211, 153, 0.15);
        color: var(--rc-positive, #6EE7B7);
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
      align-items: center;
      gap: 2px;
      padding: 2px;
    }

    .vs-prog {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .vs-prog-bar {
      height: 5px;
      border-radius: 999px;
      background: rgba(var(--rc-ink-rgb), 0.1);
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
      color: rgba(var(--rc-dim-rgb, 186, 204, 232), 0.78);
      font-variant-numeric: tabular-nums;
    }

    .vs-link {
      border: none;
      background: none;
      padding: 0;
      font-size: 11.5px;
      cursor: pointer;

      &.danger {
        color: var(--rc-negative, #FCA5A5);
      }
    }

    .vs-row {
      padding-top: 12px;
      border-top: 1px solid rgba(var(--rc-ink-rgb), 0.06);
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
      color: var(--rc-ink, #DCE6F5);
    }

    .vs-row-hint {
      font-size: 11.5px;
      color: rgba(var(--rc-dim-rgb, 186, 198, 218), 0.56);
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
        background: rgba(var(--rc-ink-rgb), 0.16);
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
      color: var(--rc-positive, #A7F3D0);

      &.error {
        background: rgba(248, 113, 113, 0.11);
        border-color: rgba(248, 113, 113, 0.28);
        color: var(--rc-ink, #FECACA);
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
      background: rgba(var(--rc-ink-rgb), 0.06);
      color: rgba(var(--rc-dim-rgb, 203, 213, 225), 0.78);
    }

    .vs-test-right {
      display: inline-flex;
      align-items: center;
      gap: 12px;
    }

    .vs-mic-dot {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      background: #E2E8F0;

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
      border: 1px solid rgba(var(--rc-ink-rgb), 0.06);
      background: rgba(var(--rc-layer-rgb, 15, 17, 22), 0.6);
      font-size: 13.5px;
      line-height: 1.65;
      color: var(--rc-ink, #F3F7FD);
      white-space: pre-wrap;
      word-break: break-word;

      &.empty {
        color: rgba(var(--rc-dim-rgb, 164, 180, 206), 0.42);
        font-size: 12.5px;
      }
    }

    :host-context([data-scheme="dark"][data-settings-nav="sidebar-tree"]) .vs-test-box.empty {
      color: var(--rc-subtle);
    }

    .vs-partial {
      color: var(--rc-link, rgba(147, 197, 253, 0.78));
    }
  `],
})
export class VoiceSettingComponent implements OnInit, OnDestroy {
  status: VoiceStatus | null = null;
  engine: VoiceEngineKind = 'apple_speech';
  locale = 'zh-CN';
  saveAudio = true;
  sensevoiceRefine = true;

  initializing = true;
  pendingSaves = 0;
  deletingModel: 'paraformer' | 'sensevoice' | null = null;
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
    private readonly i18n: I18nService,
  ) {}

  get activeEngineLabel(): string {
    if (this.engine === 'sherpa_sensevoice') {
      const lang = this.locale === 'en-US' ? 'English' : this.i18n.t('setting.voice.langZhEn');
      return `${this.i18n.t('setting.voice.sensevoiceTitle')} · ${lang}`;
    }
    const base =
      this.engine === 'sherpa_paraformer'
        ? this.i18n.t('setting.voice.paraformerTitle')
        : `Apple Speech · ${this.locale === 'en-US' ? 'English' : this.i18n.t('setting.voice.langMandarin')}`;
    return this.sensevoiceRefine && this.status?.sensevoice?.ready
      ? this.i18n.t('setting.voice.withRefineSuffix', {base})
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
    this.initializing = false;
    this.cdr.markForCheck();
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
      this.setMsg(this.i18n.t('setting.voice.needSensevoice'), true);
      return;
    }
    if (next === 'sherpa_paraformer' && !this.status?.paraformer?.ready) {
      this.setMsg(this.i18n.t('setting.voice.needParaformer'), true);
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
    this.pendingSaves++;
    try {
      await this.voice.setConfig(this.engine, this.locale, this.saveAudio, this.sensevoiceRefine);
      this.message = '';
      await this.refreshStatus();
    } catch (err) {
      this.setMsg(this.i18n.t('setting.voice.saveFailed', {err: String(err)}), true);
    } finally {
      this.pendingSaves--;
      this.cdr.markForCheck();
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
      this.setMsg(this.i18n.t('setting.voice.paraformerReady'), false);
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
      this.setMsg(this.i18n.t('setting.voice.sensevoiceReady'), false);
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
    this.deletingModel = 'paraformer';
    try {
      await this.voice.deleteParaformer();
      if (this.engine === 'sherpa_paraformer') {
        this.engine = 'apple_speech';
        await this.voice.setConfig(this.engine, this.locale, this.saveAudio, this.sensevoiceRefine);
      }
      await this.refreshStatus();
      this.setMsg(this.i18n.t('setting.voice.paraformerDeleted'), false);
    } catch (err) {
      this.setMsg(String(err), true);
    } finally {
      this.deletingModel = null;
      this.cdr.markForCheck();
    }
  }

  async deleteSensevoice(): Promise<void> {
    this.deletingModel = 'sensevoice';
    try {
      await this.voice.deleteSensevoice();
      if (this.engine === 'sherpa_sensevoice') {
        this.engine = 'apple_speech';
        await this.voice.setConfig(this.engine, this.locale, this.saveAudio, this.sensevoiceRefine);
      }
      await this.refreshStatus();
      this.setMsg(this.i18n.t('setting.voice.sensevoiceDeleted'), false);
    } catch (err) {
      this.setMsg(String(err), true);
    } finally {
      this.deletingModel = null;
      this.cdr.markForCheck();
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
      this.setMsg(this.i18n.t('setting.voice.appleReady'), false);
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
