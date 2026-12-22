const $ = (id) => document.getElementById(id);
const i18n = globalThis.RacoonExtI18n;
const t = (key, params) => i18n.t(key, params);

let activeTabId = null;
let activeTabUrl = '';
let activeTabTitle = '';
let resolvedHostText = '';
let hostFallbackKey = 'popup.detectingTab';
let currentBadgeKey = 'popup.badgeChecking';
let currentBadgeCls = '';
let currentBanner = null; // { key?, params?, raw?, isError }
let currentViewId = '';
let allItems = [];
let showAllInPopup = false;
let busy = false;

function renderBanner() {
  const el = $('banner');
  if (!currentBanner) {
    el.classList.add('hidden');
    el.textContent = '';
    return;
  }
  const msg = currentBanner.key ? t(currentBanner.key, currentBanner.params) : currentBanner.raw || '';
  if (!msg) {
    el.classList.add('hidden');
    el.textContent = '';
    return;
  }
  el.textContent = msg;
  el.classList.toggle('error', !!currentBanner.isError);
  el.classList.remove('hidden');
}

function showBanner(msg, isError = false) {
  currentBanner = msg ? {raw: msg, isError} : null;
  renderBanner();
}

function showBannerKey(key, isError = false, params = null) {
  currentBanner = key ? {key, params, isError} : null;
  renderBanner();
}

function setBadge(key, cls) {
  currentBadgeKey = key;
  currentBadgeCls = cls || '';
  const b = $('statusBadge');
  b.textContent = t(key);
  b.className = `badge ${currentBadgeCls}`;
}

function renderHostLine() {
  $('hostLine').textContent = resolvedHostText || t(hostFallbackKey);
}

function renderLangSwitch() {
  const wrap = $('langSwitch');
  if (!wrap) return;
  const activeMode = i18n.getMode();
  wrap.innerHTML = '';
  for (const opt of i18n.LOCALE_OPTIONS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `lang-btn${opt.mode === activeMode ? ' is-active' : ''}`;
    btn.dataset.mode = opt.mode;
    btn.setAttribute('aria-pressed', opt.mode === activeMode ? 'true' : 'false');
    btn.textContent = opt.labelKey ? t(opt.labelKey) : opt.label;
    btn.addEventListener('click', () => {
      if (i18n.getMode() === opt.mode) return;
      i18n.setMode(opt.mode);
      refreshLocalizedUi();
      void sendBg({type: 'RACOON_SET_LOCALE_MODE', mode: opt.mode});
    });
    wrap.appendChild(btn);
  }
}

function refreshLocalizedUi() {
  i18n.applyDom();
  renderLangSwitch();
  setBadge(currentBadgeKey, currentBadgeCls);
  renderHostLine();
  renderBanner();
  if (currentViewId === 'viewUnlocked') {
    renderItems($('searchInput').value);
  }
}

function showView(id) {
  currentViewId = id;
  for (const vid of ['viewOffline', 'viewLocked', 'viewUnlocked', 'viewSave']) {
    $(vid).classList.toggle('hidden', vid !== id);
  }
}

function sendBg(payload) {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage(payload, (resp) => {
      resolve(resp || {ok: false, code: 'no_response', message: t('popup.bgNoResponse')});
    });
  });
}

async function detectActiveTab() {
  try {
    const tabs = await chrome.tabs.query({active: true, currentWindow: true});
    const tab = tabs?.[0];
    if (tab) {
      activeTabId = tab.id;
      activeTabUrl = tab.url || '';
      activeTabTitle = tab.title || '';
      try {
        const u = new URL(activeTabUrl);
        resolvedHostText = u.host || activeTabUrl;
      } catch {
        resolvedHostText = '';
        hostFallbackKey = 'popup.currentPage';
      }
    } else {
      resolvedHostText = '';
      hostFallbackKey = 'popup.currentPage';
    }
  } catch {
    resolvedHostText = '';
    hostFallbackKey = 'popup.currentPage';
  }
  renderHostLine();
}

function renderItems(query = '') {
  const wrap = $('itemList');
  wrap.innerHTML = '';
  const q = query.trim().toLowerCase();
  const tokens = q ? q.split(/\s+/).filter(Boolean) : [];
  const matchedOnly = allItems.filter((it) => it.match_score > 0);
  const source = q || showAllInPopup ? allItems : matchedOnly;
  const filtered = source
    .filter((it) => {
      if (!tokens.length) return true;
      const hay = `${it.title} ${it.username} ${it.host} ${(it.tags || []).join(' ')}`.toLowerCase();
      return tokens.every((tok) => hay.includes(tok));
    })
    .slice(0, 40);

  if (!filtered.length) {
    const empty = document.createElement('div');
    empty.className = 'empty';
    if (q) {
      empty.textContent = t('popup.emptySearch', {query});
    } else {
      const msg = document.createElement('div');
      msg.textContent = t('popup.emptySite');
      empty.appendChild(msg);
      if (allItems.length > 0) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'btn';
        btn.style.marginTop = '10px';
        btn.textContent = t('popup.showAllCount', {count: allItems.length});
        btn.addEventListener('click', () => {
          showAllInPopup = true;
          renderItems($('searchInput').value);
        });
        empty.appendChild(btn);
      }
    }
    wrap.appendChild(empty);
    return;
  }

  for (const item of filtered) {
    const row = document.createElement('div');
    row.className = 'row';

    const avatar = document.createElement('div');
    avatar.className = 'avatar';
    avatar.textContent = ((item.title || item.host || '?').trim()[0] || '?').toUpperCase();

    const meta = document.createElement('div');
    meta.className = 'meta';

    const titleLine = document.createElement('div');
    titleLine.className = 'row-title';
    const tSpan = document.createElement('span');
    tSpan.textContent = item.title || t('popup.untitledAccount');
    titleLine.appendChild(tSpan);
    if (item.match_score > 0) {
      const tag = document.createElement('span');
      tag.className = 'match-tag';
      tag.textContent = item.match_reason === 'exact' ? t('popup.matchExact') : t('popup.matchRelated');
      titleLine.appendChild(tag);
    }

    const sub = document.createElement('div');
    sub.className = 'row-sub';
    sub.textContent = [item.username, item.host].filter(Boolean).join(' · ') || t('popup.noUsername');

    meta.appendChild(titleLine);
    meta.appendChild(sub);

    const btns = document.createElement('div');
    btns.className = 'row-btns';

    const fillBtn = document.createElement('button');
    fillBtn.className = 'chip primary';
    fillBtn.textContent = t('popup.btnFill');
    fillBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      void triggerFill(item, 'user_pass');
    });
    btns.appendChild(fillBtn);

    if (item.has_totp) {
      const totpBtn = document.createElement('button');
      totpBtn.className = 'chip';
      totpBtn.textContent = t('popup.btnTotp');
      totpBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        void triggerFill(item, 'totp');
      });
      btns.appendChild(totpBtn);
    }

    row.appendChild(avatar);
    row.appendChild(meta);
    row.appendChild(btns);
    row.addEventListener('click', () => void triggerFill(item, 'user_pass'));
    wrap.appendChild(row);
  }
}

async function triggerFill(item, mode) {
  if (busy) return;
  busy = true;
  showBannerKey('popup.waitTouchIdConfirm', false);
  try {
    const resp = await sendBg({
      type: 'RACOON_FILL',
      id: item.id,
      url: activeTabUrl,
      mode,
    });
    if (!resp.ok) {
      if (resp.code !== 'touch_id_cancelled') {
        if (resp.message) {
          showBanner(resp.message, true);
        } else {
          showBannerKey('popup.fillFailed', true);
        }
      } else {
        showBanner('');
      }
      return;
    }
    if (activeTabId !== null) {
      chrome.tabs.sendMessage(
        activeTabId,
        {
          type: 'RACOON_APPLY_CREDENTIALS',
          mode,
          username: resp.data.username || '',
          password: resp.data.password || '',
          totp: resp.data.totp || '',
        },
        () => {
          const err = chrome.runtime.lastError;
          if (err) {
            showBannerKey('popup.pageUnsupported', true);
          } else {
            window.close();
          }
        },
      );
    }
  } finally {
    busy = false;
  }
}

async function loadState() {
  showBanner('');
  const ping = await sendBg({type: 'RACOON_PING'});
  if (!ping.ok) {
    setBadge('popup.badgeOffline', 'err');
    showView('viewOffline');
    return;
  }

  const info = ping.data;
  if (!info.unlocked) {
    setBadge('popup.badgeLocked', 'warn');
    showView('viewLocked');
    const canTouch = !!(info.touch_id_available && info.touch_id_enabled);
    $('btnTouchId').classList.toggle('hidden', !canTouch);
    return;
  }

  setBadge('popup.badgeConnected', 'ok');
  const match = await sendBg({type: 'RACOON_MATCH', url: activeTabUrl, query: ''});
  if (!match.ok) {
    if (match.message) {
      showBanner(match.message, true);
    } else {
      showBannerKey('popup.loadVaultFailed', true);
    }
    showView('viewOffline');
    return;
  }
  allItems = match.data.items || [];
  showView('viewUnlocked');
  renderItems($('searchInput').value);
  setTimeout(() => $('searchInput').focus(), 20);
}

$('btnRetry').addEventListener('click', () => void loadState());

$('btnTouchId').addEventListener('click', async () => {
  showBannerKey('popup.waitTouchIdUnlock', false);
  const res = await sendBg({type: 'RACOON_UNLOCK_TOUCH_ID'});
  if (!res.ok) {
    if (res.code !== 'touch_id_cancelled') {
      if (res.message) {
        showBanner(res.message, true);
      } else {
        showBannerKey('popup.touchIdUnlockFailed', true);
      }
    } else {
      showBanner('');
    }
    return;
  }
  await loadState();
});

$('pwForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const pw = $('pwInput').value;
  if (!pw.trim()) return;
  showBannerKey('popup.unlocking', false);
  const res = await sendBg({type: 'RACOON_UNLOCK_PASSWORD', master_password: pw});
  $('pwInput').value = '';
  if (!res.ok) {
    if (res.message) {
      showBanner(res.message, true);
    } else {
      showBannerKey('popup.wrongMasterPassword', true);
    }
    return;
  }
  await loadState();
});

$('searchInput').addEventListener('input', (e) => {
  renderItems(e.target.value);
});

$('btnOpenSave').addEventListener('click', () => {
  showBanner('');
  let defaultTitle = activeTabTitle || '';
  try {
    const u = new URL(activeTabUrl);
    if (!defaultTitle) defaultTitle = u.hostname;
  } catch {}
  $('saveTitle').value = defaultTitle;
  $('saveUrl').value = activeTabUrl;
  $('saveUser').value = '';
  $('savePass').value = '';
  // Try reading currently typed values on the page so user doesn't have to retype!
  if (activeTabId !== null) {
    chrome.tabs.sendMessage(activeTabId, {type: 'RACOON_READ_FORM_DRAFT'}, (draft) => {
      if (!chrome.runtime.lastError && draft) {
        if (draft.username) $('saveUser').value = draft.username;
        if (draft.password) $('savePass').value = draft.password;
      }
    });
  }
  showView('viewSave');
});

$('btnCancelSave').addEventListener('click', () => {
  showBanner('');
  showView('viewUnlocked');
});

$('saveForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const res = await sendBg({
    type: 'RACOON_SAVE',
    title: $('saveTitle').value.trim(),
    url: $('saveUrl').value.trim(),
    username: $('saveUser').value.trim(),
    password: $('savePass').value,
  });
  $('savePass').value = '';
  if (!res.ok) {
    if (res.message) {
      showBanner(res.message, true);
    } else {
      showBannerKey('popup.saveFailed', true);
    }
    return;
  }
  showBannerKey('popup.savedSuccess', false);
  await loadState();
});

refreshLocalizedUi();
void sendBg({type: 'RACOON_SET_LOCALE_MODE', mode: i18n.getMode()});

(async () => {
  await detectActiveTab();
  await loadState();
})();
