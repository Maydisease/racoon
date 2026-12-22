import {Injectable} from '@angular/core';
import {Router} from '@angular/router';
import {dialog} from '@tauri-apps/api';
import {invoke} from '@tauri-apps/api/tauri';
import {BehaviorSubject} from 'rxjs';
import {NoteLlmConfigView} from '../../modules/note/audit/note-audit.types';
import {I18nService} from '../i18n';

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

  constructor(
    private router: Router,
    private i18n: I18nService,
  ) {}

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
        this.i18n.t('common.aiGate.disabledBody', {feature: featureName}),
        {
          title: this.i18n.t('common.aiGate.disabledTitle'),
          type: 'info',
          okLabel: this.i18n.t('common.goToSettings'),
          cancelLabel: this.i18n.t('common.aiGate.notNow'),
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
          ? this.i18n.t('common.aiGate.reasonCodexMissing')
          : cfg.provider === 'custom'
            ? this.i18n.t('common.aiGate.reasonCustomIncomplete')
            : this.i18n.t('common.aiGate.reasonComingSoon');
      const go = await dialog.confirm(
        this.i18n.t('common.aiGate.notReadyBody', {feature: featureName, reason}),
        {
          title: this.i18n.t('common.aiGate.notReadyTitle'),
          type: 'warning',
          okLabel: this.i18n.t('common.goToSettings'),
          cancelLabel: this.i18n.t('common.cancel'),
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
