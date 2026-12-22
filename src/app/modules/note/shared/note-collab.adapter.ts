import * as Y from 'yjs';
import {i18nT} from '../../../share/i18n';
import type * as monaco from 'monaco-editor';
import type { MonacoNamespace } from '../../../share/utils/monaco-loader';
import {
  b64ToU8,
  CollabManagerService,
  CollabPeerAwareness,
  CollabSession,
  CollabStatusSnapshot,
  u8ToB64,
} from '../../../share/services/collab';
import { applyMultiHunkDiffToYText, mdOffsetToLineCol } from '../../../share/markdown-ast';

type EditorInst = monaco.editor.IStandaloneCodeEditor;
type IModelDeltaDecoration = monaco.editor.IModelDeltaDecoration;
type IEditorDecorationsCollection = monaco.editor.IEditorDecorationsCollection;
type IContentWidget = monaco.editor.IContentWidget;

export interface NoteCollabPeerView {
  peerId: string;
  deviceName: string;
  deviceKind: string;
  color: string;
  status: 'typing' | 'viewing' | string;
  line: number;
  column: number;
  offset: number;
  anchorOffset: number;
  isRecent: boolean;
}

export interface NoteCollabCallbacks {
  onStatusChange?: (status: CollabStatusSnapshot) => void;
  onPeersChange?: (peers: NoteCollabPeerView[]) => void;
  onRemoteContent?: (nextContent: string) => void;
  onRemoteTitle?: (nextTitle: string) => void;
  onPersistNeeded?: (title: string, content: string, yjsStateB64?: string) => void;
}

interface ActiveFlash {
  collection: IEditorDecorationsCollection;
  fadeTimer: ReturnType<typeof setTimeout>;
  clearTimer: ReturnType<typeof setTimeout>;
}

function applyStringDiffToYText(yText: Y.Text, nextValue: string, origin: string): void {
  applyMultiHunkDiffToYText(yText, nextValue, origin);
}

/**
 * Note module adapter built on the generic Racoon Collab Framework (`CollabManagerService`).
 * Handles:
 * - Bidirectional incremental `Monaco <-> Y.Text('content')` and `Title <-> Y.Text('title')` sync
 * - Exact `Y.RelativePosition` remote cursor, gutter line bar, selection tint & floating name label
 * - Transient 2.5s highlighter-pen fade (`荧光笔渐隐`) on remotely inserted text ranges
 */
export class NoteCollabAdapter {
  private session: CollabSession | null = null;
  private yContent: Y.Text | null = null;
  private yTitle: Y.Text | null = null;
  private destroyed = false;
  private ready = false;
  private applyingRemote = false;

  private editor: EditorInst | null = null;
  private monacoApi: MonacoNamespace | null = null;
  private cursorDisp: monaco.IDisposable | null = null;
  private blurDisp: monaco.IDisposable | null = null;
  private peerDecorations: IEditorDecorationsCollection | null = null;
  private peerWidgets = new Map<string, IContentWidget>();
  private activeFlashes = new Set<ActiveFlash>();
  private rawPeers: CollabPeerAwareness[] = [];
  private typingIdleTimer: ReturnType<typeof setTimeout> | null = null;
  private labelRefreshTimer: ReturnType<typeof setInterval> | null = null;
  private localStatus: 'typing' | 'viewing' = 'viewing';
  private externalCursor: { headOffset: number; anchorOffset: number } | null = null;

  constructor(
    private readonly collabManager: CollabManagerService,
    public readonly noteHash: string,
    private initialTitle: string,
    private initialContent: string,
    private readonly callbacks: NoteCollabCallbacks,
    private readonly initialYjsStateB64?: string,
  ) {}

  public get isApplyingRemote(): boolean {
    return this.applyingRemote;
  }

  public exportYjsStateB64(): string | null {
    if (this.destroyed || !this.ready || !this.session) return null;
    try {
      return u8ToB64(Y.encodeStateAsUpdate(this.session.doc));
    } catch {
      return null;
    }
  }

  public async start(): Promise<void> {
    if (this.destroyed || !this.noteHash) return;

    const session = await this.collabManager.openSession({
      module: 'note',
      entityId: this.noteHash,
      onSeedEmpty: (seedDoc) => {
        const cleanYjs = (this.initialYjsStateB64 || '').trim();
        if (cleanYjs) {
          try {
            Y.applyUpdate(seedDoc, b64ToU8(cleanYjs), 'seed-persisted');
            applyStringDiffToYText(seedDoc.getText('title'), this.initialTitle, 'seed-sync');
            applyStringDiffToYText(seedDoc.getText('content'), this.initialContent, 'seed-sync');
            return;
          } catch {
            // fallback to deterministic plain text seed
          }
        }
        if (this.initialTitle) seedDoc.getText('title').insert(0, this.initialTitle);
        if (this.initialContent) seedDoc.getText('content').insert(0, this.initialContent);
      },
      onReady: (doc, hasRemoteState) => {
        if (this.destroyed) return;
        this.ready = true;
        this.yContent = doc.getText('content');
        this.yTitle = doc.getText('title');
        this.yContent.observe(this.onYContentEvent);
        this.yTitle.observe(this.onYTitleEvent);

        if (hasRemoteState) {
          const remoteContent = this.yContent.toString();
          const remoteTitle = this.yTitle.toString();
          if (remoteContent !== this.initialContent) {
            this.syncFullContentToMonaco(remoteContent);
            this.callbacks.onRemoteContent?.(remoteContent);
          }
          if (remoteTitle && remoteTitle !== this.initialTitle) {
            this.callbacks.onRemoteTitle?.(remoteTitle);
          }
        }
        this.broadcastLocalCursor('viewing');
        this.renderPeers();
      },
      onStatusChange: (st) => {
        if (!this.destroyed) this.callbacks.onStatusChange?.(st);
      },
      onPeersChange: (peers) => {
        if (this.destroyed) return;
        this.rawPeers = peers;
        this.renderPeers();
      },
      onPersistDebounced: (doc) => {
        if (this.destroyed || !this.ready) return;
        let stateB64: string | undefined;
        try {
          stateB64 = u8ToB64(Y.encodeStateAsUpdate(doc));
        } catch {
          stateB64 = undefined;
        }
        this.callbacks.onPersistNeeded?.(
          doc.getText('title').toString(),
          doc.getText('content').toString(),
          stateB64,
        );
      },
    });

    if (this.destroyed) {
      session?.destroy();
      return;
    }
    this.session = session;
    this.labelRefreshTimer = setInterval(() => {
      if (!this.destroyed && this.rawPeers.length > 0) {
        this.renderPeers();
      }
    }, 3000);
  }

  public attachMonaco(editor: EditorInst, monacoApi: MonacoNamespace): void {
    this.detachMonaco();
    this.editor = editor;
    this.monacoApi = monacoApi;
    this.peerDecorations = editor.createDecorationsCollection([]);

    this.cursorDisp = editor.onDidChangeCursorSelection(() => {
      if (this.applyingRemote || !this.ready) return;
      if (editor.hasTextFocus()) {
        this.externalCursor = null;
      }
      this.broadcastLocalCursor(this.localStatus);
    });
    this.blurDisp = editor.onDidBlurEditorText(() => {
      this.localStatus = 'viewing';
      if (this.ready) this.broadcastLocalCursor('viewing');
    });

    if (this.ready && this.yContent) {
      const model = editor.getModel();
      const target = this.yContent.toString();
      if (model && model.getValue() !== target) {
        this.syncFullContentToMonaco(target);
      }
      this.broadcastLocalCursor('viewing');
      this.renderPeers();
    }
  }

  public detachMonaco(): void {
    this.cursorDisp?.dispose();
    this.cursorDisp = null;
    this.blurDisp?.dispose();
    this.blurDisp = null;
    this.peerDecorations?.clear();
    this.peerDecorations = null;
    this.clearPeerWidgets();
    this.clearAllFlashes();
    this.editor = null;
    this.monacoApi = null;
  }

  public handleLocalMonacoChange(event: monaco.editor.IModelContentChangedEvent): void {
    if (this.destroyed || this.applyingRemote || event.isFlush) return;
    this.externalCursor = null;
    if (!this.ready || !this.yContent || !this.session) {
      // Capture latest local content in case room hasn't finished SERVER_HELLO yet
      const val = this.editor?.getModel()?.getValue();
      if (typeof val === 'string') this.initialContent = val;
      return;
    }

    // Apply edits from end to start so earlier rangeOffsets remain valid
    const changes = [...event.changes].sort((a, b) => b.rangeOffset - a.rangeOffset);
    this.session.doc.transact(() => {
      for (const ch of changes) {
        if (ch.rangeLength > 0) {
          this.yContent!.delete(ch.rangeOffset, ch.rangeLength);
        }
        if (ch.text.length > 0) {
          this.yContent!.insert(ch.rangeOffset, ch.text);
        }
      }
    }, 'local-editor');

    this.markTypingAndBroadcast();
  }

  public getCurrentContent(): string {
    return this.yContent ? this.yContent.toString() : this.initialContent;
  }

  public updateExternalCursor(
    headOffset: number,
    anchorOffset: number,
    status: 'typing' | 'viewing' = 'viewing',
  ): void {
    this.externalCursor = { headOffset, anchorOffset };
    if (this.destroyed || !this.ready || !this.yContent || !this.session) return;
    this.localStatus = status;
    this.broadcastExternalCursor(headOffset, anchorOffset, status);
    if (status === 'typing') {
      if (this.typingIdleTimer) clearTimeout(this.typingIdleTimer);
      this.typingIdleTimer = setTimeout(() => {
        this.localStatus = 'viewing';
        if (!this.destroyed && this.ready && this.externalCursor) {
          this.broadcastExternalCursor(
            this.externalCursor.headOffset,
            this.externalCursor.anchorOffset,
            'viewing',
          );
        }
      }, 3000);
    }
  }

  public applyLocalContentSnapshot(nextContent: string): void {
    this.initialContent = nextContent;
    if (!this.ready || !this.yContent || this.applyingRemote) return;
    applyStringDiffToYText(this.yContent, nextContent, 'local-editor');
    this.markTypingAndBroadcast();
  }

  public applyLocalTitle(nextTitle: string): void {
    this.initialTitle = nextTitle;
    if (!this.ready || !this.yTitle || this.applyingRemote) return;
    applyStringDiffToYText(this.yTitle, nextTitle, 'local-title');
  }

  public notifyModeChange(isEditing: boolean): void {
    if (this.destroyed || !this.ready) return;
    this.localStatus = isEditing ? 'typing' : 'viewing';
    this.broadcastLocalCursor(this.localStatus);
    if (isEditing) {
      if (this.typingIdleTimer) clearTimeout(this.typingIdleTimer);
      this.typingIdleTimer = setTimeout(() => {
        this.localStatus = 'viewing';
        if (!this.destroyed && this.ready) {
          this.broadcastLocalCursor('viewing');
        }
      }, 4500);
    }
  }

  public revealPeer(peerId: string): void {
    const view = this.resolvePeerViews().find((p) => p.peerId === peerId);
    if (!view || !this.editor) return;
    const line = Math.max(1, view.line);
    this.editor.revealLineInCenter(line, this.monacoApi?.editor.ScrollType.Smooth ?? 0);
  }

  public destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    if (this.typingIdleTimer) clearTimeout(this.typingIdleTimer);
    if (this.labelRefreshTimer) clearInterval(this.labelRefreshTimer);
    this.yContent?.unobserve(this.onYContentEvent);
    this.yTitle?.unobserve(this.onYTitleEvent);
    this.detachMonaco();
    this.session?.destroy();
    this.session = null;
    this.yContent = null;
    this.yTitle = null;
  }

  private markTypingAndBroadcast(): void {
    this.localStatus = 'typing';
    this.broadcastLocalCursor('typing');
    if (this.typingIdleTimer) clearTimeout(this.typingIdleTimer);
    this.typingIdleTimer = setTimeout(() => {
      this.localStatus = 'viewing';
      if (!this.destroyed && this.ready) {
        this.broadcastLocalCursor('viewing');
      }
    }, 3000);
  }

  private broadcastExternalCursor(
    headOffset: number,
    anchorOffset: number,
    status: 'typing' | 'viewing',
  ): void {
    if (!this.session || !this.ready || !this.yContent) return;
    const text = this.yContent.toString();
    const safeHead = Math.max(0, Math.min(text.length, Math.round(headOffset)));
    const safeAnchor = Math.max(0, Math.min(text.length, Math.round(anchorOffset)));
    const { line, column } = mdOffsetToLineCol(text, safeHead);
    const cursorRel = u8ToB64(
      Y.encodeRelativePosition(Y.createRelativePositionFromTypeIndex(this.yContent, safeHead)),
    );
    const anchorRel = u8ToB64(
      Y.encodeRelativePosition(Y.createRelativePositionFromTypeIndex(this.yContent, safeAnchor)),
    );
    this.session.updateAwareness({
      status,
      line,
      column,
      cursorRel,
      anchorRel,
    });
  }

  private broadcastLocalCursor(status: 'typing' | 'viewing'): void {
    if (!this.session || !this.ready || !this.yContent) return;
    // When WYSIWYG owns the cursor (Monaco not focused), broadcast WYSIWYG's offset instead of stale Monaco (1,1)
    if (this.externalCursor && (!this.editor || !this.editor.hasTextFocus())) {
      this.broadcastExternalCursor(this.externalCursor.headOffset, this.externalCursor.anchorOffset, status);
      return;
    }
    let line = 1;
    let column = 1;
    let cursorRel = '';
    let anchorRel = '';

    const model = this.editor?.getModel();
    const sel = this.editor?.getSelection();
    if (model && sel) {
      const headPos = sel.getPosition();
      const anchorPos = sel.getStartPosition().equals(headPos)
        ? sel.getEndPosition()
        : sel.getStartPosition();
      line = headPos.lineNumber;
      column = headPos.column;
      const headOffset = Math.min(this.yContent.length, model.getOffsetAt(headPos));
      const anchorOffset = Math.min(this.yContent.length, model.getOffsetAt(anchorPos));
      cursorRel = u8ToB64(
        Y.encodeRelativePosition(Y.createRelativePositionFromTypeIndex(this.yContent, headOffset)),
      );
      anchorRel = u8ToB64(
        Y.encodeRelativePosition(Y.createRelativePositionFromTypeIndex(this.yContent, anchorOffset)),
      );
    }

    this.session.updateAwareness({
      status,
      line,
      column,
      cursorRel,
      anchorRel,
    });
  }

  private syncFullContentToMonaco(nextText: string): void {
    const model = this.editor?.getModel();
    if (!model || !this.monacoApi) return;
    if (model.getValue() === nextText) return;
    this.applyingRemote = true;
    try {
      const fullRange = model.getFullModelRange();
      model.applyEdits([{ range: fullRange, text: nextText, forceMoveMarkers: false }]);
    } finally {
      this.applyingRemote = false;
    }
  }

  private onYContentEvent = (event: Y.YTextEvent): void => {
    if (this.destroyed || event.transaction.origin === 'local-editor') return;
    const nextText = this.yContent?.toString() ?? '';
    const insertedRanges: Array<{ offset: number; length: number }> = [];

    const model = this.editor?.getModel();
    if (model && this.monacoApi) {
      const edits: monaco.editor.IIdentifiedSingleEditOperation[] = [];
      let oldOffset = 0;
      let newOffset = 0;
      for (const op of event.delta) {
        if (typeof op.retain === 'number') {
          oldOffset += op.retain;
          newOffset += op.retain;
        } else if (typeof op.delete === 'number') {
          const startPos = model.getPositionAt(oldOffset);
          const endPos = model.getPositionAt(oldOffset + op.delete);
          edits.push({
            range: new this.monacoApi.Range(
              startPos.lineNumber,
              startPos.column,
              endPos.lineNumber,
              endPos.column,
            ),
            text: '',
            forceMoveMarkers: true,
          });
          oldOffset += op.delete;
        } else if (typeof op.insert === 'string') {
          const pos = model.getPositionAt(oldOffset);
          edits.push({
            range: new this.monacoApi.Range(pos.lineNumber, pos.column, pos.lineNumber, pos.column),
            text: op.insert,
            forceMoveMarkers: true,
          });
          insertedRanges.push({ offset: newOffset, length: op.insert.length });
          newOffset += op.insert.length;
        }
      }

      if (edits.length > 0) {
        this.applyingRemote = true;
        try {
          model.applyEdits(edits);
          // Safety reconciliation in case line-ending normalization drifted
          if (model.getValue() !== nextText) {
            model.applyEdits([{ range: model.getFullModelRange(), text: nextText, forceMoveMarkers: false }]);
          }
        } finally {
          this.applyingRemote = false;
        }

        // Transient highlighter-pen fade on newly inserted remote text
        if (insertedRanges.length > 0) {
          this.flashRemoteInserts(insertedRanges);
        }
      }
    }

    this.callbacks.onRemoteContent?.(nextText);
    this.renderPeers();
  };

  private onYTitleEvent = (event: Y.YTextEvent): void => {
    if (this.destroyed || event.transaction.origin === 'local-title') return;
    const nextTitle = this.yTitle?.toString() ?? '';
    this.callbacks.onRemoteTitle?.(nextTitle);
  };

  private flashRemoteInserts(ranges: Array<{ offset: number; length: number }>): void {
    const editor = this.editor;
    const model = editor?.getModel();
    const monacoApi = this.monacoApi;
    if (!editor || !model || !monacoApi) return;

    const toDecorations = (className: string): IModelDeltaDecoration[] =>
      ranges
        .filter((r) => r.length > 0)
        .map((r) => {
          const start = model.getPositionAt(Math.min(model.getValueLength(), r.offset));
          const end = model.getPositionAt(Math.min(model.getValueLength(), r.offset + r.length));
          return {
            range: new monacoApi.Range(start.lineNumber, start.column, end.lineNumber, end.column),
            options: {
              inlineClassName: className,
              stickiness: monacoApi.editor.TrackedRangeStickiness.NeverGrowsWhenTypingAtEdges,
            },
          };
        });

    const initialDecs = toDecorations('rc-collab-flash');
    if (initialDecs.length === 0) return;

    const collection = editor.createDecorationsCollection(initialDecs);
    const entry: ActiveFlash = {
      collection,
      fadeTimer: setTimeout(() => {
        if (!this.destroyed && this.editor === editor) {
          const curRanges = collection.getRanges();
          collection.set(
            curRanges.map((range) => ({
              range,
              options: {
                inlineClassName: 'rc-collab-flash rc-collab-flash-fade',
                stickiness: monacoApi.editor.TrackedRangeStickiness.NeverGrowsWhenTypingAtEdges,
              },
            })),
          );
        }
      }, 1900),
      clearTimer: setTimeout(() => {
        collection.clear();
        this.activeFlashes.delete(entry);
      }, 2800),
    };
    this.activeFlashes.add(entry);
  }

  private clearAllFlashes(): void {
    for (const f of this.activeFlashes) {
      clearTimeout(f.fadeTimer);
      clearTimeout(f.clearTimer);
      f.collection.clear();
    }
    this.activeFlashes.clear();
  }

  private resolvePeerViews(): NoteCollabPeerView[] {
    const model = this.editor?.getModel();
    const doc = this.session?.doc;
    const now = Date.now();

    return this.rawPeers.map((p) => {
      let line = Math.max(1, Number(p.line || 1));
      let column = Math.max(1, Number(p.column || 1));
      let offset = 0;
      let anchorOffset = 0;

      if (doc && p.cursorRel) {
        try {
          const abs = Y.createAbsolutePositionFromRelativePosition(
            Y.decodeRelativePosition(b64ToU8(p.cursorRel)),
            doc,
          );
          if (abs && typeof abs.index === 'number') {
            offset = abs.index;
            if (model) {
              const pos = model.getPositionAt(Math.min(model.getValueLength(), offset));
              line = pos.lineNumber;
              column = pos.column;
            } else if (this.yContent) {
              const lc = mdOffsetToLineCol(this.yContent.toString(), offset);
              line = lc.line;
              column = lc.column;
            }
          }
        } catch {}
      }

      anchorOffset = offset;
      if (doc && p.anchorRel) {
        try {
          const absA = Y.createAbsolutePositionFromRelativePosition(
            Y.decodeRelativePosition(b64ToU8(p.anchorRel)),
            doc,
          );
          if (absA && typeof absA.index === 'number') {
            anchorOffset = absA.index;
          }
        } catch {}
      }

      const isRecent = now - Number(p.receivedAt || p.ts || 0) <= 8500;
      return {
        peerId: p.peerId,
        deviceName: p.deviceName,
        deviceKind: p.deviceKind,
        color: p.color,
        status: p.status,
        line,
        column,
        offset,
        anchorOffset,
        isRecent,
      };
    });
  }

  private renderPeers(): void {
    const views = this.resolvePeerViews();
    this.callbacks.onPeersChange?.(views);

    const editor = this.editor;
    const model = editor?.getModel();
    const monacoApi = this.monacoApi;
    if (!editor || !model || !monacoApi || !this.peerDecorations) return;

    const decs: IModelDeltaDecoration[] = [];
    const activeIds = new Set<string>();

    for (const v of views) {
      activeIds.add(v.peerId);
      const maxLine = model.getLineCount();
      const safeLine = Math.min(Math.max(1, v.line), maxLine);
      const maxCol = model.getLineMaxColumn(safeLine);
      const safeCol = Math.min(Math.max(1, v.column), maxCol);

      // 1. Subtle left vertical color bar + ultra-soft line tint (soft presence, never locks input)
      decs.push({
        range: new monacoApi.Range(safeLine, 1, safeLine, 1),
        options: {
          isWholeLine: true,
          className: 'rc-collab-line-tint',
          linesDecorationsClassName: 'rc-collab-line-bar',
        },
      });

      // 2. Remote selection highlight (if non-empty)
      if (v.anchorOffset !== v.offset) {
        const sOff = Math.min(model.getValueLength(), Math.min(v.anchorOffset, v.offset));
        const eOff = Math.min(model.getValueLength(), Math.max(v.anchorOffset, v.offset));
        const sPos = model.getPositionAt(sOff);
        const ePos = model.getPositionAt(eOff);
        decs.push({
          range: new monacoApi.Range(sPos.lineNumber, sPos.column, ePos.lineNumber, ePos.column),
          options: {
            inlineClassName: 'rc-collab-sel-tint',
          },
        });
      }

      // 3. Inline remote caret marker
      decs.push({
        range: new monacoApi.Range(safeLine, safeCol, safeLine, safeCol),
        options: {
          beforeContentClassName: 'rc-collab-caret',
          stickiness: monacoApi.editor.TrackedRangeStickiness.NeverGrowsWhenTypingAtEdges,
        },
      });

      // 4. Floating compact peer name pill (visible while typing or recently moved)
      this.upsertPeerWidget(editor, monacoApi, v, safeLine, safeCol);
    }

    this.peerDecorations.set(decs);

    // Clean up departed peer widgets
    for (const [pid, widget] of Array.from(this.peerWidgets.entries())) {
      if (!activeIds.has(pid)) {
        editor.removeContentWidget(widget);
        this.peerWidgets.delete(pid);
      }
    }
  }

  private upsertPeerWidget(
    editor: EditorInst,
    monacoApi: MonacoNamespace,
    view: NoteCollabPeerView,
    line: number,
    column: number,
  ): void {
    const prev = this.peerWidgets.get(view.peerId);
    if (prev) {
      editor.removeContentWidget(prev);
      this.peerWidgets.delete(view.peerId);
    }
    if (!view.isRecent && view.status !== 'typing') return;

    const node = document.createElement('div');
    node.className = 'rc-collab-cursor-tag' + (view.status === 'typing' ? ' is-typing' : '');
    node.style.setProperty('--rc-peer-color', view.color || '#34D399');
    const nameSpan = document.createElement('span');
    nameSpan.className = 'rc-ct-name';
    nameSpan.textContent = view.deviceName;
    node.appendChild(nameSpan);
    if (view.status === 'typing') {
      const stateSpan = document.createElement('span');
      stateSpan.className = 'rc-ct-state';
      stateSpan.textContent = i18nT('note.collab.typing');
      node.appendChild(stateSpan);
    }

    const widget: IContentWidget = {
      getId: () => `rc.collab.peer.${view.peerId}`,
      getDomNode: () => node,
      getPosition: () => ({
        position: { lineNumber: line, column },
        preference: [
          monacoApi.editor.ContentWidgetPositionPreference.ABOVE,
          monacoApi.editor.ContentWidgetPositionPreference.BELOW,
        ],
      }),
      allowEditorOverflow: true,
    };
    editor.addContentWidget(widget);
    this.peerWidgets.set(view.peerId, widget);
  }

  private clearPeerWidgets(): void {
    if (!this.editor) {
      this.peerWidgets.clear();
      return;
    }
    for (const w of this.peerWidgets.values()) {
      this.editor.removeContentWidget(w);
    }
    this.peerWidgets.clear();
  }
}
