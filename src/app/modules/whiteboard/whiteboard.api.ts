import {Injectable} from '@angular/core';
import {invoke} from '@tauri-apps/api/tauri';
import {
  FlowchartMigrationReport,
  PdfDocumentMeta,
  QuickStickyNodeData,
  QuickStickyNodeSummary,
  QuickStickyShortcutConfig,
  StickyAttachment,
  StickyColorKey,
  StickyVoiceClip,
  WhiteboardAssetData,
  WhiteboardAssetMeta,
  WhiteboardEmbedProbe,
  WhiteboardExportPackageResult,
  WhiteboardGcResult,
  WhiteboardLinkMeta,
  WhiteboardLocalFileMeta,
  WhiteboardRecord,
  WhiteboardSearchHit,
  WhiteboardSnapshotSummary,
  WhiteboardSummary,
  WhiteboardTransferResult,
} from './whiteboard.types';

@Injectable({providedIn: 'root'})
export class WhiteboardApi {
  /** Session-level gallery cache so switching back to Whiteboard stays instant. */
  cachedBoards: WhiteboardSummary[] | null = null;
  flowchartsMigrated = false;
  ocrIndexed = false;
  cachedQuickStickyShortcut: string | null = null;

  setDisplayRefresh(active: boolean): Promise<void> {
    return invoke<void>('whiteboard_set_display_refresh', {active});
  }

  async list(): Promise<WhiteboardSummary[]> {
    const rows = await invoke<WhiteboardSummary[]>('whiteboard_list');
    this.cachedBoards = rows;
    return rows;
  }

  get(id: string): Promise<WhiteboardRecord> {
    return invoke<WhiteboardRecord>('whiteboard_get', {id});
  }

  create(title?: string): Promise<WhiteboardRecord> {
    return invoke<WhiteboardRecord>('whiteboard_create', {title: title ?? null});
  }

  save(
    id: string,
    title: string,
    viewportJson: string,
    docJson: string,
    nodeCount: number,
    thumbnail?: string,
  ): Promise<WhiteboardSummary> {
    return invoke<WhiteboardSummary>('whiteboard_save', {
      id,
      title,
      viewport_json: viewportJson,
      doc_json: docJson,
      node_count: nodeCount,
      thumbnail: thumbnail ?? null,
    });
  }

  rename(id: string, title: string): Promise<WhiteboardSummary> {
    return invoke<WhiteboardSummary>('whiteboard_rename', {id, title});
  }

  setPinned(id: string, pinned: boolean): Promise<WhiteboardSummary> {
    return invoke<WhiteboardSummary>('whiteboard_set_pinned', {id, pinned});
  }

  duplicate(id: string): Promise<WhiteboardRecord> {
    return invoke<WhiteboardRecord>('whiteboard_duplicate', {id});
  }

  delete(id: string): Promise<void> {
    return invoke<void>('whiteboard_delete', {id});
  }

  saveAsset(base64: string, ext: string): Promise<WhiteboardAssetMeta> {
    return invoke<WhiteboardAssetMeta>('whiteboard_save_asset', {base64, ext});
  }

  readAsset(assetId: string): Promise<WhiteboardAssetData> {
    return invoke<WhiteboardAssetData>('whiteboard_read_asset', {asset_id: assetId});
  }

  gcAssets(): Promise<WhiteboardGcResult> {
    return invoke<WhiteboardGcResult>('whiteboard_gc_assets');
  }

  getQuickStickyBoard(): Promise<WhiteboardRecord> {
    return invoke<WhiteboardRecord>('whiteboard_get_quick_sticky_board');
  }

  spawnQuickSticky(nodeId?: string, color?: StickyColorKey): Promise<string> {
    return invoke<string>('quick_sticky_spawn', {
      node_id: nodeId ?? null,
      color: color ?? null,
    });
  }

  listQuickStickyNodes(): Promise<QuickStickyNodeSummary[]> {
    return invoke<QuickStickyNodeSummary[]>('quick_sticky_list_nodes');
  }

  openMainApp(
    openStickyBoard = true,
    previewAssetId?: string,
    previewName?: string,
  ): Promise<void> {
    return invoke<void>('quick_sticky_open_main_app', {
      open_sticky_board: openStickyBoard,
      preview_asset_id: previewAssetId ?? null,
      preview_name: previewName ?? null,
    });
  }

  getQuickStickyNode(nodeId: string): Promise<QuickStickyNodeData | null> {
    return invoke<QuickStickyNodeData | null>('quick_sticky_get_node', {node_id: nodeId});
  }

  upsertQuickSticky(
    nodeId: string,
    text: string,
    color: StickyColorKey,
    fontSize: number,
    attachments?: StickyAttachment[],
    voiceClips?: StickyVoiceClip[],
  ): Promise<WhiteboardSummary> {
    return invoke<WhiteboardSummary>('quick_sticky_upsert', {
      node_id: nodeId,
      text,
      color,
      font_size: fontSize,
      attachments: attachments ?? [],
      voice_clips: voiceClips ?? [],
    });
  }

  deleteQuickStickyNode(nodeId: string): Promise<WhiteboardSummary> {
    return invoke<WhiteboardSummary>('quick_sticky_delete_node', {node_id: nodeId});
  }

  setQuickStickyAlwaysOnTop(pinned: boolean): Promise<void> {
    return invoke<void>('quick_sticky_set_always_on_top', {pinned});
  }

  getQuickStickyShortcut(): Promise<QuickStickyShortcutConfig> {
    return invoke<QuickStickyShortcutConfig>('quick_sticky_get_shortcut');
  }

  setQuickStickyShortcut(enabled: boolean, shortcut: string): Promise<QuickStickyShortcutConfig> {
    return invoke<QuickStickyShortcutConfig>('quick_sticky_set_shortcut', {enabled, shortcut});
  }

  searchGlobal(query: string): Promise<WhiteboardSearchHit[]> {
    return invoke<WhiteboardSearchHit[]>('whiteboard_search_global', {query});
  }

  ocrAsset(assetId: string): Promise<string> {
    return invoke<string>('whiteboard_ocr_asset', {asset_id: assetId});
  }

  indexMissingOcr(limit = 12): Promise<number> {
    return invoke<number>('whiteboard_index_missing_ocr', {limit});
  }

  transferNodes(
    sourceBoardId: string,
    targetBoardId: string,
    nodeIds: string[],
    removeFromSource: boolean,
  ): Promise<WhiteboardTransferResult> {
    return invoke<WhiteboardTransferResult>('whiteboard_transfer_nodes', {
      source_board_id: sourceBoardId,
      target_board_id: targetBoardId,
      node_ids: nodeIds,
      remove_from_source: removeFromSource,
    });
  }

  listSnapshots(boardId: string): Promise<WhiteboardSnapshotSummary[]> {
    return invoke<WhiteboardSnapshotSummary[]>('whiteboard_list_snapshots', {board_id: boardId});
  }

  createSnapshot(boardId: string, label?: string): Promise<WhiteboardSnapshotSummary> {
    return invoke<WhiteboardSnapshotSummary>('whiteboard_create_snapshot', {
      board_id: boardId,
      label: label ?? null,
    });
  }

  restoreSnapshot(boardId: string, snapshotId: string): Promise<WhiteboardRecord> {
    return invoke<WhiteboardRecord>('whiteboard_restore_snapshot', {
      board_id: boardId,
      snapshot_id: snapshotId,
    });
  }

  exportPackage(boardId: string, filePath: string): Promise<WhiteboardExportPackageResult> {
    return invoke<WhiteboardExportPackageResult>('whiteboard_export_package', {
      board_id: boardId,
      file_path: filePath,
    });
  }

  importPackage(filePath: string): Promise<WhiteboardRecord> {
    return invoke<WhiteboardRecord>('whiteboard_import_package', {file_path: filePath});
  }

  fetchLinkMeta(url: string): Promise<WhiteboardLinkMeta> {
    return invoke<WhiteboardLinkMeta>('whiteboard_fetch_link_meta', {url});
  }

  inspectEmbedUrl(url: string): Promise<WhiteboardEmbedProbe> {
    return invoke<WhiteboardEmbedProbe>('whiteboard_inspect_embed_url', {url});
  }

  openWebWindow(url: string, title?: string): Promise<void> {
    return invoke<void>('whiteboard_open_web_window', {url, title: title || null});
  }

  statLocalFile(path: string): Promise<WhiteboardLocalFileMeta> {
    return invoke<WhiteboardLocalFileMeta>('whiteboard_stat_local_file', {path});
  }

  quicklookFile(path: string): Promise<void> {
    return invoke<void>('whiteboard_quicklook_file', {path});
  }

  openLocalFile(path: string, revealInFinder = false): Promise<void> {
    return invoke<void>('whiteboard_open_local_file', {
      path,
      reveal_in_finder: revealInFinder,
    });
  }

  quicklookAsset(assetId: string, name?: string): Promise<void> {
    return invoke<void>('whiteboard_quicklook_asset', {
      asset_id: assetId,
      name: name ?? null,
    });
  }

  openAsset(assetId: string, name?: string, revealInFinder = false): Promise<void> {
    return invoke<void>('whiteboard_open_asset', {
      asset_id: assetId,
      name: name ?? null,
      reveal_in_finder: revealInFinder,
    });
  }

  inspectPdf(assetId?: string, path?: string): Promise<PdfDocumentMeta> {
    return invoke<PdfDocumentMeta>('whiteboard_pdf_inspect', {
      asset_id: assetId?.trim() || null,
      path: path?.trim() || null,
    });
  }

  prefetchPdfPages(
    assetId: string | undefined,
    path: string | undefined,
    pages: number[],
    width: number,
  ): Promise<number> {
    return invoke<number>('whiteboard_pdf_prefetch', {
      asset_id: assetId?.trim() || null,
      path: path?.trim() || null,
      pages,
      width: Math.round(width),
    });
  }

  renderPdfPage(
    assetId: string | undefined,
    path: string | undefined,
    page: number,
    width: number,
  ): Promise<WhiteboardAssetData> {
    return invoke<WhiteboardAssetData>('whiteboard_pdf_render_page', {
      asset_id: assetId?.trim() || null,
      path: path?.trim() || null,
      page: Math.max(1, Math.round(page)),
      width: Math.max(120, Math.min(2600, Math.round(width))),
    });
  }

  buildPdfPageUrl(
    assetId: string | undefined,
    path: string | undefined,
    page: number,
    width: number,
  ): string {
    const safePage = Math.max(1, Math.round(page));
    const safeWidth = Math.max(120, Math.min(2600, Math.round(width)));
    const aid = (assetId || '').trim();
    if (aid) {
      return `racoon-asset://localhost/wb-pdf/${encodeURIComponent(aid)}/${safePage}?w=${safeWidth}`;
    }
    const p = (path || '').trim();
    if (p) {
      return `racoon-asset://localhost/wb-pdf/__local__/${safePage}?w=${safeWidth}&path=${encodeURIComponent(p)}`;
    }
    return '';
  }

  importLocalImage(path: string): Promise<WhiteboardAssetMeta> {
    return invoke<WhiteboardAssetMeta>('whiteboard_import_local_image', {path});
  }

  migrateFlowcharts(overwriteExisting = false): Promise<FlowchartMigrationReport> {
    return invoke<FlowchartMigrationReport>('whiteboard_migrate_flowcharts', {
      overwrite_existing: overwriteExisting,
    });
  }

  applyCollabUpsert(payload: {
    id: string;
    title?: string;
    kind?: string;
    pinned?: boolean;
    node_count?: number;
    thumbnail?: string;
    viewport_json?: string;
    doc_json?: string;
    created_at?: number;
    updated_at?: number;
  }): Promise<boolean> {
    return invoke<boolean>('whiteboard_apply_collab_upsert', {
      id: payload.id,
      title: payload.title ?? '',
      kind: payload.kind ?? null,
      pinned: payload.pinned ?? null,
      node_count: payload.node_count ?? null,
      thumbnail: payload.thumbnail ?? null,
      viewport_json: payload.viewport_json ?? null,
      doc_json: payload.doc_json ?? null,
      created_at: payload.created_at ?? null,
      updated_at: payload.updated_at ?? null,
    });
  }

  applyCollabDelete(id: string, updatedAt?: number): Promise<boolean> {
    return invoke<boolean>('whiteboard_apply_collab_delete', {
      id,
      updated_at: updatedAt ?? null,
    });
  }

  syncAssetNow(assetId: string): Promise<{ asset_id: string; sha256: string; mime: string; size: number }> {
    return invoke<{ asset_id: string; sha256: string; mime: string; size: number }>('whiteboard_sync_asset_now', {
      asset_id: assetId,
    });
  }

  downloadAssetNow(assetId: string, sha256: string): Promise<boolean> {
    return invoke<boolean>('whiteboard_download_asset_now', {
      asset_id: assetId,
      sha256,
    });
  }
}
