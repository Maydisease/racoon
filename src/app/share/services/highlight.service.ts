import {Injectable} from '@angular/core';
import {getIntlLocale, i18nT} from '../i18n';

import hljs from 'highlight.js/lib/core';
import javascript from 'highlight.js/lib/languages/javascript';
import typescript from 'highlight.js/lib/languages/typescript';
import scss from 'highlight.js/lib/languages/scss';
import css from 'highlight.js/lib/languages/css';
import rust from 'highlight.js/lib/languages/rust';
import go from 'highlight.js/lib/languages/go';
import c from 'highlight.js/lib/languages/c';
import php from 'highlight.js/lib/languages/php';
import java from 'highlight.js/lib/languages/java';
import sql from 'highlight.js/lib/languages/sql';
import python from 'highlight.js/lib/languages/python';
import swift from 'highlight.js/lib/languages/swift';
import xml from 'highlight.js/lib/languages/xml';
import wasm from 'highlight.js/lib/languages/wasm';
import objectivec from 'highlight.js/lib/languages/objectivec';
import json from 'highlight.js/lib/languages/json';
import bash from 'highlight.js/lib/languages/bash';

hljs.registerLanguage('javascript', javascript);
hljs.registerLanguage('typescript', typescript);
hljs.registerLanguage('scss', scss);
hljs.registerLanguage('css', css);
hljs.registerLanguage('go', go);
hljs.registerLanguage('rust', rust);
hljs.registerLanguage('c', c);
hljs.registerLanguage('php', php);
hljs.registerLanguage('java', java);
hljs.registerLanguage('sql', sql);
hljs.registerLanguage('python', python);
hljs.registerLanguage('swift', swift);
hljs.registerLanguage('xml', xml);
hljs.registerLanguage('wasm', wasm);
hljs.registerLanguage('objectivec', objectivec);
hljs.registerLanguage('json', json);
hljs.registerLanguage('bash', bash);

const LANG_ALIASES: Record<string, string> = {
  js: 'javascript',
  jsx: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  userscript: 'javascript',
  ts: 'typescript',
  tsx: 'typescript',
  py: 'python',
  rs: 'rust',
  golang: 'go',
  sh: 'bash',
  shell: 'bash',
  zsh: 'bash',
  console: 'bash',
  html: 'xml',
  htm: 'xml',
  svg: 'xml',
  vue: 'xml',
  objc: 'objectivec',
  'obj-c': 'objectivec',
  cpp: 'c',
  'c++': 'c',
  h: 'c',
  hpp: 'c',
  jsonc: 'json',
};

const AUTO_DETECT_SAMPLE_CHARS = 1200;
const SYNC_HIGHLIGHT_CHARS = 16_000;
const COLLAPSE_LINE_THRESHOLD = 28;
export const DEFERRED_SLICE_CHARS = 24_000;
export const MAX_HIGHLIGHT_CHARS = 280_000;

export function escapeCodeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function countCodeLines(code: string): number {
  if (!code) {
    return 0;
  }
  const end = code.endsWith('\n') ? code.length - 1 : code.length;
  if (end <= 0) {
    return 1;
  }
  let lines = 1;
  for (let i = 0; i < end; i++) {
    if (code.charCodeAt(i) === 10) {
      lines++;
    }
  }
  return lines;
}

const DISPLAY_LANG_NAMES: Record<string, string> = {
  javascript: 'JavaScript',
  typescript: 'TypeScript',
  python: 'Python',
  rust: 'Rust',
  go: 'Go',
  java: 'Java',
  c: 'C / C++',
  php: 'PHP',
  sql: 'SQL',
  swift: 'Swift',
  objectivec: 'Objective-C',
  scss: 'SCSS',
  css: 'CSS',
  xml: 'HTML / XML',
  json: 'JSON',
  bash: 'Shell',
  wasm: 'WebAssembly',
};

function wrapCodeContainerHtml(
  innerHtml: string,
  collapsible: boolean,
  lineCount: number,
  language: string | null,
  sourceLine?: number,
): string {
  const displayLang = (language && DISPLAY_LANG_NAMES[language]) || (language ? language.toUpperCase() : i18nT('common.code.plain'));
  const linesText = escapeCodeHtml(i18nT('common.code.lines', {count: lineCount}));
  const linesBadge = lineCount > 1 ? `<span class="code-head-lines" data-lines="${linesText}"></span>` : '';
  const srcLineAttr = sourceLine && sourceLine > 0 ? ` data-source-line="${sourceLine}"` : '';
  const copyCodeAria = escapeCodeHtml(i18nT('common.code.copyCode'));
  const copyLabel = escapeCodeHtml(i18nT('common.copy'));
  const copiedLabel = escapeCodeHtml(i18nT('common.copied'));
  const headBar =
    `<div class="code-head-bar">` +
    `<div class="code-head-left" aria-hidden="true">` +
    `<span class="code-lang-dot"></span>` +
    `<span class="code-lang-label" data-lang="${escapeCodeHtml(displayLang)}"></span>` +
    linesBadge +
    `</div>` +
    `<button type="button" class="code-copy-btn" aria-label="${copyCodeAria}">` +
    `<svg class="icon-copy" viewBox="0 0 16 16" aria-hidden="true">` +
    `<rect x="5.25" y="5.25" width="8.25" height="8.25" rx="1.7" fill="none" stroke="currentColor" stroke-width="1.4"/>` +
    `<path d="M3.5 10.5H3A1.5 1.5 0 0 1 1.5 9V3A1.5 1.5 0 0 1 3 1.5h6A1.5 1.5 0 0 1 10.5 3v.5" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>` +
    `</svg>` +
    `<svg class="icon-check" viewBox="0 0 16 16" aria-hidden="true">` +
    `<path d="M3.25 8.5 6.5 11.75l6.25-6.5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>` +
    `</svg>` +
    `<span class="copy-label" data-copy="${copyLabel}" data-copied="${copiedLabel}"></span>` +
    `</button>` +
    `</div>`;

  if (!collapsible || lineCount < COLLAPSE_LINE_THRESHOLD) {
    return `<div class="racoon-code-render-container"${srcLineAttr}>${headBar}<pre class="container">${innerHtml}</pre></div>`;
  }
  const toggleFoldAria = escapeCodeHtml(i18nT('common.code.toggleFold'));
  const moreLabel = escapeCodeHtml(i18nT('common.code.more'));
  const lessLabel = escapeCodeHtml(i18nT('common.code.less'));
  return (
    `<div class="racoon-code-render-container is-collapsible is-collapsed" data-code-lines="${lineCount}"${srcLineAttr}>` +
    headBar +
    `<div class="code-viewport">` +
    `<pre class="container">${innerHtml}</pre>` +
    `<div class="code-collapse-mask" aria-hidden="true"></div>` +
    `</div>` +
    `<button type="button" class="code-fold-bar" aria-expanded="false" aria-label="${toggleFoldAria}">` +
    `<span class="fold-pill">` +
    `<span class="fold-label" data-more="${moreLabel}" data-less="${lessLabel}"></span>` +
    `<svg class="fold-chevron" viewBox="0 0 16 16" aria-hidden="true">` +
    `<path d="M4.25 6.25 8 10l3.75-3.75" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>` +
    `</svg>` +
    `</span>` +
    `<span class="fold-meta" aria-hidden="true">` +
    `<span class="fold-match"></span>` +
    `</span>` +
    `</button>` +
    `</div>`
  );
}

@Injectable({providedIn: 'root'})
export class HighlightService {

  constructor() {
  }

  public resolveLanguage(code: string, info?: string | null): string | null {
    const raw = (info || '').trim().split(/\s+/)[0]?.toLowerCase() || '';
    if (raw) {
      const cleaned = raw.startsWith('language-') ? raw.slice('language-'.length) : raw;
      if (cleaned === 'text' || cleaned === 'plain' || cleaned === 'plaintext' || cleaned === 'txt') {
        return null;
      }
      const mapped = LANG_ALIASES[cleaned] || cleaned;
      return hljs.getLanguage(mapped) ? mapped : null;
    }
    if (!code) {
      return null;
    }
    const sample = code.length > AUTO_DETECT_SAMPLE_CHARS
      ? code.slice(0, AUTO_DETECT_SAMPLE_CHARS)
      : code;
    try {
      const detected = hljs.highlightAuto(sample);
      return detected.language && hljs.getLanguage(detected.language) ? detected.language : null;
    } catch {
      return null;
    }
  }

  public highlightSnippet(code: string, language: string): string {
    try {
      return hljs.highlight(code, {language, ignoreIllegals: true}).value;
    } catch {
      return escapeCodeHtml(code);
    }
  }

  public renderCodeBlock(
    code: string,
    info?: string | null,
    allowDeferred = true,
    collapsible = false,
    sourceLine?: number,
  ): { html: string; hasDeferred: boolean } {
    if (!code) {
      return {
        html: wrapCodeContainerHtml('', false, 0, this.resolveLanguage('', info), sourceLine),
        hasDeferred: false,
      };
    }

    const lineCount = countCodeLines(code);
    const language = this.resolveLanguage(code, info);
    if (!language) {
      if (code.length > MAX_HIGHLIGHT_CHARS) {
        const head = escapeCodeHtml(code.slice(0, MAX_HIGHLIGHT_CHARS));
        const omitted = code.length - MAX_HIGHLIGHT_CHARS;
        const tailNote = `\n<span class="md-long-omitted">${escapeCodeHtml(i18nT('common.code.omittedWithHint', {count: omitted.toLocaleString(getIntlLocale())}))}</span>`;
        return {
          html: wrapCodeContainerHtml(`${head}${tailNote}`, collapsible, lineCount, null, sourceLine),
          hasDeferred: false,
        };
      }
      return {
        html: wrapCodeContainerHtml(escapeCodeHtml(code), collapsible, lineCount, null, sourceLine),
        hasDeferred: false,
      };
    }

    if (!allowDeferred || code.length <= SYNC_HIGHLIGHT_CHARS) {
      const limit = Math.min(code.length, MAX_HIGHLIGHT_CHARS);
      const highlighted = this.highlightSnippet(code.slice(0, limit), language);
      const overflow = code.length > limit
        ? `\n<span class="md-long-omitted">${escapeCodeHtml(i18nT('common.code.omitted', {count: (code.length - limit).toLocaleString(getIntlLocale())}))}</span>`
        : '';
      return {
        html: wrapCodeContainerHtml(`${highlighted}${overflow}`, collapsible, lineCount, language, sourceLine),
        hasDeferred: false,
      };
    }

    let splitAt = code.indexOf('\n', SYNC_HIGHLIGHT_CHARS);
    if (splitAt === -1 || splitAt > SYNC_HIGHLIGHT_CHARS + 2048) {
      splitAt = SYNC_HIGHLIGHT_CHARS;
    } else {
      splitAt += 1;
    }

    const headHtml = this.highlightSnippet(code.slice(0, splitAt), language);
    const tailSlice = code.length > MAX_HIGHLIGHT_CHARS
      ? code.slice(splitAt, MAX_HIGHLIGHT_CHARS)
      : code.slice(splitAt);
    const tailEscaped = escapeCodeHtml(tailSlice);
    const overflowNote = code.length > MAX_HIGHLIGHT_CHARS
      ? `\n<span class="md-long-omitted">${escapeCodeHtml(i18nT('common.code.omitted', {count: (code.length - MAX_HIGHLIGHT_CHARS).toLocaleString(getIntlLocale())}))}</span>`
      : '';
    const inner = `<span>${headHtml}</span><span class="hljs-deferred-tail" data-hljs-lang="${language}">${tailEscaped}</span>${overflowNote}`;
    return {
      html: wrapCodeContainerHtml(inner, collapsible, lineCount, language, sourceLine),
      hasDeferred: true,
    };
  }

  public async transform(html: string, plugin: (s: HTMLElement) => Promise<HTMLElement>): Promise<string> {
    if (!html) {
      return '';
    }
    try {
      let htmlDom = new DOMParser().parseFromString(html, 'text/html').body;
      htmlDom = await plugin(htmlDom);
      htmlDom.querySelectorAll('pre').forEach((element) => {
        const codeElement = element.querySelector('code');
        const rawCode = codeElement?.textContent ?? element.textContent ?? '';
        const languageClass = codeElement?.getAttribute('class') ?? '';
        const {html: rendered} = this.renderCodeBlock(rawCode, languageClass, false);
        element.outerHTML = rendered;
      });
      return htmlDom.innerHTML;
    } catch {
      return html;
    }
  }
}
