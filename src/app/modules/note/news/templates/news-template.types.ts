import { LocalNewsItem } from '../news.api';
import { NewsprintBlock } from '../news-markdown.util';
import { i18nT } from '../../../../share/i18n';

export type NewsTemplateId = 'times-waterfall';

export interface NewsTemplateMeta {
  id: NewsTemplateId;
  name: string;
  desc: string;
}

export const NEWS_TEMPLATES: readonly NewsTemplateMeta[] = [
  {
    id: 'times-waterfall',
    get name() { return i18nT('news.template.waterfallName'); },
    get desc() { return i18nT('news.template.waterfallDesc'); },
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
