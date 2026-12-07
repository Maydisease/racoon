import {ChangeDetectorRef, Component, OnInit} from '@angular/core';
import {MdDefaultAppStatus, NoteReaderService} from '../../note/reader/note-reader.service';

@Component({
  selector: 'app-md-reader-setting',
  template: `
    <div class="mdr-card">
      <div class="mdr-head">
        <div>
          <div class="mdr-title">Markdown 沉浸式阅读器</div>
          <div class="mdr-sub">
            支持将任意 .md / .markdown 文件拖入窗口或直接在 macOS 访达中双击打开；默认进入只读沉浸阅读，保存到笔记后即可编辑。
          </div>
        </div>
        <span class="mdr-status-pill" [class.ok]="status?.is_default">
          <i class="dot"></i>
          <span>{{ status?.is_default ? '已是系统默认打开方式' : '尚未设为默认' }}</span>
        </span>
      </div>

      <div class="mdr-meta-box" *ngIf="status">
        <div class="mdr-meta-row">
          <span class="label">当前系统 .md 默认应用</span>
          <span class="value mono">{{ status.current_handler || '未指定' }}</span>
        </div>
        <div class="mdr-meta-row">
          <span class="label">Racoon 应用标识</span>
          <span class="value mono">{{ status.bundle_id }}</span>
        </div>
        <div class="mdr-meta-row" *ngIf="!status.is_bundled_app">
          <span class="label">当前运行环境</span>
          <span class="value warn">开发模式（双击关联需使用打包安装后的 racoon.app）</span>
        </div>
      </div>

      <div class="mdr-actions">
        <button
          type="button"
          class="mdr-btn primary"
          [disabled]="busy"
          (click)="setAsDefault()"
        >
          {{ busy ? '设置中…' : (status?.is_default ? '重新写入默认关联' : '设为系统默认 .md 打开方式') }}
        </button>

        <button
          type="button"
          class="mdr-btn"
          (click)="openLocalMarkdown()"
        >
          选择本地 .md 文件阅读
        </button>

        <button
          type="button"
          class="mdr-btn subtle"
          [disabled]="loading"
          (click)="refreshStatus()"
        >
          {{ loading ? '检测中…' : '刷新状态' }}
        </button>
      </div>

      @if (feedback) {
        <div class="mdr-msg" [class.error]="isError">{{ feedback }}</div>
      }

      <div class="mdr-tips">
        <div class="tip-title">使用说明</div>
        <div>· 拖放：将 .md 文件拖到窗口任意位置，即可直接进入沉浸式只读阅读器。</div>
        <div>· 双击打开：使用 <code>yarn tauri-build</code> 打包并安装 <code>racoon.app</code> 后，点击上方按钮（或在访达右键「显示简介 → 打开方式 → 全部更改」选择 Racoon），即可双击任意 .md 默认打开。</div>
        <div>· 保存解锁编辑：阅读模式下默认锁定只读；点击顶栏「保存到笔记」或按 <code>⌘ + S</code> 后，文档及其本地相对路径图片会自动存入笔记并立即解锁编辑能力。</div>
      </div>
    </div>
  `,
  styles: [`
    .mdr-card {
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

    .mdr-head {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 16px;
    }

    .mdr-title {
      font-size: 15px;
      font-weight: 600;
      color: #F4F7FC;
      margin-bottom: 5px;
    }

    .mdr-sub {
      font-size: 12.5px;
      line-height: 1.55;
      color: rgba(203, 213, 225, 0.68);
    }

    .mdr-status-pill {
      flex-shrink: 0;
      height: 26px;
      padding: 0 10px;
      border-radius: 999px;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 11.5px;
      font-weight: 500;
      color: #CBD5E1;
      background: rgba(148, 163, 184, 0.12);
      border: 1px solid rgba(148, 163, 184, 0.24);

      .dot {
        width: 6px;
        height: 6px;
        border-radius: 50%;
        background: #94A3B8;
      }

      &.ok {
        color: #86EFAC;
        background: rgba(34, 197, 94, 0.14);
        border-color: rgba(74, 222, 128, 0.34);

        .dot {
          background: #4ADE80;
        }
      }
    }

    .mdr-meta-box {
      padding: 12px 14px;
      border-radius: 10px;
      background: rgba(15, 19, 27, 0.48);
      border: 1px solid rgba(255, 255, 255, 0.07);
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .mdr-meta-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      font-size: 12.5px;

      .label {
        color: rgba(148, 163, 184, 0.84);
      }

      .value {
        color: #E2E8F0;

        &.mono {
          font-family: ui-monospace, "SF Mono", Menlo, monospace;
          font-size: 12px;
          color: #93C5FD;
        }

        &.warn {
          color: #FCD34D;
        }
      }
    }

    .mdr-actions {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 10px;
    }

    .mdr-btn {
      height: 34px;
      padding: 0 14px;
      border-radius: 8px;
      border: 1px solid rgba(255, 255, 255, 0.12);
      background: rgba(255, 255, 255, 0.06);
      color: #E2E8F0;
      font-size: 12.5px;
      font-weight: 500;
      cursor: pointer;
      transition: background-color .15s ease, border-color .15s ease;

      &:hover:not(:disabled) {
        background: rgba(255, 255, 255, 0.11);
        border-color: rgba(255, 255, 255, 0.22);
      }

      &.primary {
        border-color: rgba(96, 165, 250, 0.48);
        background: linear-gradient(180deg, rgba(59, 130, 246, 0.34), rgba(37, 99, 235, 0.28));
        color: #E8F3FF;

        &:hover:not(:disabled) {
          background: linear-gradient(180deg, rgba(59, 130, 246, 0.48), rgba(37, 99, 235, 0.4));
          border-color: rgba(147, 197, 253, 0.68);
        }
      }

      &.subtle {
        color: #94A3B8;
      }

      &:disabled {
        opacity: 0.55;
        cursor: default;
      }
    }

    .mdr-msg {
      padding: 9px 12px;
      border-radius: 8px;
      font-size: 12.5px;
      background: rgba(34, 197, 94, 0.12);
      border: 1px solid rgba(74, 222, 128, 0.28);
      color: #BBF7D0;

      &.error {
        background: rgba(239, 68, 68, 0.12);
        border-color: rgba(248, 113, 113, 0.34);
        color: #FECACA;
      }
    }

    .mdr-tips {
      padding: 12px 14px;
      border-radius: 10px;
      background: rgba(255, 255, 255, 0.025);
      border: 1px solid rgba(255, 255, 255, 0.06);
      font-size: 12px;
      line-height: 1.7;
      color: rgba(186, 198, 216, 0.78);
      display: flex;
      flex-direction: column;
      gap: 4px;

      .tip-title {
        font-weight: 600;
        color: #CBD5E1;
        margin-bottom: 2px;
      }

      code {
        padding: 1px 5px;
        border-radius: 4px;
        background: rgba(255, 255, 255, 0.08);
        font-family: ui-monospace, "SF Mono", Menlo, monospace;
        font-size: 11.5px;
        color: #93C5FD;
      }
    }
  `],
})
export class MdReaderSettingComponent implements OnInit {
  public status: MdDefaultAppStatus | null = null;
  public loading = false;
  public busy = false;
  public feedback = '';
  public isError = false;

  constructor(
    private readerService: NoteReaderService,
    private cdr: ChangeDetectorRef,
  ) {}

  ngOnInit(): void {
    void this.refreshStatus();
  }

  async refreshStatus(): Promise<void> {
    this.loading = true;
    this.cdr.markForCheck();
    try {
      this.status = await this.readerService.getDefaultAppStatus();
    } catch {
      this.status = null;
    } finally {
      this.loading = false;
      this.cdr.markForCheck();
    }
  }

  async setAsDefault(): Promise<void> {
    if (this.busy) {
      return;
    }
    this.busy = true;
    this.feedback = '';
    this.isError = false;
    this.cdr.markForCheck();
    try {
      const next = await this.readerService.setAsDefaultApp();
      this.status = next;
      this.feedback =
        next.message ||
        (next.is_default
          ? '已成功将 Racoon 设为 macOS 默认 Markdown 打开方式，现在双击 .md 即可直接进入沉浸式阅读。'
          : '已提交系统关联请求，若访达尚未生效，请重新打包安装 racoon.app 后重试。');
      this.isError = false;
    } catch (err: any) {
      this.feedback = typeof err === 'string' ? err : '设置系统默认应用失败';
      this.isError = true;
    } finally {
      this.busy = false;
      this.cdr.markForCheck();
    }
  }

  openLocalMarkdown(): void {
    void this.readerService.openLocalFilePicker();
  }
}
