import { invoke } from '@tauri-apps/api/tauri';

export interface CodexModelOption {
  id: string;
  display_name: string;
  is_default: boolean;
  supports_images?: boolean | null;
}

export interface CodexHarnessStatus {
  available: boolean;
  binary_path: string | null;
  version: string | null;
  authenticated: boolean;
  account_label: string | null;
  default_model: string | null;
  models: CodexModelOption[];
  error: string | null;
}

export interface CodexNewsArticleContext {
  id: string;
  title: string;
  desc: string;
  content_md: string;
  source: string;
  url: string;
  tags: string[];
  published_label: string;
}

export interface CodexThreadStarted {
  thread_id: string;
  model: string | null;
}

export interface CodexTurnStarted {
  thread_id: string;
  turn_id: string;
}

export interface CodexNewsStreamEvent {
  kind:
    | 'turn_started'
    | 'delta'
    | 'reasoning_delta'
    | 'activity'
    | 'item_done'
    | 'turn_completed'
    | 'thread_closed'
    | 'error'
    | string;
  thread_id: string;
  turn_id: string;
  item_id: string | null;
  text: string | null;
  status: string | null;
  error: string | null;
}

export const CodexNewsApi = {
  status: () => invoke<CodexHarnessStatus>('codex_harness_status'),
  probe: () => invoke<CodexHarnessStatus>('codex_harness_probe'),
  startThread: (article: CodexNewsArticleContext, model: string | null, persist_history: boolean) =>
    invoke<CodexThreadStarted>('codex_news_start_thread', { article, model, persist_history }),
  predict: (thread_id: string, turn_id: string) =>
    invoke<string | null>('codex_news_predict', { thread_id, turn_id }),
  cancelPrediction: (thread_id: string, turn_id: string) =>
    invoke<void>('codex_news_cancel_prediction', { thread_id, turn_id }),
  sendTurn: (
    thread_id: string,
    message: string,
    model: string | null = null,
    effort: string | null = null,
    images: string[] = [],
  ) => invoke<CodexTurnStarted>('codex_news_send_turn', { thread_id, message, model, effort, images }),
  interrupt: (thread_id: string, turn_id: string) =>
    invoke<void>('codex_news_interrupt', { thread_id, turn_id }),
  closeThread: (thread_id: string) =>
    invoke<void>('codex_news_close_thread', { thread_id }),
};
