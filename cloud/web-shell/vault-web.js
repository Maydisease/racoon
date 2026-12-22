// Racoon Cloud Vault Module (Mosaic/List + Live TOTP + Password Generator + Security Audit + Trash)
(function (global) {
  'use strict';
  const _t = (k, p) => (window.RacoonI18n ? window.RacoonI18n.t(k, p) : k);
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
    const title = inp.title || _t('common.untitled');
    const bg = vaultCardColor(title);
    const firstUrl = (inp.urls || []).find(Boolean) || '';
    const sub = inp.username || (firstUrl ? hostOf(firstUrl) : ((inp.fields || [])[0]?.value || _t('vault.tapForDetails')));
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
        sentinel.outerHTML = sentinelHtml('vaultSentinel', hasMore, total, _t('common.unitVault'));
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
              <div class="vaudit-item-t">${escHtml(inp.title || _t('common.untitled'))}</div>
              <div class="vaudit-item-s">${escHtml(inp.username || (inp.urls || [])[0] || '')} · ${badgeFn(r)}</div>
            </div>
            <button type="button" class="r-btn primary sm" onclick="openVaultModal('${escJsAttr(v.id)}', true)">${escHtml(_t('vault.changeNow'))}</button>
          </div>`;
      }).join('')
      : `<div style="font-size:12.5px;color:#34D399;padding:6px 2px;">${escHtml(_t('vault.auditAllSafe'))}</div>`;

    $('vaultScroll').innerHTML = `
      <div class="vaudit-wrap">
        <div class="vaudit-hero">
          <div>
            <div style="font-size:12px;color:#94A3B8;">${escHtml(_t('vault.auditScoreDesc'))}</div>
            <div class="vaudit-score" style="color:${scoreColor};">${audit.score}<span style="font-size:15px;opacity:.65;"> / 100</span></div>
          </div>
          <div class="vaudit-stats">
            <div class="vaudit-stat"><div class="vaudit-stat-n" style="color:#F87171;">${audit.weak.length}</div><div class="vaudit-stat-l">${escHtml(_t('vault.auditWeakStat'))}</div></div>
            <div class="vaudit-stat"><div class="vaudit-stat-n" style="color:#FBBF24;">${audit.reused.length}</div><div class="vaudit-stat-l">${escHtml(_t('vault.auditReusedStat'))}</div></div>
            <div class="vaudit-stat"><div class="vaudit-stat-n" style="color:#38BDF8;">${audit.noTotp.length}</div><div class="vaudit-stat-l">${escHtml(_t('vault.auditNo2faStat'))}</div></div>
          </div>
        </div>
        <div class="vaudit-sec">
          <div class="vaudit-sec-title"><span style="color:#F87171;">●</span> ${escHtml(_t('vault.auditWeakSec', { n: audit.weak.length }))}</div>
          ${renderRows(audit.weak, (r) => `<span style="color:${r.strength.color};">${escHtml(_t('vault.auditStrength', { label: r.strength.label }))}</span>`)}
        </div>
        <div class="vaudit-sec">
          <div class="vaudit-sec-title"><span style="color:#FBBF24;">●</span> ${escHtml(_t('vault.auditReusedSec', { n: audit.reused.length }))}</div>
          ${renderRows(audit.reused, (r) => escHtml(_t('vault.auditReusedCount', { n: r.count })))}
        </div>
        <div class="vaudit-sec">
          <div class="vaudit-sec-title"><span style="color:#38BDF8;">●</span> ${escHtml(_t('vault.auditNo2faSec', { n: audit.noTotp.length }))}</div>
          ${renderRows(audit.noTotp, () => escHtml(_t('vault.auditNoTotp')))}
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
      $('vaultScroll').innerHTML = `<div class="empty-board"><div>${escHtml(_t('vault.trashEmpty'))}</div></div>`;
      return;
    }
    $('vaultScroll').innerHTML = `
      <div class="vaudit-wrap">
        <div class="trash-banner">
          <span>${escHtml(_t('vault.trashBanner', { n: trashed.length }))}</span>
          <button type="button" class="r-btn sm" onclick="setVaultFilter('all')">${escHtml(_t('note.backToAll'))}</button>
        </div>
        <div class="vaudit-sec">
          ${trashed.map((v) => `
            <div class="vaudit-item" data-trash-vault="${escHtml(v.id)}">
              <div>
                <div class="vaudit-item-t">${escHtml(v.input?.title || _t('common.untitled'))}</div>
                <div class="vaudit-item-s">${escHtml(v.input?.username || _t('vault.inTrash'))}</div>
              </div>
              <div style="display:flex;gap:6px;">
                <button type="button" class="r-btn primary sm" onclick="restoreTrashedVaultItem('${escJsAttr(v.id)}')">${escHtml(_t('common.restore'))}</button>
                <button type="button" class="r-btn danger sm" onclick="purgeTrashedVaultItem('${escJsAttr(v.id)}')">${escHtml(_t('common.purge'))}</button>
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
      showToast(_t('vault.restoredToast'));
    } catch (err) { showToast(err?.message || _t('common.restoreFailed')); }
  };

  window.purgeTrashedVaultItem = async function purgeTrashedVaultItem(id) {
    const v = state.trashedVaultItems.get(id);
    if (!v) return;
    if (!window.confirm(_t('vault.purgeConfirm', { title: v.input?.title || _t('common.untitled') }))) return;
    try {
      await pushMutation('vault_item', id, null, true);
      state.trashedVaultItems.delete(id);
      updateCounts(); renderVault();
      showToast(_t('vault.purgedToast'));
    } catch (err) { showToast(err?.message || _t('common.purgeFailed')); }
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
      .sort((a, b) => Number(!!b.input?.favorite) - Number(!!a.input?.favorite) || (a.input?.title || '').localeCompare(b.input?.title || '', window.RacoonI18n ? window.RacoonI18n.getIntlLocale() : 'en-US'));

    const mobileCreateVaultHtml = (isMobileView() && !q)
      ? `<button type="button" class="m-inline-create is-vault" data-inline-create="vault" onclick="openVaultModal(null)"><span class="m-ic-plus" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg></span><span class="m-ic-label">${escHtml(_t('vault.addPassword'))}</span></button>`
      : '';

    pagedList.vault = items;
    const showSyncStage = !q && state.vaultFilter === 'all' && state.syncProgress.active && (state.syncProgress.initialLoad || !items.length);
    if (showSyncStage || !items.length) {
      pagedRendered.vault = 0;
      $('vaultScroll').innerHTML = showSyncStage
        ? renderSyncingStageHtml(_t('nav.vault'))
        : `${mobileCreateVaultHtml}
        <div class="empty-board">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M8.25 10.5V7.5a3.75 3.75 0 0 1 7.5 0v3"/><rect x="4.75" y="10.5" width="14.5" height="9.5" rx="2.5"/></svg>
          <div>${escHtml(mobileCreateVaultHtml ? _t('vault.emptyMobile') : _t('vault.emptyDesktop'))}</div>
        </div>`;
      return;
    }

    const slice = items.slice(0, visibleLimit.vault);
    pagedRendered.vault = slice.length;
    const hasMore = items.length > slice.length;

    // Pure C-side Native iOS Apple Passwords List on Mobile (<= 780px)
    if (isMobileView()) {
      const html = `${mobileCreateVaultHtml}<div class="vm-list">${slice.map(renderMobileVaultRow).join('')}</div>`
        + sentinelHtml('vaultSentinel', hasMore, items.length, _t('common.unitVault'));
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
      const title = inp.title || _t('common.untitled');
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
            <span class="v-k">${idx === 0 ? escHtml(_t('vault.url')) : ''}</span>
            ${href ? `<a class="v-v v-link" href="${escHtml(href)}" target="_blank" rel="noopener noreferrer">${escHtml(hostOf(u))}</a>` : `<span class="v-v">${escHtml(hostOf(u))}</span>`}
            <div class="v-row-acts">
              ${href ? `<a class="v-act" href="${escHtml(href)}" target="_blank" rel="noopener noreferrer" title="${escHtml(_t('vault.openUrl'))}">${openIco}</a>` : ''}
              <button class="v-act" title="${escHtml(_t('vault.copyUrl'))}" onclick="copyVaultField('${escJsAttr(v.id)}', 'url', ${idx})">${copyIco}</button>
            </div>
          </div>`);
      });

      if (inp.username) {
        rows.push(`
          <div class="v-row">
            <span class="v-k">${escHtml(_t('vault.username'))}</span>
            <span class="v-v">${escHtml(inp.username)}</span>
            <div class="v-row-acts">
              <button class="v-act" title="${escHtml(_t('vault.copyUsername'))}" onclick="copyVaultField('${escJsAttr(v.id)}', 'username')">${copyIco}</button>
            </div>
          </div>`);
      }

      if (inp.password) {
        rows.push(`
          <div class="v-row ${shown ? '' : 'dim'}" data-vault-pw-row="${escHtml(v.id)}">
            <span class="v-k">${escHtml(_t('vault.password'))}</span>
            <span class="v-v" data-vault-pw="${escHtml(v.id)}">${shown ? escHtml(inp.password) : '••••••••'}</span>
            <div class="v-row-acts">
              <button class="v-act" title="${escHtml(_t('vault.copyPassword'))}" onclick="copyVaultField('${escJsAttr(v.id)}', 'password')">${copyIco}</button>
            </div>
          </div>`);
      }

      if (inp.totp) {
        rows.push(`
          <div class="v-row">
            <span class="v-k">${escHtml(_t('vault.totp'))}</span>
            <span class="v-v v-totp-inline">
              <span class="v-totp-code" data-totp-id="${escHtml(v.id)}">--- ---</span>
              <span class="v-totp-rem" data-totp-rem="${escHtml(v.id)}">--s</span>
            </span>
            <div class="v-row-acts">
              <button class="v-act" title="${escHtml(_t('vault.copyTotp'))}" onclick="copyTotp('${escJsAttr(v.id)}')">${copyIco}</button>
            </div>
          </div>`);
      }

      fields.forEach((f, idx) => {
        const isHid = Boolean(f.hidden);
        const val = f.value || '';
        rows.push(`
          <div class="v-row ${isHid && !shown ? 'dim' : ''}" ${isHid ? `data-vault-cf-row="${escHtml(v.id)}:${idx}"` : ''}>
            <span class="v-k">${escHtml(f.name || _t('vault.field'))}</span>
            <span class="v-v" ${isHid ? `data-vault-cf="${escHtml(v.id)}:${idx}"` : ''}>${isHid && !shown ? '••••••••' : escHtml(val)}</span>
            <div class="v-row-acts">
              <button class="v-act" title="${escHtml(_t('common.copy'))}" onclick="copyVaultField('${escJsAttr(v.id)}', 'field', ${idx})">${copyIco}</button>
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
            ${inp.favorite ? `<span class="v-fav-star" title="${escHtml(_t('vault.filterFav'))}">★</span>` : ''}
            <div class="v-head-acts">
              ${hasSecret ? `<button class="v-act plain" data-vault-eye="${escHtml(v.id)}" title="${escHtml(shown ? _t('vault.hidePlain') : _t('vault.showPlain30s'))}" onclick="toggleReveal('${escJsAttr(v.id)}')">${shown ? eyeOffIco : eyeOpenIco}</button>` : ''}
              <button class="v-act plain v-desktop-only" title="${escHtml(_t('common.edit'))}" onclick="openVaultModal('${escJsAttr(v.id)}')">${editIco}</button>
              <button class="v-act plain v-desktop-only" title="${escHtml(_t('common.delete'))}" onclick="confirmDeleteVault('${escJsAttr(v.id)}')">${delIco}</button>
              <button type="button" class="v-mobile-more" title="${escHtml(_t('common.moreActions'))}" onclick="openVaultActionSheet('${escJsAttr(v.id)}')">
                <svg viewBox="0 0 24 24" fill="currentColor"><circle cx="6" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="18" cy="12" r="1.6"/></svg>
              </button>
            </div>
          </div>
          ${rows.length ? `<div class="v-body">${rows.join('')}</div>` : ''}
        </div>`);
    }

    let html = `<div id="vaultMasonryWrap" class="vault-masonry-wrap" style="zoom:${vaultZoomPct}%;"><div class="vault-masonry">${cols.map((c) => `<div class="vault-col">${c.html.join('')}</div>`).join('')}</div></div>`;
    html += sentinelHtml('vaultSentinel', hasMore, items.length, _t('common.unitVault'));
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
      return copyText(cached.code, _t('vault.copiedTotp', { code: cached.code }));
    }
    const res = await computeTotp(v.input.totp);
    if (res) {
      totpCache.set(id, { counter: nowCounter, code: res.code });
      await copyText(res.code, _t('vault.copiedTotp', { code: res.code }));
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
      eyeEl.title = shown ? _t('vault.hidePlain') : _t('vault.showPlain30s');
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
    if (kind === 'username') return void copyText(inp.username, _t('vault.copiedUsername'));
    if (kind === 'password') return void copySecret(inp.password);
    if (kind === 'notes') return void copyText(inp.notes, _t('vault.copiedNotes'));
    if (kind === 'url') {
      const urls = (inp.urls || []).filter(Boolean);
      const u = urls[idx ?? 0];
      if (!u) return showToast(_t('vault.urlEmpty'));
      const href = /^https?:\/\//i.test(u) ? u : 'https://' + u;
      return void copyText(href, _t('vault.copiedUrl'));
    }
    if (kind === 'field') {
      const fields = (inp.fields || []).filter((f) => f && (f.name || f.value));
      const f = fields[idx ?? 0];
      if (!f) return;
      const lbl = (f.name || _t('vault.field')).trim();
      return void copyText(f.value || '', _t('vault.copiedField', { label: lbl }));
    }
  };

  const vaultGenCfg = { length: 20, upper: true, lower: true, digits: true, symbols: true, noAmbiguous: true };


  window.updateVaultPassStrength = function updateVaultPassStrength() {
    const val = $('mVPass')?.value || '';
    const st = evaluatePasswordStrength(val);
    if ($('vgenFill')) { $('vgenFill').style.width = `${st.pct}%`; $('vgenFill').style.background = st.color; }
    if ($('vgenLabel')) { $('vgenLabel').textContent = val ? _t('vault.strengthLabelLen', { label: st.label, len: val.length }) : _t('vault.strengthLabel', { label: st.label }); $('vgenLabel').style.color = st.color; }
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
      <div class="modal-title">${escHtml(existing ? _t('vault.modalEdit') : _t('vault.modalNew'))}</div>
      <div class="field"><label>${escHtml(_t('vault.titleLabel'))}</label><input id="mVTitle" class="r-inp" enterkeyhint="next" value="${escHtml(inp.title)}" placeholder="${escHtml(_t('vault.titlePlaceholder'))}" /></div>
      <div class="field"><label>${escHtml(_t('vault.accountLabel'))}</label><input id="mVUser" class="r-inp" inputmode="email" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="next" value="${escHtml(inp.username)}" /></div>
      <div class="field">
        <label>${escHtml(_t('vault.password'))}</label>
        <div class="vgen-row">
          <input id="mVPass" class="r-inp mono" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="next" value="${escHtml(inp.password)}" oninput="updateVaultPassStrength()" />
          <button type="button" class="r-btn sm" onclick="applyGeneratedVaultPassword()">${escHtml(_t('vault.generate'))}</button>
          <button type="button" class="r-btn sm" title="${escHtml(_t('vault.genOptsTitle'))}" onclick="toggleVaultGenDrawer()">${escHtml(_t('vault.genOpts'))}</button>
        </div>
        <div class="vgen-meter">
          <div class="vgen-bar"><div id="vgenFill" class="vgen-fill"></div></div>
          <span id="vgenLabel" class="mono">${escHtml(_t('vault.strengthLabel', { label: '—' }))}</span>
        </div>
        <div id="vgenDrawer" class="vgen-drawer hidden">
          <div class="vgen-len-row">
            <span>${escHtml(_t('vault.genLength'))} <strong id="vgenLenVal" class="mono">${vaultGenCfg.length}</strong></span>
            <input id="vgenLen" type="range" min="8" max="48" value="${vaultGenCfg.length}" oninput="applyGeneratedVaultPassword()" />
          </div>
          <div class="vgen-opts">
            <label class="vgen-opt"><input id="vgenUpper" type="checkbox" ${vaultGenCfg.upper ? 'checked' : ''} onchange="applyGeneratedVaultPassword()" /> A-Z</label>
            <label class="vgen-opt"><input id="vgenLower" type="checkbox" ${vaultGenCfg.lower ? 'checked' : ''} onchange="applyGeneratedVaultPassword()" /> a-z</label>
            <label class="vgen-opt"><input id="vgenDigits" type="checkbox" ${vaultGenCfg.digits ? 'checked' : ''} onchange="applyGeneratedVaultPassword()" /> 0-9</label>
            <label class="vgen-opt"><input id="vgenSymbols" type="checkbox" ${vaultGenCfg.symbols ? 'checked' : ''} onchange="applyGeneratedVaultPassword()" /> !@#$</label>
            <label class="vgen-opt"><input id="vgenNoAmb" type="checkbox" ${vaultGenCfg.noAmbiguous ? 'checked' : ''} onchange="applyGeneratedVaultPassword()" /> ${escHtml(_t('vault.genNoAmb'))}</label>
          </div>
        </div>
      </div>
      <div class="field"><label>${escHtml(_t('vault.url'))}</label><input id="mVUrl" class="r-inp mono" type="url" inputmode="url" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="next" value="${escHtml((inp.urls || [])[0] || '')}" placeholder="https://..." /></div>
      <div class="field"><label>${escHtml(_t('vault.totpLabel'))}</label><input id="mVTotp" class="r-inp mono" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="next" value="${escHtml(inp.totp || '')}" placeholder="${escHtml(_t('vault.totpPlaceholder'))}" /></div>
      <div class="field"><label>${escHtml(_t('vault.tagsLabel'))}</label><input id="mVTags" class="r-inp" enterkeyhint="next" value="${escHtml((inp.tags || []).join(', '))}" /></div>
      <div class="field"><label>${escHtml(_t('vault.notesLabel'))}</label><textarea id="mVNotes" class="r-txt" enterkeyhint="enter" style="min-height:68px;">${escHtml(inp.notes || '')}</textarea></div>
      <div class="modal-foot">
        <button class="r-btn" onclick="closeModal()">${escHtml(_t('common.cancel'))}</button>
        <button class="r-btn primary" onclick="submitVaultItem(${editId ? `'${escJsAttr(editId)}'` : 'null'})">${escHtml(_t('common.encSave'))}</button>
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
    if (!title) return showToast(_t('vault.titleRequired'));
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
      showToast(_t('vault.savedToast'));
    } catch (err) { showToast(err.message || _t('common.saveFailed')); }
  };

  window.openVaultDetailSheet = function openVaultDetailSheet(id) {
    const v = state.vaultItems.get(id);
    if (!v) return;
    const inp = v.input || {};
    const title = inp.title || _t('common.untitled');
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
            <span class="vd-row-lbl">${escHtml(_t('vault.username'))}</span>
            <span class="vd-row-val">${escHtml(inp.username)}</span>
          </div>
        </div>`);
    }
    if (inp.password) {
      rows.push(`
        <div class="vd-row" onclick="copyVaultField('${escJsAttr(id)}', 'password')">
          <div class="vd-row-main">
            <span class="vd-row-lbl">${escHtml(_t('vault.password'))}</span>
            <span class="vd-row-val ${shown ? '' : 'dim'}" data-vault-pw="${escHtml(id)}">${shown ? escHtml(inp.password) : '••••••••'}</span>
          </div>
          <div class="vd-row-side" onclick="event.stopPropagation()">
            <button type="button" class="vd-inline-act muted" data-vault-eye="${escHtml(id)}" title="${escHtml(shown ? _t('vault.hidePlain') : _t('vault.showPlain'))}" onclick="toggleReveal('${escJsAttr(id)}')">${shown ? eyeOffIco : eyeOpenIco}</button>
          </div>
        </div>`);
    }
    if (inp.totp) {
      rows.push(`
        <div class="vd-row" onclick="copyTotp('${escJsAttr(id)}')">
          <div class="vd-row-main">
            <span class="vd-row-lbl">${escHtml(_t('vault.totp'))}</span>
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
            <span class="vd-row-lbl">${escHtml(idx === 0 ? _t('vault.website') : _t('vault.websiteN', { n: idx + 1 }))}</span>
            <span class="vd-row-val">${escHtml(hostOf(u))}</span>
          </div>
          ${href ? `<div class="vd-row-side" onclick="event.stopPropagation()">
            <a class="vd-inline-act" href="${escHtml(href)}" target="_blank" rel="noopener noreferrer">${escHtml(_t('common.open'))}</a>
          </div>` : ''}
        </div>`);
    });
    fields.forEach((f, idx) => {
      const isHid = Boolean(f.hidden);
      const val = f.value || '';
      rows.push(`
        <div class="vd-row" onclick="copyVaultField('${escJsAttr(id)}', 'field', ${idx})">
          <div class="vd-row-main">
            <span class="vd-row-lbl">${escHtml(f.name || _t('vault.customField'))}</span>
            <span class="vd-row-val ${isHid && !shown ? 'dim' : ''}" ${isHid ? `data-vault-cf="${escHtml(id)}:${idx}"` : ''}>${isHid && !shown ? '••••••••' : escHtml(val)}</span>
          </div>
          ${isHid && !inp.password && idx === 0 ? `<div class="vd-row-side" onclick="event.stopPropagation()"><button type="button" class="vd-inline-act muted" data-vault-eye="${escHtml(id)}" onclick="toggleReveal('${escJsAttr(id)}')">${shown ? eyeOffIco : eyeOpenIco}</button></div>` : ''}
        </div>`);
    });
    if (inp.notes) {
      rows.push(`
        <div class="vd-row" onclick="copyVaultField('${escJsAttr(id)}', 'notes')">
          <div class="vd-row-main">
            <span class="vd-row-lbl">${escHtml(_t('vault.notesLabel'))}</span>
            <span class="vd-row-val plain">${escHtml(inp.notes)}</span>
          </div>
        </div>`);
    }

    const subText = (inp.tags && inp.tags.length) ? inp.tags.join(' · ') : (urls[0] ? hostOf(urls[0]) : _t('vault.e2eEntry'));
    openModal(`
      <div class="vd-nav">
        <button type="button" class="vd-nav-btn muted" onclick="closeModal()">${escHtml(_t('common.done'))}</button>
        <button type="button" class="vd-nav-btn" onclick="openVaultModal('${escJsAttr(id)}')">${escHtml(_t('common.edit'))}</button>
      </div>
      <div class="vd-scroll">
        <div class="vd-hero">
          <div class="vd-badge" style="--v-bg:${bg};">${escHtml(avatarChar(title))}</div>
          <div class="vd-hero-info">
            <div class="vd-hero-title">${escHtml(title)}</div>
            <div class="vd-hero-sub">${escHtml(subText)}</div>
          </div>
        </div>
        ${rows.length ? `<div class="vd-group">${rows.join('')}</div><div class="vd-tap-hint">${escHtml(_t('vault.tapRowCopy'))}</div>` : ''}
        <button type="button" class="vd-danger-btn" onclick="confirmDeleteVault('${escJsAttr(id)}')">${escHtml(_t('vault.deleteEntry'))}</button>
      </div>
    `, 'detail');
    if (inp.totp) updateLiveTotps();
  };

  window.openVaultActionSheet = window.openVaultDetailSheet;

  window.confirmDeleteVault = function confirmDeleteVault(id) {
    const v = state.vaultItems.get(id);
    if (isMobileView()) {
      openActionSheet(
        _t('vault.deleteConfirmTitle'),
        _t('vault.deleteConfirmMobile', { title: v?.input?.title || _t('common.untitled') }),
        [{ label: _t('vault.deleteAction'), danger: true, onclick: `deleteVaultItem('${escJsAttr(id)}')` }]
      );
      return;
    }
    openModal(`
      <div class="modal-title">${escHtml(_t('vault.deleteConfirmTitle'))}</div>
      <div style="font-size:13px;color:var(--muted);line-height:1.6;">
        ${escHtml(_t('vault.deleteConfirmDesktopPrefix'))}<strong style="color:#F1F5F9;">${escHtml(v?.input?.title || _t('common.untitled'))}</strong>${escHtml(_t('vault.deleteConfirmDesktopSuffix'))}
      </div>
      <div class="modal-foot">
        <button class="r-btn" onclick="closeModal()">${escHtml(_t('common.cancel'))}</button>
        <button class="r-btn danger" onclick="deleteVaultItem('${escJsAttr(id)}')">${escHtml(_t('common.confirmDelete'))}</button>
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
      showToast(_t('vault.trashedToast'));
    } catch (err) { showToast(err.message || _t('common.deleteFailed')); }
  };


    return {
      renderVault: window.renderVault,
      appendMoreVault,
      updateLiveTotps,
    };
  }
  global.RacoonVaultFactory = { createController };
})(window);
