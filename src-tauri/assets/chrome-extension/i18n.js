(() => {
  const STORAGE_KEY = 'racoon_ext_locale_mode';
  const VALID_MODES = ['auto', 'zh-CN', 'zh-TW', 'en'];

  const MESSAGES = {
    'zh-CN': {
      'lang.switcherLabel': '切换界面语言',
      'lang.auto': '自动',

      'bg.unreachable': '未连接到 Racoon 客户端，请确认 Racoon 正在运行',
      'bg.badResponse': 'Racoon 返回了无效响应',
      'bg.reqFailed': '请求失败 ({status})',
      'bg.unknownMessage': '未知消息类型',

      'content.commBroken': '扩展通信中断，请刷新页面',
      'content.noResponse': '无响应',
      'content.extUpdated': '扩展已更新，请刷新页面',
      'content.badgeTitle': 'Racoon 密码库 · 原生指纹快填',
      'content.disconnected': '未连接到 Racoon 客户端',

      'popup.title': 'Racoon 指纹自动填充',
      'popup.brandName': 'Racoon 密码库',
      'popup.detectingTab': '正在检测当前标签页…',
      'popup.currentPage': '当前页面',
      'popup.badgeChecking': '检测中',
      'popup.badgeOffline': '未连接',
      'popup.badgeLocked': '已锁定',
      'popup.badgeConnected': '已连接',

      'popup.offlineTitle': '未连接到 Racoon',
      'popup.offlineDesc': '请先打开 Mac 上的 Racoon 客户端，然后点击下方重试。',
      'popup.btnRetry': '重新连接',

      'popup.lockedTitle': '密码库已锁定',
      'popup.lockedDesc': '通过 Touch ID 或主密码解锁后即可一键填充当前网页账号。',
      'popup.btnTouchId': '使用 Touch ID 指纹解锁',
      'popup.pwPlaceholder': '或输入主密码解锁',
      'popup.btnUnlock': '解锁',

      'popup.searchPlaceholder': '搜索账号、标题或域名…',
      'popup.footHint': '点击账号直接经 Touch ID 填入网页',
      'popup.btnOpenSave': '+ 保存当前页账号',

      'popup.saveTitleHeading': '保存账号到 Racoon 密码库',
      'popup.btnBack': '返回',
      'popup.labelTitle': '标题',
      'popup.labelUrl': '网址',
      'popup.labelUsername': '用户名',
      'popup.labelPassword': '密码',
      'popup.btnConfirmSave': '加密保存',

      'popup.bgNoResponse': '扩展后台无响应',
      'popup.emptySearch': '未找到「{query}」相关账号',
      'popup.emptySite': '当前站点暂无匹配账号，可在上方搜索全部账号',
      'popup.showAllCount': '显示全部账号 ({count})',
      'popup.untitledAccount': '未命名账号',
      'popup.matchExact': '当前站点',
      'popup.matchRelated': '匹配',
      'popup.noUsername': '（无用户名）',
      'popup.btnFill': '填入',
      'popup.btnTotp': '2FA',

      'popup.waitTouchIdConfirm': '等待 Touch ID 指纹确认…',
      'popup.fillFailed': '填充失败',
      'popup.pageUnsupported': '当前页面不支持自动写入（如 chrome:// 系统页）',
      'popup.loadVaultFailed': '读取密码库失败',
      'popup.waitTouchIdUnlock': '等待 Touch ID 解锁…',
      'popup.touchIdUnlockFailed': 'Touch ID 解锁失败',
      'popup.unlocking': '正在解锁…',
      'popup.wrongMasterPassword': '主密码错误',
      'popup.saveFailed': '保存失败',
      'popup.savedSuccess': '已加密保存到 Racoon 密码库',
    },
    'zh-TW': {
      'lang.switcherLabel': '切換介面語言',
      'lang.auto': '自動',

      'bg.unreachable': '未連線至 Racoon 用戶端，請確認 Racoon 正在執行',
      'bg.badResponse': 'Racoon 回傳了無效回應',
      'bg.reqFailed': '請求失敗 ({status})',
      'bg.unknownMessage': '未知訊息類型',

      'content.commBroken': '擴充功能通訊中斷，請重新整理頁面',
      'content.noResponse': '無回應',
      'content.extUpdated': '擴充功能已更新，請重新整理頁面',
      'content.badgeTitle': 'Racoon 密碼庫 · 原生指紋快填',
      'content.disconnected': '未連線至 Racoon 用戶端',

      'popup.title': 'Racoon 指紋自動填充',
      'popup.brandName': 'Racoon 密碼庫',
      'popup.detectingTab': '正在偵測目前分頁…',
      'popup.currentPage': '目前頁面',
      'popup.badgeChecking': '偵測中',
      'popup.badgeOffline': '未連線',
      'popup.badgeLocked': '已鎖定',
      'popup.badgeConnected': '已連線',

      'popup.offlineTitle': '未連線至 Racoon',
      'popup.offlineDesc': '請先開啟 Mac 上的 Racoon 用戶端，再點擊下方重試。',
      'popup.btnRetry': '重新連線',

      'popup.lockedTitle': '密碼庫已鎖定',
      'popup.lockedDesc': '透過 Touch ID 或主密碼解鎖後，即可一鍵填充目前網頁帳號。',
      'popup.btnTouchId': '使用 Touch ID 指紋解鎖',
      'popup.pwPlaceholder': '或輸入主密碼解鎖',
      'popup.btnUnlock': '解鎖',

      'popup.searchPlaceholder': '搜尋帳號、標題或網域…',
      'popup.footHint': '點擊帳號透過 Touch ID 填入網頁',
      'popup.btnOpenSave': '+ 儲存目前頁面帳號',

      'popup.saveTitleHeading': '儲存帳號至 Racoon 密碼庫',
      'popup.btnBack': '返回',
      'popup.labelTitle': '標題',
      'popup.labelUrl': '網址',
      'popup.labelUsername': '使用者名稱',
      'popup.labelPassword': '密碼',
      'popup.btnConfirmSave': '加密儲存',

      'popup.bgNoResponse': '擴充功能背景無回應',
      'popup.emptySearch': '找不到與「{query}」相關的帳號',
      'popup.emptySite': '目前網站尚無相符帳號，可在上方搜尋全部帳號',
      'popup.showAllCount': '顯示全部帳號 ({count})',
      'popup.untitledAccount': '未命名帳號',
      'popup.matchExact': '目前網站',
      'popup.matchRelated': '相符',
      'popup.noUsername': '（無使用者名稱）',
      'popup.btnFill': '填入',
      'popup.btnTotp': '2FA',

      'popup.waitTouchIdConfirm': '等待 Touch ID 指紋確認…',
      'popup.fillFailed': '填充失敗',
      'popup.pageUnsupported': '目前頁面不支援自動寫入（如 chrome:// 系統頁）',
      'popup.loadVaultFailed': '讀取密碼庫失敗',
      'popup.waitTouchIdUnlock': '等待 Touch ID 解鎖…',
      'popup.touchIdUnlockFailed': 'Touch ID 解鎖失敗',
      'popup.unlocking': '正在解鎖…',
      'popup.wrongMasterPassword': '主密碼錯誤',
      'popup.saveFailed': '儲存失敗',
      'popup.savedSuccess': '已加密儲存至 Racoon 密碼庫',
    },
    en: {
      'lang.switcherLabel': 'Switch language',
      'lang.auto': 'Auto',

      'bg.unreachable': 'Cannot connect to Racoon. Please make sure the Racoon app is running.',
      'bg.badResponse': 'Racoon returned an invalid response',
      'bg.reqFailed': 'Request failed ({status})',
      'bg.unknownMessage': 'Unknown message type',

      'content.commBroken': 'Extension connection interrupted. Please refresh the page.',
      'content.noResponse': 'No response',
      'content.extUpdated': 'Extension updated. Please refresh the page.',
      'content.badgeTitle': 'Racoon Vault · Native Touch ID Autofill',
      'content.disconnected': 'Not connected to Racoon',

      'popup.title': 'Racoon Touch ID Autofill',
      'popup.brandName': 'Racoon Vault',
      'popup.detectingTab': 'Detecting current tab…',
      'popup.currentPage': 'Current page',
      'popup.badgeChecking': 'Checking',
      'popup.badgeOffline': 'Offline',
      'popup.badgeLocked': 'Locked',
      'popup.badgeConnected': 'Connected',

      'popup.offlineTitle': 'Not Connected to Racoon',
      'popup.offlineDesc': 'Open the Racoon app on your Mac, then click Reconnect below.',
      'popup.btnRetry': 'Reconnect',

      'popup.lockedTitle': 'Vault Locked',
      'popup.lockedDesc': 'Unlock with Touch ID or your master password to autofill this page.',
      'popup.btnTouchId': 'Unlock with Touch ID',
      'popup.pwPlaceholder': 'Or enter master password',
      'popup.btnUnlock': 'Unlock',

      'popup.searchPlaceholder': 'Search accounts, titles, or domains…',
      'popup.footHint': 'Click an account to fill via Touch ID',
      'popup.btnOpenSave': '+ Save current page',

      'popup.saveTitleHeading': 'Save Account to Racoon Vault',
      'popup.btnBack': 'Back',
      'popup.labelTitle': 'Title',
      'popup.labelUrl': 'URL',
      'popup.labelUsername': 'Username',
      'popup.labelPassword': 'Password',
      'popup.btnConfirmSave': 'Save Encrypted',

      'popup.bgNoResponse': 'Extension background did not respond',
      'popup.emptySearch': 'No accounts found for "{query}"',
      'popup.emptySite': 'No matching accounts for this site. Search above to browse all.',
      'popup.showAllCount': 'Show all accounts ({count})',
      'popup.untitledAccount': 'Untitled account',
      'popup.matchExact': 'This site',
      'popup.matchRelated': 'Match',
      'popup.noUsername': '(No username)',
      'popup.btnFill': 'Fill',
      'popup.btnTotp': '2FA',

      'popup.waitTouchIdConfirm': 'Waiting for Touch ID confirmation…',
      'popup.fillFailed': 'Autofill failed',
      'popup.pageUnsupported': 'Autofill is not supported on this page (e.g. chrome:// pages)',
      'popup.loadVaultFailed': 'Failed to read vault',
      'popup.waitTouchIdUnlock': 'Waiting for Touch ID unlock…',
      'popup.touchIdUnlockFailed': 'Touch ID unlock failed',
      'popup.unlocking': 'Unlocking…',
      'popup.wrongMasterPassword': 'Incorrect master password',
      'popup.saveFailed': 'Failed to save',
      'popup.savedSuccess': 'Encrypted and saved to Racoon Vault',
    },
  };

  // Language switcher options (fixed script labels for explicit locales, translated label for Auto).
  const LOCALE_OPTIONS = [
    {mode: 'auto', labelKey: 'lang.auto'},
    {mode: 'zh-CN', label: '简'},
    {mode: 'zh-TW', label: '繁'},
    {mode: 'en', label: 'EN'},
  ];

  // Multilingual form-field detection heuristics (EN + zh-CN + zh-TW).
  const PATTERNS = {
    userHint:
      /(user|login|account|email|mail|phone|mobile|tel|member|uid|nick|用户名|登录名|账号|帐号|手机号|邮箱|使用者|登入|帳號|手機|信箱)/i,
    excludeUser:
      /(search|query|keyword|captcha|vcode|verify|sms|otp|totp|code|搜索|查询|验证码|图形码|动态码|搜尋|查詢|驗證碼|圖形碼|動態碼)/i,
    otpHint:
      /(otp|totp|2fa|mfa|auth.?code|one-time-code|verify|动态码|谷歌验证|身份验证|验证码|動態碼|谷歌驗證|身分驗證|身份驗證|驗證碼)/i,
  };

  function isExtensionPage() {
    try {
      return typeof location !== 'undefined' && location.protocol === 'chrome-extension:';
    } catch (_) {
      return false;
    }
  }

  function detectBrowserLocale() {
    let raw = '';
    try {
      if (typeof chrome !== 'undefined' && chrome.i18n && typeof chrome.i18n.getUILanguage === 'function') {
        raw = chrome.i18n.getUILanguage() || '';
      }
    } catch (_) {}
    if (!raw && typeof navigator !== 'undefined' && navigator.language) {
      raw = navigator.language;
    }
    const lower = String(raw || '')
      .trim()
      .toLowerCase()
      .replace(/_/g, '-');
    if (lower.startsWith('zh')) {
      if (
        lower.includes('hant') ||
        lower.includes('-tw') ||
        lower.includes('-hk') ||
        lower.includes('-mo')
      ) {
        return 'zh-TW';
      }
      return 'zh-CN';
    }
    if (!lower) {
      return 'zh-CN';
    }
    return 'en';
  }

  function normalizeMode(mode) {
    if (VALID_MODES.includes(mode)) return mode;
    return 'auto';
  }

  function loadStoredMode() {
    if (!isExtensionPage() || typeof localStorage === 'undefined') {
      return 'auto';
    }
    try {
      return normalizeMode(localStorage.getItem(STORAGE_KEY));
    } catch (_) {
      return 'auto';
    }
  }

  let currentMode = loadStoredMode();

  function getMode() {
    return currentMode;
  }

  function getLocale() {
    if (currentMode === 'auto') {
      return detectBrowserLocale();
    }
    return currentMode;
  }

  function t(key, params) {
    const locale = getLocale();
    const dict = MESSAGES[locale] || MESSAGES['zh-CN'];
    let text = Object.prototype.hasOwnProperty.call(dict, key)
      ? dict[key]
      : Object.prototype.hasOwnProperty.call(MESSAGES['zh-CN'], key)
        ? MESSAGES['zh-CN'][key]
        : key;
    if (params && typeof params === 'object') {
      text = text.replace(/\{(\w+)\}/g, (match, name) =>
        Object.prototype.hasOwnProperty.call(params, name) ? String(params[name]) : match,
      );
    }
    return text;
  }

  function applyDom(root) {
    if (typeof document === 'undefined') return;
    const container = root || document;
    const locale = getLocale();
    if (container === document && document.documentElement) {
      document.documentElement.lang = locale;
    }
    const titleEl = container.querySelector ? container.querySelector('title[data-i18n]') : null;
    if (titleEl && container === document) {
      document.title = t(titleEl.getAttribute('data-i18n'));
    }
    if (!container.querySelectorAll) return;

    container.querySelectorAll('[data-i18n]').forEach((el) => {
      if (el.tagName === 'TITLE') return;
      const key = el.getAttribute('data-i18n');
      if (key) el.textContent = t(key);
    });
    container.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
      const key = el.getAttribute('data-i18n-placeholder');
      if (key) el.setAttribute('placeholder', t(key));
    });
    container.querySelectorAll('[data-i18n-title]').forEach((el) => {
      const key = el.getAttribute('data-i18n-title');
      if (key) el.setAttribute('title', t(key));
    });
    container.querySelectorAll('[data-i18n-aria-label]').forEach((el) => {
      const key = el.getAttribute('data-i18n-aria-label');
      if (key) el.setAttribute('aria-label', t(key));
    });
  }

  function setMode(mode) {
    currentMode = normalizeMode(mode);
    if (isExtensionPage() && typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem(STORAGE_KEY, currentMode);
      } catch (_) {}
    }
    applyDom();
    return getLocale();
  }

  globalThis.RacoonExtI18n = {
    t,
    getLocale,
    getMode,
    setMode,
    applyDom,
    LOCALE_OPTIONS,
    PATTERNS,
    MESSAGES,
  };
})();
