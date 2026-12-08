import { Editor } from '@tiptap/core';
import {
  applyMultiHunkDiffToYText,
  applyRemoteMarkdownPatch,
  buildMdPmOffsetMap,
  createRacoonTipTapExtensions,
  lineColToMdOffset,
  markdownToPmJson,
  mdOffsetToLineCol,
  mdOffsetToPmPos,
  MdPmOffsetMap,
  pmJsonToMarkdown,
  PmJsonNode,
  pmPosToMdOffset,
  threeWayMergeMarkdown,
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
  resolveImageUrl?: (src: string) => Promise<string | null>;
  onImageClick?: (info: { src: string; alt: string; url: string }) => void;
  onRequestImageUpload?: () => void;
  onChange?: (markdown: string) => void;
  onCursorChange?: (info: { headOffset: number; anchorOffset: number; status: 'typing' | 'viewing' }) => void;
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

function isTouchDevice(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.innerWidth <= 780 &&
    ('ontouchstart' in window || navigator.maxTouchPoints > 0)
  );
}

function resolveBlockFromSelection(editor: Editor): HoveredBlockInfo | null {
  const { view } = editor;
  const { $from } = view.state.selection;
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

  const getFormatState = (): WebWysiwygFormatState => ({
    bold: editor.isActive('bold'),
    italic: editor.isActive('italic'),
    strike: editor.isActive('strike'),
    code: editor.isActive('code'),
    headingLevel: [1, 2, 3, 4, 5, 6].find((lv) => editor.isActive('heading', { level: lv })) || 0,
    bulletList: editor.isActive('bulletList'),
    orderedList: editor.isActive('orderedList'),
    taskList: editor.isActive('taskList'),
    blockquote: editor.isActive('blockquote'),
    codeBlock: editor.isActive('codeBlock'),
    inTable: editor.isActive('table'),
  });

  const emitFormatState = () => {
    try {
      opts.onFormatStateChange?.(getFormatState());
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
    }, 160);
  };

  const scheduleCursorEmit = (status: 'typing' | 'viewing') => {
    if (hydrating || editor.isDestroyed) return;
    if (cursorTimer) clearTimeout(cursorTimer);
    cursorTimer = setTimeout(() => {
      cursorTimer = null;
      if (hydrating || isComposing || editor.isDestroyed) return;
      const sel = editor.state.selection;
      const map = getOrBuildMap();
      const headOffset = pmPosToMdOffset(map, sel.head);
      const anchorOffset = pmPosToMdOffset(map, sel.anchor);
      opts.onCursorChange?.({ headOffset, anchorOffset, status });
    }, status === 'typing' ? 40 : 75);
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
  const clampPopoverPos = (anchorX: number, anchorY: number, menuW: number, menuH: number) => {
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
      top = Math.max(vTop + pad, Math.round(anchorY - menuH - 10));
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
    const pos = clampPopoverPos(anchorRect.left, anchorRect.bottom, cw, ch);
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
    const pos = clampPopoverPos(br.left, br.bottom, Math.ceil(mr.width) || 184, Math.ceil(mr.height) || 260);
    blockMenuEl.style.left = `${pos.left}px`;
    blockMenuEl.style.top = `${pos.top}px`;
  };

  // ==================== Block Outline + Gutter / Mobile Pill Sync ====================
  const clearActiveBlock = () => {
    activeBlock = null;
    outlineEl.classList.add('hidden');
    gutterEl.classList.add('hidden');
    mobileBarEl.classList.add('hidden');
  };

  const renderActiveBlockOverlay = () => {
    if (!activeBlock || editor.isDestroyed) {
      outlineEl.classList.add('hidden');
      gutterEl.classList.add('hidden');
      mobileBarEl.classList.add('hidden');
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

    const stageRect = stageEl.getBoundingClientRect();
    const vis = getBlockVisualRect(activeBlock);
    if (vis.right <= vis.left || vis.bottom <= vis.top) {
      clearActiveBlock();
      return;
    }

    const touchMode = isTouchDevice();
    let padLeft = 0;
    let padRight = 0;
    let padTop = 0;
    let padBottom = 0;
    if (!activeBlock.flushFrame) {
      padLeft = touchMode ? 8 : 12;
      if (activeBlock.nodeType === 'listItem') {
        padLeft = activeBlock.parentType === 'orderedList' ? 28 : 24;
      } else if (activeBlock.nodeType === 'taskItem') {
        padLeft = 8;
      }
      padRight = touchMode ? 8 : 12;
      padTop = activeBlock.nodeType === 'horizontalRule' ? 10 : 5;
      padBottom = activeBlock.nodeType === 'horizontalRule' ? 10 : 5;
    }

    const top = Math.round(vis.top - stageRect.top - padTop);
    const left = Math.round(vis.left - stageRect.left - padLeft);
    const width = Math.max(12, Math.round(vis.right - vis.left + padLeft + padRight));
    const height = Math.max(12, Math.round(vis.bottom - vis.top + padTop + padBottom));

    outlineEl.classList.remove('hidden');
    outlineEl.classList.toggle('is-flush', activeBlock.flushFrame);
    outlineEl.setAttribute('data-tone', activeBlock.tone);
    outlineEl.style.top = `${top}px`;
    outlineEl.style.left = `${left}px`;
    outlineEl.style.width = `${width}px`;
    outlineEl.style.height = `${height}px`;
    outlineEl.style.borderRadius = activeBlock.flushFrame ? activeBlock.frameRadius : '6px';

    if (!touchMode && !activeBlock.flushFrame) {
      badgeEl.textContent = activeBlock.badge;
      badgeEl.classList.remove('hidden');
    } else {
      badgeEl.classList.add('hidden');
    }

    if (touchMode) {
      gutterEl.classList.add('hidden');
      const mbBadge = mobileBarEl.querySelector('.rc-ww-mb-badge');
      if (mbBadge) mbBadge.textContent = activeBlock.badge;
      mobileBarEl.setAttribute('data-tone', activeBlock.tone);
      mobileBarEl.classList.remove('hidden');
      const barTop = Math.max(0, top - 28);
      const barRight = Math.max(0, Math.round(stageRect.width - (left + width)));
      mobileBarEl.style.top = `${barTop}px`;
      mobileBarEl.style.right = `${barRight}px`;
    } else {
      mobileBarEl.classList.add('hidden');
      gutterEl.classList.remove('hidden');
      const handleLeft = Math.max(0, left - 44);
      const handleTop = Math.max(0, Math.round(vis.top - stageRect.top + (activeBlock.flushFrame ? 6 : 2)));
      gutterEl.style.left = `${handleLeft}px`;
      gutterEl.style.top = `${handleTop}px`;
    }
  };

  const scheduleOverlaySync = () => {
    if (overlaySyncRafId || editor.isDestroyed) return;
    overlaySyncRafId = requestAnimationFrame(() => {
      overlaySyncRafId = 0;
      if (editor.isDestroyed) return;
      if (isTouchDevice() && editor.isFocused) {
        activeBlock = resolveBlockFromSelection(editor);
      }
      renderActiveBlockOverlay();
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
      const target = ev.target as HTMLElement | null;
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
  const extensions = createRacoonTipTapExtensions({
    placeholder: opts.placeholder || '开始输入内容，或输入 / 唤起块菜单…',
    imageHandlers: {
      resolveUrl: async (src: string) => {
        if (opts.resolveImageUrl) {
          return await opts.resolveImageUrl(src);
        }
        return src;
      },
      onImageClick: (info) => {
        opts.onImageClick?.(info);
      },
    },
  });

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
      emitFormatState();
      if (isTouchDevice()) {
        activeBlock = resolveBlockFromSelection(editor);
        renderActiveBlockOverlay();
      }
      opts.onFocus?.();
    },
    onBlur: () => {
      scheduleCursorEmit('viewing');
      setTimeout(() => {
        if (!slashOpen && !blockMenuOpen && !confirmOpen && isTouchDevice() && !editor.isFocused) {
          clearActiveBlock();
        }
      }, 120);
      opts.onBlur?.();
    },
    onUpdate: ({ transaction }) => {
      if (hydrating || !transaction.docChanged || transaction.getMeta(WYSIWYG_REMOTE_PATCH_META)) return;
      dirty = true;
      cachedMap = null;
      emitFormatState();
      updateSlashMenuFromSelection();
      scheduleOverlaySync();
      if (!isComposing) {
        scheduleMarkdownEmit();
        scheduleCursorEmit('typing');
      }
    },
    onSelectionUpdate: () => {
      emitFormatState();
      updateSlashMenuFromSelection();
      if (isTouchDevice() && editor.isFocused) {
        activeBlock = resolveBlockFromSelection(editor);
        renderActiveBlockOverlay();
      } else {
        scheduleOverlaySync();
      }
      if (!hydrating && editor.isFocused) {
        scheduleCursorEmit('viewing');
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

  // Desktop hover block detection (strict visual bounds via shared block-inspector.util.ts)
  const onStageMouseMove = (ev: MouseEvent) => {
    if (isTouchDevice() || blockMenuOpen || confirmOpen || isGutterHovered) return;
    lastPointerX = ev.clientX;
    lastPointerY = ev.clientY;
    if (hoverRafId) return;
    hoverRafId = requestAnimationFrame(() => {
      hoverRafId = 0;
      if (editor.isDestroyed || isTouchDevice() || isGutterHovered || blockMenuOpen || confirmOpen) return;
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
    if (isTouchDevice() || isGutterHovered || blockMenuOpen || confirmOpen) return;
    clearActiveBlock();
  };
  const onHostScroll = () => {
    if (slashOpen) closeSlashMenu();
    if (blockMenuOpen) closeBlockMenu();
    if (confirmOpen) closeConfirm();
    scheduleOverlaySync();
  };
  const onWinMouseDownOutside = (ev: MouseEvent) => {
    const t = ev.target as HTMLElement | null;
    if (slashOpen && !t?.closest('.rc-ww-slash-menu, .rc-ww-gutter, .rc-ww-mobile-bar')) {
      closeSlashMenu();
    }
    if (blockMenuOpen && !t?.closest('.rc-ww-block-menu, .rc-ww-gutter, .rc-ww-mobile-bar')) {
      closeBlockMenu();
    }
    if (confirmOpen && !t?.closest('.rc-ww-confirm')) {
      closeConfirm();
    }
  };

  pmDom.addEventListener('compositionstart', onCompStart);
  pmDom.addEventListener('compositionend', onCompEnd);
  pmDom.addEventListener('load', onMediaLoad, true);
  stageEl.addEventListener('mousemove', onStageMouseMove, { passive: true });
  stageEl.addEventListener('mouseleave', onStageMouseLeave);
  hostEl.addEventListener('scroll', onHostScroll, { passive: true });
  window.addEventListener('mousedown', onWinMouseDownOutside, true);

  let resizeObs: ResizeObserver | null = null;
  if (typeof ResizeObserver !== 'undefined') {
    resizeObs = new ResizeObserver(() => scheduleOverlaySync());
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
        editor.commands.setContent(markdownToPmJson(normalized), false);
        editor.view.dispatch(editor.view.state.tr.setMeta(WYSIWYG_COLLAB_KEY, { clearAll: true }));
        if (latestPeers.length > 0) {
          dispatchPeers(latestPeers, normalized);
        }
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
      if (normalized === lastEmittedMarkdown || normalized === loadedMarkdown) {
        return false;
      }
      hydrating = true;
      try {
        const res = applyRemoteMarkdownPatch(editor.view, normalized);
        loadedMarkdown = normalized;
        lastEmittedMarkdown = normalized;
        latestCollabMarkdown = normalized;
        cachedMap = null;
        if (res.applied && res.insertedRanges.length > 0) {
          flashInserts(res.insertedRanges);
        }
        if (latestPeers.length > 0) {
          dispatchPeers(latestPeers, normalized);
        }
        emitFormatState();
        scheduleOverlaySync();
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
      editor
        .chain()
        .focus()
        .insertContent({ type: 'racoonImage', attrs: { src, alt: alt || 'image' } })
        .run();
    },

    insertText(text: string) {
      if (editor.isDestroyed || !text) return;
      editor.chain().focus().insertContent(text).run();
    },

    execFormat(cmd: string, arg?: unknown): boolean {
      if (editor.isDestroyed) return false;
      const chain = editor.chain().focus();
      switch (cmd) {
        case 'undo':
          return chain.undo().run();
        case 'redo':
          return chain.redo().run();
        case 'bold':
          return chain.toggleBold().run();
        case 'italic':
          return chain.toggleItalic().run();
        case 'strike':
          return chain.toggleStrike().run();
        case 'code':
          return chain.toggleCode().run();
        case 'heading': {
          const cur = [1, 2, 3].find((lv) => editor.isActive('heading', { level: lv })) || 0;
          if (typeof arg === 'number' && arg >= 1 && arg <= 6) {
            return chain.toggleHeading({ level: arg as 1 | 2 | 3 | 4 | 5 | 6 }).run();
          }
          if (cur === 0) return chain.toggleHeading({ level: 1 }).run();
          if (cur === 1) return chain.toggleHeading({ level: 2 }).run();
          if (cur === 2) return chain.toggleHeading({ level: 3 }).run();
          return chain.setParagraph().run();
        }
        case 'bullet':
          return chain.toggleBulletList().run();
        case 'ordered':
          return chain.toggleOrderedList().run();
        case 'task':
          return chain.toggleTaskList().run();
        case 'quote':
          return chain.toggleBlockquote().run();
        case 'codeBlock':
          return chain.toggleCodeBlock().run();
        case 'table':
          return chain.insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run();
        case 'hr':
          return chain.setHorizontalRule().run();
        case 'indent':
          if (editor.isActive('listItem')) {
            return chain.sinkListItem('listItem').run() || chain.insertContent('  ').run();
          }
          if (editor.isActive('taskItem')) {
            return chain.sinkListItem('taskItem').run() || chain.insertContent('  ').run();
          }
          return chain.insertContent('  ').run();
        default:
          return false;
      }
    },

    getFormatState,

    getEditor(): Editor {
      return editor;
    },

    destroy() {
      if (emitTimer) clearTimeout(emitTimer);
      if (cursorTimer) clearTimeout(cursorTimer);
      if (hoverRafId) cancelAnimationFrame(hoverRafId);
      if (overlaySyncRafId) cancelAnimationFrame(overlaySyncRafId);
      clearFlashTimers();
      resizeObs?.disconnect();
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
