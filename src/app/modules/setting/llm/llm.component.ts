import {ChangeDetectorRef, Component, OnInit} from '@angular/core';
import {NoteAuditService} from '../../note/audit/note-audit.service';
import {AiProviderKind, NoteLlmConfigView} from '../../note/audit/note-audit.types';
import {CodexHarnessStatus, CodexNewsApi} from '../../note/news/codex-panel/codex-news.api';
import {AiGateService} from '../../../share/services/ai-gate.service';

interface LlmProviderPreset {
  label: string;
  baseUrl: string;
  model: string;
}

interface AiEngineOption {
  id: AiProviderKind;
  name: string;
  badge?: string;
  desc: string;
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
  public switchBusy = false;

  // 本机 Codex CLI 实时检测状态
  public codexProbing = false;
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
      badge: '推荐 · 本机',
      desc: '接入本机已安装的 Codex CLI（隔离只读沙盒），统一驱动日报伴读、密码库文本导入与笔记 AI 清理。',
      available: true,
    },
    {
      id: 'claude',
      name: 'Claude',
      badge: '即将支持',
      desc: '接入本机 Claude Code CLI 引擎，敬请期待。',
      available: false,
    },
    {
      id: 'gemini',
      name: 'Gemini / Antigravity',
      badge: '即将支持',
      desc: '接入本机 Gemini / Antigravity 引擎，敬请期待。',
      available: false,
    },
    {
      id: 'custom',
      name: '自定义模型（OpenAI 兼容接口）',
      badge: 'API Key',
      desc: '使用 DeepSeek、OpenAI、硅基流动或本地 Ollama 的 OpenAI 兼容接口（本地地址自动跳过系统代理）。',
      available: true,
    },
  ];

  public readonly providerPresets: LlmProviderPreset[] = [
    {label: 'DeepSeek', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat'},
    {label: 'OpenAI', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini'},
    {label: '硅基流动', baseUrl: 'https://api.siliconflow.cn/v1', model: 'Qwen/Qwen2.5-7B-Instruct'},
    {label: '本地 Ollama', baseUrl: 'http://127.0.0.1:11434/v1', model: 'qwen2.5:7b'},
  ];

  constructor(
    private auditService: NoteAuditService,
    private aiGate: AiGateService,
    private cdr: ChangeDetectorRef,
  ) {}

  ngOnInit(): void {
    void this.loadChatConfig();
  }

  get codexReady(): boolean {
    return !this.codexProbing && !!this.codexStatus?.available && !!this.codexStatus?.authenticated;
  }

  get statusPillText(): string {
    if (!this.aiEnabled) {
      return '已关闭';
    }
    if (this.selectedProvider === 'codex') {
      if (this.codexProbing) return '已开启 · 检测 Codex 中…';
      if (this.codexReady) {
        return `已开启 · Codex (${this.codexStatus?.account_label || '已就绪'})`;
      }
      if (this.codexStatus?.available) return '已开启 · Codex 待登录';
      return '已开启 · 未检测到 Codex';
    }
    if (this.selectedProvider === 'custom') {
      return this.hasSavedApiKey || this.isLocalUrl(this.chatBaseUrl)
        ? `已开启 · ${this.chatModel || '自定义模型'}`
        : '已开启 · 待配置自定义模型';
    }
    return '已开启';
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
      this.chatMsg = String(e?.message || e || '保存开关状态失败');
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
      this.chatMsg = String(e?.message || e || '切换引擎失败');
      this.chatMsgError = true;
    } finally {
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
        error: String(err || '检测本机 Codex 失败'),
      };
    } finally {
      this.codexProbing = false;
      this.cdr.markForCheck();
    }
  }

  async onCodexModelChange(nextModel: string): Promise<void> {
    this.codexModel = nextModel;
    try {
      const view = await this.auditService.saveLlmConfig({
        enabled: this.aiEnabled,
        provider: 'codex',
        codexModel: nextModel,
      });
      this.applyView(view);
      this.chatMsg = nextModel ? `已切换 Codex 默认模型为 ${nextModel}` : '已恢复使用 Codex 本机默认模型';
      this.chatMsgError = false;
    } catch (e: any) {
      this.chatMsg = String(e?.message || e || '保存 Codex 模型失败');
      this.chatMsgError = true;
    } finally {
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
      this.chatMsg = '自定义模型配置已安全保存';
    } catch (e: any) {
      this.chatMsg = String(e?.message || e || '保存失败');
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
      this.chatMsg = String(e?.message || e || '连接测试失败');
      this.chatMsgError = true;
    } finally {
      this.chatTesting = false;
      this.cdr.markForCheck();
    }
  }
}
