// Racoon Cloud Native iOS Keyboard Viewport, Form Ergonomics & Monaco iOS Paste/Trackpad Module
// Extracted from app.js (v2.30.0 modular web-shell) — zero undeclared globals (guarded by check-web-shell-scope.mjs).
(function (global) {
  'use strict';
  const _t = (k, p) => (window.RacoonI18n ? window.RacoonI18n.t(k, p) : k);

  function createController(deps) {
    const {
      $, state, webMonaco, webWysiwyg, isMobileView, closeModal,
      setNoteMode, flushWebAutoSave, triggerNoteImageUpload, uploadAndInsertNoteImages,
    } = deps;

    let monacoToolbarRunner = null;
    let monacoTrackpadBridge = null;

    function isWysiwygEditActive() {
      return !state.noteReadMode && state.noteEditEngine === 'wysiwyg' && Boolean(webWysiwyg?.ctrl);
    }

    function isTouchMobileViewport() {
      return isMobileView() && ('ontouchstart' in window || navigator.maxTouchPoints > 0);
    }

    function moveWysiwygCaretBy(dLine, dChar) {
      const ctrl = webWysiwyg?.ctrl;
      const ed = ctrl?.getEditor?.();
      if (!ed || ed.isDestroyed) return null;
      const { state: pmState, view } = ed;
      const curPos = pmState.selection.head;
      const maxPos = pmState.doc.content.size;
      let nextPos = curPos;
      if (dChar !== 0) {
        let p = curPos + (dChar > 0 ? 1 : -1);
        while (p >= 1 && p <= maxPos) {
          try {
            if (pmState.doc.resolve(p).parent.inlineContent) {
              nextPos = p;
              break;
            }
          } catch {}
          p += dChar > 0 ? 1 : -1;
        }
      } else if (dLine !== 0) {
        try {
          const coords = view.coordsAtPos(curPos);
          if (coords) {
            const targetY = coords.top + (coords.bottom - coords.top) * 0.5 + dLine * 28;
            const hit = view.posAtCoords({ left: coords.left, top: targetY });
            if (hit && typeof hit.pos === 'number') nextPos = hit.pos;
          }
        } catch {}
      }
      if (nextPos !== curPos) {
        ed.commands.setTextSelection(nextPos);
        ctrl.revealCaretInViewport($('noteWysiwygHost'), 56);
      }
      const md = ctrl.getMarkdown();
      const totalLines = Math.max(1, md.split('\n').length);
      const ratio = maxPos > 0 ? nextPos / maxPos : 0;
      const approxLine = Math.max(1, Math.min(totalLines, Math.round(ratio * totalLines) || 1));
      return { lineNumber: approxLine, column: nextPos };
    }

    function bindSharedKbdBar() {
      const kbdBar = $('monacoKbdBar');
      if (!kbdBar || kbdBar.dataset.bound === '1') return;
      kbdBar.dataset.bound = '1';
      let kbdBarTouch = null;
      let lastTouchHandledAt = 0;

      const triggerKbdBarBtn = (btn) => {
        if (!btn) return;
        const act = btn.getAttribute('data-mkb');
        if (isWysiwygEditActive()) {
          if (act === 'done') {
            flushWebAutoSave();
            webWysiwyg.ctrl.blur();
            return;
          }
          if (act === 'image') {
            triggerNoteImageUpload();
            return;
          }
          if (act === 'left') { moveWysiwygCaretBy(0, -1); return; }
          if (act === 'right') { moveWysiwygCaretBy(0, 1); return; }
          if (!webMonaco.readOnly) {
            webWysiwyg.ctrl.execFormat(act);
            requestAnimationFrame(() => webWysiwyg.ctrl?.revealCaretInViewport($('noteWysiwygHost'), 56));
          }
          return;
        }
        if (monacoToolbarRunner) {
          monacoToolbarRunner(act);
          if (act !== 'done' && act !== 'image' && webMonaco.iosBridge) {
            try { webMonaco.iosBridge.focus({ preventScroll: true }); } catch {}
          }
        }
      };

      const resolveKbdBarBtn = (ev) => {
        const direct = ev.target?.closest?.('[data-mkb]');
        if (direct && kbdBar.contains(direct)) return direct;
        const pt = ev.touches?.[0] || ev.changedTouches?.[0] || ev;
        if (typeof pt?.clientX !== 'number') return null;
        let nearest = null;
        let bestDist = Infinity;
        for (const b of kbdBar.querySelectorAll('[data-mkb]')) {
          const r = b.getBoundingClientRect();
          if (r.width <= 0 || r.height <= 0) continue;
          const dx = pt.clientX < r.left ? (r.left - pt.clientX) : (pt.clientX > r.right ? (pt.clientX - r.right) : 0);
          if (dx < bestDist) {
            bestDist = dx;
            nearest = b;
          }
        }
        return bestDist <= 14 ? nearest : null;
      };

      kbdBar.addEventListener('mousedown', (ev) => {
        const btn = resolveKbdBarBtn(ev);
        if (!btn || btn.getAttribute('data-mkb') !== 'image') {
          ev.preventDefault();
        }
      });
      kbdBar.addEventListener('touchstart', (ev) => {
        if (ev.touches.length !== 1) return;
        const btn = resolveKbdBarBtn(ev);
        if (!btn) {
          ev.preventDefault();
          return;
        }
        const t = ev.touches[0];
        kbdBarTouch = { btn, x: t.clientX, y: t.clientY, cancelled: false };
        btn.classList.add('is-pressed');
        // Unconditionally preventDefault on touchstart for ALL formatting/undo/done buttons so iOS Safari
        // NEVER blurs the editor, NEVER loses caret/selection, and NEVER dismisses the keyboard!
        // (Only 'image' skips preventDefault so iOS Photo Library opens from a trusted click gesture.)
        if (btn.getAttribute('data-mkb') !== 'image') {
          ev.preventDefault();
        }
      }, { passive: false });
      kbdBar.addEventListener('touchmove', (ev) => {
        if (!kbdBarTouch || ev.touches.length !== 1) return;
        const t = ev.touches[0];
        // Generous 24px tolerance so natural iPhone thumb roll never cancels a tap
        if (Math.hypot(t.clientX - kbdBarTouch.x, t.clientY - kbdBarTouch.y) > 24) {
          kbdBarTouch.cancelled = true;
          kbdBarTouch.btn.classList.remove('is-pressed');
        }
      }, { passive: true });
      kbdBar.addEventListener('touchcancel', () => {
        if (kbdBarTouch) {
          kbdBarTouch.btn.classList.remove('is-pressed');
          kbdBarTouch = null;
        }
      }, { passive: true });
      kbdBar.addEventListener('touchend', (ev) => {
        const st = kbdBarTouch;
        kbdBarTouch = null;
        if (!st) return;
        st.btn.classList.remove('is-pressed');
        if (st.cancelled) return;
        if (st.btn.getAttribute('data-mkb') === 'image') return;
        ev.preventDefault();
        lastTouchHandledAt = performance.now();
        triggerKbdBarBtn(st.btn);
      }, { passive: false });
      kbdBar.addEventListener('click', (ev) => {
        const btn = resolveKbdBarBtn(ev);
        if (!btn) return;
        if (btn.getAttribute('data-mkb') !== 'image' && performance.now() - lastTouchHandledAt < 600) {
          ev.preventDefault();
          return;
        }
        ev.preventDefault();
        triggerKbdBarBtn(btn);
      });

      const nub = $('monacoTrackpadNub');
      const hud = $('monacoTrackpadHud');
      if (nub) {
        let scrub = null;
        nub.addEventListener('touchstart', (ev) => {
          if (ev.touches.length !== 1) return;
          ev.preventDefault();
          const t = ev.touches[0];
          const inWys = isWysiwygEditActive();
          const pos = inWys
            ? (moveWysiwygCaretBy(0, 0) || { lineNumber: 1, column: 1 })
            : (monacoTrackpadBridge?.getPos?.() || { lineNumber: 1, column: 1 });
          scrub = { lastX: t.clientX, lastY: t.clientY, accX: 0, accY: 0, inWys };
          nub.classList.add('is-scrubbing');
          if (hud) {
            hud.textContent = inWys ? _t('kbd.cursorPos', { col: pos.column }) : `L${pos.lineNumber} : C${pos.column}`;
            hud.classList.add('is-visible');
          }
        }, { passive: false });
        nub.addEventListener('touchmove', (ev) => {
          if (!scrub || ev.touches.length !== 1) return;
          ev.preventDefault();
          const t = ev.touches[0];
          scrub.accX += (t.clientX - scrub.lastX);
          scrub.accY += (t.clientY - scrub.lastY);
          scrub.lastX = t.clientX;
          scrub.lastY = t.clientY;
          let moved = null;
          while (Math.abs(scrub.accX) >= 9) {
            const dir = scrub.accX > 0 ? 1 : -1;
            scrub.accX -= dir * 9;
            moved = scrub.inWys
              ? moveWysiwygCaretBy(0, dir)
              : monacoTrackpadBridge?.moveBy?.(0, dir);
          }
          while (Math.abs(scrub.accY) >= 20) {
            const dir = scrub.accY > 0 ? 1 : -1;
            scrub.accY -= dir * 20;
            moved = scrub.inWys
              ? moveWysiwygCaretBy(dir, 0)
              : monacoTrackpadBridge?.moveBy?.(dir, 0);
          }
          if (moved && hud) {
            hud.textContent = scrub.inWys ? _t('kbd.cursorPos', { col: moved.column }) : `L${moved.lineNumber} : C${moved.column}`;
          }
        }, { passive: false });
        const endScrub = () => {
          if (!scrub) return;
          const wasWys = scrub.inWys;
          scrub = null;
          nub.classList.remove('is-scrubbing');
          if (hud) hud.classList.remove('is-visible');
          if (!wasWys && webMonaco.iosBridge) {
            try { webMonaco.iosBridge.focus({ preventScroll: true }); } catch {}
          }
        };
        nub.addEventListener('touchend', endScrub);
        nub.addEventListener('touchcancel', endScrub);
      }
    }

    // ==================== MOBILE KEYBOARD & VIEWPORT RECOVERY (iOS Safari / PWA) ====================
    function setupMobileKeyboardViewportSync() {
      let baseViewportH = Math.max(window.innerHeight || 0, window.visualViewport?.height || 0);
      let lastOrientation = window.innerWidth > window.innerHeight ? 'L' : 'P';
      let lastKbdOpen = false;
      let lastVvH = 0;
      let blurTimer = null;
      let revealTimer = null;

      const isEditableTarget = (el) => {
        if (!el || el.nodeType !== 1) return false;
        const tag = el.tagName;
        if (tag === 'TEXTAREA' || tag === 'SELECT') return !el.readOnly && !el.disabled;
        if (tag === 'INPUT') {
          const t = (el.type || 'text').toLowerCase();
          if (['checkbox', 'radio', 'range', 'file', 'button', 'submit', 'reset', 'hidden'].includes(t)) return false;
          return !el.readOnly && !el.disabled;
        }
        return Boolean(el.isContentEditable);
      };

      const resetPageScroll = () => {
        if (window.scrollX !== 0 || window.scrollY !== 0) {
          window.scrollTo(0, 0);
        }
        if (document.documentElement.scrollTop !== 0) document.documentElement.scrollTop = 0;
        if (document.body && document.body.scrollTop !== 0) document.body.scrollTop = 0;
      };

      // Keep the focused input/textarea comfortably visible in the golden zone inside its OWN inner scroll container
      // (never scrolling `window`, so iOS never triggers abnormal outer-viewport bounce-back!).
      const ensureFocusedControlVisible = (el) => {
        if (!isEditableTarget(el) || el.id === 'monacoIosPasteBridge') return;
        // For tall ProseMirror WYSIWYG contenteditable root, scroll to the exact text caret (NEVER el.bottom!)
        if (el.classList?.contains('rc-web-pm') || el.closest?.('.note-wysiwyg-host')) {
          webWysiwyg?.ctrl?.revealCaretInViewport?.($('noteWysiwygHost'), 56);
          return;
        }
        const vv = window.visualViewport;
        const vvH = vv ? vv.height : window.innerHeight;
        if (!vvH || vvH < 120) return;

        let scroller = el.parentElement;
        while (scroller && scroller !== document.body && scroller !== document.documentElement) {
          const cs = getComputedStyle(scroller);
          const oy = cs.overflowY;
          if ((oy === 'auto' || oy === 'scroll') && scroller.scrollHeight > scroller.clientHeight + 2) {
            break;
          }
          scroller = scroller.parentElement;
        }
        if (!scroller || scroller === document.body || scroller === document.documentElement) return;

        const sr = scroller.getBoundingClientRect();
        const fieldWrap = el.closest('.field') || el;
        const fr = fieldWrap.getBoundingClientRect();
        const er = el.getBoundingClientRect();
        const padTop = 16;
        const padBottom = 28;
        const visibleTop = Math.max(sr.top, 0) + padTop;
        const visibleBottom = Math.min(sr.bottom, vvH) - padBottom;

        let deltaScroll = 0;
        if (er.bottom > visibleBottom) {
          const idealBottom = Math.min(visibleBottom, visibleTop + (visibleBottom - visibleTop) * 0.72);
          deltaScroll = er.bottom - idealBottom;
        } else if (fr.top < visibleTop) {
          deltaScroll = fr.top - visibleTop;
        }
        if (Math.abs(deltaScroll) >= 2) {
          try {
            scroller.scrollTo({ top: Math.max(0, scroller.scrollTop + deltaScroll), behavior: 'smooth' });
          } catch {
            scroller.scrollTop += deltaScroll;
          }
        }
      };

      const syncViewport = () => {
        const root = document.documentElement;
        if (window.innerWidth > 780) {
          root.classList.remove('is-kbd-open');
          root.style.removeProperty('--kbd-inset');
          root.style.removeProperty('--vvh');
          root.style.removeProperty('--vv-top');
          lastKbdOpen = false;
          lastVvH = 0;
          return;
        }
        const curOri = window.innerWidth > window.innerHeight ? 'L' : 'P';
        if (curOri !== lastOrientation) {
          lastOrientation = curOri;
          baseViewportH = Math.max(window.innerHeight || 0, window.visualViewport?.height || 0);
        }
        const vv = window.visualViewport;
        const layoutH = window.innerHeight || root.clientHeight || baseViewportH;
        const curH = vv ? vv.height : layoutH;
        const vvTop = vv ? Math.max(0, Math.round(vv.offsetTop)) : 0;

        if (!lastKbdOpen && Math.max(curH, layoutH) > baseViewportH) {
          baseViewportH = Math.max(curH, layoutH);
        }

        // Keyboard height is ALWAYS (fullLayoutH - visualViewport.height); NEVER subtract vv.offsetTop!
        const kbdHeight = Math.max(0, Math.round(Math.max(baseViewportH, layoutH) - curH));
        const kbdOpen = kbdHeight > 110;
        const vvHRounded = Math.round(curH);
        const heightChanged = Math.abs(vvHRounded - lastVvH) >= 2;

        root.classList.toggle('is-kbd-open', kbdOpen);
        if (kbdOpen) {
          root.style.setProperty('--kbd-inset', `${kbdHeight}px`);
          root.style.setProperty('--vvh', `${vvHRounded}px`);
          root.style.setProperty('--vv-top', `${vvTop}px`);
        } else {
          root.style.removeProperty('--kbd-inset');
          root.style.removeProperty('--vvh');
          root.style.removeProperty('--vv-top');
          if (lastKbdOpen || window.scrollY !== 0) {
            resetPageScroll();
          }
        }

        const justOpened = kbdOpen && !lastKbdOpen;
        lastKbdOpen = kbdOpen;
        lastVvH = vvHRounded;

        if (heightChanged && webMonaco?.editor) {
          requestAnimationFrame(() => {
            webMonaco.editor?.layout();
            if (kbdOpen) {
              const pos = webMonaco.editor?.getPosition?.();
              if (pos) webMonaco.editor?.revealPositionInCenterIfOutsideViewport?.(pos);
            }
          });
        }
        if ((justOpened || (kbdOpen && heightChanged)) && isWysiwygEditActive()) {
          requestAnimationFrame(() => {
            webWysiwyg.ctrl?.revealCaretInViewport?.($('noteWysiwygHost'), 56);
          });
        }

        if (justOpened || (kbdOpen && heightChanged)) {
          clearTimeout(revealTimer);
          revealTimer = setTimeout(() => {
            if (document.activeElement) ensureFocusedControlVisible(document.activeElement);
          }, 60);
        }
      };

      if (window.visualViewport) {
        window.visualViewport.addEventListener('resize', syncViewport);
        window.visualViewport.addEventListener('scroll', syncViewport);
      }
      window.addEventListener('focusin', (ev) => {
        if (window.innerWidth > 780) return;
        clearTimeout(blurTimer);
        const target = ev.target;
        if (!isEditableTarget(target)) return;
        clearTimeout(revealTimer);
        revealTimer = setTimeout(() => {
          syncViewport();
          ensureFocusedControlVisible(target);
        }, 120);
      });
      window.addEventListener('focusout', () => {
        if (window.innerWidth > 780) return;
        clearTimeout(blurTimer);
        blurTimer = setTimeout(() => {
          if (isEditableTarget(document.activeElement)) {
            syncViewport();
            return;
          }
          syncViewport();
          if (!lastKbdOpen) resetPageScroll();
          setTimeout(() => {
            if (isEditableTarget(document.activeElement)) return;
            syncViewport();
            if (!lastKbdOpen) resetPageScroll();
          }, 200);
        }, 80);
      });

      // ==================== NATIVE iOS KEYBOARD ERGONOMICS (ALL FORMS, TITLE, SEARCH & SHEETS) ====================
      // 1. Universal Return-Key Field Stepping inside Form Sheets + Apple Notes Title -> Monaco Body Jump
      document.addEventListener('keydown', (ev) => {
        if (ev.key !== 'Enter' || ev.isComposing || ev.defaultPrevented) return;
        const target = ev.target;
        if (!target || target.tagName !== 'INPUT') return;

        if (target.id === 'noteTitleInp') {
          ev.preventDefault();
          if (state.noteReadMode) {
            setNoteMode(state.noteEditEngine === 'wysiwyg' ? 'wysiwyg' : false);
          } else if (isWysiwygEditActive()) {
            webWysiwyg.ctrl.focus();
            requestAnimationFrame(() => webWysiwyg.ctrl?.revealCaretInViewport?.($('noteWysiwygHost'), 56));
          } else if (webMonaco.iosBridge && isTouchMobileViewport()) {
            try { webMonaco.iosBridge.focus({ preventScroll: true }); } catch {}
          } else {
            webMonaco.editor?.focus();
          }
          if (!isWysiwygEditActive() && webMonaco.editor) {
            webMonaco.editor.setPosition({ lineNumber: 1, column: 1 });
            webMonaco.editor.revealPositionInCenterIfOutsideViewport({ lineNumber: 1, column: 1 });
          }
          return;
        }

        const modalBox = target.closest('#modalBox');
        if (!modalBox) return;
        const hint = (target.getAttribute('enterkeyhint') || '').toLowerCase();
        if (hint === 'next') {
          const fields = Array.from(modalBox.querySelectorAll('input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([disabled]), textarea:not([disabled])'))
            .filter((el) => el.offsetParent !== null);
          const idx = fields.indexOf(target);
          if (idx >= 0 && idx + 1 < fields.length) {
            ev.preventDefault();
            const nextEl = fields[idx + 1];
            try { nextEl.focus({ preventScroll: true }); } catch { nextEl.focus(); }
            requestAnimationFrame(() => ensureFocusedControlVisible(nextEl));
          }
        } else if (hint === 'done') {
          ev.preventDefault();
          const primaryBtn = modalBox.querySelector('.modal-foot .r-btn.primary:not([disabled])');
          if (primaryBtn) primaryBtn.click();
          else try { target.blur(); } catch {}
        }
      });

      // 2. UIKit UIScrollView.keyboardDismissMode = .onDrag for Search Results Lists
      let searchDrag = null;
      document.addEventListener('touchstart', (ev) => {
        if (window.innerWidth > 780 || ev.touches.length !== 1) return;
        const ae = document.activeElement;
        if (!ae || (ae.id !== 'mobileQuickSearch' && ae.id !== 'spotlightInp')) return;
        const inList = ev.target.closest('.notes-sidebar, .bm-stage, .vault-stage, .wbg-scroll, .spot-list');
        if (!inList) return;
        searchDrag = { y: ev.touches[0].clientY, input: ae };
      }, { passive: true });
      document.addEventListener('touchmove', (ev) => {
        if (!searchDrag || ev.touches.length !== 1) return;
        if (Math.abs(ev.touches[0].clientY - searchDrag.y) > 14) {
          const inp = searchDrag.input;
          searchDrag = null;
          try { inp.blur(); } catch {}
        }
      }, { passive: true });
      document.addEventListener('touchend', () => { searchDrag = null; }, { passive: true });

      // 3. Native iOS Sheet Grabber Pull-Down & Header Tap-to-Dismiss Keyboard
      let grabberDrag = null;
      document.addEventListener('touchstart', (ev) => {
        if (window.innerWidth > 780 || ev.touches.length !== 1) return;
        const handle = ev.target.closest('#modalBox .sheet-grabber, #modalBox .modal-title');
        if (!handle) return;
        grabberDrag = { y: ev.touches[0].clientY, moved: false };
      }, { passive: true });
      document.addEventListener('touchmove', (ev) => {
        if (!grabberDrag || ev.touches.length !== 1) return;
        const dy = ev.touches[0].clientY - grabberDrag.y;
        if (Math.abs(dy) > 8) grabberDrag.moved = true;
        if (dy > 48) {
          grabberDrag = null;
          const ae = document.activeElement;
          if (isEditableTarget(ae)) {
            try { ae.blur(); } catch {}
          } else {
            closeModal();
          }
        }
      }, { passive: true });
      document.addEventListener('touchend', () => {
        if (!grabberDrag) return;
        const wasTap = !grabberDrag.moved;
        grabberDrag = null;
        if (wasTap && isEditableTarget(document.activeElement)) {
          try { document.activeElement.blur(); } catch {}
        }
      }, { passive: true });
    }

    // ==================== MONACO NATIVE iOS PASTE PORTAL + LIQUID GLASS KBD BAR + 2D TRACKPAD ====================
    function ensureMonacoIosBridgeEl(host) {
      let bridge = host.querySelector('#monacoIosPasteBridge');
      if (!bridge) {
        bridge = document.createElement('textarea');
        bridge.id = 'monacoIosPasteBridge';
        bridge.className = 'monaco-ios-paste-bridge';
        bridge.setAttribute('autocomplete', 'off');
        bridge.setAttribute('autocorrect', 'off');
        bridge.setAttribute('autocapitalize', 'off');
        bridge.setAttribute('spellcheck', 'false');
        bridge.setAttribute('aria-label', _t('kbd.editorAria'));
        host.appendChild(bridge);
      }
      bridge.readOnly = Boolean(webMonaco.readOnly);
      webMonaco.iosBridge = bridge;
      return bridge;
    }

    function installMonacoIosPasteBridge(editor, monaco, host) {
      // Mounted as a DIRECT sibling of .monaco-editor inside #noteMonacoHost so neither Monaco's
      // Gesture(.lines-content) touchstart.preventDefault() nor capture-phase paste listener interferes!
      const bridge = ensureMonacoIosBridgeEl(host);
      if (bridge.dataset.bound === '1') return;
      bridge.dataset.bound = '1';

      const prevCaret = host.querySelector('#monacoIosCaret');
      if (prevCaret) prevCaret.remove();

      const caretEl = document.createElement('div');
      caretEl.id = 'monacoIosCaret';
      caretEl.className = 'monaco-ios-caret';
      host.appendChild(caretEl);

      let bridgeComposing = false;
      let lastHandledBackspaceT = 0;
      let lastHandledEnterT = 0;

      const syncCaretVisual = () => {
        const focused = document.activeElement === bridge && !webMonaco.readOnly && !bridgeComposing;
        const sel = editor.getSelection();
        const pos = editor.getPosition();
        if (!focused || !pos || (sel && !sel.isEmpty())) {
          caretEl.classList.remove('is-visible');
          return;
        }
        try {
          const vp = editor.getScrolledVisiblePosition(pos);
          if (!vp || vp.top < -4 || vp.top > host.clientHeight) {
            caretEl.classList.remove('is-visible');
            return;
          }
          caretEl.style.left = `${Math.round(vp.left)}px`;
          caretEl.style.top = `${Math.round(vp.top + 3)}px`;
          caretEl.style.height = `${Math.max(18, Math.round(vp.height - 6))}px`;
          caretEl.classList.add('is-visible');
        } catch {
          caretEl.classList.remove('is-visible');
        }
      };

      const syncBridgeLayout = () => {
        try {
          const info = editor.getLayoutInfo();
          bridge.style.left = `${Math.max(0, Math.round(info.contentLeft || 0))}px`;
        } catch {}
        syncCaretVisual();
      };
      syncBridgeLayout();
      editor.onDidLayoutChange(syncBridgeLayout);
      editor.onDidScrollChange(syncCaretVisual);
      editor.onDidChangeCursorPosition(syncCaretVisual);

      const resolveMonacoPositionAt = (clientX, clientY) => {
        const model = editor.getModel();
        if (!model) return { lineNumber: 1, column: 1 };
        bridge.classList.add('is-passthrough');
        let target = null;
        try {
          target = editor.getTargetAtClientPoint(clientX, clientY);
        } catch {}
        bridge.classList.remove('is-passthrough');
        if (target && target.position) return target.position;
        const lastLine = Math.max(1, model.getLineCount());
        return { lineNumber: lastLine, column: model.getLineMaxColumn(lastLine) };
      };

      const positionBridgeCaretAt = (clientX, clientY) => {
        const r = bridge.getBoundingClientRect();
        const lx = Math.max(0, Math.min(Math.max(0, r.width - 16), Math.round(clientX - r.left)));
        const ly = Math.max(0, Math.min(Math.max(0, r.height - 28), Math.round(clientY - r.top - 10)));
        bridge.style.paddingLeft = `${lx}px`;
        bridge.style.paddingTop = `${ly}px`;
      };

      const positionBridgeAtMonacoCursor = () => {
        const pos = editor.getPosition();
        if (!pos) return;
        try {
          const vp = editor.getScrolledVisiblePosition(pos);
          const er = editor.getDomNode()?.getBoundingClientRect();
          if (vp && er) {
            positionBridgeCaretAt(er.left + vp.left, er.top + vp.top + vp.height * 0.5);
          }
        } catch {}
      };

      const getSelectedText = () => {
        const model = editor.getModel();
        const sel = editor.getSelection();
        if (!model || !sel || sel.isEmpty()) return '';
        return model.getValueInRange(sel);
      };

      const syncBridgeSelectionBuffer = () => {
        if (bridgeComposing) return;
        const selected = getSelectedText();
        bridge.readOnly = Boolean(webMonaco.readOnly);
        if (selected) {
          if (bridge.value !== selected) bridge.value = selected;
        } else if (bridge.value) {
          bridge.value = '';
        }
        syncCaretVisual();
      };
      editor.onDidChangeCursorSelection(syncBridgeSelectionBuffer);

      const insertTextIntoMonaco = (text, source = 'ios-native-paste') => {
        if (webMonaco.readOnly) return;
        const model = editor.getModel();
        if (!model) return;
        const sel = editor.getSelection() || new monaco.Selection(1, 1, 1, 1);
        editor.pushUndoStop();
        editor.executeEdits(source, [{ range: sel, text, forceMoveMarkers: true }]);
        editor.pushUndoStop();
        const afterPos = editor.getPosition();
        if (afterPos) editor.revealPositionInCenterIfOutsideViewport(afterPos);
        syncCaretVisual();
      };

      const deleteBackInMonaco = () => {
        if (webMonaco.readOnly) return;
        const model = editor.getModel();
        if (!model) return;
        const sel = editor.getSelection();
        if (!sel) return;
        let range = sel;
        if (sel.isEmpty()) {
          const lineContent = model.getLineContent(sel.startLineNumber);
          const beforeCursor = lineContent.slice(0, sel.startColumn - 1);
          const emptyPrefix = beforeCursor.match(/^(\s*)(?:- \[[ xX]\] |[-*+] |\d+\. |> )$/);
          if (emptyPrefix) {
            const indentLen = emptyPrefix[1].length;
            range = new monaco.Range(sel.startLineNumber, indentLen + 1, sel.startLineNumber, sel.startColumn);
          } else if (sel.startColumn > 1) {
            range = new monaco.Range(sel.startLineNumber, sel.startColumn - 1, sel.startLineNumber, sel.startColumn);
          } else if (sel.startLineNumber > 1) {
            const prevLine = sel.startLineNumber - 1;
            range = new monaco.Range(prevLine, model.getLineMaxColumn(prevLine), sel.startLineNumber, 1);
          } else {
            return;
          }
        }
        editor.pushUndoStop();
        editor.executeEdits('ios-bridge-backspace', [{ range, text: '', forceMoveMarkers: true }]);
        editor.pushUndoStop();
        const afterPos = editor.getPosition();
        if (afterPos) editor.revealPositionInCenterIfOutsideViewport(afterPos);
        syncCaretVisual();
      };

      const deleteWordBackInMonaco = () => {
        if (webMonaco.readOnly) return;
        const model = editor.getModel();
        const sel = editor.getSelection();
        if (!model || !sel) return;
        if (!sel.isEmpty() || sel.startColumn <= 1) {
          deleteBackInMonaco();
          return;
        }
        const line = model.getLineContent(sel.startLineNumber);
        let idx = sel.startColumn - 1;
        while (idx > 0 && /\s/.test(line[idx - 1])) idx--;
        const startChar = idx > 0 ? line[idx - 1] : '';
        if (/[\w\u4e00-\u9fff]/.test(startChar)) {
          while (idx > 0 && /[\w\u4e00-\u9fff]/.test(line[idx - 1])) idx--;
        } else if (idx > 0) {
          idx--;
        }
        const range = new monaco.Range(sel.startLineNumber, Math.max(1, idx + 1), sel.startLineNumber, sel.startColumn);
        editor.pushUndoStop();
        editor.executeEdits('ios-bridge-delword', [{ range, text: '', forceMoveMarkers: true }]);
        editor.pushUndoStop();
        const afterPos = editor.getPosition();
        if (afterPos) editor.revealPositionInCenterIfOutsideViewport(afterPos);
        syncCaretVisual();
      };

      const deleteForwardInMonaco = () => {
        if (webMonaco.readOnly) return;
        const model = editor.getModel();
        const sel = editor.getSelection();
        if (!model || !sel) return;
        let range = sel;
        if (sel.isEmpty()) {
          const maxCol = model.getLineMaxColumn(sel.startLineNumber);
          if (sel.startColumn < maxCol) {
            range = new monaco.Range(sel.startLineNumber, sel.startColumn, sel.startLineNumber, sel.startColumn + 1);
          } else if (sel.startLineNumber < model.getLineCount()) {
            range = new monaco.Range(sel.startLineNumber, maxCol, sel.startLineNumber + 1, 1);
          } else {
            return;
          }
        }
        editor.pushUndoStop();
        editor.executeEdits('ios-bridge-delfwd', [{ range, text: '', forceMoveMarkers: true }]);
        editor.pushUndoStop();
        syncCaretVisual();
      };

      const smartEnterInMonaco = () => {
        if (webMonaco.readOnly) return;
        const model = editor.getModel();
        const sel = editor.getSelection();
        if (!model || !sel || !sel.isEmpty()) {
          insertTextIntoMonaco('\n', 'ios-bridge-enter');
          return;
        }
        const lineNum = sel.startLineNumber;
        const col = sel.startColumn;
        const line = model.getLineContent(lineNum);
        const before = line.slice(0, col - 1);
        const after = line.slice(col - 1);

        if (!after.trim() && /^(\s*)(?:- \[[ xX]\] |[-*+] |\d+\. |> )$/.test(before)) {
          const range = new monaco.Range(lineNum, 1, lineNum, col);
          editor.pushUndoStop();
          editor.executeEdits('ios-bridge-list-exit', [{ range, text: '', forceMoveMarkers: true }]);
          editor.pushUndoStop();
          syncCaretVisual();
          return;
        }

        let continuation = '\n';
        const taskM = before.match(/^(\s*)- \[[ xX]\] /);
        const bulletM = !taskM && before.match(/^(\s*)([-*+]) /);
        const numM = !taskM && !bulletM && before.match(/^(\s*)(\d+)\. /);
        const quoteM = !taskM && !bulletM && !numM && before.match(/^(\s*)> /);
        const indentM = !taskM && !bulletM && !numM && !quoteM && before.match(/^([ \t]+)\S/);

        if (taskM) continuation = `\n${taskM[1]}- [ ] `;
        else if (bulletM) continuation = `\n${bulletM[1]}${bulletM[2]} `;
        else if (numM) continuation = `\n${numM[1]}${Number(numM[2]) + 1}. `;
        else if (quoteM) continuation = `\n${quoteM[1]}> `;
        else if (indentM) continuation = `\n${indentM[1]}`;

        insertTextIntoMonaco(continuation, 'ios-bridge-enter');
      };

      const moveMonacoCursorBy = (dLine, dCol) => {
        const model = editor.getModel();
        const pos = editor.getPosition();
        if (!model || !pos) return null;
        let line = Math.max(1, Math.min(model.getLineCount(), pos.lineNumber + dLine));
        let col = pos.column + dCol;
        if (dLine === 0) {
          if (col < 1 && line > 1) {
            line--;
            col = model.getLineMaxColumn(line);
          } else if (col > model.getLineMaxColumn(line) && line < model.getLineCount()) {
            line++;
            col = 1;
          }
        }
        col = Math.max(1, Math.min(model.getLineMaxColumn(line), col));
        const next = { lineNumber: line, column: col };
        editor.setPosition(next);
        editor.revealPositionInCenterIfOutsideViewport(next);
        syncCaretVisual();
        return next;
      };

      const undoInMonaco = () => {
        const m = editor.getModel();
        if (m && typeof m.undo === 'function') m.undo();
        else editor.trigger('ios-kbd-bar', 'undo', null);
        const p = editor.getPosition();
        if (p) editor.revealPositionInCenterIfOutsideViewport(p);
        syncCaretVisual();
      };

      const redoInMonaco = () => {
        const m = editor.getModel();
        if (m && typeof m.redo === 'function') m.redo();
        else editor.trigger('ios-kbd-bar', 'redo', null);
        const p = editor.getPosition();
        if (p) editor.revealPositionInCenterIfOutsideViewport(p);
        syncCaretVisual();
      };

      const applyMonacoToolbarAction = (act) => {
        if (act === 'done') {
          try { bridge.blur(); } catch {}
          flushWebAutoSave();
          return;
        }
        if (act === 'image') { triggerNoteImageUpload(); return; }
        if (act === 'undo') { undoInMonaco(); return; }
        if (act === 'redo') { redoInMonaco(); return; }
        if (act === 'left') { moveMonacoCursorBy(0, -1); return; }
        if (act === 'right') { moveMonacoCursorBy(0, 1); return; }

        if (webMonaco.readOnly) return;
        const model = editor.getModel();
        const sel = editor.getSelection();
        if (!model || !sel) return;

        const wrapSelection = (before, after = before) => {
          const selected = model.getValueInRange(sel);
          editor.pushUndoStop();
          editor.executeEdits('ios-kbd-bar', [{ range: sel, text: `${before}${selected}${after}`, forceMoveMarkers: true }]);
          editor.pushUndoStop();
          if (sel.isEmpty()) {
            editor.setPosition({ lineNumber: sel.startLineNumber, column: sel.startColumn + before.length });
          }
          syncCaretVisual();
        };

        const toggleLinePrefix = (prefix, cycleHeadings = false) => {
          const lineNum = sel.startLineNumber;
          const line = model.getLineContent(lineNum);
          let newLine = line;
          let colDelta = 0;
          if (cycleHeadings) {
            const m = line.match(/^(#{1,3})\s+/);
            if (!m) { newLine = `# ${line}`; colDelta = 2; }
            else if (m[1].length < 3) { newLine = `#${line}`; colDelta = 1; }
            else { newLine = line.replace(/^#{1,3}\s+/, ''); colDelta = -(m[0].length); }
          } else if (line.startsWith(prefix)) {
            newLine = line.slice(prefix.length);
            colDelta = -prefix.length;
          } else {
            newLine = `${prefix}${line}`;
            colDelta = prefix.length;
          }
          editor.pushUndoStop();
          editor.executeEdits('ios-kbd-bar', [{
            range: new monaco.Range(lineNum, 1, lineNum, line.length + 1),
            text: newLine,
            forceMoveMarkers: true,
          }]);
          editor.pushUndoStop();
          const nextCol = Math.max(1, Math.min(newLine.length + 1, sel.startColumn + colDelta));
          editor.setPosition({ lineNumber: lineNum, column: nextCol });
          syncCaretVisual();
        };

        if (act === 'heading') toggleLinePrefix('# ', true);
        else if (act === 'bold') wrapSelection('**', '**');
        else if (act === 'code') wrapSelection('`', '`');
        else if (act === 'task') toggleLinePrefix('- [ ] ');
        else if (act === 'bullet') toggleLinePrefix('- ');
        else if (act === 'quote') toggleLinePrefix('> ');
        else if (act === 'indent') {
          const lineNum = sel.startLineNumber;
          editor.pushUndoStop();
          editor.executeEdits('ios-kbd-bar', [{
            range: new monaco.Range(lineNum, 1, lineNum, 1),
            text: '  ',
            forceMoveMarkers: true,
          }]);
          editor.pushUndoStop();
          editor.setPosition({ lineNumber: lineNum, column: sel.startColumn + 2 });
          syncCaretVisual();
        }
      };

      monacoToolbarRunner = applyMonacoToolbarAction;
      monacoTrackpadBridge = {
        getPos: () => editor.getPosition() || { lineNumber: 1, column: 1 },
        moveBy: (dLine, dCol) => moveMonacoCursorBy(dLine, dCol),
      };
      bindSharedKbdBar();

      const selectWordAtPosition = (pos) => {
        const model = editor.getModel();
        if (!model || !pos) return null;
        const word = model.getWordAtPosition(pos);
        if (word) return new monaco.Range(pos.lineNumber, word.startColumn, pos.lineNumber, word.endColumn);
        const line = model.getLineContent(pos.lineNumber);
        if (!line.trim()) return null;
        const startCol = Math.max(1, pos.column - 1);
        const endCol = Math.min(line.length + 1, startCol + 2);
        return new monaco.Range(pos.lineNumber, startCol, pos.lineNumber, Math.max(startCol + 1, endCol));
      };

      const syncMonacoKbdBarState = () => {
        const active = document.activeElement === bridge && !webMonaco.readOnly;
        document.documentElement.classList.toggle('is-monaco-kbd', active);
        syncCaretVisual();
        requestAnimationFrame(() => editor.layout());
      };
      bridge.addEventListener('focus', syncMonacoKbdBarState);
      bridge.addEventListener('blur', syncMonacoKbdBarState);
      syncMonacoKbdBarState();

      bridge.addEventListener('paste', (ev) => {
        if (webMonaco.readOnly) return;
        const items = Array.from(ev.clipboardData?.items || []);
        const imgFiles = items
          .filter((it) => it.kind === 'file' && /^image\//i.test(it.type))
          .map((it) => it.getAsFile())
          .filter(Boolean);
        if (imgFiles.length > 0) {
          ev.preventDefault();
          ev.stopPropagation();
          bridge.value = '';
          void uploadAndInsertNoteImages(imgFiles);
          try { bridge.focus({ preventScroll: true }); } catch {}
          return;
        }
        const text = ev.clipboardData?.getData('text/plain') || ev.clipboardData?.getData('text') || '';
        ev.preventDefault();
        ev.stopPropagation();
        bridge.value = '';
        if (text) insertTextIntoMonaco(text, 'ios-native-paste');
        try { bridge.focus({ preventScroll: true }); } catch {}
      });

      bridge.addEventListener('copy', (ev) => {
        const selected = getSelectedText();
        if (!selected) return;
        if (ev.clipboardData) {
          ev.clipboardData.setData('text/plain', selected);
          ev.preventDefault();
        }
      });

      bridge.addEventListener('cut', (ev) => {
        const selected = getSelectedText();
        if (!selected) return;
        if (ev.clipboardData) {
          ev.clipboardData.setData('text/plain', selected);
          ev.preventDefault();
        }
        if (!webMonaco.readOnly) {
          const sel = editor.getSelection();
          if (sel && !sel.isEmpty()) {
            editor.pushUndoStop();
            editor.executeEdits('ios-native-cut', [{ range: sel, text: '', forceMoveMarkers: true }]);
            editor.pushUndoStop();
          }
        }
        bridge.value = '';
        try { bridge.focus({ preventScroll: true }); } catch {}
        syncCaretVisual();
      });

      bridge.addEventListener('compositionstart', () => {
        bridgeComposing = true;
        positionBridgeAtMonacoCursor();
        bridge.classList.add('is-composing');
        syncCaretVisual();
      });
      bridge.addEventListener('compositionend', () => {
        bridgeComposing = false;
        bridge.classList.remove('is-composing');
        const txt = bridge.value;
        bridge.value = '';
        if (txt) insertTextIntoMonaco(txt, 'ios-bridge-ime');
        syncCaretVisual();
      });
      bridge.addEventListener('beforeinput', (ev) => {
        if (bridgeComposing || ev.isComposing || webMonaco.readOnly) return;
        const t = ev.inputType || '';
        if ((t === 'insertText' || t === 'insertFromDictation' || t === 'insertReplacementText') && typeof ev.data === 'string' && ev.data.length > 0) {
          ev.preventDefault();
          insertTextIntoMonaco(ev.data, 'ios-bridge-input');
          return;
        }
        if (t === 'historyUndo') { ev.preventDefault(); undoInMonaco(); }
        else if (t === 'historyRedo') { ev.preventDefault(); redoInMonaco(); }
        else if (t === 'deleteWordBackward') { ev.preventDefault(); if (bridge.value) bridge.value = ''; deleteWordBackInMonaco(); }
        else if (t === 'deleteContentForward') { ev.preventDefault(); if (bridge.value) bridge.value = ''; deleteForwardInMonaco(); }
        else if (t === 'deleteContentBackward') {
          const now = performance.now();
          ev.preventDefault();
          if (now - lastHandledBackspaceT > 40) {
            lastHandledBackspaceT = now;
            if (bridge.value) bridge.value = '';
            deleteBackInMonaco();
          }
        } else if (t === 'insertLineBreak' || t === 'insertParagraph') {
          const now = performance.now();
          ev.preventDefault();
          if (now - lastHandledEnterT > 40) {
            lastHandledEnterT = now;
            if (bridge.value) bridge.value = '';
            smartEnterInMonaco();
          }
        }
      });
      bridge.addEventListener('input', (ev) => {
        if (bridgeComposing || ev?.isComposing) return;
        const txt = bridge.value;
        if (!txt) return;
        const selected = getSelectedText();
        if (selected && txt === selected) return;
        bridge.value = '';
        insertTextIntoMonaco(txt, 'ios-bridge-input');
      });
      bridge.addEventListener('keydown', (ev) => {
        if (bridgeComposing || ev.isComposing) return;
        if ((ev.metaKey || ev.ctrlKey) && ev.key.toLowerCase() === 'z') {
          ev.preventDefault();
          if (ev.shiftKey) redoInMonaco();
          else undoInMonaco();
          return;
        }
        if (ev.key === 'ArrowLeft') { ev.preventDefault(); moveMonacoCursorBy(0, -1); return; }
        if (ev.key === 'ArrowRight') { ev.preventDefault(); moveMonacoCursorBy(0, 1); return; }
        if (ev.key === 'ArrowUp') { ev.preventDefault(); moveMonacoCursorBy(-1, 0); return; }
        if (ev.key === 'ArrowDown') { ev.preventDefault(); moveMonacoCursorBy(1, 0); return; }
        if (ev.key === 'Tab') { ev.preventDefault(); insertTextIntoMonaco('  ', 'ios-bridge-tab'); return; }
        if (ev.key === 'Backspace') {
          const now = performance.now();
          ev.preventDefault();
          if (now - lastHandledBackspaceT > 40) {
            lastHandledBackspaceT = now;
            if (bridge.value) bridge.value = '';
            if (ev.altKey) deleteWordBackInMonaco();
            else deleteBackInMonaco();
          }
        } else if (ev.key === 'Delete') {
          ev.preventDefault();
          deleteForwardInMonaco();
        } else if (ev.key === 'Enter') {
          const now = performance.now();
          ev.preventDefault();
          if (now - lastHandledEnterT > 40) {
            lastHandledEnterT = now;
            if (bridge.value) bridge.value = '';
            smartEnterInMonaco();
          }
        }
      });

      let touchState = null;
      let lastTap = { t: 0, x: 0, y: 0 };
      let inertiaRaf = 0;

      const stopInertia = () => {
        if (inertiaRaf) { cancelAnimationFrame(inertiaRaf); inertiaRaf = 0; }
      };

      const startInertia = (initVelPxPerMs) => {
        stopInertia();
        let vel = initVelPxPerMs;
        let prevT = performance.now();
        const step = (now) => {
          const dt = Math.min(32, Math.max(4, now - prevT));
          prevT = now;
          editor.setScrollTop(editor.getScrollTop() - vel * dt);
          vel *= Math.pow(0.945, dt / 16.67);
          if (Math.abs(vel) > 0.04) inertiaRaf = requestAnimationFrame(step);
          else inertiaRaf = 0;
        };
        inertiaRaf = requestAnimationFrame(step);
      };

      bridge.addEventListener('touchstart', (ev) => {
        if (ev.touches.length !== 1) return;
        stopInertia();
        const t = ev.touches[0];
        const pos = resolveMonacoPositionAt(t.clientX, t.clientY);

        positionBridgeCaretAt(t.clientX, t.clientY);
        const curSel = editor.getSelection();
        const tappedInsideSelection = Boolean(curSel && !curSel.isEmpty() && curSel.containsPosition(pos));
        if (!tappedInsideSelection) {
          bridge.value = '';
          editor.setPosition(pos);
        } else {
          const selected = getSelectedText();
          bridge.value = selected;
          try { bridge.setSelectionRange(0, selected.length); } catch {}
        }

        const wasFocusedBefore = document.activeElement === bridge;
        if (!wasFocusedBefore) {
          try { bridge.focus({ preventScroll: true }); } catch {}
        }

        touchState = {
          startX: t.clientX,
          startY: t.clientY,
          lastY: t.clientY,
          lastT: performance.now(),
          startT: performance.now(),
          startScrollTop: editor.getScrollTop(),
          velY: 0,
          scrolling: false,
          wasFocusedBefore,
          pos,
        };
      }, { passive: true });

      bridge.addEventListener('touchmove', (ev) => {
        if (!touchState || ev.touches.length !== 1) return;
        const t = ev.touches[0];
        const dx = t.clientX - touchState.startX;
        const dy = t.clientY - touchState.startY;
        if (!touchState.scrolling && Math.hypot(dx, dy) > 4) {
          touchState.scrolling = true;
          if (!touchState.wasFocusedBefore && document.activeElement === bridge) {
            try { bridge.blur(); } catch {}
          }
        }
        if (touchState.scrolling) {
          if (ev.cancelable) ev.preventDefault();
          const now = performance.now();
          const dt = Math.max(4, now - touchState.lastT);
          const instVel = (t.clientY - touchState.lastY) / dt;
          touchState.velY = touchState.velY * 0.55 + instVel * 0.45;
          touchState.lastY = t.clientY;
          touchState.lastT = now;
          editor.setScrollTop(touchState.startScrollTop - dy);
        }
      }, { passive: false });

      bridge.addEventListener('touchend', () => {
        if (!touchState) return;
        const st = touchState;
        touchState = null;
        const now = performance.now();
        const heldMs = now - st.startT;

        if (st.scrolling) {
          if (Math.abs(st.velY) > 0.12) startInertia(st.velY);
          return;
        }
        if (heldMs >= 260) {
          syncCaretVisual();
          return;
        }

        const isDoubleTap = (now - lastTap.t) < 320 && Math.hypot(st.startX - lastTap.x, st.startY - lastTap.y) < 28;
        lastTap = { t: now, x: st.startX, y: st.startY };
        if (isDoubleTap) {
          const range = selectWordAtPosition(st.pos);
          if (range) {
            editor.setSelection(range);
            const selected = getSelectedText();
            bridge.value = selected;
            try {
              bridge.focus({ preventScroll: true });
              bridge.setSelectionRange(0, selected.length);
            } catch {}
            syncCaretVisual();
            return;
          }
        }

        editor.setPosition(st.pos);
        try { bridge.focus({ preventScroll: true }); } catch {}
        syncCaretVisual();
      }, { passive: true });

      bridge.addEventListener('touchcancel', () => {
        touchState = null;
      });
    }

    return {
      isTouchMobileViewport,
      setupMobileKeyboardViewportSync,
      bindSharedKbdBar,
      ensureMonacoIosBridgeEl,
      installMonacoIosPasteBridge,
    };
  }

  global.RacoonIosKeyboardFactory = { createController };
})(window);
