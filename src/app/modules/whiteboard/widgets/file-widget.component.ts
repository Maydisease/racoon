import {Component, EventEmitter, Input, Output} from '@angular/core';
import {WhiteboardApi} from '../whiteboard.api';
import {FileNodeData, WhiteboardNode} from '../whiteboard.types';
import {WhiteboardWidgetComponent} from './whiteboard-widget.base';

export function resolveFileAccent(ext: string, isDir?: boolean): string {
  if (isDir) return '#5CB8F6';
  const e = (ext || '').toLowerCase();
  if (e === 'pdf') return '#F87171';
  if (['doc', 'docx', 'pages', 'rtf'].includes(e)) return '#60A5FA';
  if (['xls', 'xlsx', 'numbers', 'csv'].includes(e)) return '#34D399';
  if (['ppt', 'pptx', 'key'].includes(e)) return '#FB923C';
  if (['zip', 'tar', 'gz', '7z', 'rar', 'dmg', 'pkg'].includes(e)) return '#A78BFA';
  if (['mp4', 'mov', 'mkv', 'mp3', 'wav', 'm4a', 'flac'].includes(e)) return '#F472B6';
  if (['ts', 'tsx', 'js', 'jsx', 'rs', 'py', 'go', 'java', 'json', 'yaml', 'yml', 'toml', 'md', 'html', 'css', 'scss', 'sql', 'sh'].includes(e)) {
    return '#38BDF8';
  }
  return '#94A3B8';
}

export function formatFileSize(bytes: number, isDir?: boolean): string {
  if (isDir) return '文件夹';
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

@Component({
  selector: 'wb-file-widget',
  template: `
    <div
      class="wb-file-card"
      [style.--accent]="cardAccent"
      (dblclick)="onDoubleClick($event)"
    >
      <div class="file-bar"></div>
      <div class="file-body" *ngIf="!editing; else editTpl">
        <div class="file-top">
          <div class="file-icon-box" [attr.data-kind]="fileKind">
            @if (node.data.isDir) {
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M3.5 6.5A2 2 0 0 1 5.5 4.5h4.3l1.8 2H18.5a2 2 0 0 1 2 2v8.8a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2V6.5Z" fill="currentColor" fill-opacity=".22" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>
              </svg>
            } @else {
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M6.5 3.5h7.2l4.3 4.3v12.7a1.5 1.5 0 0 1-1.5 1.5h-10a1.5 1.5 0 0 1-1.5-1.5V5a1.5 1.5 0 0 1 1.5-1.5Z" fill="currentColor" fill-opacity=".18" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>
                <path d="M13.5 3.5v4.5H18" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>
              </svg>
            }
            <span class="file-ext-tag">{{ badgeText }}</span>
          </div>

          <div class="file-meta">
            <div class="file-name" [title]="node.data.name || '未命名文件'">
              {{ node.data.name || '未命名文件' }}
            </div>
            <div class="file-sub">
              <span class="file-size">{{ sizeLabel }}</span>
              <span class="file-dot">·</span>
              <span class="file-dir" [title]="node.data.path || ''">{{ parentDir }}</span>
            </div>
          </div>
        </div>

        <div class="file-note" *ngIf="node.data.note">{{ node.data.note }}</div>
        <div class="file-err" *ngIf="errorMsg">{{ errorMsg }}</div>

        <div
          class="file-actions"
          (mousedown)="$event.stopPropagation()"
          (pointerdown)="$event.stopPropagation()"
        >
          <button
            type="button"
            class="file-act-btn primary"
            title="使用 macOS 原生 QuickLook 预览（双击卡片也可触发）"
            (click)="quicklook($event)"
          >
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path d="M1.5 8s2.5-4.2 6.5-4.2S14.5 8 14.5 8s-2.5 4.2-6.5 4.2S1.5 8 1.5 8Z" fill="none" stroke="currentColor" stroke-width="1.35"/>
              <circle cx="8" cy="8" r="1.9" fill="none" stroke="currentColor" stroke-width="1.35"/>
            </svg>
            <span>QuickLook</span>
          </button>
          <button
            type="button"
            class="file-act-btn"
            title="使用默认应用打开"
            (click)="openFile($event, false)"
          >
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path d="M6.5 3.5H3.8A1.3 1.3 0 0 0 2.5 4.8v7.4a1.3 1.3 0 0 0 1.3 1.3h7.4a1.3 1.3 0 0 0 1.3-1.3V9.5M9.5 2.5h4v4M13.3 2.7 7.4 8.6" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round"/>
            </svg>
            <span>打开</span>
          </button>
          <button
            type="button"
            class="file-act-btn icon-only"
            title="在 Finder 中显示"
            (click)="openFile($event, true)"
          >
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path d="M2.2 4.3A1.3 1.3 0 0 1 3.5 3h3l1.2 1.4h4.8a1.3 1.3 0 0 1 1.3 1.3v6a1.3 1.3 0 0 1-1.3 1.3h-9a1.3 1.3 0 0 1-1.3-1.3V4.3Z" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/>
            </svg>
          </button>
        </div>
      </div>

      <ng-template #editTpl>
        <div
          class="file-edit-form"
          (mousedown)="$event.stopPropagation()"
          (pointerdown)="$event.stopPropagation()"
          (keydown)="onKeyDown($event)"
        >
          <input
            class="file-input"
            type="text"
            placeholder="显示名称"
            [value]="node.data.name || ''"
            (input)="dataChange.emit({name: $any($event.target).value})"
          />
          <input
            class="file-input mono"
            type="text"
            placeholder="/Users/.../document.pdf"
            [value]="node.data.path || ''"
            (input)="dataChange.emit({path: $any($event.target).value})"
          />
          <input
            class="file-input"
            type="text"
            placeholder="文件说明（可选）"
            [value]="node.data.note || ''"
            (input)="dataChange.emit({note: $any($event.target).value})"
          />
          <div class="file-edit-foot">
            <button type="button" class="file-done-btn" (click)="editingChange.emit(false)">完成</button>
          </div>
        </div>
      </ng-template>
    </div>
  `,
  styles: [
    `
      :host {
        display: block;
        width: 100%;
        height: 100%;
      }
      .wb-file-card {
        width: 100%;
        height: 100%;
        border-radius: 13px;
        background: linear-gradient(165deg, #222634 0%, #191D27 100%);
        border: 1px solid rgba(255, 255, 255, .11);
        box-shadow: 0 12px 28px rgba(0, 0, 0, .36), inset 0 1px 0 rgba(255, 255, 255, .07);
        overflow: hidden;
        display: flex;
        flex-direction: column;
        box-sizing: border-box;
      }
      .file-bar {
        height: 3px;
        background: var(--accent, #5CB8F6);
        opacity: .9;
        flex-shrink: 0;
      }
      .file-body {
        flex: 1;
        min-height: 0;
        padding: 12px 14px 11px;
        display: flex;
        flex-direction: column;
        gap: 8px;
        overflow: hidden;
      }
      .file-top {
        display: flex;
        align-items: center;
        gap: 11px;
        min-width: 0;
      }
      .file-icon-box {
        width: 44px;
        height: 44px;
        border-radius: 10px;
        background: color-mix(in srgb, var(--accent, #5CB8F6) 16%, rgba(16, 19, 27, 0.72));
        border: 1px solid color-mix(in srgb, var(--accent, #5CB8F6) 34%, transparent);
        color: var(--accent, #5CB8F6);
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        position: relative;
        flex-shrink: 0;
      }
      .file-icon-box svg {
        width: 24px;
        height: 24px;
      }
      .file-ext-tag {
        position: absolute;
        bottom: -4px;
        padding: 0 5px;
        height: 14px;
        line-height: 14px;
        border-radius: 4px;
        background: var(--accent, #5CB8F6);
        color: #0E1117;
        font-size: 8.5px;
        font-weight: 800;
        letter-spacing: .04em;
        text-transform: uppercase;
        max-width: 42px;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .file-meta {
        flex: 1;
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 3px;
      }
      .file-name {
        font-size: 13.5px;
        font-weight: 600;
        color: #F0F5FC;
        line-height: 1.3;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .file-sub {
        display: flex;
        align-items: center;
        gap: 5px;
        font-size: 11px;
        color: rgba(176, 192, 218, .66);
        min-width: 0;
      }
      .file-size {
        flex-shrink: 0;
        font-variant-numeric: tabular-nums;
      }
      .file-dot {
        flex-shrink: 0;
        opacity: .5;
      }
      .file-dir {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        font-family: ui-monospace, "SF Mono", Menlo, monospace;
        font-size: 10.5px;
      }
      .file-note {
        font-size: 12px;
        color: rgba(214, 224, 240, .78);
        line-height: 1.4;
        display: -webkit-box;
        -webkit-line-clamp: 2;
        -webkit-box-orient: vertical;
        overflow: hidden;
      }
      .file-err {
        font-size: 11px;
        color: #FCA5A5;
        background: rgba(239, 68, 68, .14);
        border: 1px solid rgba(248, 113, 113, .28);
        border-radius: 6px;
        padding: 3px 7px;
      }
      .file-actions {
        margin-top: auto;
        display: flex;
        align-items: center;
        gap: 6px;
      }
      .file-act-btn {
        height: 26px;
        padding: 0 9px;
        border-radius: 7px;
        border: 1px solid rgba(255, 255, 255, .1);
        background: rgba(255, 255, 255, .05);
        color: #D7E2F1;
        font-size: 11.5px;
        font-weight: 500;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 5px;
        cursor: pointer;
        transition: background .14s ease, border-color .14s ease, color .14s ease;
      }
      .file-act-btn:hover {
        background: rgba(255, 255, 255, .11);
        border-color: rgba(255, 255, 255, .2);
        color: #FFF;
      }
      .file-act-btn.primary {
        background: color-mix(in srgb, var(--accent, #5CB8F6) 18%, rgba(255, 255, 255, .05));
        border-color: color-mix(in srgb, var(--accent, #5CB8F6) 40%, transparent);
        color: #F3F8FF;
      }
      .file-act-btn.primary:hover {
        background: color-mix(in srgb, var(--accent, #5CB8F6) 30%, rgba(255, 255, 255, .08));
      }
      .file-act-btn.icon-only {
        width: 26px;
        padding: 0;
        margin-left: auto;
      }
      .file-act-btn svg {
        width: 13px;
        height: 13px;
        flex-shrink: 0;
      }
      .file-edit-form {
        flex: 1;
        padding: 10px 12px;
        display: flex;
        flex-direction: column;
        gap: 6px;
        justify-content: center;
      }
      .file-input {
        height: 28px;
        padding: 0 9px;
        border-radius: 6px;
        border: 1px solid rgba(255, 255, 255, .12);
        background: rgba(11, 14, 20, .55);
        color: #EFF4FC;
        font-size: 12.5px;
        outline: none;
      }
      .file-input:focus {
        border-color: rgba(92, 184, 246, .6);
      }
      .file-input.mono {
        font-family: ui-monospace, "SF Mono", Menlo, monospace;
        font-size: 11px;
      }
      .file-edit-foot {
        display: flex;
        justify-content: flex-end;
      }
      .file-done-btn {
        height: 24px;
        padding: 0 10px;
        border-radius: 6px;
        border: none;
        background: rgba(56, 139, 253, .85);
        color: #FFF;
        font-size: 12px;
        font-weight: 500;
        cursor: pointer;
      }
    `,
  ],
})
export class FileWidgetComponent implements WhiteboardWidgetComponent<FileNodeData> {
  @Input() node!: WhiteboardNode<FileNodeData>;
  @Input() selected = false;
  @Input() editing = false;
  @Output() dataChange = new EventEmitter<Partial<FileNodeData>>();
  @Output() editingChange = new EventEmitter<boolean>();

  errorMsg = '';

  constructor(private api: WhiteboardApi) {}

  get cardAccent(): string {
    return this.node?.data?.accent || resolveFileAccent(this.node?.data?.ext || '', this.node?.data?.isDir);
  }

  get badgeText(): string {
    if (this.node?.data?.isDir) return 'DIR';
    const ext = (this.node?.data?.ext || '').trim().toUpperCase();
    return ext ? ext.slice(0, 5) : 'FILE';
  }

  get fileKind(): string {
    if (this.node?.data?.isDir) return 'dir';
    return (this.node?.data?.ext || 'file').toLowerCase();
  }

  get sizeLabel(): string {
    return formatFileSize(this.node?.data?.size || 0, this.node?.data?.isDir);
  }

  get parentDir(): string {
    const p = (this.node?.data?.path || '').trim();
    if (!p) return '未设置路径';
    const parts = p.split('/').filter(Boolean);
    if (parts.length <= 1) return '/';
    const parent = parts.slice(Math.max(0, parts.length - 3), parts.length - 1).join('/');
    return `…/${parent}`;
  }

  onDoubleClick(event: MouseEvent): void {
    if (this.editing) return;
    event.stopPropagation();
    void this.quicklook(event);
  }

  async quicklook(event?: MouseEvent): Promise<void> {
    event?.stopPropagation();
    const p = (this.node?.data?.path || '').trim();
    if (!p) {
      this.errorMsg = '尚未设置文件路径';
      return;
    }
    this.errorMsg = '';
    try {
      await this.api.quicklookFile(p);
    } catch (err) {
      this.errorMsg = typeof err === 'string' ? err : '文件不存在或无法预览';
    }
  }

  async openFile(event: MouseEvent, revealInFinder: boolean): Promise<void> {
    event.stopPropagation();
    const p = (this.node?.data?.path || '').trim();
    if (!p) {
      this.errorMsg = '尚未设置文件路径';
      return;
    }
    this.errorMsg = '';
    try {
      await this.api.openLocalFile(p, revealInFinder);
    } catch (err) {
      this.errorMsg = typeof err === 'string' ? err : '无法打开文件';
    }
  }

  onKeyDown(event: KeyboardEvent): void {
    event.stopPropagation();
    if (event.key === 'Escape' || (event.key === 'Enter' && (event.metaKey || event.ctrlKey))) {
      event.preventDefault();
      this.editingChange.emit(false);
    }
  }
}
