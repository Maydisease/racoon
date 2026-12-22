import {TranslationPack} from '../../i18n.types';

export const BOOKMARK_PACK = {
  'bookmark.title': ['书签', '書籤', 'Bookmarks'],

  // Toolbar & Dropdowns
  'bookmark.search.placeholder': ['搜索分类、标题或网址', '搜尋分類、標題或網址', 'Search categories, titles, or URLs'],
  'bookmark.search.clear': ['清空搜索', '清空搜尋', 'Clear search'],
  'bookmark.view.section': ['视图', '檢視', 'Views'],
  'bookmark.view.edit': ['编辑视图', '編輯檢視', 'Edit View'],
  'bookmark.view.delete': ['删除视图', '刪除檢視', 'Delete View'],
  'bookmark.view.create': ['新建视图', '新增檢視', 'New View'],
  'bookmark.filter.title': ['排序与筛选', '排序與篩選', 'Sort & Filter'],
  'bookmark.filter.onlyPinned': ['仅看置顶', '僅顯示置頂', 'Pinned only'],
  'bookmark.filter.hideEmpty': ['隐藏空分类', '隱藏空分類', 'Hide empty categories'],
  'bookmark.sort.section': ['排序', '排序', 'Sort'],
  'bookmark.sort.frequent': ['按常用排序', '依常用排序', 'Most visited'],
  'bookmark.sort.recent': ['按最新排序', '依最新排序', 'Most recent'],
  'bookmark.sort.manual': ['手动排序', '手動排序', 'Manual order'],
  'bookmark.sync.tooltip': ['Chrome 同步与导入导出', 'Chrome 同步與匯入匯出', 'Chrome Sync & Import/Export'],
  'bookmark.create.addLink': ['添加链接', '新增連結', 'Add Link'],
  'bookmark.create.addLinkDesc': ['收藏网址到指定分类', '將網址收藏至指定分類', 'Save a URL to a category'],
  'bookmark.create.newCategory': ['新建分类', '新增分類', 'New Category'],
  'bookmark.create.newCategoryDesc': ['创建一张新的分类卡片', '建立一張新的分類卡片', 'Create a new category card'],
  'bookmark.create.newView': ['新建视图', '新增檢視', 'New View'],
  'bookmark.create.newViewDesc': ['按工作 / 学习切分看板', '依工作 / 學習切分看板', 'Split boards by Work / Study'],

  // Board States
  'bookmark.loading': ['正在加载…', '正在載入…', 'Loading…'],
  'bookmark.loadError': ['读取书签失败：{error}', '讀取書籤失敗：{error}', 'Failed to load bookmarks: {error}'],
  'bookmark.empty.noMatches': ['没有匹配的分类或链接', '沒有符合的分類或連結', 'No matching categories or links'],
  'bookmark.empty.clearFilter': ['清除筛选', '清除篩選', 'Clear filters'],
  'bookmark.empty.noCategories': ['还没有分类', '還沒有分類', 'No categories yet'],
  'bookmark.empty.syncChrome': ['从 Chrome 同步', '從 Chrome 同步', 'Sync from Chrome'],

  // Category Card & Row
  'bookmark.pinned': ['已置顶', '已置頂', 'Pinned'],
  'bookmark.card.quickAdd': ['快速添加链接', '快速新增連結', 'Quick add link'],
  'bookmark.card.editCategory': ['编辑分类', '編輯分類', 'Edit category'],
  'bookmark.row.copyLink': ['复制链接', '複製連結', 'Copy link'],
  'bookmark.card.expandMore': ['展开其余 {count} 条', '展開其餘 {count} 筆', 'Show {count} more'],
  'bookmark.card.quickAddPlaceholder': ['粘贴网址，回车添加…', '貼上網址，按 Enter 新增…', 'Paste URL and press Enter…'],
  'bookmark.card.enterToAdd': ['回车添加', '按 Enter 新增', 'Press Enter to add'],

  // Colors
  'bookmark.color.sky': ['天青', '天青', 'Sky'],
  'bookmark.color.violet': ['薰衣草', '薰衣草', 'Violet'],
  'bookmark.color.emerald': ['薄荷', '薄荷', 'Emerald'],
  'bookmark.color.orange': ['暖橙', '暖橙', 'Orange'],
  'bookmark.color.rose': ['珊瑚粉', '珊瑚粉', 'Rose'],
  'bookmark.color.amber': ['琥珀金', '琥珀金', 'Amber'],
  'bookmark.color.cyan': ['冰川青', '冰川青', 'Cyan'],
  'bookmark.color.slate': ['岩灰', '岩灰', 'Slate'],

  // Icons
  'bookmark.icon.inbox': ['收件箱', '收件匣', 'Inbox'],
  'bookmark.icon.bolt': ['高频', '高頻', 'Frequent'],
  'bookmark.icon.code': ['开发', '開發', 'Code'],
  'bookmark.icon.spark': ['灵感', '靈感', 'Ideas'],
  'bookmark.icon.bookmark': ['书签', '書籤', 'Bookmark'],
  'bookmark.icon.star': ['精选', '精選', 'Featured'],
  'bookmark.icon.globe': ['网页', '網頁', 'Web'],
  'bookmark.icon.book': ['阅读', '閱讀', 'Reading'],
  'bookmark.icon.tool': ['工具', '工具', 'Tools'],
  'bookmark.icon.palette': ['设计', '設計', 'Design'],
  'bookmark.icon.folder': ['合集', '合集', 'Collection'],
  'bookmark.icon.heart': ['收藏', '收藏', 'Favorites'],

  // Category Modal
  'bookmark.catModal.namePlaceholder': ['分类名称，如 AI 工具、常用', '分類名稱，例如 AI 工具、常用', 'Category name, e.g. AI Tools, Daily'],
  'bookmark.catModal.color': ['颜色', '顏色', 'Color'],
  'bookmark.catModal.icon': ['图标', '圖示', 'Icon'],
  'bookmark.catModal.spaceAllOnly': ['不限（仅在「全部」显示）', '不限（僅在「全部」顯示）', 'None (show in All only)'],
  'bookmark.catModal.pinToFront': ['置顶在看板前面', '置頂於看板前方', 'Pin to front of board'],
  'bookmark.catModal.deleteCategory': ['删除分类', '刪除分類', 'Delete Category'],

  // Delete Category Modal
  'bookmark.deleteCatModal.desc': [
    '「{name}」下还有 {count} 条链接：',
    '「{name}」下還有 {count} 筆連結：',
    '"{name}" still contains {count} links:',
  ],
  'bookmark.deleteCatModal.moveTo': ['将链接转移到「{name}」', '將連結移至「{name}」', 'Move links to "{name}"'],
  'bookmark.deleteCatModal.deleteAll': ['同时永久删除这些链接', '同時永久刪除這些連結', 'Permanently delete these links too'],
  'bookmark.deleteCatModal.confirmDelete': ['确认删除', '確認刪除', 'Confirm Delete'],

  // Item Modal
  'bookmark.itemModal.editTitle': ['编辑链接', '編輯連結', 'Edit Link'],
  'bookmark.itemModal.urlPlaceholder': ['网址，例如 https://github.com', '網址，例如 https://github.com', 'URL, e.g. https://github.com'],
  'bookmark.itemModal.fetch': ['抓取', '擷取', 'Fetch'],
  'bookmark.itemModal.titlePlaceholder': ['标题（留空会自动抓取）', '標題（留空會自動擷取）', 'Title (auto-fetched if empty)'],
  'bookmark.itemModal.pinBadge': ['★ 置顶', '★ 置頂', '★ Pin'],
  'bookmark.itemModal.notePlaceholder': ['一句话备注（可选）', '一句話備註（選填）', 'Short note (optional)'],
  'bookmark.itemModal.descPlaceholder': ['网页简介（可选）', '網頁簡介（選填）', 'Page description (optional)'],
  'bookmark.itemModal.addDesc': ['+ 添加简介', '+ 新增簡介', '+ Add description'],

  // Space Modal
  'bookmark.spaceModal.namePlaceholder': ['视图名称，如 工作、学习', '檢視名稱，例如 工作、學習', 'View name, e.g. Work, Study'],

  // Sync / Import / Export Modal
  'bookmark.syncModal.title': ['书签同步与导入导出', '書籤同步與匯入匯出', 'Bookmark Sync & Import/Export'],
  'bookmark.syncModal.tabChrome': ['本机 Chrome 同步', '本機 Chrome 同步', 'Local Chrome Sync'],
  'bookmark.syncModal.tabHtml': ['HTML 导入 / 导出', 'HTML 匯入 / 匯出', 'HTML Import / Export'],
  'bookmark.syncModal.targetView': ['同步 / 导入到的视图', '同步 / 匯入至檢視', 'Target View'],
  'bookmark.syncModal.targetViewAll': ['不限视图（展示在「全部」）', '不限檢視（顯示於「全部」）', 'No specific view (show in All)'],
  'bookmark.syncModal.chromeHint': [
    '直接读取本机 Google Chrome 已同步到本地的书签文件，每个 Chrome 文件夹自动映射为一张分类卡片；重复同步只增量更新，不会覆盖你的个人备注与卡片样式。',
    '直接讀取本機 Google Chrome 已同步至本地的書籤檔案，每個 Chrome 資料夾會自動對應為一張分類卡片；重複同步僅增量更新，不會覆蓋您的個人備註與卡片樣式。',
    'Reads local Google Chrome bookmark files directly. Each Chrome folder maps to a category card. Re-syncing updates incrementally without overwriting your personal notes or card styles.',
  ],
  'bookmark.syncModal.scanning': ['正在扫描本机 Chrome 账号配置…', '正在掃描本機 Chrome 帳號設定…', 'Scanning local Chrome profiles…'],
  'bookmark.syncModal.noChrome': [
    '未检测到本机 Google Chrome 书签文件，你也可以切换到「HTML 导入 / 导出」导入任意浏览器导出的书签。',
    '未偵測到本機 Google Chrome 書籤檔案，您也可以切換至「HTML 匯入 / 匯出」匯入任意瀏覽器匯出的書籤。',
    'No local Google Chrome bookmark files found. Switch to HTML Import / Export to import bookmarks exported from any browser.',
  ],
  'bookmark.syncModal.bookmarkCount': ['共 {count} 条书签', '共 {count} 筆書籤', '{count} bookmarks'],
  'bookmark.syncModal.syncing': ['同步中…', '同步中…', 'Syncing…'],
  'bookmark.syncModal.syncNow': ['立即同步', '立即同步', 'Sync Now'],
  'bookmark.syncModal.chooseHtml': ['选择 .html 书签文件', '選擇 .html 書籤檔案', 'Choose .html File'],
  'bookmark.syncModal.exportHtml': ['导出当前全部书签 (.html)', '匯出目前全部書籤 (.html)', 'Export All Bookmarks (.html)'],
  'bookmark.syncModal.htmlPlaceholder': [
    '选择浏览器导出的书签 HTML 文件，或直接把 HTML 内容粘贴到这里…',
    '選擇瀏覽器匯出的書籤 HTML 檔案，或直接將 HTML 內容貼到此處…',
    'Choose a browser bookmark HTML file, or paste HTML content here…',
  ],
  'bookmark.syncModal.report': [
    '同步结果：新增分类 {addedCategories} 个 · 新增书签 {addedItems} 条 · 更新 {updatedItems} 条 · 已存在跳过 {skippedItems} 条',
    '同步結果：新增分類 {addedCategories} 個 · 新增書籤 {addedItems} 筆 · 更新 {updatedItems} 筆 · 已存在略過 {skippedItems} 筆',
    'Result: {addedCategories} categories added · {addedItems} bookmarks added · {updatedItems} updated · {skippedItems} skipped',
  ],
  'bookmark.syncModal.fetchingIcons': [
    '正在补全图标 ({done}/{total})',
    '正在補齊圖示 ({done}/{total})',
    'Fetching icons ({done}/{total})',
  ],
  'bookmark.syncModal.fetchMissingIcons': ['补全缺失图标', '補齊缺失圖示', 'Fetch Missing Icons'],
  'bookmark.syncModal.importing': ['导入中…', '匯入中…', 'Importing…'],
  'bookmark.syncModal.startImport': ['开始导入为分类卡片', '開始匯入為分類卡片', 'Import as Category Cards'],

  // Context Menus
  'bookmark.ctx.renameGroup': ['重命名分组', '重新命名群組', 'Rename Group'],
  'bookmark.ctx.deleteGroup': ['删除分组', '刪除群組', 'Delete Group'],
  'bookmark.ctx.addLinkHere': ['添加链接到此分类', '新增連結至此分類', 'Add Link to Category'],
  'bookmark.ctx.unpinCategory': ['取消置顶分类', '取消置頂分類', 'Unpin Category'],
  'bookmark.ctx.pinCategory': ['置顶此分类', '置頂此分類', 'Pin Category'],
  'bookmark.ctx.expandCard': ['展开卡片内容', '展開卡片內容', 'Expand Card'],
  'bookmark.ctx.collapseCard': ['折叠卡片内容', '折疊卡片內容', 'Collapse Card'],
  'bookmark.ctx.openInBrowser': ['在浏览器中打开', '在瀏覽器中開啟', 'Open in Browser'],
  'bookmark.ctx.copyUrl': ['复制链接地址', '複製連結網址', 'Copy Link Address'],
  'bookmark.ctx.copyMarkdown': ['复制 Markdown 链接', '複製 Markdown 連結', 'Copy Markdown Link'],
  'bookmark.ctx.unpinLink': ['取消置顶', '取消置頂', 'Unpin'],
  'bookmark.ctx.pinLink': ['置顶此链接', '置頂此連結', 'Pin Link'],
  'bookmark.ctx.refreshMeta': ['刷新网页标题与图标', '重新整理網頁標題與圖示', 'Refresh Title & Icon'],
  'bookmark.ctx.editBookmark': ['编辑书签', '編輯書籤', 'Edit Bookmark'],
  'bookmark.ctx.deleteBookmark': ['删除书签', '刪除書籤', 'Delete Bookmark'],

  // Toasts
  'bookmark.toast.faviconQueueStarted': [
    '后台队列已启动，正在静默补全 {count} 个站点图标…',
    '背景佇列已啟動，正在靜默補齊 {count} 個網站圖示…',
    'Background queue started: fetching icons for {count} sites…',
  ],
  'bookmark.toast.faviconPropagated': [
    '已从本地缓存补全 {count} 条图标',
    '已從本機快取補齊 {count} 筆圖示',
    'Restored {count} icons from local cache',
  ],
  'bookmark.toast.faviconUpToDate': [
    '所有可识别的站点图标均已是最新',
    '所有可識別的網站圖示均已為最新',
    'All recognizable site icons are up to date',
  ],
  'bookmark.toast.spaceCreated': ['已创建视图「{name}」', '已建立檢視「{name}」', 'Created view "{name}"'],
  'bookmark.toast.spaceUpdated': ['已更新视图「{name}」', '已更新檢視「{name}」', 'Updated view "{name}"'],
  'bookmark.toast.spaceDeleted': [
    '已删除视图，分类已保留在「全部」中',
    '已刪除檢視，分類已保留於「全部」中',
    'View deleted. Categories are kept in All.',
  ],
  'bookmark.toast.categoryCreated': ['已创建分类「{name}」', '已建立分類「{name}」', 'Created category "{name}"'],
  'bookmark.toast.categoryUpdated': ['已更新分类「{name}」', '已更新分類「{name}」', 'Updated category "{name}"'],
  'bookmark.toast.categoryDeletedMoved': [
    '已删除分类并迁移其中的链接',
    '已刪除分類並移轉其中的連結',
    'Category deleted and links moved',
  ],
  'bookmark.toast.categoryDeleted': ['已删除分类', '已刪除分類', 'Category deleted'],
  'bookmark.toast.itemSaved': ['已保存书签修改', '已儲存書籤變更', 'Bookmark changes saved'],
  'bookmark.toast.itemDeleted': ['已删除书签', '已刪除書籤', 'Bookmark deleted'],
  'bookmark.toast.httpOnly': ['仅支持打开 http/https 链接', '僅支援開啟 http/https 連結', 'Only http/https links can be opened'],
  'bookmark.toast.copiedToClipboard': ['已复制到剪贴板', '已複製至剪貼簿', 'Copied to clipboard'],
  'bookmark.toast.copiedUrl': ['已复制链接地址', '已複製連結網址', 'Link address copied'],
  'bookmark.toast.copiedMarkdown': ['已复制 Markdown 链接', '已複製 Markdown 連結', 'Markdown link copied'],
  'bookmark.toast.savedFetchingMeta': [
    '已收藏链接，正在补全标题与图标…',
    '已收藏連結，正在補齊標題與圖示…',
    'Link saved. Fetching title & icon…',
  ],
  'bookmark.toast.fetchingMeta': ['正在抓取网页信息…', '正在擷取網頁資訊…', 'Fetching page info…'],
  'bookmark.toast.fetchMetaFailed': ['抓取网页信息失败', '擷取網頁資訊失敗', 'Failed to fetch page info'],
  'bookmark.toast.exportedHtml': ['已导出 HTML 书签文件', '已匯出 HTML 書籤檔案', 'Exported HTML bookmarks file'],
  'bookmark.toast.syncDone': [
    '同步完成：新增 {added} 条、更新 {updated} 条',
    '同步完成：新增 {added} 筆、更新 {updated} 筆',
    'Sync complete: {added} added, {updated} updated',
  ],
  'bookmark.toast.importDone': [
    '导入完成：新增 {categories} 个分类、{items} 条链接',
    '匯入完成：新增 {categories} 個分類、{items} 筆連結',
    'Import complete: {categories} categories, {items} links added',
  ],
} as const satisfies TranslationPack;
