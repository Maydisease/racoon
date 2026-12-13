import { LocalNewsItem } from '../news.api';
import { NewsprintBlock } from '../news-markdown.util';

export type NewsTemplateId = 'times-waterfall';

export interface NewsTemplateMeta {
  id: NewsTemplateId;
  name: string;
  desc: string;
}

export const NEWS_TEMPLATES: readonly NewsTemplateMeta[] = [
  {
    id: 'times-waterfall',
    name: '浣熊日报 · 瀑布流版',
    desc: 'Pretext 响应式瀑布流报版（自适应多栏、头版宽栏、精准中文断行与智能摘要截断）',
  },
];

export interface NewsTemplateContext {
  items: LocalNewsItem[];
  allTags: string[];
  selectedTag: string | null;
  unreadOnly: boolean;
  totalCount: number;
  unreadCount: number;
  issueNumber: string;
  dateLine: string;
  editionInfo: string;
  dislikeMenuId: string | null;
  dislikeReasons: ReadonlyArray<{ label: string; value: string }>;
  getCoverUrl: (item: LocalNewsItem) => string | null;
  getBlocks: (item: LocalNewsItem, maxChars?: number, maxBlocks?: number, skipDesc?: boolean) => NewsprintBlock[];
  formatRelativeTime: (ts: number) => string;
}
