import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkGfm from 'remark-gfm';
import type { PmJsonMark, PmJsonNode } from './types';
import type { MarkdownTocItem } from '../services/markdown.service';

interface MdastNode {
  type: string;
  value?: string;
  depth?: number;
  ordered?: boolean;
  start?: number | null;
  spread?: boolean | null;
  checked?: boolean | null;
  lang?: string | null;
  meta?: string | null;
  url?: string;
  title?: string | null;
  alt?: string | null;
  align?: Array<'left' | 'right' | 'center' | null>;
  identifier?: string;
  label?: string | null;
  children?: MdastNode[];
  position?: {
    start?: { offset?: number };
    end?: { offset?: number };
  };
}

const mdParser = unified().use(remarkParse).use(remarkGfm);

function sliceOriginalSource(node: MdastNode, source: string): string {
  const s = node.position?.start?.offset;
  const e = node.position?.end?.offset;
  if (typeof s === 'number' && typeof e === 'number' && s >= 0 && e >= s && e <= source.length) {
    return source.slice(s, e);
  }
  return node.value || '';
}

function makeTextNode(text: string, marks: PmJsonMark[]): PmJsonNode | null {
  if (!text) {
    return null;
  }
  const node: PmJsonNode = { type: 'text', text };
  if (marks.length > 0) {
    node.marks = marks.map((m) => (m.attrs ? { type: m.type, attrs: { ...m.attrs } } : { type: m.type }));
  }
  return node;
}

function appendInline(
  node: MdastNode,
  marks: PmJsonMark[],
  out: PmJsonNode[],
  source: string,
): void {
  switch (node.type) {
    case 'text': {
      // Match markdown-it (breaks: false): single soft line breaks inside paragraphs collapse to a space
      // so ProseMirror's white-space: pre-wrap renders identical prose flow to Reading mode.
      const normalizedText = (node.value || '').replace(/[ \t]*\n[ \t]*/g, ' ');
      const t = makeTextNode(normalizedText, marks);
      if (t) out.push(t);
      return;
    }
    case 'break': {
      out.push({ type: 'hardBreak' });
      return;
    }
    case 'inlineCode': {
      const nextMarks: PmJsonMark[] = [...marks, { type: 'code' }];
      const t = makeTextNode(node.value || '', nextMarks);
      if (t) out.push(t);
      return;
    }
    case 'strong': {
      const nextMarks: PmJsonMark[] = [...marks, { type: 'bold' }];
      for (const child of node.children || []) {
        appendInline(child, nextMarks, out, source);
      }
      return;
    }
    case 'emphasis': {
      const nextMarks: PmJsonMark[] = [...marks, { type: 'italic' }];
      for (const child of node.children || []) {
        appendInline(child, nextMarks, out, source);
      }
      return;
    }
    case 'delete': {
      const nextMarks: PmJsonMark[] = [...marks, { type: 'strike' }];
      for (const child of node.children || []) {
        appendInline(child, nextMarks, out, source);
      }
      return;
    }
    case 'link': {
      // Match markdown-it (linkify: false): ignore bare GFM autolink literals (which also swallow CJK text after ')')
      const rawLinkSrc = sliceOriginalSource(node, source);
      if (rawLinkSrc && !rawLinkSrc.startsWith('[') && !rawLinkSrc.startsWith('<')) {
        const plain = makeTextNode(rawLinkSrc.replace(/[ \t]*\n[ \t]*/g, ' '), marks);
        if (plain) out.push(plain);
        return;
      }
      const href = node.url || '';
      const linkMark: PmJsonMark = {
        type: 'link',
        attrs: {
          href,
          target: '_blank',
          rel: 'noopener noreferrer nofollow',
          title: node.title || null,
        },
      };
      const nextMarks: PmJsonMark[] = [...marks, linkMark];
      const children = node.children || [];
      if (children.length === 0 && href) {
        const t = makeTextNode(href, nextMarks);
        if (t) out.push(t);
        return;
      }
      for (const child of children) {
        appendInline(child, nextMarks, out, source);
      }
      return;
    }
    case 'image': {
      out.push({
        type: 'racoonImage',
        attrs: {
          src: node.url || '',
          alt: node.alt || '',
          title: node.title || null,
        },
      });
      return;
    }
    case 'html': {
      const raw = node.value || '';
      if (/^<br\s*\/?>$/i.test(raw.trim())) {
        out.push({ type: 'hardBreak' });
      } else if (raw) {
        out.push({
          type: 'rawHtmlInline',
          attrs: {
            raw,
            isComment: /^<!--[\s\S]*-->$/.test(raw.trim()),
          },
        });
      }
      return;
    }
    default: {
      // Preserve reference links, footnotes, or any unknown phrasing construct verbatim
      const raw = sliceOriginalSource(node, source);
      if (raw) {
        out.push({
          type: 'rawHtmlInline',
          attrs: {
            raw,
            isComment: false,
          },
        });
      }
      return;
    }
  }
}

function convertInlineChildren(children: MdastNode[] | undefined, source: string): PmJsonNode[] {
  const out: PmJsonNode[] = [];
  for (const child of children || []) {
    appendInline(child, [], out, source);
  }
  return out;
}

function convertTable(node: MdastNode, source: string): PmJsonNode {
  const aligns = node.align || [];
  const rows: PmJsonNode[] = [];
  const mdRows = node.children || [];

  mdRows.forEach((row, rowIdx) => {
    const cellType = rowIdx === 0 ? 'tableHeader' : 'tableCell';
    const cells: PmJsonNode[] = (row.children || []).map((cell, colIdx) => {
      const inline = convertInlineChildren(cell.children, source);
      const paragraph: PmJsonNode = inline.length > 0
        ? { type: 'paragraph', content: inline }
        : { type: 'paragraph' };
      const align = aligns[colIdx] || null;
      return {
        type: cellType,
        attrs: {
          colspan: 1,
          rowspan: 1,
          colwidth: null,
          align,
        },
        content: [paragraph],
      };
    });
    rows.push({
      type: 'tableRow',
      content: cells,
    });
  });

  if (rows.length === 0) {
    return {
      type: 'rawMarkdownBlock',
      attrs: { raw: sliceOriginalSource(node, source) },
    };
  }
  return {
    type: 'table',
    content: rows,
  };
}

function convertListBlocks(node: MdastNode, source: string): PmJsonNode[] {
  const mdItems = node.children || [];
  const isSpread = Boolean(node.spread);

  if (node.ordered) {
    const items: PmJsonNode[] = mdItems.map((it) => {
      const blocks = convertBlockChildren(it.children, source);
      return {
        type: 'listItem',
        content: blocks.length > 0 ? blocks : [{ type: 'paragraph' }],
      };
    });
    return [{
      type: 'orderedList',
      attrs: {
        start: typeof node.start === 'number' && node.start > 0 ? node.start : 1,
        spread: isSpread,
      },
      content: items,
    }];
  }

  const hasTask = mdItems.some((it) => typeof it.checked === 'boolean');
  const hasPlain = mdItems.some((it) => typeof it.checked !== 'boolean');

  // If a single unordered list mixes plain bullet items and GFM task items (e.g. separated by a blank line),
  // split into consecutive bulletList / taskList runs so regular bullets never turn into checkboxes.
  if (hasTask && hasPlain) {
    const runs: Array<{ isTask: boolean; items: MdastNode[] }> = [];
    for (const it of mdItems) {
      const isTask = typeof it.checked === 'boolean';
      const last = runs[runs.length - 1];
      if (last && last.isTask === isTask) {
        last.items.push(it);
      } else {
        runs.push({ isTask, items: [it] });
      }
    }
    return runs.map((run) => {
      const runSpread = run.items.some((it, idx) => {
        if (idx === run.items.length - 1) return false;
        const endA = it.position?.end?.offset;
        const startB = run.items[idx + 1]?.position?.start?.offset;
        if (typeof endA === 'number' && typeof startB === 'number' && startB > endA) {
          return /\n[ \t]*\n/.test(source.slice(endA, startB));
        }
        return Boolean(it.spread);
      });
      if (run.isTask) {
        return {
          type: 'taskList',
          attrs: { spread: runSpread },
          content: run.items.map((it) => {
            const blocks = convertBlockChildren(it.children, source);
            return {
              type: 'taskItem',
              attrs: { checked: Boolean(it.checked) },
              content: blocks.length > 0 ? blocks : [{ type: 'paragraph' }],
            };
          }),
        };
      }
      return {
        type: 'bulletList',
        attrs: { spread: runSpread },
        content: run.items.map((it) => {
          const blocks = convertBlockChildren(it.children, source);
          return {
            type: 'listItem',
            content: blocks.length > 0 ? blocks : [{ type: 'paragraph' }],
          };
        }),
      };
    });
  }

  if (hasTask) {
    const items: PmJsonNode[] = mdItems.map((it) => {
      const blocks = convertBlockChildren(it.children, source);
      return {
        type: 'taskItem',
        attrs: { checked: Boolean(it.checked) },
        content: blocks.length > 0 ? blocks : [{ type: 'paragraph' }],
      };
    });
    return [{
      type: 'taskList',
      attrs: { spread: isSpread },
      content: items,
    }];
  }

  const items: PmJsonNode[] = mdItems.map((it) => {
    const blocks = convertBlockChildren(it.children, source);
    return {
      type: 'listItem',
      content: blocks.length > 0 ? blocks : [{ type: 'paragraph' }],
    };
  });
  return [{
    type: 'bulletList',
    attrs: { spread: isSpread },
    content: items,
  }];
}

function convertBlock(node: MdastNode, source: string): PmJsonNode | null {
  switch (node.type) {
    case 'heading': {
      const level = Math.min(6, Math.max(1, Number(node.depth) || 1));
      const inline = convertInlineChildren(node.children, source);
      return inline.length > 0
        ? { type: 'heading', attrs: { level }, content: inline }
        : { type: 'heading', attrs: { level } };
    }
    case 'paragraph': {
      const inline = convertInlineChildren(node.children, source);
      return inline.length > 0
        ? { type: 'paragraph', content: inline }
        : { type: 'paragraph' };
    }
    case 'blockquote': {
      const blocks = convertBlockChildren(node.children, source);
      return {
        type: 'blockquote',
        content: blocks.length > 0 ? blocks : [{ type: 'paragraph' }],
      };
    }
    case 'code': {
      const lang = (node.lang || '').trim() || null;
      const value = node.value || '';
      return {
        type: 'codeBlock',
        attrs: {
          language: lang,
          meta: node.meta || null,
        },
        content: value ? [{ type: 'text', text: value }] : undefined,
      };
    }
    case 'thematicBreak': {
      return { type: 'horizontalRule' };
    }
    case 'table': {
      return convertTable(node, source);
    }
    case 'html': {
      const raw = node.value || '';
      if (!raw) return null;
      return {
        type: 'rawHtmlBlock',
        attrs: {
          raw,
          isComment: /^<!--[\s\S]*-->$/.test(raw.trim()),
        },
      };
    }
    case 'definition':
    case 'footnoteDefinition':
    default: {
      const raw = sliceOriginalSource(node, source);
      if (!raw) return null;
      return {
        type: 'rawMarkdownBlock',
        attrs: { raw },
      };
    }
  }
}

function convertBlockChildren(children: MdastNode[] | undefined, source: string): PmJsonNode[] {
  const out: PmJsonNode[] = [];
  for (const child of children || []) {
    if (child.type === 'list') {
      out.push(...convertListBlocks(child, source));
      continue;
    }
    const converted = convertBlock(child, source);
    if (converted) {
      out.push(converted);
    }
  }
  return out;
}

/**
 * Parses raw Markdown (CommonMark + GFM + Racoon image hashes + raw HTML comments)
 * into a TipTap / ProseMirror JSON document via remark mdast.
 */
export function markdownToPmJson(markdown: string): PmJsonNode {
  const normalized = (markdown || '').replace(/\r\n/g, '\n');
  if (!normalized.trim()) {
    return {
      type: 'doc',
      content: [{ type: 'paragraph' }],
    };
  }
  const tree = mdParser.parse(normalized) as unknown as MdastNode;
  const content = convertBlockChildren(tree.children, normalized);
  return {
    type: 'doc',
    content: content.length > 0 ? content : [{ type: 'paragraph' }],
  };
}

/**
 * Extracts heading outline directly from a live ProseMirror JSON / Node tree
 * so the right-side TOC rail stays synced while editing in WYSIWYG mode.
 */
export function extractTocFromPmJson(doc: PmJsonNode | null | undefined): MarkdownTocItem[] {
  if (!doc || !Array.isArray(doc.content)) {
    return [];
  }
  const items: MarkdownTocItem[] = [];
  const collectText = (n: PmJsonNode): string => {
    if (n.type === 'text') return n.text || '';
    if (n.type === 'hardBreak') return ' ';
    if (!n.content) return '';
    return n.content.map(collectText).join('');
  };
  let id = 0;
  for (const block of doc.content) {
    if (block.type === 'heading') {
      const text = collectText(block).trim();
      if (text) {
        const level = Math.min(6, Math.max(1, Number(block.attrs?.['level']) || 1));
        items.push({ id: id++, level, text });
      }
    }
  }
  return items;
}
