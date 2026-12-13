import MarkdownIt from 'markdown-it';
import hljs from 'highlight.js';

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function isSafeHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Strictly sandboxed Markdown renderer for untrusted external AI news content.
 * - `html: false` prevents ANY raw HTML / <script> / <img onerror=...> injection in Tauri WebView.
 * - Links are restricted to http(s) only and carry `data-external-href` so clicks open in the OS browser.
 * - Inline images carry `referrerpolicy="no-referrer" loading="lazy" decoding="async"`.
 */
const newsMd = new MarkdownIt({
  html: false,
  xhtmlOut: false,
  breaks: true,
  linkify: true,
  typographer: true,
  highlight(str: string, lang: string): string {
    if (lang && hljs.getLanguage(lang)) {
      try {
        return `<pre class="news-code"><code class="hljs language-${escapeHtml(lang)}">${hljs.highlight(str, { language: lang, ignoreIllegals: true }).value}</code></pre>`;
      } catch {
        // fall through
      }
    }
    return `<pre class="news-code"><code class="hljs">${escapeHtml(str)}</code></pre>`;
  },
});

newsMd.validateLink = (url: string) => isSafeHttpUrl(url);

const defaultLinkOpen =
  newsMd.renderer.rules['link_open'] ||
  ((tokens, idx, options, _env, self) => self.renderToken(tokens, idx, options));

newsMd.renderer.rules['link_open'] = (tokens, idx, options, env, self) => {
  const token = tokens[idx];
  const href = token.attrGet('href') || '';
  if (!isSafeHttpUrl(href)) {
    token.attrSet('href', '#');
  } else {
    token.attrSet('data-external-href', href);
    token.attrSet('target', '_blank');
    token.attrSet('rel', 'noopener noreferrer');
  }
  return defaultLinkOpen(tokens, idx, options, env, self);
};

const defaultImage =
  newsMd.renderer.rules['image'] ||
  ((tokens, idx, options, _env, self) => self.renderToken(tokens, idx, options));

newsMd.renderer.rules['image'] = (tokens, idx, options, env, self) => {
  const token = tokens[idx];
  const src = token.attrGet('src') || '';
  if (!isSafeHttpUrl(src)) {
    return '';
  }
  token.attrSet('loading', 'lazy');
  token.attrSet('decoding', 'async');
  token.attrSet('referrerpolicy', 'no-referrer');
  return defaultImage(tokens, idx, options, env, self);
};

export interface RenderNewsMarkdownOptions {
  title?: string;
  desc?: string;
}

function cleanOutsideCodeFences(md: string): string {
  const lines = md.split(/\r?\n/);
  let inFence = false;
  return lines
    .map((line) => {
      if (/^\s*(```|~~~)/.test(line)) {
        inFence = !inFence;
        return line;
      }
      if (inFence) return line;
      return line
        .replace(/：\s*：+/g, '：')
        .replace(/，\s*，+/g, '，');
    })
    .join('\n');
}

function isDuplicateHeadlineLine(rawLine: string, normTitle: string): boolean {
  if (!normTitle) return false;
  const trimmed = rawLine.trim();
  if (!trimmed) return false;

  const hMatch = trimmed.match(/^#{1,2}\s+(.+)$/);
  if (hMatch) {
    const normHeading = normalizeCompareTitle(cleanInlineMarkdown(hMatch[1]));
    if (!normHeading) return false;
    if (normHeading === normTitle) return true;
    if (trimmed.startsWith('# ') && normHeading.length >= 6 && (normTitle.startsWith(normHeading) || normHeading.startsWith(normTitle))) {
      return true;
    }
    return false;
  }

  // Plain standalone line repeating the title (e.g. "OpenAI 发布 GPT-6.3 Astra")
  if (trimmed.length <= 90 && !/[。！？!?]$/.test(trimmed) && !/^[-*+>|`\d]/.test(trimmed)) {
    const normPlain = normalizeCompareTitle(cleanInlineMarkdown(trimmed));
    if (normPlain.length >= 8 && (normPlain === normTitle || normTitle.startsWith(normPlain))) {
      return true;
    }
  }
  return false;
}

export function preprocessNewsMarkdown(md: string, opts?: RenderNewsMarkdownOptions): string {
  if (!md || !md.trim()) return '';
  let text = cleanOutsideCodeFences(md).trim();
  const normTitle = normalizeCompareTitle(opts?.title || '');
  const normDesc = normalizeCompareTitle(opts?.desc || '');

  // 1. Strip leading duplicate title line (plus any immediate divider)
  if (normTitle) {
    const lines = text.split(/\r?\n/);
    let start = 0;
    while (start < lines.length && !lines[start].trim()) start++;
    if (start < lines.length && isDuplicateHeadlineLine(lines[start], normTitle)) {
      start++;
      while (start < lines.length && (!lines[start].trim() || /^[-*_]{3,}$/.test(lines[start].trim()))) {
        start++;
      }
      const rest = lines.slice(start).join('\n').trim();
      if (rest) text = rest;
    }
  }

  // 2. Strip opening paragraph if it is a near-verbatim repeat of `desc` (only when more body follows)
  if (normDesc.length >= 24) {
    const blocks = text.split(/\n\s*\n/);
    if (blocks.length >= 2) {
      const firstBlock = blocks[0].trim();
      if (!/^#{1,6}\s/.test(firstBlock) && !/^(```|~~~|\||[-*+]\s|\d+\.\s)/.test(firstBlock)) {
        const firstNorm = normalizeCompareTitle(cleanInlineMarkdown(firstBlock));
        const anchorLen = Math.min(normDesc.length, 44);
        const isVerbatimRepeat =
          firstNorm === normDesc ||
          (firstNorm.length >= anchorLen &&
            firstNorm.startsWith(normDesc.slice(0, anchorLen)) &&
            firstNorm.length <= Math.ceil(normDesc.length * 1.25));
        if (isVerbatimRepeat) {
          const rest = blocks.slice(1).join('\n\n').trim();
          if (rest) text = rest;
        }
      }
    }
  }

  return text;
}

export function renderSafeNewsMarkdown(md: string, opts?: RenderNewsMarkdownOptions): string {
  const cleaned = preprocessNewsMarkdown(md, opts);
  if (!cleaned) return '';
  return newsMd.render(cleaned);
}

export function isValidExternalHttpUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  return isSafeHttpUrl(url.trim());
}

export interface NewsprintBlock {
  kind: 'heading' | 'para';
  text: string;
}

function cleanInlineMarkdown(raw: string): string {
  return raw
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[*_`~]/g, '')
    .replace(/：\s*：+/g, '：')
    .replace(/，\s*，+/g, '，')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeCompareTitle(s: string): string {
  return s
    .toLowerCase()
    .replace(/[\s\p{P}\p{S}]+/gu, '')
    .trim();
}

/**
 * Extracts structured broadsheet blocks (bold subheadings + justified paragraphs)
 * from an article's desc + Markdown body, automatically deduping any repeated H1 title or subtitle.
 */
export function extractBroadsheetBlocks(
  desc: string,
  contentMd: string,
  maxTotalChars = 1400,
  maxBlocks = 18,
  articleTitle = '',
  skipDesc = false,
): NewsprintBlock[] {
  const out: NewsprintBlock[] = [];
  let total = 0;
  const normTitle = normalizeCompareTitle(articleTitle);

  const pushBlock = (kind: 'heading' | 'para', raw: string) => {
    if (out.length >= maxBlocks || total >= maxTotalChars) return;
    const clean = cleanInlineMarkdown(raw);
    if (!clean) return;
    if (kind === 'para' && clean.length < 4) return;
    if (kind === 'heading') {
      if (clean.length > 42) return;
      if (normTitle && normalizeCompareTitle(clean) === normTitle) return;
    }
    if (out.some((b) => b.text === clean)) return;

    if (kind === 'para' && total + clean.length > maxTotalChars) {
      const remain = maxTotalChars - total;
      if (remain >= 24) {
        out.push({ kind: 'para', text: clean.slice(0, remain).trimEnd() + '…' });
        total = maxTotalChars;
      }
      return;
    }
    out.push({ kind, text: clean });
    total += clean.length;
  };

  if (!skipDesc && desc && desc.trim()) {
    pushBlock('para', desc);
  }

  if (contentMd && contentMd.trim() && total < maxTotalChars) {
    const noCode = contentMd.replace(/```[\s\S]*?```/g, '\n');
    const lines = noCode.split(/\r?\n/);
    let paraBuf: string[] = [];

    const flushPara = () => {
      if (paraBuf.length === 0) return;
      const joined = paraBuf.join(' ').trim();
      paraBuf = [];
      if (joined) pushBlock('para', joined);
    };

    for (const line of lines) {
      if (out.length >= maxBlocks || total >= maxTotalChars) break;
      const trimmed = line.trim();
      if (!trimmed) {
        flushPara();
        continue;
      }
      if (/^\|.*\|$/.test(trimmed) || /^[-*_]{3,}$/.test(trimmed)) {
        flushPara();
        continue;
      }
      const hMatch = trimmed.match(/^#{1,4}\s+(.+)$/);
      if (hMatch) {
        flushPara();
        pushBlock('heading', hMatch[1]);
        continue;
      }
      const bullet = trimmed.replace(/^[-*+>]\s+/, '').replace(/^\d+\.\s+/, '');
      if (/^[-*+]\s+/.test(trimmed) || /^\d+\.\s+/.test(trimmed)) {
        flushPara();
        pushBlock('para', bullet);
        continue;
      }
      paraBuf.push(bullet);
    }
    flushPara();
  }

  return out;
}

/**
 * Extracts clean plain-text paragraphs from Markdown for multi-column broadsheet newsprint excerpts.
 */
export function extractNewsprintParagraphs(
  desc: string,
  contentMd: string,
  maxTotalChars = 420,
  maxParagraphs = 4,
): string[] {
  return extractBroadsheetBlocks(desc, contentMd, maxTotalChars, maxParagraphs * 2)
    .filter((b) => b.kind === 'para')
    .slice(0, maxParagraphs)
    .map((b) => b.text);
}

