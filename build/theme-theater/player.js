(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const factories = {/* films */};
  const stills = {/* stills */};
  const workers = new Map();
  const built = new Map();
  const screen = $('screen'), rail = $('rail'), seek = $('seek'), hover = $('hover');
  const hud = $('hud'), board = $('board'), chapters = $('chapters'), entries = $('entries');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const pad = x => String(x).padStart(2, '0');
  const format = t => pad(Math.floor(t / 60)) + ':' + pad(Math.floor(t % 60));
  const fps = 60;
  const params = new URLSearchParams(location.search);
  const modes = [...$('films').querySelectorAll('button')];
  let playing = !reduced.matches && !params.has('paused');
  let mode, motion, view, displayed, parts, labels, time = 0, lastChapter = -1;
  let frame = 0, last = 0, hideTimer, messageTimer, debounce, seekId = 0, busy = false;
  let keyboardFocus = false;

  function createWorker(key, code) {
    if (!workers.has(key)) workers.set(key, URL.createObjectURL(new Blob([code], {type: 'text/javascript'})));
    return new window.Worker(workers.get(key));
  }

  function chapterAt(t) {
    let i = motion.chapters.length - 1;
    while (i > 0 && motion.chapters[i].at > t) i--;
    return i;
  }

  function reveal() {
    hud.classList.remove('quiet');
    clearTimeout(hideTimer);
    if (!playing || busy || chapters.open || board.open) return;
    hideTimer = setTimeout(() => {
      if (keyboardFocus || hud.querySelector('button:hover, #rail:hover')) return;
      hud.classList.add('quiet');
    }, 2500);
  }

  function updateTime() {
    const i = chapterAt(time);
    if (i !== lastChapter) {
      if (lastChapter >= 0) labels[lastChapter].removeAttribute('aria-current');
      $('number').textContent = pad(i + 1);
      $('title').textContent = motion.chapters[i].title;
      labels[i].setAttribute('aria-current', 'true');
      $('next').disabled = i >= parts.length - 1;
      lastChapter = i;
      for (let j = 0; j < parts.length; j++) parts[j].style.width = j < i ? '100%' : '0';
    }
    const elapsed = format(time);
    if ($('clock').firstElementChild.textContent !== elapsed) {
      $('clock').firstElementChild.textContent = elapsed;
    }
    const spoken = elapsed + ' ' + motion.chapters[i].title;
    if (seek.getAttribute('aria-valuetext') !== spoken) seek.setAttribute('aria-valuetext', spoken);
    const start = motion.chapters[i].at, end = motion.chapters[i + 1]?.at ?? motion.duration;
    parts[i].style.width = 100 * (time - start) / (end - start) + '%';
    $('dot').style.left = 100 * time / motion.duration + '%';
    seek.value = time;
  }

  function catalogue() {
    entries.replaceChildren();
    for (const part of rail.querySelectorAll('.part')) part.remove();
    hover.hidden = true;
    const title = motion.chapters[0].title;
    document.body.dataset.film = mode;
    document.title = title + ' · Racoon';
    screen.setAttribute('aria-label', title + '，实时绘制');
    $('chapter-heading').textContent = title + ' · 章节';
    $('reference-heading').textContent = title + ' · 概念分镜';
    $('reference').hidden = !stills[mode].board;
    for (const button of modes) button.setAttribute('aria-pressed', String(button.dataset.mode === mode));
    seek.max = motion.duration;
    lastChapter = -1;
    labels = [];
    parts = motion.chapters.map(({title, at}, i, all) => {
      const part = document.createElement('div');
      part.className = 'part';
      part.style.left = at / motion.duration * 100 + '%';
      part.style.right = i === all.length - 1 ? '0' : 'calc(' + (1 - all[i + 1].at / motion.duration) * 100 + '% + 3px)';
      const progress = document.createElement('i');
      part.append(progress);
      rail.insertBefore(part, $('dot'));
      const button = document.createElement('button');
      const n = document.createElement('span');
      n.className = 'num';
      n.textContent = pad(i + 1);
      button.append(n);
      if (stills[mode].index) {
        const img = document.createElement('img');
        img.alt = '';
        img.src = stills[mode].index[i];
        button.append(img);
      }
      const stamp = document.createElement('time');
      stamp.textContent = format(at);
      button.append(title, stamp);
      button.onclick = () => { jump(at); chapters.close(); };
      entries.append(button);
      labels.push(button);
      return progress;
    });
    updateTime();
  }

  function busyState(value) {
    busy = value;
    screen.setAttribute('aria-busy', String(value));
    clearTimeout(messageTimer);
    $('notice').hidden = true;
    delete $('notice').dataset.error;
    if (value) messageTimer = setTimeout(() => {
      $('notice').textContent = '正在绘制「' + motion.chapters[chapterAt(time)].title + '」';
      $('notice').hidden = false;
    }, 380);
  }

  function fail(error) {
    busyState(false);
    playing = false;
    $('notice').textContent = '这一幕未能绘制，请重新选择影片';
    $('notice').dataset.error = '';
    $('notice').hidden = false;
    console.error(error);
    clock();
  }

  function dimensions() {
    const w = screen.clientWidth || 1, h = screen.clientHeight || 1;
    const density = Math.min(devicePixelRatio || 1, 2, Math.sqrt(4100000 / (w * h)));
    return [Math.round(w * density), Math.round(h * density)];
  }

  function render() {
    const {surface, ink, ctx} = view;
    const t = Math.min(time, motion.duration - 1 / fps);
    surface.draw(t, ink.width, ink.height);
    surface.drawOverlay(ctx, t);
    if (!hud.classList.contains('quiet')) updateTime();
  }

  function tick(now) {
    frame = 0;
    if (last) time = Math.min(motion.duration, time + Math.min(.1, Math.max(0, now - last) / 1000));
    last = now;
    try { render(); } catch (e) { fail(e); return; }
    if (time >= motion.duration) {
      playing = false;
      clock();
    } else {
      frame = requestAnimationFrame(tick);
    }
  }

  function clock() {
    cancelAnimationFrame(frame);
    frame = last = 0;
    const end = time >= motion.duration;
    const label = end ? '重新播放' : playing ? '暂停' : '播放';
    $('play').setAttribute('aria-label', label);
    $('play').title = label + '  (空格)';
    $('play').querySelector('use').setAttribute('href', end ? '#replay' : playing ? '#pause' : '#start');
    reveal();
    updateTime();
    if (playing && !busy && view?.surface && !document.hidden && !chapters.open && !board.open) {
      frame = requestAnimationFrame(tick);
    }
  }

  function dispose(target) {
    if (!target || target.controller.signal.aborted) return;
    target.controller.abort();
    target.surface?.destroy();
    target.ink.width = target.sky.width = 0;
  }

  async function settle(id) {
    if (id !== seekId || !view.surface) return;
    try {
      await view.surface.prepareAt(Math.min(time, motion.duration - 1 / fps));
      if (id !== seekId) return;
      const [w, h] = dimensions();
      if (view.ink.width !== w) view.ink.width = w;
      if (view.ink.height !== h) view.ink.height = h;
      render();
      if (displayed !== view) {
        screen.replaceChildren(view.sky, view.ink);
        dispose(displayed);
        displayed = view;
      }
      busyState(false);
      clock();
    } catch (error) {
      if (id === seekId) fail(error);
    }
  }

  // Keep the previous complete drawing during a seek. Only the final request
  // can mount canvases, restart the clock, or report a failure.
  function jump(to, drag = false) {
    time = Math.max(0, Math.min(motion.duration, Number.isFinite(to) ? to : 0));
    if (time === motion.duration) playing = false;
    const id = ++seekId;
    clearTimeout(debounce);
    busyState(true);
    clock();
    if (drag) debounce = setTimeout(() => settle(id), 85);
    else void settle(id);
  }

  async function select(key, start = 0, software = false) {
    if (!Object.hasOwn(factories, key)) return;
    clearTimeout(debounce);
    ++seekId;
    if (view !== displayed) dispose(view);
    mode = key;
    if (!built.has(key)) built.set(key, factories[key]());
    motion = built.get(key);
    time = Number.isFinite(start) ? Math.max(0, Math.min(start, motion.duration)) : 0;
    if (time === motion.duration) playing = false;
    catalogue();
    busyState(true);
    clock();
    const [w, h] = dimensions();
    const sky = document.createElement('canvas'), ink = document.createElement('canvas');
    sky.width = ink.width = w;
    sky.height = ink.height = h;
    const controller = new AbortController();
    const candidate = view = {sky, ink, ctx: ink.getContext('2d'), controller};
    // A run of clicks changes the labels immediately. Only allocate a new
    // graphics context when the user has settled on a film.
    if (displayed && !software) {
      await new Promise(resolve => setTimeout(resolve, 100));
      if (candidate !== view || controller.signal.aborted) return;
    }
    const fallback = () => {
      if (view === candidate && !controller.signal.aborted) void select(key, time, true);
    };
    if (!software) sky.addEventListener('webglcontextlost', fallback, {once: true});
    try {
      const surface = await motion.createSurface(sky, [], controller.signal, software);
      if (candidate !== view || controller.signal.aborted) { surface.destroy(); return; }
      candidate.surface = surface;
      await settle(seekId);
    } catch (error) {
      if (controller.signal.aborted || candidate !== view) return;
      if (!software) fallback();
      else fail(error);
    }
  }

  function toggle() {
    if (time >= motion.duration) { playing = true; jump(0); return; }
    playing = !playing;
    clock();
  }

  function step(by) {
    const i = chapterAt(time);
    if (by < 0 && time - motion.chapters[i].at > 3) jump(motion.chapters[i].at);
    else if (motion.chapters[i + by]) jump(motion.chapters[i + by].at);
    else if (by < 0) jump(0);
  }

  function singleFrame(by) {
    // Land on the same 60 Hz samples as the film export. Integer indices
    // also keep a series of forward/backward steps on the same drawing.
    playing = false;
    const index = Math.min(motion.duration * fps - 1, Math.round(time * fps));
    jump((index + by) / fps);
  }

  function show(dialog) {
    hover.hidden = true;
    if (dialog === board) {
      if (!stills[mode].board) return;
      board.querySelector('img').src = stills[mode].board;
    }
    dialog.showModal();
    clock();
    if (dialog === chapters) labels[lastChapter].scrollIntoView({block: 'center'});
  }

  for (const dialog of [board, chapters]) {
    dialog.querySelector('header button').onclick = () => dialog.close();
    dialog.onclose = clock;
    dialog.onclick = e => {
      const r = dialog.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) dialog.close();
    };
  }

  async function fullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch { reveal(); }
  }

  $('full').hidden = !document.fullscreenEnabled;
  document.addEventListener('fullscreenchange', () => {
    $('full').querySelector('use').setAttribute('href', document.fullscreenElement ? '#shrink' : '#expand');
    $('full').setAttribute('aria-label', document.fullscreenElement ? '退出全屏' : '全屏');
    $('full').title = $('full').getAttribute('aria-label') + '  (F)';
  });
  $('full').onclick = fullscreen;
  $('list').onclick = () => show(chapters);
  $('reference').onclick = () => show(board);
  $('play').onclick = toggle;
  $('next').onclick = () => step(1);
  $('previous').onclick = () => step(-1);
  for (const button of modes) button.onclick = () => select(button.dataset.mode);
  seek.oninput = () => jump(seek.valueAsNumber, true);
  seek.onchange = () => { if (busy) jump(seek.valueAsNumber); };
  seek.onpointermove = e => {
    const r = rail.getBoundingClientRect();
    const x = Math.max(0, Math.min(e.clientX - r.left, r.width));
    const at = x / r.width * motion.duration, index = chapterAt(at);
    if (hover.dataset.key !== mode + index) {
      const img = hover.querySelector('img');
      img.hidden = !stills[mode].index;
      if (!img.hidden) img.src = stills[mode].index[index];
      hover.querySelector('span').textContent = motion.chapters[index].title;
      hover.dataset.key = mode + index;
    }
    hover.querySelector('time').textContent = format(at);
    hover.style.left = Math.max(94, Math.min(x, r.width - 94)) + 'px';
    hover.hidden = false;
  };
  seek.onpointerleave = seek.onblur = () => { hover.hidden = true; };
  document.addEventListener('keydown', e => {
    if (e.metaKey || e.ctrlKey || e.altKey || chapters.open || board.open) return;
    const key = e.key.toLowerCase();
    hover.hidden = true;
    keyboardFocus = key === 'tab';
    if (keyboardFocus) { reveal(); return; }
    if (key === ' ' || key === 'k') {
      if (key === ' ' && e.target.matches('button:focus-visible')) return;
      if (e.repeat) { e.preventDefault(); return; }
      toggle();
    } else if (key === 'arrowleft' || key === 'arrowright') {
      jump(time + (key === 'arrowleft' ? -1 : 1) * (e.shiftKey ? 30 : 5), e.repeat);
    } else if (key === ',' || key === '，') singleFrame(-1);
    else if (key === '.' || key === '。') singleFrame(1);
    else if (key === 'h') {
      if (e.repeat) return;
      if (hud.classList.contains('quiet')) reveal();
      else hud.classList.add('quiet');
    } else if (key === '[' || key === ']') step(key === '[' ? -1 : 1);
    else if (key === 'home') jump(0);
    else if (key === 'end') jump(motion.duration);
    else if (key === 'm') show(chapters);
    else if (key === 'c') show(board);
    else if (key === 'f') void fullscreen();
    else if ((key === '1' || key === '2') && !e.repeat) void select(key === '1' ? 'eclipse' : 'eva');
    else return;
    e.preventDefault();
  });
  screen.onclick = () => { if (hud.classList.contains('quiet')) reveal(); else toggle(); };
  hud.addEventListener('focusin', reveal);
  const pointer = () => { keyboardFocus = false; reveal(); };
  document.addEventListener('pointermove', pointer, {passive: true});
  document.addEventListener('pointerdown', pointer, {passive: true});
  document.addEventListener('visibilitychange', clock);
  reduced.addEventListener('change', () => { if (reduced.matches) playing = false; clock(); });
  new ResizeObserver(() => {
    if (!view?.surface || busy) return;
    const [w, h] = dimensions();
    if (view.ink.width === w && view.ink.height === h) return;
    view.ink.width = w;
    view.ink.height = h;
    render();
  }).observe(screen);
  window.addEventListener('pagehide', e => {
    if (e.persisted) return;
    ++seekId;
    clearTimeout(debounce);
    cancelAnimationFrame(frame);
    dispose(view);
    dispose(displayed);
    workers.forEach(url => URL.revokeObjectURL(url));
  });
  void select(params.get('film') === 'eva' ? 'eva' : 'eclipse', Number(params.get('t')));
})();
