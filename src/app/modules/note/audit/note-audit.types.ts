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
    label: '不可替代性（重建成本）',
    badge: '核心',
    desc: '丢了能否搜回来：个人踩坑、配置、专属经验（短也高分）',
    color: '#A78BFA',
  },
  {
    key: 'reusability',
    label: '实操与复用价值',
    badge: '工具',
    desc: '未来是否会复用：服务器命令、SQL、脚本与排障步骤',
    color: '#38BDF8',
  },
  {
    key: 'signal',
    label: '信息有效度（反空废）',
    badge: '信噪比',
    desc: '不比字数比完整度：1 行完整命令高有效，空白/烂尾低分',
    color: '#34D399',
  },
  {
    key: 'longevity',
    label: '长期保鲜度（抗过时）',
    badge: '时效',
    desc: '半年后是否仍有效：底层经验高保鲜，过期备忘给低分',
    color: '#FBBF24',
  },
  {
    key: 'redundancy',
    label: '唯一性（去重敏感度）',
    badge: '本地',
    desc: '识别是否为库内其他完整笔记的重复粘贴或残缺副本',
    color: '#FB923C',
  },
  {
    key: 'activity',
    label: '个人翻看热度',
    badge: '本地',
    desc: '结合本地浏览次数与编辑时间；压箱底资料多可调低',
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
    name: '技术资料库（推荐）',
    desc: '强保护凭证与短命令，淡化翻看频率，精准清出空废草稿',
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
    name: '严格断舍离',
    desc: '提高清理线与去重/活跃权重，大力清扫沉睡与低质剪藏',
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
    name: '宽容随手记',
    desc: '只挑出最明显的空壳、乱码和极低价值废稿，尽量保留草稿',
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
  credential: { label: '凭证配置', icon: 'lock', tone: 'gold' },
  snippet: { label: '命令 / 代码', icon: 'bolt', tone: 'sky' },
  knowledge: { label: '经验沉淀', icon: 'brain', tone: 'violet' },
  reference: { label: '资料摘录', icon: 'doc', tone: 'slate' },
  draft: { label: '临时草稿', icon: 'note', tone: 'amber' },
  junk: { label: '空废噪声', icon: 'trash', tone: 'rose' },
};

export const TRAIT_META: Record<string, { label: string; icon: string; desc: string }> = {
  structured_table: { label: '表格速查', icon: 'table', desc: '结构化 Markdown 对照表' },
  command_cheatsheet: { label: '命令/代码手册', icon: 'terminal', desc: '多段或带注释的可执行命令速查' },
  visual_guide: { label: '图文指南', icon: 'image', desc: '含配图与实质文字说明的实操指南' },
  structured_list: { label: '条目速查清单', icon: 'list', desc: '结构化多条目整理清单' },
  bare_link: { label: '纯裸链接', icon: 'link', desc: '仅粘贴链接，缺乏上下文说明' },
  short_fragment: { label: '碎片短摘', icon: 'scissors', desc: '百字以内的简短随手摘录' },
  meeting_log: { label: '会议/排期记录', icon: 'calendar', desc: '会议纪要、排期或临时计划类' },
  long_deep_doc: { label: '体系长文', icon: 'book', desc: '800 字以上带清晰章节的长篇整理' },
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
