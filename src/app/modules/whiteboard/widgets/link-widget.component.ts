import {Component, EventEmitter, Input, Output} from '@angular/core';
import {shell} from '@tauri-apps/api';
import {LinkNodeData, WhiteboardNode} from '../whiteboard.types';
import {WhiteboardWidgetComponent} from './whiteboard-widget.base';

@Component({
  selector: 'wb-link-widget',
  template: `
    <div class="wb-link-card" [style.--accent]="node.data.accent || '#5CB8F6'">
      <div class="link-bar"></div>
      <div class="link-body" *ngIf="!editing; else editTpl">
        <div class="link-head">
          <span class="link-domain">{{ domain }}</span>
          <button
            type="button"
            class="link-open-btn"
            [attr.title]="'whiteboard.link.openBrowserTip' | t"
            (mousedown)="$event.stopPropagation()"
            (pointerdown)="$event.stopPropagation()"
            (click)="openUrl($event)"
          >
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path d="M6.5 3.5H3.8A1.3 1.3 0 0 0 2.5 4.8v7.4a1.3 1.3 0 0 0 1.3 1.3h7.4a1.3 1.3 0 0 0 1.3-1.3V9.5M9.5 2.5h4v4M13.3 2.7 7.4 8.6" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>
            </svg>
          </button>
        </div>
        <div class="link-title">{{ node.data.title || domain || ('whiteboard.link.untitled' | t) }}</div>
        <div class="link-url">{{ node.data.url || ('whiteboard.link.emptyUrlHint' | t) }}</div>
        <div class="link-note" *ngIf="node.data.note">{{ node.data.note }}</div>
      </div>

      <ng-template #editTpl>
        <div
          class="link-edit-form"
          (mousedown)="$event.stopPropagation()"
          (pointerdown)="$event.stopPropagation()"
          (keydown)="onKeyDown($event)"
        >
          <input
            class="link-input"
            type="text"
            [placeholder]="'whiteboard.link.titlePlaceholder' | t"
            [value]="node.data.title || ''"
            (input)="dataChange.emit({title: $any($event.target).value})"
          />
          <input
            class="link-input mono"
            type="text"
            placeholder="https://example.com"
            [value]="node.data.url || ''"
            (input)="dataChange.emit({url: $any($event.target).value})"
          />
          <input
            class="link-input"
            type="text"
            [placeholder]="'whiteboard.link.notePlaceholder' | t"
            [value]="node.data.note || ''"
            (input)="dataChange.emit({note: $any($event.target).value})"
          />
          <div class="link-edit-foot">
            <button type="button" class="link-done-btn" (click)="editingChange.emit(false)">{{ 'common.done' | t }}</button>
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
      .wb-link-card {
        width: 100%;
        height: 100%;
        border-radius: 12px;
        background: linear-gradient(165deg, var(--rc-pane, #212633) 0%, var(--rc-pane, #1A1E28) 100%);
        border: 1px solid rgba(var(--rc-ink-rgb), .1);
        box-shadow: 0 12px 28px rgba(var(--rc-shadow-rgb), calc(.34 * var(--rc-shadow-strength))), inset 0 1px 0 rgba(255, 255, 255, .07);
        overflow: hidden;
        display: flex;
        flex-direction: column;
        box-sizing: border-box;
      }
      .link-bar {
        height: 3px;
        background: var(--accent, #5CB8F6);
        opacity: .85;
        flex-shrink: 0;
      }
      .link-body {
        flex: 1;
        min-height: 0;
        padding: 12px 14px;
        display: flex;
        flex-direction: column;
        gap: 6px;
        overflow: hidden;
      }
      .link-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
      }
      .link-domain {
        font-size: 11px;
        font-weight: 600;
        letter-spacing: .02em;
        color: var(--accent, var(--rc-link, #5CB8F6));
        background: rgba(92, 184, 246, .12);
        padding: 2px 8px;
        border-radius: 999px;
        max-width: 180px;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .link-open-btn {
        width: 24px;
        height: 24px;
        border-radius: 6px;
        border: 1px solid rgba(var(--rc-ink-rgb), .09);
        background: rgba(var(--rc-ink-rgb), .05);
        color: var(--rc-ink, #CBD5E1);
        display: inline-flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        padding: 0;
      }
      .link-open-btn:hover {
        color: var(--rc-ink, #FFF);
        background: rgba(92, 184, 246, .22);
        border-color: rgba(92, 184, 246, .45);
      }
      .link-open-btn svg {
        width: 13px;
        height: 13px;
      }
      .link-title {
        font-size: 14.5px;
        font-weight: 600;
        color: var(--rc-ink, #EFF4FC);
        line-height: 1.35;
        display: -webkit-box;
        -webkit-line-clamp: 2;
        -webkit-box-orient: vertical;
        overflow: hidden;
      }
      .link-url {
        font-family: ui-monospace, "SF Mono", Menlo, monospace;
        font-size: 11.5px;
        color: rgba(var(--rc-dim-rgb, 178, 194, 218), .62);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .link-note {
        margin-top: 2px;
        font-size: 12.5px;
        color: rgba(var(--rc-dim-rgb, 214, 224, 240), .78);
        line-height: 1.45;
        overflow: hidden;
        display: -webkit-box;
        -webkit-line-clamp: 2;
        -webkit-box-orient: vertical;
      }
      .link-edit-form {
        flex: 1;
        padding: 10px 12px;
        display: flex;
        flex-direction: column;
        gap: 6px;
        justify-content: center;
      }
      .link-input {
        height: 28px;
        padding: 0 9px;
        border-radius: 6px;
        border: 1px solid rgba(var(--rc-ink-rgb), .12);
        background: rgba(var(--rc-layer-rgb, 11, 14, 20), .55);
        color: var(--rc-ink, #EFF4FC);
        font-size: 12.5px;
        outline: none;
      }
      .link-input:focus {
        border-color: rgba(92, 184, 246, .6);
      }
      .link-input.mono {
        font-family: ui-monospace, "SF Mono", Menlo, monospace;
        font-size: 11.5px;
      }
      .link-edit-foot {
        display: flex;
        justify-content: flex-end;
      }
      .link-done-btn {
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
    `,
  ],
})
export class LinkWidgetComponent implements WhiteboardWidgetComponent<LinkNodeData> {
  @Input() node!: WhiteboardNode<LinkNodeData>;
  @Input() selected = false;
  @Input() editing = false;
  @Output() dataChange = new EventEmitter<Partial<LinkNodeData>>();
  @Output() editingChange = new EventEmitter<boolean>();

  get domain(): string {
    const raw = (this.node?.data?.url || '').trim();
    if (!raw) return 'LINK';
    try {
      const normalized = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
      return new URL(normalized).hostname.replace(/^www\./, '');
    } catch {
      return 'LINK';
    }
  }

  openUrl(event: MouseEvent) {
    event.stopPropagation();
    const raw = (this.node?.data?.url || '').trim();
    if (!raw) return;
    const normalized = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    shell.open(normalized).catch(() => {});
  }

  onKeyDown(event: KeyboardEvent) {
    event.stopPropagation();
    if (event.key === 'Escape' || (event.key === 'Enter' && (event.metaKey || event.ctrlKey))) {
      event.preventDefault();
      this.editingChange.emit(false);
    }
  }
}
