// Shared CommonMark + GFM AST parser & 1:1 HTML renderer for Racoon Cloud Web/PWA.
// Reuses the exact src/app/share/markdown-ast/md-to-pm.ts AST and lowlight syntax highlighter
// so Reading Preview and TipTap WYSIWYG render 100% identically across every Markdown construct.
import { common, createLowlight } from 'lowlight';
import { extractTocFromPmJson, markdownToPmJson } from '../src/app/share/markdown-ast/md-to-pm';
import type { PmJsonMark, PmJsonNode } from '../src/app/share/markdown-ast/types';

const lowlight = createLowlight(common);
lowlight.registerAlias({
  bash: ['shell', 'console', 'zsh'],
  xml: ['html', 'htm', 'svg', 'vue'],
  typescript: ['tsx'],
  javascript: ['jsx', 'mjs', 'cjs', 'userscript'],
  json: ['jsonc'],
});

const CODE_LANG_DISPLAY_MAP: Record<string, string> = {
  '': 'Code',
  text: 'Code',
  plain: 'Code',
  plaintext: 'Code',
  txt: 'Code',
  typescript: 'TypeScript',
  ts: 'TypeScript',
  tsx: 'TypeScript',
  javascript: 'JavaScript',
  js: 'JavaScript',
  jsx: 'JavaScript',
  mjs: 'JavaScript',
  cjs: 'JavaScript',
  userscript: 'JavaScript',
  rust: 'Rust',
  rs: 'Rust',
  python: 'Python',
  py: 'Python',
  bash: 'Shell',
  sh: 'Shell',
  shell: 'Shell',
  zsh: 'Shell',
  console: 'Shell',
  json: 'JSON',
  jsonc: 'JSON',
  html: 'HTML / XML',
  htm: 'HTML / XML',
  svg: 'HTML / XML',
  vue: 'HTML / XML',
  xml: 'HTML / XML',
  css: 'CSS',
  scss: 'SCSS',
  sql: 'SQL',
  markdown: 'Markdown',
  md: 'Markdown',
  yaml: 'YAML',
  yml: 'YAML',
  go: 'Go',
  golang: 'Go',
  java: 'Java',
  c: 'C / C++',
  cpp: 'C / C++',
  'c++': 'C / C++',
  h: 'C / C++',
  hpp: 'C / C++',
  php: 'PHP',
  swift: 'Swift',
  objectivec: 'Objective-C',
  objc: 'Objective-C',
  'obj-c': 'Objective-C',
  wasm: 'WebAssembly',
  diff: 'Diff',
};

function formatCodeLangLabel(lang: string): string {
  const k = (lang || '').trim().toLowerCase();
  if (Object.prototype.hasOwnProperty.call(CODE_LANG_DISPLAY_MAP, k)) {
    return CODE_LANG_DISPLAY_MAP[k];
  }
  return k ? k.toUpperCase() : 'Code';
}

function escHtml(s: string): string {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeHref(raw: string): string | null {
  const href = String(raw || '').trim();
  if (!href) return null;
  if (/^(https?:|mailto:|#)/i.test(href)) return href;
  return null;
}

function hastToHtml(node: any): string {
  if (!node) return '';
  if (node.type === 'text') return escHtml(node.value || '');
  if (node.type === 'root') return (node.children || []).map(hastToHtml).join('');
  if (node.type === 'element') {
    const tag = node.tagName === 'span' ? 'span' : 'span';
    const cls = Array.isArray(node.properties?.className)
      ? node.properties.className.map((c: string) => escHtml(c)).join(' ')
      : '';
    const inner = (node.children || []).map(hastToHtml).join('');
    return cls ? `<${tag} class="${cls}">${inner}</${tag}>` : `<${tag}>${inner}</${tag}>`;
  }
  return '';
}

function highlightCode(lang: string, code: string): string {
  const key = (lang || '').trim().toLowerCase();
  if (key && lowlight.registered(key)) {
    try {
      return hastToHtml(lowlight.highlight(key, code));
    } catch {
      return escHtml(code);
    }
  }
  return escHtml(code);
}

const IMG_PH_ICON = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2.5"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="m21 15-4.5-4.5a1.5 1.5 0 0 0-2.1 0L6 19"/></svg>`;
const COPY_ICON_SVG = `<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="5.25" y="5.25" width="8.25" height="8.25" rx="1.7" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M3.5 10.5H3A1.5 1.5 0 0 1 1.5 9V3A1.5 1.5 0 0 1 3 1.5h6A1.5 1.5 0 0 1 10.5 3v.5" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>`;

function renderImageHtml(srcRaw: string, altRaw: string): string {
  const alt = String(altRaw || '').trim();
  let cleanSrc = String(srcRaw || '').trim().replace(/^<|>$/g, '');
  const spIdx = cleanSrc.search(/\s+["']/);
  if (spIdx > 0) cleanSrc = cleanSrc.slice(0, spIdx).trim();
  if (!cleanSrc) return '';

  if (/^data:image\//i.test(cleanSrc)) {
    return `<span class="md-img-wrap loaded"><img class="md-img-el" src="${escHtml(cleanSrc)}" alt="${escHtml(alt)}" onclick="openImgLightbox(this)" /></span>`;
  }
  if (/^https?:\/\//i.test(cleanSrc)) {
    return `<span class="md-img-wrap" data-ext-src="${escHtml(cleanSrc)}" data-img-state="idle"><img class="md-img-el" alt="${escHtml(alt)}" onclick="openImgLightbox(this)" /><span class="md-img-ph" onclick="retryNoteImage(this)">${IMG_PH_ICON}<span>${escHtml(alt || '滚动到此处加载图片')}</span></span></span>`;
  }
  const maybeHash = cleanSrc.replace(/^\/+/, '').split(/[?#]/)[0].trim().toLowerCase();
  if (/^[a-f0-9]{16,128}$/.test(maybeHash)) {
    return `<span class="md-img-wrap" data-asset-hash="${escHtml(maybeHash)}" data-img-state="idle"><img class="md-img-el" alt="${escHtml(alt)}" onclick="openImgLightbox(this)" /><span class="md-img-ph" onclick="retryNoteImage(this)">${IMG_PH_ICON}<span>${escHtml(alt || '加密图片 · 按需加载')}</span></span></span>`;
  }
  return `<span class="rc-pm-img-fallback">${escHtml(alt || cleanSrc)}</span>`;
}

function tryExtractImgTag(raw: string): { src: string; alt: string } | null {
  const trimmed = raw.trim();
  if (!/^<img\b[^>]*>$/i.test(trimmed)) return null;
  const srcM = trimmed.match(/\bsrc=["']([^"']+)["']/i);
  if (!srcM) return null;
  const altM = trimmed.match(/\balt=["']([^"']*)["']/i);
  return { src: srcM[1], alt: altM ? altM[1] : '' };
}

function wrapMarks(textHtml: string, marks: PmJsonMark[] | undefined): string {
  if (!marks || marks.length === 0) return textHtml;
  let out = textHtml;
  for (const m of marks) {
    switch (m.type) {
      case 'code':
        out = `<code>${out}</code>`;
        break;
      case 'bold':
        out = `<strong>${out}</strong>`;
        break;
      case 'italic':
        out = `<em>${out}</em>`;
        break;
      case 'strike':
        out = `<s>${out}</s>`;
        break;
      case 'link': {
        const safe = sanitizeHref(String(m.attrs?.['href'] || ''));
        if (safe) {
          const title = m.attrs?.['title'] ? ` title="${escHtml(String(m.attrs['title']))}"` : '';
          out = `<a href="${escHtml(safe)}" target="_blank" rel="noopener noreferrer nofollow"${title}>${out}</a>`;
        }
        break;
      }
      default:
        break;
    }
  }
  return out;
}

export interface RenderMarkdownResult {
  html: string;
  codeBlocks: string[];
  toc: Array<{ id: string; level: number; text: string }>;
}

export function renderMarkdownHtml(md: string): RenderMarkdownResult {
  const doc = markdownToPmJson(md || '');
  const codeBlocks: string[] = [];
  const toc: Array<{ id: string; level: number; text: string }> = [];
  let tocIdx = 0;
  let taskIdx = 0;

  const collectPlainText = (n: PmJsonNode): string => {
    if (n.type === 'text') return n.text || '';
    if (n.type === 'hardBreak') return ' ';
    if (!n.content) return '';
    return n.content.map(collectPlainText).join('');
  };

  const renderInline = (nodes: PmJsonNode[] | undefined): string => {
    if (!nodes || nodes.length === 0) return '';
    let out = '';
    for (const n of nodes) {
      switch (n.type) {
        case 'text':
          out += wrapMarks(escHtml(n.text || ''), n.marks);
          break;
        case 'hardBreak':
          out += '<br/>';
          break;
        case 'racoonImage':
          out += renderImageHtml(String(n.attrs?.['src'] || ''), String(n.attrs?.['alt'] || ''));
          break;
        case 'rawHtmlInline': {
          const raw = String(n.attrs?.['raw'] || '');
          const img = tryExtractImgTag(raw);
          if (img) {
            out += renderImageHtml(img.src, img.alt);
          } else {
            const isComment = Boolean(n.attrs?.['isComment']);
            const cls = isComment ? 'rc-raw-html-inline is-comment' : 'rc-raw-html-inline';
            out += `<span class="${cls}" data-racoon-raw-inline="1" title="${escHtml(raw)}">${escHtml(isComment ? '<!-- … -->' : raw)}</span>`;
          }
          break;
        }
        default:
          if (n.content) out += renderInline(n.content);
          break;
      }
    }
    return out;
  };

  const renderBlock = (n: PmJsonNode, isTopLevel: boolean): string => {
    switch (n.type) {
      case 'paragraph': {
        const inner = renderInline(n.content);
        return inner ? `<p>${inner}</p>` : '<p><br/></p>';
      }
      case 'heading': {
        const lv = Math.min(6, Math.max(1, Number(n.attrs?.['level']) || 1));
        const inner = renderInline(n.content);
        if (isTopLevel) {
          const text = collectPlainText(n).trim();
          if (text) {
            const id = `toc-${tocIdx++}`;
            if (toc.length < 200) toc.push({ id, level: lv, text });
            return `<h${lv} data-toc-id="${id}">${inner}</h${lv}>`;
          }
        }
        return `<h${lv}>${inner}</h${lv}>`;
      }
      case 'blockquote': {
        const inner = (n.content || []).map((c) => renderBlock(c, false)).join('');
        return `<blockquote>${inner}</blockquote>`;
      }
      case 'bulletList': {
        const inner = (n.content || []).map((c) => renderBlock(c, false)).join('');
        return `<ul>${inner}</ul>`;
      }
      case 'orderedList': {
        const start = Number(n.attrs?.['start']) || 1;
        const startAttr = start !== 1 ? ` start="${start}"` : '';
        const inner = (n.content || []).map((c) => renderBlock(c, false)).join('');
        return `<ol${startAttr}>${inner}</ol>`;
      }
      case 'listItem': {
        const inner = (n.content || []).map((c) => renderBlock(c, false)).join('');
        return `<li>${inner}</li>`;
      }
      case 'taskList': {
        const inner = (n.content || []).map((c) => renderBlock(c, false)).join('');
        return `<ul data-type="taskList">${inner}</ul>`;
      }
      case 'taskItem': {
        const checked = Boolean(n.attrs?.['checked']);
        const idx = taskIdx++;
        const inner = (n.content || []).map((c) => renderBlock(c, false)).join('');
        return `<li data-type="taskItem" data-checked="${checked ? 'true' : 'false'}"><label><input type="checkbox" class="md-task-cb" data-task-idx="${idx}"${checked ? ' checked' : ''} onchange="toggleNoteTaskCheckbox(${idx}, this.checked)" /><span></span></label><div>${inner}</div></li>`;
      }
      case 'codeBlock': {
        const lang = String(n.attrs?.['language'] || '');
        const code = (n.content || []).map((c) => c.text || '').join('');
        const idx = codeBlocks.length;
        codeBlocks.push(code);
        const langLabel = formatCodeLangLabel(lang);
        const trimmed = code.endsWith('\n') ? code.slice(0, -1) : code;
        const lineCount = trimmed ? trimmed.split('\n').length : 0;
        const linesHtml = lineCount > 1 ? `<span class="rc-pm-code-lines">${lineCount} lines</span>` : '';
        const highlighted = highlightCode(lang, code);
        return `<div class="rc-pm-code-wrap"><div class="rc-pm-code-head"><div class="rc-pm-code-head-left"><span class="rc-pm-code-dot" aria-hidden="true"></span><span class="rc-pm-code-lang-label">${escHtml(langLabel)}</span>${linesHtml}</div><button type="button" class="rc-pm-code-copy" onclick="copyCodeBlock(${idx}, this)">${COPY_ICON_SVG}<span>Copy</span></button></div><pre class="rc-pm-code-pre"><code class="hljs">${highlighted}</code></pre></div>`;
      }
      case 'horizontalRule':
        return '<hr/>';
      case 'table': {
        // Match TipTap/ProseMirror exact DOM structure (<div class="tableWrapper"><table><tbody>...)
        // so zebra striping, last-row borders, and cell margins match 1:1.
        const rows = (n.content || []).map((row) => {
          const cells = (row.content || []).map((cell) => {
            const tag = cell.type === 'tableHeader' ? 'th' : 'td';
            const align = cell.attrs?.['align'];
            const styleAttr = align ? ` style="text-align: ${escHtml(String(align))}"` : '';
            const inner = (cell.content || []).map((c) => renderBlock(c, false)).join('');
            return `<${tag}${styleAttr}>${inner}</${tag}>`;
          }).join('');
          return `<tr>${cells}</tr>`;
        }).join('');
        return `<div class="tableWrapper"><table><tbody>${rows}</tbody></table></div>`;
      }
      case 'rawHtmlBlock': {
        const raw = String(n.attrs?.['raw'] || '');
        const img = tryExtractImgTag(raw);
        if (img) {
          return `<p>${renderImageHtml(img.src, img.alt)}</p>`;
        }
        const isComment = Boolean(n.attrs?.['isComment']);
        const cls = isComment ? 'rc-raw-html-block is-comment' : 'rc-raw-html-block';
        const title = raw.length > 260 ? `${raw.slice(0, 260)}…` : raw;
        const firstLine = raw.replace(/\s+/g, ' ').trim();
        const preview = firstLine.length > 90 ? `${firstLine.slice(0, 90)}…` : firstLine;
        return `<div class="${cls}" data-racoon-raw-html="1" title="${escHtml(title)}"><span class="rc-raw-badge">${isComment ? 'HTML 注释' : 'HTML 块'}</span><code class="rc-raw-preview">${escHtml(preview)}</code></div>`;
      }
      case 'rawMarkdownBlock': {
        const raw = String(n.attrs?.['raw'] || '');
        return `<pre class="rc-raw-md-block" data-racoon-raw-md="1">${escHtml(raw)}</pre>`;
      }
      default:
        return '';
    }
  };

  const html = (doc.content || []).map((b) => renderBlock(b, true)).join('');
  return { html, codeBlocks, toc };
}

export function extractToc(md: string): Array<{ id: string; level: number; text: string }> {
  const doc = markdownToPmJson(md || '');
  return extractTocFromPmJson(doc).slice(0, 200).map((it) => ({
    id: `toc-${it.id}`,
    level: it.level,
    text: it.text,
  }));
}

(globalThis as any).RacoonMdAst = {
  markdownToPmJson,
  extractTocFromPmJson,
  lowlight,
  formatCodeLangLabel,
  renderMarkdownHtml,
  extractToc,
};
