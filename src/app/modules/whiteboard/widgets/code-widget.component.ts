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
import hljs from 'highlight.js/lib/core';
import {CODE_LANGUAGES, CodeNodeData, WhiteboardNode} from '../whiteboard.types';
import {WhiteboardWidgetComponent} from './whiteboard-widget.base';

const MAX_HIGHLIGHT_CHARS = 9000;
const MAX_HIGHLIGHT_LINES = 200;
const MAX_PREVIEW_TOTAL_CHARS = 18000;
const CODE_HTML_CACHE_LIMIT = 80;
const codeHtmlCache = new Map<string, string>();

function hashText(str: string): string {
  let h = 2166136261;
  const step = str.length > 2048 ? Math.floor(str.length / 512) : 1;
  for (let i = 0; i < str.length; i += step) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `${str.length}:${(h >>> 0).toString(36)}`;
}

@Component({
  selector: 'wb-code-widget',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="wb-code-card">
      <div class="wb-code-head" [style.border-top-color]="data.accent || '#A78BFA'">
        <span class="wb-code-lights" aria-hidden="true">
          <i></i><i></i><i></i>
        </span>
        @if (editing) {
          <input
            class="wb-code-title-input"
            [value]="data.title"
            [placeholder]="'whiteboard.defaults.codeTitle' | t"
            (pointerdown)="$event.stopPropagation()"
            (mousedown)="$event.stopPropagation()"
            (input)="onTitleInput($event)"
          />
          <select
            class="wb-code-lang-select"
            [value]="data.language || 'typescript'"
            (pointerdown)="$event.stopPropagation()"
            (mousedown)="$event.stopPropagation()"
            (change)="onLanguageChange($event)"
          >
            @for (lang of languages; track lang) {
              <option [value]="lang">{{ lang }}</option>
            }
          </select>
        } @else {
          <span class="wb-code-title">{{ data.title || ('whiteboard.defaults.codeTitle' | t) }}</span>
          <span class="wb-code-lang">{{ data.language || 'typescript' }}</span>
        }
        <button
          type="button"
          class="wb-code-btn"
          (pointerdown)="$event.stopPropagation()"
          (mousedown)="$event.stopPropagation()"
          (click)="copyCode($event)"
        >{{ (copied ? 'common.copied' : 'common.copy') | t }}</button>
        <button
          type="button"
          class="wb-code-btn"
          (pointerdown)="$event.stopPropagation()"
          (mousedown)="$event.stopPropagation()"
          (click)="toggleEdit($event)"
        >{{ (editing ? 'common.done' : 'common.edit') | t }}</button>
      </div>

      @if (editing) {
        <textarea
          #codeEditor
          class="wb-code-editor"
          spellcheck="false"
          [value]="data.code"
          [placeholder]="'whiteboard.code.placeholder' | t"
          (pointerdown)="$event.stopPropagation()"
          (mousedown)="$event.stopPropagation()"
          (wheel)="onAreaWheel($event)"
          (input)="onCodeInput($event)"
          (keydown.escape)="editingChange.emit(false)"
        ></textarea>
      } @else {
        <pre class="wb-code-view" (wheel)="onAreaWheel($event)" (scroll)="onCodeScroll($event)">@if (!(data.code || '').trim()) {<span style="opacity:.45">{{ 'whiteboard.code.emptyHint' | t }}</span>} @else {<code class="hljs" [innerHTML]="highlightedHtml"></code>@if (tailChunk) {<span class="wb-code-tail">{{ tailChunk }}</span>}@if (hasMoreCode) {<button type="button" class="wb-code-more" (pointerdown)="$event.stopPropagation()" (mousedown)="$event.stopPropagation()" (click)="expandMoreCode($event)">{{ 'whiteboard.code.loadMore' | t:{shown: shownCharsKb, total: totalCharsKb} }}</button>}}</pre>
      }
    </div>
  `,
  styles: [`
    :host {
      display: block;
      width: 100%;
      height: 100%;
    }
    .wb-code-card {
      width: 100%;
      height: 100%;
      display: flex;
      flex-direction: column;
      border-radius: 14px;
      background: var(--rc-pane, #171921);
      border: 1px solid rgba(var(--rc-ink-rgb), .11);
      box-shadow: 0 12px 32px rgba(var(--rc-shadow-rgb), calc(.44 * var(--rc-shadow-strength))), inset 0 1px 0 rgba(255, 255, 255, .06);
      overflow: hidden;
      box-sizing: border-box;
    }
    .wb-code-head {
      display: flex;
      align-items: center;
      gap: 7px;
      padding: 8px 10px;
      border-top: 3px solid #A78BFA;
      border-bottom: 1px solid rgba(var(--rc-ink-rgb), .07);
      background: rgba(var(--rc-ink-rgb), .025);
      flex-shrink: 0;
    }
    .wb-code-lights {
      display: inline-flex;
      gap: 5px;
      margin-right: 2px;
      i {
        width: 7px;
        height: 7px;
        border-radius: 50%;
        background: rgba(var(--rc-ink-rgb), .18);
      }
    }
    .wb-code-title {
      flex: 1;
      min-width: 0;
      font-size: 12.5px;
      font-weight: 600;
      color: var(--rc-ink, #E5ECF7);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .wb-code-title-input {
      flex: 1;
      min-width: 0;
      background: rgba(var(--rc-ink-rgb), .07);
      border: 1px solid rgba(var(--rc-ink-rgb), .16);
      border-radius: 5px;
      padding: 2px 6px;
      color: var(--rc-text-primary);
      font-size: 12px;
      outline: none;
      user-select: text;
      -webkit-user-select: text;
    }
    .wb-code-lang {
      font-size: 10.5px;
      font-family: ui-monospace, "SF Mono", Menlo, monospace;
      padding: 1px 6px;
      border-radius: 5px;
      background: rgba(167, 139, 250, .14);
      color: var(--rc-violet, #C9B8FF);
      text-transform: lowercase;
    }
    .wb-code-lang-select {
      height: 22px;
      border-radius: 5px;
      border: 1px solid rgba(var(--rc-ink-rgb), .14);
      background: var(--rc-pane, #222632);
      color: var(--rc-ink, #DCE5F2);
      font-size: 11px;
      outline: none;
    }
    .wb-code-btn {
      height: 22px;
      padding: 0 7px;
      border-radius: 6px;
      border: 1px solid rgba(var(--rc-ink-rgb), .1);
      background: rgba(var(--rc-ink-rgb), .05);
      color: var(--rc-ink, #B9C4D6);
      font-size: 11px;
      cursor: pointer;

      &:hover {
        background: rgba(var(--rc-ink-rgb), .13);
        color: var(--rc-ink, #F8FAFC);
      }
    }
    .wb-code-editor {
      flex: 1;
      width: 100%;
      resize: none;
      border: none;
      outline: none;
      background: var(--rc-recessed, #13151C);
      color: var(--rc-ink, #E2E8F0);
      padding: 12px 14px;
      font-family: ui-monospace, "SF Mono", Menlo, Monaco, Consolas, monospace;
      font-size: 12.5px;
      line-height: 1.58;
      tab-size: 2;
      box-sizing: border-box;
      user-select: text;
      -webkit-user-select: text;
    }
    .wb-code-view {
      flex: 1;
      min-height: 0;
      margin: 0;
      overflow: auto;
      contain: strict;
      padding: 12px 14px;
      font-family: ui-monospace, "SF Mono", Menlo, Monaco, Consolas, monospace;
      font-size: 12.5px;
      line-height: 1.58;
      color: var(--rc-ink, #DCE5F2);
      user-select: text;
      -webkit-user-select: text;

      code.hljs {
        background: transparent;
        padding: 0;
      }
    }
    .wb-code-tail {
      color: var(--rc-ink, #C7D4E8);
    }
    .wb-code-more {
      display: block;
      margin: 12px 0 4px;
      padding: 5px 12px;
      border-radius: 7px;
      border: 1px solid rgba(167, 139, 250, .3);
      background: rgba(167, 139, 250, .12);
      color: var(--rc-ink, #D7C9FF);
      font-size: 11.5px;
      font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", sans-serif;
      cursor: pointer;

      &:hover {
        background: rgba(167, 139, 250, .22);
      }
    }
  `],
})
export class CodeWidgetComponent implements WhiteboardWidgetComponent<CodeNodeData>, OnChanges {
  @Input() node!: WhiteboardNode<CodeNodeData>;
  @Input() selected = false;
  @Input() editing = false;

  @Output() dataChange = new EventEmitter<Partial<CodeNodeData>>();
  @Output() editingChange = new EventEmitter<boolean>();

  @ViewChild('codeEditor') codeEditor?: ElementRef<HTMLTextAreaElement>;

  readonly languages = CODE_LANGUAGES;
  highlightedHtml: SafeHtml = '';
  tailChunk = '';
  hasMoreCode = false;
  shownCharsKb = '0';
  totalCharsKb = '0';
  copied = false;
  private lastKey = '';
  private previewLimit = MAX_PREVIEW_TOTAL_CHARS;
  private highlightedCut = 0;

  constructor(private sanitizer: DomSanitizer) {}

  get data(): CodeNodeData {
    return this.node.data;
  }

  ngOnChanges(changes: SimpleChanges): void {
    const code = this.node?.data?.code ?? '';
    const lang = (this.node?.data?.language || 'typescript').toLowerCase();
    const key = `${lang}\0${hashText(code)}`;
    if (key !== this.lastKey || !this.highlightedHtml) {
      this.lastKey = key;
      this.previewLimit = MAX_PREVIEW_TOTAL_CHARS;
      this.renderCode(code, lang, key);
    }
    if (changes['editing']?.currentValue === true) {
      setTimeout(() => {
        this.codeEditor?.nativeElement?.focus();
      });
    }
  }

  private renderCode(code: string, lang: string, cacheKey?: string): void {
    const key = cacheKey ?? `${lang}\0${hashText(code)}`;
    // Split giant code blocks so hljs only generates <= ~400 span tokens for the visible head,
    // while remaining text renders lazily as 1 plain text node (100% scrollable, 0 DOM bloat!)
    let cut = code.length;
    if (code.length > MAX_HIGHLIGHT_CHARS) {
      let lineEnd = MAX_HIGHLIGHT_CHARS;
      let lines = 0;
      for (let i = 0; i < code.length && i < MAX_HIGHLIGHT_CHARS; i++) {
        if (code.charCodeAt(i) === 10) {
          lines++;
          if (lines >= MAX_HIGHLIGHT_LINES) {
            lineEnd = i + 1;
            break;
          }
        }
      }
      const nextNl = code.indexOf('\n', lineEnd);
      cut = nextNl >= 0 && nextNl < lineEnd + 200 ? nextNl + 1 : lineEnd;
    }
    this.highlightedCut = cut;

    let safe = codeHtmlCache.get(key);
    if (safe === undefined) {
      const head = cut < code.length ? code.slice(0, cut) : code;
      let html = '';
      const mapped = lang === 'html' ? 'xml' : lang;
      if (head.trim()) {
        if (hljs.getLanguage(mapped)) {
          try {
            html = hljs.highlight(head, {language: mapped, ignoreIllegals: true}).value;
          } catch {
            html = this.escapeHtml(head);
          }
        } else {
          html = this.escapeHtml(head);
        }
      }
      safe = this.sanitizer.sanitize(SecurityContext.HTML, html) || '';
      if (codeHtmlCache.size >= CODE_HTML_CACHE_LIMIT) {
        const firstKey = codeHtmlCache.keys().next().value;
        if (firstKey !== undefined) codeHtmlCache.delete(firstKey);
      }
      codeHtmlCache.set(key, safe);
    }

    this.highlightedHtml = this.sanitizer.bypassSecurityTrustHtml(safe);
    this.updateTailSlice(code);
  }

  private updateTailSlice(code: string): void {
    if (this.highlightedCut < code.length) {
      const end = Math.min(code.length, this.previewLimit);
      this.tailChunk = code.slice(this.highlightedCut, end);
      this.hasMoreCode = end < code.length;
      this.shownCharsKb = (end / 1024).toFixed(1);
      this.totalCharsKb = (code.length / 1024).toFixed(1);
    } else {
      this.tailChunk = '';
      this.hasMoreCode = false;
    }
  }

  onCodeScroll(event: Event): void {
    if (!this.hasMoreCode) return;
    const el = event.currentTarget as HTMLElement;
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 160) {
      this.previewLimit += 24000;
      this.updateTailSlice(this.node?.data?.code ?? '');
    }
  }

  expandMoreCode(event: MouseEvent): void {
    event.stopPropagation();
    this.previewLimit += 64000;
    this.updateTailSlice(this.node?.data?.code ?? '');
  }

  private escapeHtml(str: string): string {
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  toggleEdit(event: MouseEvent): void {
    event.stopPropagation();
    this.editingChange.emit(!this.editing);
  }

  onTitleInput(event: Event): void {
    this.dataChange.emit({title: (event.target as HTMLInputElement).value});
  }

  onLanguageChange(event: Event): void {
    const language = (event.target as HTMLSelectElement).value;
    this.renderCode(this.data.code || '', language);
    this.dataChange.emit({language});
  }

  onCodeInput(event: Event): void {
    const code = (event.target as HTMLTextAreaElement).value;
    const lang = (this.data.language || 'typescript').toLowerCase();
    this.lastKey = `${lang}\0${hashText(code)}`;
    this.renderCode(code, lang, this.lastKey);
    this.dataChange.emit({code});
  }

  async copyCode(event: MouseEvent): Promise<void> {
    event.stopPropagation();
    try {
      await navigator.clipboard.writeText(this.data.code || '');
      this.copied = true;
      setTimeout(() => {
        this.copied = false;
      }, 1400);
    } catch {
      // ignore
    }
  }

  onAreaWheel(event: WheelEvent): void {
    if (event.ctrlKey || event.metaKey) return;
    const el = event.currentTarget as HTMLElement | null;
    if (el && (el.scrollHeight > el.clientHeight + 2 || el.scrollWidth > el.clientWidth + 2)) {
      event.stopPropagation();
    }
  }
}
