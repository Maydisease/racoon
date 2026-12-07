const $ = (id) => document.getElementById(id);

let activeTabId = null;
let activeTabUrl = '';
let activeTabTitle = '';
let allItems = [];
let showAllInPopup = false;
let busy = false;

function showBanner(msg, isError = false) {
  const el = $('banner');
  if (!msg) {
    el.classList.add('hidden');
    el.textContent = '';
    return;
  }
  el.textContent = msg;
  el.classList.toggle('error', isError);
  el.classList.remove('hidden');
}

function setBadge(text, cls) {
  const b = $('statusBadge');
  b.textContent = text;
  b.className = `badge ${cls || ''}`;
}

function showView(id) {
  for (const vid of ['viewOffline', 'viewLocked', 'viewUnlocked', 'viewSave']) {
    $(vid).classList.toggle('hidden', vid !== id);
  }
}

function sendBg(payload) {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage(payload, (resp) => {
      resolve(resp || {ok: false, code: 'no_response', message: '扩展后台无响应'});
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
        $('hostLine').textContent = u.host || activeTabUrl;
      } catch {
        $('hostLine').textContent = '当前页面';
      }
    }
  } catch {
    $('hostLine').textContent = '当前页面';
  }
}

function renderItems(query = '') {
  const wrap = $('itemList');
  wrap.innerHTML = '';
  const q = query.trim().toLowerCase();
  const tokens = q ? q.split(/\s+/).filter(Boolean) : [];
  const matchedOnly = allItems.filter((it) => it.match_score > 0);
  const source = q || showAllInPopup ? allItems : matchedOnly;
  const filtered = source.filter((it) => {
    if (!tokens.length) return true;
    const hay = `${it.title} ${it.username} ${it.host} ${(it.tags || []).join(' ')}`.toLowerCase();
    return tokens.every((t) => hay.includes(t));
  }).slice(0, 40);

  if (!filtered.length) {
    const empty = document.createElement('div');
    empty.className = 'empty';
    if (q) {
      empty.textContent = `未找到「${query}」相关账号`;
    } else {
      const msg = document.createElement('div');
      msg.textContent = '当前站点暂无匹配账号，可在上方搜索全部账号';
      empty.appendChild(msg);
      if (allItems.length > 0) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'btn';
        btn.style.marginTop = '10px';
        btn.textContent = `显示全部账号 (${allItems.length})`;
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
    tSpan.textContent = item.title || '未命名账号';
    titleLine.appendChild(tSpan);
    if (item.match_score > 0) {
      const tag = document.createElement('span');
      tag.className = 'match-tag';
      tag.textContent = item.match_reason === 'exact' ? '当前站点' : '匹配';
      titleLine.appendChild(tag);
    }

    const sub = document.createElement('div');
    sub.className = 'row-sub';
    sub.textContent = [item.username, item.host].filter(Boolean).join(' · ') || '（无用户名）';

    meta.appendChild(titleLine);
    meta.appendChild(sub);

    const btns = document.createElement('div');
    btns.className = 'row-btns';

    const fillBtn = document.createElement('button');
    fillBtn.className = 'chip primary';
    fillBtn.textContent = '填入';
    fillBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      void triggerFill(item, 'user_pass');
    });
    btns.appendChild(fillBtn);

    if (item.has_totp) {
      const totpBtn = document.createElement('button');
      totpBtn.className = 'chip';
      totpBtn.textContent = '2FA';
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
  showBanner('等待 Touch ID 指纹确认…', false);
  try {
    const resp = await sendBg({
      type: 'RACOON_FILL',
      id: item.id,
      url: activeTabUrl,
      mode,
    });
    if (!resp.ok) {
      if (resp.code !== 'touch_id_cancelled') {
        showBanner(resp.message || '填充失败', true);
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
            showBanner('当前页面不支持自动写入（如 chrome:// 系统页）', true);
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
    setBadge('未连接', 'err');
    showView('viewOffline');
    return;
  }

  const info = ping.data;
  if (!info.unlocked) {
    setBadge('已锁定', 'warn');
    showView('viewLocked');
    const canTouch = !!(info.touch_id_available && info.touch_id_enabled);
    $('btnTouchId').classList.toggle('hidden', !canTouch);
    return;
  }

  setBadge('已连接', 'ok');
  const match = await sendBg({type: 'RACOON_MATCH', url: activeTabUrl, query: ''});
  if (!match.ok) {
    showBanner(match.message || '读取密码库失败', true);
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
  showBanner('等待 Touch ID 解锁…', false);
  const res = await sendBg({type: 'RACOON_UNLOCK_TOUCH_ID'});
  if (!res.ok) {
    if (res.code !== 'touch_id_cancelled') {
      showBanner(res.message || 'Touch ID 解锁失败', true);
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
  showBanner('正在解锁…', false);
  const res = await sendBg({type: 'RACOON_UNLOCK_PASSWORD', master_password: pw});
  $('pwInput').value = '';
  if (!res.ok) {
    showBanner(res.message || '主密码错误', true);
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
    showBanner(res.message || '保存失败', true);
    return;
  }
  showBanner('已加密保存到 Racoon 密码库', false);
  await loadState();
});

(async () => {
  await detectActiveTab();
  await loadState();
})();
