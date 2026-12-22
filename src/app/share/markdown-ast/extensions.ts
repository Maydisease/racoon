import { Extension, Node, mergeAttributes, type Editor } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import CodeBlockLowlight from '@tiptap/extension-code-block-lowlight';
import Table from '@tiptap/extension-table';
import TableRow from '@tiptap/extension-table-row';
import TableHeader from '@tiptap/extension-table-header';
import TableCell from '@tiptap/extension-table-cell';
import TaskList from '@tiptap/extension-task-list';
import TaskItem from '@tiptap/extension-task-item';
import Link from '@tiptap/extension-link';
import Placeholder from '@tiptap/extension-placeholder';
import { NodeSelection, Plugin, PluginKey, TextSelection } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import { common, createLowlight } from 'lowlight';
import type { RacoonImageHandlers, WysiwygSearchRange } from './types';
import { RacoonCollabExtension } from './wysiwyg-collab';
import { i18nT } from '../i18n';

const lowlight = createLowlight(common);
lowlight.registerAlias({
  bash: ['shell', 'console', 'zsh'],
  xml: ['html', 'htm', 'svg', 'vue'],
  typescript: ['tsx'],
  javascript: ['jsx', 'mjs', 'cjs', 'userscript'],
  json: ['jsonc'],
});

export const COMMON_CODE_LANGUAGES = [
  '', 'typescript', 'javascript', 'rust', 'python', 'bash', 'json',
  'html', 'css', 'scss', 'sql', 'markdown', 'yaml', 'go', 'java', 'c', 'cpp', 'xml', 'diff',
];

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

export const SEARCH_HIGHLIGHT_KEY = new PluginKey<{
  keyword: string;
  activeIndex: number;
  ranges: WysiwygSearchRange[];
  decorations: DecorationSet;
}>('racoonSearchHighlight');

export function createRacoonImageExtension(handlers: RacoonImageHandlers) {
  return Node.create({
    name: 'racoonImage',
    group: 'inline',
    inline: true,
    atom: true,
    draggable: true,
    selectable: true,

    addAttributes() {
      return {
        src: { default: '' },
        alt: { default: '' },
        title: { default: null },
      };
    },

    parseHTML() {
      return [
        {
          tag: 'img[src]',
          getAttrs: (el) => {
            if (typeof el === 'string') return false;
            return {
              src: el.getAttribute('data-racoon-src') || el.getAttribute('src') || '',
              alt: el.getAttribute('alt') || '',
              title: el.getAttribute('title') || null,
            };
          },
        },
      ];
    },

    renderHTML({ HTMLAttributes }) {
      return [
        'img',
        mergeAttributes(HTMLAttributes, {
          'data-racoon-src': HTMLAttributes['src'] || '',
          class: 'rc-pm-img',
        }),
      ];
    },

    addNodeView() {
      return ({ node, getPos }) => {
        const wrap = document.createElement('span');
        wrap.className = 'rc-pm-img-wrap is-loading';
        wrap.contentEditable = 'false';

        const img = document.createElement('img');
        img.className = 'rc-pm-img';
        img.decoding = 'async';
        img.loading = 'lazy';
        img.draggable = false;
        img.crossOrigin = 'anonymous';

        const fallback = document.createElement('span');
        fallback.className = 'rc-pm-img-fallback';
        fallback.style.display = 'none';

        wrap.appendChild(img);
        wrap.appendChild(fallback);

        const useZoomBtn = handlers.zoomTrigger === 'button';
        const useResizeBtn = useZoomBtn && Boolean(handlers.enableResize);
        let zoomBtn: HTMLButtonElement | null = null;
        let resizeBtn: HTMLButtonElement | null = null;
        let actionsBar: HTMLDivElement | null = null;
        if (useZoomBtn) {
          zoomBtn = document.createElement('button');
          zoomBtn.type = 'button';
          zoomBtn.className = useResizeBtn ? 'rc-pm-img-action-btn rc-pm-img-zoom' : 'rc-pm-img-zoom';
          zoomBtn.title = useResizeBtn ? i18nT('common.markdown.openLightboxTitle') : i18nT('common.wysiwyg.viewLargeImage');
          zoomBtn.setAttribute('aria-label', i18nT('common.wysiwyg.viewLargeImage'));
          zoomBtn.innerHTML = useResizeBtn
            ? '<svg class="ico-loupe" viewBox="0 0 20 20" shape-rendering="geometricPrecision" aria-hidden="true">' +
              '<circle cx="8.5" cy="8.5" r="5.25" fill="currentColor" fill-opacity="0.14" stroke="currentColor" stroke-width="1.35"/>' +
              '<path d="M5.7 7.6a3 3 0 0 1 2.4-2.1" fill="none" stroke="currentColor" stroke-width="1.05" stroke-linecap="round" opacity="0.68"/>' +
              '<path class="ico-sparkle" d="M8.5 6.3 9.15 7.85 10.7 8.5 9.15 9.15 8.5 10.7 7.85 9.15 6.3 8.5 7.85 7.85Z" fill="currentColor"/>' +
              '<path d="M12.4 12.4 13.7 13.7" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round"/>' +
              '<path d="M13.8 13.8 16.6 16.6" fill="none" stroke="currentColor" stroke-width="2.15" stroke-linecap="round"/>' +
              '</svg>'
            : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/><path d="M11 8v6M8 11h6"/></svg>';
          zoomBtn.addEventListener('mousedown', (ev) => {
            ev.preventDefault();
            ev.stopPropagation();
          });
          zoomBtn.addEventListener('click', (ev) => {
            ev.preventDefault();
            ev.stopPropagation();
            handlers.onImageClick?.(currentSrc, img.alt || '', img);
          });

          if (useResizeBtn) {
            actionsBar = document.createElement('div');
            actionsBar.className = 'rc-pm-img-actions';
            actionsBar.contentEditable = 'false';

            resizeBtn = document.createElement('button');
            resizeBtn.type = 'button';
            resizeBtn.className = 'rc-pm-img-action-btn rc-pm-img-resize';
            resizeBtn.title = i18nT('common.markdown.resizeImage');
            resizeBtn.setAttribute('aria-label', i18nT('common.markdown.resizeImage'));
            resizeBtn.innerHTML =
              '<svg class="ico-resize" viewBox="0 0 20 20" shape-rendering="geometricPrecision" aria-hidden="true">' +
              '<rect x="3" y="3" width="14" height="14" rx="2.75" fill="none" stroke="currentColor" stroke-width="1.1" stroke-dasharray="2.3 2" opacity="0.58"/>' +
              '<rect x="3" y="3" width="9.5" height="9" rx="2" fill="currentColor" fill-opacity="0.18" stroke="currentColor" stroke-width="1.35"/>' +
              '<circle cx="9.6" cy="5.7" r="0.95" fill="currentColor" opacity="0.94"/>' +
              '<path d="M4.6 10.3 7.0 7.7 8.8 9.4 9.6 8.6 10.9 10.3Z" fill="currentColor" fill-opacity="0.75"/>' +
              '<path class="ico-drag-arrow" d="M12.3 12.3 16.5 16.5M16.5 13.1v3.4h-3.4" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>' +
              '</svg>';
            resizeBtn.addEventListener('mousedown', (ev) => {
              ev.preventDefault();
              ev.stopPropagation();
            });
            resizeBtn.addEventListener('click', (ev) => {
              ev.preventDefault();
              ev.stopPropagation();
              handlers.onImageResizeStart?.(currentSrc, img, wrap);
            });

            actionsBar.appendChild(zoomBtn);
            actionsBar.appendChild(resizeBtn);
            wrap.appendChild(actionsBar);
          } else {
            wrap.appendChild(zoomBtn);
          }
        }

        let disposed = false;
        let currentSrc = '';
        let currentAlt = '';
        let currentTitle: string | null = null;
        let retryTimer: ReturnType<typeof setTimeout> | null = null;
        let retryAttempt = 0;
        const RETRY_DELAYS_MS = [1200, 2500, 5000, 9000];

        const clearRetry = () => {
          if (retryTimer !== null) {
            clearTimeout(retryTimer);
            retryTimer = null;
          }
        };

        const updateTinyClass = () => {
          if (!useZoomBtn) return;
          const r = img.getBoundingClientRect();
          const tiny = (r.width > 0 && r.width < 84) || (r.height > 0 && r.height < 64);
          wrap.classList.toggle('is-tiny', tiny);
        };
        img.addEventListener('load', () => {
          clearRetry();
          retryAttempt = 0;
          updateTinyClass();
        });

        const showError = (canRetryManually = false) => {
          wrap.classList.remove('is-loading');
          wrap.classList.add('is-error');
          img.style.display = 'none';
          fallback.style.display = 'inline-flex';
          fallback.style.cursor = canRetryManually ? 'pointer' : '';
        };

        const applyResolvedAsset = (asset: { url: string; width?: number; failed?: boolean } | null) => {
          wrap.classList.remove('is-loading');
          if (asset && asset.url && !asset.failed) {
            img.src = asset.url;
            if (asset.width && asset.width > 0) {
              if (useResizeBtn) {
                wrap.classList.add('is-sized');
                wrap.style.width = `${asset.width}px`;
                wrap.style.maxWidth = '100%';
                img.style.width = '';
              } else {
                img.style.width = `${asset.width}px`;
              }
            } else {
              wrap.classList.remove('is-sized');
              wrap.style.width = '';
              wrap.style.maxWidth = '';
              img.style.width = '';
            }
            img.style.display = '';
            fallback.style.display = 'none';
            fallback.style.cursor = '';
            wrap.classList.remove('is-error');
            return true;
          }
          showError(true);
          return false;
        };

        const isDirectStaticUrl = (src: string): boolean => {
          const hasTauriProtocol =
            typeof window !== 'undefined' && ('__TAURI__' in window || '__TAURI_IPC__' in window);
          return hasTauriProtocol
            ? /^(https?:\/\/|data:|blob:|asset:\/\/|tauri:\/\/|racoon-asset:\/\/)/i.test(src)
            : /^(https?:\/\/|data:|blob:)/i.test(src);
        };

        const scheduleRetryIfEligible = (src: string, tauriRetryBaseUrl?: string) => {
          if (disposed || currentSrc !== src) return;
          if (retryAttempt >= RETRY_DELAYS_MS.length) {
            fallback.textContent = currentAlt
              ? i18nT('common.wysiwyg.imageRetryAlt', { alt: currentAlt })
              : i18nT('common.wysiwyg.imageRetrySrc', { src: src.slice(0, 12) });
            showError(true);
            return;
          }
          const delay = RETRY_DELAYS_MS[retryAttempt];
          fallback.textContent = currentAlt
            ? i18nT('common.wysiwyg.imageSyncingAlt', { alt: currentAlt })
            : i18nT('common.wysiwyg.imageSyncingSrc', { src: src.slice(0, 10) });
          showError(true);
          clearRetry();
          retryTimer = setTimeout(() => {
            retryTimer = null;
            if (disposed || currentSrc !== src) return;
            retryAttempt += 1;
            if (tauriRetryBaseUrl) {
              applyResolvedAsset({ url: `${tauriRetryBaseUrl}?r=${retryAttempt}` });
            } else {
              runResolve(src, currentAlt, currentTitle, retryAttempt);
            }
          }, delay);
        };

        img.addEventListener('error', () => {
          if (disposed || !currentSrc) return;
          const activeUrl = img.src || currentSrc;
          if (/^racoon-asset:\/\//i.test(activeUrl)) {
            const baseUrl = activeUrl.split(/[?#]/)[0];
            scheduleRetryIfEligible(currentSrc, baseUrl);
            return;
          }
          showError(true);
        });

        fallback.addEventListener('click', (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          if (disposed || !currentSrc) return;
          clearRetry();
          retryAttempt = 0;
          const syncAsset = handlers.resolveImageSync?.(currentSrc) ?? null;
          if (syncAsset?.url && /^racoon-asset:\/\//i.test(syncAsset.url)) {
            const baseUrl = syncAsset.url.split(/[?#]/)[0];
            applyResolvedAsset({ url: `${baseUrl}?r=${Date.now()}` });
            return;
          }
          runResolve(currentSrc, currentAlt, currentTitle, 1);
        });

        const runResolve = (src: string, alt: string, title: string | null, attempt: number) => {
          currentSrc = src;
          currentAlt = alt;
          currentTitle = title;
          img.alt = alt;
          if (title) img.title = title;
          else img.removeAttribute('title');
          img.setAttribute('data-racoon-src', src);
          fallback.textContent = alt
            ? i18nT('common.wysiwyg.imageFallbackAlt', { alt })
            : i18nT('common.wysiwyg.imageFallbackSrc', { src: src.slice(0, 12) });

          if (!src) {
            showError(false);
            return;
          }

          if (isDirectStaticUrl(src)) {
            const url = attempt > 0 && /^racoon-asset:\/\//i.test(src)
              ? `${src.split(/[?#]/)[0]}?r=${attempt}`
              : src;
            const synced = handlers.resolveImageSync?.(src);
            applyResolvedAsset({ url, width: synced?.width });
            return;
          }

          // Zero-copy synchronous fast path (racoon-asset:// or warm LRU cache) on initial pass
          if (attempt === 0) {
            const syncAsset = handlers.resolveImageSync?.(src) ?? null;
            if (syncAsset && syncAsset.url && !syncAsset.failed) {
              applyResolvedAsset(syncAsset);
              return;
            }
          }

          if (!handlers.resolveImage) {
            showError(false);
            return;
          }

          if (attempt === 0) {
            wrap.classList.add('is-loading');
            wrap.classList.remove('is-error');
          }
          handlers.resolveImage(src, attempt).then((asset) => {
            if (disposed || currentSrc !== src) return;
            if (!asset) {
              // Aborted mid-switch: silently stop without flashing error state
              wrap.classList.remove('is-loading');
              return;
            }
            if (asset.url && !asset.failed) {
              clearRetry();
              retryAttempt = 0;
              applyResolvedAsset(asset);
            } else {
              scheduleRetryIfEligible(src);
            }
          }).catch(() => {
            if (disposed || currentSrc !== src) return;
            scheduleRetryIfEligible(src);
          });
        };

        const loadSrc = (src: string, alt: string, title: string | null) => {
          clearRetry();
          retryAttempt = 0;
          runResolve(src, alt, title, 0);
        };

        // 阻止点击图片或外框时原生 contenteditable mousedown 聚焦与 ProseMirror mightDrag 导致的 WKWebView 滚动跳动
        const preventImageMouseDownScroll = (ev: MouseEvent) => {
          if (ev.button !== 0) return;
          if (wrap.classList.contains('resizable')) return;
          if (ev.currentTarget === wrap && ev.target !== wrap) return;
          ev.preventDefault();
          ev.stopPropagation();
        };
        img.addEventListener('mousedown', preventImageMouseDownScroll);
        wrap.addEventListener('mousedown', preventImageMouseDownScroll);

        img.addEventListener('click', (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          if (wrap.classList.contains('resizable')) {
            return;
          }
          if (useZoomBtn) {
            const pos = typeof getPos === 'function' ? Number(getPos()) : -1;
            handlers.onImageSelect?.(Number.isFinite(pos) ? pos : -1, img, wrap);
            return;
          }
          handlers.onImageClick?.(currentSrc, img.alt || '', img);
        });

        if (useZoomBtn) {
          img.addEventListener('dblclick', (ev) => {
            ev.preventDefault();
            ev.stopPropagation();
            if (wrap.classList.contains('resizable')) {
              return;
            }
            handlers.onImageClick?.(currentSrc, img.alt || '', img);
          });
        }

        loadSrc(
          String(node.attrs['src'] || ''),
          String(node.attrs['alt'] || ''),
          node.attrs['title'] ? String(node.attrs['title']) : null,
        );

        return {
          dom: wrap,
          stopEvent(event) {
            const target = event.target as HTMLElement | null;
            if (!target) return false;
            if (target.closest('.rc-pm-img-actions, .rc-pm-img-zoom, .rc-pm-img-resize, .rc-pic-resizer')) {
              return true;
            }
            if (
              (target === img || target === wrap) &&
              (event.type === 'mousedown' || event.type === 'mouseup' || event.type === 'click' || event.type === 'dblclick')
            ) {
              return (event as MouseEvent).button === 0;
            }
            return false;
          },
          ignoreMutation() {
            return true;
          },
          update(updatedNode) {
            if (updatedNode.type.name !== 'racoonImage') return false;
            const nextSrc = String(updatedNode.attrs['src'] || '');
            const nextAlt = String(updatedNode.attrs['alt'] || '');
            const nextTitle = updatedNode.attrs['title'] ? String(updatedNode.attrs['title']) : null;
            if (nextSrc !== currentSrc) {
              // 图片源变更时强制重建 NodeView，彻底避免切笔记复用旧 <img> 时 WebKit 在新图解码前残留上一篇笔记的旧图
              return false;
            }
            if (nextAlt !== img.alt || nextTitle !== currentTitle) {
              currentAlt = nextAlt;
              currentTitle = nextTitle;
              img.alt = nextAlt;
              if (nextTitle) img.title = nextTitle;
              else img.removeAttribute('title');
            }
            return true;
          },
          destroy() {
            disposed = true;
            clearRetry();
            currentSrc = '';
            // Release any active WKWebView decode/network task immediately on note switch
            img.removeAttribute('src');
          },
        };
      };
    },
  });
}

export const RawHtmlBlock = Node.create({
  name: 'rawHtmlBlock',
  group: 'block',
  atom: true,
  selectable: true,

  addAttributes() {
    return {
      raw: { default: '' },
      isComment: { default: false },
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-racoon-raw-html]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'div',
      mergeAttributes(HTMLAttributes, { 'data-racoon-raw-html': '1', class: 'rc-raw-html-block' }),
      String(HTMLAttributes['raw'] || ''),
    ];
  },

  addNodeView() {
    return ({ node }) => {
      const dom = document.createElement('div');
      const isComment = Boolean(node.attrs['isComment']);
      const raw = String(node.attrs['raw'] || '');
      dom.className = isComment ? 'rc-raw-html-block is-comment' : 'rc-raw-html-block';
      dom.contentEditable = 'false';
      dom.title = raw.length > 260 ? `${raw.slice(0, 260)}…` : raw;

      const badge = document.createElement('span');
      badge.className = 'rc-raw-badge';
      badge.textContent = isComment ? i18nT('common.wysiwyg.htmlComment') : i18nT('common.wysiwyg.htmlBlock');

      const preview = document.createElement('code');
      preview.className = 'rc-raw-preview';
      const firstLine = raw.replace(/\s+/g, ' ').trim();
      preview.textContent = firstLine.length > 90 ? `${firstLine.slice(0, 90)}…` : firstLine;

      dom.appendChild(badge);
      dom.appendChild(preview);
      return { dom };
    };
  },
});

export const RawHtmlInline = Node.create({
  name: 'rawHtmlInline',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,

  addAttributes() {
    return {
      raw: { default: '' },
      isComment: { default: false },
    };
  },

  parseHTML() {
    return [{ tag: 'span[data-racoon-raw-inline]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'span',
      mergeAttributes(HTMLAttributes, { 'data-racoon-raw-inline': '1', class: 'rc-raw-html-inline' }),
      String(HTMLAttributes['raw'] || ''),
    ];
  },

  addNodeView() {
    return ({ node }) => {
      const dom = document.createElement('span');
      const isComment = Boolean(node.attrs['isComment']);
      const raw = String(node.attrs['raw'] || '');
      dom.className = isComment ? 'rc-raw-html-inline is-comment' : 'rc-raw-html-inline';
      dom.contentEditable = 'false';
      dom.title = raw;
      dom.textContent = isComment ? '<!-- … -->' : raw;
      return { dom };
    };
  },
});

export const RawMarkdownBlock = Node.create({
  name: 'rawMarkdownBlock',
  group: 'block',
  atom: true,
  selectable: true,

  addAttributes() {
    return {
      raw: { default: '' },
    };
  },

  parseHTML() {
    return [{ tag: 'pre[data-racoon-raw-md]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'pre',
      mergeAttributes(HTMLAttributes, { 'data-racoon-raw-md': '1', class: 'rc-raw-md-block' }),
      String(HTMLAttributes['raw'] || ''),
    ];
  },
});

const RacoonTableHeader = TableHeader.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      align: {
        default: null,
        parseHTML: (el) => el.style.textAlign || el.getAttribute('align') || null,
        renderHTML: (attrs) => (attrs['align'] ? { style: `text-align: ${attrs['align']}` } : {}),
      },
    };
  },
});

const RacoonTableCell = TableCell.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      align: {
        default: null,
        parseHTML: (el) => el.style.textAlign || el.getAttribute('align') || null,
        renderHTML: (attrs) => (attrs['align'] ? { style: `text-align: ${attrs['align']}` } : {}),
      },
    };
  },
});

const RacoonCodeBlock = CodeBlockLowlight.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      meta: {
        default: null,
      },
    };
  },

  addKeyboardShortcuts() {
    return {
      ...this.parent?.(),
      Tab: () => {
        if (!this.editor.isActive('codeBlock')) return false;
        return this.editor.commands.insertContent('  ');
      },
    };
  },

  addNodeView() {
    return ({ node, editor, getPos }) => {
      const container = document.createElement('div');
      container.className = 'rc-pm-code-wrap';

      const head = document.createElement('div');
      head.className = 'rc-pm-code-head';
      head.contentEditable = 'false';

      const headLeft = document.createElement('div');
      headLeft.className = 'rc-pm-code-head-left';

      const dot = document.createElement('span');
      dot.className = 'rc-pm-code-dot';
      dot.setAttribute('aria-hidden', 'true');

      const langWrap = document.createElement('span');
      langWrap.className = 'rc-pm-code-lang-wrap';

      const langLabel = document.createElement('span');
      langLabel.className = 'rc-pm-code-lang-label';

      const select = document.createElement('select');
      select.className = 'rc-pm-code-lang-select';
      select.setAttribute('aria-label', i18nT('common.wysiwyg.codeLangAria'));

      const ensureLangOption = (langVal: string) => {
        const normalized = (langVal || '').trim().toLowerCase();
        const exists = Array.from(select.options).some((o) => o.value === normalized);
        if (!exists && normalized) {
          const opt = document.createElement('option');
          opt.value = normalized;
          opt.textContent = formatCodeLangLabel(normalized);
          select.appendChild(opt);
        }
        select.value = normalized;
        langLabel.textContent = formatCodeLangLabel(normalized);
      };

      for (const lang of COMMON_CODE_LANGUAGES) {
        const opt = document.createElement('option');
        opt.value = lang;
        opt.textContent = formatCodeLangLabel(lang);
        select.appendChild(opt);
      }
      ensureLangOption(String(node.attrs['language'] || ''));

      langWrap.appendChild(langLabel);
      langWrap.appendChild(select);

      select.addEventListener('change', () => {
        if (typeof getPos !== 'function') return;
        const pos = getPos();
        if (typeof pos !== 'number') return;
        const nextLang = select.value || null;
        editor.view.dispatch(
          editor.view.state.tr.setNodeMarkup(pos, undefined, {
            ...node.attrs,
            language: nextLang,
          }),
        );
      });

      const linesEl = document.createElement('span');
      linesEl.className = 'rc-pm-code-lines';
      const updateLineCount = (text: string) => {
        const trimmed = text.endsWith('\n') ? text.slice(0, -1) : text;
        const count = trimmed ? trimmed.split('\n').length : 0;
        if (count > 1) {
          linesEl.textContent = `${count} lines`;
          linesEl.style.display = '';
        } else {
          linesEl.textContent = '';
          linesEl.style.display = 'none';
        }
      };
      updateLineCount(node.textContent || '');

      const copyBtn = document.createElement('button');
      copyBtn.type = 'button';
      copyBtn.className = 'rc-pm-code-copy';
      const copyIconSvg = `<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="5.25" y="5.25" width="8.25" height="8.25" rx="1.7" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M3.5 10.5H3A1.5 1.5 0 0 1 1.5 9V3A1.5 1.5 0 0 1 3 1.5h6A1.5 1.5 0 0 1 10.5 3v.5" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>`;
      const checkIconSvg = `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.25 8.5 6.5 11.75l6.25-6.5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
      const renderCopyBtn = (copied: boolean) => {
        copyBtn.innerHTML = `${copied ? checkIconSvg : copyIconSvg}<span>${copied ? 'Copied' : 'Copy'}</span>`;
        copyBtn.classList.toggle('is-copied', copied);
      };
      renderCopyBtn(false);
      let copyTimer: any = null;
      copyBtn.addEventListener('click', (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        const text = node.textContent || '';
        navigator.clipboard?.writeText(text).then(() => {
          renderCopyBtn(true);
          clearTimeout(copyTimer);
          copyTimer = setTimeout(() => {
            renderCopyBtn(false);
          }, 1500);
        }).catch(() => {});
      });

      headLeft.appendChild(dot);
      headLeft.appendChild(langWrap);
      headLeft.appendChild(linesEl);
      head.appendChild(headLeft);
      head.appendChild(copyBtn);

      const pre = document.createElement('pre');
      pre.className = 'rc-pm-code-pre';
      const code = document.createElement('code');
      pre.appendChild(code);

      container.appendChild(head);
      container.appendChild(pre);

      return {
        dom: container,
        contentDOM: code,
        update(updatedNode) {
          if (updatedNode.type.name !== 'codeBlock') return false;
          node = updatedNode;
          ensureLangOption(String(updatedNode.attrs['language'] || ''));
          updateLineCount(updatedNode.textContent || '');
          return true;
        },
        destroy() {
          clearTimeout(copyTimer);
        },
      };
    };
  },
}).configure({ lowlight });

function buildSearchDecorations(doc: any, keyword: string, activeIndex: number): {
  ranges: WysiwygSearchRange[];
  decorations: DecorationSet;
} {
  const kw = (keyword || '').trim().toLowerCase();
  if (!kw) {
    return { ranges: [], decorations: DecorationSet.empty };
  }
  const ranges: WysiwygSearchRange[] = [];
  doc.descendants((node: any, pos: number) => {
    if (!node.isText || !node.text) return;
    const lower = node.text.toLowerCase();
    let idx = 0;
    while (idx < lower.length) {
      const hit = lower.indexOf(kw, idx);
      if (hit === -1) break;
      ranges.push({ from: pos + hit, to: pos + hit + kw.length });
      idx = hit + Math.max(1, kw.length);
    }
  });
  if (ranges.length === 0) {
    return { ranges, decorations: DecorationSet.empty };
  }
  const clampedActive = ((activeIndex % ranges.length) + ranges.length) % ranges.length;
  const decos = ranges.map((r, i) =>
    Decoration.inline(r.from, r.to, {
      class: i === clampedActive ? 'rc-wysiwyg-hit is-active' : 'rc-wysiwyg-hit',
    }),
  );
  return { ranges, decorations: DecorationSet.create(doc, decos) };
}

export const SearchHighlightExtension = Extension.create({
  name: 'racoonSearchHighlight',

  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: SEARCH_HIGHLIGHT_KEY,
        state: {
          init() {
            return {
              keyword: '',
              activeIndex: 0,
              ranges: [] as WysiwygSearchRange[],
              decorations: DecorationSet.empty,
            };
          },
          apply(tr, prev) {
            const meta = tr.getMeta(SEARCH_HIGHLIGHT_KEY) as
              | { keyword?: string; activeIndex?: number }
              | undefined;
            if (meta) {
              const keyword = meta.keyword !== undefined ? meta.keyword : prev.keyword;
              const activeIndex = meta.activeIndex !== undefined ? meta.activeIndex : prev.activeIndex;
              const built = buildSearchDecorations(tr.doc, keyword, activeIndex);
              return { keyword, activeIndex, ...built };
            }
            if (tr.docChanged && prev.keyword) {
              const built = buildSearchDecorations(tr.doc, prev.keyword, prev.activeIndex);
              return { keyword: prev.keyword, activeIndex: prev.activeIndex, ...built };
            }
            return prev;
          },
        },
        props: {
          decorations(state) {
            return SEARCH_HIGHLIGHT_KEY.getState(state)?.decorations ?? DecorationSet.empty;
          },
        },
      }),
    ];
  },
});

export interface BlockDragAnimEntry {
  from: number;
  to: number;
  className?: string;
  style?: string;
}

export const BLOCK_DRAG_ANIM_KEY = new PluginKey<DecorationSet>('racoonBlockDragAnim');

export const BlockDragAnimExtension = Extension.create({
  name: 'racoonBlockDragAnim',

  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: BLOCK_DRAG_ANIM_KEY,
        state: {
          init() {
            return DecorationSet.empty;
          },
          apply(tr, prev) {
            const meta = tr.getMeta(BLOCK_DRAG_ANIM_KEY) as
              | { entries: BlockDragAnimEntry[] | null }
              | undefined;
            if (meta !== undefined) {
              if (!meta.entries || meta.entries.length === 0) {
                return DecorationSet.empty;
              }
              const docSize = tr.doc.content.size;
              const decos: Decoration[] = [];
              for (const item of meta.entries) {
                if (item.from >= 0 && item.to <= docSize && item.from < item.to) {
                  const attrs: Record<string, string> = {};
                  if (item.className) attrs['class'] = item.className;
                  if (item.style) attrs['style'] = item.style;
                  decos.push(Decoration.node(item.from, item.to, attrs));
                }
              }
              return decos.length > 0 ? DecorationSet.create(tr.doc, decos) : DecorationSet.empty;
            }
            if (tr.docChanged && prev !== DecorationSet.empty) {
              return prev.map(tr.mapping, tr.doc);
            }
            return prev;
          },
        },
        props: {
          decorations(state) {
            return BLOCK_DRAG_ANIM_KEY.getState(state) ?? DecorationSet.empty;
          },
        },
      }),
    ];
  },
});

export const RacoonListSpreadExtension = Extension.create({
  name: 'racoonListSpread',

  addGlobalAttributes() {
    return [
      {
        types: ['bulletList', 'orderedList', 'taskList'],
        attributes: {
          spread: {
            default: false,
            parseHTML: (el) => el.getAttribute('data-spread') === 'true',
            renderHTML: (attrs) => (attrs['spread'] ? { 'data-spread': 'true' } : {}),
          },
        },
      },
    ];
  },
});

export const EPHEMERAL_TRAILING_PARAGRAPH_META = 'racoonEphemeralTrailingParagraph';

/**
 * Checks whether a ProseMirror paragraph node contains only inline image(s) (no text).
 */
function isImageOnlyParagraph(node: { type: { name: string }; childCount: number; child: (i: number) => { type: { name: string } } } | null | undefined): boolean {
  if (!node || node.type.name !== 'paragraph' || node.childCount === 0) return false;
  for (let i = 0; i < node.childCount; i++) {
    if (node.child(i).type.name !== 'racoonImage') return false;
  }
  return true;
}

/**
 * Click-below-to-type helper shared by Desktop and Mobile/Web WYSIWYG.
 * - If the last top-level block is already an empty paragraph: focuses inside it (returns `{ createdEphemeral: false }`).
 * - Otherwise: appends a fresh empty paragraph tagged with `EPHEMERAL_TRAILING_PARAGRAPH_META` + `addToHistory: false`
 *   so it never dirties Markdown or triggers cloud sync unless the user actually types into it.
 */
export function focusOrInsertEphemeralTrailingParagraph(editor: Editor | null | undefined): {
  focused: boolean;
  createdEphemeral: boolean;
} {
  if (!editor || editor.isDestroyed || !editor.isEditable) {
    return { focused: false, createdEphemeral: false };
  }
  const { state, view } = editor;
  const { doc, schema } = state;
  const last = doc.lastChild;
  if (last && last.type.name === 'paragraph' && last.content.size === 0) {
    const pos = Math.max(1, doc.content.size - 1);
    const tr = state.tr.setSelection(TextSelection.create(doc, pos)).scrollIntoView();
    view.dispatch(tr);
    view.focus();
    return { focused: true, createdEphemeral: false };
  }
  const paraType = schema.nodes['paragraph'];
  if (!paraType) return { focused: false, createdEphemeral: false };
  const insertPos = doc.content.size;
  const tr = state.tr
    .insert(insertPos, paraType.create())
    .setMeta(EPHEMERAL_TRAILING_PARAGRAPH_META, 'insert')
    .setMeta('addToHistory', false);
  tr.setSelection(TextSelection.create(tr.doc, insertPos + 1)).scrollIntoView();
  view.dispatch(tr);
  view.focus();
  return { focused: true, createdEphemeral: true };
}

/**
 * Trims ALL consecutive trailing empty `<p></p>` blocks at the very end of the document
 * (always keeping at least 1 block so a completely blank note retains its single empty paragraph).
 * Tagged with `EPHEMERAL_TRAILING_PARAGRAPH_META: 'revert'` + `addToHistory: false` so unused
 * trailing blank lines created by clicking the hint, pressing Enter/ArrowDown on an image/code/table,
 * or inserting an image never linger below the document or push the bottom hint downward.
 */
export function trimTrailingEmptyParagraphs(editor: Editor | null | undefined): boolean {
  if (!editor || editor.isDestroyed) return false;
  const { state, view } = editor;
  const { doc } = state;
  if (doc.childCount < 2) return false;

  let deleteFrom = doc.content.size;
  let remaining = doc.childCount;
  for (let i = doc.childCount - 1; i >= 1 && remaining > 1; i--) {
    const child = doc.child(i);
    if (child.type.name === 'paragraph' && child.content.size === 0) {
      deleteFrom -= child.nodeSize;
      remaining -= 1;
    } else {
      break;
    }
  }
  if (deleteFrom >= doc.content.size) return false;

  const tr = state.tr
    .delete(deleteFrom, doc.content.size)
    .setMeta(EPHEMERAL_TRAILING_PARAGRAPH_META, 'revert')
    .setMeta('addToHistory', false);
  view.dispatch(tr);
  return true;
}

/**
 * Alias kept for clarity when reverting an unused ephemeral trailing empty paragraph.
 */
export function revertEphemeralTrailingParagraphIfEmpty(editor: Editor | null | undefined): boolean {
  return trimTrailingEmptyParagraphs(editor);
}

/**
 * Checks whether the current selection is still inside the trailing empty paragraph.
 */
export function isSelectionInTrailingEmptyParagraph(editor: Editor | null | undefined): boolean {
  if (!editor || editor.isDestroyed) return false;
  const { doc, selection } = editor.state;
  if (doc.childCount < 2) return false;
  const last = doc.lastChild;
  if (!last || last.type.name !== 'paragraph' || last.content.size !== 0) return false;
  const lastStart = doc.content.size - last.nodeSize;
  return selection.from >= lastStart && selection.to <= doc.content.size;
}

function insertParagraphAfterAndFocus(editor: Editor, afterPos: number): boolean {
  const { state, view } = editor;
  const paraType = state.schema.nodes['paragraph'];
  if (!paraType) return false;
  const safePos = Math.max(0, Math.min(afterPos, state.doc.content.size));
  // If an empty paragraph ALREADY exists immediately at safePos, focus it instead of stacking another empty line!
  if (safePos < state.doc.content.size) {
    const existingNext = state.doc.nodeAt(safePos);
    if (existingNext && existingNext.type.name === 'paragraph' && existingNext.content.size === 0) {
      const tr = state.tr.setSelection(TextSelection.create(state.doc, safePos + 1)).scrollIntoView();
      view.dispatch(tr);
      view.focus();
      return true;
    }
  }
  const isAtDocTail = safePos >= state.doc.content.size;
  const tr = state.tr.insert(safePos, paraType.create());
  if (isAtDocTail) {
    // Mark tail-inserted empty paragraphs as ephemeral so blurring without typing auto-cleans them
    // without dirtying Markdown or polluting undo history.
    tr.setMeta(EPHEMERAL_TRAILING_PARAGRAPH_META, 'insert').setMeta('addToHistory', false);
  }
  tr.setSelection(TextSelection.create(tr.doc, safePos + 1)).scrollIntoView();
  view.dispatch(tr);
  view.focus();
  return true;
}

export const RacoonBlockExitExtension = Extension.create({
  name: 'racoonBlockExit',
  priority: 120,

  addKeyboardShortcuts() {
    return {
      Enter: () => {
        const { state } = this.editor;
        const { selection, doc } = state;

        // 1) NodeSelection on image / horizontalRule / rawHtmlBlock / rawMarkdownBlock -> insert/focus single paragraph below
        if (selection instanceof NodeSelection) {
          const name = selection.node.type.name;
          if (
            name === 'racoonImage' ||
            name === 'horizontalRule' ||
            name === 'rawHtmlBlock' ||
            name === 'rawMarkdownBlock'
          ) {
            const afterPos = selection.node.isInline && selection.$from.depth >= 1
              ? selection.$from.after(1)
              : selection.to;
            return insertParagraphAfterAndFocus(this.editor, afterPos);
          }
        }

        // 2) Caret inside top-level empty paragraph -> NEVER extend another empty line downward!
        if (selection.empty && selection.$from.depth === 1) {
          const parent = selection.$from.parent;
          if (parent.type.name === 'paragraph' && parent.content.size === 0) {
            return true;
          }
          // 3) Caret at the very end of the LAST non-empty paragraph/heading -> open 1 ephemeral trailing line
          // (skip fenced code block prefixes like ```js so CodeBlockLowlight's Enter rule converts them first)
          if (
            (parent.type.name === 'paragraph' || parent.type.name === 'heading') &&
            selection.$from.parentOffset >= parent.content.size &&
            selection.$from.after(1) >= doc.content.size &&
            !/^\s*(`{3,}|~{3,})/.test(parent.textContent)
          ) {
            return insertParagraphAfterAndFocus(this.editor, doc.content.size);
          }
        }

        // 4) Caret at the end of an image-only paragraph -> cleanly start/focus a single paragraph below
        if (selection.empty && selection.$from.depth >= 1) {
          const parent = selection.$from.parent;
          if (isImageOnlyParagraph(parent) && selection.$from.parentOffset >= parent.content.size) {
            return insertParagraphAfterAndFocus(this.editor, selection.$from.after(1));
          }
        }

        return false;
      },

      'Mod-Enter': () => {
        const { state } = this.editor;
        const { selection } = state;
        const { $from } = selection;
        if ($from.depth < 1) return false;
        const topNode = $from.node(1);
        const topName = topNode.type.name;
        if (
          topName === 'codeBlock' ||
          topName === 'table' ||
          topName === 'blockquote' ||
          isImageOnlyParagraph(topNode)
        ) {
          return insertParagraphAfterAndFocus(this.editor, $from.after(1));
        }
        return false;
      },

      ArrowDown: () => {
        const { state, view } = this.editor;
        const { selection, doc } = state;

        // 1) ArrowDown on NodeSelection (image / HR / raw block)
        if (selection instanceof NodeSelection) {
          const name = selection.node.type.name;
          if (
            name === 'racoonImage' ||
            name === 'horizontalRule' ||
            name === 'rawHtmlBlock' ||
            name === 'rawMarkdownBlock'
          ) {
            const afterPos = selection.node.isInline && selection.$from.depth >= 1
              ? selection.$from.after(1)
              : selection.to;
            if (afterPos >= doc.content.size) {
              return insertParagraphAfterAndFocus(this.editor, doc.content.size);
            }
            const nextSel = TextSelection.near(doc.resolve(afterPos), 1);
            view.dispatch(state.tr.setSelection(nextSel).scrollIntoView());
            return true;
          }
        }

        if (!selection.empty || selection.$from.depth < 1) return false;
        const { $from } = selection;
        const topAfter = $from.after(1);
        const isLastTopBlock = topAfter >= doc.content.size;
        if (!isLastTopBlock) return false;

        const topNode = $from.node(1);
        const topName = topNode.type.name;

        // 2) Last block is image-only paragraph & caret at end
        if (isImageOnlyParagraph(topNode) && $from.parentOffset >= topNode.content.size) {
          return insertParagraphAfterAndFocus(this.editor, doc.content.size);
        }

        // 3) Last block is codeBlock & caret on its last line
        if (topName === 'codeBlock') {
          const textAfter = topNode.textContent.slice($from.parentOffset);
          if (!textAfter.includes('\n')) {
            return insertParagraphAfterAndFocus(this.editor, doc.content.size);
          }
        }

        // 4) Last block is table & caret is in the last row
        if (topName === 'table') {
          // Find tableRow depth (depth 2 inside table at depth 1)
          for (let d = $from.depth; d >= 2; d--) {
            if ($from.node(d).type.name === 'tableRow') {
              const rowIndex = $from.index(d - 1);
              const totalRows = $from.node(d - 1).childCount;
              if (rowIndex === totalRows - 1) {
                return insertParagraphAfterAndFocus(this.editor, doc.content.size);
              }
              break;
            }
          }
        }

        return false;
      },
    };
  },
});

export interface CreateRacoonExtensionsOptions {
  placeholder?: string;
  imageHandlers?: RacoonImageHandlers;
  enableHistory?: boolean;
}

export function createRacoonTipTapExtensions(opts: CreateRacoonExtensionsOptions = {}) {
  return [
    StarterKit.configure({
      codeBlock: false,
      history: opts.enableHistory === false ? false : {},
    }),
    RacoonListSpreadExtension,
    RacoonCodeBlock,
    Table.configure({ resizable: false, renderWrapper: true }),
    TableRow,
    RacoonTableHeader,
    RacoonTableCell,
    TaskList,
    TaskItem.configure({ nested: true }),
    Link.configure({
      openOnClick: false,
      autolink: false,
      linkOnPaste: true,
    }),
    Placeholder.configure({
      showOnlyCurrent: true,
      showOnlyWhenEditable: true,
      includeChildren: false,
      placeholder: ({ node, editor }) => {
        if (node.type.name === 'heading') {
          const lv = Number(node.attrs?.['level'] || 0);
          return lv > 0 ? i18nT('common.wysiwyg.headingLevel', { level: lv }) : i18nT('common.wysiwyg.heading');
        }
        if (editor.isEmpty) {
          return opts.placeholder || i18nT('common.wysiwyg.emptyPlaceholder');
        }
        if (node.type.name === 'paragraph') {
          return i18nT('common.wysiwyg.paragraphPlaceholder');
        }
        return '';
      },
    }),
    createRacoonImageExtension(opts.imageHandlers || {}),
    RawHtmlBlock,
    RawHtmlInline,
    RawMarkdownBlock,
    SearchHighlightExtension,
    BlockDragAnimExtension,
    RacoonCollabExtension,
    RacoonBlockExitExtension,
  ];
}
