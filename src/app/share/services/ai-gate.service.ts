import {Injectable} from '@angular/core';
import {Router} from '@angular/router';
import {dialog} from '@tauri-apps/api';
import {invoke} from '@tauri-apps/api/tauri';
import {BehaviorSubject} from 'rxjs';
import {NoteLlmConfigView} from '../../modules/note/audit/note-audit.types';

function hasTauriIpc(): boolean {
  return typeof window !== 'undefined' && Boolean((window as any).__TAURI_IPC__);
}

/**
 * 全应用统一 AI 开关与引擎守卫服务。
 *
 * 规则：
 * 1. 全局 AI 开关默认关闭；关闭时禁止进入或触发任何 AI 能力（日报伴读、密码库 AI 导入、笔记 AI 清理）。
 * 2. 用户点击任何 AI 入口时统一调用 `ensureEnabled(featureName)`：
 *    - 若未开启或当前所选引擎未就绪，弹窗提醒并一键引导至「设置 → AI 助手」。
 */
@Injectable({providedIn: 'root'})
export class AiGateService {
  readonly config$ = new BehaviorSubject<NoteLlmConfigView | null>(null);

  constructor(private router: Router) {}

  async refreshConfig(): Promise<NoteLlmConfigView | null> {
    if (!hasTauriIpc()) {
      return this.config$.value;
    }
    try {
      const cfg = await invoke<NoteLlmConfigView>('note_audit_get_llm_config');
      this.config$.next(cfg);
      return cfg;
    } catch {
      return this.config$.value;
    }
  }

  publishConfig(cfg: NoteLlmConfigView): void {
    this.config$.next(cfg);
  }

  openAiSettings(): void {
    void this.router.navigate(['/setting'], {queryParams: {tab: 'llm'}});
  }

  /**
   * 检查全局 AI 开关与所选引擎是否就绪；若未开启或未就绪则弹窗提醒并引导前往设置。
   */
  async ensureEnabled(featureName: string): Promise<boolean> {
    if (!hasTauriIpc()) {
      return true;
    }
    const cfg = await this.refreshConfig();
    if (!cfg || !cfg.enabled) {
      const go = await dialog.confirm(
        `「${featureName}」需要先开启全局 AI 功能。\n\nAI 功能默认处于关闭状态，开启后可选择使用本机 Codex 或自定义模型。是否现在前往「设置 → AI 助手」开启并选择引擎？`,
        {
          title: 'AI 功能尚未开启',
          type: 'info',
          okLabel: '前往设置',
          cancelLabel: '暂不开启',
        },
      );
      if (go) {
        this.openAiSettings();
      }
      return false;
    }

    if (!cfg.configured) {
      const reason =
        cfg.provider === 'codex'
          ? '当前已选择本机 Codex 引擎，但未在本机检测到 Codex CLI。请先安装并登录 Codex，或改选自定义模型。'
          : cfg.provider === 'custom'
            ? '当前已选择自定义模型，但尚未补全 Base URL、模型名称或 API Key。'
            : '当前所选 AI 引擎即将支持，请先切换到 Codex 或自定义模型。';
      const go = await dialog.confirm(
        `「${featureName}」暂时无法使用：\n\n${reason}\n\n是否现在前往「设置 → AI 助手」检查配置？`,
        {
          title: 'AI 引擎尚未就绪',
          type: 'warning',
          okLabel: '前往设置',
          cancelLabel: '取消',
        },
      );
      if (go) {
        this.openAiSettings();
      }
      return false;
    }

    return true;
  }
}
