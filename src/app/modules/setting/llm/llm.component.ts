import {ChangeDetectorRef, Component, OnInit} from "@angular/core";
import {NoteAuditService} from "../../note/audit/note-audit.service";

interface LlmProviderPreset {
  label: string;
  baseUrl: string;
  model: string;
}

@Component({
  selector: 'app-llm',
  templateUrl: 'llm.component.html',
  styleUrls: ['./llm.component.scss']
})
export class LLMComponent implements OnInit {

  // 通用 OpenAI 兼容 Chat 大模型配置（供笔记 AI 体检、密码箱文本导入等共用）
  public chatBaseUrl = "https://api.deepseek.com/v1";
  public chatModel = "deepseek-chat";
  public chatApiKeyInput = "";
  public hasSavedApiKey = false;
  public apiKeyMasked = "";
  public chatSaving = false;
  public chatTesting = false;
  public chatMsg = "";
  public chatMsgError = false;

  public readonly providerPresets: LlmProviderPreset[] = [
    {label: 'DeepSeek', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat'},
    {label: 'OpenAI', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini'},
    {label: '硅基流动', baseUrl: 'https://api.siliconflow.cn/v1', model: 'Qwen/Qwen2.5-7B-Instruct'},
    {label: '本地 Ollama', baseUrl: 'http://127.0.0.1:11434/v1', model: 'qwen2.5:7b'},
  ];

  constructor(
    private auditService: NoteAuditService,
    private cdr: ChangeDetectorRef,
  ) {
  }

  ngOnInit(): void {
    void this.loadChatConfig();
  }

  async loadChatConfig(): Promise<void> {
    try {
      const cfg = await this.auditService.getLlmConfig();
      this.chatBaseUrl = cfg.baseUrl || "https://api.deepseek.com/v1";
      this.chatModel = cfg.model || "deepseek-chat";
      this.hasSavedApiKey = cfg.hasApiKey;
      this.apiKeyMasked = cfg.apiKeyMasked;
      this.cdr.markForCheck();
    } catch {
      // ignore
    }
  }

  applyProviderPreset(p: LlmProviderPreset): void {
    this.chatBaseUrl = p.baseUrl;
    this.chatModel = p.model;
    this.chatMsg = "";
    this.chatMsgError = false;
  }

  async saveChatConfig(): Promise<void> {
    this.chatSaving = true;
    this.chatMsg = "";
    this.chatMsgError = false;
    try {
      const view = await this.auditService.saveLlmConfig({
        baseUrl: this.chatBaseUrl,
        model: this.chatModel,
        apiKey: this.chatApiKeyInput,
      });
      this.chatBaseUrl = view.baseUrl;
      this.chatModel = view.model;
      this.hasSavedApiKey = view.hasApiKey;
      this.apiKeyMasked = view.apiKeyMasked;
      this.chatApiKeyInput = "";
      this.chatMsg = "对话大模型配置已安全保存";
    } catch (e: any) {
      this.chatMsg = String(e?.message || e || "保存失败");
      this.chatMsgError = true;
    } finally {
      this.chatSaving = false;
      this.cdr.markForCheck();
    }
  }

  async testChatConfig(): Promise<void> {
    this.chatTesting = true;
    this.chatMsg = "";
    this.chatMsgError = false;
    try {
      const msg = await this.auditService.testLlmConfig({
        baseUrl: this.chatBaseUrl,
        model: this.chatModel,
        apiKey: this.chatApiKeyInput,
      });
      this.chatMsg = msg;
    } catch (e: any) {
      this.chatMsg = String(e?.message || e || "连接测试失败");
      this.chatMsgError = true;
    } finally {
      this.chatTesting = false;
      this.cdr.markForCheck();
    }
  }
}
