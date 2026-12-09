import { Editor, Extension } from '@tiptap/core';
import { NodeSelection, Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import {
  applyMultiHunkDiffToYText,
  applyRemoteMarkdownPatch,
  buildMdPmOffsetMap,
  clampCollabCaretTags,
  createRacoonTipTapExtensions,
  EPHEMERAL_TRAILING_PARAGRAPH_META,
  focusOrInsertEphemeralTrailingParagraph,
  isSelectionInTrailingEmptyParagraph,
  lineColToMdOffset,
  markdownToPmJson,
  mdOffsetToLineCol,
  mdOffsetToPmPos,
  MdPmOffsetMap,
  pmJsonToMarkdown,
  PmJsonNode,
  pmPosToMdOffset,
  revertEphemeralTrailingParagraphIfEmpty,
  threeWayMergeMarkdown,
  trimTrailingEmptyParagraphs,
  WYSIWYG_COLLAB_KEY,
  WYSIWYG_REMOTE_PATCH_META,
  WysiwygPeerCursor,
} from '../src/app/share/markdown-ast';
import {
  deleteBlockAtomically,
  duplicateBlockAtomically,
  getBlockBadgeLabel,
  getBlockDeleteConfirmTitle,
  getBlockTone,
  getBlockVisualRect,
  HoveredBlockInfo,
  insertBlockAfter,
  isBlockNodeEmpty,
  moveBlockByStep,
  resolveBlockInfoAtPos,
  resolveBlockWrapperDom,
  resolveHoveredBlock,
  turnBlockInto,
  TurnIntoKind,
} from '../src/app/modules/note/content/wysiwyg/block-inspector.util';

export interface WebWysiwygFormatState {
  bold: boolean;
  italic: boolean;
  strike: boolean;
  code: boolean;
  headingLevel: number;
  bulletList: boolean;
  orderedList: boolean;
  taskList: boolean;
  blockquote: boolean;
  codeBlock: boolean;
  inTable: boolean;
}

export interface WebWysiwygOptions {
  markdown?: string;
  placeholder?: string;
  resolveImageUrlSync?: (src: string) => string | null;
  resolveImageUrl?: (src: string, attempt?: number) => Promise<string | null>;
  onImageClick?: (info: { src: string; alt: string; url: string }) => void;
  onRequestImageUpload?: () => void;
  onChange?: (markdown: string) => void;
  shouldEmitCursor?: () => boolean;
  onCursorChange?: (info: { headOffset: number; anchorOffset: number; status: 'typing' | 'viewing' }) => void;
  onCaretMove?: () => void;
  onFormatStateChange?: (state: WebWysiwygFormatState) => void;
  onFocus?: () => void;
  onBlur?: () => void;
  onPasteImages?: (files: File[]) => void;
}

export interface WebWysiwygController {
  setMarkdown(nextMd: string): void;
  applyRemoteMarkdown(nextMd: string): boolean;
  setCollabPeers(peers: WysiwygPeerCursor[], markdown: string): void;
  revealOffset(mdOffset: number, scroller?: HTMLElement | null): void;
  revealCaretInViewport(scroller?: HTMLElement | null, bottomReservedPx?: number): void;
  openSlashMenuFromToolbar(): void;
  flush(): string | null;
  getMarkdown(): string;
  isDirty(): boolean;
  isFocused(): boolean;
  focus(): void;
  blur(): void;
  insertImage(src: string, alt?: string): void;
  insertText(text: string): void;
  execFormat(cmd: string, arg?: unknown): boolean;
  getFormatState(): WebWysiwygFormatState;
  getEditor(): Editor;
  destroy(): void;
}

interface SlashItem {
  id: string;
  label: string;
  shortcut: string;
  keywords: string;
  iconSvg: string;
  run: () => void;
}

const LIST_WRAPPER_TYPES = new Set(['bulletList', 'orderedList', 'taskList']);
const LIST_ITEM_TYPES = new Set(['listItem', 'taskItem']);
const TURNABLE_TYPES = new Set(['paragraph', 'heading', 'blockquote', 'codeBlock', 'listItem', 'taskItem']);

function isMobileLayout(): boolean {
  if (typeof window === 'undefined') return false;
  return window.innerWidth <= 780;
}

function resolveBlockAtPos(editor: Editor, targetPos?: number): HoveredBlockInfo | null {
  const { view } = editor;
  const docSize = view.state.doc.content.size;
  const safePos =
    typeof targetPos === 'number' && Number.isFinite(targetPos)
      ? Math.max(0, Math.min(docSize, targetPos))
      : view.state.selection.from;
  const $from = view.state.doc.resolve(safePos);
  let pos = -1;
  let depth = 0;
  let node = null as any;
  let parentPos = 0;
  let parentType = 'doc';

  for (let d = $from.depth; d >= 1; d--) {
    const n = $from.node(d);
    if (LIST_ITEM_TYPES.has(n.type.name)) {
      pos = $from.before(d);
      depth = d;
      node = n;
      parentPos = d > 1 ? $from.before(d - 1) : 0;
      parentType = $from.node(d - 1).type.name;
      break;
    }
  }
  if (!node && $from.depth >= 1) {
    const n = $from.node(1);
    if (!LIST_WRAPPER_TYPES.has(n.type.name)) {
      pos = $from.before(1);
      depth = 1;
      node = n;
      parentPos = 0;
      parentType = 'doc';
    }
  }
  if (!node || pos < 0) return null;

  const badge = getBlockBadgeLabel(node, parentType);
  let dom = resolveBlockWrapperDom(view, pos);
  if (!dom) return null;
  if (dom.classList.contains('tableWrapper')) {
    const inner = dom.querySelector('table');
    if (inner instanceof HTMLElement) dom = inner;
  } else if (badge === 'Image') {
    const wraps = dom.querySelectorAll('.rc-pm-img-wrap');
    if (wraps.length === 1) {
      const wrap = wraps[0] as HTMLElement;
      const img = wrap.querySelector('img.rc-pm-img') as HTMLElement | null;
      dom = img && img.getBoundingClientRect().width > 0 ? img : wrap;
    }
  }

  let flushFrame = false;
  let frameRadius = '0';
  if (badge === 'Image' || node.type.name === 'table') {
    flushFrame = true;
    frameRadius = '8px';
  } else if (node.type.name === 'codeBlock') {
    flushFrame = true;
    frameRadius = '12px';
  } else if (node.type.name === 'blockquote') {
    flushFrame = true;
    frameRadius = '0 10px 10px 0';
  } else if (node.type.name === 'rawHtmlBlock') {
    flushFrame = true;
    frameRadius = '6px';
  } else if (node.type.name === 'rawMarkdownBlock') {
    flushFrame = true;
    frameRadius = '8px';
  }

  const txt = (node.textContent || '').replace(/\s+/g, ' ').trim();
  return {
    pos,
    end: pos + node.nodeSize,
    depth,
    node,
    nodeType: node.type.name,
    parentPos,
    parentType,
    badge,
    tone: getBlockTone(node.type.name, badge),
    previewText: txt ? (txt.length > 28 ? `${txt.slice(0, 28)}…` : txt) : badge,
    dom,
    canTurnInto: TURNABLE_TYPES.has(node.type.name),
    flushFrame,
    frameRadius,
  };
}

function createWebWysiwygController(hostEl: HTMLElement, opts: WebWysiwygOptions = {}): WebWysiwygController {
  let loadedMarkdown = String(opts.markdown ?? '');
  let lastEmittedMarkdown = loadedMarkdown;
  let dirty = false;
  let hydrating = false;
  let isComposing = false;
  let pendingRemoteMarkdown: string | null = null;
  let emitTimer: ReturnType<typeof setTimeout> | null = null;
  let cursorTimer: ReturnType<typeof setTimeout> | null = null;
  let cachedMap: { doc: unknown; md: string; map: MdPmOffsetMap } | null = null;
  let latestPeers: WysiwygPeerCursor[] = [];
  let latestCollabMarkdown = loadedMarkdown;
  let flashSeq = 0;
  const flashTimers = new Set<ReturnType<typeof setTimeout>>();

  // ==================== Stage Wrapper + Overlay DOM ====================
  hostEl.innerHTML = '';
  const stageEl = document.createElement('div');
  stageEl.className = 'rc-ww-stage';
  const editorMountEl = document.createElement('div');
  editorMountEl.className = 'rc-ww-editor-mount';
  stageEl.appendChild(editorMountEl);

  // Remote collaborator active-block frames (rendered behind local outline so both coexist cleanly)
  const peerLayerEl = document.createElement('div');
  peerLayerEl.className = 'rc-ww-peer-layer';
  peerLayerEl.setAttribute('aria-hidden', 'true');
  stageEl.appendChild(peerLayerEl);
  const peerOutlineEls = new Map<string, HTMLElement>();
  let peerSyncRafId = 0;

  // Block outline + desktop left gutter + mobile floating pill
  const outlineEl = document.createElement('div');
  outlineEl.className = 'rc-ww-outline hidden';
  const badgeEl = document.createElement('span');
  badgeEl.className = 'rc-ww-badge';
  outlineEl.appendChild(badgeEl);
  stageEl.appendChild(outlineEl);

  const gutterEl = document.createElement('div');
  gutterEl.className = 'rc-ww-gutter hidden';
  gutterEl.innerHTML = `
    <div class="rc-ww-gutter-row">
      <button type="button" class="rc-ww-gbtn" data-ww-act="add" title="插入块 (/)">
        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M8 3.2v9.6M3.2 8h9.6"/></svg>
      </button>
      <button type="button" class="rc-ww-gbtn" data-ww-act="menu" title="块操作">
        <svg viewBox="0 0 16 16" fill="currentColor"><circle cx="5.5" cy="4" r="1.15"/><circle cx="10.5" cy="4" r="1.15"/><circle cx="5.5" cy="8" r="1.15"/><circle cx="10.5" cy="8" r="1.15"/><circle cx="5.5" cy="12" r="1.15"/><circle cx="10.5" cy="12" r="1.15"/></svg>
      </button>
    </div>
    <button type="button" class="rc-ww-gbtn is-del" data-ww-act="delete" title="删除块">
      <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round"><path d="M2.75 4.25h10.5M6 4.25V3a.75.75 0 0 1 .75-.75h2.5A.75.75 0 0 1 10 3v1.25"/><path d="M4.2 4.25 4.7 12.6a1.25 1.25 0 0 0 1.25 1.15h4.1a1.25 1.25 0 0 0 1.25-1.15l.5-8.35"/></svg>
    </button>
  `;
  stageEl.appendChild(gutterEl);

  const mobileBarEl = document.createElement('div');
  mobileBarEl.className = 'rc-ww-mobile-bar hidden';
  mobileBarEl.innerHTML = `
    <button type="button" class="rc-ww-mb-badge" data-ww-act="menu" title="转换块类型"></button>
    <span class="rc-ww-mb-sep"></span>
    <button type="button" class="rc-ww-mb-btn" data-ww-act="add" title="插入块" aria-label="插入块">
      <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M8 3.2v9.6M3.2 8h9.6"/></svg>
    </button>
    <button type="button" class="rc-ww-mb-btn is-del" data-ww-act="delete" title="删除块" aria-label="删除块">
      <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M2.75 4.25h10.5M6 4.25V3a.75.75 0 0 1 .75-.75h2.5A.75.75 0 0 1 10 3v1.25"/><path d="M4.2 4.25 4.7 12.6a1.25 1.25 0 0 0 1.25 1.15h4.1a1.25 1.25 0 0 0 1.25-1.15l.5-8.35"/></svg>
    </button>
  `;
  stageEl.appendChild(mobileBarEl);

  const trailingHintEl = document.createElement('div');
  trailingHintEl.className = 'rc-ww-trailing-hint hidden';
  trailingHintEl.textContent = '点击此处继续输入…';
  stageEl.appendChild(trailingHintEl);

  hostEl.appendChild(stageEl);

  // Floating glass popovers mounted on document.body so they never clip inside scroll containers
  const slashMenuEl = document.createElement('div');
  slashMenuEl.className = 'rc-ww-glass-menu rc-ww-slash-menu hidden';
  slashMenuEl.setAttribute('role', 'listbox');
  document.body.appendChild(slashMenuEl);

  const blockMenuEl = document.createElement('div');
  blockMenuEl.className = 'rc-ww-glass-menu rc-ww-block-menu hidden';
  blockMenuEl.setAttribute('role', 'menu');
  document.body.appendChild(blockMenuEl);

  const confirmEl = document.createElement('div');
  confirmEl.className = 'rc-ww-confirm hidden';
  confirmEl.setAttribute('role', 'dialog');
  confirmEl.innerHTML = `
    <div class="rc-ww-cf-body">
      <span class="rc-ww-cf-icon">
        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round"><path d="M2.75 4.25h10.5M6 4.25V3a.75.75 0 0 1 .75-.75h2.5A.75.75 0 0 1 10 3v1.25"/><path d="M4.2 4.25 4.7 12.6a1.25 1.25 0 0 0 1.25 1.15h4.1a1.25 1.25 0 0 0 1.25-1.15l.5-8.35"/></svg>
      </span>
      <div class="rc-ww-cf-text">
        <div class="rc-ww-cf-title"></div>
        <div class="rc-ww-cf-msg">删除后可通过撤销恢复</div>
      </div>
    </div>
    <div class="rc-ww-cf-acts">
      <button type="button" class="rc-ww-cf-btn is-cancel">取消</button>
      <button type="button" class="rc-ww-cf-btn is-danger">删除</button>
    </div>
  `;
  document.body.appendChild(confirmEl);

  // ==================== Interactive Inspector & Slash State ====================
  let activeBlock: HoveredBlockInfo | null = null;
  let lastSqCornerKey = '';
  const sqCornerPluginKey = new PluginKey<DecorationSet>('rcSqCorner');
  const mbBadgeEl = mobileBarEl.querySelector('.rc-ww-mb-badge') as HTMLElement | null;
  const badgeWidthCache = new Map<string, number>();
  const flushRadiusCache = new Map<string, string>();
  const prefersReducedMotion = () =>
    typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);
  let outlineAnim: Animation | null = null;
  let barAnim: Animation | null = null;
  let lastLayoutSig = '';
  let lastOutlineW = '';
  let lastOutlineH = '';
  let lastOutlineRad = '';
  let lastOutlineTone = '';
  let lastMobileBadgeText = '';
  let lastMobileTone = '';
  let prevOverlayState = {
    visible: false,
    blockKey: '',
    x: 0,
    y: 0,
    barX: 0,
    barY: 0,
  };
  const resolveBlockFromSelection = (ed: Editor) => resolveBlockAtPos(ed);
  let imageSelectionPinned = false;
  let ephemeralTrailingActive = false;
  let trailingRevealTimer: ReturnType<typeof setTimeout> | null = null;
  let lastFormatState: WebWysiwygFormatState | null = null;
  let isGutterHovered = false;
  let hoverRafId = 0;
  let overlaySyncRafId = 0;
  let lastPointerX = 0;
  let lastPointerY = 0;

  let slashOpen = false;
  let slashTriggerFrom = -1;
  let slashOpenedByButton = false;
  let slashInsertAfterBlock: HoveredBlockInfo | null = null;
  let slashFiltered: SlashItem[] = [];
  let slashSelectedIdx = 0;

  let blockMenuOpen = false;
  let blockMenuTarget: HoveredBlockInfo | null = null;

  let confirmOpen = false;
  let confirmTarget: HoveredBlockInfo | null = null;

  const clearFlashTimers = () => {
    for (const t of flashTimers) clearTimeout(t);
    flashTimers.clear();
  };

  const getFormatState = (): WebWysiwygFormatState => {
    const $from = editor.state.selection.$from;
    const headingLevel = $from.parent.type.name === 'heading' ? (Number($from.parent.attrs?.['level']) || 1) : 0;
    return {
      bold: editor.isActive('bold'),
      italic: editor.isActive('italic'),
      strike: editor.isActive('strike'),
      code: editor.isActive('code'),
      headingLevel,
      bulletList: editor.isActive('bulletList'),
      orderedList: editor.isActive('orderedList'),
      taskList: editor.isActive('taskList'),
      blockquote: editor.isActive('blockquote'),
      codeBlock: editor.isActive('codeBlock'),
      inTable: editor.isActive('table'),
    };
  };

  const emitFormatState = () => {
    try {
      const next = getFormatState();
      if (
        lastFormatState &&
        lastFormatState.bold === next.bold &&
        lastFormatState.italic === next.italic &&
        lastFormatState.strike === next.strike &&
        lastFormatState.code === next.code &&
        lastFormatState.headingLevel === next.headingLevel &&
        lastFormatState.bulletList === next.bulletList &&
        lastFormatState.orderedList === next.orderedList &&
        lastFormatState.taskList === next.taskList &&
        lastFormatState.blockquote === next.blockquote &&
        lastFormatState.codeBlock === next.codeBlock &&
        lastFormatState.inTable === next.inTable
      ) {
        return;
      }
      lastFormatState = next;
      opts.onFormatStateChange?.(next);
    } catch {}
  };

  const getOrBuildMap = (overrideMd?: string): MdPmOffsetMap => {
    const doc = editor.state.doc;
    const md =
      overrideMd !== undefined
        ? overrideMd
        : dirty
          ? pmJsonToMarkdown(editor.getJSON() as PmJsonNode)
          : loadedMarkdown;
    if (cachedMap && cachedMap.doc === doc && cachedMap.md === md) {
      return cachedMap.map;
    }
    const map = buildMdPmOffsetMap(doc, md);
    cachedMap = { doc, md, map };
    return map;
  };

  const scheduleMarkdownEmit = () => {
    if (emitTimer) clearTimeout(emitTimer);
    emitTimer = setTimeout(() => {
      emitTimer = null;
      if (!dirty || isComposing || editor.isDestroyed) return;
      const md = pmJsonToMarkdown(editor.getJSON() as PmJsonNode);
      lastEmittedMarkdown = md;
      loadedMarkdown = md;
      latestCollabMarkdown = md;
      dirty = false;
      opts.onChange?.(md);
    }, 120);
  };

  const scheduleCursorEmit = (status: 'typing' | 'viewing') => {
    if (hydrating || editor.isDestroyed) return;
    if (opts.shouldEmitCursor && !opts.shouldEmitCursor()) return;
    if (cursorTimer) clearTimeout(cursorTimer);
    cursorTimer = setTimeout(() => {
      cursorTimer = null;
      if (hydrating || isComposing || editor.isDestroyed) return;
      if (opts.shouldEmitCursor && !opts.shouldEmitCursor()) return;
      const sel = editor.state.selection;
      const map = getOrBuildMap();
      const headOffset = pmPosToMdOffset(map, sel.head);
      const anchorOffset = pmPosToMdOffset(map, sel.anchor);
      opts.onCursorChange?.({ headOffset, anchorOffset, status });
    }, status === 'typing' ? 40 : 75);
  };

  const schedulePeerOverlaySync = () => {
    if (peerSyncRafId || editor.isDestroyed) return;
    peerSyncRafId = requestAnimationFrame(() => {
      peerSyncRafId = 0;
      if (editor.isDestroyed) return;
      renderPeerBlockOverlays();
    });
  };

  const dispatchPeers = (peers: WysiwygPeerCursor[], md: string) => {
    if (editor.isDestroyed) return;
    try {
      editor.view.dispatch(
        editor.view.state.tr.setMeta(WYSIWYG_COLLAB_KEY, {
          peers,
          markdown: md,
        }),
      );
    } catch {}
    schedulePeerOverlaySync();
  };

  const flashInserts = (ranges: Array<{ from: number; to: number }>) => {
    if (editor.isDestroyed || ranges.length === 0) return;
    const entries = ranges.map((r) => ({ id: `wfl-${++flashSeq}`, from: r.from, to: r.to }));
    const ids = entries.map((e) => e.id);
    try {
      editor.view.dispatch(editor.view.state.tr.setMeta(WYSIWYG_COLLAB_KEY, { addFlashes: entries }));
    } catch {
      return;
    }
    const tFade = setTimeout(() => {
      flashTimers.delete(tFade);
      if (editor.isDestroyed) return;
      try {
        editor.view.dispatch(editor.view.state.tr.setMeta(WYSIWYG_COLLAB_KEY, { fadeFlashIds: ids }));
      } catch {}
    }, 1900);
    const tClear = setTimeout(() => {
      flashTimers.delete(tClear);
      if (editor.isDestroyed) return;
      try {
        editor.view.dispatch(editor.view.state.tr.setMeta(WYSIWYG_COLLAB_KEY, { removeFlashIds: ids }));
      } catch {}
    }, 2800);
    flashTimers.add(tFade);
    flashTimers.add(tClear);
  };

  // ==================== Slash Command Catalog ====================
  const allSlashItems: SlashItem[] = [
    {
      id: 'h1', label: '标题 1', shortcut: '#', keywords: 'h1 heading 标题 一级',
      iconSvg: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><path d="M2.5 3.5v9M8 3.5v9M2.5 8H8M11.5 5.5l1.5-1.5v8.5"/></svg>',
      run: () => editor.chain().focus().toggleHeading({ level: 1 }).run(),
    },
    {
      id: 'h2', label: '标题 2', shortcut: '##', keywords: 'h2 heading 标题 二级',
      iconSvg: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><path d="M2 3.5v9M7 3.5v9M2 8h5M10 6.2a1.8 1.8 0 0 1 3.6 0c0 1.4-2 2.4-3.6 4.8h3.8"/></svg>',
      run: () => editor.chain().focus().toggleHeading({ level: 2 }).run(),
    },
    {
      id: 'h3', label: '标题 3', shortcut: '###', keywords: 'h3 heading 标题 三级',
      iconSvg: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><path d="M2 3.5v9M7 3.5v9M2 8h5M10.2 5.2h3.2l-1.7 2.4a1.8 1.8 0 1 1-1.5 3.1"/></svg>',
      run: () => editor.chain().focus().toggleHeading({ level: 3 }).run(),
    },
    {
      id: 'image', label: '插入图片', shortcut: '图', keywords: 'image img picture photo 图片 插图',
      iconSvg: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><rect x="2.2" y="3" width="11.6" height="10" rx="2"/><circle cx="5.8" cy="6.4" r="1"/><path d="m13.8 10.6-3-2.9-3.9 3.8-1.6-1.5-3.1 3"/></svg>',
      run: () => { opts.onRequestImageUpload?.(); },
    },
    {
      id: 'todo', label: '待办清单', shortcut: '[ ]', keywords: 'todo task check checkbox 待办 任务 清单',
      iconSvg: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="2.5" width="11" height="11" rx="2.5"/><path d="m5.6 8.2 1.7 1.7 3.2-3.4"/></svg>',
      run: () => editor.chain().focus().toggleTaskList().run(),
    },
    {
      id: 'bullet', label: '无序列表', shortcut: '-', keywords: 'bullet ul list 无序 列表',
      iconSvg: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><path d="M6.2 4.5h7.3M6.2 8h7.3M6.2 11.5h7.3"/><circle cx="3.2" cy="4.5" r=".9" fill="currentColor" stroke="none"/><circle cx="3.2" cy="8" r=".9" fill="currentColor" stroke="none"/><circle cx="3.2" cy="11.5" r=".9" fill="currentColor" stroke="none"/></svg>',
      run: () => editor.chain().focus().toggleBulletList().run(),
    },
    {
      id: 'ordered', label: '有序列表', shortcut: '1.', keywords: 'ordered ol number list 有序 编号 列表',
      iconSvg: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><path d="M6.5 4.5h7M6.5 8h7M6.5 11.5h7M2.8 4.2l.8-.7v3M2.5 10.4c0-.6.5-1 1.1-1s1 .4 1 .9c0 .7-1.1 1.2-2.1 2.2h2.2"/></svg>',
      run: () => editor.chain().focus().toggleOrderedList().run(),
    },
    {
      id: 'table', label: '表格 (3×3)', shortcut: 'tbl', keywords: 'table grid 表格',
      iconSvg: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.35"><rect x="2.2" y="2.8" width="11.6" height="10.4" rx="1.8"/><path d="M2.2 6.4h11.6M2.2 9.8h11.6M6.2 2.8v10.4M10 2.8v10.4"/></svg>',
      run: () => editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(),
    },
    {
      id: 'code', label: '代码块', shortcut: '```', keywords: 'code pre fence 代码块 代码',
      iconSvg: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round"><path d="M5.4 4.8 2.2 8l3.2 3.2M10.6 4.8 13.8 8l-3.2 3.2M8.9 3.5l-1.8 9"/></svg>',
      run: () => editor.chain().focus().toggleCodeBlock().run(),
    },
    {
      id: 'quote', label: '引用块', shortcut: '>', keywords: 'quote blockquote 引用',
      iconSvg: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><path d="M3 3.5v9M6.5 5.5h6.5M6.5 8.5h5.5M6.5 11.5h4"/></svg>',
      run: () => editor.chain().focus().toggleBlockquote().run(),
    },
    {
      id: 'hr', label: '分割线', shortcut: '---', keywords: 'hr divider line 分割线 横线',
      iconSvg: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><path d="M2 8h12"/></svg>',
      run: () => editor.chain().focus().setHorizontalRule().run(),
    },
  ];

  // ==================== Floating Glass Popover Positioning Helper ====================
  const toElement = (t: EventTarget | null): HTMLElement | null => {
    if (t instanceof HTMLElement) return t;
    if (t instanceof Node && t.parentElement) return t.parentElement;
    return null;
  };
  const clampPopoverPos = (anchorX: number, anchorY: number, menuW: number, menuH: number, anchorTop?: number) => {
    const vv = window.visualViewport;
    const vw = vv ? vv.width : window.innerWidth;
    const vh = vv ? vv.height : window.innerHeight;
    const vTop = vv ? vv.offsetTop : 0;
    const vLeft = vv ? vv.offsetLeft : 0;
    const pad = 10;
    const maxY = vTop + vh - menuH - pad - (document.documentElement.classList.contains('is-kbd-open') ? 48 : 0);
    let left = Math.max(vLeft + pad, Math.min(vLeft + vw - menuW - pad, Math.round(anchorX)));
    let top = Math.round(anchorY + 6);
    if (top > maxY) {
      const flipRef = typeof anchorTop === 'number' ? anchorTop : anchorY;
      top = Math.max(vTop + pad, Math.round(flipRef - menuH - 8));
    }
    return { left, top };
  };

  // ==================== Slash Menu Render & Control ====================
  const closeSlashMenu = () => {
    if (!slashOpen) return;
    slashOpen = false;
    slashOpenedByButton = false;
    slashTriggerFrom = -1;
    slashInsertAfterBlock = null;
    slashMenuEl.classList.add('hidden');
  };

  const executeSlashItem = (item: SlashItem) => {
    const insertAfter = slashInsertAfterBlock;
    const trigFrom = slashTriggerFrom;
    closeSlashMenu();
    if (editor.isDestroyed) return;
    if (insertAfter) {
      insertBlockAfter(editor, insertAfter);
    } else if (trigFrom >= 0) {
      const to = editor.state.selection.from;
      if (to >= trigFrom) {
        editor.chain().focus().deleteRange({ from: trigFrom, to }).run();
      }
    }
    item.run();
    scheduleOverlaySync();
  };

  const renderSlashMenu = (anchorX: number, anchorY: number) => {
    if (!slashFiltered.length) {
      closeSlashMenu();
      return;
    }
    slashSelectedIdx = Math.max(0, Math.min(slashSelectedIdx, slashFiltered.length - 1));
    slashMenuEl.innerHTML = slashFiltered
      .map(
        (it, idx) => `
          <button type="button" class="rc-ww-gm-item${idx === slashSelectedIdx ? ' is-active' : ''}" data-slash-idx="${idx}">
            <span class="rc-ww-gm-ico">${it.iconSvg}</span>
            <span class="rc-ww-gm-lbl">${it.label}</span>
            <span class="rc-ww-gm-sc">${it.shortcut}</span>
          </button>`,
      )
      .join('');
    slashMenuEl.classList.remove('hidden');
    const mr = slashMenuEl.getBoundingClientRect();
    const pos = clampPopoverPos(anchorX, anchorY, Math.ceil(mr.width) || 216, Math.ceil(mr.height) || 260);
    slashMenuEl.style.left = `${pos.left}px`;
    slashMenuEl.style.top = `${pos.top}px`;
    const activeBtn = slashMenuEl.querySelector('.rc-ww-gm-item.is-active') as HTMLElement | null;
    activeBtn?.scrollIntoView({ block: 'nearest' });
  };

  const getCaretAnchorCoords = (): { x: number; y: number } => {
    try {
      const c = editor.view.coordsAtPos(editor.state.selection.from);
      return { x: c.left, y: c.bottom };
    } catch {
      const r = hostEl.getBoundingClientRect();
      return { x: r.left + 20, y: r.top + 48 };
    }
  };

  const updateSlashMenuFromSelection = () => {
    if (editor.isDestroyed || !editor.isFocused || isComposing) {
      if (!slashOpenedByButton) closeSlashMenu();
      return;
    }
    const { from, empty } = editor.state.selection;
    if (!empty || editor.isActive('codeBlock')) {
      if (!slashOpenedByButton) closeSlashMenu();
      return;
    }
    const $from = editor.state.doc.resolve(from);
    const before = $from.parent.textBetween(0, $from.parentOffset, '\n', '\0');
    const match = before.match(/(?:^|\s)[/、]([^\s/、]{0,20})$/);
    if (!match) {
      if (slashOpenedByButton && slashOpen && $from.parent.content.size === 0) return;
      closeSlashMenu();
      return;
    }
    const q = (match[1] || '').toLowerCase();
    const slashOffInParent = before.length - match[1].length - 1;
    slashTriggerFrom = from - ($from.parentOffset - slashOffInParent);
    slashOpenedByButton = false;
    slashInsertAfterBlock = null;
    slashFiltered = q
      ? allSlashItems.filter(
          (it) =>
            it.label.toLowerCase().includes(q) ||
            it.keywords.toLowerCase().includes(q) ||
            it.id.includes(q),
        )
      : allSlashItems;
    if (slashFiltered.length === 0) {
      closeSlashMenu();
      return;
    }
    slashOpen = true;
    const { x, y } = getCaretAnchorCoords();
    renderSlashMenu(x, y);
  };

  const openSlashMenuAt = (anchorX: number, anchorY: number, insertAfter: HoveredBlockInfo | null) => {
    closeBlockMenu();
    closeConfirm();
    slashOpen = true;
    slashOpenedByButton = true;
    slashTriggerFrom = -1;
    slashInsertAfterBlock = insertAfter;
    slashFiltered = allSlashItems;
    slashSelectedIdx = 0;
    renderSlashMenu(anchorX, anchorY);
  };

  // ==================== Block Actions Menu & Delete Confirm ====================
  const closeBlockMenu = () => {
    if (!blockMenuOpen) return;
    blockMenuOpen = false;
    blockMenuTarget = null;
    blockMenuEl.classList.add('hidden');
  };

  const closeConfirm = () => {
    if (!confirmOpen) return;
    confirmOpen = false;
    confirmTarget = null;
    confirmEl.classList.add('hidden');
  };

  const openConfirmForBlock = (blk: HoveredBlockInfo, anchorRect: DOMRect) => {
    closeSlashMenu();
    closeBlockMenu();
    confirmTarget = blk;
    confirmOpen = true;
    const titleNode = confirmEl.querySelector('.rc-ww-cf-title');
    if (titleNode) titleNode.textContent = getBlockDeleteConfirmTitle(blk.node, blk.badge);
    confirmEl.classList.remove('hidden');
    const cr = confirmEl.getBoundingClientRect();
    const cw = Math.ceil(cr.width) || 220;
    const ch = Math.ceil(cr.height) || 96;
    const pos = clampPopoverPos(anchorRect.left, anchorRect.bottom, cw, ch, anchorRect.top);
    confirmEl.style.left = `${pos.left}px`;
    confirmEl.style.top = `${pos.top}px`;
  };

  const handleDeleteBlock = (blk: HoveredBlockInfo, triggerBtn: HTMLElement) => {
    if (isBlockNodeEmpty(blk.node)) {
      deleteBlockAtomically(editor.view, blk);
      clearActiveBlock();
      scheduleOverlaySync();
      return;
    }
    openConfirmForBlock(blk, triggerBtn.getBoundingClientRect());
  };

  const openBlockActionsMenu = (blk: HoveredBlockInfo, triggerBtn: HTMLElement) => {
    closeSlashMenu();
    closeConfirm();
    blockMenuTarget = blk;
    blockMenuOpen = true;
    const turnItems: Array<{ kind: TurnIntoKind; label: string }> = [
      { kind: 'p', label: '正文段落' },
      { kind: 'h1', label: '标题 1' },
      { kind: 'h2', label: '标题 2' },
      { kind: 'h3', label: '标题 3' },
      { kind: 'bullet', label: '无序列表' },
      { kind: 'ordered', label: '有序列表' },
      { kind: 'todo', label: '待办清单' },
      { kind: 'quote', label: '引用块' },
      { kind: 'code', label: '代码块' },
    ];
    let html = '';
    if (blk.canTurnInto) {
      html += `<div class="rc-ww-gm-sec">转换为</div>`;
      html += turnItems
        .map((t) => `<button type="button" class="rc-ww-gm-item" data-bm-turn="${t.kind}"><span class="rc-ww-gm-lbl">${t.label}</span></button>`)
        .join('');
      html += `<div class="rc-ww-gm-div"></div>`;
    }
    html += `
      <button type="button" class="rc-ww-gm-item" data-bm-act="up"><span class="rc-ww-gm-lbl">上移一层</span></button>
      <button type="button" class="rc-ww-gm-item" data-bm-act="down"><span class="rc-ww-gm-lbl">下移一层</span></button>
      <button type="button" class="rc-ww-gm-item" data-bm-act="dup"><span class="rc-ww-gm-lbl">复制当前块</span></button>
      <div class="rc-ww-gm-div"></div>
      <button type="button" class="rc-ww-gm-item is-danger" data-bm-act="del"><span class="rc-ww-gm-lbl">删除当前块</span></button>
    `;
    blockMenuEl.innerHTML = html;
    blockMenuEl.classList.remove('hidden');
    const br = triggerBtn.getBoundingClientRect();
    const mr = blockMenuEl.getBoundingClientRect();
    const pos = clampPopoverPos(br.left, br.bottom, Math.ceil(mr.width) || 184, Math.ceil(mr.height) || 260, br.top);
    blockMenuEl.style.left = `${pos.left}px`;
    blockMenuEl.style.top = `${pos.top}px`;
  };

  // ==================== Block Outline + Gutter / Mobile Pill Sync ====================
  const syncSquaredCornerDeco = (spec: { pos: number; size: number; cls: string } | null) => {
    const nextKey = spec ? `${spec.pos}:${spec.size}:${spec.cls}` : '';
    if (nextKey === lastSqCornerKey) return;
    lastSqCornerKey = nextKey;
    if (!editor || editor.isDestroyed) return;
    try {
      const tr = editor.state.tr.setMeta(sqCornerPluginKey, spec).setMeta('addToHistory', false);
      editor.view.dispatch(tr);
    } catch {
      // ignore if view is mid-teardown
    }
  };
  const squareFlushRadius = (radiusStr: string, corners: Array<'tl' | 'tr' | 'br' | 'bl'>): string => {
    const parts = (radiusStr || '0').trim().split(/\s+/);
    let tl = parts[0] || '0';
    let tr = parts[1] ?? tl;
    let br = parts[2] ?? tl;
    let bl = parts[3] ?? tr;
    for (const c of corners) {
      if (c === 'tl') tl = '0';
      else if (c === 'tr') tr = '0';
      else if (c === 'br') br = '0';
      else if (c === 'bl') bl = '0';
    }
    return `${tl} ${tr} ${br} ${bl}`;
  };
  const cancelOverlayAnims = () => {
    if (outlineAnim) {
      try { outlineAnim.cancel(); } catch {}
      outlineAnim = null;
    }
    if (barAnim) {
      try { barAnim.cancel(); } catch {}
      barAnim = null;
    }
  };
  const clearActiveBlock = () => {
    activeBlock = null;
    imageSelectionPinned = false;
    lastLayoutSig = '';
    prevOverlayState.visible = false;
    prevOverlayState.blockKey = '';
    cancelOverlayAnims();
    syncSquaredCornerDeco(null);
    outlineEl.classList.add('hidden');
    gutterEl.classList.add('hidden');
    mobileBarEl.classList.add('hidden');
  };

  const renderActiveBlockOverlay = () => {
    if (!activeBlock || editor.isDestroyed) {
      clearActiveBlock();
      return;
    }

    // Re-bind live DOM if ProseMirror recreated the node on mutation
    if (!activeBlock.dom.isConnected) {
      const safePos = Math.min(activeBlock.pos, Math.max(0, editor.state.doc.content.size - 1));
      const liveDom = resolveBlockWrapperDom(editor.view, safePos);
      if (!liveDom || !liveDom.isConnected) {
        clearActiveBlock();
        return;
      }
      activeBlock = { ...activeBlock, dom: liveDom };
    }

    // ==================== PHASE 1: PURE DOM READS (ZERO WRITES -> ZERO LAYOUT THRASHING) ====================
    const stageRect = stageEl.getBoundingClientRect();
    const hostRect = hostEl.getBoundingClientRect();
    const hostVisibleRight = hostRect.left + (hostEl.clientWidth || hostRect.width);
    const minLeftInStage = hostRect.left - stageRect.left + 2;
    const maxRightInStage = hostVisibleRight - stageRect.left - 2;
    // Exact top clip boundary of hostEl's scroll content box in stage coordinates (never clips top 2px border!)
    const minTopInStage = (hostRect.top - stageRect.top) - hostEl.scrollTop + 2;

    // For tables, hug the visible .tableWrapper border box (never the overflowing inner <table> or 1px inset)
    const flushTargetDom = activeBlock.nodeType === 'table'
      ? ((activeBlock.dom.closest('.tableWrapper') as HTMLElement | null) || activeBlock.dom)
      : activeBlock.dom;
    let vis = activeBlock.nodeType === 'table' && flushTargetDom.classList.contains('tableWrapper')
      ? (() => {
          const wr = flushTargetDom.getBoundingClientRect();
          return { top: wr.top, left: wr.left, right: wr.right, bottom: wr.bottom };
        })()
      : getBlockVisualRect(activeBlock);
    if (vis.right <= vis.left || vis.bottom <= vis.top) {
      clearActiveBlock();
      return;
    }

    const mobileMode = isMobileLayout();
    const isFlush = activeBlock.flushFrame;
    const isQuoteFlush = isFlush && activeBlock.nodeType === 'blockquote';
    let padLeft = 0;
    let padRight = 0;
    let padTop = 0;
    let padBottom = 0;
    if (!isFlush) {
      padLeft = mobileMode ? 10 : 14;
      if (activeBlock.nodeType === 'listItem') {
        padLeft = mobileMode
          ? (activeBlock.parentType === 'orderedList' ? 44 : 24)
          : (activeBlock.parentType === 'orderedList' ? 44 : 30);
      } else if (activeBlock.nodeType === 'taskItem') {
        padLeft = mobileMode ? 10 : 12;
      }
      padRight = mobileMode ? 10 : 14;
      padTop = activeBlock.nodeType === 'horizontalRule' ? 10 : 6;
      padBottom = activeBlock.nodeType === 'horizontalRule' ? 10 : 6;
    }

    // Cache flush base border-radius per nodeType before any DOM write so we never force style recalc repeatedly
    let baseRadius = activeBlock.frameRadius;
    if (isFlush) {
      const radKey = `${activeBlock.nodeType}:${activeBlock.badge}`;
      const cachedRad = flushRadiusCache.get(radKey);
      if (cachedRad) {
        baseRadius = cachedRad;
      } else if (flushTargetDom) {
        const cr = getComputedStyle(flushTargetDom).borderRadius;
        if (cr && cr !== '0px') {
          baseRadius = cr;
          flushRadiusCache.set(radKey, cr);
        }
      }
    }

    const r2 = (v: number) => Math.round(v * 100) / 100;
    const rawTop = isFlush ? (vis.top - stageRect.top) : Math.round(vis.top - stageRect.top - padTop);
    const rawBottom = isFlush ? (vis.bottom - stageRect.top) : Math.round(vis.bottom - stageRect.top + padBottom);
    const top = r2(Math.max(minTopInStage, rawTop));
    const rawLeft = isFlush
      ? (vis.left - stageRect.left - (isQuoteFlush ? 0.5 : 0))
      : Math.round(vis.left - stageRect.left - padLeft);
    const rawRight = isFlush
      ? (vis.right - stageRect.left)
      : Math.round(vis.right - stageRect.left + padRight);
    const left = r2(Math.max(minLeftInStage, rawLeft));
    const right = r2(Math.min(maxRightInStage, rawRight));
    const width = r2(Math.max(12, right - left));
    const height = r2(Math.max(12, rawBottom - top));

    const barH = 22;
    const attachBottom = mobileMode && (top - minTopInStage) < barH;
    const desktopBadgeBottom = !mobileMode && !isFlush && (top - minTopInStage) < 19;

    // Resolve mobileBar width from O(1) cache (only measures once per unique badge label -> zero forced reflow!)
    let barW = 104;
    if (mobileMode) {
      const cachedW = badgeWidthCache.get(activeBlock.badge);
      if (cachedW) {
        barW = cachedW;
      } else {
        if (mbBadgeEl && lastMobileBadgeText !== activeBlock.badge) {
          mbBadgeEl.textContent = activeBlock.badge;
          lastMobileBadgeText = activeBlock.badge;
        }
        mobileBarEl.classList.remove('hidden');
        const measured = r2(mobileBarEl.getBoundingClientRect().width);
        if (measured > 40) {
          barW = measured;
          badgeWidthCache.set(activeBlock.badge, measured);
        }
      }
    }
    const barLeftAnchored = mobileMode && width < barW;
    const desiredBarLeft = barLeftAnchored ? left : (left + width - barW);
    const maxBarLeft = Math.max(minLeftInStage, maxRightInStage - barW);
    const barX = Math.round(Math.min(maxBarLeft, Math.max(minLeftInStage, desiredBarLeft)));
    const barY = Math.round(attachBottom ? (top + height) : (top - barH));
    const handleX = Math.max(Math.round(minLeftInStage), Math.round(left - 44));
    const handleY = Math.max(Math.round(minTopInStage), Math.round(vis.top - stageRect.top + (isFlush ? 6 : 2)));

    const blockKey = `${activeBlock.pos}:${activeBlock.nodeType}:${activeBlock.badge}`;
    const layoutSig = `${blockKey}|${left}|${top}|${width}|${height}|${barX}|${barY}|${attachBottom ? 1 : 0}|${isFlush ? 1 : 0}|${mobileMode ? 1 : 0}`;
    if (layoutSig === lastLayoutSig) return;

    // Compute final corner radius & Decoration spec
    let nextOutlineRad = '0';
    let nextSqSpec: { pos: number; size: number; cls: string } | null = null;
    if (isFlush) {
      if (mobileMode) {
        const corners: Array<'tl' | 'tr' | 'br' | 'bl'> = barLeftAnchored
          ? (attachBottom ? ['bl', 'br'] : ['tl', 'tr'])
          : [attachBottom ? 'br' : 'tr'];
        nextOutlineRad = squareFlushRadius(baseRadius, corners);
        nextSqSpec = { pos: activeBlock.pos, size: activeBlock.node.nodeSize, cls: corners.map((c) => `rc-ww-sq-${c}`).join(' ') };
      } else {
        nextOutlineRad = baseRadius;
      }
    }

    // ==================== PHASE 2: PURE GPU-COMPOSITED WRITES (ZERO INTERLEAVED READS) ====================
    const wasVisible = prevOverlayState.visible;
    const blockChanged = !wasVisible || prevOverlayState.blockKey !== blockKey;
    const prevX = prevOverlayState.x;
    const prevY = prevOverlayState.y;

    lastLayoutSig = layoutSig;
    prevOverlayState = { visible: true, blockKey, x: left, y: top, barX, barY };

    cancelOverlayAnims();

    const wPx = `${width}px`;
    const hPx = `${height}px`;
    outlineEl.classList.remove('hidden');
    outlineEl.classList.toggle('is-flush', isFlush);
    if (lastOutlineTone !== activeBlock.tone) {
      outlineEl.setAttribute('data-tone', activeBlock.tone);
      lastOutlineTone = activeBlock.tone;
    }
    outlineEl.style.transform = `translate3d(${left}px, ${top}px, 0)`;
    if (lastOutlineW !== wPx) {
      outlineEl.style.width = wPx;
      lastOutlineW = wPx;
    }
    if (lastOutlineH !== hPx) {
      outlineEl.style.height = hPx;
      lastOutlineH = hPx;
    }
    if (lastOutlineRad !== nextOutlineRad) {
      outlineEl.style.borderRadius = nextOutlineRad;
      lastOutlineRad = nextOutlineRad;
    }

    if (!mobileMode && !isFlush) {
      badgeEl.textContent = activeBlock.badge;
      badgeEl.setAttribute('data-tone', activeBlock.tone);
      badgeEl.classList.toggle('is-bottom', desktopBadgeBottom);
      badgeEl.classList.remove('hidden');
    } else {
      badgeEl.classList.add('hidden');
    }

    if (mobileMode) {
      gutterEl.classList.add('hidden');
      if (mbBadgeEl && lastMobileBadgeText !== activeBlock.badge) {
        mbBadgeEl.textContent = activeBlock.badge;
        lastMobileBadgeText = activeBlock.badge;
      }
      if (lastMobileTone !== activeBlock.tone) {
        mobileBarEl.setAttribute('data-tone', activeBlock.tone);
        lastMobileTone = activeBlock.tone;
      }
      mobileBarEl.classList.remove('hidden');
      mobileBarEl.classList.toggle('is-bottom', attachBottom);
      mobileBarEl.style.transform = `translate3d(${barX}px, ${barY}px, 0)`;
    } else {
      mobileBarEl.classList.add('hidden');
      gutterEl.setAttribute('data-tone', activeBlock.tone);
      gutterEl.classList.remove('hidden');
      gutterEl.style.transform = `translate3d(${handleX}px, ${handleY}px, 0)`;
    }

    // Lockstep GPU-composited WAAPI glide (transform + opacity ONLY -> locked 60/120fps, 0.0px tab seam drift!)
    if (blockChanged && !prefersReducedMotion() && typeof outlineEl.animate === 'function') {
      let dx = 0;
      let dy = 4;
      let startOpacity = 0;
      let duration = 115;
      if (wasVisible) {
        dy = Math.max(-22, Math.min(22, Math.round(prevY - top)));
        dx = Math.max(-14, Math.min(14, Math.round(prevX - left)));
        if (Math.abs(dy) < 1 && Math.abs(dx) < 1) dy = 3;
        startOpacity = 0.78;
        duration = 125;
      }
      const easing = 'cubic-bezier(0.22, 1, 0.36, 1)';
      outlineAnim = outlineEl.animate(
        [
          { transform: `translate3d(${left + dx}px, ${top + dy}px, 0)`, opacity: startOpacity },
          { transform: `translate3d(${left}px, ${top}px, 0)`, opacity: 1 },
        ],
        { duration, easing },
      );
      if (mobileMode) {
        barAnim = mobileBarEl.animate(
          [
            { transform: `translate3d(${barX + dx}px, ${barY + dy}px, 0)`, opacity: startOpacity },
            { transform: `translate3d(${barX}px, ${barY}px, 0)`, opacity: 1 },
          ],
          { duration, easing },
        );
      }
    }

    syncSquaredCornerDeco(nextSqSpec);
  };

  const renderPeerBlockOverlays = () => {
    if (editor.isDestroyed) return;
    if (latestPeers.length === 0) {
      if (peerOutlineEls.size > 0) {
        peerOutlineEls.forEach((el) => el.remove());
        peerOutlineEls.clear();
      }
      return;
    }

    // Phase 1: Pure DOM reads
    const stageRect = stageEl.getBoundingClientRect();
    const hostRect = hostEl.getBoundingClientRect();
    const hostVisibleRight = hostRect.left + (hostEl.clientWidth || hostRect.width);
    const minLeftInStage = hostRect.left - stageRect.left + 2;
    const maxRightInStage = hostVisibleRight - stageRect.left - 2;
    const minTopInStage = (hostRect.top - stageRect.top) - hostEl.scrollTop + 2;
    const mobileMode = isMobileLayout();
    const md = latestCollabMarkdown || loadedMarkdown || '';
    const map = getOrBuildMap(md);
    const r2 = (v: number) => Math.round(v * 100) / 100;

    interface PeerFrameSpec {
      peerId: string;
      color: string;
      typing: boolean;
      isFlush: boolean;
      left: number;
      top: number;
      width: number;
      height: number;
      radius: string;
    }

    const specs: PeerFrameSpec[] = [];
    for (const peer of latestPeers) {
      const pmPos = mdOffsetToPmPos(editor.state.doc, map, peer.headOffset);
      const blk = resolveBlockInfoAtPos(editor.view, pmPos);
      if (!blk || !blk.dom.isConnected) continue;

      const flushTargetDom = blk.nodeType === 'table'
        ? ((blk.dom.closest('.tableWrapper') as HTMLElement | null) || blk.dom)
        : blk.dom;
      const vis = blk.nodeType === 'table' && flushTargetDom.classList.contains('tableWrapper')
        ? (() => {
            const wr = flushTargetDom.getBoundingClientRect();
            return { top: wr.top, left: wr.left, right: wr.right, bottom: wr.bottom };
          })()
        : getBlockVisualRect(blk);
      if (vis.right <= vis.left || vis.bottom <= vis.top) continue;

      const isFlush = blk.flushFrame;
      const isQuoteFlush = isFlush && blk.nodeType === 'blockquote';
      let padLeft = 0;
      let padRight = 0;
      let padTop = 0;
      let padBottom = 0;
      if (!isFlush) {
        padLeft = mobileMode ? 10 : 14;
        if (blk.nodeType === 'listItem') {
          padLeft = mobileMode
            ? (blk.parentType === 'orderedList' ? 44 : 24)
            : (blk.parentType === 'orderedList' ? 44 : 30);
        } else if (blk.nodeType === 'taskItem') {
          padLeft = mobileMode ? 10 : 12;
        }
        padRight = mobileMode ? 10 : 14;
        padTop = blk.nodeType === 'horizontalRule' ? 10 : 6;
        padBottom = blk.nodeType === 'horizontalRule' ? 10 : 6;
      }

      let radius = '6px';
      if (isFlush) {
        const radKey = `${blk.nodeType}:${blk.badge}:${mobileMode ? 'm' : 'd'}`;
        const cachedRad = flushRadiusCache.get(radKey);
        if (cachedRad) {
          radius = cachedRad;
        } else {
          const cr = getComputedStyle(flushTargetDom).borderRadius;
          if (cr && cr !== '0px') {
            radius = cr;
            flushRadiusCache.set(radKey, cr);
          } else {
            radius = blk.frameRadius || '8px';
          }
        }
      }

      const rawTop = isFlush ? (vis.top - stageRect.top) : Math.round(vis.top - stageRect.top - padTop);
      const rawBottom = isFlush ? (vis.bottom - stageRect.top) : Math.round(vis.bottom - stageRect.top + padBottom);
      const top = r2(Math.max(minTopInStage, rawTop));
      const rawLeft = isFlush
        ? (vis.left - stageRect.left - (isQuoteFlush ? 0.5 : 0))
        : Math.round(vis.left - stageRect.left - padLeft);
      const rawRight = isFlush
        ? (vis.right - stageRect.left)
        : Math.round(vis.right - stageRect.left + padRight);
      const left = r2(Math.max(minLeftInStage, rawLeft));
      const right = r2(Math.min(maxRightInStage, rawRight));
      const width = r2(Math.max(12, right - left));
      const height = r2(Math.max(12, rawBottom - top));

      specs.push({
        peerId: peer.peerId,
        color: peer.color || '#34D399',
        typing: peer.status === 'typing',
        isFlush,
        left,
        top,
        width,
        height,
        radius,
      });
    }

    // Phase 2: Pure GPU-composited DOM writes + viewport clamp for peer caret tags
    const seen = new Set<string>();
    for (const sp of specs) {
      seen.add(sp.peerId);
      let el = peerOutlineEls.get(sp.peerId);
      if (!el) {
        el = document.createElement('div');
        el.className = 'rc-ww-peer-outline';
        peerLayerEl.appendChild(el);
        peerOutlineEls.set(sp.peerId, el);
      }
      el.style.setProperty('--rc-peer-color', sp.color);
      el.classList.toggle('is-flush', sp.isFlush);
      el.classList.toggle('is-typing', sp.typing);
      el.style.transform = `translate3d(${sp.left}px, ${sp.top}px, 0)`;
      el.style.width = `${sp.width}px`;
      el.style.height = `${sp.height}px`;
      el.style.borderRadius = sp.radius;
    }
    peerOutlineEls.forEach((el, id) => {
      if (!seen.has(id)) {
        el.remove();
        peerOutlineEls.delete(id);
      }
    });

    clampCollabCaretTags(editor.view.dom, hostEl);
  };

  const scheduleOverlaySync = () => {
    if (overlaySyncRafId || editor.isDestroyed) return;
    overlaySyncRafId = requestAnimationFrame(() => {
      overlaySyncRafId = 0;
      if (editor.isDestroyed) return;
      if (isMobileLayout() && editor.isFocused) {
        activeBlock = resolveBlockFromSelection(editor);
      }
      renderActiveBlockOverlay();
      if (latestPeers.length > 0) {
        renderPeerBlockOverlays();
      }
    });
  };

  // ==================== Popover & Gutter Event Wiring ====================
  const bindNoBlurTap = (el: HTMLElement, onTap: (target: HTMLElement, ev: Event) => void) => {
    el.addEventListener('mousedown', (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
    });
    el.addEventListener('click', (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      const target = toElement(ev.target);
      if (target) onTap(target, ev);
    });
  };

  bindNoBlurTap(slashMenuEl, (target) => {
    const btn = target.closest('[data-slash-idx]') as HTMLElement | null;
    if (!btn) return;
    const idx = Number(btn.getAttribute('data-slash-idx'));
    const item = slashFiltered[idx];
    if (item) executeSlashItem(item);
  });

  bindNoBlurTap(blockMenuEl, (target) => {
    const blk = blockMenuTarget;
    if (!blk) return;
    const turnBtn = target.closest('[data-bm-turn]') as HTMLElement | null;
    if (turnBtn) {
      const kind = turnBtn.getAttribute('data-bm-turn') as TurnIntoKind;
      closeBlockMenu();
      turnBlockInto(editor, blk, kind);
      scheduleOverlaySync();
      return;
    }
    const actBtn = target.closest('[data-bm-act]') as HTMLElement | null;
    if (!actBtn) return;
    const act = actBtn.getAttribute('data-bm-act');
    closeBlockMenu();
    if (act === 'up') {
      moveBlockByStep(editor.view, blk, -1);
      scheduleOverlaySync();
    } else if (act === 'down') {
      moveBlockByStep(editor.view, blk, 1);
      scheduleOverlaySync();
    } else if (act === 'dup') {
      duplicateBlockAtomically(editor.view, blk);
      scheduleOverlaySync();
    } else if (act === 'del') {
      handleDeleteBlock(blk, actBtn);
    }
  });

  bindNoBlurTap(confirmEl, (target) => {
    if (target.closest('.is-cancel')) {
      closeConfirm();
      return;
    }
    if (target.closest('.is-danger')) {
      const blk = confirmTarget;
      closeConfirm();
      if (blk) {
        deleteBlockAtomically(editor.view, blk);
        clearActiveBlock();
        scheduleOverlaySync();
      }
    }
  });

  const handleControlBarTap = (target: HTMLElement) => {
    const btn = target.closest('[data-ww-act]') as HTMLElement | null;
    if (!btn || !activeBlock) return;
    const act = btn.getAttribute('data-ww-act');
    const r = btn.getBoundingClientRect();
    if (act === 'add') {
      openSlashMenuAt(r.left, r.bottom, activeBlock);
    } else if (act === 'menu') {
      openBlockActionsMenu(activeBlock, btn);
    } else if (act === 'delete') {
      handleDeleteBlock(activeBlock, btn);
    }
  };
  bindNoBlurTap(gutterEl, handleControlBarTap);
  bindNoBlurTap(mobileBarEl, handleControlBarTap);

  gutterEl.addEventListener('mouseenter', () => { isGutterHovered = true; });
  gutterEl.addEventListener('mouseleave', () => { isGutterHovered = false; });

  // ==================== TipTap Editor Initialization ====================
  const sqCornerExtension = Extension.create({
    name: 'rcSqCorner',
    addProseMirrorPlugins() {
      return [
        new Plugin<DecorationSet>({
          key: sqCornerPluginKey,
          state: {
            init: () => DecorationSet.empty,
            apply(tr, prev) {
              const meta = tr.getMeta(sqCornerPluginKey) as { pos: number; size: number; cls: string } | null | undefined;
              if (meta !== undefined) {
                if (!meta) return DecorationSet.empty;
                const docSize = tr.doc.content.size;
                if (meta.pos < 0 || meta.pos + meta.size > docSize) return DecorationSet.empty;
                return DecorationSet.create(tr.doc, [
                  Decoration.node(meta.pos, meta.pos + meta.size, { class: meta.cls }),
                ]);
              }
              return tr.docChanged ? prev.map(tr.mapping, tr.doc) : prev;
            },
          },
          props: {
            decorations(state) {
              return sqCornerPluginKey.getState(state) || DecorationSet.empty;
            },
          },
        }),
      ];
    },
  });
  const extensions = [
    ...createRacoonTipTapExtensions({
      placeholder: opts.placeholder || '开始输入内容，或输入 / 唤起块菜单…',
      imageHandlers: {
        resolveImageSync: (src: string) => {
          const url = opts.resolveImageUrlSync?.(src);
          return url ? { url } : null;
        },
        resolveImage: async (src: string, attempt?: number) => {
          if (!opts.resolveImageUrl) return { url: '', failed: true };
          const url = await opts.resolveImageUrl(src, attempt);
          return url ? { url } : { url: '', failed: true };
        },
        onImageClick: (src: string, alt: string, imgEl: HTMLImageElement) => {
          opts.onImageClick?.({ src, alt, url: imgEl?.src || src });
        },
        zoomTrigger: 'button',
        onImageSelect: (pos: number) => {
          if (editor.isDestroyed || pos < 0) return;
          const resolved = resolveBlockAtPos(editor, pos);
          if (!resolved) return;
          if (isMobileLayout()) {
            imageSelectionPinned = true;
            if (editor.isFocused) {
              editor.commands.blur();
            }
          } else {
            try {
              const { state, view } = editor;
              const safePos = Math.max(0, Math.min(pos, state.doc.content.size - 1));
              view.dispatch(state.tr.setSelection(NodeSelection.create(state.doc, safePos)));
              view.focus();
            } catch {}
          }
          activeBlock = resolved;
          renderActiveBlockOverlay();
        },
      },
    }),
    sqCornerExtension,
  ];

  const editor = new Editor({
    element: editorMountEl,
    extensions,
    content: markdownToPmJson(loadedMarkdown),
    editorProps: {
      attributes: {
        class: 'rc-web-pm',
        autocapitalize: 'sentences',
        autocomplete: 'off',
        autocorrect: 'on',
        spellcheck: 'false',
      },
      handleKeyDown: (_view, event) => {
        if (slashOpen) {
          if (event.key === 'ArrowDown') {
            event.preventDefault();
            slashSelectedIdx = (slashSelectedIdx + 1) % Math.max(1, slashFiltered.length);
            const { x, y } = getCaretAnchorCoords();
            renderSlashMenu(x, y);
            return true;
          }
          if (event.key === 'ArrowUp') {
            event.preventDefault();
            slashSelectedIdx = (slashSelectedIdx - 1 + slashFiltered.length) % Math.max(1, slashFiltered.length);
            const { x, y } = getCaretAnchorCoords();
            renderSlashMenu(x, y);
            return true;
          }
          if (event.key === 'Enter') {
            event.preventDefault();
            const item = slashFiltered[slashSelectedIdx];
            if (item) executeSlashItem(item);
            return true;
          }
          if (event.key === 'Escape') {
            event.preventDefault();
            closeSlashMenu();
            return true;
          }
        }
        if (event.key === 'Escape' && (blockMenuOpen || confirmOpen)) {
          event.preventDefault();
          closeBlockMenu();
          closeConfirm();
          return true;
        }
        if (event.key === 'Escape' && ephemeralTrailingActive && isSelectionInTrailingEmptyParagraph(editor)) {
          event.preventDefault();
          ephemeralTrailingActive = false;
          revertEphemeralTrailingParagraphIfEmpty(editor);
          editor.commands.blur();
          syncTrailingHintVisibility();
          return true;
        }
        return false;
      },
      handlePaste: (_view, event) => {
        const items = event.clipboardData?.items;
        if (!items || !opts.onPasteImages) return false;
        const files: File[] = [];
        for (let i = 0; i < items.length; i++) {
          const it = items[i];
          if (it && it.type && it.type.startsWith('image/')) {
            const f = it.getAsFile();
            if (f) files.push(f);
          }
        }
        if (files.length > 0) {
          event.preventDefault();
          opts.onPasteImages(files);
          return true;
        }
        return false;
      },
    },
    onFocus: () => {
      imageSelectionPinned = false;
      syncTrailingHintVisibility();
      emitFormatState();
      if (isMobileLayout()) {
        scheduleOverlaySync();
      }
      opts.onFocus?.();
    },
    onBlur: ({ event }) => {
      const related = event?.relatedTarget as HTMLElement | null;
      const keepForMenu = Boolean(related?.closest('.rc-ww-glass-menu, .rc-ww-mobile-bar, .rc-ww-gutter'));
      if (!keepForMenu) {
        clearTrailingReveal();
        ephemeralTrailingActive = false;
        const trimmed = trimTrailingEmptyParagraphs(editor);
        if (trimmed) {
          const cleanMd = pmJsonToMarkdown(editor.getJSON() as PmJsonNode);
          if (cleanMd === loadedMarkdown && cleanMd === lastEmittedMarkdown) {
            if (emitTimer) {
              clearTimeout(emitTimer);
              emitTimer = null;
            }
            dirty = false;
          } else if (cleanMd !== lastEmittedMarkdown) {
            dirty = true;
            scheduleMarkdownEmit();
          }
        }
      }
      syncTrailingHintVisibility();
      scheduleCursorEmit('viewing');
      setTimeout(() => {
        if (!slashOpen && !blockMenuOpen && !confirmOpen && !imageSelectionPinned && isMobileLayout() && !editor.isFocused) {
          clearActiveBlock();
        }
      }, 120);
      opts.onBlur?.();
    },
    onUpdate: ({ transaction }) => {
      if (hydrating || !transaction.docChanged || transaction.getMeta(WYSIWYG_REMOTE_PATCH_META)) return;
      const ephemeralMeta = transaction.getMeta(EPHEMERAL_TRAILING_PARAGRAPH_META);
      if (ephemeralMeta) {
        if (ephemeralMeta === 'insert') {
          ephemeralTrailingActive = true;
        }
        syncTrailingHintVisibility();
        scheduleOverlaySync();
        return;
      }
      if (ephemeralTrailingActive) {
        ephemeralTrailingActive = false;
      }
      clearTrailingReveal();
      dirty = true;
      cachedMap = null;
      syncTrailingHintVisibility();
      emitFormatState();
      updateSlashMenuFromSelection();
      scheduleOverlaySync();
      if (!isComposing) {
        scheduleMarkdownEmit();
        scheduleCursorEmit('typing');
      }
    },
    onSelectionUpdate: () => {
      if (ephemeralTrailingActive && !isSelectionInTrailingEmptyParagraph(editor)) {
        ephemeralTrailingActive = false;
        revertEphemeralTrailingParagraphIfEmpty(editor);
      }
      if (editor.isFocused) imageSelectionPinned = false;
      syncTrailingHintVisibility();
      emitFormatState();
      updateSlashMenuFromSelection();
      scheduleOverlaySync();
      const inEphemeralTail =
        ephemeralTrailingActive && isSelectionInTrailingEmptyParagraph(editor);
      if (!hydrating && editor.isFocused) {
        opts.onCaretMove?.();
        if (!inEphemeralTail) {
          scheduleCursorEmit('viewing');
        }
      }
    },
  });

  const pmDom = editor.view.dom;
  const onCompStart = () => {
    isComposing = true;
  };
  const onCompEnd = () => {
    isComposing = false;
    updateSlashMenuFromSelection();
    scheduleOverlaySync();
    if (pendingRemoteMarkdown !== null) {
      const queued = pendingRemoteMarkdown;
      pendingRemoteMarkdown = null;
      if (dirty) {
        const localMd = pmJsonToMarkdown(editor.getJSON() as PmJsonNode);
        const merged = threeWayMergeMarkdown(loadedMarkdown, localMd, queued);
        controller.applyRemoteMarkdown(merged);
        dirty = false;
        opts.onChange?.(merged);
        scheduleCursorEmit('typing');
      } else {
        controller.applyRemoteMarkdown(queued);
      }
      return;
    }
    if (dirty) {
      scheduleMarkdownEmit();
      scheduleCursorEmit('typing');
    }
  };
  const onMediaLoad = (ev: Event) => {
    const t = ev.target as HTMLElement | null;
    if (t && t.tagName === 'IMG') scheduleOverlaySync();
  };

  // Desktop hover block detection + non-touch mobile hover preview (strict visual bounds via shared block-inspector.util.ts)
  const isPureTouchViewport = () =>
    isMobileLayout() && ('ontouchstart' in window || navigator.maxTouchPoints > 0);
  const onStageMouseMove = (ev: MouseEvent) => {
    if (isPureTouchViewport() || blockMenuOpen || confirmOpen || isGutterHovered) return;
    if (isMobileLayout() && editor.isFocused) return;
    lastPointerX = ev.clientX;
    lastPointerY = ev.clientY;
    if (hoverRafId) return;
    hoverRafId = requestAnimationFrame(() => {
      hoverRafId = 0;
      if (editor.isDestroyed || isPureTouchViewport() || isGutterHovered || blockMenuOpen || confirmOpen) return;
      if (isMobileLayout() && editor.isFocused) return;
      const hit = resolveHoveredBlock(editor.view, lastPointerX, lastPointerY);
      if (hit) {
        activeBlock = hit;
        renderActiveBlockOverlay();
      } else if (activeBlock) {
        clearActiveBlock();
      }
    });
  };
  const onStageMouseLeave = () => {
    if (isPureTouchViewport() || isGutterHovered || blockMenuOpen || confirmOpen) return;
    if (isMobileLayout() && editor.isFocused) return;
    clearActiveBlock();
  };
  const onHostScroll = () => {
    // outlineEl / peerLayerEl / mobileBarEl / gutterEl live inside stageEl and scroll natively on GPU at 120fps —
    // zero JS overlay work needed during solo scroll! Only dismiss floating popovers and keep peer tags unclamped on top edge.
    if (slashOpen) closeSlashMenu();
    if (blockMenuOpen) closeBlockMenu();
    if (confirmOpen) closeConfirm();
    if (latestPeers.length > 0) schedulePeerOverlaySync();
  };
  const onWinMouseDownOutside = (ev: MouseEvent) => {
    const t = toElement(ev.target);
    if (slashOpen && !t?.closest('.rc-ww-slash-menu, .rc-ww-gutter, .rc-ww-mobile-bar')) {
      closeSlashMenu();
    }
    if (blockMenuOpen && !t?.closest('.rc-ww-block-menu, .rc-ww-gutter, .rc-ww-mobile-bar')) {
      closeBlockMenu();
    }
    if (confirmOpen && !t?.closest('.rc-ww-confirm')) {
      closeConfirm();
    }
    if (
      imageSelectionPinned &&
      !t?.closest('.rc-pm-img-wrap, .rc-ww-mobile-bar, .rc-ww-glass-menu, .rc-ww-confirm, .rc-ww-gutter')
    ) {
      clearActiveBlock();
    }
  };

  const syncTrailingHintVisibility = () => {
    if (editor.isDestroyed) {
      trailingHintEl.classList.add('hidden');
      return;
    }
    const doc = editor.state.doc;
    const isBlankSinglePara =
      doc.childCount === 1 &&
      doc.firstChild?.type.name === 'paragraph' &&
      doc.firstChild.content.size === 0;
    const show = !editor.isFocused && !isBlankSinglePara;
    trailingHintEl.classList.toggle('hidden', !show);
  };

  const clearTrailingReveal = () => {
    if (trailingRevealTimer) {
      clearTimeout(trailingRevealTimer);
      trailingRevealTimer = null;
    }
    pmDom.classList.remove('is-trailing-reveal');
  };

  const triggerTrailingReveal = () => {
    clearTrailingReveal();
    void pmDom.offsetWidth;
    pmDom.classList.add('is-trailing-reveal');
    trailingRevealTimer = setTimeout(() => {
      trailingRevealTimer = null;
      pmDom.classList.remove('is-trailing-reveal');
    }, 520);
  };

  const focusOrCreateTrailingLine = () => {
    if (editor.isDestroyed) return;
    clearActiveBlock();
    const res = focusOrInsertEphemeralTrailingParagraph(editor);
    if (res.focused && res.createdEphemeral) {
      ephemeralTrailingActive = true;
    }
    if (res.focused) {
      triggerTrailingReveal();
    }
    syncTrailingHintVisibility();
  };

  const onTrailingHintMouseDown = (ev: MouseEvent) => {
    ev.preventDefault();
    ev.stopPropagation();
  };
  const onTrailingHintClick = (ev: MouseEvent) => {
    ev.preventDefault();
    ev.stopPropagation();
    focusOrCreateTrailingLine();
  };

  trailingHintEl.addEventListener('mousedown', onTrailingHintMouseDown);
  trailingHintEl.addEventListener('click', onTrailingHintClick);

  pmDom.addEventListener('compositionstart', onCompStart);
  pmDom.addEventListener('compositionend', onCompEnd);
  pmDom.addEventListener('load', onMediaLoad, true);
  stageEl.addEventListener('mousemove', onStageMouseMove, { passive: true });
  stageEl.addEventListener('mouseleave', onStageMouseLeave);
  hostEl.addEventListener('scroll', onHostScroll, { passive: true });
  window.addEventListener('mousedown', onWinMouseDownOutside, true);
  syncTrailingHintVisibility();

  let resizeObs: ResizeObserver | null = null;
  let lastStageW = 0;
  if (typeof ResizeObserver !== 'undefined') {
    resizeObs = new ResizeObserver((entries) => {
      const nextW = entries[0]?.contentRect?.width ?? 0;
      if (nextW && Math.abs(nextW - lastStageW) > 1) {
        lastStageW = nextW;
        badgeWidthCache.clear();
        flushRadiusCache.clear();
      }
      if (activeBlock || latestPeers.length > 0) scheduleOverlaySync();
    });
    resizeObs.observe(stageEl);
  }

  const controller: WebWysiwygController = {
    setMarkdown(nextMd: string) {
      const normalized = String(nextMd ?? '');
      if (emitTimer) {
        clearTimeout(emitTimer);
        emitTimer = null;
      }
      pendingRemoteMarkdown = null;
      cachedMap = null;
      clearFlashTimers();
      closeSlashMenu();
      closeBlockMenu();
      closeConfirm();
      clearActiveBlock();
      hydrating = true;
      try {
        loadedMarkdown = normalized;
        lastEmittedMarkdown = normalized;
        latestCollabMarkdown = normalized;
        dirty = false;
        ephemeralTrailingActive = false;
        editor.commands.setContent(markdownToPmJson(normalized), false);
        editor.view.dispatch(editor.view.state.tr.setMeta(WYSIWYG_COLLAB_KEY, { clearAll: true }));
        if (latestPeers.length > 0) {
          dispatchPeers(latestPeers, normalized);
        } else {
          renderPeerBlockOverlays();
        }
        syncTrailingHintVisibility();
        emitFormatState();
      } finally {
        hydrating = false;
      }
    },

    applyRemoteMarkdown(nextMd: string): boolean {
      const normalized = String(nextMd ?? '');
      if (editor.isDestroyed) return false;
      if (isComposing) {
        pendingRemoteMarkdown = normalized;
        return false;
      }
      if (normalized === loadedMarkdown || (!dirty && normalized === lastEmittedMarkdown)) {
        return false;
      }

      const preserveEphemeralTail =
        ephemeralTrailingActive &&
        editor.isFocused &&
        isSelectionInTrailingEmptyParagraph(editor);

      hydrating = true;
      try {
        if (ephemeralTrailingActive) {
          ephemeralTrailingActive = false;
          trimTrailingEmptyParagraphs(editor);
        }

        let targetMd = normalized;
        let needsPushMerged = false;
        if (dirty) {
          if (emitTimer) {
            clearTimeout(emitTimer);
            emitTimer = null;
          }
          const localMd = pmJsonToMarkdown(editor.getJSON() as PmJsonNode);
          targetMd = threeWayMergeMarkdown(loadedMarkdown, localMd, normalized);
          needsPushMerged = targetMd !== normalized;
        }

        const res = applyRemoteMarkdownPatch(editor.view, targetMd);
        loadedMarkdown = targetMd;
        lastEmittedMarkdown = targetMd;
        latestCollabMarkdown = targetMd;
        dirty = false;
        cachedMap = null;

        if (preserveEphemeralTail && !editor.isDestroyed && editor.isFocused) {
          const restored = focusOrInsertEphemeralTrailingParagraph(editor);
          if (restored.createdEphemeral) {
            ephemeralTrailingActive = true;
          }
        }

        if (res.applied && res.insertedRanges.length > 0) {
          flashInserts(res.insertedRanges);
        }
        if (latestPeers.length > 0) {
          dispatchPeers(latestPeers, targetMd);
        }
        syncTrailingHintVisibility();
        emitFormatState();
        scheduleOverlaySync();
        if (needsPushMerged) {
          const mergedSnapshot = targetMd;
          queueMicrotask(() => {
            if (editor.isDestroyed || isComposing) return;
            const latestMd = dirty ? pmJsonToMarkdown(editor.getJSON() as PmJsonNode) : mergedSnapshot;
            loadedMarkdown = latestMd;
            lastEmittedMarkdown = latestMd;
            latestCollabMarkdown = latestMd;
            dirty = false;
            opts.onChange?.(latestMd);
          });
        }
        return res.applied;
      } finally {
        hydrating = false;
      }
    },

    setCollabPeers(peers: WysiwygPeerCursor[], markdown: string) {
      latestPeers = Array.isArray(peers) ? peers : [];
      latestCollabMarkdown = typeof markdown === 'string' && markdown.length >= 0 ? markdown : loadedMarkdown;
      dispatchPeers(latestPeers, latestCollabMarkdown);
    },

    revealOffset(mdOffset: number, scroller?: HTMLElement | null) {
      if (editor.isDestroyed) return;
      const md = latestCollabMarkdown || loadedMarkdown || '';
      const map = getOrBuildMap(md);
      const pmPos = mdOffsetToPmPos(editor.state.doc, map, mdOffset);
      try {
        const coords = editor.view.coordsAtPos(pmPos);
        const box = scroller || hostEl;
        if (box && coords) {
          const br = box.getBoundingClientRect();
          const targetTop = box.scrollTop + (coords.top - br.top) - br.height * 0.35;
          box.scrollTo({ top: Math.max(0, targetTop), behavior: 'smooth' });
        }
      } catch {}
    },

    revealCaretInViewport(scroller?: HTMLElement | null, bottomReservedPx = 62) {
      if (editor.isDestroyed || !editor.isFocused) return;
      const box = scroller || hostEl;
      if (!box) return;
      try {
        const head = editor.state.selection.head;
        const coords = editor.view.coordsAtPos(head);
        if (!coords) return;
        const vv = window.visualViewport;
        const vvBottom = vv ? vv.offsetTop + vv.height : window.innerHeight;
        const boxRect = box.getBoundingClientRect();
        const visibleTop = Math.max(boxRect.top, 0) + 18;
        const visibleBottom = Math.min(boxRect.bottom, vvBottom) - bottomReservedPx;
        if (visibleBottom <= visibleTop + 24) return;
        let delta = 0;
        if (coords.bottom > visibleBottom) {
          const idealBottom = Math.min(visibleBottom, visibleTop + (visibleBottom - visibleTop) * 0.72);
          delta = coords.bottom - idealBottom;
        } else if (coords.top < visibleTop) {
          delta = coords.top - visibleTop;
        }
        if (Math.abs(delta) >= 2) {
          box.scrollTop = Math.max(0, box.scrollTop + delta);
        }
      } catch {}
    },

    openSlashMenuFromToolbar() {
      const { x, y } = getCaretAnchorCoords();
      openSlashMenuAt(x, y, null);
    },

    flush(): string | null {
      if (emitTimer) {
        clearTimeout(emitTimer);
        emitTimer = null;
      }
      if (ephemeralTrailingActive) {
        ephemeralTrailingActive = false;
        revertEphemeralTrailingParagraphIfEmpty(editor);
      }
      if (!dirty || editor.isDestroyed) return null;
      const md = pmJsonToMarkdown(editor.getJSON() as PmJsonNode);
      lastEmittedMarkdown = md;
      loadedMarkdown = md;
      latestCollabMarkdown = md;
      dirty = false;
      return md;
    },

    getMarkdown(): string {
      if (editor.isDestroyed) return loadedMarkdown;
      if (!dirty) return loadedMarkdown;
      return pmJsonToMarkdown(editor.getJSON() as PmJsonNode);
    },

    isDirty(): boolean {
      return dirty;
    },

    isFocused(): boolean {
      return !editor.isDestroyed && editor.isFocused;
    },

    focus() {
      if (!editor.isDestroyed) editor.commands.focus();
    },

    blur() {
      if (!editor.isDestroyed) editor.commands.blur();
    },

    insertImage(src: string, alt = 'image') {
      if (editor.isDestroyed || !src) return;
      ephemeralTrailingActive = false;
      editor
        .chain()
        .focus()
        .insertContent([
          {
            type: 'paragraph',
            content: [{ type: 'racoonImage', attrs: { src, alt: alt || 'image' } }],
          },
          { type: 'paragraph' },
        ])
        .run();
    },

    insertText(text: string) {
      if (editor.isDestroyed || !text) return;
      editor.chain().focus().insertContent(text).run();
    },

    execFormat(cmd: string, arg?: unknown): boolean {
      if (editor.isDestroyed) return false;
      const chain = editor.isFocused ? editor.chain() : editor.chain().focus();
      let ok = false;
      switch (cmd) {
        case 'undo':
          ok = chain.undo().run();
          break;
        case 'redo':
          ok = chain.redo().run();
          break;
        case 'bold':
          ok = chain.toggleBold().run();
          break;
        case 'italic':
          ok = chain.toggleItalic().run();
          break;
        case 'strike':
          ok = chain.toggleStrike().run();
          break;
        case 'code':
          // Smart code button: toggle inline code when text is selected or inside inline code;
          // otherwise toggle a fenced code block so tapping on an empty line has immediate visible feedback!
          if (!editor.state.selection.empty || editor.isActive('code')) {
            ok = chain.toggleCode().run();
          } else {
            ok = chain.toggleCodeBlock().run();
          }
          break;
        case 'heading': {
          const cur = [1, 2, 3].find((lv) => editor.isActive('heading', { level: lv })) || 0;
          if (typeof arg === 'number' && arg >= 1 && arg <= 6) {
            ok = chain.toggleHeading({ level: arg as 1 | 2 | 3 | 4 | 5 | 6 }).run();
          } else if (cur === 0) {
            ok = chain.toggleHeading({ level: 1 }).run();
          } else if (cur === 1) {
            ok = chain.toggleHeading({ level: 2 }).run();
          } else if (cur === 2) {
            ok = chain.toggleHeading({ level: 3 }).run();
          } else {
            ok = chain.setParagraph().run();
          }
          break;
        }
        case 'bullet':
          ok = chain.toggleBulletList().run();
          break;
        case 'ordered':
          ok = chain.toggleOrderedList().run();
          break;
        case 'task':
          ok = chain.toggleTaskList().run();
          break;
        case 'quote':
          ok = chain.toggleBlockquote().run();
          break;
        case 'codeBlock':
          ok = chain.toggleCodeBlock().run();
          break;
        case 'table':
          ok = chain.insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run();
          break;
        case 'hr':
          ok = chain.setHorizontalRule().run();
          break;
        case 'indent':
          if (editor.isActive('listItem')) {
            ok = chain.sinkListItem('listItem').run() || chain.insertContent('  ').run();
          } else if (editor.isActive('taskItem')) {
            ok = chain.sinkListItem('taskItem').run() || chain.insertContent('  ').run();
          } else {
            ok = chain.insertContent('  ').run();
          }
          break;
        default:
          return false;
      }
      emitFormatState();
      return ok;
    },

    getFormatState,

    getEditor(): Editor {
      return editor;
    },

    destroy() {
      clearTrailingReveal();
      cancelOverlayAnims();
      if (emitTimer) clearTimeout(emitTimer);
      if (cursorTimer) clearTimeout(cursorTimer);
      if (hoverRafId) cancelAnimationFrame(hoverRafId);
      if (overlaySyncRafId) cancelAnimationFrame(overlaySyncRafId);
      if (peerSyncRafId) cancelAnimationFrame(peerSyncRafId);
      clearFlashTimers();
      resizeObs?.disconnect();
      trailingHintEl.removeEventListener('mousedown', onTrailingHintMouseDown);
      trailingHintEl.removeEventListener('click', onTrailingHintClick);
      pmDom.removeEventListener('compositionstart', onCompStart);
      pmDom.removeEventListener('compositionend', onCompEnd);
      pmDom.removeEventListener('load', onMediaLoad, true);
      stageEl.removeEventListener('mousemove', onStageMouseMove);
      stageEl.removeEventListener('mouseleave', onStageMouseLeave);
      hostEl.removeEventListener('scroll', onHostScroll);
      window.removeEventListener('mousedown', onWinMouseDownOutside, true);
      slashMenuEl.remove();
      blockMenuEl.remove();
      confirmEl.remove();
      editor.destroy();
    },
  };

  return controller;
}

(window as unknown as Record<string, unknown>)['RacoonWysiwyg'] = {
  create: createWebWysiwygController,
  applyMultiHunkDiffToYText,
  mdOffsetToLineCol,
  lineColToMdOffset,
  markdownToPmJson,
  pmJsonToMarkdown,
  threeWayMergeMarkdown,
};
