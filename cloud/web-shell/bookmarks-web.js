// Racoon Cloud Bookmarks Module (Waterfall + Obsidian Lantern Spotlight + CRUD)
(function (global) {
  'use strict';
  const _t = (k, p) => (window.RacoonI18n ? window.RacoonI18n.t(k, p) : k);
  function createController(deps) {
    const {
      state, $, escHtml, escJsAttr, sanitizeHttpUrl, hostOf, avatarChar, bmToneClass, BM_TONES, isMobileView,
      pushMutation, updateCounts, updateMobileHeader, showToast,
      openModal, openActionSheet, closeModal, copyText, renderSyncingStageHtml,
    } = deps;

  // ==================== BOOKMARKS (1:1 Local Shortest-Column Obsidian Waterfall + Spotlight) ====================
  const expandedBmCats = new Set();
  const BM_COLLAPSE_LIMIT = 12;

  function computeBmCols() {
    const w = $('bmScroll')?.clientWidth || window.innerWidth - 68;
    if (window.innerWidth <= 780) return 1;
    const inner = Math.max(0, w - 32);
    return Math.max(1, Math.min(6, Math.floor((inner + 6) / (264 + 6))));
  }

  function hlMatch(text, q) {
    const s = String(text || '');
    if (!q) return escHtml(s);
    const idx = s.toLowerCase().indexOf(q);
    if (idx < 0) return escHtml(s);
    return escHtml(s.slice(0, idx)) + `<mark class="bm-hl">${escHtml(s.slice(idx, idx + q.length))}</mark>` + escHtml(s.slice(idx + q.length));
  }

  window.toggleBmCatExpand = function toggleBmCatExpand(catKey) {
    if (expandedBmCats.has(catKey)) expandedBmCats.delete(catKey);
    else expandedBmCats.add(catKey);
    renderBookmarks();
  };

  window.setBmSpace = function setBmSpace(spaceId) {
    state.bmSpaceFilter = spaceId;
    renderBookmarks();
    updateMobileHeader();
  };

  // Obsidian Lantern Spotlight tracker (matching _card-spotlight.scss)
  let bmSpotRaf = 0;
  function bindBookmarkSpotlight() {
    const stage = $('bmScroll');
    if (!stage || stage.__spotBound) return;
    stage.__spotBound = true;
    let lastX = -9999, lastY = -9999;

    const updateLights = () => {
      bmSpotRaf = 0;
      const cards = stage.querySelectorAll('.bm-cat-card');
      for (const card of cards) {
        const r = card.getBoundingClientRect();
        const dx = lastX < r.left ? r.left - lastX : lastX > r.right ? lastX - r.right : 0;
        const dy = lastY < r.top ? r.top - lastY : lastY > r.bottom ? lastY - r.bottom : 0;
        const dist = Math.hypot(dx, dy);
        if (dist === 0) {
          card.setAttribute('data-lit', 'hover');
          card.style.setProperty('--mx', `${(lastX - r.left).toFixed(1)}px`);
          card.style.setProperty('--my', `${(lastY - r.top).toFixed(1)}px`);
        } else if (dist < 180) {
          card.setAttribute('data-lit', 'near');
          card.style.setProperty('--mx', `${(lastX - r.left).toFixed(1)}px`);
          card.style.setProperty('--my', `${(lastY - r.top).toFixed(1)}px`);
        } else if (card.hasAttribute('data-lit')) {
          card.removeAttribute('data-lit');
        }
      }
    };

    stage.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse') return;
      lastX = e.clientX; lastY = e.clientY;
      const row = e.target.closest?.('.bm-row');
      if (row) {
        const rr = row.getBoundingClientRect();
        row.style.setProperty('--rx', `${(lastX - rr.left).toFixed(1)}px`);
        row.style.setProperty('--ry', `${(lastY - rr.top).toFixed(1)}px`);
      }
      if (!bmSpotRaf) bmSpotRaf = requestAnimationFrame(updateLights);
    }, { passive: true });

    stage.addEventListener('pointerleave', () => {
      stage.querySelectorAll('.bm-cat-card[data-lit]').forEach((c) => c.removeAttribute('data-lit'));
    });
  }

  window.renderBookmarks = function renderBookmarks() {
    bindBookmarkSpotlight();
    const spaces = Array.from(state.bmSpaces.values()).sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0));
    if (spaces.length > 1) {
      $('bmSpacePills').classList.remove('hidden');
      $('bmSpacePills').innerHTML = `<div class="dock-sep"></div>` +
        `<button class="dock-pill ${state.bmSpaceFilter === 'all' ? 'active' : ''}" onclick="setBmSpace('all')">${escHtml(_t('common.all'))}</button>` +
        spaces.map((s) => `<button class="dock-pill ${state.bmSpaceFilter === s.id ? 'active' : ''}" onclick="setBmSpace('${escJsAttr(s.id)}')">${escHtml(s.name)}</button>`).join('');
    } else {
      $('bmSpacePills').classList.add('hidden');
      $('bmSpacePills').innerHTML = '';
    }

    const q = ($('bmSearch').value || '').trim().toLowerCase();
    const cats = Array.from(state.bmCategories.values()).sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0));
    const catSpaceMap = new Map(cats.map((c) => [c.id, c.spaceId]));

    const items = Array.from(state.bmItems.values()).filter((i) => {
      if (state.bmSpaceFilter !== 'all' && catSpaceMap.get(i.categoryId) !== state.bmSpaceFilter) return false;
      if (!q) return true;
      return (i.title || '').toLowerCase().includes(q)
        || (i.url || '').toLowerCase().includes(q)
        || (i.note || '').toLowerCase().includes(q)
        || (i.description || '').toLowerCase().includes(q);
    });

    const mobileCreateBmHtml = (isMobileView() && !q)
      ? `<button type="button" class="m-inline-create is-bm" data-inline-create="bookmark" onclick="openBookmarkModal()"><span class="m-ic-plus" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg></span><span class="m-ic-label">${escHtml(_t('bm.add'))}</span></button>`
      : '';

    const showSyncStage = !q && state.bmSpaceFilter === 'all' && state.syncProgress.active && (state.syncProgress.initialLoad || !items.length);
    if (showSyncStage || !items.length) {
      $('bmScroll').innerHTML = showSyncStage
        ? renderSyncingStageHtml(_t('nav.bookmarks'))
        : `${mobileCreateBmHtml}
        <div class="empty-board">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M6.25 4.75A2.25 2.25 0 0 1 8.5 2.5h7a2.25 2.25 0 0 1 2.25 2.25V20.5L12 16.85 6.25 20.5V4.75Z"/></svg>
          <div>${escHtml(mobileCreateBmHtml ? _t('bm.emptyMobile') : _t('bm.emptyDesktop'))}</div>
        </div>`;
      return;
    }

    const byCat = new Map();
    for (const it of items) {
      const k = it.categoryId || '__other__';
      if (!byCat.has(k)) byCat.set(k, []);
      byCat.get(k).push(it);
    }

    const blocks = [];
    for (const c of cats) {
      const list = byCat.get(c.id);
      if (!list || !list.length) continue;
      list.sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned) || (a.sortOrder || 0) - (b.sortOrder || 0));
      byCat.delete(c.id);
      blocks.push({ id: c.id, name: c.name, color: c.color, list });
    }
    for (const [k, list] of byCat) {
      if (list.length) blocks.push({ id: k, name: _t('bm.uncategorized'), color: '', list });
    }

    // Greedy shortest-column masonry distribution (matching bookmark.component.ts)
    const colCount = computeBmCols();
    const cols = Array.from({ length: colCount }, () => ({ h: 0, html: [] }));
    const folderIco = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7a2 2 0 0 1 2-2h4.6l2 2H19a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z"/></svg>`;
    const copyIco = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>`;
    const delIco = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>`;

    for (const b of blocks) {
      const isExpanded = Boolean(q) || expandedBmCats.has(b.id);
      const shownList = isExpanded ? b.list : b.list.slice(0, BM_COLLAPSE_LIMIT);
      const hiddenCnt = b.list.length - shownList.length;
      const estH = 52 + shownList.length * 42 + (hiddenCnt > 0 || (expandedBmCats.has(b.id) && b.list.length > BM_COLLAPSE_LIMIT) ? 28 : 0);

      let best = cols[0];
      for (let i = 1; i < cols.length; i++) if (cols[i].h < best.h) best = cols[i];
      best.h += estH + 6;

      const tone = b.color && BM_TONES.includes(`tone-${b.color}`) ? `tone-${b.color}` : bmToneClass(b.name);
      const rowsHtml = shownList.map((it) => {
        const host = hostOf(it.url);
        const subExtra = it.note || it.description || '';
        const safeFav = it.favicon && (/^https?:\/\//i.test(it.favicon) || /^data:image\/(?:png|jpe?g|webp|gif|x-icon|vnd\.microsoft\.icon|avif);base64,/i.test(it.favicon));
        const rawMono = avatarChar(it.title || host);
        const monoChar = escHtml(rawMono);
        const favHtml = safeFav
          ? `<div class="bm-fav has-img"><img src="${escHtml(it.favicon)}" loading="lazy" decoding="async" onerror="this.parentElement.classList.remove('has-img');this.parentElement.textContent='${escJsAttr(rawMono)}'"/></div>`
          : `<div class="bm-fav">${monoChar}</div>`;
        const safeHref = sanitizeHttpUrl(it.url);
        const mainInner = `
              <span class="bm-row-tline">
                <span class="bm-row-t">${hlMatch(it.title || host, q)}</span>
                ${it.pinned ? `<span class="bm-row-pin" title="${escHtml(_t('bm.pinned'))}">★</span>` : ''}
              </span>
              <span class="bm-row-sub">
                <span class="bm-row-dom mono">${hlMatch(host, q)}</span>
                ${subExtra ? `<span style="opacity:.4;">·</span><span class="bm-row-note">${hlMatch(subExtra, q)}</span>` : ''}
              </span>`;
        const mainEl = safeHref
          ? `<a class="bm-row-main" href="${escHtml(safeHref)}" target="_blank" rel="noopener noreferrer" onclick="return onBmLinkClick(event, '${escJsAttr(it.id)}')">${mainInner}</a>`
          : `<div class="bm-row-main">${mainInner}</div>`;
        return `
          <div class="bm-row" onclick="onBmRowTap(event, '${escJsAttr(it.id)}')">
            ${favHtml}
            ${mainEl}
            <div class="bm-row-acts">
              <button class="r-icon-btn" title="${escHtml(_t('bm.copyLink'))}" onclick="event.stopPropagation();copyBmUrl('${escJsAttr(it.id)}')">${copyIco}</button>
              <button class="r-icon-btn danger" title="${escHtml(_t('bm.deleteBookmark'))}" onclick="event.stopPropagation();deleteBookmark('${escJsAttr(it.id)}')">${delIco}</button>
            </div>
            <span class="bm-mobile-more" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 6 6 6-6 6"/></svg>
            </span>
          </div>`;
      }).join('');

      const footHtml = (!q && b.list.length > BM_COLLAPSE_LIMIT)
        ? `<div class="bm-cat-foot"><button class="bm-more-btn" onclick="toggleBmCatExpand('${escJsAttr(b.id)}')">${escHtml(isExpanded ? _t('bm.collapse') : _t('bm.expandMore', { n: hiddenCnt }))}</button></div>`
        : '';

      best.html.push(`
        <div class="bm-cat-card ${tone}">
          <div class="bm-cat-head">
            <div class="bm-cat-hl">
              <span class="bm-cat-ico">${folderIco}</span>
              <span class="bm-cat-name">${escHtml(b.name)}</span>
            </div>
            <span class="bm-cat-cnt">${b.list.length}</span>
          </div>
          <div class="bm-cat-body">${rowsHtml}</div>
          ${footHtml}
        </div>`);
    }

    $('bmScroll').innerHTML = `${mobileCreateBmHtml}<div class="bm-masonry">${cols.map((c) => `<div class="bm-masonry-col">${c.html.join('')}</div>`).join('')}</div>`;
  };

  let selectedModalBmCat = '';
  window.pickModalBmCat = function pickModalBmCat(id) {
    selectedModalBmCat = id;
    document.querySelectorAll('.cat-pick-btn').forEach((el) => {
      el.classList.toggle('active', el.getAttribute('data-cat-id') === id);
    });
  };

  window.openBookmarkModal = function openBookmarkModal() {
    const cats = Array.from(state.bmCategories.values()).sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0));
    selectedModalBmCat = cats[0]?.id || '';
    const catChips = cats.length
      ? cats.map((c) => `<button type="button" class="cat-pick-btn ${c.id === selectedModalBmCat ? 'active' : ''}" data-cat-id="${escHtml(c.id)}" onclick="pickModalBmCat('${escJsAttr(c.id)}')">${escHtml(c.name)}</button>`).join('')
      : `<button type="button" class="cat-pick-btn active" data-cat-id="" onclick="pickModalBmCat('')">${escHtml(_t('bm.defaultCat'))}</button>`;
    openModal(`
      <div class="modal-title">${escHtml(_t('bm.modalTitle'))}</div>
      <div class="field"><label>${escHtml(_t('bm.urlLabel'))}</label><input id="mBmUrl" class="r-inp mono" type="url" inputmode="url" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="next" placeholder="https://..." /></div>
      <div class="field"><label>${escHtml(_t('bm.titleLabel'))}</label><input id="mBmTitle" class="r-inp" enterkeyhint="done" placeholder="${escHtml(_t('bm.titlePlaceholder'))}" /></div>
      <div class="field"><label>${escHtml(_t('bm.catLabel'))}</label><div class="cat-pill-picker">${catChips}</div></div>
      <div class="modal-foot">
        <button class="r-btn" onclick="closeModal()">${escHtml(_t('common.cancel'))}</button>
        <button class="r-btn primary" onclick="submitBookmark()">${escHtml(_t('common.encSave'))}</button>
      </div>
    `);
    setTimeout(() => $('mBmUrl')?.focus(), 50);
  };

  window.submitBookmark = async function submitBookmark() {
    let url = ($('mBmUrl').value || '').trim();
    if (!url) return showToast(_t('bm.enterUrl'));
    if (!/^https?:\/\//i.test(url)) url = 'https://' + url;
    const title = ($('mBmTitle').value || '').trim() || hostOf(url) || url;
    const categoryId = selectedModalBmCat || '';
    const now = Date.now();
    const item = {
      id: crypto.randomUUID(), categoryId, url, normalizedUrl: url, title,
      description: '', note: '', favicon: '', pinned: false, sortOrder: 0,
      visitCount: 0, lastVisitedAt: 0, source: 'web', sourceKey: '', createdAt: now, updatedAt: now,
    };
    try {
      await pushMutation('bookmark_item', item.id, item, false);
      state.bmItems.set(item.id, item);
      updateCounts(); renderBookmarks(); closeModal();
      showToast(_t('bm.savedToast'));
    } catch (err) { showToast(err.message || _t('common.saveFailed')); }
  };

  window.onBmRowTap = function onBmRowTap(e, id) {
    if (!isMobileView()) return;
    e.preventDefault();
    openBmActionSheet(id);
  };

  window.onBmLinkClick = function onBmLinkClick(e, id) {
    if (!isMobileView()) return true;
    e.preventDefault();
    e.stopPropagation();
    openBmActionSheet(id);
    return false;
  };

  window.copyBmUrl = function copyBmUrl(id) {
    const it = state.bmItems.get(id);
    if (!it || !it.url) return showToast(_t('bm.emptyUrl'));
    void copyText(it.url, _t('bm.copiedUrl'));
  };

  window.openBmActionSheet = function openBmActionSheet(id) {
    const it = state.bmItems.get(id);
    if (!it) return;
    openActionSheet(
      it.title || hostOf(it.url),
      hostOf(it.url) || it.url,
      [
        { label: _t('bm.openNewTab'), href: sanitizeHttpUrl(it.url) || undefined, onclick: sanitizeHttpUrl(it.url) ? undefined : `showToast('${escJsAttr(_t('common.unsupportedProtocol'))}');closeModal()` },
        { label: _t('bm.copyUrl'), onclick: `copyBmUrl('${escJsAttr(it.id)}');closeModal()` },
        { label: _t('bm.deleteBookmark'), danger: true, onclick: `closeModal();deleteBookmark('${escJsAttr(it.id)}')` },
      ]
    );
  };

  window.deleteBookmark = async function deleteBookmark(id) {
    try {
      await pushMutation('bookmark_item', id, null, true);
      state.bmItems.delete(id);
      updateCounts(); renderBookmarks();
      showToast(_t('bm.deletedToast'));
    } catch (err) { showToast(err.message || _t('common.deleteFailed')); }
  };


    return { renderBookmarks: window.renderBookmarks };
  }
  global.RacoonBookmarksFactory = { createController };
})(window);
