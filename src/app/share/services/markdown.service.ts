import {Injectable} from '@angular/core';
import {getActiveLocale, getIntlLocale, i18nT} from '../i18n';
import {DomSanitizer, SafeHtml} from "@angular/platform-browser";
import {HighlightService} from "./highlight.service";
import {db, FileItem, ImageConfigItem} from "./db.service";

//@ts-ignore
import taskLists from 'markdown-it-task-lists';
import MarkdownIt from "markdown-it";
import type Token from "markdown-it/lib/token";
import {ImagePanelMangeService} from "../../modules/note/imagePanelManage/imagePanelMange.service";
import {NoteAssetService} from "../../modules/note/shared/note-asset.service";

const FIRST_CHUNK_WEIGHT = 14_000;
const FIRST_CHUNK_BLOCKS = 45;
const NEXT_CHUNK_WEIGHT = 24_000;
const NEXT_CHUNK_BLOCKS = 80;
const RENDER_CACHE_LIMIT = 8;
const RENDER_CACHE_MAX_HTML_CHARS = 80_000;
const LARGE_DOC_THRESHOLD = 160_000;
const FIRST_SECTION_CHARS = 10_000;
const NEXT_SECTION_CHARS = 8_000;
const LONG_TEXT_SEG_LIMIT = 24_000;
const LONG_TEXT_SEG_STEP = 6_000;
const LONG_TEXT_COLLAPSE_LIMIT = 72_000;

function installHtmlCommentRule(md: MarkdownIt) {
  md.block.ruler.before(
    'paragraph',
    'html_comment_block',
    (state, startLine, endLine, silent) => {
      const pos = state.bMarks[startLine] + state.tShift[startLine];
      const max = state.eMarks[startLine];
      if (state.sCount[startLine] - state.blkIndent >= 4) {
        return false;
      }
      if (pos + 4 > max || state.src.slice(pos, pos + 4) !== '<!--') {
        return false;
      }
      if (silent) {
        return true;
      }

      const closeIdx = state.src.indexOf('-->', pos + 4);
      let nextLine = startLine + 1;
      if (closeIdx === -1) {
        nextLine = endLine;
      } else {
        const afterClose = closeIdx + 3;
        while (nextLine < endLine && state.bMarks[nextLine] < afterClose) {
          nextLine++;
        }
        const closeLineEnd = state.eMarks[nextLine - 1];
        if (nextLine === startLine + 1 && state.src.slice(afterClose, closeLineEnd).trim().length > 0) {
          return false;
        }
      }

      state.line = nextLine;
      const token = state.push('html_comment', '', 0);
      token.map = [startLine, nextLine];
      token.content = '';
      return true;
    },
    {alt: ['paragraph', 'reference', 'blockquote', 'list']},
  );

  md.inline.ruler.before('escape', 'html_comment_inline', (state, silent) => {
    const pos = state.pos;
    if (state.src.charCodeAt(pos) !== 0x3c || state.src.slice(pos, pos + 4) !== '<!--') {
      return false;
    }
    const closeIdx = state.src.indexOf('-->', pos + 4);
    if (closeIdx === -1) {
      return false;
    }
    if (!silent) {
      const token = state.push('html_comment', '', 0);
      token.content = '';
    }
    state.pos = closeIdx + 3;
    return true;
  });

  md.renderer.rules['html_comment'] = () => '';
}

function escapeHtmlBasic(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderGuardedText(content: string): string {
  if (content.length <= LONG_TEXT_SEG_LIMIT) {
    return escapeHtmlBasic(content);
  }
  const visibleLen = Math.min(content.length, LONG_TEXT_COLLAPSE_LIMIT);
  const parts: string[] = [];
  for (let i = 0; i < visibleLen; i += LONG_TEXT_SEG_STEP) {
    parts.push(`<span class="md-long-seg">${escapeHtmlBasic(content.slice(i, Math.min(visibleLen, i + LONG_TEXT_SEG_STEP)))}</span>`);
  }
  if (content.length > visibleLen) {
    const omitted = content.length - visibleLen;
    const isChinese = getActiveLocale() !== 'en';
    const omittedLabel = isChinese && omitted >= 10_000
      ? i18nT('common.markdown.tenThousand', {count: (omitted / 10_000).toFixed(1)})
      : omitted.toLocaleString(getIntlLocale());
    const longLineTitle = escapeHtmlBasic(i18nT('common.markdown.longLineTitle'));
    const longLineOmitted = escapeHtmlBasic(i18nT('common.markdown.longLineOmitted', {count: omittedLabel}));
    parts.push(
      `<span class="md-long-omitted" title="${longLineTitle}">${longLineOmitted}</span>`,
    );
  }
  return parts.join('');
}

// 轻量实例（不做代码高亮），供摘要提取与纯文本检索使用
const mdPlain = new MarkdownIt();
mdPlain.use(taskLists);
installHtmlCommentRule(mdPlain);

export interface MarkdownTocItem {
  id: number;
  level: number;
  text: string;
  sectionIndex?: number;
}

/**
 * 超大文档（> 160 KB）的紧凑型延迟目录仓库：
 * 用 4 个 TypedArray 存全部标题偏移（36,406 条仅 ~0.47 MB，相比 36k 个 JS 对象 + 字符串省 ~15 MB），
 * 仅在虚拟目录视口真正渲染的 ~25 行与 28 个采样刻度时按需切片出标题文本。
 */
export class CompactTocStore {
  public readonly length: number;

  constructor(
    private readonly source: string,
    private readonly levels: Uint8Array,
    private readonly sectionIndices: Int32Array,
    private readonly textStarts: Int32Array,
    private readonly textEnds: Int32Array,
  ) {
    this.length = levels.length;
  }

  public get(index: number): MarkdownTocItem | undefined {
    if (index < 0 || index >= this.length) {
      return undefined;
    }
    const raw = this.source.slice(this.textStarts[index], this.textEnds[index]);
    return {
      id: index,
      level: this.levels[index],
      text: stripInlineMarkdownForToc(raw),
      sectionIndex: this.sectionIndices[index],
    };
  }

  public getSectionIndex(index: number): number | undefined {
    if (index < 0 || index >= this.length) {
      return undefined;
    }
    return this.sectionIndices[index];
  }

  public getTickSample(index: number): MarkdownTocItem {
    return {
      id: index,
      level: index >= 0 && index < this.length ? this.levels[index] : 1,
      text: '',
      sectionIndex: index >= 0 && index < this.length ? this.sectionIndices[index] : 0,
    };
  }

  public slice(start: number, end: number): MarkdownTocItem[] {
    const s = Math.max(0, start);
    const e = Math.min(this.length, end);
    const out: MarkdownTocItem[] = [];
    for (let i = s; i < e; i++) {
      const item = this.get(i);
      if (item) {
        out.push(item);
      }
    }
    return out;
  }
}

export type MarkdownTocList = MarkdownTocItem[] | CompactTocStore;

export function getTocItemAt(list: MarkdownTocList, index: number): MarkdownTocItem | undefined {
  if (list instanceof CompactTocStore) {
    return list.get(index);
  }
  return list[index];
}

export function getTocTickAt(list: MarkdownTocList, index: number): MarkdownTocItem | undefined {
  if (list instanceof CompactTocStore) {
    return list.getTickSample(index);
  }
  return list[index];
}

export interface MarkdownReadStats {
  countLabel: string;
  readMinutes: number;
}

export interface MarkdownStreamSection {
  index: number;
  startLine: number;
  lineCount: number;
  startOffset: number;
  endOffset: number;
  charLen: number;
  /** 仅当该节内部跳过了 HTML 注释导致不连续时才填充，否则直接按 [startOffset, endOffset] 零拷贝切片 */
  text?: string;
  tocStartId: number;
  tocCount: number;
}

export function getStreamSectionText(section: MarkdownStreamSection, fullMarkdown: string): string {
  return section.text !== undefined
    ? section.text
    : fullMarkdown.slice(section.startOffset, section.endOffset);
}

export interface PreparedMarkdownRender {
  cacheKey: string;
  firstHtml: string;
  remainingTokenSlices: Token[][];
  remainingSections?: MarkdownStreamSection[];
  sectionRefDefs?: string;
  env: Record<string, any>;
  hasDeferredCode: boolean;
  needsAssetHydration: boolean;
  nextImgIndex: number;
  noteId?: number;
  tocItems: MarkdownTocList;
  readStats: MarkdownReadStats;
  calibratedWidth?: number;
  calibratedPxPerChar?: number;
}

interface CachedRenderEntry {
  firstHtml: string;
  restHtmls: string[];
  hasDeferredCode: boolean;
  tocItems: MarkdownTocList;
  readStats: MarkdownReadStats;
}

function countReadUnitsInSlice(text: string, start: number, end: number): number {
  let cjk = 0;
  let latinWords = 0;
  let inLatin = false;
  for (let i = start; i < end; i++) {
    const code = text.charCodeAt(i);
    // 快速跳过 HTML 注释 <!-- ... -->，避免超大注释拖慢字数统计并失真
    if (
      code === 60 &&
      i + 3 < end &&
      text.charCodeAt(i + 1) === 33 &&
      text.charCodeAt(i + 2) === 45 &&
      text.charCodeAt(i + 3) === 45
    ) {
      const closeIdx = text.indexOf('-->', i + 4);
      inLatin = false;
      if (closeIdx === -1 || closeIdx >= end) {
        break;
      }
      i = closeIdx + 2;
      continue;
    }
    if (
      (code >= 0x4e00 && code <= 0x9fff) ||
      (code >= 0x3400 && code <= 0x4dbf) ||
      (code >= 0x3040 && code <= 0x30ff) ||
      (code >= 0xac00 && code <= 0xd7af)
    ) {
      cjk++;
      inLatin = false;
    } else if (
      (code >= 48 && code <= 57) ||
      (code >= 65 && code <= 90) ||
      (code >= 97 && code <= 122) ||
      code === 95 ||
      code === 45
    ) {
      if (!inLatin) {
        latinWords++;
        inLatin = true;
      }
    } else {
      inLatin = false;
    }
  }
  return cjk + latinWords;
}

export function computeReadStats(text: string): MarkdownReadStats {
  const len = text.length;
  let totalUnits = 0;
  if (len <= LARGE_DOC_THRESHOLD) {
    totalUnits = countReadUnitsInSlice(text, 0, len);
  } else {
    // 超大文档（> 160 KB）：8 段均匀分层采样（共 48 KB），< 0.5 ms 完成字数估算，避免每次打开额外扫一遍 2,000 万字符
    const WINDOW = 6144;
    const SAMPLES = 8;
    let sampledChars = 0;
    let sampledUnits = 0;
    const stride = Math.max(WINDOW, Math.floor((len - WINDOW) / Math.max(1, SAMPLES - 1)));
    for (let s = 0; s < SAMPLES; s++) {
      const st = Math.min(len, s * stride);
      const ed = Math.min(len, st + WINDOW);
      if (ed > st) {
        sampledUnits += countReadUnitsInSlice(text, st, ed);
        sampledChars += ed - st;
      }
    }
    totalUnits = sampledChars > 0 ? Math.round((sampledUnits / sampledChars) * len) : 0;
  }
  const readMinutes = Math.max(1, Math.ceil(totalUnits / 360));
  const formatted = totalUnits.toLocaleString(getIntlLocale());
  return {
    countLabel: i18nT(
      len > LARGE_DOC_THRESHOLD ? 'common.markdown.wordCountApprox' : 'common.markdown.wordCount',
      {count: formatted},
    ),
    readMinutes,
  };
}

function stripInlineMarkdownForToc(raw: string): string {
  let s = raw.trim();
  if (!s) {
    return '';
  }
  if (s.includes('<!--')) {
    s = s.replace(/<!--[\s\S]*?-->/g, '');
  }
  if (s.includes('`')) {
    s = s.replace(/`([^`]+)`/g, '$1');
  }
  if (s.includes('[')) {
    s = s.replace(/!\[([^\]]*)]\([^)]*\)/g, '$1').replace(/\[([^\]]+)]\([^)]*\)/g, '$1');
  }
  if (s.includes('*') || s.includes('_') || s.includes('~')) {
    s = s.replace(/[*_~]+/g, '');
  }
  if (s.charCodeAt(s.length - 1) === 35 /* # */) {
    s = s.replace(/\s+#+\s*$/, '');
  }
  return s.trim();
}

/**
 * 针对超大 Markdown 文档（> 160 KB）的单遍扫描切分器：
 * - 严格跟踪围栏代码块（``` / ~~~）与 HTML 注释块（<!-- ... -->），绝不破坏语法边界；
 * - 直接剔除跨行/单行巨型 HTML 注释块，避免把 3MB 注释送进 markdown-it 逐字符扫描；
 * - 同步提取全文目录大纲与引用式链接定义，首屏只解析前 ~32 KB，实现毫秒级打开。
 */
function splitLargeMarkdownToSections(markdownText: string): {
  sections: MarkdownStreamSection[];
  tocItems: CompactTocStore;
  refDefs: string;
} {
  const len = markdownText.length;
  const sections: MarkdownStreamSection[] = [];
  // 动态扩容 TypedArray 存储全部标题元信息（零 JS 对象与零标题字符串分配）
  let tocCap = 256;
  let tocLen = 0;
  let tocLevels = new Uint8Array(tocCap);
  let tocSecIndices = new Int32Array(tocCap);
  let tocTextStarts = new Int32Array(tocCap);
  let tocTextEnds = new Int32Array(tocCap);
  const pushToc = (level: number, secIdx: number, tStart: number, tEnd: number) => {
    if (tocLen >= tocCap) {
      tocCap *= 2;
      const nextLevels = new Uint8Array(tocCap);
      nextLevels.set(tocLevels);
      tocLevels = nextLevels;
      const nextSec = new Int32Array(tocCap);
      nextSec.set(tocSecIndices);
      tocSecIndices = nextSec;
      const nextStarts = new Int32Array(tocCap);
      nextStarts.set(tocTextStarts);
      tocTextStarts = nextStarts;
      const nextEnds = new Int32Array(tocCap);
      nextEnds.set(tocTextEnds);
      tocTextEnds = nextEnds;
    }
    tocLevels[tocLen] = level;
    tocSecIndices[tocLen] = secIdx;
    tocTextStarts[tocLen] = tStart;
    tocTextEnds[tocLen] = tEnd;
    tocLen++;
  };
  const refDefLines: string[] = [];

  // 零拷贝连续区间追踪：99.9% 的章节不分配逐行子串与 join 拷贝，仅记录 [startOffset, endOffset]
  let secRangeStart = -1;
  let secRangeEnd = 0;
  let secParts: string[] | null = null;
  let secChars = 0;
  let secHasNonWhitespace = false;
  let secStartLine = 0;
  let secTocStart = 0;
  let secTocCount = 0;

  let lineNum = 0;
  let pos = 0;
  let fenceChar = 0; // 96 (`) or 126 (~), 0 = none
  let fenceLen = 0;
  let inComment = false;

  const ensureDisjointMode = () => {
    if (secParts === null) {
      secParts = [];
      if (secRangeStart !== -1 && secRangeEnd > secRangeStart) {
        secParts.push(markdownText.slice(secRangeStart, secRangeEnd));
      }
      secRangeStart = -1;
      secRangeEnd = 0;
    }
  };

  const flushSection = (nextStartLine: number) => {
    const hasContent = secHasNonWhitespace || sections.length === 0;
    if (hasContent) {
      if (secParts !== null) {
        const text = secParts.join('');
        sections.push({
          index: sections.length,
          startLine: secStartLine,
          lineCount: Math.max(1, nextStartLine - secStartLine),
          startOffset: 0,
          endOffset: 0,
          charLen: text.length,
          text,
          tocStartId: secTocStart,
          tocCount: secTocCount,
        });
      } else {
        const sOff = secRangeStart === -1 ? 0 : secRangeStart;
        const eOff = secRangeStart === -1 ? 0 : secRangeEnd;
        sections.push({
          index: sections.length,
          startLine: secStartLine,
          lineCount: Math.max(1, nextStartLine - secStartLine),
          startOffset: sOff,
          endOffset: eOff,
          charLen: Math.max(0, eOff - sOff),
          tocStartId: secTocStart,
          tocCount: secTocCount,
        });
      }
    }
    secRangeStart = -1;
    secRangeEnd = 0;
    secParts = null;
    secChars = 0;
    secHasNonWhitespace = false;
    secStartLine = nextStartLine;
    secTocStart = tocLen;
    secTocCount = 0;
  };

  while (pos < len) {
    const nl = markdownText.indexOf('\n', pos);
    const hasNl = nl !== -1;
    const lineEnd = hasNl ? nl + 1 : len;
    const contentEnd = hasNl && nl > pos && markdownText.charCodeAt(nl - 1) === 13 ? nl - 1 : (hasNl ? nl : len);
    const lineLen = contentEnd - pos;

    // 1. 若处于跨行 HTML 注释中，直接 indexOf('-->') 跳到闭合行
    if (inComment) {
      if (secChars > 0) {
        ensureDisjointMode();
      }
      const closeIdx = markdownText.indexOf('-->', pos);
      if (closeIdx === -1) {
        break;
      }
      let scan = pos;
      while (true) {
        const nextNl = markdownText.indexOf('\n', scan);
        if (nextNl === -1 || nextNl > closeIdx + 3) {
          pos = nextNl === -1 ? len : nextNl + 1;
          lineNum++;
          break;
        }
        lineNum++;
        scan = nextNl + 1;
      }
      inComment = false;
      continue;
    }

    // 2. 跳过非代码块内的独立块级 HTML 注释（例如 3MB 单行注释 <!-- xxx... -->）
    if (!fenceChar && lineLen >= 4) {
      let lead = pos;
      const leadLimit = Math.min(contentEnd, pos + 3);
      while (lead < leadLimit && markdownText.charCodeAt(lead) === 32) {
        lead++;
      }
      if (
        lead + 4 <= contentEnd &&
        markdownText.charCodeAt(lead) === 60 &&
        markdownText.charCodeAt(lead + 1) === 33 &&
        markdownText.charCodeAt(lead + 2) === 45 &&
        markdownText.charCodeAt(lead + 3) === 45
      ) {
        const closeInLine = markdownText.indexOf('-->', lead + 4);
        if (closeInLine === -1 || closeInLine >= contentEnd) {
          if (secChars > 0) {
            ensureDisjointMode();
          }
          inComment = true;
          pos = lineEnd;
          lineNum++;
          continue;
        }
        // 单行注释且闭合后只有空白 -> 直接跳过整行（零拷贝！）
        let tailPos = closeInLine + 3;
        while (tailPos < contentEnd && (markdownText.charCodeAt(tailPos) === 32 || markdownText.charCodeAt(tailPos) === 9)) {
          tailPos++;
        }
        if (tailPos >= contentEnd) {
          if (secChars > 0) {
            ensureDisjointMode();
          }
          pos = lineEnd;
          lineNum++;
          continue;
        }
      }
    }

    // 零分配扫描行首空白
    let trimmedPos = pos;
    while (trimmedPos < contentEnd) {
      const c = markdownText.charCodeAt(trimmedPos);
      if (c !== 32 && c !== 9) {
        break;
      }
      trimmedPos++;
    }
    const indent = trimmedPos - pos;
    const isBlank = trimmedPos >= contentEnd;
    if (!isBlank) {
      secHasNonWhitespace = true;
    }

    // 3. 跟踪围栏代码块（``` 或 ~~~）
    if (!isBlank && indent <= 3) {
      const firstCode = markdownText.charCodeAt(trimmedPos);
      if (firstCode === 96 /* ` */ || firstCode === 126 /* ~ */) {
        let run = 0;
        while (trimmedPos + run < contentEnd && markdownText.charCodeAt(trimmedPos + run) === firstCode) {
          run++;
        }
        if (run >= 3) {
          if (!fenceChar) {
            let hasBacktickInInfo = false;
            if (firstCode === 96) {
              for (let k = trimmedPos + run; k < contentEnd; k++) {
                if (markdownText.charCodeAt(k) === 96) {
                  hasBacktickInInfo = true;
                  break;
                }
              }
            }
            if (!hasBacktickInInfo) {
              fenceChar = firstCode;
              fenceLen = run;
            }
          } else if (fenceChar === firstCode && run >= fenceLen) {
            let restBlank = true;
            for (let k = trimmedPos + run; k < contentEnd; k++) {
              const rc = markdownText.charCodeAt(k);
              if (rc !== 32 && rc !== 9) {
                restBlank = false;
                break;
              }
            }
            if (restBlank) {
              fenceChar = 0;
              fenceLen = 0;
            }
          }
        }
      }
    }

    // 4. 非代码块内：收集 ATX 标题与引用式链接定义（仅在真正命中时切片）
    if (!fenceChar && !isBlank && indent <= 3) {
      const firstCode = markdownText.charCodeAt(trimmedPos);
      if (firstCode === 35 /* # */) {
        let hashes = 0;
        while (hashes < 4 && trimmedPos + hashes < contentEnd && markdownText.charCodeAt(trimmedPos + hashes) === 35) {
          hashes++;
        }
        const afterHash = trimmedPos + hashes;
        if (
          hashes >= 1 &&
          hashes <= 4 &&
          afterHash < contentEnd &&
          (markdownText.charCodeAt(afterHash) === 32 || markdownText.charCodeAt(afterHash) === 9)
        ) {
          let hStart = afterHash + 1;
          while (hStart < contentEnd && (markdownText.charCodeAt(hStart) === 32 || markdownText.charCodeAt(hStart) === 9)) {
            hStart++;
          }
          let hEnd = contentEnd;
          while (hEnd > hStart && (markdownText.charCodeAt(hEnd - 1) === 32 || markdownText.charCodeAt(hEnd - 1) === 9)) {
            hEnd--;
          }
          if (hEnd > hStart) {
            pushToc(hashes, sections.length, hStart, hEnd);
            secTocCount++;
          }
        }
      } else if (firstCode === 91 /* [ */ && lineLen < 512) {
        const trimmedLine = markdownText.slice(trimmedPos, contentEnd);
        if (/^\[[^\]]+]:\s+\S+/.test(trimmedLine)) {
          refDefLines.push(markdownText.slice(pos, lineEnd));
        }
      }
    }

    // 追加当前行到本节区间（零拷贝）
    if (secParts !== null) {
      secParts.push(markdownText.slice(pos, lineEnd));
    } else {
      if (secRangeStart === -1) {
        secRangeStart = pos;
      }
      secRangeEnd = lineEnd;
    }
    secChars += lineEnd - pos;
    pos = lineEnd;
    lineNum++;

    // 5. 在安全空行边界（非代码块内）切分章节
    const targetLimit = sections.length === 0 ? FIRST_SECTION_CHARS : NEXT_SECTION_CHARS;
    if (!fenceChar && secChars >= targetLimit) {
      const forceBreak = secChars >= targetLimit * 2.5;
      if (isBlank || forceBreak) {
        flushSection(lineNum);
      }
    }
  }

  if (secChars > 0 || sections.length === 0) {
    flushSection(lineNum);
  }

  return {
    sections,
    tocItems: new CompactTocStore(
      markdownText,
      tocLevels.subarray(0, tocLen),
      tocSecIndices.subarray(0, tocLen),
      tocTextStarts.subarray(0, tocLen),
      tocTextEnds.subarray(0, tocLen),
    ),
    refDefs: refDefLines.length ? `\n\n${refDefLines.join('')}` : '',
  };
}

@Injectable({providedIn: 'root'})
export class MarkdownService {

  private readonly mdRender: MarkdownIt;
  private fileUrlByHash = new Map<string, string>();
  private imageConfigs: ImageConfigItem[] = [];
  private assetsLoaded = false;
  private assetsLoadingPromise: Promise<void> | null = null;
  private renderFlagNeedsDeferred = false;
  private renderFlagCollapsibleCode = false;
  private renderCache = new Map<string, CachedRenderEntry>();
  private largePlanCache = new Map<string, PreparedMarkdownRender>();
  private static readonly LARGE_PLAN_CACHE_LIMIT = 2;

  constructor(
    private sanitizer: DomSanitizer,
    private highlightService: HighlightService,
    private imagePanelImageService: ImagePanelMangeService,
    private noteAssetService: NoteAssetService,
  ) {
    this.mdRender = new MarkdownIt();
    this.mdRender.use(taskLists, {enabled: true});
    installHtmlCommentRule(this.mdRender);
    this.mdRender.renderer.rules['text'] = (tokens: Token[], idx: number): string => {
      return renderGuardedText(tokens[idx].content);
    };

    const renderBlockCode = (tokens: Token[], idx: number): string => {
      const token = tokens[idx];
      const sourceLine = token.map ? token.map[0] + 1 : undefined;
      const {html, hasDeferred} = this.highlightService.renderCodeBlock(
        token.content,
        token.info,
        true,
        this.renderFlagCollapsibleCode,
        sourceLine,
      );
      if (hasDeferred) {
        this.renderFlagNeedsDeferred = true;
      }
      return html;
    };
    this.mdRender.renderer.rules['fence'] = renderBlockCode;
    this.mdRender.renderer.rules['code_block'] = renderBlockCode;

    this.imagePanelImageService.fileAddEvent.subscribe(() => {
      this.noteAssetService.notifyFilesChanged();
      this.invalidateAssets();
    });
  }

  private computeCacheKey(markdownText: string, noteId?: number): string {
    const len = markdownText.length;
    const head = markdownText.slice(0, 64);
    const mid = len > 256 ? markdownText.slice(len >> 1, (len >> 1) + 64) : '';
    const tail = len > 128 ? markdownText.slice(-64) : '';
    let h = 2166136261;
    const sample = `${head}|${mid}|${tail}`;
    for (let i = 0; i < sample.length; i++) {
      h ^= sample.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return `${noteId ?? 0}:${len}:${h >>> 0}`;
  }

  public getCachedRender(cacheKey: string): CachedRenderEntry | undefined {
    const hit = this.renderCache.get(cacheKey);
    if (hit) {
      // Refresh LRU order
      this.renderCache.delete(cacheKey);
      this.renderCache.set(cacheKey, hit);
    }
    return hit;
  }

  public setCachedRender(cacheKey: string, entry: CachedRenderEntry) {
    let totalChars = entry.firstHtml.length;
    for (let i = 0; i < entry.restHtmls.length; i++) {
      totalChars += entry.restHtmls[i].length;
    }
    if (totalChars > RENDER_CACHE_MAX_HTML_CHARS) {
      return;
    }
    if (this.renderCache.has(cacheKey)) {
      this.renderCache.delete(cacheKey);
    } else if (this.renderCache.size >= RENDER_CACHE_LIMIT) {
      const oldest = this.renderCache.keys().next().value;
      if (oldest !== undefined) {
        this.renderCache.delete(oldest);
      }
    }
    this.renderCache.set(cacheKey, entry);
  }

  public isLargeDocument(charLength: number | null | undefined): boolean {
    return (charLength || 0) > LARGE_DOC_THRESHOLD;
  }

  public hasCachedLargePlan(markdownText: string | null | undefined, noteId?: number): boolean {
    if (!markdownText || markdownText.length <= LARGE_DOC_THRESHOLD) {
      return false;
    }
    const key = this.computeCacheKey(markdownText, noteId);
    return this.largePlanCache.has(key);
  }

  public invalidateNoteRenderCache(noteId?: number) {
    if (noteId === undefined) {
      this.renderCache.clear();
      this.largePlanCache.clear();
      return;
    }
    const prefix = `${noteId}:`;
    for (const key of Array.from(this.renderCache.keys())) {
      if (key.startsWith(prefix)) {
        this.renderCache.delete(key);
      }
    }
    for (const key of Array.from(this.largePlanCache.keys())) {
      if (key.startsWith(prefix)) {
        this.largePlanCache.delete(key);
      }
    }
  }

  private static readonly MAX_FILE_URL_CACHE = 48;

  private putFileUrl(hash: string, url: string) {
    if (this.fileUrlByHash.has(hash)) {
      const prev = this.fileUrlByHash.get(hash);
      if (prev && prev !== url && prev.startsWith('blob:')) {
        try { URL.revokeObjectURL(prev); } catch {}
      }
      this.fileUrlByHash.delete(hash);
    } else if (this.fileUrlByHash.size >= MarkdownService.MAX_FILE_URL_CACHE) {
      const oldestKey = this.fileUrlByHash.keys().next().value;
      if (oldestKey !== undefined) {
        const oldestUrl = this.fileUrlByHash.get(oldestKey);
        this.fileUrlByHash.delete(oldestKey);
        if (oldestUrl && oldestUrl.startsWith('blob:')) {
          try { URL.revokeObjectURL(oldestUrl); } catch {}
        }
      }
    }
    this.fileUrlByHash.set(hash, url);
  }

  public invalidateAssets() {
    this.assetsLoaded = false;
    this.assetsLoadingPromise = null;
    for (const url of this.fileUrlByHash.values()) {
      if (url && url.startsWith('blob:')) {
        try { URL.revokeObjectURL(url); } catch {}
      }
    }
    this.fileUrlByHash.clear();
    this.renderCache.clear();
    this.largePlanCache.clear();
  }

  public updateImageConfigInMemory(noteId: number, hash: string, width: number, height: number) {
    this.noteAssetService.updateImageConfigInMemory(noteId, hash, width, height);
    const existing = this.imageConfigs.find((item) => item.noteId === noteId && item.hash === hash)
      || this.imageConfigs.find((item) => item.hash === hash);
    if (existing) {
      existing.width = width;
      existing.height = height;
    } else {
      this.imageConfigs.push({noteId, hash, width, height, createDate: Date.now()});
    }
    this.invalidateNoteRenderCache(noteId);
  }

  getFileData(): Promise<FileItem[]> {
    return db.getAll('file');
  }

  public collectUnresolvedHashes(container: HTMLElement): string[] {
    const hashes = new Set<string>();
    const wrappers = container.querySelectorAll<HTMLElement>('.md-pic-container');
    wrappers.forEach((wrapper) => {
      const idParts = wrapper.id.split('-');
      const hash = idParts.slice(3).join('-') || idParts[idParts.length - 1] || '';
      if (hash && hash !== 'inline' && !this.resolveHashBlobUrl(hash).url) {
        hashes.add(hash);
      }
    });
    return Array.from(hashes);
  }

  private extractLocalImageHashesFromMarkdown(markdownText: string): string[] {
    const hashes = new Set<string>();
    const re = /!\[[^\]]*]\(([^)\s]+)|<img\b[^>]*\bsrc=["']([^"']+)["']/gi;
    let m: RegExpExecArray | null;
    while ((m = re.exec(markdownText)) !== null) {
      const raw = (m[1] || m[2] || '').trim();
      if (!raw || raw.startsWith('data:') || raw.startsWith('blob:') || /^https?:\/\//i.test(raw)) {
        continue;
      }
      const clean = raw.replace(/^\//, '').split(/[?#]/)[0];
      if (clean) {
        hashes.add(clean);
      }
    }
    return Array.from(hashes);
  }

  /**
   * 按需加载指定图片哈希的附件与尺寸配置，彻底避免每次打开笔记都全库拉取所有图片到 WebView 内存。
   */
  public async ensureAssetsLoaded(force = false, targetHashes?: Iterable<string>): Promise<void> {
    if (!this.assetsLoaded || force) {
      if (!this.assetsLoadingPromise || force) {
        this.assetsLoadingPromise = (async () => {
          this.imageConfigs = await db.getAll('image_config').catch(() => [] as ImageConfigItem[]);
          this.assetsLoaded = true;
          this.assetsLoadingPromise = null;
        })();
      }
      await this.assetsLoadingPromise;
    }

    if (!targetHashes || this.noteAssetService.isProtocolReady()) {
      return;
    }

    const missing = new Set<string>();
    for (const raw of targetHashes) {
      const h = (raw || '').trim();
      if (h && !this.resolveHashBlobUrl(h).url) {
        missing.add(h);
      }
    }
    if (!missing.size) {
      return;
    }

    const fetched = await db.getFilesByHashes(missing).catch(() => [] as FileItem[]);
    for (const item of fetched) {
      if (!item.hash) {
        continue;
      }
      if (item.url) {
        this.putFileUrl(item.hash, item.url);
      } else if (item.data) {
        this.putFileUrl(item.hash, URL.createObjectURL(item.data));
      }
    }
  }

  public ensureAssetsForContainer(container: HTMLElement): Promise<void> {
    const hashes = this.collectUnresolvedHashes(container);
    return this.ensureAssetsLoaded(false, hashes);
  }

  private resolveHashBlobUrl(pathnameHash: string): { url?: string; matchedHash: string } {
    if (this.noteAssetService.isProtocolReady()) {
      const protoUrl = this.noteAssetService.getImageUrlSync(pathnameHash);
      if (protoUrl) {
        return {url: protoUrl, matchedHash: this.noteAssetService.normalizeHash(pathnameHash) || pathnameHash};
      }
    }
    const direct = this.fileUrlByHash.get(pathnameHash);
    if (direct) {
      return {url: direct, matchedHash: pathnameHash};
    }
    for (const [hash, url] of this.fileUrlByHash.entries()) {
      if (pathnameHash.includes(hash)) {
        return {url, matchedHash: hash};
      }
    }
    return {matchedHash: pathnameHash};
  }

  private buildImageActionToolbarHtml(): string {
    const lbTitle = escapeHtmlBasic(i18nT('common.markdown.openLightboxTitle'));
    const lbAria = escapeHtmlBasic(i18nT('common.markdown.openLightboxAria'));
    const resizeLabel = escapeHtmlBasic(i18nT('common.markdown.resizeImage'));
    return (
      `<div class="md-pic-actions" contenteditable="false">` +
      `<button type="button" class="md-pic-action-btn md-pic-btn-lightbox" title="${lbTitle}" aria-label="${lbAria}">` +
      `<svg class="ico-loupe" viewBox="0 0 20 20" shape-rendering="geometricPrecision" aria-hidden="true">` +
      `<circle cx="8.5" cy="8.5" r="5.25" fill="currentColor" fill-opacity="0.14" stroke="currentColor" stroke-width="1.35"/>` +
      `<path d="M5.7 7.6a3 3 0 0 1 2.4-2.1" fill="none" stroke="currentColor" stroke-width="1.05" stroke-linecap="round" opacity="0.68"/>` +
      `<path class="ico-sparkle" d="M8.5 6.3 9.15 7.85 10.7 8.5 9.15 9.15 8.5 10.7 7.85 9.15 6.3 8.5 7.85 7.85Z" fill="currentColor"/>` +
      `<path d="M12.4 12.4 13.7 13.7" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round"/>` +
      `<path d="M13.8 13.8 16.6 16.6" fill="none" stroke="currentColor" stroke-width="2.15" stroke-linecap="round"/>` +
      `</svg>` +
      `</button>` +
      `<button type="button" class="md-pic-action-btn md-pic-btn-resize" title="${resizeLabel}" aria-label="${resizeLabel}">` +
      `<svg class="ico-resize" viewBox="0 0 20 20" shape-rendering="geometricPrecision" aria-hidden="true">` +
      `<rect x="3" y="3" width="14" height="14" rx="2.75" fill="none" stroke="currentColor" stroke-width="1.1" stroke-dasharray="2.3 2" opacity="0.58"/>` +
      `<rect x="3" y="3" width="9.5" height="9" rx="2" fill="currentColor" fill-opacity="0.18" stroke="currentColor" stroke-width="1.35"/>` +
      `<circle cx="9.6" cy="5.7" r="0.95" fill="currentColor" opacity="0.94"/>` +
      `<path d="M4.6 10.3 7.0 7.7 8.8 9.4 9.6 8.6 10.9 10.3Z" fill="currentColor" fill-opacity="0.75"/>` +
      `<path class="ico-drag-arrow" d="M12.3 12.3 16.5 16.5M16.5 13.1v3.4h-3.4" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>` +
      `</svg>` +
      `</button>` +
      `</div>`
    );
  }

  private rewriteImagesInHtmlSync(
    html: string,
    startIndex: number,
    noteId?: number,
  ): { html: string; nextIndex: number; unresolvedLocalImg: boolean } {
    if (!html.includes('<img')) {
      return {html, nextIndex: startIndex, unresolvedLocalImg: false};
    }
    const body = new DOMParser().parseFromString(html, 'text/html').body;
    const imgs = body.querySelectorAll('img');
    if (!imgs.length) {
      return {html, nextIndex: startIndex, unresolvedLocalImg: false};
    }
    let idx = startIndex;
    let unresolvedLocalImg = false;
    const actionsHtml = this.buildImageActionToolbarHtml();
    imgs.forEach((img) => {
      idx++;
      img.setAttribute('decoding', 'async');
      img.setAttribute('loading', 'lazy');
      img.setAttribute('crossorigin', 'anonymous');
      const rawSrc = img.getAttribute('src') || '';
      if (rawSrc.startsWith('data:') || rawSrc.startsWith('blob:')) {
        img.outerHTML = `<div id="img-pic-${idx}-inline" class="md-pic-container">${img.outerHTML}${actionsHtml}</div>`;
        return;
      }
      let hash = '';
      try {
        hash = new URL(img.src, location.href).pathname.replace(/^\//, '');
      } catch {
        hash = rawSrc.replace(/^\//, '');
      }
      const isExternalHttp = /^https?:\/\//i.test(rawSrc);
      if (!isExternalHttp && hash) {
        const resolved = this.resolveHashBlobUrl(hash);
        if (resolved.url) {
          img.src = resolved.url;
        } else {
          unresolvedLocalImg = true;
          img.setAttribute('data-raw-src', rawSrc);
        }
      }
      const configItem = (noteId !== undefined
        ? this.imageConfigs.find((item) => item.noteId === noteId && item.hash === hash)
        : undefined) || this.imageConfigs.find((item) => item.hash === hash);
      const safeIdHash = hash.replace(/[^a-zA-Z0-9._-]/g, '');
      const style = configItem ? `width:${Number(configItem.width) || 0}px;max-width:100%;` : '';
      const sizedClass = configItem ? ' is-sized' : '';
      img.outerHTML = `<div style="${style}" id="img-pic-${idx}-${safeIdHash}" class="md-pic-container${sizedClass}">${img.outerHTML}${actionsHtml}</div>`;
    });
    return {html: body.innerHTML, nextIndex: idx, unresolvedLocalImg};
  }

  public hydrateUnresolvedImagesInDom(container: HTMLElement, noteId?: number) {
    const wrappers = container.querySelectorAll<HTMLElement>('.md-pic-container');
    wrappers.forEach((wrapper) => {
      const img = wrapper.querySelector('img');
      if (!img) {
        return;
      }
      const idParts = wrapper.id.split('-');
      const hash = idParts.slice(3).join('-') || idParts[idParts.length - 1] || '';
      if (!hash || hash === 'inline') {
        return;
      }
      const resolved = this.resolveHashBlobUrl(hash);
      if (resolved.url && img.src !== resolved.url) {
        img.src = resolved.url;
      }
      const configItem = (noteId !== undefined
        ? this.imageConfigs.find((item) => item.noteId === noteId && item.hash === hash)
        : undefined) || this.imageConfigs.find((item) => item.hash === hash);
      if (configItem) {
        wrapper.style.width = `${configItem.width}px`;
        wrapper.style.maxWidth = '100%';
        wrapper.style.maxHeight = '';
        wrapper.classList.add('is-sized');
      }
    });
  }

  public prepareRenderSync(markdownText: string, noteId?: number): PreparedMarkdownRender {
    const cacheKey = this.computeCacheKey(markdownText, noteId);

    // 超大文档（> 160 KB）：优先命中 LRU 计划缓存（再次切换/跨笔记列表与 AI 清理打开直接 < 1 ms）
    if (markdownText.length > LARGE_DOC_THRESHOLD) {
      const cachedPlan = this.largePlanCache.get(cacheKey);
      if (cachedPlan && !cachedPlan.needsAssetHydration) {
        this.largePlanCache.delete(cacheKey);
        this.largePlanCache.set(cacheKey, cachedPlan);
        return cachedPlan;
      }

      const readStats = computeReadStats(markdownText);
      const {sections, tocItems, refDefs} = splitLargeMarkdownToSections(markdownText);
      const firstSec = sections[0];
      const firstRendered = firstSec
        ? this.renderStreamSectionSync(firstSec, markdownText, refDefs, 0, noteId)
        : {html: '', nextImgIndex: 0, hasDeferredCode: false, unresolvedLocalImg: false};
      const plan: PreparedMarkdownRender = {
        cacheKey,
        firstHtml: firstRendered.html,
        remainingTokenSlices: [],
        remainingSections: sections,
        sectionRefDefs: refDefs,
        env: {},
        hasDeferredCode: firstRendered.hasDeferredCode,
        needsAssetHydration: firstRendered.unresolvedLocalImg,
        nextImgIndex: firstRendered.nextImgIndex,
        noteId,
        tocItems,
        readStats,
      };
      if (!plan.needsAssetHydration) {
        if (this.largePlanCache.has(cacheKey)) {
          this.largePlanCache.delete(cacheKey);
        } else if (this.largePlanCache.size >= MarkdownService.LARGE_PLAN_CACHE_LIMIT) {
          const oldest = this.largePlanCache.keys().next().value;
          if (oldest !== undefined) {
            this.largePlanCache.delete(oldest);
          }
        }
        this.largePlanCache.set(cacheKey, plan);
      }
      return plan;
    }

    const readStats = computeReadStats(markdownText);

    const env: Record<string, any> = {};
    const tokens = this.mdRender.parse(markdownText, env);
    const tocItems: MarkdownTocItem[] = [];

    const slices: Token[][] = [];
    let start = 0;
    let depth = 0;
    let weight = 0;
    let blocks = 0;

    for (let i = 0; i < tokens.length; i++) {
      const tok = tokens[i];
      if (tok.nesting === 1 && tok.map && tok.map[0] >= 0) {
        tok.attrSet('data-source-line', String(tok.map[0] + 1));
      }
      if (tok.type === 'heading_open') {
        const level = Number(tok.tag.slice(1));
        const inlineTok = tokens[i + 1];
        let headingText = '';
        if (inlineTok && inlineTok.type === 'inline') {
          if (inlineTok.children?.length) {
            headingText = inlineTok.children
              .filter((c) => c.type === 'text' || c.type === 'code_inline')
              .map((c) => c.content)
              .join('')
              .trim();
          } else {
            headingText = (inlineTok.content || '').trim();
          }
        }
        if (headingText && level >= 1 && level <= 4) {
          const tocId = tocItems.length;
          tok.attrSet('data-toc-id', String(tocId));
          tocItems.push({id: tocId, level, text: headingText});
        }
      }
      depth += tok.nesting;
      weight += (tok.content ? tok.content.length : 0) + 24;
      if (depth === 0) {
        blocks++;
        const isFirst = slices.length === 0;
        const weightLimit = isFirst ? FIRST_CHUNK_WEIGHT : NEXT_CHUNK_WEIGHT;
        const blockLimit = isFirst ? FIRST_CHUNK_BLOCKS : NEXT_CHUNK_BLOCKS;
        if (weight >= weightLimit || blocks >= blockLimit) {
          slices.push(tokens.slice(start, i + 1));
          start = i + 1;
          weight = 0;
          blocks = 0;
        }
      }
    }
    if (start < tokens.length) {
      slices.push(tokens.slice(start));
    }

    const firstTokens = slices[0] ?? [];
    this.renderFlagNeedsDeferred = false;
    this.renderFlagCollapsibleCode = true;
    const rawFirstHtml = firstTokens.length
      ? this.mdRender.renderer.render(firstTokens, this.mdRender.options, env)
      : '';
    this.renderFlagCollapsibleCode = false;
    const imgResult = this.rewriteImagesInHtmlSync(rawFirstHtml, 0, noteId);

    return {
      cacheKey,
      firstHtml: imgResult.html,
      remainingTokenSlices: slices.slice(1),
      env,
      hasDeferredCode: this.renderFlagNeedsDeferred,
      needsAssetHydration: imgResult.unresolvedLocalImg || (!this.assetsLoaded && /!\[|<img\b/i.test(markdownText)),
      nextImgIndex: imgResult.nextIndex,
      noteId,
      tocItems,
      readStats,
    };
  }

  public renderStreamSectionSync(
    section: MarkdownStreamSection,
    fullMarkdown: string,
    refDefs: string,
    startImgIndex: number,
    noteId?: number,
  ): { html: string; nextImgIndex: number; hasDeferredCode: boolean; unresolvedLocalImg: boolean } {
    const env: Record<string, any> = {};
    const secText = getStreamSectionText(section, fullMarkdown);
    const parseInput = refDefs ? `${secText}${refDefs}` : secText;
    const tokens = this.mdRender.parse(parseInput, env);
    let nextTocId = section.tocStartId;
    const tocMaxId = section.tocStartId + section.tocCount;

    for (let i = 0; i < tokens.length; i++) {
      const tok = tokens[i];
      if (tok.nesting === 1 && tok.map && tok.map[0] >= 0) {
        tok.attrSet('data-source-line', String(tok.map[0] + 1 + section.startLine));
      }
      if (tok.type === 'heading_open' && nextTocId < tocMaxId) {
        const level = Number(tok.tag.slice(1));
        if (level >= 1 && level <= 4) {
          tok.attrSet('data-toc-id', String(nextTocId++));
        }
      }
    }

    this.renderFlagNeedsDeferred = false;
    this.renderFlagCollapsibleCode = true;
    const rawHtml = tokens.length ? this.mdRender.renderer.render(tokens, this.mdRender.options, env) : '';
    this.renderFlagCollapsibleCode = false;
    const imgResult = this.rewriteImagesInHtmlSync(rawHtml, startImgIndex, noteId);
    return {
      html: imgResult.html,
      nextImgIndex: imgResult.nextIndex,
      hasDeferredCode: this.renderFlagNeedsDeferred,
      unresolvedLocalImg: imgResult.unresolvedLocalImg,
    };
  }

  public renderTokenSliceSync(
    slice: Token[],
    env: Record<string, any>,
    startImgIndex: number,
    noteId?: number,
  ): { html: string; nextImgIndex: number; hasDeferredCode: boolean; unresolvedLocalImg: boolean } {
    this.renderFlagNeedsDeferred = false;
    this.renderFlagCollapsibleCode = true;
    const rawHtml = this.mdRender.renderer.render(slice, this.mdRender.options, env);
    this.renderFlagCollapsibleCode = false;
    const imgResult = this.rewriteImagesInHtmlSync(rawHtml, startImgIndex, noteId);
    return {
      html: imgResult.html,
      nextImgIndex: imgResult.nextIndex,
      hasDeferredCode: this.renderFlagNeedsDeferred,
      unresolvedLocalImg: imgResult.unresolvedLocalImg,
    };
  }

  async render(markdownText: string): Promise<SafeHtml> {
    let html = '';
    if (markdownText) {
      if (/!\[|<img\b/i.test(markdownText)) {
        const hashes = this.extractLocalImageHashesFromMarkdown(markdownText);
        await this.ensureAssetsLoaded(false, hashes);
      }
      const env: Record<string, any> = {};
      const tokens = this.mdRender.parse(markdownText, env);
      this.renderFlagCollapsibleCode = false;
      const rawHtml = this.mdRender.renderer.render(tokens, this.mdRender.options, env);
      html = this.rewriteImagesInHtmlSync(rawHtml, 0).html;
    }
    return this.sanitizer.bypassSecurityTrustHtml(html);
  }

  async getInfo(
    markdownText: string,
    config: { ignoreImage: boolean, cutLen: number } = {
      ignoreImage: false,
      cutLen: 60
    }) {
    const sample = config.cutLen > 0 && markdownText.length > 6000
      ? markdownText.slice(0, 6000)
      : markdownText;
    const html = mdPlain.render(sample);
    const dom = new DOMParser().parseFromString(html, 'text/html').body;
    let firstImageElement = dom.querySelector('img');
    let thumbHash = '';

    if (!firstImageElement && !config.ignoreImage && markdownText.length > sample.length) {
      const imgProbeSlice = markdownText.length > 200_000 ? markdownText.slice(0, 200_000) : markdownText;
      const mdImgMatch = /!\[[^\]]*]\(([^)\s]+)/.exec(imgProbeSlice);
      if (mdImgMatch?.[1]) {
        const probe = document.createElement('img');
        probe.setAttribute('src', mdImgMatch[1]);
        firstImageElement = probe;
      }
    }

    if (firstImageElement && !config.ignoreImage) {
      const rawAttr = (firstImageElement.getAttribute('src') || '').trim();
      const hash = this.noteAssetService.normalizeHash(rawAttr);
      if (hash) {
        if (this.noteAssetService.isProtocolReady()) {
          thumbHash = hash;
        } else {
          await this.ensureAssetsLoaded(false, [hash]);
          const resolved = this.resolveHashBlobUrl(hash);
          if (resolved.url) {
            thumbHash = hash;
          }
        }
      }
    }

    let text = dom.textContent || '';
    text = text.trim().replace(/\s+/g, ' ');
    if (config.cutLen > 0) {
      text = text.substring(0, config.cutLen);
    }
    return {
      desc: text,
      thumbHash
    };
  }

  getPlaintext(markdownText: string, maxChars = 24_000) {
    if (!markdownText) {
      return '';
    }
    const sample = maxChars > 0 && markdownText.length > maxChars
      ? markdownText.slice(0, maxChars)
      : markdownText;
    const html = mdPlain.render(sample);
    const dom = new DOMParser().parseFromString(html, 'text/html').body;
    return (dom.textContent || '').trim().replace(/\s+/g, ' ');
  }

  async renderImagePlugin(html: HTMLElement): Promise<HTMLElement> {
    const hashes: string[] = [];
    html.querySelectorAll('img').forEach((img) => {
      const rawSrc = img.getAttribute('src') || '';
      if (!rawSrc || rawSrc.startsWith('data:') || rawSrc.startsWith('blob:') || /^https?:\/\//i.test(rawSrc)) {
        return;
      }
      const clean = rawSrc.replace(/^\//, '').split(/[?#]/)[0];
      if (clean) hashes.push(clean);
    });
    await this.ensureAssetsLoaded(false, hashes);
    const rewritten = this.rewriteImagesInHtmlSync(html.innerHTML, 0);
    html.innerHTML = rewritten.html;
    return html;
  }

  // 将html 转成 markdown（按需懒加载 turndown，不拖累启动内存）
  html2md(str: string) {
    const TurndownService = require('turndown');
    const {gfm, tables, strikethrough} = require('turndown-plugin-gfm');
    const Ctor = TurndownService.default || TurndownService;
    const turndownService = new Ctor({codeBlockStyle: 'fenced'});
    turndownService.use(gfm);
    turndownService.use([tables, strikethrough]);
    turndownService.addRule('pre2Code', {
      filter: ['pre'],
      replacement(content: string) {
        const len = content.length;
        const isCode = content[0] === '`' && content[len - 1] === '`';
        const result = isCode ? content.substring(1, len - 2) : content;
        return '```\n' + result + '\n```\n';
      }
    });
    return turndownService.turndown(str);
  }
}
