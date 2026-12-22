import {invoke} from '@tauri-apps/api/tauri';
import {i18nT} from '../../share/i18n';

export interface VaultError {
  code: string;
  message: string;
  retry_after_secs: number | null;
}

export interface VaultStatus {
  initialized: boolean;
  unlocked: boolean;
  session_id: string | null;
  has_recovery: boolean;
  touch_id_available: boolean;
  touch_id_enabled: boolean;
  auto_lock_secs: number;
  clipboard_clear_secs: number;
  retry_after_secs: number;
}

export interface ItemSummary {
  id: string;
  title: string;
  username: string;
  host: string;
  urls: string[];
  fields: FieldView[];
  tags: string[];
  favorite: boolean;
  has_password: boolean;
  has_totp: boolean;
  created_at: number;
  updated_at: number;
  deleted_at: number | null;
}

export interface FieldView {
  label: string;
  value: string | null;
  hidden: boolean;
}

export interface Strength {
  score: number;
  crack_time: string;
}

export interface ItemDetail extends ItemSummary {
  notes: string;
  password_strength: Strength | null;
  password_changed_at: number;
  history: number[];
}

export interface CustomField {
  label: string;
  value: string;
  hidden: boolean;
}

export interface ItemInput {
  id: string | null;
  title: string;
  username: string;
  password: string;
  urls: string[];
  notes: string;
  totp: string;
  fields: CustomField[];
  tags: string[];
  favorite: boolean;
}

export interface ImportDraft {
  id: string;
  source_start: number;
  item: ItemInput;
}

export interface ImportReview {
  id: number;
  start: number;
  end: number;
}

export interface ImportBatch {
  revision: number;
  scanned_bytes: number;
  total_bytes: number;
  done: boolean;
  drafts: ImportDraft[];
  reviews: ImportReview[];
}

export interface DeepSeekSettings {
  base_url: string;
  model: string;
  system_prompt: string;
  configured: boolean;
}

export interface TotpCode {
  code: string;
  period: number;
  remaining: number;
}

export interface AuditEntry {
  id: string;
  title: string;
  username: string;
  score: number;
  password_changed_at: number;
}

export interface AuditReport {
  total: number;
  weak: AuditEntry[];
  reused: AuditEntry[][];
  old: AuditEntry[];
}

export interface GeneratorOptions {
  length: number;
  lowercase: boolean;
  uppercase: boolean;
  digits: boolean;
  symbols: boolean;
  exclude_ambiguous: boolean;
}

export interface GeneratedPassword {
  password: string;
  strength: Strength;
}

export interface LayoutEntry {
  id: string;
  col?: number;
  row?: number;
  position?: CanvasPosition;
}

export interface CanvasPosition {
  x: number;
  y: number;
  z: number;
}

export interface SetupResult {
  recovery_key: string | null;
}

export interface CopyResult {
  clear_after_secs: number | null;
}

export interface QuickFillGlassStyle {
  material: 'popover' | 'hud' | 'menu' | 'sidebar' | 'under_window';
  appearance: 'dark' | 'vibrant_dark';
  tint_opacity: number;
  border_opacity: number;
  top_sheen: number;
  grain_opacity: number;
  corner_radius: number;
  row_highlight: number;
  animation: 'genie' | 'spring' | 'none';
  anim_duration_ms: number;
  warp_strength: number;
}

export interface QuickFillConfig {
  enabled: boolean;
  shortcut: string;
  require_touch_id_on_fill: boolean;
  auto_submit: boolean;
  glass: QuickFillGlassStyle;
}

export interface TargetAppContext {
  pid: number;
  bundle_id: string;
  app_name: string;
  page_url: string | null;
  page_host: string | null;
}

export interface QuickFillItem {
  id: string;
  title: string;
  username: string;
  host: string;
  has_password: boolean;
  has_totp: boolean;
  favorite: boolean;
  tags: string[];
  match_score: number;
  match_reason: string;
}

export interface QuickFillContext {
  status: VaultStatus;
  mode: 'browser' | 'desktop' | 'preview';
  input_kind: QuickFillMode;
  target: TargetAppContext | null;
  accessibility_trusted: boolean;
  require_touch_id_on_fill: boolean;
  auto_submit: boolean;
  shortcut: string;
  glass: QuickFillGlassStyle;
  open_seq: number;
  anchor_u: number;
  from_top: boolean;
  items: QuickFillItem[];
}

export type QuickFillMode = 'user_pass' | 'password' | 'username' | 'totp';

export interface ChromeExtStatus {
  installed_dir: string;
  files_ready: boolean;
  connected: boolean;
  last_seen_secs_ago: number | null;
  bridge_port: number;
}

export function toVaultError(err: unknown): VaultError {
  if (err && typeof err === 'object' && 'code' in err && 'message' in err) {
    return err as VaultError;
  }
  return {code: 'internal', message: i18nT('vault.error.internal'), retry_after_secs: null};
}

function call<T>(command: string, args: Record<string, unknown> = {}): Promise<T> {
  return invoke<T>(command, args).catch((err) => {
    throw toVaultError(err);
  });
}

export const VaultApi = {
  status: () => call<VaultStatus>('vault_status'),
  setup: (master_password: string, with_recovery: boolean) => call<SetupResult>('vault_setup', {master_password, with_recovery}),
  unlock: (master_password: string) => call<void>('vault_unlock', {master_password}),
  unlockTouchId: () => call<void>('vault_unlock_touch_id'),
  enableTouchId: () => call<void>('vault_enable_touch_id'),
  disableTouchId: () => call<void>('vault_disable_touch_id'),
  recover: (recovery_key: string, new_master_password: string) => call<void>('vault_recover', {recovery_key, new_master_password}),
  lock: () => call<void>('vault_lock'),
  touch: () => call<void>('vault_touch'),
  changeMasterPassword: (current_password: string, new_password: string) => call<void>('vault_change_master_password', {current_password, new_password}),
  createRecoveryKey: (master_password: string) => call<string>('vault_create_recovery_key', {master_password}),
  updateSettings: (auto_lock_secs: number, clipboard_clear_secs: number) => call<void>('vault_update_settings', {auto_lock_secs, clipboard_clear_secs}),
  list: () => call<ItemSummary[]>('vault_list'),
  getItem: (id: string) => call<ItemDetail>('vault_get_item', {id}),
  getItemForEdit: (id: string) => call<ItemInput>('vault_get_item_for_edit', {id}),
  saveItem: (item: ItemInput) => call<string>('vault_save_item', {item}),
  deepSeekSettings: () => call<DeepSeekSettings>('vault_deepseek_settings'),
  saveDeepSeekSettings: ({base_url, model, system_prompt}: DeepSeekSettings, api_key: string) =>
    call<DeepSeekSettings>('vault_deepseek_save_settings', {base_url, model, api_key, system_prompt}),
  startImport: (session_id: string, job_id: string, text: string, remote_consent_origin: string | null = null) =>
    call<void>('vault_start_import', {session_id, job_id, text, remote_consent_origin}),
  advanceImport: (session_id: string, job_id: string, revision: number, review: number | null, remote_consent_origin: string | null = null) =>
    call<ImportBatch>('vault_advance_import', {session_id, job_id, revision, review, remote_consent_origin}),
  cancelImport: (session_id: string, job_id: string) =>
    call<void>('vault_cancel_import', {session_id, job_id}),
  importDraft: (session_id: string, {id, item}: ImportDraft) =>
    call<ItemSummary>('vault_import_draft', {session_id, draft_id: id, item}),
  setFavorite: (id: string, favorite: boolean) => call<void>('vault_set_favorite', {id, favorite}),
  setFavoriteItems: (ids: string[], favorite: boolean) => call<number>('vault_set_favorite_items', {ids, favorite}),
  trashItem: (id: string) => call<void>('vault_trash_item', {id}),
  trashItems: (ids: string[]) => call<number>('vault_trash_items', {ids}),
  restoreItem: (id: string) => call<void>('vault_restore_item', {id}),
  restoreItems: (ids: string[]) => call<number>('vault_restore_items', {ids}),
  deleteItem: (id: string) => call<void>('vault_delete_item', {id}),
  deleteItems: (ids: string[]) => call<number>('vault_delete_items', {ids}),
  emptyTrash: () => call<number>('vault_empty_trash'),
  getLayout: () => call<LayoutEntry[]>('vault_get_layout'),
  setLayout: (entries: LayoutEntry[], removed: string[]) => call<void>('vault_set_layout', {entries, removed}),
  seedTestItems: (count: number) => call<number>('vault_seed_test_items', {count}),
  deleteTestItems: () => call<number>('vault_delete_test_items'),
  reveal: (id: string, field: string) => call<string>('vault_reveal', {id, field}),
  copy: (id: string, field: string) => call<CopyResult>('vault_copy', {id, field}),
  copyText: (text: string, sensitive: boolean) => call<CopyResult>('vault_copy_text', {text, sensitive}),
  totp: (id: string) => call<TotpCode>('vault_totp', {id}),
  generatePassword: (options: GeneratorOptions) => call<GeneratedPassword>('vault_generate_password', {options}),
  passwordStrength: (password: string) => call<Strength>('vault_password_strength', {password}),
  audit: () => call<AuditReport>('vault_audit'),
  backupNow: () => call<string>('vault_backup_now'),
  openBackupDir: () => call<void>('vault_open_backup_dir'),
  quickFillGetConfig: () => call<QuickFillConfig>('vault_quick_fill_get_config'),
  quickFillSetConfig: (config: QuickFillConfig) => call<QuickFillConfig>('vault_quick_fill_set_config', {config}),
  quickFillUpdateGlass: (glass: QuickFillGlassStyle) => call<QuickFillGlassStyle>('vault_quick_fill_update_glass', {glass}),
  quickFillTogglePreview: () => call<boolean>('vault_quick_fill_toggle_preview'),
  quickFillReplayAnimation: () => call<boolean>('vault_quick_fill_replay_animation'),
  quickFillCaptureSnapshot: () => call<string>('vault_quick_fill_capture_snapshot'),
  quickFillSetWarpMode: (warping: boolean, alpha = 1.0, activate = false) =>
    call<void>('vault_quick_fill_set_warp_mode', {warping, alpha, activate}),
  quickFillFinishClose: (close_seq: number) =>
    call<void>('vault_quick_fill_finish_close', {close_seq}),
  quickFillCheckAccessibility: () => call<boolean>('vault_quick_fill_check_accessibility'),
  quickFillRequestAccessibility: () => call<boolean>('vault_quick_fill_request_accessibility'),
  quickFillOpen: () => call<void>('vault_quick_fill_open'),
  quickFillDismiss: (restore_focus = true) => call<void>('vault_quick_fill_dismiss', {restore_focus}),
  quickFillResize: (height: number) => call<void>('vault_quick_fill_resize', {height}),
  quickFillGetContext: () => call<QuickFillContext>('vault_quick_fill_get_context'),
  quickFillExecute: (id: string, mode: QuickFillMode, auto_submit_override?: boolean) =>
    call<void>('vault_quick_fill_execute', {id, mode, auto_submit_override: auto_submit_override ?? null}),
  chromeExtStatus: () => call<ChromeExtStatus>('vault_chrome_ext_status'),
  chromeExtInstall: () => call<ChromeExtStatus>('vault_chrome_ext_install'),
  chromeExtRevealDir: () => call<void>('vault_chrome_ext_reveal_dir'),
};
