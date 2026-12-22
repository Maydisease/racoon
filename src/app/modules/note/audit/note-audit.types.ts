import {i18nT} from '../../../share/i18n';

export type NoteAuditCategory =
  | 'credential'
  | 'snippet'
  | 'knowledge'
  | 'reference'
  | 'draft'
  | 'junk';

export type NoteAuditTier =
  | 'protected'
  | 'keep'
  | 'review'
  | 'cleanup'
  | 'unscanned';

export interface NoteAuditWeights {
  irreplaceability: number;
  reusability: number;
  signal: number;
  longevity: number;
  redundancy: number;
  activity: number;
}

export interface NoteAuditSettings {
  weights: NoteAuditWeights;
  cleanupThreshold: number;
  keepThreshold: number;
  protectCredentials: boolean;
  protectShortSnippets: boolean;
  redactBeforeSend: boolean;
  enableHabitLearning: boolean;
}

export type AiProviderKind = 'codex' | 'custom' | 'claude' | 'gemini';

export interface NoteLlmConfigView {
  enabled: boolean;
  provider: AiProviderKind | string;
  codexModel: string;
  configured: boolean;
  customConfigured: boolean;
  baseUrl: string;
  model: string;
  hasApiKey: boolean;
  apiKeyMasked: string;
}

export interface NoteLlmConfigInput {
  enabled?: boolean;
  provider?: AiProviderKind | string;
  codexModel?: string;
  baseUrl?: string;
  model?: string;
  apiKey?: string;
  clearApiKey?: boolean;
}

export interface NoteAuditResultRecord {
  noteHash: string;
  noteId?: number | null;
  contentHash: string;
  category: NoteAuditCategory | string;
  irreplaceability: number;
  reusability: number;
  signal: number;
  longevity: number;
  isSensitive: boolean;
  localSecretDetected: boolean;
  hasCodeSnippet: boolean;
  verdict: string;
  actionHint: string;
  protectedByUser: boolean;
  analyzedBy: string;
  updatedAt: number;
}

export interface NoteAuditFeedbackRecord {
  id: number;
  noteHash: string;
  titleHint: string;
  category: string;
  action: 'deleted' | 'protected' | 'restored' | string;
  charCount: number;
  hasCode: boolean;
  irreplaceability: number;
  reusability: number;
  signal: number;
  longevity: number;
  redundancy: number;
  activity: number;
  verdictHint: string;
  contentExcerpt?: string;
  evalStatus?: 'pending' | 'analyzing' | 'llm' | 'local' | 'failed' | string;
  createdAt: number;
}

export interface HabitLogRecord {
  id: number;
  kind: string;
  status: 'running' | 'done' | 'skipped' | 'error' | string;
  title: string;
  detail: string;
  model: string;
  durationMs: number;
  createdAt: number;
}

export interface HabitWorkerStatus {
  running: boolean;
  pendingCount: number;
  currentTask?: string | null;
}

export interface HabitProfile {
  totalSamples: number;
  deletedCount: number;
  protectedCount: number;
  restoredCount: number;
  confidence: number;
  source: 'ai' | 'local' | 'none' | string;
  aiSummary?: string | null;
  personaRules?: string | null;
  aiModel?: string | null;
  aiUpdatedAt?: number | null;
  dimensionScores: NoteAuditWeights;
  effectiveWeights: NoteAuditWeights;
  categoryBias: Record<string, number>;
  traitBias: Record<string, number>;
  rawTraitBias: Record<string, number>;
  mutedTraits: string[];
  keepTraits: string[];
  cleanTraits: string[];
  insights: string[];
  recommendedWeights?: NoteAuditWeights | null;
  recommendationReason?: string | null;
}

export function createEmptyHabitProfile(weights: NoteAuditWeights): HabitProfile {
  return {
    totalSamples: 0,
    deletedCount: 0,
    protectedCount: 0,
    restoredCount: 0,
    confidence: 0,
    source: 'none',
    aiSummary: null,
    personaRules: null,
    aiModel: null,
    aiUpdatedAt: null,
    dimensionScores: {...weights},
    effectiveWeights: {...weights},
    categoryBias: {},
    traitBias: {},
    rawTraitBias: {},
    mutedTraits: [],
    keepTraits: [],
    cleanTraits: [],
    insights: [],
    recommendedWeights: null,
    recommendationReason: null,
  };
}

export interface NoteAuditStateBundle {
  settings: NoteAuditSettings;
  llmConfigured: boolean;
  llmModel: string;
  results: NoteAuditResultRecord[];
  feedback: NoteAuditFeedbackRecord[];
  habitProfile: HabitProfile;
  habitLogs: HabitLogRecord[];
  workerStatus: HabitWorkerStatus;
}

export type NoteAuditScanScope = 'all' | 'stale_30d' | 'short_200';

export interface NoteAuditProgressPayload {
  done: number;
  total: number;
  currentTitle: string;
  noteHash?: string | null;
  record?: NoteAuditResultRecord | null;
  error?: string | null;
  finished: boolean;
  cancelled: boolean;
  skippedCached?: number;
  localFastCount?: number;
  llmCount?: number;
  failedCount?: number;
  stage?: 'local_fast' | 'llm' | 'done' | string;
}

export interface NoteAuditScoredEntry {
  noteId: number;
  noteHash: string;
  title: string;
  content: string;
  desc: string;
  charCount: number;
  visitCount: number;
  updateDate: number;
  createDate: number;
  result: NoteAuditResultRecord | null;
  stale: boolean;
  activityScore: number;
  redundancyScore: number;
  duplicateOfTitle?: string;
  duplicateOfHash?: string;
  traits: string[];
  traitDelta: number;
  categoryDelta: number;
  habitDelta: number;
  finalScore: number;
  tier: NoteAuditTier;
  protectionReason?: string;
  justScannedAt?: number;
}

export interface AuditDimensionMeta {
  key: keyof NoteAuditWeights;
  label: string;
  badge: string;
  desc: string;
  color: string;
}

export const AUDIT_DIMENSIONS: AuditDimensionMeta[] = [
  {
    key: 'irreplaceability',
    get label() { return i18nT('note.audit.dim.irreplaceability.label'); },
    get badge() { return i18nT('note.audit.dim.irreplaceability.badge'); },
    get desc() { return i18nT('note.audit.dim.irreplaceability.desc'); },
    color: '#A78BFA',
  },
  {
    key: 'reusability',
    get label() { return i18nT('note.audit.dim.reusability.label'); },
    get badge() { return i18nT('note.audit.dim.reusability.badge'); },
    get desc() { return i18nT('note.audit.dim.reusability.desc'); },
    color: '#38BDF8',
  },
  {
    key: 'signal',
    get label() { return i18nT('note.audit.dim.signal.label'); },
    get badge() { return i18nT('note.audit.dim.signal.badge'); },
    get desc() { return i18nT('note.audit.dim.signal.desc'); },
    color: '#34D399',
  },
  {
    key: 'longevity',
    get label() { return i18nT('note.audit.dim.longevity.label'); },
    get badge() { return i18nT('note.audit.dim.longevity.badge'); },
    get desc() { return i18nT('note.audit.dim.longevity.desc'); },
    color: '#FBBF24',
  },
  {
    key: 'redundancy',
    get label() { return i18nT('note.audit.dim.redundancy.label'); },
    get badge() { return i18nT('note.audit.dim.redundancy.badge'); },
    get desc() { return i18nT('note.audit.dim.redundancy.desc'); },
    color: '#FB923C',
  },
  {
    key: 'activity',
    get label() { return i18nT('note.audit.dim.activity.label'); },
    get badge() { return i18nT('note.audit.dim.activity.badge'); },
    get desc() { return i18nT('note.audit.dim.activity.desc'); },
    color: '#F472B6',
  },
];

export interface AuditPreset {
  id: string;
  name: string;
  desc: string;
  settings: Partial<NoteAuditSettings>;
}

export const AUDIT_PRESETS: AuditPreset[] = [
  {
    id: 'tech-kb',
    get name() { return i18nT('note.audit.preset.techKb.name'); },
    get desc() { return i18nT('note.audit.preset.techKb.desc'); },
    settings: {
      weights: {
        irreplaceability: 90,
        reusability: 80,
        signal: 75,
        longevity: 55,
        redundancy: 50,
        activity: 25,
      },
      cleanupThreshold: 42,
      keepThreshold: 68,
      protectCredentials: true,
      protectShortSnippets: true,
    },
  },
  {
    id: 'strict-clean',
    get name() { return i18nT('note.audit.preset.strict.name'); },
    get desc() { return i18nT('note.audit.preset.strict.desc'); },
    settings: {
      weights: {
        irreplaceability: 85,
        reusability: 75,
        signal: 85,
        longevity: 75,
        redundancy: 75,
        activity: 55,
      },
      cleanupThreshold: 52,
      keepThreshold: 76,
      protectCredentials: true,
      protectShortSnippets: true,
    },
  },
  {
    id: 'gentle-memo',
    get name() { return i18nT('note.audit.preset.gentle.name'); },
    get desc() { return i18nT('note.audit.preset.gentle.desc'); },
    settings: {
      weights: {
        irreplaceability: 95,
        reusability: 70,
        signal: 65,
        longevity: 30,
        redundancy: 30,
        activity: 10,
      },
      cleanupThreshold: 30,
      keepThreshold: 58,
      protectCredentials: true,
      protectShortSnippets: true,
    },
  },
];

export const CATEGORY_META: Record<string, { label: string; icon: string; tone: string }> = {
  credential: { get label() { return i18nT('note.audit.cat.credential'); }, icon: 'lock', tone: 'gold' },
  snippet: { get label() { return i18nT('note.audit.cat.snippet'); }, icon: 'bolt', tone: 'sky' },
  knowledge: { get label() { return i18nT('note.audit.cat.knowledge'); }, icon: 'brain', tone: 'violet' },
  reference: { get label() { return i18nT('note.audit.cat.reference'); }, icon: 'doc', tone: 'slate' },
  draft: { get label() { return i18nT('note.audit.cat.draft'); }, icon: 'note', tone: 'amber' },
  junk: { get label() { return i18nT('note.audit.cat.junk'); }, icon: 'trash', tone: 'rose' },
};

export const TRAIT_META: Record<string, { label: string; icon: string; desc: string }> = {
  structured_table: { get label() { return i18nT('note.audit.trait.structured_table.label'); }, icon: 'table', get desc() { return i18nT('note.audit.trait.structured_table.desc'); } },
  command_cheatsheet: { get label() { return i18nT('note.audit.trait.command_cheatsheet.label'); }, icon: 'terminal', get desc() { return i18nT('note.audit.trait.command_cheatsheet.desc'); } },
  visual_guide: { get label() { return i18nT('note.audit.trait.visual_guide.label'); }, icon: 'image', get desc() { return i18nT('note.audit.trait.visual_guide.desc'); } },
  structured_list: { get label() { return i18nT('note.audit.trait.structured_list.label'); }, icon: 'list', get desc() { return i18nT('note.audit.trait.structured_list.desc'); } },
  bare_link: { get label() { return i18nT('note.audit.trait.bare_link.label'); }, icon: 'link', get desc() { return i18nT('note.audit.trait.bare_link.desc'); } },
  short_fragment: { get label() { return i18nT('note.audit.trait.short_fragment.label'); }, icon: 'scissors', get desc() { return i18nT('note.audit.trait.short_fragment.desc'); } },
  meeting_log: { get label() { return i18nT('note.audit.trait.meeting_log.label'); }, icon: 'calendar', get desc() { return i18nT('note.audit.trait.meeting_log.desc'); } },
  long_deep_doc: { get label() { return i18nT('note.audit.trait.long_deep_doc.label'); }, icon: 'book', get desc() { return i18nT('note.audit.trait.long_deep_doc.desc'); } },
};

const TRAIT_SAMPLE_MAX_CHARS = 24_000;

/**
 * 零拷贝计算去除首尾空白后的字符数，避免对 20MB 超大文档调用 .trim() 产生整串内存复制。
 */
export function trimmedLengthFast(raw: string | null | undefined): number {
  if (!raw) return 0;
  let start = 0;
  let end = raw.length;
  while (start < end && raw.charCodeAt(start) <= 32) start++;
  while (end > start && raw.charCodeAt(end - 1) <= 32) end--;
  return end - start;
}

export function extractContentTraits(title: string, content: string): string[] {
  const traits: string[] = [];
  const raw = content || '';
  const charCount = trimmedLengthFast(raw);
  const sample = (raw.length > TRAIT_SAMPLE_MAX_CHARS ? raw.slice(0, TRAIT_SAMPLE_MAX_CHARS) : raw).trim();
  const lines = sample ? sample.split(/\r?\n/) : [];
  const lower = `${title || ''}\n${sample}`.toLowerCase();

  let pipeLines = 0;
  let hasTableSep = false;
  let commentLines = 0;
  let listLines = 0;
  let headingCount = 0;
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (l.includes('|')) {
      const first = l.indexOf('|');
      if (l.indexOf('|', first + 1) !== -1) {
        pipeLines++;
      }
      if (!hasTableSep && l.includes('---')) {
        hasTableSep = true;
      }
    }
    const ts = l.trimStart();
    if ((ts.startsWith('# ') || ts.startsWith('// ')) && ts.trimEnd().length >= 4) {
      commentLines++;
    }
    if (/^(- |\* |• |\d+\.\s)/.test(ts)) {
      listLines++;
    }
    if (/^#{1,3}\s+/.test(ts)) {
      headingCount++;
    }
  }

  if (hasTableSep || pipeLines >= 4) {
    traits.push('structured_table');
  }

  const fenceCount = Math.floor((sample.match(/```/g) || []).length / 2);
  const hasCliWords =
    /\b(docker|mysql|mysqldump|kubectl|git|ssh|curl|nginx|systemctl|tar|awk|grep)\b/i.test(lower);
  if (
    fenceCount >= 2 ||
    (fenceCount >= 1 && (hasCliWords || commentLines >= 2)) ||
    (hasCliWords && commentLines >= 2)
  ) {
    traits.push('command_cheatsheet');
  }

  const hasImage = sample.includes('![') || lower.includes('<img ');
  if (hasImage && charCount >= 120) {
    traits.push('visual_guide');
  }

  if (listLines >= 5) {
    traits.push('structured_list');
  }

  if (charCount < 2000 && (lower.includes('http://') || lower.includes('https://'))) {
    const nonUrlChars = sample
      .split(/\s+/)
      .filter((tok) => !tok.startsWith('http://') && !tok.startsWith('https://'))
      .reduce((acc, tok) => acc + tok.length, 0);
    if (nonUrlChars < 45 && !hasImage && fenceCount === 0) {
      traits.push('bare_link');
    }
  }

  if (
    charCount > 0 &&
    charCount < 100 &&
    fenceCount === 0 &&
    !hasImage &&
    !traits.includes('structured_table') &&
    !traits.includes('bare_link') &&
    !traits.includes('command_cheatsheet')
  ) {
    traits.push('short_fragment');
  }

  const titleLower = (title || '').toLowerCase();
  if (/(会议|纪要|周报|排期|待办|todo|需求安排)/i.test(titleLower)) {
    traits.push('meeting_log');
  }

  if (charCount >= 800 && (headingCount >= 2 || hasTableSep || fenceCount >= 2)) {
    traits.push('long_deep_doc');
  }

  return traits;
}

export function createDefaultAuditSettings(): NoteAuditSettings {
  return {
    weights: {
      irreplaceability: 90,
      reusability: 80,
      signal: 75,
      longevity: 55,
      redundancy: 50,
      activity: 25,
    },
    cleanupThreshold: 42,
    keepThreshold: 68,
    protectCredentials: true,
    protectShortSnippets: true,
    redactBeforeSend: true,
    enableHabitLearning: false,
  };
}
