import type { PmJsonMark, PmJsonNode } from './types';

function hasMark(marks: PmJsonMark[] | undefined, type: string): PmJsonMark | undefined {
  return marks?.find((m) => m.type === type);
}

function sameLinkMark(a?: PmJsonMark, b?: PmJsonMark): boolean {
  if (!a && !b) return true;
  if (!a || !b) return false;
  return (a.attrs?.['href'] || '') === (b.attrs?.['href'] || '')
    && (a.attrs?.['title'] || '') === (b.attrs?.['title'] || '');
}

function formatInlineCode(text: string): string {
  // Choose shortest backtick fence longer than any backtick run inside text
  let maxRun = 0;
  let cur = 0;
  for (let i = 0; i < text.length; i++) {
    if (text.charCodeAt(i) === 96) {
      cur++;
      if (cur > maxRun) maxRun = cur;
    } else {
      cur = 0;
    }
  }
  const fence = '`'.repeat(maxRun + 1);
  const needsPad = text.startsWith('`') || text.endsWith('`') || (text.startsWith(' ') && text.endsWith(' ') && text.trim().length > 0);
  return needsPad ? `${fence} ${text} ${fence}` : `${fence}${text}${fence}`;
}

function escapeTableCell(text: string): string {
  return text.replace(/\|/g, '\\|').replace(/\r?\n/g, '<br>');
}

function formatLinkDestination(url: string): string {
  if (!url) return '';
  if (/[\s()]/.test(url)) {
    return `<${url}>`;
  }
  return url;
}

function formatImageAlt(alt: string): string {
  return (alt || '').replace(/\]/g, '\\]');
}

interface InlineRun {
  kind: 'text' | 'node';
  text?: string;
  node?: PmJsonNode;
  bold: boolean;
  italic: boolean;
  strike: boolean;
  code: boolean;
  link?: PmJsonMark;
}

function buildInlineRuns(nodes: PmJsonNode[] | undefined): InlineRun[] {
  const runs: InlineRun[] = [];
  for (const n of nodes || []) {
    if (n.type === 'text') {
      const text = n.text || '';
      if (!text) continue;
      const bold = Boolean(hasMark(n.marks, 'bold'));
      const italic = Boolean(hasMark(n.marks, 'italic'));
      const strike = Boolean(hasMark(n.marks, 'strike'));
      const code = Boolean(hasMark(n.marks, 'code'));
      const link = hasMark(n.marks, 'link');
      const prev = runs[runs.length - 1];
      if (
        prev &&
        prev.kind === 'text' &&
        prev.bold === bold &&
        prev.italic === italic &&
        prev.strike === strike &&
        prev.code === code &&
        sameLinkMark(prev.link, link)
      ) {
        prev.text = (prev.text || '') + text;
      } else {
        runs.push({ kind: 'text', text, bold, italic, strike, code, link });
      }
    } else {
      runs.push({
        kind: 'node',
        node: n,
        bold: false,
        italic: false,
        strike: false,
        code: false,
      });
    }
  }
  return runs;
}

function serializeInline(nodes: PmJsonNode[] | undefined, inTableCell = false): string {
  const runs = buildInlineRuns(nodes);
  let out = '';

  for (const run of runs) {
    if (run.kind === 'node' && run.node) {
      const n = run.node;
      if (n.type === 'hardBreak') {
        out += inTableCell ? '<br>' : '  \n';
      } else if (n.type === 'racoonImage') {
        const src = String(n.attrs?.['src'] || '');
        const alt = formatImageAlt(String(n.attrs?.['alt'] || ''));
        const title = n.attrs?.['title'] ? ` "${String(n.attrs['title']).replace(/"/g, '\\"')}"` : '';
        out += `![${alt}](${formatLinkDestination(src)}${title})`;
      } else if (n.type === 'rawHtmlInline') {
        out += String(n.attrs?.['raw'] || '');
      }
      continue;
    }

    let chunk = run.text || '';
    if (!chunk) continue;

    if (run.code) {
      chunk = formatInlineCode(chunk);
    } else {
      // Preserve leading/trailing whitespace outside emphasis delimiters so CommonMark parses cleanly
      const leadMatch = chunk.match(/^\s*/);
      const trailMatch = chunk.match(/\s*$/);
      const lead = leadMatch ? leadMatch[0] : '';
      const trail = trailMatch && lead.length < chunk.length ? trailMatch[0] : '';
      let core = chunk.slice(lead.length, chunk.length - trail.length);

      if (core) {
        if (run.strike) core = `~~${core}~~`;
        if (run.bold && run.italic) core = `***${core}***`;
        else if (run.bold) core = `**${core}**`;
        else if (run.italic) core = `*${core}*`;
      }
      chunk = `${lead}${core}${trail}`;
    }

    if (run.link) {
      const href = String(run.link.attrs?.['href'] || '');
      const title = run.link.attrs?.['title']
        ? ` "${String(run.link.attrs['title']).replace(/"/g, '\\"')}"`
        : '';
      chunk = `[${chunk}](${formatLinkDestination(href)}${title})`;
    }

    out += chunk;
  }

  return inTableCell ? escapeTableCell(out) : out;
}

function serializeCodeBlock(node: PmJsonNode): string {
  const lang = String(node.attrs?.['language'] || '').trim();
  const meta = String(node.attrs?.['meta'] || '').trim();
  const info = lang && meta ? `${lang} ${meta}` : lang;
  const text = (node.content || []).map((c) => c.text || '').join('');

  // Dynamic fence length so nested ``` inside markdown/code blocks never break
  let maxBackticks = 2;
  const matches = text.match(/`{3,}/g);
  if (matches) {
    for (const m of matches) {
      if (m.length > maxBackticks) maxBackticks = m.length;
    }
  }
  const fence = '`'.repeat(maxBackticks + 1);
  const body = text.endsWith('\n') ? text.slice(0, -1) : text;
  return `${fence}${info}\n${body}\n${fence}`;
}

function serializeTable(node: PmJsonNode): string {
  const rows = node.content || [];
  if (rows.length === 0) return '';

  const matrix: string[][] = [];
  const aligns: Array<'left' | 'right' | 'center' | null> = [];

  rows.forEach((row, rIdx) => {
    const cells = row.content || [];
    const line: string[] = [];
    cells.forEach((cell, cIdx) => {
      if (rIdx === 0) {
        const a = cell.attrs?.['align'];
        aligns[cIdx] = a === 'left' || a === 'center' || a === 'right' ? a : null;
      }
      const cellParts = (cell.content || [])
        .map((blk) => serializeInline(blk.content, true))
        .filter((s) => s.length > 0);
      line.push(cellParts.join('<br>'));
    });
    matrix.push(line);
  });

  const colCount = Math.max(...matrix.map((r) => r.length), 1);
  const normalizeRow = (r: string[]) => {
    const padded = [...r];
    while (padded.length < colCount) padded.push('');
    return `| ${padded.join(' | ')} |`;
  };

  const sepCells: string[] = [];
  for (let c = 0; c < colCount; c++) {
    const a = aligns[c];
    if (a === 'center') sepCells.push(':---:');
    else if (a === 'right') sepCells.push('---:');
    else if (a === 'left') sepCells.push(':---');
    else sepCells.push('---');
  }

  const lines: string[] = [
    normalizeRow(matrix[0] || []),
    `| ${sepCells.join(' | ')} |`,
    ...matrix.slice(1).map(normalizeRow),
  ];
  return lines.join('\n');
}

function indentLines(text: string, prefixFirst: string, prefixRest: string): string {
  const lines = text.split('\n');
  return lines
    .map((line, idx) => {
      if (idx === 0) return `${prefixFirst}${line}`;
      return line.length > 0 ? `${prefixRest}${line}` : '';
    })
    .join('\n');
}

function serializeList(node: PmJsonNode, kind: 'bullet' | 'ordered' | 'task'): string {
  const items = node.content || [];
  const start = kind === 'ordered' && typeof node.attrs?.['start'] === 'number' && node.attrs['start'] > 0
    ? node.attrs['start']
    : 1;

  const lines: string[] = [];
  items.forEach((item, idx) => {
    let marker = '- ';
    if (kind === 'ordered') {
      marker = `${start + idx}. `;
    } else if (kind === 'task') {
      marker = item.attrs?.['checked'] ? '- [x] ' : '- [ ] ';
    }
    const contIndent = ' '.repeat(kind === 'task' ? 2 : marker.length);
    const childBlocks = item.content || [];
    if (childBlocks.length === 0) {
      lines.push(marker.trimEnd());
      return;
    }

    const renderedParts: string[] = [];
    childBlocks.forEach((blk) => {
      const md = serializeBlock(blk);
      renderedParts.push(md);
    });

    // Keep tight list formatting when sub-blocks are only paragraph + nested list
    let joined = renderedParts[0] || '';
    for (let i = 1; i < renderedParts.length; i++) {
      const curType = childBlocks[i]?.type;
      const isNestedList = curType === 'bulletList' || curType === 'orderedList' || curType === 'taskList';
      joined += (isNestedList ? '\n' : '\n\n') + renderedParts[i];
    }
    lines.push(indentLines(joined, marker, contIndent));
  });

  const isSpread = Boolean(node.attrs?.['spread']);
  return lines.join(isSpread ? '\n\n' : '\n');
}

function serializeBlock(node: PmJsonNode): string {
  switch (node.type) {
    case 'heading': {
      const level = Math.min(6, Math.max(1, Number(node.attrs?.['level']) || 1));
      const text = serializeInline(node.content);
      return `${'#'.repeat(level)} ${text}`.trimEnd();
    }
    case 'paragraph': {
      return serializeInline(node.content);
    }
    case 'blockquote': {
      const inner = serializeBlocks(node.content || []);
      return inner
        .split('\n')
        .map((line) => (line.length > 0 ? `> ${line}` : '>'))
        .join('\n');
    }
    case 'bulletList': {
      return serializeList(node, 'bullet');
    }
    case 'orderedList': {
      return serializeList(node, 'ordered');
    }
    case 'taskList': {
      return serializeList(node, 'task');
    }
    case 'codeBlock': {
      return serializeCodeBlock(node);
    }
    case 'horizontalRule': {
      return '---';
    }
    case 'table': {
      return serializeTable(node);
    }
    case 'rawHtmlBlock':
    case 'rawMarkdownBlock': {
      return String(node.attrs?.['raw'] || '');
    }
    default: {
      return serializeInline(node.content);
    }
  }
}

function serializeBlocks(blocks: PmJsonNode[]): string {
  const parts: string[] = [];
  for (const blk of blocks) {
    parts.push(serializeBlock(blk));
  }
  return parts.join('\n\n');
}

/**
 * Serializes a TipTap / ProseMirror JSON document back to clean, standard CommonMark + GFM Markdown.
 */
export function pmJsonToMarkdown(doc: PmJsonNode): string {
  if (!doc || !Array.isArray(doc.content) || doc.content.length === 0) {
    return '';
  }
  if (
    doc.content.length === 1 &&
    doc.content[0].type === 'paragraph' &&
    (!doc.content[0].content || doc.content[0].content.length === 0)
  ) {
    return '';
  }
  return serializeBlocks(doc.content);
}
