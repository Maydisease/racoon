import { Injectable } from '@angular/core';
import { invoke } from '@tauri-apps/api/tauri';

const RACOON_ASSET_ORIGIN = 'racoon-asset://localhost';

export interface LocalNewsItem {
  id: string;
  seq: number;
  agent_id: string;
  agent_name: string;
  title: string;
  desc: string;
  content_md: string;
  url: string;
  source: string;
  tags: string[];
  cover_url: string;
  cover_media_id: string;
  cover_ai: boolean;
  cover_local_key: string;
  cover_status: 'none' | 'pending' | 'ready' | 'failed' | string;
  published_at: number;
  created_at: number;
  is_read: boolean;
  is_saved_note: boolean;
  is_dismissed: boolean;
}

export interface NewsListResponse {
  items: LocalNewsItem[];
  total_count: number;
  unread_count: number;
  all_tags: string[];
}

export interface NewsConnectionStatus {
  configured: boolean;
  mode: 'cloud_sync' | 'custom' | 'none' | string;
  endpoint_url: string;
  custom_endpoint_url: string;
  has_custom_key: boolean;
  cloud_sync_enabled: boolean;
  cloud_sync_initialized: boolean;
  last_seq: number;
  last_sync_at: number;
  unresolved_reports_count: number;
}

export interface NewsSyncResult {
  ok: boolean;
  fetched_count: number;
  inserted_count: number;
  covers_cached: number;
  latest_seq: number;
  unresolved_reports_count: number;
  profile_version: number;
  synced_at: number;
}

export interface NewsCoverBase64 {
  mime: string;
  data_b64: string;
  ext: string;
}

export interface NewsProfile {
  version: number;
  interests: string[];
  dislikes: string[];
  note: string;
  updated_at: number;
}

export interface NewsProfileChange {
  id: number;
  from_version: number;
  to_version: number;
  added: string[];
  removed: string[];
  dislikes_added: string[];
  dislikes_removed: string[];
  note_changed: boolean;
  created_at: number;
}

export interface NewsProfileResponse {
  ok: boolean;
  profile: NewsProfile;
  recent_changes: NewsProfileChange[];
  has_r2: boolean;
}

export interface NewsAgentSummary {
  id: string;
  name: string;
  key_prefix: string;
  enabled: boolean;
  revoked: boolean;
  onboard_status: 'pending' | 'claimed' | 'expired' | 'revoked' | string;
  last_seen_profile_version: number;
  push_count: number;
  consecutive_errors: number;
  last_error_code: string;
  last_error_at: number;
  last_push_at: number;
  last_context_at: number;
  created_at: number;
}

export interface NewsOnboardBundle {
  ok: boolean;
  agent?: {
    id: string;
    name: string;
    key_prefix: string;
    onboard_status: string;
    created_at: number;
  };
  agent_id?: string;
  key_prefix?: string;
  onboard_url: string;
  copy_prompt: string;
  readme_fallback: string;
  expires_at: number;
}

export interface NewsReportItem {
  id: string;
  agent_id: string;
  agent_name: string;
  level: 'info' | 'warn' | 'error' | string;
  code: string;
  summary: string;
  detail: string;
  resolved: boolean;
  created_at: number;
}

export interface NewsAgentErrorItem {
  id: number;
  agent_id: string;
  agent_name: string;
  endpoint: string;
  code: string;
  field: string;
  message: string;
  created_at: number;
}

export interface NewsReportsResponse {
  ok: boolean;
  reports: NewsReportItem[];
  errors: NewsAgentErrorItem[];
}

@Injectable({ providedIn: 'root' })
export class NewsApi {
  getCoverAssetUrl(item: LocalNewsItem): string | null {
    if (item.cover_status === 'ready' && item.cover_local_key) {
      return `${RACOON_ASSET_ORIGIN}/news-cover/${encodeURIComponent(item.cover_local_key)}`;
    }
    return null;
  }

  getConnectionStatus(): Promise<NewsConnectionStatus> {
    return invoke<NewsConnectionStatus>('news_get_connection_status');
  }

  saveCustomConfig(endpointUrl: string, clientKey: string): Promise<NewsConnectionStatus> {
    return invoke<NewsConnectionStatus>('news_save_custom_config', {
      endpoint_url: endpointUrl,
      client_key: clientKey,
    });
  }

  syncNow(): Promise<NewsSyncResult> {
    return invoke<NewsSyncResult>('news_sync_now');
  }

  listLocal(params?: {
    tag?: string | null;
    unreadOnly?: boolean;
    limit?: number;
    offset?: number;
  }): Promise<NewsListResponse> {
    return invoke<NewsListResponse>('news_list_local', {
      tag: params?.tag || null,
      unread_only: Boolean(params?.unreadOnly),
      limit: params?.limit ?? 80,
      offset: params?.offset ?? 0,
    });
  }

  getItem(id: string): Promise<LocalNewsItem | null> {
    return invoke<LocalNewsItem | null>('news_get_item', { id });
  }

  markRead(id: string, isRead: boolean): Promise<void> {
    return invoke<void>('news_mark_read', { id, is_read: isRead });
  }

  markAllRead(): Promise<void> {
    return invoke<void>('news_mark_all_read');
  }

  markSavedNote(id: string): Promise<void> {
    return invoke<void>('news_mark_saved_note', { id });
  }

  readCoverBase64(coverLocalKey: string): Promise<NewsCoverBase64 | null> {
    return invoke<NewsCoverBase64 | null>('news_read_cover_base64', {
      cover_local_key: coverLocalKey,
    });
  }

  readInlineImage(articleId: string, url: string): Promise<NewsCoverBase64 | null> {
    return invoke<NewsCoverBase64 | null>('news_read_inline_image', { article_id: articleId, url });
  }

  dislikeItem(id: string, reason?: string): Promise<void> {
    return invoke<void>('news_dislike_item', {
      id,
      reason: reason || null,
    });
  }

  getProfile(): Promise<NewsProfileResponse> {
    return invoke<NewsProfileResponse>('news_get_profile');
  }

  saveProfile(interests: string[], dislikes: string[], note: string): Promise<{
    ok: boolean;
    changed: boolean;
    profile: NewsProfile;
  }> {
    return invoke('news_save_profile', { interests, dislikes, note });
  }

  listAgents(): Promise<{ ok: boolean; agents: NewsAgentSummary[] }> {
    return invoke('news_list_agents');
  }

  createAgent(name: string): Promise<NewsOnboardBundle> {
    return invoke<NewsOnboardBundle>('news_create_agent', { name });
  }

  reissueAgent(agentId: string): Promise<NewsOnboardBundle> {
    return invoke<NewsOnboardBundle>('news_reissue_agent', { agent_id: agentId });
  }

  revokeAgent(agentId: string): Promise<{ ok: boolean; agent_id: string }> {
    return invoke('news_revoke_agent', { agent_id: agentId });
  }

  listReports(): Promise<NewsReportsResponse> {
    return invoke<NewsReportsResponse>('news_list_reports');
  }

  resolveReport(reportId: string): Promise<{ ok: boolean; id: string }> {
    return invoke('news_resolve_report', { report_id: reportId });
  }
}
