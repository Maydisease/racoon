import {ChangeDetectorRef, Component, OnInit} from '@angular/core';
import {NoteAuditService} from '../../note/audit/note-audit.service';
import {AiProviderKind, NoteLlmConfigView} from '../../note/audit/note-audit.types';
import {CodexHarnessStatus, CodexNewsApi} from '../../note/news/codex-panel/codex-news.api';
import {NewsPredictionSettings} from '../../note/news/codex-panel/news-prediction-settings';
import {AiGateService} from '../../../share/services/ai-gate.service';
import {I18nService} from '../../../share/i18n';

interface LlmProviderPreset {
  id: string;
  label?: string;
  labelKey?: string;
  baseUrl: string;
  model: string;
}

interface AiEngineOption {
  id: AiProviderKind;
  name?: string;
  nameKey?: string;
  badge?: string;
  badgeKey?: string;
  descKey: string;
  available: boolean;
}

@Component({
  selector: 'app-llm',
  templateUrl: 'llm.component.html',
  styleUrls: ['./llm.component.scss'],
})
export class LLMComponent implements OnInit {
  // 全局 AI 总开关与当前引擎
  public aiEnabled = false;
  public selectedProvider: AiProviderKind = 'codex';
  public codexModel = '';
  public initializing = true;
  public switchingEngine: string | null = null;
  public switchBusy = false;

  // 本机 Codex CLI 实时检测状态
  public codexProbing = false;
  public savingModel = false;
  public codexStatus: CodexHarnessStatus | null = null;

  // 自定义 OpenAI 兼容模型配置
  public chatBaseUrl = 'https://api.deepseek.com/v1';
  public chatModel = 'deepseek-chat';
  public chatApiKeyInput = '';
  public hasSavedApiKey = false;
  public apiKeyMasked = '';
  public chatSaving = false;
  public chatTesting = false;
  public chatMsg = '';
  public chatMsgError = false;

  public readonly engineList: AiEngineOption[] = [
    {
      id: 'codex',
      name: 'Codex',
      badgeKey: 'setting.llm.engine.codex.badge',
      descKey: 'setting.llm.engine.codex.desc',
      available: true,
    },
    {
      id: 'claude',
      name: 'Claude',
      badgeKey: 'setting.llm.engine.claude.badge',
      descKey: 'setting.llm.engine.claude.desc',
      available: false,
    },
    {
      id: 'gemini',
      name: 'Gemini / Antigravity',
      badgeKey: 'setting.llm.engine.gemini.badge',
      descKey: 'setting.llm.engine.gemini.desc',
      available: false,
    },
    {
      id: 'custom',
      nameKey: 'setting.llm.engine.custom.name',
      badge: 'API Key',
      descKey: 'setting.llm.engine.custom.desc',
      available: true,
    },
  ];

  public readonly providerPresets: LlmProviderPreset[] = [
    {id: 'deepseek', label: 'DeepSeek', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat'},
    {id: 'openai', label: 'OpenAI', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini'},
    {id: 'siliconflow', labelKey: 'setting.llm.preset.siliconflow', baseUrl: 'https://api.siliconflow.cn/v1', model: 'Qwen/Qwen2.5-7B-Instruct'},
    {id: 'ollama', labelKey: 'setting.llm.preset.ollama', baseUrl: 'http://127.0.0.1:11434/v1', model: 'qwen2.5:7b'},
  ];

  constructor(
    private auditService: NoteAuditService,
    private aiGate: AiGateService,
    private cdr: ChangeDetectorRef,
    private readonly i18n: I18nService,
    readonly predictions: NewsPredictionSettings,
  ) {}

  ngOnInit(): void {
    void this.loadChatConfig().finally(() => {
      this.initializing = false;
      this.cdr.markForCheck();
    });
  }

  get codexReady(): boolean {
    return !this.codexProbing && !!this.codexStatus?.available && !!this.codexStatus?.authenticated;
  }

  get statusPillText(): string {
    if (!this.aiEnabled) {
      return this.i18n.t('setting.llm.stateOff');
    }
    if (this.selectedProvider === 'codex') {
      if (this.codexProbing) return this.i18n.t('setting.llm.pill.codexProbing');
      if (this.codexReady) {
        const label = this.codexStatus?.account_label || this.i18n.t('setting.llm.codex.ready');
        return this.i18n.t('setting.llm.pill.codexReady', {label});
      }
      if (this.codexStatus?.available) return this.i18n.t('setting.llm.pill.codexNeedLogin');
      return this.i18n.t('setting.llm.pill.codexMissing');
    }
    if (this.selectedProvider === 'custom') {
      return this.hasSavedApiKey || this.isLocalUrl(this.chatBaseUrl)
        ? this.i18n.t('setting.llm.pill.customReady', {model: this.chatModel || this.i18n.t('setting.llm.pill.customFallback')})
        : this.i18n.t('setting.llm.pill.customUnconfigured');
    }
    return this.i18n.t('setting.llm.stateOn');
  }

  get statusPillReady(): boolean {
    if (!this.aiEnabled) return false;
    if (this.selectedProvider === 'codex') return this.codexReady;
    if (this.selectedProvider === 'custom') {
      return !!this.chatBaseUrl.trim() && !!this.chatModel.trim() && (this.hasSavedApiKey || this.isLocalUrl(this.chatBaseUrl));
    }
    return false;
  }

  private isLocalUrl(raw: string): boolean {
    try {
      const h = new URL(raw.trim()).hostname.toLowerCase();
      return h === 'localhost' || h === '127.0.0.1' || h === '::1' || h === '[::1]';
    } catch {
      return false;
    }
  }

  private applyView(view: NoteLlmConfigView): void {
    this.aiEnabled = !!view.enabled;
    const p = (view.provider || 'codex').toLowerCase();
    this.selectedProvider = p === 'custom' ? 'custom' : 'codex';
    this.codexModel = view.codexModel || '';
    this.chatBaseUrl = view.baseUrl || 'https://api.deepseek.com/v1';
    this.chatModel = view.model || 'deepseek-chat';
    this.hasSavedApiKey = !!view.hasApiKey;
    this.apiKeyMasked = view.apiKeyMasked || '';
    this.aiGate.publishConfig(view);
  }

  async loadChatConfig(): Promise<void> {
    try {
      const cfg = await this.auditService.getLlmConfig();
      this.applyView(cfg);
      this.cdr.markForCheck();
      if (this.aiEnabled && this.selectedProvider === 'codex') {
        void this.probeCodex();
      }
    } catch {
      // ignore
    }
  }

  async toggleAiEnabled(): Promise<void> {
    if (this.switchBusy) return;
    this.switchBusy = true;
    this.chatMsg = '';
    this.chatMsgError = false;
    const nextEnabled = !this.aiEnabled;
    try {
      const view = await this.auditService.saveLlmConfig({
        enabled: nextEnabled,
        provider: this.selectedProvider,
        codexModel: this.codexModel,
      });
      this.applyView(view);
      if (nextEnabled && this.selectedProvider === 'codex') {
        void this.probeCodex();
      }
    } catch (e: any) {
      this.chatMsg = String(e?.message || e || this.i18n.t('setting.llm.err.saveSwitch'));
      this.chatMsgError = true;
    } finally {
      this.switchBusy = false;
      this.cdr.markForCheck();
    }
  }

  async selectEngine(engine: AiEngineOption): Promise<void> {
    if (!engine.available || !this.aiEnabled || this.switchBusy) {
      return;
    }
    if (this.selectedProvider === engine.id) {
      if (engine.id === 'codex' && !this.codexStatus && !this.codexProbing) {
        void this.probeCodex();
      }
      return;
    }
    this.switchingEngine = engine.id;
    this.switchBusy = true;
    this.chatMsg = '';
    this.chatMsgError = false;
    try {
      const view = await this.auditService.saveLlmConfig({
        enabled: true,
        provider: engine.id,
        codexModel: this.codexModel,
      });
      this.applyView(view);
      if (engine.id === 'codex') {
        void this.probeCodex();
      }
    } catch (e: any) {
      this.chatMsg = String(e?.message || e || this.i18n.t('setting.llm.err.switchEngine'));
      this.chatMsgError = true;
    } finally {
      this.switchingEngine = null;
      this.switchBusy = false;
      this.cdr.markForCheck();
    }
  }

  async probeCodex(ev?: MouseEvent): Promise<void> {
    ev?.stopPropagation();
    if (this.codexProbing) return;
    this.codexProbing = true;
    this.cdr.markForCheck();
    try {
      const st = await CodexNewsApi.probe();
      this.codexStatus = st;
      if (this.codexModel && st.models.length && !st.models.some((m) => m.id === this.codexModel)) {
        this.codexModel = '';
      }
    } catch (err) {
      this.codexStatus = {
        available: false,
        binary_path: null,
        version: null,
        authenticated: false,
        account_label: null,
        default_model: null,
        models: [],
        error: String(err || this.i18n.t('setting.llm.err.probeCodex')),
      };
    } finally {
      this.codexProbing = false;
      this.cdr.markForCheck();
    }
  }

  async onCodexModelChange(nextModel: string): Promise<void> {
    this.savingModel = true;
    this.codexModel = nextModel;
    try {
      const view = await this.auditService.saveLlmConfig({
        enabled: this.aiEnabled,
        provider: 'codex',
        codexModel: nextModel,
      });
      this.applyView(view);
      this.chatMsg = nextModel
        ? this.i18n.t('setting.llm.msg.codexModelSet', {model: nextModel})
        : this.i18n.t('setting.llm.msg.codexModelDefault');
      this.chatMsgError = false;
    } catch (e: any) {
      this.chatMsg = String(e?.message || e || this.i18n.t('setting.llm.err.saveCodexModel'));
      this.chatMsgError = true;
    } finally {
      this.savingModel = false;
      this.cdr.markForCheck();
    }
  }

  applyProviderPreset(p: LlmProviderPreset): void {
    this.chatBaseUrl = p.baseUrl;
    this.chatModel = p.model;
    this.chatMsg = '';
    this.chatMsgError = false;
  }

  async saveChatConfig(): Promise<void> {
    this.chatSaving = true;
    this.chatMsg = '';
    this.chatMsgError = false;
    try {
      const view = await this.auditService.saveLlmConfig({
        enabled: this.aiEnabled,
        provider: 'custom',
        baseUrl: this.chatBaseUrl,
        model: this.chatModel,
        apiKey: this.chatApiKeyInput,
      });
      this.applyView(view);
      this.chatApiKeyInput = '';
      this.chatMsg = this.i18n.t('setting.llm.msg.customSaved');
    } catch (e: any) {
      this.chatMsg = String(e?.message || e || this.i18n.t('setting.llm.err.saveFailed'));
      this.chatMsgError = true;
    } finally {
      this.chatSaving = false;
      this.cdr.markForCheck();
    }
  }

  async testChatConfig(): Promise<void> {
    this.chatTesting = true;
    this.chatMsg = '';
    this.chatMsgError = false;
    try {
      const msg = await this.auditService.testLlmConfig({
        baseUrl: this.chatBaseUrl,
        model: this.chatModel,
        apiKey: this.chatApiKeyInput,
      });
      this.chatMsg = msg;
    } catch (e: any) {
      this.chatMsg = String(e?.message || e || this.i18n.t('setting.llm.err.testFailed'));
      this.chatMsgError = true;
    } finally {
      this.chatTesting = false;
      this.cdr.markForCheck();
    }
  }
}
