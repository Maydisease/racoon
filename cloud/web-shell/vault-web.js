// Racoon Cloud Vault Module (Mosaic/List + Live TOTP + Password Generator + Security Audit + Trash)
(function (global) {
  'use strict';
  function createController(deps) {
    const {
      state, $, escHtml, escJsAttr, sanitizeHttpUrl, hostOf, avatarChar, vaultCardColor, isMobileView,
      pushMutation, updateCounts, updateMobileHeader, showToast,
      openModal, openActionSheet, closeModal, copyText, copySecret, renderSyncingStageHtml,
      sentinelHtml, observeInfiniteScroll, pagedList, pagedRendered, visibleLimit, PAGE_SIZE,
      totpCache, vaultRevealTimers, parseTotpSecret, computeTotp, evaluatePasswordStrength, generateStrongPassword,
    } = deps;

  // ==================== VAULT (Desktop: Tight 240px Mosaic | Mobile: Borderless Apple Passwords List) ====================
  let vaultZoomPct = 100;

  function computeVaultCols() {
    if (isMobileView()) return 1;
    const w = $('vaultScroll')?.clientWidth || window.innerWidth - 68;
    const eff = Math.max(240, (w - 48) / (vaultZoomPct / 100));
    return Math.max(1, Math.min(8, Math.floor(eff / 241)));
  }

  window.stepVaultZoom = function stepVaultZoom(delta) {
    vaultZoomPct = Math.max(70, Math.min(130, vaultZoomPct + delta));
    applyVaultZoomDom();
    renderVault();
  };
  window.resetVaultZoom = function resetVaultZoom() {
    vaultZoomPct = 100;
    applyVaultZoomDom();
    renderVault();
  };
  function applyVaultZoomDom() {
    if ($('vaultZoomPct')) $('vaultZoomPct').textContent = `${vaultZoomPct}%`;
    const wrap = $('vaultMasonryWrap');
    if (wrap) wrap.style.zoom = `${vaultZoomPct}%`;
  }


  window.setVaultFilter = function setVaultFilter(f) {
    if (isMobileView() && state.vaultFilter === f && f !== 'all') f = 'all';
    state.vaultFilter = f;
    visibleLimit.vault = PAGE_SIZE;
    document.querySelectorAll('[data-vfilter]').forEach((el) => el.classList.toggle('active', el.getAttribute('data-vfilter') === f));
    renderVault();
    updateMobileHeader();
  };

  const VAULT_CHEV_ICO = `<svg class="vm-chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 6 6 6-6 6"/></svg>`;

  function renderMobileVaultRow(v) {
    const inp = v.input || {};
    const title = inp.title || '未命名';
    const bg = vaultCardColor(title);
    const firstUrl = (inp.urls || []).find(Boolean) || '';
    const sub = inp.username || (firstUrl ? hostOf(firstUrl) : ((inp.fields || [])[0]?.value || '点击查看详情'));
    return `
      <button type="button" class="vm-row" onclick="openVaultDetailSheet('${escJsAttr(v.id)}')">
        <div class="vm-avatar" style="--v-bg:${bg};">${escHtml(avatarChar(title))}</div>
        <div class="vm-main">
          <div class="vm-title-line">
            <span class="vm-title">${escHtml(title)}</span>
            ${inp.favorite ? `<span class="vm-star">★</span>` : ''}
          </div>
          <div class="vm-sub">${escHtml(sub)}</div>
        </div>
        <div class="vm-right">
          ${inp.totp ? `<span class="vm-totp" data-totp-id="${escHtml(v.id)}">--- ---</span>` : ''}
          ${VAULT_CHEV_ICO}
        </div>
      </button>`;
  }

  function appendMoreVault() {
    const total = pagedList.vault.length;
    if (pagedRendered.vault >= total) return false;
    if (isMobileView()) {
      const nextSlice = pagedList.vault.slice(pagedRendered.vault, pagedRendered.vault + PAGE_SIZE);
      if (!nextSlice.length) return false;
      pagedRendered.vault += nextSlice.length;
      visibleLimit.vault = Math.max(visibleLimit.vault, pagedRendered.vault);
      const hasMore = pagedRendered.vault < total;
      const vmList = $('vaultScroll')?.querySelector('.vm-list');
      if (vmList) vmList.insertAdjacentHTML('beforeend', nextSlice.map(renderMobileVaultRow).join(''));
      const sentinel = $('vaultSentinel');
      if (sentinel) {
        sentinel.outerHTML = sentinelHtml('vaultSentinel', hasMore, total, '条密码');
        if (hasMore) observeInfiniteScroll('vault');
      }
      updateLiveTotps();
      return true;
    }
    const sc = $('vaultScroll');
    const prevTop = sc ? sc.scrollTop : 0;
    visibleLimit.vault = Math.min(total, pagedRendered.vault + PAGE_SIZE);
    renderVault();
    if (sc) sc.scrollTop = prevTop;
    return true;
  }

  function computeVaultSecurityAudit() {
    const all = Array.from(state.vaultItems.values());
    const weak = [];
    const noTotp = [];
    const pwMap = new Map();
    for (const v of all) {
      const inp = v.input || {};
      const pw = String(inp.password || '');
      const st = evaluatePasswordStrength(pw);
      if (!pw || st.pct <= 52) {
        weak.push({ item: v, strength: st });
      }
      if (pw) {
        if (!pwMap.has(pw)) pwMap.set(pw, []);
        pwMap.get(pw).push(v);
      }
      if (!inp.totp && (inp.urls || []).some(Boolean) && pw) {
        noTotp.push(v);
      }
    }
    const reused = [];
    for (const group of pwMap.values()) {
      if (group.length >= 2) {
        for (const item of group) reused.push({ item, count: group.length });
      }
    }
    const total = Math.max(1, all.length);
    const penalty = (weak.length * 42 + reused.length * 38 + noTotp.length * 10) / total;
    const score = all.length === 0 ? 100 : Math.max(0, Math.min(100, Math.round(100 - penalty)));
    return { total: all.length, score, weak, reused, noTotp };
  }

  function renderVaultAuditView() {
    const audit = computeVaultSecurityAudit();
    const scoreColor = audit.score >= 85 ? '#34D399' : audit.score >= 60 ? '#FBBF24' : '#F87171';
    const renderRows = (rows, badgeFn) => rows.length
      ? rows.slice(0, 40).map((r) => {
        const v = r.item || r;
        const inp = v.input || {};
        return `
          <div class="vaudit-item">
            <div>
              <div class="vaudit-item-t">${escHtml(inp.title || '未命名')}</div>
              <div class="vaudit-item-s">${escHtml(inp.username || (inp.urls || [])[0] || '')} · ${badgeFn(r)}</div>
            </div>
            <button type="button" class="r-btn primary sm" onclick="openVaultModal('${escJsAttr(v.id)}', true)">一键换密</button>
          </div>`;
      }).join('')
      : `<div style="font-size:12.5px;color:#34D399;padding:6px 2px;">全部安全，未发现问题 ✓</div>`;

    $('vaultScroll').innerHTML = `
      <div class="vaudit-wrap">
        <div class="vaudit-hero">
          <div>
            <div style="font-size:12px;color:#94A3B8;">纯本地内存安全体检得分（零明文出设备）</div>
            <div class="vaudit-score" style="color:${scoreColor};">${audit.score}<span style="font-size:15px;opacity:.65;"> / 100</span></div>
          </div>
          <div class="vaudit-stats">
            <div class="vaudit-stat"><div class="vaudit-stat-n" style="color:#F87171;">${audit.weak.length}</div><div class="vaudit-stat-l">弱口令</div></div>
            <div class="vaudit-stat"><div class="vaudit-stat-n" style="color:#FBBF24;">${audit.reused.length}</div><div class="vaudit-stat-l">密码复用</div></div>
            <div class="vaudit-stat"><div class="vaudit-stat-n" style="color:#38BDF8;">${audit.noTotp.length}</div><div class="vaudit-stat-l">未开 2FA</div></div>
          </div>
        </div>
        <div class="vaudit-sec">
          <div class="vaudit-sec-title"><span style="color:#F87171;">●</span> 弱密码条目 (${audit.weak.length})</div>
          ${renderRows(audit.weak, (r) => `<span style="color:${r.strength.color};">强度 ${escHtml(r.strength.label)}</span>`)}
        </div>
        <div class="vaudit-sec">
          <div class="vaudit-sec-title"><span style="color:#FBBF24;">●</span> 重复使用同一密码 (${audit.reused.length})</div>
          ${renderRows(audit.reused, (r) => `与 ${r.count} 个条目复用`)}
        </div>
        <div class="vaudit-sec">
          <div class="vaudit-sec-title"><span style="color:#38BDF8;">●</span> 建议开启两步验证 2FA (${audit.noTotp.length})</div>
          ${renderRows(audit.noTotp, () => '尚未配置 TOTP')}
        </div>
      </div>`;
  }

  function renderVaultTrashView(q) {
    const trashed = Array.from(state.trashedVaultItems.values())
      .filter((v) => !q || (v.input?.title || '').toLowerCase().includes(q) || (v.input?.username || '').toLowerCase().includes(q))
      .sort((a, b) => Number(b.deleted_at || 0) - Number(a.deleted_at || 0));
    pagedList.vault = trashed;
    pagedRendered.vault = trashed.length;
    if (!trashed.length) {
      $('vaultScroll').innerHTML = `<div class="empty-board"><div>密码库回收站为空</div></div>`;
      return;
    }
    $('vaultScroll').innerHTML = `
      <div class="vaudit-wrap">
        <div class="trash-banner">
          <span>密码回收站共 ${trashed.length} 条，可随时还原</span>
          <button type="button" class="r-btn sm" onclick="setVaultFilter('all')">返回全部</button>
        </div>
        <div class="vaudit-sec">
          ${trashed.map((v) => `
            <div class="vaudit-item" data-trash-vault="${escHtml(v.id)}">
              <div>
                <div class="vaudit-item-t">${escHtml(v.input?.title || '未命名')}</div>
                <div class="vaudit-item-s">${escHtml(v.input?.username || '已移入回收站')}</div>
              </div>
              <div style="display:flex;gap:6px;">
                <button type="button" class="r-btn primary sm" onclick="restoreTrashedVaultItem('${escJsAttr(v.id)}')">还原</button>
                <button type="button" class="r-btn danger sm" onclick="purgeTrashedVaultItem('${escJsAttr(v.id)}')">粉碎</button>
              </div>
            </div>`).join('')}
        </div>
      </div>`;
  }

  window.restoreTrashedVaultItem = async function restoreTrashedVaultItem(id) {
    const v = state.trashedVaultItems.get(id);
    if (!v) return;
    const restored = { ...v, updated_at: Math.floor(Date.now() / 1000), deleted_at: null };
    try {
      await pushMutation('vault_item', id, restored, false);
      state.trashedVaultItems.delete(id);
      state.vaultItems.set(id, restored);
      updateCounts(); renderVault();
      showToast('已还原密码条目并加密同步');
    } catch (err) { showToast(err?.message || '还原失败'); }
  };

  window.purgeTrashedVaultItem = async function purgeTrashedVaultItem(id) {
    const v = state.trashedVaultItems.get(id);
    if (!v) return;
    if (!window.confirm(`确定彻底粉碎「${v.input?.title || '未命名'}」吗？此操作不可恢复。`)) return;
    try {
      await pushMutation('vault_item', id, null, true);
      state.trashedVaultItems.delete(id);
      updateCounts(); renderVault();
      showToast('已彻底粉碎该密码条目');
    } catch (err) { showToast(err?.message || '粉碎失败'); }
  };

  window.renderVault = function renderVault() {
    const q = ($('vaultSearch').value || '').trim().toLowerCase();
    if (state.vaultFilter === 'audit') {
      renderVaultAuditView();
      return;
    }
    if (state.vaultFilter === 'trash') {
      renderVaultTrashView(q);
      return;
    }
    const items = Array.from(state.vaultItems.values())
      .filter((v) => {
        const inp = v.input || {};
        if (state.vaultFilter === 'fav' && !inp.favorite) return false;
        if (state.vaultFilter === 'totp' && !inp.totp) return false;
        if (!q) return true;
        return (inp.title || '').toLowerCase().includes(q)
          || (inp.username || '').toLowerCase().includes(q)
          || (inp.urls || []).some((u) => u.toLowerCase().includes(q))
          || (inp.tags || []).some((t) => t.toLowerCase().includes(q));
      })
      .sort((a, b) => Number(!!b.input?.favorite) - Number(!!a.input?.favorite) || (a.input?.title || '').localeCompare(b.input?.title || '', 'zh-Hans-CN'));

    const mobileCreateVaultHtml = (isMobileView() && !q)
      ? `<button type="button" class="m-inline-create is-vault" data-inline-create="vault" onclick="openVaultModal(null)"><span class="m-ic-plus" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg></span><span class="m-ic-label">添加密码</span></button>`
      : '';

    pagedList.vault = items;
    const showSyncStage = !q && state.vaultFilter === 'all' && state.syncProgress.active && (state.syncProgress.initialLoad || !items.length);
    if (showSyncStage || !items.length) {
      pagedRendered.vault = 0;
      $('vaultScroll').innerHTML = showSyncStage
        ? renderSyncingStageHtml('密码库')
        : `${mobileCreateVaultHtml}
        <div class="empty-board">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M8.25 10.5V7.5a3.75 3.75 0 0 1 7.5 0v3"/><rect x="4.75" y="10.5" width="14.5" height="9.5" rx="2.5"/></svg>
          <div>${mobileCreateVaultHtml ? '还没有密码条目，点击上方「添加密码」或从 Mac 端同步' : '暂无匹配的密码条目（Mac 端解锁密码库后同步即可上传）'}</div>
        </div>`;
      return;
    }

    const slice = items.slice(0, visibleLimit.vault);
    pagedRendered.vault = slice.length;
    const hasMore = items.length > slice.length;

    // Pure C-side Native iOS Apple Passwords List on Mobile (<= 780px)
    if (isMobileView()) {
      const html = `${mobileCreateVaultHtml}<div class="vm-list">${slice.map(renderMobileVaultRow).join('')}</div>`
        + sentinelHtml('vaultSentinel', hasMore, items.length, '条密码');
      $('vaultScroll').innerHTML = html;
      updateLiveTotps();
      if (hasMore) observeInfiniteScroll('vault');
      return;
    }

    // Desktop (> 780px): 1:1 Tight 240px Color-Block Mosaic Waterfall
    const colCount = computeVaultCols();
    const cols = Array.from({ length: colCount }, () => ({ h: 0, html: [] }));

    const copyIco = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>`;
    const openIco = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"><path d="M14 5h5v5"/><path d="M10 14 19 5"/><path d="M19 14v5H5V5h5"/></svg>`;
    const eyeOpenIco = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M2 12s3.8-7 10-7 10 7 10 7-3.8 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>`;
    const eyeOffIco = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M17.9 17.9A10.1 10.1 0 0 1 12 19c-6.2 0-10-7-10-7a18.5 18.5 0 0 1 5.1-5.9M9.9 4.2A9.1 9.1 0 0 1 12 4c6.2 0 10 7 10 7a18.5 18.5 0 0 1-2.2 3.2M2 2l20 20"/></svg>`;
    const editIco = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>`;
    const delIco = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>`;

    for (const v of slice) {
      const inp = v.input || {};
      const title = inp.title || '未命名';
      const bg = vaultCardColor(title);
      const shown = state.revealedVaultIds.has(v.id);
      const urls = (inp.urls || []).filter(Boolean).slice(0, 2);
      const fields = (inp.fields || []).filter((f) => f && (f.name || f.value)).slice(0, 4);
      const hasSecret = Boolean(inp.password) || fields.some((f) => f.hidden);

      const rows = [];
      urls.forEach((u, idx) => {
        const href = sanitizeHttpUrl(/^https?:\/\//i.test(u) ? u : 'https://' + u);
        rows.push(`
          <div class="v-row">
            <span class="v-k">${idx === 0 ? '网址' : ''}</span>
            ${href ? `<a class="v-v v-link" href="${escHtml(href)}" target="_blank" rel="noopener noreferrer">${escHtml(hostOf(u))}</a>` : `<span class="v-v">${escHtml(hostOf(u))}</span>`}
            <div class="v-row-acts">
              ${href ? `<a class="v-act" href="${escHtml(href)}" target="_blank" rel="noopener noreferrer" title="打开网址">${openIco}</a>` : ''}
              <button class="v-act" title="复制网址" onclick="copyVaultField('${escJsAttr(v.id)}', 'url', ${idx})">${copyIco}</button>
            </div>
          </div>`);
      });

      if (inp.username) {
        rows.push(`
          <div class="v-row">
            <span class="v-k">用户名</span>
            <span class="v-v">${escHtml(inp.username)}</span>
            <div class="v-row-acts">
              <button class="v-act" title="复制用户名" onclick="copyVaultField('${escJsAttr(v.id)}', 'username')">${copyIco}</button>
            </div>
          </div>`);
      }

      if (inp.password) {
        rows.push(`
          <div class="v-row ${shown ? '' : 'dim'}" data-vault-pw-row="${escHtml(v.id)}">
            <span class="v-k">密码</span>
            <span class="v-v" data-vault-pw="${escHtml(v.id)}">${shown ? escHtml(inp.password) : '••••••••'}</span>
            <div class="v-row-acts">
              <button class="v-act" title="复制密码" onclick="copyVaultField('${escJsAttr(v.id)}', 'password')">${copyIco}</button>
            </div>
          </div>`);
      }

      if (inp.totp) {
        rows.push(`
          <div class="v-row">
            <span class="v-k">验证码</span>
            <span class="v-v v-totp-inline">
              <span class="v-totp-code" data-totp-id="${escHtml(v.id)}">--- ---</span>
              <span class="v-totp-rem" data-totp-rem="${escHtml(v.id)}">--s</span>
            </span>
            <div class="v-row-acts">
              <button class="v-act" title="复制验证码" onclick="copyTotp('${escJsAttr(v.id)}')">${copyIco}</button>
            </div>
          </div>`);
      }

      fields.forEach((f, idx) => {
        const isHid = Boolean(f.hidden);
        const val = f.value || '';
        rows.push(`
          <div class="v-row ${isHid && !shown ? 'dim' : ''}" ${isHid ? `data-vault-cf-row="${escHtml(v.id)}:${idx}"` : ''}>
            <span class="v-k">${escHtml(f.name || '字段')}</span>
            <span class="v-v" ${isHid ? `data-vault-cf="${escHtml(v.id)}:${idx}"` : ''}>${isHid && !shown ? '••••••••' : escHtml(val)}</span>
            <div class="v-row-acts">
              <button class="v-act" title="复制" onclick="copyVaultField('${escJsAttr(v.id)}', 'field', ${idx})">${copyIco}</button>
            </div>
          </div>`);
      });

      // Greedy shortest-column placement (matching Desktop Vault waterfall!)
      const estH = 51 + rows.length * 22;
      let best = cols[0];
      for (let i = 1; i < cols.length; i++) if (cols[i].h < best.h) best = cols[i];
      best.h += estH + 1;

      best.html.push(`
        <div class="v-card" style="--v-bg:${bg};">
          <div class="v-head">
            <div class="v-avatar">${escHtml(avatarChar(title))}</div>
            <div class="v-title">${escHtml(title)}</div>
            ${inp.favorite ? `<span class="v-fav-star" title="收藏">★</span>` : ''}
            <div class="v-head-acts">
              ${hasSecret ? `<button class="v-act plain" data-vault-eye="${escHtml(v.id)}" title="${shown ? '隐藏明文' : '查看明文（30 秒自动遮回）'}" onclick="toggleReveal('${escJsAttr(v.id)}')">${shown ? eyeOffIco : eyeOpenIco}</button>` : ''}
              <button class="v-act plain v-desktop-only" title="编辑" onclick="openVaultModal('${escJsAttr(v.id)}')">${editIco}</button>
              <button class="v-act plain v-desktop-only" title="删除" onclick="confirmDeleteVault('${escJsAttr(v.id)}')">${delIco}</button>
              <button type="button" class="v-mobile-more" title="更多操作" onclick="openVaultActionSheet('${escJsAttr(v.id)}')">
                <svg viewBox="0 0 24 24" fill="currentColor"><circle cx="6" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="18" cy="12" r="1.6"/></svg>
              </button>
            </div>
          </div>
          ${rows.length ? `<div class="v-body">${rows.join('')}</div>` : ''}
        </div>`);
    }

    let html = `<div id="vaultMasonryWrap" class="vault-masonry-wrap" style="zoom:${vaultZoomPct}%;"><div class="vault-masonry">${cols.map((c) => `<div class="vault-col">${c.html.join('')}</div>`).join('')}</div></div>`;
    html += sentinelHtml('vaultSentinel', hasMore, items.length, '条密码');
    $('vaultScroll').innerHTML = html;
    updateLiveTotps();
    if (hasMore) observeInfiniteScroll('vault');
  };

  async function updateLiveTotps() {
    const els = document.querySelectorAll('[data-totp-id]');
    if (!els.length) return;
    const nowSec = Math.floor(Date.now() / 1000);
    for (const el of els) {
      const id = el.getAttribute('data-totp-id');
      const v = state.vaultItems.get(id);
      if (!v?.input?.totp) continue;
      const cfg = parseTotpSecret(v.input.totp);
      if (!cfg || !cfg.secret) continue;
      const counter = Math.floor(nowSec / cfg.period);
      const rem = cfg.period - (nowSec % cfg.period);
      let cached = totpCache.get(id);
      if (!cached || cached.counter !== counter) {
        const res = await computeTotp(v.input.totp);
        if (!res) continue;
        cached = { counter, code: res.code };
        totpCache.set(id, cached);
      }
      el.textContent = `${cached.code.slice(0, 3)} ${cached.code.slice(3)}`;
      const remEl = document.querySelector(`[data-totp-rem="${CSS.escape(id)}"]`);
      if (remEl) remEl.textContent = `${rem}s`;
    }
  }

  window.copyTotp = async function copyTotp(id) {
    const v = state.vaultItems.get(id);
    if (!v?.input?.totp) return;
    // Read cached code synchronously first so iOS Safari keeps user-gesture clipboard permission
    const cfg = parseTotpSecret(v.input.totp);
    const nowCounter = cfg ? Math.floor(Math.floor(Date.now() / 1000) / cfg.period) : -1;
    const cached = totpCache.get(id);
    if (cached && cached.counter === nowCounter && cached.code) {
      return copyText(cached.code, `已复制验证码 ${cached.code}`);
    }
    const res = await computeTotp(v.input.totp);
    if (res) {
      totpCache.set(id, { counter: nowCounter, code: res.code });
      await copyText(res.code, `已复制验证码 ${res.code}`);
    }
  };

  function applyVaultRevealDom(id, shown) {
    const v = state.vaultItems.get(id);
    if (!v) return;
    const pwEl = document.querySelector(`[data-vault-pw="${CSS.escape(id)}"]`);
    const pwRow = document.querySelector(`[data-vault-pw-row="${CSS.escape(id)}"]`);
    const eyeEl = document.querySelector(`[data-vault-eye="${CSS.escape(id)}"]`);
    if (pwEl) {
      pwEl.textContent = shown ? (v.input?.password || '') : '••••••••';
      pwEl.classList.toggle('dim', !shown);
    }
    if (pwRow) pwRow.classList.toggle('dim', !shown);
    (v.input?.fields || []).forEach((f, idx) => {
      if (!f?.hidden) return;
      const cfEl = document.querySelector(`[data-vault-cf="${CSS.escape(id + ':' + idx)}"]`);
      const cfRow = document.querySelector(`[data-vault-cf-row="${CSS.escape(id + ':' + idx)}"]`);
      if (cfEl) {
        cfEl.textContent = shown ? (f.value || '') : '••••••••';
        cfEl.classList.toggle('dim', !shown);
      }
      if (cfRow) cfRow.classList.toggle('dim', !shown);
    });
    if (eyeEl) {
      eyeEl.title = shown ? '隐藏明文' : '查看明文（30 秒自动遮回）';
      eyeEl.innerHTML = shown
        ? `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M17.9 17.9A10.1 10.1 0 0 1 12 19c-6.2 0-10-7-10-7a18.5 18.5 0 0 1 5.1-5.9M9.9 4.2A9.1 9.1 0 0 1 12 4c6.2 0 10 7 10 7a18.5 18.5 0 0 1-2.2 3.2M2 2l20 20"/></svg>`
        : `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M2 12s3.8-7 10-7 10 7 10 7-3.8 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>`;
    }
  }

  window.toggleReveal = function toggleReveal(id) {
    const shown = !state.revealedVaultIds.has(id);
    clearTimeout(vaultRevealTimers.get(id));
    if (shown) {
      state.revealedVaultIds.add(id);
      // Auto-mask secrets after 30s (matching Desktop Vault REVEAL_MS = 30_000)
      vaultRevealTimers.set(id, setTimeout(() => {
        state.revealedVaultIds.delete(id);
        applyVaultRevealDom(id, false);
      }, 30000));
    } else {
      state.revealedVaultIds.delete(id);
    }
    applyVaultRevealDom(id, shown);
  };

  window.copyVaultField = function copyVaultField(id, kind, idx) {
    const v = state.vaultItems.get(id);
    const inp = v?.input;
    if (!inp) return;
    if (kind === 'username') return void copyText(inp.username, '已复制用户名');
    if (kind === 'password') return void copySecret(inp.password);
    if (kind === 'notes') return void copyText(inp.notes, '已复制备注');
    if (kind === 'url') {
      const urls = (inp.urls || []).filter(Boolean);
      const u = urls[idx ?? 0];
      if (!u) return showToast('网址为空');
      const href = /^https?:\/\//i.test(u) ? u : 'https://' + u;
      return void copyText(href, '已复制网址');
    }
    if (kind === 'field') {
      const fields = (inp.fields || []).filter((f) => f && (f.name || f.value));
      const f = fields[idx ?? 0];
      if (!f) return;
      const lbl = (f.name || '字段').trim();
      return void copyText(f.value || '', `已复制${lbl}`);
    }
  };

  const vaultGenCfg = { length: 20, upper: true, lower: true, digits: true, symbols: true, noAmbiguous: true };


  window.updateVaultPassStrength = function updateVaultPassStrength() {
    const val = $('mVPass')?.value || '';
    const st = evaluatePasswordStrength(val);
    if ($('vgenFill')) { $('vgenFill').style.width = `${st.pct}%`; $('vgenFill').style.background = st.color; }
    if ($('vgenLabel')) { $('vgenLabel').textContent = `强度：${st.label}${val ? ` (${val.length}位)` : ''}`; $('vgenLabel').style.color = st.color; }
  };

  window.toggleVaultGenDrawer = function toggleVaultGenDrawer() {
    const el = $('vgenDrawer');
    if (!el) return;
    el.classList.toggle('hidden');
    if (!el.classList.contains('hidden') && !$('mVPass')?.value) {
      applyGeneratedVaultPassword();
    }
  };

  window.applyGeneratedVaultPassword = function applyGeneratedVaultPassword() {
    if ($('vgenLen')) vaultGenCfg.length = Number($('vgenLen').value || 20);
    if ($('vgenLenVal')) $('vgenLenVal').textContent = String(vaultGenCfg.length);
    if ($('vgenUpper')) vaultGenCfg.upper = $('vgenUpper').checked;
    if ($('vgenLower')) vaultGenCfg.lower = $('vgenLower').checked;
    if ($('vgenDigits')) vaultGenCfg.digits = $('vgenDigits').checked;
    if ($('vgenSymbols')) vaultGenCfg.symbols = $('vgenSymbols').checked;
    if ($('vgenNoAmb')) vaultGenCfg.noAmbiguous = $('vgenNoAmb').checked;
    const pw = generateStrongPassword(vaultGenCfg);
    if ($('mVPass')) $('mVPass').value = pw;
    updateVaultPassStrength();
  };

  window.openVaultModal = function openVaultModal(editId, autoOpenGen = false) {
    const existing = editId ? state.vaultItems.get(editId) : null;
    const inp = existing?.input || { title: '', username: '', password: '', urls: [''], notes: '', totp: '', tags: [] };
    openModal(`
      <div class="modal-title">${existing ? '编辑密码条目' : '新建密码条目'}</div>
      <div class="field"><label>标题</label><input id="mVTitle" class="r-inp" enterkeyhint="next" value="${escHtml(inp.title)}" placeholder="例如 GitHub" /></div>
      <div class="field"><label>账号 / 邮箱</label><input id="mVUser" class="r-inp" inputmode="email" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="next" value="${escHtml(inp.username)}" /></div>
      <div class="field">
        <label>密码</label>
        <div class="vgen-row">
          <input id="mVPass" class="r-inp mono" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="next" value="${escHtml(inp.password)}" oninput="updateVaultPassStrength()" />
          <button type="button" class="r-btn sm" onclick="applyGeneratedVaultPassword()">随机生成</button>
          <button type="button" class="r-btn sm" title="生成器选项" onclick="toggleVaultGenDrawer()">选项</button>
        </div>
        <div class="vgen-meter">
          <div class="vgen-bar"><div id="vgenFill" class="vgen-fill"></div></div>
          <span id="vgenLabel" class="mono">强度：—</span>
        </div>
        <div id="vgenDrawer" class="vgen-drawer hidden">
          <div class="vgen-len-row">
            <span>长度 <strong id="vgenLenVal" class="mono">${vaultGenCfg.length}</strong></span>
            <input id="vgenLen" type="range" min="8" max="48" value="${vaultGenCfg.length}" oninput="applyGeneratedVaultPassword()" />
          </div>
          <div class="vgen-opts">
            <label class="vgen-opt"><input id="vgenUpper" type="checkbox" ${vaultGenCfg.upper ? 'checked' : ''} onchange="applyGeneratedVaultPassword()" /> A-Z</label>
            <label class="vgen-opt"><input id="vgenLower" type="checkbox" ${vaultGenCfg.lower ? 'checked' : ''} onchange="applyGeneratedVaultPassword()" /> a-z</label>
            <label class="vgen-opt"><input id="vgenDigits" type="checkbox" ${vaultGenCfg.digits ? 'checked' : ''} onchange="applyGeneratedVaultPassword()" /> 0-9</label>
            <label class="vgen-opt"><input id="vgenSymbols" type="checkbox" ${vaultGenCfg.symbols ? 'checked' : ''} onchange="applyGeneratedVaultPassword()" /> !@#$</label>
            <label class="vgen-opt"><input id="vgenNoAmb" type="checkbox" ${vaultGenCfg.noAmbiguous ? 'checked' : ''} onchange="applyGeneratedVaultPassword()" /> 排除 0Ol1I</label>
          </div>
        </div>
      </div>
      <div class="field"><label>网址</label><input id="mVUrl" class="r-inp mono" type="url" inputmode="url" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="next" value="${escHtml((inp.urls || [])[0] || '')}" placeholder="https://..." /></div>
      <div class="field"><label>2FA / TOTP 密钥（可选）</label><input id="mVTotp" class="r-inp mono" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="next" value="${escHtml(inp.totp || '')}" placeholder="Base32 密钥或 otpauth://" /></div>
      <div class="field"><label>标签（逗号分隔）</label><input id="mVTags" class="r-inp" enterkeyhint="next" value="${escHtml((inp.tags || []).join(', '))}" /></div>
      <div class="field"><label>备注</label><textarea id="mVNotes" class="r-txt" enterkeyhint="enter" style="min-height:68px;">${escHtml(inp.notes || '')}</textarea></div>
      <div class="modal-foot">
        <button class="r-btn" onclick="closeModal()">取消</button>
        <button class="r-btn primary" onclick="submitVaultItem(${editId ? `'${escJsAttr(editId)}'` : 'null'})">加密保存</button>
      </div>
    `);
    updateVaultPassStrength();
    if (autoOpenGen) {
      $('vgenDrawer')?.classList.remove('hidden');
      applyGeneratedVaultPassword();
    }
    setTimeout(() => $('mVTitle')?.focus(), 50);
  };

  window.submitVaultItem = async function submitVaultItem(editId) {
    const title = ($('mVTitle').value || '').trim();
    if (!title) return showToast('标题不能为空');
    const id = editId || crypto.randomUUID();
    const existing = editId ? state.vaultItems.get(editId) : null;
    const urlVal = ($('mVUrl').value || '').trim();
    const tags = ($('mVTags').value || '').split(/[,，]/).map((s) => s.trim()).filter(Boolean);
    const payload = {
      id,
      input: {
        id, title,
        username: ($('mVUser').value || '').trim(),
        password: $('mVPass').value || '',
        urls: urlVal ? [urlVal] : [],
        notes: $('mVNotes').value || '',
        totp: ($('mVTotp').value || '').trim(),
        fields: existing?.input?.fields || [],
        tags, favorite: Boolean(existing?.input?.favorite),
      },
      updated_at: Math.floor(Date.now() / 1000), deleted_at: null,
    };
    try {
      await pushMutation('vault_item', id, payload, false);
      state.vaultItems.set(id, payload);
      updateCounts(); renderVault(); closeModal();
      showToast('密码条目已端到端加密同步');
    } catch (err) { showToast(err.message || '保存失败'); }
  };

  window.openVaultDetailSheet = function openVaultDetailSheet(id) {
    const v = state.vaultItems.get(id);
    if (!v) return;
    const inp = v.input || {};
    const title = inp.title || '未命名';
    const bg = vaultCardColor(title);
    const shown = state.revealedVaultIds.has(id);
    const urls = (inp.urls || []).filter(Boolean);
    const fields = (inp.fields || []).filter((f) => f && (f.name || f.value));
    const eyeOpenIco = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M2 12s3.8-7 10-7 10 7 10 7-3.8 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>`;
    const eyeOffIco = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M17.9 17.9A10.1 10.1 0 0 1 12 19c-6.2 0-10-7-10-7a18.5 18.5 0 0 1 5.1-5.9M9.9 4.2A9.1 9.1 0 0 1 12 4c6.2 0 10 7 10 7a18.5 18.5 0 0 1-2.2 3.2M2 2l20 20"/></svg>`;

    const rows = [];
    if (inp.username) {
      rows.push(`
        <div class="vd-row" onclick="copyVaultField('${escJsAttr(id)}', 'username')">
          <div class="vd-row-main">
            <span class="vd-row-lbl">用户名</span>
            <span class="vd-row-val">${escHtml(inp.username)}</span>
          </div>
        </div>`);
    }
    if (inp.password) {
      rows.push(`
        <div class="vd-row" onclick="copyVaultField('${escJsAttr(id)}', 'password')">
          <div class="vd-row-main">
            <span class="vd-row-lbl">密码</span>
            <span class="vd-row-val ${shown ? '' : 'dim'}" data-vault-pw="${escHtml(id)}">${shown ? escHtml(inp.password) : '••••••••'}</span>
          </div>
          <div class="vd-row-side" onclick="event.stopPropagation()">
            <button type="button" class="vd-inline-act muted" data-vault-eye="${escHtml(id)}" title="${shown ? '隐藏明文' : '显示明文'}" onclick="toggleReveal('${escJsAttr(id)}')">${shown ? eyeOffIco : eyeOpenIco}</button>
          </div>
        </div>`);
    }
    if (inp.totp) {
      rows.push(`
        <div class="vd-row" onclick="copyTotp('${escJsAttr(id)}')">
          <div class="vd-row-main">
            <span class="vd-row-lbl">验证码</span>
            <span class="vd-row-val totp" data-totp-id="${escHtml(id)}">--- ---</span>
          </div>
          <div class="vd-row-side">
            <span class="vd-row-lbl mono" data-totp-rem="${escHtml(id)}">--s</span>
          </div>
        </div>`);
    }
    urls.forEach((u, idx) => {
      const href = sanitizeHttpUrl(/^https?:\/\//i.test(u) ? u : 'https://' + u);
      rows.push(`
        <div class="vd-row" onclick="copyVaultField('${escJsAttr(id)}', 'url', ${idx})">
          <div class="vd-row-main">
            <span class="vd-row-lbl">${idx === 0 ? '网站' : `网站 ${idx + 1}`}</span>
            <span class="vd-row-val">${escHtml(hostOf(u))}</span>
          </div>
          ${href ? `<div class="vd-row-side" onclick="event.stopPropagation()">
            <a class="vd-inline-act" href="${escHtml(href)}" target="_blank" rel="noopener noreferrer">打开</a>
          </div>` : ''}
        </div>`);
    });
    fields.forEach((f, idx) => {
      const isHid = Boolean(f.hidden);
      const val = f.value || '';
      rows.push(`
        <div class="vd-row" onclick="copyVaultField('${escJsAttr(id)}', 'field', ${idx})">
          <div class="vd-row-main">
            <span class="vd-row-lbl">${escHtml(f.name || '自定义字段')}</span>
            <span class="vd-row-val ${isHid && !shown ? 'dim' : ''}" ${isHid ? `data-vault-cf="${escHtml(id)}:${idx}"` : ''}>${isHid && !shown ? '••••••••' : escHtml(val)}</span>
          </div>
          ${isHid && !inp.password && idx === 0 ? `<div class="vd-row-side" onclick="event.stopPropagation()"><button type="button" class="vd-inline-act muted" data-vault-eye="${escHtml(id)}" onclick="toggleReveal('${escJsAttr(id)}')">${shown ? eyeOffIco : eyeOpenIco}</button></div>` : ''}
        </div>`);
    });
    if (inp.notes) {
      rows.push(`
        <div class="vd-row" onclick="copyVaultField('${escJsAttr(id)}', 'notes')">
          <div class="vd-row-main">
            <span class="vd-row-lbl">备注</span>
            <span class="vd-row-val plain">${escHtml(inp.notes)}</span>
          </div>
        </div>`);
    }

    const subText = (inp.tags && inp.tags.length) ? inp.tags.join(' · ') : (urls[0] ? hostOf(urls[0]) : '端到端加密条目');
    openModal(`
      <div class="vd-nav">
        <button type="button" class="vd-nav-btn muted" onclick="closeModal()">完成</button>
        <button type="button" class="vd-nav-btn" onclick="openVaultModal('${escJsAttr(id)}')">编辑</button>
      </div>
      <div class="vd-scroll">
        <div class="vd-hero">
          <div class="vd-badge" style="--v-bg:${bg};">${escHtml(avatarChar(title))}</div>
          <div class="vd-hero-info">
            <div class="vd-hero-title">${escHtml(title)}</div>
            <div class="vd-hero-sub">${escHtml(subText)}</div>
          </div>
        </div>
        ${rows.length ? `<div class="vd-group">${rows.join('')}</div><div class="vd-tap-hint">轻点任意一行即可复制</div>` : ''}
        <button type="button" class="vd-danger-btn" onclick="confirmDeleteVault('${escJsAttr(id)}')">删除密码条目</button>
      </div>
    `, 'detail');
    if (inp.totp) updateLiveTotps();
  };

  window.openVaultActionSheet = window.openVaultDetailSheet;

  window.confirmDeleteVault = function confirmDeleteVault(id) {
    const v = state.vaultItems.get(id);
    if (isMobileView()) {
      openActionSheet(
        '删除密码条目？',
        `将移入密码回收站：「${v?.input?.title || '未命名'}」并同步到云端`,
        [{ label: '删除条目', danger: true, onclick: `deleteVaultItem('${escJsAttr(id)}')` }]
      );
      return;
    }
    openModal(`
      <div class="modal-title">删除密码条目？</div>
      <div style="font-size:13px;color:var(--muted);line-height:1.6;">
        确定将「<strong style="color:#F1F5F9;">${escHtml(v?.input?.title || '未命名')}</strong>」移入密码回收站吗？可随时在回收站中还原。
      </div>
      <div class="modal-foot">
        <button class="r-btn" onclick="closeModal()">取消</button>
        <button class="r-btn danger" onclick="deleteVaultItem('${escJsAttr(id)}')">确认删除</button>
      </div>
    `);
  };

  window.deleteVaultItem = async function deleteVaultItem(id) {
    closeModal();
    const existing = state.vaultItems.get(id);
    if (!existing) return;
    const nowSec = Math.floor(Date.now() / 1000);
    const trashed = { ...existing, updated_at: nowSec, deleted_at: nowSec };
    try {
      await pushMutation('vault_item', id, trashed, false);
      state.vaultItems.delete(id);
      state.trashedVaultItems.set(id, trashed);
      updateCounts(); renderVault();
      showToast('已移入密码回收站，可随时恢复');
    } catch (err) { showToast(err.message || '删除失败'); }
  };


    return {
      renderVault: window.renderVault,
      appendMoreVault,
      updateLiveTotps,
    };
  }
  global.RacoonVaultFactory = { createController };
})(window);
