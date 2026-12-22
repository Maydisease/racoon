import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  EventEmitter,
  Input,
  OnChanges,
  Output,
  SecurityContext,
  SimpleChanges,
  ViewChild,
} from '@angular/core';
import {DomSanitizer, SafeHtml} from '@angular/platform-browser';
import MarkdownIt from 'markdown-it';
// @ts-ignore
import taskLists from 'markdown-it-task-lists';
import hljs from 'highlight.js/lib/core';
import {MarkdownNodeData, WhiteboardNode} from '../whiteboard.types';
import {WhiteboardWidgetComponent} from './whiteboard-widget.base';

const MD_PREVIEW_MAX_CHARS = 9000;
const MD_BLOCK_HLJS_MAX_CHARS = 4000;
const MD_CACHE_LIMIT = 80;
const mdHtmlCache = new Map<string, string>();

function hashMd(str: string): string {
  let h = 2166136261;
  const step = str.length > 2048 ? Math.floor(str.length / 512) : 1;
  for (let i = 0; i < str.length; i += step) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `${str.length}:${(h >>> 0).toString(36)}`;
}

const mdCard = new MarkdownIt({
  html: false,
  linkify: true,
  breaks: true,
  highlight: (str: string, lang: string): string => {
    const cleanLang = (lang || '').trim().toLowerCase();
    if (str.length <= MD_BLOCK_HLJS_MAX_CHARS && cleanLang && hljs.getLanguage(cleanLang)) {
      try {
        return `<pre class="wb-md-pre"><code class="hljs">${hljs.highlight(str, {
          language: cleanLang,
          ignoreIllegals: true,
        }).value}</code></pre>`;
      } catch {
        // fallback below
      }
    }
    const escaped = mdCard.utils.escapeHtml(str);
    return `<pre class="wb-md-pre"><code>${escaped}</code></pre>`;
  },
});
mdCard.use(taskLists, {enabled: false});

@Component({
  selector: 'wb-markdown-widget',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="wb-md-card" [class.is-editing]="editing">
      <div class="wb-md-header" [style.border-top-color]="data.accent || '#5CB8F6'">
        <span class="wb-md-dot" [style.background]="data.accent || '#5CB8F6'"></span>
        @if (editing) {
          <input
            class="wb-md-title-input"
            [value]="data.title"
            [placeholder]="'whiteboard.markdown.titlePlaceholder' | t"
            (pointerdown)="$event.stopPropagation()"
            (mousedown)="$event.stopPropagation()"
            (input)="onTitleInput($event)"
            (keydown.escape)="stopEditing($event)"
          />
        } @else {
          <span class="wb-md-title">{{ data.title || ('whiteboard.widgetType.markdown' | t) }}</span>
        }
        <button
          type="button"
          class="wb-md-toggle"
          [attr.title]="(editing ? 'whiteboard.inspector.doneEditing' : 'whiteboard.inspector.editMarkdown') | t"
          (pointerdown)="$event.stopPropagation()"
          (mousedown)="$event.stopPropagation()"
          (click)="toggleEdit($event)"
        >
          {{ (editing ? 'common.preview' : 'common.edit') | t }}
        </button>
      </div>

      @if (editing) {
        <textarea
          #editorRef
          class="wb-md-editor"
          [value]="data.markdown"
          [placeholder]="'whiteboard.markdown.placeholder' | t"
          (pointerdown)="$event.stopPropagation()"
          (mousedown)="$event.stopPropagation()"
          (wheel)="onScrollAreaWheel($event)"
          (input)="onMarkdownInput($event)"
          (keydown.escape)="stopEditing($event)"
        ></textarea>
      } @else {
        <div
          class="wb-md-body"
          (wheel)="onScrollAreaWheel($event)"
          (scroll)="onBodyScroll($event)"
          (click)="onBodyClick($event)"
        >
          @if (!(data.markdown || '').trim()) {
            <p style="opacity:.45;margin:0">{{ 'whiteboard.markdown.emptyHint' | t }}</p>
          } @else {
            <div class="wb-md-content" [innerHTML]="renderedHtml"></div>
          }
          @if (hasMoreMarkdown) {
            <button
              type="button"
              class="wb-md-more"
              (pointerdown)="$event.stopPropagation()"
              (mousedown)="$event.stopPropagation()"
              (click)="expandMoreMarkdown($event)"
            >{{ 'whiteboard.markdown.loadMore' | t:{shown: shownKb, total: totalKb} }}</button>
          }
        </div>
      }
    </div>
  `,
  styles: [`
    :host {
      display: block;
      width: 100%;
      height: 100%;
    }
    .wb-md-card {
      width: 100%;
      height: 100%;
      display: flex;
      flex-direction: column;
      border-radius: 14px;
      background: linear-gradient(180deg, var(--rc-raised, #252831) 0%, var(--rc-pane, #1F222A) 100%);
      border: 1px solid rgba(var(--rc-ink-rgb), .11);
      box-shadow: 0 12px 30px rgba(var(--rc-shadow-rgb), calc(.38 * var(--rc-shadow-strength))), inset 0 1px 0 rgba(255, 255, 255, .07);
      overflow: hidden;
      box-sizing: border-box;
    }
    .wb-md-header {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 10px 12px 9px;
      border-top: 3px solid #5CB8F6;
      border-bottom: 1px solid rgba(var(--rc-ink-rgb), .07);
      background: rgba(var(--rc-ink-rgb), .025);
      flex-shrink: 0;
    }
    .wb-md-dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      flex-shrink: 0;
    }
    .wb-md-title {
      flex: 1;
      min-width: 0;
      font-size: 13px;
      font-weight: 600;
      color: var(--rc-ink, #ECF1F8);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .wb-md-title-input {
      flex: 1;
      min-width: 0;
      background: var(--rc-hover);
      border: 1px solid rgba(var(--rc-ink-rgb), .14);
      border-radius: 6px;
      padding: 2px 7px;
      color: var(--rc-ink, #F1F5FA);
      font-size: 13px;
      font-weight: 600;
      outline: none;
    }
    .wb-md-toggle {
      flex-shrink: 0;
      height: 22px;
      padding: 0 8px;
      border-radius: 6px;
      border: 1px solid rgba(var(--rc-ink-rgb), .1);
      background: rgba(var(--rc-ink-rgb), .05);
      color: var(--rc-ink, #B9C4D6);
      font-size: 11px;
      cursor: pointer;
      transition: background .15s ease, color .15s ease;
    }
    .wb-md-toggle:hover {
      background: rgba(var(--rc-ink-rgb), .12);
      color: var(--rc-ink, #F3F6FB);
    }
    .wb-md-editor {
      flex: 1;
      width: 100%;
      resize: none;
      border: none;
      outline: none;
      background: rgba(var(--rc-layer-rgb, 13, 15, 20), .42);
      color: var(--rc-ink, #DCE5F2);
      padding: 12px 14px;
      font-family: ui-monospace, "SF Mono", Menlo, Monaco, Consolas, monospace;
      font-size: 12.5px;
      line-height: 1.6;
      box-sizing: border-box;
      user-select: text;
      -webkit-user-select: text;
    }
    .wb-md-body {
      flex: 1;
      min-height: 0;
      overflow-y: auto;
      contain: strict;
      padding: 12px 15px 14px;
      color: var(--rc-ink, #D7E0EE);
      font-size: 13px;
      line-height: 1.62;
      word-break: break-word;
      user-select: text;
      -webkit-user-select: text;
    }
    .wb-md-more {
      display: block;
      margin: 10px 0 2px;
      padding: 5px 12px;
      border-radius: 7px;
      border: 1px solid rgba(92, 184, 246, .32);
      background: rgba(92, 184, 246, .12);
      color: var(--rc-link, #A5D8FF);
      font-size: 11.5px;
      cursor: pointer;

      &:hover {
        background: rgba(92, 184, 246, .22);
      }
    }
    .wb-md-content ::ng-deep > * {
      content-visibility: auto;
      contain-intrinsic-size: auto 32px;
    }
    .wb-md-content ::ng-deep {
      h1, h2, h3, h4 {
        margin: 0.55em 0 0.35em;
        color: var(--rc-ink, #F2F6FC);
        font-weight: 650;
        line-height: 1.32;
      }
      h1 { font-size: 1.24em; }
      h2 { font-size: 1.12em; }
      h3 { font-size: 1.03em; }
      > :first-child { margin-top: 0; }
      > :last-child { margin-bottom: 0; }
      p { margin: 0 0 0.55em; }
      ul, ol { margin: 0 0 0.55em; padding-left: 1.35em; }
      li { margin: 0.2em 0; }
      blockquote {
        margin: 0.5em 0;
        padding: 4px 10px;
        border-left: 3px solid rgba(92, 184, 246, .55);
        background: rgba(var(--rc-ink-rgb), .03);
        color: var(--rc-muted, #A8B6CC);
        border-radius: 0 6px 6px 0;
      }
      code {
        font-family: ui-monospace, "SF Mono", Menlo, monospace;
        font-size: 0.9em;
        background: rgba(var(--rc-ink-rgb), .08);
        padding: 1px 5px;
        border-radius: 4px;
        color: var(--rc-warning, #F5C77E);
      }
      pre.wb-md-pre {
        margin: 0.55em 0;
        padding: 9px 11px;
        border-radius: 8px;
        background: rgba(var(--rc-layer-rgb, 12, 14, 19), .7);
        border: 1px solid rgba(var(--rc-ink-rgb), .08);
        overflow-x: auto;
      }
      pre.wb-md-pre code {
        background: transparent;
        padding: 0;
        color: var(--rc-ink, #DCE5F2);
      }
      a {
        color: var(--rc-link, #6DBBF8);
        text-decoration: underline;
        text-underline-offset: 2px;
      }
      hr {
        border: none;
        border-top: 1px solid rgba(var(--rc-ink-rgb), .1);
        margin: 0.7em 0;
      }
      table {
        width: 100%;
        border-collapse: collapse;
        font-size: 12px;
        margin: 0.5em 0;
      }
      th, td {
        border: 1px solid rgba(var(--rc-ink-rgb), .1);
        padding: 4px 7px;
        text-align: left;
      }
      th {
        background: rgba(var(--rc-ink-rgb), .05);
        color: var(--rc-ink, #EFF4FB);
      }
      .task-list-item {
        list-style: none;
        margin-left: -1.1em;
      }
      .task-list-item-checkbox {
        margin-right: 6px;
        vertical-align: middle;
      }
    }
  `],
})
export class MarkdownWidgetComponent implements WhiteboardWidgetComponent<MarkdownNodeData>, OnChanges {
  @Input() node!: WhiteboardNode<MarkdownNodeData>;
  @Input() selected = false;
  @Input() editing = false;

  @Output() dataChange = new EventEmitter<Partial<MarkdownNodeData>>();
  @Output() editingChange = new EventEmitter<boolean>();

  @ViewChild('editorRef') editorRef?: ElementRef<HTMLTextAreaElement>;

  renderedHtml: SafeHtml = '';
  hasMoreMarkdown = false;
  shownKb = '0';
  totalKb = '0';
  private lastKey = '';
  private previewLimit = MD_PREVIEW_MAX_CHARS;

  constructor(private sanitizer: DomSanitizer) {}

  get data(): MarkdownNodeData {
    return this.node.data;
  }

  ngOnChanges(changes: SimpleChanges): void {
    const md = this.node?.data?.markdown ?? '';
    const key = hashMd(md);
    if (key !== this.lastKey || !this.renderedHtml) {
      this.lastKey = key;
      this.previewLimit = MD_PREVIEW_MAX_CHARS;
      this.renderMarkdown(md, key);
    }
    if (changes['editing']?.currentValue === true) {
      setTimeout(() => {
        const el = this.editorRef?.nativeElement;
        if (el) {
          el.focus();
          el.setSelectionRange(el.value.length, el.value.length);
        }
      });
    }
  }

  private renderMarkdown(md: string, baseHash?: string): void {
    let slice = md;
    if (md.length > this.previewLimit) {
      let cut = md.lastIndexOf('\n\n', this.previewLimit);
      if (cut < this.previewLimit * 0.55) {
        cut = md.indexOf('\n', this.previewLimit);
        if (cut < 0 || cut > this.previewLimit + 300) cut = this.previewLimit;
      }
      slice = md.slice(0, cut);
      // Close unclosed fenced code block if cut mid-fence
      const fences = (slice.match(/^```/gm) || []).length;
      if (fences % 2 === 1) slice += '\n```';
      this.hasMoreMarkdown = true;
      this.shownKb = (cut / 1024).toFixed(1);
      this.totalKb = (md.length / 1024).toFixed(1);
    } else {
      this.hasMoreMarkdown = false;
    }

    const cacheKey = `${baseHash ?? hashMd(md)}:${slice.length}`;
    let sanitized = mdHtmlCache.get(cacheKey);
    if (sanitized === undefined) {
      const raw = slice.trim() ? mdCard.render(slice) : '';
      sanitized = this.sanitizer.sanitize(SecurityContext.HTML, raw) || '';
      if (mdHtmlCache.size >= MD_CACHE_LIMIT) {
        const firstKey = mdHtmlCache.keys().next().value;
        if (firstKey !== undefined) mdHtmlCache.delete(firstKey);
      }
      mdHtmlCache.set(cacheKey, sanitized);
    }
    this.renderedHtml = this.sanitizer.bypassSecurityTrustHtml(sanitized);
  }

  onBodyScroll(event: Event): void {
    if (!this.hasMoreMarkdown) return;
    const el = event.currentTarget as HTMLElement;
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 180) {
      this.previewLimit += 18000;
      this.renderMarkdown(this.node?.data?.markdown ?? '', this.lastKey);
    }
  }

  expandMoreMarkdown(event: MouseEvent): void {
    event.stopPropagation();
    this.previewLimit += 48000;
    this.renderMarkdown(this.node?.data?.markdown ?? '', this.lastKey);
  }

  toggleEdit(event: MouseEvent): void {
    event.stopPropagation();
    this.editingChange.emit(!this.editing);
  }

  onTitleInput(event: Event): void {
    const target = event.target as HTMLInputElement;
    this.dataChange.emit({title: target.value});
  }

  onMarkdownInput(event: Event): void {
    const target = event.target as HTMLTextAreaElement;
    this.lastKey = hashMd(target.value);
    this.renderMarkdown(target.value, this.lastKey);
    this.dataChange.emit({markdown: target.value});
  }

  stopEditing(event: Event): void {
    event.stopPropagation();
    this.editingChange.emit(false);
  }

  onScrollAreaWheel(event: WheelEvent): void {
    if (event.ctrlKey || event.metaKey) {
      return;
    }
    const el = event.currentTarget as HTMLElement | null;
    if (!el) return;
    if (el.scrollHeight > el.clientHeight + 2) {
      event.stopPropagation();
    }
  }

  onBodyClick(event: MouseEvent): void {
    const target = event.target as HTMLElement | null;
    const anchor = target?.closest('a') as HTMLAnchorElement | null;
    if (anchor?.href) {
      event.preventDefault();
      event.stopPropagation();
      window.open(anchor.href, '_blank', 'noopener,noreferrer');
    }
  }
}
