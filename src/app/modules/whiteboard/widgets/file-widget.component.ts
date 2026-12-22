import {ChangeDetectionStrategy, ChangeDetectorRef, Component, EventEmitter, Input, OnChanges, Output, SimpleChanges} from '@angular/core';
import {WhiteboardApi} from '../whiteboard.api';
import {FileNodeData, WhiteboardNode, WhiteboardPdfOpenRequest} from '../whiteboard.types';
import {WhiteboardWidgetComponent} from './whiteboard-widget.base';
import {I18nService, i18nT} from '../../../share/i18n';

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
  if (isDir) return i18nT('whiteboard.folder');
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

@Component({
  selector: 'wb-file-widget',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="wb-file-card"
      [class.is-pdf-reader]="isPdfReader"
      [style.--accent]="cardAccent"
      (dblclick)="onDoubleClick($event)"
    >
      <div class="file-bar" *ngIf="!isPdfReader"></div>
      @if (editing) {
        <ng-container *ngTemplateOutlet="editTpl"></ng-container>
      } @else if (isPdfReader) {
        <!-- 极简无外框 PDF 纸张卡片：文档本身铺满卡片，仅底部一行极轻文件名与页码，悬停浮出控制胶囊 -->
        <div class="pdf-mini-body">
          <div class="pdf-mini-stage">
            <img
              class="pdf-mini-cover"
              [src]="pdfPreviewUrl"
              [alt]="node.data.name || ('whiteboard.file.pdfPreviewAlt' | t)"
              decoding="async"
              loading="lazy"
              draggable="false"
              (error)="pdfCoverFailed = true"
              (load)="pdfCoverFailed = false"
            />
            @if (pdfCoverFailed) {
              <div class="pdf-mini-fallback">
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M6.5 3.5h7.2l4.3 4.3v12.7a1.5 1.5 0 0 1-1.5 1.5h-10a1.5 1.5 0 0 1-1.5-1.5V5a1.5 1.5 0 0 1 1.5-1.5Z" fill="currentColor" fill-opacity=".14" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/>
                  <path d="M13.5 3.5v4.5H18" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/>
                </svg>
                <span>PDF</span>
              </div>
            }

            <!-- 仅悬停显现的紧凑悬浮控制胶囊（不拦截拖拽与点选） -->
            <div class="pdf-stage-hover">
              <div
                class="pdf-stage-bar"
                (mousedown)="$event.stopPropagation()"
                (pointerdown)="$event.stopPropagation()"
                (dblclick)="$event.stopPropagation()"
              >
                @if (displayPageCount > 1) {
                  <button
                    type="button"
                    class="pdf-step-btn"
                    [disabled]="miniPage <= 1"
                    [title]="'whiteboard.pdfDrawer.prevPage' | t"
                    (click)="stepMiniPage(-1, $event)"
                  >‹</button>
                  <span class="pdf-step-txt">{{ miniPage }}/{{ displayPageCount }}</span>
                  <button
                    type="button"
                    class="pdf-step-btn"
                    [disabled]="miniPage >= displayPageCount"
                    [title]="'whiteboard.pdfDrawer.nextPage' | t"
                    (click)="stepMiniPage(1, $event)"
                  >›</button>
                  <span class="pdf-bar-sep"></span>
                }
                <button
                  type="button"
                  class="pdf-open-pill"
                  [title]="'whiteboard.file.openDrawerTip' | t"
                  (click)="openInDrawer($event)"
                >
                  <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M2.5 3.5h4a1.8 1.8 0 0 1 1.5.8 1.8 1.8 0 0 1 1.5-.8h4v9h-4a1.8 1.8 0 0 0-1.5.8 1.8 1.8 0 0 0-1.5-.8h-4v-9Z"/>
                    <path d="M8 4.3v9"/>
                  </svg>
                  <span>{{ 'whiteboard.noteRef.read' | t }}</span>
                </button>
                <span class="pdf-bar-sep"></span>
                <button
                  type="button"
                  class="pdf-bar-ico"
                  [title]="'whiteboard.pdfDrawer.quicklookTip' | t"
                  (click)="quicklook($event)"
                >
                  <svg viewBox="0 0 16 16" aria-hidden="true">
                    <path d="M1.5 8s2.5-4.2 6.5-4.2S14.5 8 14.5 8s-2.5 4.2-6.5 4.2S1.5 8 1.5 8Z" fill="none" stroke="currentColor" stroke-width="1.35"/>
                    <circle cx="8" cy="8" r="1.8" fill="none" stroke="currentColor" stroke-width="1.35"/>
                  </svg>
                </button>
                <button
                  type="button"
                  class="pdf-bar-ico"
                  [title]="'whiteboard.ctx.fileOpenDefault' | t"
                  (click)="openFile($event, false)"
                >
                  <svg viewBox="0 0 16 16" aria-hidden="true">
                    <path d="M6.5 3.5H3.8A1.3 1.3 0 0 0 2.5 4.8v7.4a1.3 1.3 0 0 0 1.3 1.3h7.4a1.3 1.3 0 0 0 1.3-1.3V9.5M9.5 2.5h4v4M13.3 2.7 7.4 8.6" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round"/>
                  </svg>
                </button>
              </div>
            </div>
          </div>

          <div class="pdf-mini-caption">
            <span class="pdf-cap-name" [title]="node.data.name || ('whiteboard.untitledPdf' | t)">
              {{ node.data.name || ('whiteboard.untitledPdf' | t) }}
            </span>
            @if (displayPageCount > 0) {
              <span class="pdf-cap-pages">
                {{ miniPage > 1 ? miniPage + '/' + displayPageCount : ('whiteboard.file.pagesCount' | t:{count: displayPageCount}) }}
              </span>
            }
          </div>
          <div class="file-err" *ngIf="errorMsg">{{ errorMsg }}</div>
        </div>
      } @else {
      <div class="file-body">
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
            <div class="file-name" [title]="node.data.name || ('whiteboard.untitledFile' | t)">
              {{ node.data.name || ('whiteboard.untitledFile' | t) }}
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
            [title]="'whiteboard.file.quicklookBtnTip' | t"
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
            [title]="'whiteboard.ctx.fileOpenDefault' | t"
            (click)="openFile($event, false)"
          >
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path d="M6.5 3.5H3.8A1.3 1.3 0 0 0 2.5 4.8v7.4a1.3 1.3 0 0 0 1.3 1.3h7.4a1.3 1.3 0 0 0 1.3-1.3V9.5M9.5 2.5h4v4M13.3 2.7 7.4 8.6" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round"/>
            </svg>
            <span>{{ 'common.open' | t }}</span>
          </button>
          <button
            type="button"
            class="file-act-btn icon-only"
            [title]="'whiteboard.inspector.revealInFinder' | t"
            (click)="openFile($event, true)"
          >
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path d="M2.2 4.3A1.3 1.3 0 0 1 3.5 3h3l1.2 1.4h4.8a1.3 1.3 0 0 1 1.3 1.3v6a1.3 1.3 0 0 1-1.3 1.3h-9a1.3 1.3 0 0 1-1.3-1.3V4.3Z" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/>
            </svg>
          </button>
        </div>
      </div>
      }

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
            [placeholder]="'whiteboard.file.namePlaceholder' | t"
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
            [placeholder]="'whiteboard.file.notePlaceholder' | t"
            [value]="node.data.note || ''"
            (input)="dataChange.emit({note: $any($event.target).value})"
          />
          <div class="file-edit-foot">
            <button type="button" class="file-done-btn" (click)="editingChange.emit(false)">{{ 'common.done' | t }}</button>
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
        background: linear-gradient(165deg, var(--rc-pane, #222634) 0%, var(--rc-pane, #191D27) 100%);
        border: 1px solid rgba(var(--rc-ink-rgb), .11);
        box-shadow: 0 12px 28px rgba(var(--rc-shadow-rgb), calc(.36 * var(--rc-shadow-strength))), inset 0 1px 0 rgba(255, 255, 255, .07);
        overflow: hidden;
        contain: strict;
        display: flex;
        flex-direction: column;
        box-sizing: border-box;
        user-select: none;
        -webkit-user-select: none;
      }
      .wb-file-card.is-pdf-reader {
        border-radius: 10px;
        background: var(--rc-pane, #181B22);
        border: 1px solid rgba(var(--rc-ink-rgb), .12);
        box-shadow:
          0 12px 30px rgba(var(--rc-shadow-rgb), calc(.42 * var(--rc-shadow-strength))),
          0 2px 6px rgba(var(--rc-shadow-rgb), calc(.24 * var(--rc-shadow-strength)));
        transition: border-color .16s ease;
      }
      .wb-file-card.is-pdf-reader:hover {
        border-color: rgba(var(--rc-ink-rgb), .22);
      }
      /* 拖拽调整节点尺寸期间关闭大半径高斯阴影与悬停层，确保 WKWebView 稳定 60-120fps */
      :host-context(.wb-node.is-resizing) .wb-file-card {
        background: var(--rc-pane, #181B22);
        box-shadow: none;
      }
      :host-context(.wb-node.is-resizing) .pdf-mini-stage {
        background: var(--rc-pane, #181B22);
      }
      :host-context(.wb-node.is-resizing) .pdf-mini-cover {
        will-change: transform;
      }
      :host-context(.wb-node.is-resizing) .pdf-stage-hover {
        display: none !important;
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
        background: color-mix(in srgb, var(--accent, #5CB8F6) 16%, rgba(var(--rc-layer-rgb, 16, 19, 27), 0.72));
        border: 1px solid color-mix(in srgb, var(--accent, #5CB8F6) 34%, transparent);
        color: var(--accent, var(--rc-link, #5CB8F6));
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
        color: var(--rc-ink, #F0F5FC);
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
        color: rgba(var(--rc-dim-rgb, 176, 192, 218), .66);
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
        color: rgba(var(--rc-dim-rgb, 214, 224, 240), .78);
        line-height: 1.4;
        display: -webkit-box;
        -webkit-line-clamp: 2;
        -webkit-box-orient: vertical;
        overflow: hidden;
      }
      .file-err {
        font-size: 11px;
        color: var(--rc-negative, #FCA5A5);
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
        border: 1px solid rgba(var(--rc-ink-rgb), .1);
        background: rgba(var(--rc-ink-rgb), .05);
        color: var(--rc-ink, #D7E2F1);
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
        background: rgba(var(--rc-ink-rgb), .11);
        border-color: rgba(var(--rc-ink-rgb), .2);
        color: var(--rc-ink, #FFF);
      }
      .file-act-btn.primary {
        background: color-mix(in srgb, var(--accent, #5CB8F6) 18%, rgba(var(--rc-ink-rgb), .05));
        border-color: color-mix(in srgb, var(--accent, #5CB8F6) 40%, transparent);
        color: var(--rc-ink, #F3F8FF);
      }
      .file-act-btn.primary:hover {
        background: color-mix(in srgb, var(--accent, #5CB8F6) 30%, rgba(var(--rc-ink-rgb), .08));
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
        border: 1px solid rgba(var(--rc-ink-rgb), .12);
        background: rgba(var(--rc-layer-rgb, 11, 14, 20), .55);
        color: var(--rc-ink, #EFF4FC);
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
        color: var(--rc-ink, #FFF);
        font-size: 12px;
        font-weight: 500;
        cursor: pointer;
      }

      /* PDF 迷你阅读器卡片样式 */
      .pdf-mini-body {
        flex: 1;
        min-height: 0;
        display: flex;
        flex-direction: column;
        overflow: hidden;
      }
      .pdf-mini-stage {
        position: relative;
        flex: 1;
        min-height: 80px;
        background: var(--rc-pane, #181B22);
        display: flex;
        align-items: center;
        justify-content: center;
        overflow: hidden;
      }
      .pdf-mini-cover {
        width: 100%;
        height: 100%;
        background: #FFFFFF;
        object-fit: contain;
        display: block;
        user-select: none;
        -webkit-user-drag: none;
      }
      .pdf-mini-fallback {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 6px;
        color: rgba(var(--rc-dim-rgb, 226, 232, 240), .6);
        font-size: 11px;
        font-weight: 600;
      }
      .pdf-mini-fallback svg {
        width: 30px;
        height: 30px;
      }
      .pdf-stage-hover {
        position: absolute;
        left: 0;
        right: 0;
        bottom: 0;
        padding: 18px 8px 9px;
        display: flex;
        align-items: flex-end;
        justify-content: center;
        background: linear-gradient(to top, rgba(var(--rc-layer-rgb, 12, 14, 20), .62) 0%, rgba(var(--rc-layer-rgb, 12, 14, 20), .14) 56%, transparent 100%);
        opacity: 0;
        pointer-events: none;
        transition: opacity .15s ease;
      }
      .wb-file-card.is-pdf-reader:hover .pdf-stage-hover {
        opacity: 1;
      }
      .pdf-stage-bar {
        position: relative;
        pointer-events: auto;
        height: 30px;
        padding: 0 5px;
        border-radius: 999px;
        border: none;
        background: linear-gradient(
          180deg,
          var(--rc-hover) 0%,
          rgba(var(--rc-layer-rgb, 16, 18, 24), .82) 56%,
          rgba(var(--rc-ink-rgb), .026) 100%
        );
        display: inline-flex;
        align-items: center;
        gap: 2px;
        box-shadow:
          inset 0 0.5px 0 rgba(255, 255, 255, .20),
          inset 0 -1px 1.5px rgba(var(--rc-shadow-rgb), calc(.36 * var(--rc-shadow-strength))),
          0 10px 24px rgba(var(--rc-shadow-rgb), calc(.52 * var(--rc-shadow-strength))),
          0 1px 1.5px rgba(var(--rc-shadow-rgb), calc(.50 * var(--rc-shadow-strength)));
      }
      .pdf-stage-bar::before {
        content: "";
        position: absolute;
        inset: 0;
        border-radius: inherit;
        padding: 1px;
        pointer-events: none;
        background: linear-gradient(
          156deg,
          rgba(var(--rc-ink-rgb), .44) 0%,
          rgba(var(--rc-dim-rgb, 224, 236, 255), .14) 18%,
          rgba(var(--rc-ink-rgb), .02) 45%,
          rgba(var(--rc-ink-rgb), .02) 60%,
          rgba(var(--rc-dim-rgb, 220, 234, 255), .10) 84%,
          rgba(var(--rc-ink-rgb), .28) 100%
        );
        -webkit-mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
        -webkit-mask-composite: xor;
        mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
        mask-composite: exclude;
      }
      .pdf-bar-sep {
        width: 1px;
        height: 12px;
        margin: 0 2px;
        background: rgba(var(--rc-ink-rgb), .14);
      }
      .pdf-open-pill {
        height: 22px;
        padding: 0 9px;
        border-radius: 999px;
        border: none;
        background: rgba(var(--rc-ink-rgb), .12);
        color: var(--rc-text-primary);
        font-size: 11px;
        font-weight: 550;
        display: inline-flex;
        align-items: center;
        gap: 4px;
        cursor: pointer;
        transition: background-color .14s ease, color .14s ease;
      }
      .pdf-open-pill:hover {
        background: #F4F7FC;
        color: #14171F;
      }
      .pdf-open-pill svg {
        width: 12px;
        height: 12px;
      }
      .pdf-bar-ico {
        width: 22px;
        height: 22px;
        padding: 0;
        border: none;
        border-radius: 999px;
        background: transparent;
        color: var(--rc-ink, #C7D2E2);
        display: inline-flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        transition: background-color .14s ease, color .14s ease;
      }
      .pdf-bar-ico:hover {
        background: rgba(var(--rc-ink-rgb), .14);
        color: var(--rc-ink, #FFFFFF);
      }
      .pdf-bar-ico svg {
        width: 12.5px;
        height: 12.5px;
      }
      .pdf-step-btn {
        width: 20px;
        height: 20px;
        padding: 0;
        border: none;
        border-radius: 999px;
        background: transparent;
        color: var(--rc-ink, #E2E8F0);
        font-size: 13px;
        line-height: 1;
        cursor: pointer;
      }
      .pdf-step-btn:hover:not(:disabled) {
        background: rgba(var(--rc-ink-rgb), .14);
      }
      .pdf-step-btn:disabled {
        opacity: .3;
        cursor: not-allowed;
      }
      .pdf-step-txt {
        padding: 0 2px;
        color: var(--rc-ink, #CBD5E1);
        font-family: ui-monospace, "SF Mono", Menlo, monospace;
        font-size: 10px;
        font-variant-numeric: tabular-nums;
        white-space: nowrap;
      }
      .pdf-mini-caption {
        flex-shrink: 0;
        height: 30px;
        padding: 0 11px;
        border-top: 1px solid rgba(var(--rc-ink-rgb), .07);
        background: var(--rc-pane, #1B1E26);
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
      }
      .pdf-cap-name {
        flex: 1;
        min-width: 0;
        font-size: 11.5px;
        font-weight: 500;
        color: rgba(var(--rc-dim-rgb, 232, 238, 248), .86);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .pdf-cap-pages {
        flex-shrink: 0;
        font-family: ui-monospace, "SF Mono", Menlo, monospace;
        font-size: 10px;
        color: rgba(var(--rc-dim-rgb, 154, 168, 190), .62);
        font-variant-numeric: tabular-nums;
      }
    `,
  ],
})
export class FileWidgetComponent implements WhiteboardWidgetComponent<FileNodeData>, OnChanges {
  @Input() node!: WhiteboardNode<FileNodeData>;
  @Input() selected = false;
  @Input() editing = false;
  @Output() dataChange = new EventEmitter<Partial<FileNodeData>>();
  @Output() editingChange = new EventEmitter<boolean>();
  @Output() openPdfReader = new EventEmitter<WhiteboardPdfOpenRequest>();

  errorMsg = '';
  pdfCoverFailed = false;
  miniPage = 1;
  private inspectedKey = '';
  private detectedPageCount = 0;

  constructor(
    private api: WhiteboardApi,
    private cdr: ChangeDetectorRef,
    private i18n: I18nService,
  ) {}

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['node'] && this.isPdfReader) {
      const savedLast = this.node?.data?.lastPage;
      if (savedLast && savedLast >= 1) {
        this.miniPage = savedLast;
      }
      this.ensurePdfInspected();
    }
  }

  get isPdfReader(): boolean {
    const d = this.node?.data;
    if (!d || d.isDir) return false;
    const isPdfExt = (d.ext || '').trim().toLowerCase() === 'pdf' || /\.pdf$/i.test(d.name || '');
    return isPdfExt && Boolean((d.assetId || '').trim() || (d.path || '').trim());
  }

  get displayPageCount(): number {
    return this.node?.data?.pageCount || this.detectedPageCount || 0;
  }

  get pdfPreviewUrl(): string {
    if (!this.isPdfReader) return '';
    return this.api.buildPdfPageUrl(this.node.data.assetId, this.node.data.path, this.miniPage, 560);
  }

  private ensurePdfInspected(): void {
    const d = this.node?.data;
    if (!d) return;
    const key = `${d.assetId || ''}::${d.path || ''}`;
    if (!key || key === '::' || key === this.inspectedKey) return;
    this.inspectedKey = key;
    if (d.pageCount && d.pageCount > 0) {
      this.detectedPageCount = d.pageCount;
      return;
    }
    void this.api
      .inspectPdf(d.assetId, d.path)
      .then((meta) => {
        if (this.inspectedKey !== key) return;
        this.detectedPageCount = meta.pageCount || 0;
        if (meta.pageCount > 0 && this.node?.data?.pageCount !== meta.pageCount) {
          this.dataChange.emit({pageCount: meta.pageCount});
        }
        this.cdr.markForCheck();
      })
      .catch(() => {});
  }

  stepMiniPage(delta: number, event: MouseEvent): void {
    event.stopPropagation();
    const max = Math.max(1, this.displayPageCount);
    const next = Math.max(1, Math.min(max, this.miniPage + delta));
    if (next === this.miniPage) return;
    this.miniPage = next;
    this.pdfCoverFailed = false;
    this.dataChange.emit({lastPage: next});
    // Prefetch adjacent page in background for instant flipping
    if (next + delta >= 1 && next + delta <= max) {
      void this.api
        .prefetchPdfPages(this.node.data.assetId, this.node.data.path, [next + delta], 560)
        .catch(() => {});
    }
    this.cdr.markForCheck();
  }

  openInDrawer(event?: MouseEvent): void {
    event?.stopPropagation();
    if (!this.isPdfReader) return;
    this.openPdfReader.emit({
      nodeId: this.node.id,
      assetId: this.node.data.assetId,
      path: this.node.data.path,
      name: this.node.data.name || this.i18n.t('whiteboard.untitledPdf'),
      page: this.miniPage || this.node.data.lastPage || 1,
    });
  }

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
    this.i18n.locale();
    return formatFileSize(this.node?.data?.size || 0, this.node?.data?.isDir);
  }

  get parentDir(): string {
    const p = (this.node?.data?.path || '').trim();
    if (!p) {
      return this.node?.data?.assetId
        ? this.i18n.t('whiteboard.file.savedInBoard')
        : this.i18n.t('whiteboard.file.noPath');
    }
    const parts = p.split('/').filter(Boolean);
    if (parts.length <= 1) return '/';
    const parent = parts.slice(Math.max(0, parts.length - 3), parts.length - 1).join('/');
    return `…/${parent}`;
  }

  onDoubleClick(event: MouseEvent): void {
    if (this.editing) return;
    event.stopPropagation();
    if (this.isPdfReader) {
      this.openInDrawer(event);
      return;
    }
    void this.quicklook(event);
  }

  async quicklook(event?: MouseEvent): Promise<void> {
    event?.stopPropagation();
    const p = (this.node?.data?.path || '').trim();
    const aid = (this.node?.data?.assetId || '').trim();
    if (!p && !aid) {
      this.errorMsg = this.i18n.t('whiteboard.file.pathUnsetError');
      return;
    }
    this.errorMsg = '';
    try {
      if (p) {
        await this.api.quicklookFile(p);
      } else {
        await this.api.quicklookAsset(aid, this.node?.data?.name || undefined);
      }
    } catch (err) {
      this.errorMsg = typeof err === 'string' ? err : this.i18n.t('whiteboard.file.previewError');
    }
  }

  async openFile(event: MouseEvent, revealInFinder: boolean): Promise<void> {
    event.stopPropagation();
    const p = (this.node?.data?.path || '').trim();
    const aid = (this.node?.data?.assetId || '').trim();
    if (!p && !aid) {
      this.errorMsg = this.i18n.t('whiteboard.file.pathUnsetError');
      return;
    }
    this.errorMsg = '';
    try {
      if (p) {
        await this.api.openLocalFile(p, revealInFinder);
      } else {
        await this.api.openAsset(aid, this.node?.data?.name || undefined, revealInFinder);
      }
    } catch (err) {
      this.errorMsg = typeof err === 'string' ? err : this.i18n.t('whiteboard.file.openError');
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
