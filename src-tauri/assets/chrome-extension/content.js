(() => {
  if (window.__RACOON_AUTOFILL_INSTALLED__) return;
  window.__RACOON_AUTOFILL_INSTALLED__ = true;

  const USER_HINT_RE = /(user|login|account|email|mail|phone|mobile|tel|member|uid|nick|用户名|登录名|账号|帐号|手机号|邮箱)/i;
  const EXCLUDE_USER_RE = /(search|query|keyword|captcha|vcode|verify|sms|otp|totp|code|搜索|查询|验证码|图形码|动态码)/i;
  const OTP_HINT_RE = /(otp|totp|2fa|mfa|auth.?code|one-time-code|verify|动态码|谷歌验证|身份验证|验证码)/i;

  let activeInput = null;
  let activePair = null; // { usernameEl, passwordEl, otpEl }
  let shadowRoot = null;
  let hostEl = null;
  let badgeBtn = null;
  let tipEl = null;
  let tipTimer = null;

  // Native macOS glass picker session & live follow state
  let currentPickId = null;
  let followRaf = 0;
  let followPollTimer = null;
  let followResizeObs = null;
  let lastSentAnchor = null;

  function isVisible(el) {
    if (!el || !document.contains(el) || el.disabled || el.readOnly) return false;
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || parseFloat(style.opacity) === 0) {
      return false;
    }
    const r = el.getBoundingClientRect();
    return r.width >= 40 && r.height >= 16;
  }

  function isInViewport(el) {
    if (!isVisible(el)) return false;
    const r = el.getBoundingClientRect();
    return r.bottom > 4 && r.top < window.innerHeight - 4 && r.right > 4 && r.left < window.innerWidth - 4;
  }

  function inputSignalText(el) {
    const parts = [
      el.getAttribute('autocomplete') || '',
      el.getAttribute('name') || '',
      el.getAttribute('id') || '',
      el.getAttribute('placeholder') || '',
      el.getAttribute('aria-label') || '',
    ];
    if (el.id) {
      try {
        const lbl = document.querySelector(`label[for="${CSS.escape(el.id)}"]`);
        if (lbl?.textContent) parts.push(lbl.textContent);
      } catch {}
    }
    const parentLabel = el.closest('label');
    if (parentLabel?.textContent) parts.push(parentLabel.textContent);
    const formItem = el.closest('.ant-form-item, .el-form-item, .form-group, .field, [class*="form-item"]');
    if (formItem) {
      const lbl = formItem.querySelector('label, .ant-form-item-label, .el-form-item__label');
      if (lbl?.textContent) parts.push(lbl.textContent);
    }
    return parts.join(' ');
  }

  function isCandidateUsername(el) {
    if (!isVisible(el)) return false;
    const t = (el.type || 'text').toLowerCase();
    if (!['text', 'email', 'tel', ''].includes(t)) return false;
    const sig = inputSignalText(el);
    if (EXCLUDE_USER_RE.test(sig) && !USER_HINT_RE.test(sig)) return false;
    return true;
  }

  function scoreUsernameInput(el) {
    const t = (el.type || 'text').toLowerCase();
    const ac = (el.getAttribute('autocomplete') || '').toLowerCase();
    const sig = inputSignalText(el);
    let score = 10;
    if (ac === 'username' || ac === 'email') score += 50;
    if (t === 'email' || t === 'tel') score += 25;
    if (USER_HINT_RE.test(sig)) score += 30;
    if (EXCLUDE_USER_RE.test(sig)) score -= 40;
    return score;
  }

  function isOtpInput(el) {
    if (!isVisible(el)) return false;
    const t = (el.type || 'text').toLowerCase();
    if (!['text', 'tel', 'number', ''].includes(t)) return false;
    const ac = (el.getAttribute('autocomplete') || '').toLowerCase();
    if (ac === 'one-time-code') return true;
    const sig = inputSignalText(el);
    return OTP_HINT_RE.test(sig);
  }

  function findFormPairFor(targetEl) {
    if (!targetEl || targetEl.tagName !== 'INPUT') return null;
    const t = (targetEl.type || 'text').toLowerCase();
    const allInputs = Array.from(document.querySelectorAll('input')).filter(isVisible);

    if (t === 'password') {
      const scope = targetEl.form || targetEl.closest('form') || document;
      const scopeInputs = Array.from(scope.querySelectorAll('input')).filter(isVisible);
      const pwIdx = scopeInputs.indexOf(targetEl);
      let bestUser = null;
      let bestScore = -999;
      for (let i = pwIdx - 1; i >= 0 && i >= pwIdx - 5; i--) {
        const cand = scopeInputs[i];
        if (!isCandidateUsername(cand)) continue;
        const sc = scoreUsernameInput(cand) + (pwIdx - i === 1 ? 15 : 0);
        if (sc > bestScore) {
          bestScore = sc;
          bestUser = cand;
        }
      }
      return {usernameEl: bestUser, passwordEl: targetEl, otpEl: null};
    }

    if (isOtpInput(targetEl) && !USER_HINT_RE.test(inputSignalText(targetEl))) {
      return {usernameEl: null, passwordEl: null, otpEl: targetEl};
    }

    if (isCandidateUsername(targetEl)) {
      const scope = targetEl.form || targetEl.closest('form') || document;
      const scopeInputs = Array.from(scope.querySelectorAll('input')).filter(isVisible);
      const idx = scopeInputs.indexOf(targetEl);
      let pwEl = null;
      for (let i = idx + 1; i < scopeInputs.length && i <= idx + 5; i++) {
        if ((scopeInputs[i].type || '').toLowerCase() === 'password') {
          pwEl = scopeInputs[i];
          break;
        }
      }
      if (!pwEl) {
        const docIdx = allInputs.indexOf(targetEl);
        for (let i = docIdx + 1; i < allInputs.length && i <= docIdx + 4; i++) {
          if ((allInputs[i].type || '').toLowerCase() === 'password') {
            pwEl = allInputs[i];
            break;
          }
        }
      }
      const sig = inputSignalText(targetEl);
      const strongUser =
        (targetEl.getAttribute('autocomplete') || '').toLowerCase() === 'username' ||
        (targetEl.getAttribute('autocomplete') || '').toLowerCase() === 'email' ||
        USER_HINT_RE.test(sig);

      if (pwEl || strongUser) {
        return {usernameEl: targetEl, passwordEl: pwEl, otpEl: null};
      }
    }

    return null;
  }

  function findBestFormOnPage() {
    const allInputs = Array.from(document.querySelectorAll('input')).filter(isVisible);
    const pw = allInputs.find((i) => (i.type || '').toLowerCase() === 'password');
    if (pw) return findFormPairFor(pw);
    const user = allInputs.find((i) => isCandidateUsername(i) && scoreUsernameInput(i) >= 35);
    if (user) return findFormPairFor(user);
    const otp = allInputs.find(isOtpInput);
    if (otp) return {usernameEl: null, passwordEl: null, otpEl: otp};
    return null;
  }

  function setNativeInputValue(el, value) {
    if (!el || typeof value !== 'string') return;
    el.focus();
    const proto = Object.getPrototypeOf(el);
    const desc =
      Object.getOwnPropertyDescriptor(proto, 'value') ||
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
    if (desc && typeof desc.set === 'function') {
      desc.set.call(el, value);
    } else {
      el.value = value;
    }
    el.dispatchEvent(new Event('input', {bubbles: true, composed: true}));
    el.dispatchEvent(new Event('change', {bubbles: true, composed: true}));
    try {
      el.dispatchEvent(new KeyboardEvent('keyup', {bubbles: true, key: 'Unidentified'}));
    } catch {}
  }

  function applyCredentialsToForm(pair, mode, creds) {
    const targetPair = pair || activePair || findBestFormOnPage();
    if (!targetPair) return false;
    let filled = false;
    if (mode === 'totp') {
      const target = targetPair.otpEl || activeInput;
      if (target && creds.totp) {
        setNativeInputValue(target, creds.totp);
        filled = true;
      }
      return filled;
    }
    if (mode === 'username') {
      const target = targetPair.usernameEl || activeInput;
      if (target && creds.username) {
        setNativeInputValue(target, creds.username);
        filled = true;
      }
      return filled;
    }
    if (mode === 'password') {
      const target = targetPair.passwordEl || activeInput;
      if (target && creds.password) {
        setNativeInputValue(target, creds.password);
        filled = true;
      }
      return filled;
    }
    if (targetPair.usernameEl && creds.username) {
      setNativeInputValue(targetPair.usernameEl, creds.username);
      filled = true;
    }
    if (targetPair.passwordEl && creds.password) {
      setNativeInputValue(targetPair.passwordEl, creds.password);
      filled = true;
    } else if (!targetPair.passwordEl && !filled && activeInput && creds.password) {
      setNativeInputValue(activeInput, creds.password);
      filled = true;
    }
    return filled;
  }

  function sendBg(payload) {
    return new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage(payload, (resp) => {
          if (chrome.runtime.lastError) {
            resolve({ok: false, code: 'ext_error', message: '扩展通信中断，请刷新页面'});
            return;
          }
          resolve(resp || {ok: false, code: 'no_response', message: '无响应'});
        });
      } catch {
        resolve({ok: false, code: 'ext_error', message: '扩展已更新，请刷新页面'});
      }
    });
  }

  function ensureShadowBadge() {
    if (shadowRoot) return;
    hostEl = document.createElement('div');
    hostEl.id = 'racoon-autofill-badge-host';
    hostEl.style.cssText = 'position:fixed;top:0;left:0;width:0;height:0;z-index:2147483647;pointer-events:none;';
    shadowRoot = hostEl.attachShadow({mode: 'open'});

    const style = document.createElement('style');
    style.textContent = `
      :host { all: initial; font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", sans-serif; }
      .rc-badge {
        position: fixed;
        width: 22px;
        height: 22px;
        border-radius: 6px;
        border: 1px solid rgba(125, 179, 255, 0.55);
        background: linear-gradient(135deg, #2d72f8, #183ca8);
        box-shadow: 0 2px 8px rgba(0, 0, 0, 0.34);
        display: none;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        pointer-events: auto;
        padding: 0;
        transition: transform 0.12s ease, box-shadow 0.12s ease;
      }
      .rc-badge:hover {
        transform: scale(1.07);
        box-shadow: 0 3px 12px rgba(59, 130, 246, 0.52);
      }
      .rc-badge.is-open {
        box-shadow: 0 0 0 2px rgba(96, 165, 250, 0.45), 0 3px 10px rgba(37, 99, 235, 0.5);
      }
      .rc-badge svg { width: 13px; height: 13px; fill: #f4f8ff; display: block; }
      .rc-tip {
        position: fixed;
        display: none;
        padding: 6px 10px;
        border-radius: 8px;
        background: rgba(24, 26, 32, 0.95);
        border: 1px solid rgba(255, 255, 255, 0.14);
        color: #f3f6fc;
        font-size: 11.5px;
        line-height: 1.35;
        box-shadow: 0 10px 26px rgba(0, 0, 0, 0.45);
        white-space: nowrap;
        pointer-events: none;
      }
    `;
    shadowRoot.appendChild(style);

    badgeBtn = document.createElement('button');
    badgeBtn.type = 'button';
    badgeBtn.className = 'rc-badge';
    badgeBtn.title = 'Racoon 密码库 · 原生指纹快填';
    badgeBtn.innerHTML = `<svg viewBox="0 0 24 24"><path d="M17 10h-1V7a4 4 0 0 0-8 0v3H7a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-8a2 2 0 0 0-2-2Zm-7-3a2 2 0 1 1 4 0v3h-4V7Zm3 9.72V18a1 1 0 1 1-2 0v-1.28a1.75 1.75 0 1 1 2 0Z"/></svg>`;
    badgeBtn.addEventListener('mousedown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (currentPickId) {
        closeNativePicker();
      } else {
        void openNativePicker(e);
      }
    });
    shadowRoot.appendChild(badgeBtn);

    tipEl = document.createElement('div');
    tipEl.className = 'rc-tip';
    shadowRoot.appendChild(tipEl);

    document.documentElement.appendChild(hostEl);
  }

  function showTip(msg) {
    if (!tipEl || !activeInput) return;
    clearTimeout(tipTimer);
    const r = activeInput.getBoundingClientRect();
    tipEl.textContent = msg;
    tipEl.style.left = `${Math.max(8, Math.round(r.left))}px`;
    tipEl.style.top = `${Math.max(8, Math.round(r.bottom + 6))}px`;
    tipEl.style.display = 'block';
    tipTimer = setTimeout(() => {
      if (tipEl) tipEl.style.display = 'none';
    }, 2600);
  }

  function positionBadge() {
    if (!activeInput || !badgeBtn) return;
    if (!isInViewport(activeInput)) {
      badgeBtn.style.display = 'none';
      if (currentPickId) {
        pushAnchorNow(false);
      }
      return;
    }
    const r = activeInput.getBoundingClientRect();
    const isPw = (activeInput.type || '').toLowerCase() === 'password';
    const rightInset = isPw && r.width > 160 ? 32 : 8;
    const bx = Math.round(r.right - 22 - rightInset);
    const by = Math.round(r.top + (r.height - 22) / 2);
    badgeBtn.style.left = `${Math.max(4, bx)}px`;
    badgeBtn.style.top = `${Math.max(4, by)}px`;
    badgeBtn.style.display = 'flex';
    badgeBtn.classList.toggle('is-open', !!currentPickId);
  }

  function pushAnchorNow(forceVisible) {
    if (!currentPickId) return;
    const visible = forceVisible !== undefined ? forceVisible : (!!activeInput && isInViewport(activeInput) && !document.hidden);
    if (!visible) {
      const id = currentPickId;
      stopFollowWatchers();
      void sendBg({
        type: 'RACOON_NATIVE_ANCHOR',
        payload: {pick_id: id, screen_x: 0, screen_y: 0, left: 0, top: 0, width: 0, height: 0, visible: false},
      });
      return;
    }
    const r = activeInput.getBoundingClientRect();
    const next = {
      pick_id: currentPickId,
      screen_x: window.screenX,
      screen_y: window.screenY,
      left: r.left,
      top: r.top,
      width: r.width,
      height: r.height,
      visible: true,
      page_focused: document.hasFocus(),
    };
    if (
      lastSentAnchor &&
      lastSentAnchor.page_focused === next.page_focused &&
      Math.abs(lastSentAnchor.screen_x - next.screen_x) < 0.5 &&
      Math.abs(lastSentAnchor.screen_y - next.screen_y) < 0.5 &&
      Math.abs(lastSentAnchor.left - next.left) < 0.5 &&
      Math.abs(lastSentAnchor.top - next.top) < 0.5 &&
      Math.abs(lastSentAnchor.width - next.width) < 0.5 &&
      Math.abs(lastSentAnchor.height - next.height) < 0.5
    ) {
      return;
    }
    lastSentAnchor = next;
    void sendBg({type: 'RACOON_NATIVE_ANCHOR', payload: next});
  }

  function scheduleAnchorSync() {
    positionBadge();
    if (!currentPickId || followRaf) return;
    followRaf = requestAnimationFrame(() => {
      followRaf = 0;
      pushAnchorNow();
    });
  }

  function startFollowWatchers(pickId) {
    stopFollowWatchers();
    currentPickId = pickId;
    badgeBtn?.classList.add('is-open');
    lastSentAnchor = null;
    if (typeof ResizeObserver !== 'undefined') {
      followResizeObs = new ResizeObserver(() => scheduleAnchorSync());
      if (activeInput) followResizeObs.observe(activeInput);
      followResizeObs.observe(document.documentElement);
    }
    // Lightweight poll catches browser window drag (screenX/screenY) where DOM events don't fire.
    followPollTimer = setInterval(() => {
      positionBadge();
      pushAnchorNow();
    }, 50);
  }

  function stopFollowWatchers() {
    currentPickId = null;
    lastSentAnchor = null;
    if (followRaf) {
      cancelAnimationFrame(followRaf);
      followRaf = 0;
    }
    if (followPollTimer) {
      clearInterval(followPollTimer);
      followPollTimer = null;
    }
    if (followResizeObs) {
      followResizeObs.disconnect();
      followResizeObs = null;
    }
    badgeBtn?.classList.remove('is-open');
  }

  function closeNativePicker() {
    if (!currentPickId) return;
    const id = currentPickId;
    stopFollowWatchers();
    void sendBg({type: 'RACOON_NATIVE_CLOSE', pick_id: id});
  }

  async function openNativePicker(clickEvent) {
    if (!activeInput || !activePair) return;
    const pickId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const r = activeInput.getBoundingClientRect();
    const clickOffsetX = clickEvent.clientX - r.left;
    const clickOffsetY = clickEvent.clientY - r.top;

    const inputKind = activePair.otpEl
      ? 'totp'
      : activePair.passwordEl && !activePair.usernameEl
        ? 'password'
        : 'user_pass';

    startFollowWatchers(pickId);

    const pairSnapshot = activePair;
    const resp = await sendBg({
      type: 'RACOON_NATIVE_PICK',
      pick_id: pickId,
      url: window.location.href,
      input_kind: inputKind,
      anchor: {
        screen_x: window.screenX,
        screen_y: window.screenY,
        left: r.left,
        top: r.top,
        width: r.width,
        height: r.height,
        click_offset_x: clickOffsetX,
        click_offset_y: clickOffsetY,
      },
    });

    if (currentPickId === pickId) {
      stopFollowWatchers();
    }

    if (!resp.ok) {
      showTip(resp.message || '未连接到 Racoon 客户端');
      return;
    }

    if (resp.data?.filled) {
      applyCredentialsToForm(pairSnapshot, resp.data.mode || inputKind, resp.data);
    }
  }

  function handleFocusInput(el) {
    const pair = findFormPairFor(el);
    if (!pair) {
      if (badgeBtn) badgeBtn.style.display = 'none';
      closeNativePicker();
      return;
    }
    if (activeInput && activeInput !== el && currentPickId) {
      closeNativePicker();
    }
    activeInput = el;
    activePair = pair;
    ensureShadowBadge();
    positionBadge();
  }

  document.addEventListener(
    'focusin',
    (e) => {
      if (e.target && e.target.tagName === 'INPUT') {
        handleFocusInput(e.target);
        return;
      }
      if (currentPickId && e.target !== activeInput && (!hostEl || !e.composedPath().includes(hostEl))) {
        closeNativePicker();
      }
    },
    true,
  );

  // Clicking anywhere on the webpage outside the active input & badge closes the native picker cleanly.
  document.addEventListener(
    'mousedown',
    (e) => {
      if (!currentPickId) return;
      if (hostEl && (e.target === hostEl || e.composedPath().includes(hostEl))) {
        return;
      }
      if (activeInput && e.target === activeInput) {
        return;
      }
      closeNativePicker();
    },
    true,
  );

  document.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Escape' && currentPickId) {
        closeNativePicker();
      }
    },
    true,
  );

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && currentPickId) {
      closeNativePicker();
    }
  });

  window.addEventListener('blur', () => {
    if (currentPickId) pushAnchorNow();
  });
  window.addEventListener('focus', () => {
    if (currentPickId) pushAnchorNow();
  });
  window.addEventListener('pagehide', () => closeNativePicker());
  window.addEventListener('beforeunload', () => closeNativePicker());
  window.addEventListener('scroll', scheduleAnchorSync, true);
  window.addEventListener('resize', scheduleAnchorSync, true);

  if (document.activeElement && document.activeElement.tagName === 'INPUT') {
    handleFocusInput(document.activeElement);
  }

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!msg) return false;
    if (msg.type === 'RACOON_APPLY_CREDENTIALS') {
      const ok = applyCredentialsToForm(activePair, msg.mode || 'user_pass', msg);
      sendResponse({ok});
      return true;
    }
    if (msg.type === 'RACOON_READ_FORM_DRAFT') {
      const pair = activePair || findBestFormOnPage();
      sendResponse({
        username: pair?.usernameEl?.value || '',
        password: pair?.passwordEl?.value || '',
      });
      return true;
    }
    return false;
  });
})();
