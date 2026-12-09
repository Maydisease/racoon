import {ChangeDetectorRef, Component, OnInit} from '@angular/core';
import {shell} from '@tauri-apps/api';
import {AmapService} from '../../whiteboard/amap.service';

@Component({
  selector: 'app-amap-setting',
  template: `
    <div class="amap-set-card">
      <div class="amap-set-head">
        <div>
          <div class="amap-set-title">高德地图（白板地图节点）</div>
          <div class="amap-set-sub">
            为白板中的「高德地图」节点配置个人开发者 Key，支持在地图上标点、绘制路线与区域并自动随白板持久化保存。
          </div>
        </div>
        <button type="button" class="amap-console-btn" (click)="openConsole()">
          高德开放平台 ↗
        </button>
      </div>

      <div class="amap-guide">
        <div>1. 登录高德开放平台 → 应用管理 → 创建新应用 → 添加 Key</div>
        <div>2. 服务平台务必选择 <strong>Web端(JS API)</strong>（个人开发者免费使用）</div>
        <div>3. 复制生成的 <strong>Key</strong> 与 <strong>安全密钥</strong>（安全密钥用于地点搜索和点击标点自动识别地名）</div>
      </div>

      <div class="amap-field">
        <label class="amap-label">Web 端 (JS API) Key</label>
        <input
          type="text"
          class="amap-input"
          placeholder="请输入高德 Web端(JS API) Key"
          [(ngModel)]="key"
        />
      </div>

      <div class="amap-field">
        <label class="amap-label">安全密钥（securityJsCode，推荐填写）</label>
        <input
          type="text"
          class="amap-input"
          placeholder="请输入安全密钥"
          [(ngModel)]="securityJsCode"
        />
      </div>

      <div class="amap-actions">
        <button
          type="button"
          class="amap-btn primary"
          [disabled]="saving"
          (click)="save()"
        >
          {{ saving ? '保存中…' : '保存配置' }}
        </button>
        <button
          type="button"
          class="amap-btn"
          [disabled]="testing || !key.trim()"
          (click)="testConnection()"
        >
          {{ testing ? '验证中…' : '测试加载 SDK' }}
        </button>
      </div>

      @if (message) {
        <div class="amap-msg" [class.error]="isError">{{ message }}</div>
      }
    </div>
  `,
  styles: [`
    .amap-set-card {
      width: 100%;
      box-sizing: border-box;
      padding: 20px 22px;
      border-radius: 14px;
      background: rgba(255, 255, 255, 0.035);
      border: 1px solid rgba(255, 255, 255, 0.09);
      display: flex;
      flex-direction: column;
      gap: 16px;
      color: #E2E8F0;
    }
    .amap-set-head {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 16px;
    }
    .amap-set-title {
      font-size: 15px;
      font-weight: 600;
      color: #F4F7FC;
      margin-bottom: 5px;
    }
    .amap-set-sub {
      font-size: 12.5px;
      line-height: 1.55;
      color: rgba(203, 213, 225, 0.68);
    }
    .amap-console-btn {
      flex-shrink: 0;
      height: 32px;
      padding: 0 12px;
      border-radius: 8px;
      border: 1px solid rgba(96, 165, 250, 0.34);
      background: rgba(59, 130, 246, 0.14);
      color: #93C5FD;
      font-size: 12px;
      cursor: pointer;

      &:hover {
        background: rgba(59, 130, 246, 0.24);
      }
    }
    .amap-guide {
      padding: 11px 14px;
      border-radius: 10px;
      background: rgba(15, 19, 27, 0.48);
      border: 1px solid rgba(255, 255, 255, 0.07);
      font-size: 12px;
      line-height: 1.7;
      color: rgba(203, 213, 225, 0.78);

      strong {
        color: #93C5FD;
        font-weight: 600;
      }
    }
    .amap-field {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .amap-label {
      font-size: 12.5px;
      font-weight: 500;
      color: #D7E0EE;
    }
    .amap-input {
      height: 36px;
      padding: 0 12px;
      border-radius: 9px;
      border: 1px solid rgba(255, 255, 255, 0.13);
      background: rgba(13, 15, 20, 0.58);
      color: #F4F7FC;
      font-size: 13px;
      font-family: ui-monospace, "SF Mono", Menlo, monospace;
      outline: none;
      box-sizing: border-box;

      &:focus {
        border-color: #60A5FA;
      }
    }
    .amap-actions {
      display: flex;
      align-items: center;
      gap: 10px;
      padding-top: 2px;
    }
    .amap-btn {
      height: 34px;
      padding: 0 14px;
      border-radius: 9px;
      border: 1px solid rgba(255, 255, 255, 0.12);
      background: rgba(255, 255, 255, 0.06);
      color: #DCE5F2;
      font-size: 12.5px;
      cursor: pointer;

      &:hover:not(:disabled) {
        background: rgba(255, 255, 255, 0.12);
      }

      &.primary {
        border-color: rgba(96, 165, 250, 0.42);
        background: #2563EB;
        color: #FFFFFF;

        &:hover:not(:disabled) {
          background: #3B82F6;
        }
      }

      &:disabled {
        opacity: 0.45;
        cursor: not-allowed;
      }
    }
    .amap-msg {
      font-size: 12px;
      color: #6EE7B7;

      &.error {
        color: #FDA4AF;
      }
    }
  `],
})
export class AmapSettingComponent implements OnInit {
  key = '';
  securityJsCode = '';
  saving = false;
  testing = false;
  message = '';
  isError = false;

  constructor(
    private amapService: AmapService,
    private cdr: ChangeDetectorRef,
  ) {}

  async ngOnInit(): Promise<void> {
    const cfg = await this.amapService.ensureConfig();
    this.key = cfg.key;
    this.securityJsCode = cfg.securityJsCode;
    this.cdr.markForCheck();
  }

  openConsole(): void {
    void shell.open('https://console.amap.com/dev/key/app').catch(() => {
      window.open('https://console.amap.com/dev/key/app', '_blank', 'noopener,noreferrer');
    });
  }

  async save(): Promise<void> {
    this.saving = true;
    this.message = '';
    this.isError = false;
    this.cdr.markForCheck();
    try {
      await this.amapService.saveConfig(this.key, this.securityJsCode);
      this.message = this.key.trim() ? '高德地图配置已保存' : '已清空高德地图 Key';
      this.isError = false;
    } catch (err: any) {
      this.message = String(err?.message || err || '保存失败');
      this.isError = true;
    } finally {
      this.saving = false;
      this.cdr.markForCheck();
    }
  }

  async testConnection(): Promise<void> {
    this.testing = true;
    this.message = '';
    this.isError = false;
    this.cdr.markForCheck();
    try {
      await this.amapService.saveConfig(this.key, this.securityJsCode);
      await this.amapService.loadSdk();
      this.message = '高德地图 JS API 2.0 加载成功，白板地图节点已就绪';
      this.isError = false;
    } catch (err: any) {
      this.message = String(err?.message || err || 'SDK 加载失败');
      this.isError = true;
    } finally {
      this.testing = false;
      this.cdr.markForCheck();
    }
  }
}
