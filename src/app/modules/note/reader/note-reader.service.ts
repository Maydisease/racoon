import {Injectable} from '@angular/core';
import {Router} from '@angular/router';
import {BehaviorSubject, Subject} from 'rxjs';
import {invoke} from '@tauri-apps/api/tauri';
import {open as openFileDialog} from '@tauri-apps/api/dialog';
import {db, NoteItem} from '../../../share/services/db.service';
import {MarkdownService} from '../../../share/services/markdown.service';
import {ImagePanelMangeService} from '../imagePanelManage/imagePanelMange.service';
import {AsyncNoteToMainThreadService} from '../../../share/services/asyncNoteToMainThread.service';
import {ListBarService} from '../listBar/listBar.service';
import {HashUtil} from '../../../share/utils/hash.util';
import {Invoke} from '../../../share/services/invokeInterface.service';
import {FileUtil} from '../../../share/utils/file.util';
import {I18nService, i18nT} from '../../../share/i18n';

export interface MdReaderFilePayload {
  path: string;
  dir_path: string;
  file_name: string;
  title: string;
  content: string;
  size_bytes: number;
  modified_ms: number;
  created_ms: number;
}

export interface MdReaderBatchResult {
  payloads: MdReaderFilePayload[];
  errors: string[];
}

export interface MdReaderAssetPayload {
  data_url: string;
  mime: string;
  file_name: string;
  resolved_path: string;
}

export interface MdDefaultAppStatus {
  is_bundled_app: boolean;
  bundle_id: string;
  current_handler: string | null;
  is_default: boolean;
  message: string | null;
}

export interface ReaderDocument {
  id: string;
  docKey: string;
  title: string;
  fileName: string;
  content: string;
  path?: string;
  dirPath?: string;
  sizeBytes?: number;
  modifiedMs?: number;
  createdMs?: number;
  isDiskFile: boolean;
}

const MD_EXT_RE = /\.(md|markdown|mdown|mkd|mkdn)$/i;

function stripMdExt(fileName: string): string {
  return fileName.replace(MD_EXT_RE, '').trim();
}

function extractFirstHeading(content: string): string {
  const m = content.match(/^\s*#\s+(.+?)\s*#*$/m);
  return m?.[1]?.trim() || '';
}

function deriveTitle(fileName: string, content: string): string {
  const stem = stripMdExt(fileName);
  if (stem) {
    return stem;
  }
  return extractFirstHeading(content) || i18nT('note.unnamedDoc');
}

@Injectable({providedIn: 'root'})
export class NoteReaderService {

  private isOpenSubject = new BehaviorSubject<boolean>(false);
  private docsSubject = new BehaviorSubject<ReaderDocument[]>([]);
  private activeIdSubject = new BehaviorSubject<string | null>(null);
  private savingSubject = new BehaviorSubject<boolean>(false);

  public readonly isOpen$ = this.isOpenSubject.asObservable();
  public readonly docs$ = this.docsSubject.asObservable();
  public readonly activeId$ = this.activeIdSubject.asObservable();
  public readonly saving$ = this.savingSubject.asObservable();
  public readonly toast$ = new Subject<{ text: string; tone?: 'success' | 'info' | 'error' }>();

  private docSeq = 0;

  constructor(
    private router: Router,
    private markdownService: MarkdownService,
    private imagePanelManageService: ImagePanelMangeService,
    private asyncNoteToMainThreadService: AsyncNoteToMainThreadService,
    private listBarService: ListBarService,
    private i18n: I18nService,
  ) {}

  get isOpen(): boolean {
    return this.isOpenSubject.value;
  }

  get docs(): ReaderDocument[] {
    return this.docsSubject.value;
  }

  public getReturnLabelKey(): string {
    const path = (this.router.url || '').split('?')[0];
    if (path.startsWith('/whiteboard')) return 'note.reader.backWhiteboard';
    if (path.startsWith('/vault')) return 'note.reader.backVault';
    if (path.startsWith('/transform')) return 'note.reader.backTransform';
    if (path.startsWith('/setting')) return 'note.reader.backSetting';
    if (path.startsWith('/note/audit')) return 'note.reader.backAudit';
    if (path.startsWith('/note')) return 'note.reader.backNote';
    return 'note.reader.backApp';
  }

  public getReturnLabel(): string {
    return this.i18n.t(this.getReturnLabelKey());
  }

  get activeDoc(): ReaderDocument | null {
    const id = this.activeIdSubject.value;
    if (!id) {
      return this.docs[0] ?? null;
    }
    return this.docs.find((d) => d.id === id) ?? this.docs[0] ?? null;
  }

  get isSaving(): boolean {
    return this.savingSubject.value;
  }

  public isMarkdownFileName(name: string): boolean {
    return MD_EXT_RE.test((name || '').trim());
  }

  public hasMarkdownFile(files: FileList | File[] | null | undefined): boolean {
    if (!files) {
      return false;
    }
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      if (f && this.isMarkdownFileName(f.name)) {
        return true;
      }
    }
    return false;
  }

  public showTransitionMask(fileName?: string, subtitle?: string): void {
    try {
      (window as any).__racoonShowReaderMask?.(fileName || '', subtitle || '');
    } catch {
    }
  }

  public hideTransitionMask(minHoldMs = 150): void {
    try {
      (window as any).__racoonHideReaderMask?.(minHoldMs);
    } catch {
    }
  }

  /**
   * 让出主线程直至浏览器完成一次合成帧绘制，确保加载遮罩动画先显现在屏幕上再执行重解析。
   */
  public waitForMaskPaint(): Promise<void> {
    return new Promise((resolve) => {
      requestAnimationFrame(() => {
        setTimeout(resolve, 0);
      });
    });
  }

  private syncOpenStateToBackend(): void {
    const isOpen = this.isOpenSubject.value;
    const docs = isOpen
      ? this.docsSubject.value
          .filter(
            (d) =>
              d.isDiskFile &&
              !!d.path &&
              typeof d.sizeBytes === 'number' &&
              typeof d.modifiedMs === 'number',
          )
          .map((d) => ({
            path: d.path!,
            size_bytes: d.sizeBytes!,
            modified_ms: d.modifiedMs!,
          }))
      : [];
    const active = isOpen ? this.activeDoc : null;
    const activePath = active?.isDiskFile && active.path ? active.path : null;
    void invoke('md_reader_sync_open_state', {
      is_open: isOpen,
      active_path: activePath,
      docs,
    }).catch(() => {
      // Ignore outside Tauri runtime (e.g., standalone WKWebView harness)
    });
  }

  public activateDocByPath(path: string): boolean {
    if (!path) {
      return false;
    }
    const target = this.docs.find((d) => d.isDiskFile && d.path === path);
    if (!target) {
      return false;
    }
    const alreadyActiveAndOpen = this.isOpen && this.activeDoc?.id === target.id;
    this.activeIdSubject.next(target.id);
    this.openOverlay();
    this.syncOpenStateToBackend();
    if (alreadyActiveAndOpen) {
      this.hideTransitionMask(0);
    }
    return true;
  }

  public openFromPayloads(payloads: MdReaderFilePayload[], errors: string[] = []): boolean {
    if (errors?.length) {
      this.toast$.next({text: errors[0], tone: 'error'});
    }
    if (!payloads || !payloads.length) {
      this.hideTransitionMask(0);
      return false;
    }

    const prevOpen = this.isOpen;
    const prevActive = this.activeDoc;
    let lastOpenedId: string | null = null;
    const nextDocs = [...this.docs];

    for (const payload of payloads) {
      const existingIdx = nextDocs.findIndex((d) => d.path === payload.path);
      const docId = existingIdx >= 0 ? nextDocs[existingIdx].id : `disk-${++this.docSeq}`;
      const doc: ReaderDocument = {
        id: docId,
        docKey: `${docId}::${payload.modified_ms}::${payload.size_bytes}`,
        title: payload.title || deriveTitle(payload.file_name, payload.content),
        fileName: payload.file_name,
        content: payload.content,
        path: payload.path,
        dirPath: payload.dir_path,
        sizeBytes: payload.size_bytes,
        modifiedMs: payload.modified_ms,
        createdMs: payload.created_ms,
        isDiskFile: true,
      };
      if (existingIdx >= 0) {
        nextDocs[existingIdx] = doc;
      } else {
        nextDocs.push(doc);
      }
      lastOpenedId = doc.id;
    }

    if (!lastOpenedId) {
      this.hideTransitionMask(0);
      return false;
    }

    const targetDoc = nextDocs.find((d) => d.id === lastOpenedId) ?? null;
    const sameActiveDoc =
      prevOpen &&
      !!prevActive &&
      !!targetDoc &&
      prevActive.id === targetDoc.id &&
      prevActive.docKey === targetDoc.docKey;

    this.docsSubject.next(nextDocs);
    this.activeIdSubject.next(lastOpenedId);
    this.openOverlay();
    this.syncOpenStateToBackend();
    if (sameActiveDoc) {
      this.hideTransitionMask(0);
    }
    return true;
  }

  public async openFromDiskPaths(paths: string[]): Promise<boolean> {
    const validPaths = (paths || []).filter((p) => !!p && this.isMarkdownFileName(p));
    if (!validPaths.length) {
      this.hideTransitionMask(0);
      return false;
    }

    const firstName = validPaths[0].split('/').pop() || '';
    this.showTransitionMask(firstName);
    await this.waitForMaskPaint();

    const payloads: MdReaderFilePayload[] = [];
    const errors: string[] = [];

    for (const filePath of validPaths) {
      try {
        const payload = await invoke<MdReaderFilePayload>('md_reader_read_file', {path: filePath});
        payloads.push(payload);
      } catch (err: any) {
        errors.push(typeof err === 'string' ? err : this.i18n.t('note.reader.openErr', {path: filePath}));
      }
    }

    return this.openFromPayloads(payloads, errors);
  }

  public async openFromDroppedFiles(fileList: FileList | File[]): Promise<boolean> {
    const mdFiles = Array.from(fileList || []).filter((f) => this.isMarkdownFileName(f.name));
    if (!mdFiles.length) {
      return false;
    }

    this.showTransitionMask(mdFiles[0].name);
    await this.waitForMaskPaint();

    const prevOpen = this.isOpen;
    const prevActive = this.activeDoc;
    let lastOpenedId: string | null = null;
    const nextDocs = [...this.docs];

    for (const file of mdFiles) {
      try {
        let content = await file.text();
        if (content.startsWith('\uFEFF')) {
          content = content.slice(1);
        }
        const sig = `${file.name}::${file.size}::${file.lastModified}`;
        const existingIdx = nextDocs.findIndex(
          (d) => !d.isDiskFile && `${d.fileName}::${d.sizeBytes}::${d.modifiedMs}` === sig,
        );
        const docId = existingIdx >= 0 ? nextDocs[existingIdx].id : `drop-${++this.docSeq}`;
        const doc: ReaderDocument = {
          id: docId,
          docKey: `${docId}::${file.lastModified || 0}::${file.size}`,
          title: deriveTitle(file.name, content),
          fileName: file.name,
          content,
          sizeBytes: file.size,
          modifiedMs: file.lastModified || Date.now(),
          createdMs: file.lastModified || Date.now(),
          isDiskFile: false,
        };
        if (existingIdx >= 0) {
          nextDocs[existingIdx] = doc;
        } else {
          nextDocs.push(doc);
        }
        lastOpenedId = doc.id;
      } catch {
        this.toast$.next({text: this.i18n.t('note.reader.readErr', {name: file.name}), tone: 'error'});
      }
    }

    if (!lastOpenedId) {
      this.hideTransitionMask(0);
      return false;
    }

    const targetDoc = nextDocs.find((d) => d.id === lastOpenedId) ?? null;
    const sameActiveDoc =
      prevOpen &&
      !!prevActive &&
      !!targetDoc &&
      prevActive.id === targetDoc.id &&
      prevActive.docKey === targetDoc.docKey;

    this.docsSubject.next(nextDocs);
    this.activeIdSubject.next(lastOpenedId);
    this.openOverlay();
    this.syncOpenStateToBackend();
    if (sameActiveDoc) {
      this.hideTransitionMask(0);
    }
    return true;
  }

  public async openLocalFilePicker(): Promise<void> {
    try {
      const selected = await openFileDialog({
        multiple: true,
        title: this.i18n.t('note.reader.pickerTitle'),
        filters: [
          {
            name: 'Markdown',
            extensions: ['md', 'markdown', 'mdown', 'mkd', 'mkdn'],
          },
        ],
      });
      if (!selected) {
        return;
      }
      const paths = Array.isArray(selected) ? selected : [selected];
      await this.openFromDiskPaths(paths);
    } catch {
      // ignore dialog cancel
    }
  }

  public selectDoc(id: string): void {
    if (this.docs.some((d) => d.id === id)) {
      this.activeIdSubject.next(id);
      this.syncOpenStateToBackend();
    }
  }

  public openOverlay(): void {
    if (!this.isOpenSubject.value) {
      this.isOpenSubject.next(true);
    }
  }

  public closeDoc(id: string): void {
    const next = this.docs.filter((d) => d.id !== id);
    this.docsSubject.next(next);
    if (this.activeIdSubject.value === id) {
      this.activeIdSubject.next(next[next.length - 1]?.id ?? null);
    }
    if (!next.length) {
      this.isOpenSubject.next(false);
    }
    this.syncOpenStateToBackend();
  }

  public exitReader(): void {
    this.hideTransitionMask(0);
    this.isOpenSubject.next(false);
    this.docsSubject.next([]);
    this.activeIdSubject.next(null);
    this.syncOpenStateToBackend();
  }

  public async reloadActiveDoc(): Promise<void> {
    const doc = this.activeDoc;
    if (!doc?.path) {
      return;
    }
    try {
      const payload = await invoke<MdReaderFilePayload>('md_reader_read_file', {path: doc.path});
      const updated: ReaderDocument = {
        ...doc,
        docKey: `${doc.id}::${payload.modified_ms}::${payload.size_bytes}::${Date.now()}`,
        title: payload.title || deriveTitle(payload.file_name, payload.content),
        fileName: payload.file_name,
        content: payload.content,
        sizeBytes: payload.size_bytes,
        modifiedMs: payload.modified_ms,
        createdMs: payload.created_ms,
      };
      const next = this.docs.map((d) => (d.id === doc.id ? updated : d));
      this.docsSubject.next(next);
      this.syncOpenStateToBackend();
      this.toast$.next({text: this.i18n.t('note.reader.reloaded'), tone: 'info'});
    } catch (err: any) {
      this.toast$.next({
        text: typeof err === 'string' ? err : this.i18n.t('note.reader.reloadErr'),
        tone: 'error',
      });
    }
  }

  public async revealActiveDocInFinder(): Promise<void> {
    const doc = this.activeDoc;
    if (!doc?.path) {
      return;
    }
    try {
      await invoke('md_reader_reveal_in_finder', {path: doc.path});
    } catch (err: any) {
      this.toast$.next({
        text: typeof err === 'string' ? err : this.i18n.t('note.reader.finderErr'),
        tone: 'error',
      });
    }
  }

  public async saveActiveToNote(): Promise<number | null> {
    const doc = this.activeDoc;
    if (!doc || this.savingSubject.value) {
      return null;
    }
    this.savingSubject.next(true);
    try {
      await db.ready();

      let finalContent = doc.content;
      if (doc.dirPath) {
        finalContent = await this.importLocalImagesIntoDb(finalContent, doc.dirPath);
      }

      const {desc, thumbHash} = await this.markdownService.getInfo(finalContent);
      const now = Date.now();
      const noteHash = HashUtil.create();
      const title = (doc.title || deriveTitle(doc.fileName, finalContent)).trim() || this.i18n.t('note.unnamed');

      const newNote: NoteItem = {
        title,
        content: finalContent,
        contentHash: HashUtil.get(finalContent),
        desc,
        thumbHash,
        hash: noteHash,
        createDate: now,
        updateDate: now,
        lastVisitDate: now,
        isDelete: false,
      };

      const savedNote = await new Promise<NoteItem>((resolve) => {
        db.add('note', newNote, (created) => resolve(created));
      });

      this.asyncNoteToMainThreadService.add(savedNote);
      this.asyncNoteToMainThreadService.update(savedNote);
      await this.listBarService.getNoteList();

      if (savedNote.hash && finalContent) {
        const plain = this.markdownService.getPlaintext(finalContent).replace(/#/g, '');
        if (plain) {
          void Invoke.send<any, any>('note_tags_generate_tags', {
            note_hash: savedNote.hash,
            content: plain,
          });
        }
      }

      // Remove from temporary reader list now that it lives in Notes
      const remaining = this.docs.filter((d) => d.id !== doc.id);
      this.docsSubject.next(remaining);
      this.activeIdSubject.next(remaining[remaining.length - 1]?.id ?? null);
      this.isOpenSubject.next(false);
      this.syncOpenStateToBackend();

      if (savedNote.id) {
        await this.router.navigate(['/note', savedNote.id], {
          queryParams: {isContentPreview: 1},
        });
        this.toast$.next({text: this.i18n.t('note.reader.savedToast'), tone: 'success'});
        return savedNote.id;
      }
      return null;
    } catch {
      this.toast$.next({text: this.i18n.t('note.reader.saveErr'), tone: 'error'});
      return null;
    } finally {
      this.savingSubject.next(false);
    }
  }

  private async importLocalImagesIntoDb(markdown: string, baseDir: string): Promise<string> {
    const localSrcSet = new Set<string>();
    const mdImgRe = /!\[[^\]]*]\(\s*(?:<([^>]+)>|([^)\s]+))(?:\s+["'][^"']*["'])?\s*\)/g;
    let m: RegExpExecArray | null;
    while ((m = mdImgRe.exec(markdown)) !== null) {
      const raw = (m[1] || m[2] || '').trim();
      if (this.isCandidateLocalImageSrc(raw)) {
        localSrcSet.add(raw);
      }
    }
    const htmlImgRe = /<img\b[^>]*\bsrc=["']([^"']+)["'][^>]*>/gi;
    while ((m = htmlImgRe.exec(markdown)) !== null) {
      const raw = (m[1] || '').trim();
      if (this.isCandidateLocalImageSrc(raw)) {
        localSrcSet.add(raw);
      }
    }

    if (!localSrcSet.size) {
      return markdown;
    }

    const replacements = new Map<string, string>();
    for (const rawSrc of localSrcSet) {
      try {
        const asset = await invoke<MdReaderAssetPayload>('md_reader_read_local_asset', {
          base_dir: baseDir,
          src: rawSrc,
        });
        if (!asset?.data_url) {
          continue;
        }
        // Only raster formats supported by ImagePanelMangeService can be imported as FileItem
        if (!/^image\/(jpeg|jpg|png|gif|webp)$/i.test(asset.mime)) {
          continue;
        }
        const file = FileUtil.base64ToFile(asset.data_url, asset.file_name, asset.mime);
        const uploaded = await this.imagePanelManageService.uploadImageFiles([file]);
        if (uploaded[0]?.hash) {
          replacements.set(rawSrc, uploaded[0].hash);
        }
      } catch {
        // Keep original src if local file cannot be read
      }
    }

    if (!replacements.size) {
      return markdown;
    }

    let out = markdown;
    for (const [rawSrc, hash] of replacements.entries()) {
      const escaped = rawSrc.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      out = out.replace(new RegExp(`(!\\[[^\\]]*]\\(\\s*<?)${escaped}(>?)(?=\\s|\\))`, 'g'), `$1${hash}$2`);
      out = out.replace(new RegExp(`(<img\\b[^>]*\\bsrc=["'])${escaped}(["'])`, 'gi'), `$1${hash}$2`);
    }
    return out;
  }

  private isCandidateLocalImageSrc(src: string): boolean {
    if (!src) {
      return false;
    }
    if (/^(https?:|data:|blob:|mailto:|#)/i.test(src)) {
      return false;
    }
    return /\.(png|jpe?g|gif|webp|svg|bmp|ico|avif)(\?.*)?(#.*)?$/i.test(src);
  }

  public async getDefaultAppStatus(): Promise<MdDefaultAppStatus> {
    return invoke<MdDefaultAppStatus>('md_reader_get_default_app_status');
  }

  public async setAsDefaultApp(): Promise<MdDefaultAppStatus> {
    return invoke<MdDefaultAppStatus>('md_reader_set_default_app');
  }
}
