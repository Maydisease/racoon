(() => {
  'use strict';

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const finePointer = matchMedia('(pointer: fine)').matches;

  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const smooth = (a, b, x) => {
    const t = clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  };
  const pxNum = (el, prop) => parseFloat(el.style.getPropertyValue(prop)) || 0;

  /* 滚动入场；离开视口的区块自动暂停常驻动画 */
  function initReveal() {
    const els = $$('.reveal');
    if (reduce) return els.forEach(e => e.classList.add('in'));
    const io = new IntersectionObserver(es => es.forEach(e => {
      if (!e.isIntersecting) return;
      e.target.classList.add('in');
      io.unobserve(e.target);
    }), { rootMargin: '0px 0px -72px 0px', threshold: .05 });
    els.forEach(e => io.observe(e));

    const off = new IntersectionObserver(es => es.forEach(e => {
      e.target.classList.toggle('is-off', !e.isIntersecting);
    }), { rootMargin: '120px 0px' });
    $$('.sec').forEach(s => off.observe(s));
  }

  /* 导航跟随它下方区块的明暗，并标出当前区块 */
  function initNav() {
    const nav = $('#nav');
    if (!nav) return;
    const links = $$('.nav-links a', nav);
    const secs = $$('main > .sec, .foot');
    const menu = $('.menu',nav);
    const features = $('.features',nav);
    const closeMenu = () => {
      menu.setAttribute('aria-expanded','false');
      features.open = false;
    };
    menu.addEventListener('click', () => {
      if (menu.getAttribute('aria-expanded')==='true') closeMenu();
      else menu.setAttribute('aria-expanded','true');
    });
    document.addEventListener('click', e => {
      if (!nav.contains(e.target) || e.target.closest('a')) closeMenu();
    });
    document.addEventListener('keydown', e => {
      if (e.key !== 'Escape') return;
      if (features.open) $('summary',features).focus();
      else if (menu.getAttribute('aria-expanded')==='true') menu.focus();
      closeMenu();
    });
    nav.addEventListener('focusout', e => {
      if (e.relatedTarget && !nav.contains(e.relatedTarget)) closeMenu();
    });
    let queued = false;
    const update = () => {
      queued = false;
      nav.classList.toggle('scrolled', scrollY > 25);
      const cur = secs.find(s => { const r = s.getBoundingClientRect(); return r.top <= 70 && r.bottom > 70; });
      if (!cur) return;
      nav.dataset.theme = cur.dataset.theme;
      links.forEach(a => a.hash === '#' + cur.id ? a.setAttribute('aria-current', 'location') : a.removeAttribute('aria-current'));
    };
    const queue = () => { if (!queued) { queued = true; requestAnimationFrame(update); } };
    addEventListener('scroll', queue, { passive: true });
    addEventListener('resize', queue);
    update();
  }

  /* 浣熊的动作以原画的 760 × 332 为单位。爪子和按钮本身固定在窗沿。 */
  function initMascot() {
    const pet = $('.mascot');
    const stage = pet.closest('.hero');
    const head = $('.head-turn', pet);
    const eyes = $('.gaze', pet);
    const eyelid = $('.eyelid', pet);
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    let visible = false;
    let awake = false;
    let timer;
    let peek;

    function look(x, y, close) {
      eyes.style.transform = `translate(${x * 4.6}px, ${y * 3.6}px)`;
      head.style.transform = `translate(${x * 9}px, ${y * 6 - close * 8}px) rotate(${x * 4 - close * 8}deg)`;
    }
    function follow(e) {
      if (e.pointerType === 'touch') return;
      const r = pet.getBoundingClientRect();
      const dx = (e.clientX - r.left) / r.width - .36;
      const dy = (e.clientY - r.top - r.height / 2) / r.width;
      look(clamp(dx / 1.45, -1, 1), clamp(dy, -1, 1), 1 - smooth(.18, .75, Math.hypot(dx, dy)));
    }
    const relax = () => look(0, 0, 0);
    function blink() {
      eyelid.animate([
        { transform: 'translateY(0)' },
        { transform: 'translateY(57px)', offset: .3 },
        { transform: 'translateY(57px)', offset: .48 },
        { transform: 'translateY(0)' }
      ], { duration: 205, easing: 'ease-in-out' });
      timer = setTimeout(blink, 2600 + Math.random() * 3400);
    }

    pet.addEventListener('click', () => {
      if (!awake || peek?.playState === 'running') return;
      clearTimeout(timer);
      blink();
      // 先缩下去，露出眼睛停一拍，再探头。尾巴稍晚才落下。
      const play = (part, keys) => $(part, pet).animate(keys.map(([offset, y, angle]) => ({
        offset, transform: `translateY(${y}px) rotate(${angle}deg)`, easing: 'ease-in-out'
      })), 1560);
      peek = play('.peek', [
        [0, 0, 0], [.065, -8, 2], [.24, 348, -4], [.38, 348, -4],
        [.55, 106, 5], [.66, 106, 5], [.84, -11, -3], [1, 0, 0]
      ]);
      play('.shoulders', [
        [0, 0, 0], [.07, 0, 0], [.2, 150, 0], [.66, 150, 0], [.84, 0, 0], [1, 0, 0]
      ]);
      play('.tail-dip', [
        [0, 0, 0], [.12, 4, -3], [.32, 225, 12], [.45, 225, 12],
        [.68, 48, 4], [.9, 0, -3], [1, 0, 0]
      ]);
    });

    function sync() {
      pet.disabled = motion.matches;
      const active = visible && !document.hidden && !pet.disabled;
      if (awake === active) return;
      awake = active;
      pet.classList.toggle('awake', active);
      if (active) {
        stage.addEventListener('pointermove', follow, { passive: true });
        stage.addEventListener('pointerleave', relax);
        timer = setTimeout(blink, 1350);
      } else {
        stage.removeEventListener('pointermove', follow);
        stage.removeEventListener('pointerleave', relax);
        clearTimeout(timer);
        relax();
        pet.getAnimations({ subtree: true }).forEach(a => a.cancel());
      }
    }
    new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      sync();
    }).observe(pet);
    motion.addEventListener('change', sync);
    document.addEventListener('visibilitychange', sync);
  }

  /* 全页视差与滚屏叙事引擎：
     单 rAF 按需调度，滚动与鼠标阻尼静止后自动停帧，0 空闲 CPU。 */
  function initParallax() {
    // 页尾复用首屏的五张图。减少动态效果时也保留完整的静态构图。
    $('#get').prepend($('.hero .landscape').cloneNode(true));
    if (reduce) return;

    const scenes = $$('[data-scene]').map(el => {
      // 山景不接收点击，在所在区块监听指针，独立于应用窗口的倾斜与阅读状态。
      if (el.dataset.scene === 'landscape') {
        return {
          el: el.closest('.sec'), stage: el, inHero: !!el.closest('.hero'),
          layers: $$('img', el).map(node => ({ node, depth: Number(node.dataset.depth) })),
          tx: 0, ty: 0, cx: 0, cy: 0
        };
      }
      const items = $$('.px', el).map(node => ({
        node,
        d: pxNum(node, '--d'),
        m: pxNum(node, '--m')
      }));
      const stage = $('.stage', el) || el;
      return {
        el,
        stage,
        type: el.dataset.scene,
        items,
        hero: $('.showcase', el),
        pane: el.dataset.scene === 'note' ? $('.doc-scroll', el) : null,
        pan: el.dataset.scene === 'note' ? $('.paper', el) : null,
        blocks: el.dataset.scene === 'note' ? $$('.paper .block', el) : [],
        vaultStage: el.dataset.scene === 'vault' ? $('.vault-stage', el) : null,
        pinCap: el.dataset.scene === 'vault' ? $('.pin-cap', el) : null,
        tileDemo: el.dataset.scene === 'tile' ? $('.media .demo', el) : null,
        tx: 0, ty: 0, cx: 0, cy: 0
      };
    });

    let raf = 0;
    const kick = () => {
      if (!raf) raf = requestAnimationFrame(frame);
    };

    // 首屏进入操作状态后保持正视。等点击落下再转正，避免按下和松开命中不同的控件。
    const hero = $('.showcase');
    let reading = false;
    let focus = 0;
    function setReading(e) {
      if (e.target.closest('.mascot')) return;
      if (e.type === 'focusin' && !e.target.matches(':focus-visible')) return;
      reading = hero.contains(e.target);
      kick();
    }
    document.addEventListener('click', setReading, true);
    document.addEventListener('focusin', setReading);

    /* 只测量未倾斜的父层，指针移动不会改变自身的参考系。 */
    if (finePointer) {
      for (const s of scenes) {
        s.el.addEventListener('pointermove', e => {
          if (e.pointerType === 'touch' || s.hero?.contains(e.target)) return;
          const r = s.stage.getBoundingClientRect();
          if (!r.width || !r.height) return;
          s.tx = clamp(((e.clientX - r.left) / r.width - .5) * 2, -1, 1);
          s.ty = clamp(((e.clientY - r.top) / r.height - .5) * 2, -1, 1);
          kick();
        }, { passive: true });
        s.el.addEventListener('pointerleave', () => {
          s.tx = 0;
          s.ty = 0;
          kick();
        }, { passive: true });
      }
    }

    function pose(node, amount) {
      node.style.setProperty('--pose', amount.toFixed(4));
      node.classList.toggle('is-flat', amount === 0);
    }

    function moveLandscape(s, vw, vh) {
      const h = s.height;
      // 滚动时远山滞后，近树随页面掠过。限制各层的最大相对位移，保持山脊的遮挡顺序。
      const drift = s.inHero
        ? h * .21 * (1 - Math.exp(2.3 * Math.min(s.rect.top, 0) / h))
        : -Math.max(0, s.rect.bottom - vh) * .1;
      // 左右各预留了 2vw。鼠标移动时，越近的枝叶摆幅越大。
      const pan = Math.min(vw * .016, 32) * (s.inHero ? 1 : .55);
      const tilt = Math.min(pan * .55, h * .02);
      for (const { node, depth } of s.layers) {
        const x = -s.cx * pan * depth;
        const y = drift * (1 - depth) - s.cy * tilt * depth;
        node.style.transform = `translate3d(${x.toFixed(2)}px,${y.toFixed(2)}px,0)`;
      }
    }

    function frame() {
      raf = 0;
      const vh = innerHeight || 800;
      const vw = innerWidth || 1280;
      const depthScale = vw < 760 ? .42 : vw < 1024 ? .7 : 1;
      let more = false;

      // 先读布局，再写变换。密码库使用整个 sticky 行程，其他镜头跟随各自的产品视口。
      for (const s of scenes) {
        s.rect = (s.vaultStage || s.hero || s.layers ? s.el : s.stage).getBoundingClientRect();
        if (s.layers) s.height = Math.max(1, s.stage.offsetHeight);
        if (s.pane) s.maxPan = Math.max(0, s.pan.offsetHeight - s.pane.offsetHeight);
        if (s.hero) s.approach = Math.max(1, s.stage.offsetTop - 84);
      }
      for (const s of scenes) {
        const r = s.rect;
        const near = r.bottom > -240 && r.top < vh + 240;

        /* 指针阻尼插值 */
        const dx = s.tx - s.cx;
        const dy = s.ty - s.cy;
        if (Math.abs(dx) > .0015 || Math.abs(dy) > .0015) {
          s.cx += dx * .09;
          s.cy += dy * .09;
          more = true;
        } else {
          s.cx = s.tx;
          s.cy = s.ty;
        }

        if (!near) continue;
        if (s.layers) {
          moveLandscape(s, vw, vh);
          continue;
        }

        /* 区块穿越视口的归一化进度 [0, 1] 与居中偏移 [-0.5, 0.5] */
        const t = clamp((vh - r.top) / (vh + r.height), 0, 1);
        const c = t - .5;

        /* 通用 .px 视差层 */
        for (const it of s.items) {
          const sy = -c * it.d * depthScale;
          const mx = s.cx * it.m * depthScale;
          const my = s.cy * it.m * .75 * depthScale;
          it.node.style.setProperty('--px-x', mx.toFixed(2) + 'px');
          it.node.style.setProperty('--px-y', (sy + my).toFixed(2) + 'px');
        }

        s.stage.style.setProperty('--look-x', (s.cx * (s.hero ? 2 : 4)).toFixed(2) + 'deg');
        s.stage.style.setProperty('--look-y', (-s.cy * (s.hero ? 1.2 : 3)).toFixed(2) + 'deg');
        if (s.hero) {
          const arrival = smooth(0, s.approach, -r.top);
          if (arrival === 1) reading = false;
          const target = reading ? 1 : 0;
          focus += (target - focus) * .15;
          if (Math.abs(target - focus) < .001) focus = target;
          else more = true;
          pose(s.hero, (1 - arrival) * (1 - focus));
        } else if (!s.vaultStage) {
          s.stage.style.setProperty('--sweep', (-c * 20).toFixed(2) + 'deg');
        }
        if (s.pane && s.pan) {
          s.pan.style.setProperty('--pan-y', -Math.round(s.maxPan * smooth(.46, .8, t)) + 'px');
          const active = Math.round(smooth(.2,.74,t) * (s.blocks.length - 1));
          s.blocks.forEach((b,i) => b.classList.toggle('lit', i === active));
        }
        if (s.vaultStage) {
          const p = clamp(-r.top / Math.max(1,r.height-vh),0,1);
          const z = smooth(.18,.76,p);
          const detail = smooth(.32,.56,p);
          pose(s.vaultStage, 1 - smooth(.04,.54,p));
          s.vaultStage.style.setProperty('--card-size', (1 + z * 1.2).toFixed(3)+'em');
          s.vaultStage.style.setProperty('--cards-opacity', (1 - detail * .86).toFixed(3));
          s.vaultStage.style.setProperty('--detail-opacity', detail.toFixed(3));
          s.pinCap.style.setProperty('--c1-o', (1-smooth(.24,.42,p)).toFixed(3));
          s.pinCap.style.setProperty('--c2-o', smooth(.42,.6,p).toFixed(3));
        }
        if (s.tileDemo) s.tileDemo.style.setProperty('--ty', Math.round(-c*28*depthScale)+'px');
      }

      if (more) kick();
    }

    addEventListener('scroll', kick, { passive: true });
    addEventListener('resize', kick);
    $$('img').forEach(img => {
      if (!img.complete) img.addEventListener('load', kick, { once: true });
    });
    kick();
  }

  /* 液态玻璃的边缘折射。
     只有 Chromium 支持在 backdrop-filter 里引用 SVG 滤镜，其他浏览器保留 CSS 里的模糊与高光。
     做法：按元素的圆角矩形生成一张位移贴图（R/G 通道 = x/y 方向的偏移，128 为不偏移），
     越靠近边缘越往内取样，于是背后的内容在边缘处被"压弯"。地址加 ?lens=0 可关闭。 */
  function initLens() {
    if (!/Chrom(e|ium)\//.test(navigator.userAgent) || /[?&]lens=0/.test(location.search)) return;
    const NS = 'http://www.w3.org/2000/svg';
    const make = (tag, attrs) => {
      const el = document.createElementNS(NS, tag);
      for (const k in attrs) el.setAttribute(k, attrs[k]);
      return el;
    };
    const svg = make('svg', { 'aria-hidden': 'true', style: 'position:absolute;width:0;height:0;overflow:hidden' });
    document.body.append(svg);
    const cv = document.createElement('canvas');
    const ctx = cv.getContext('2d');

    const map = (w, h, r, bezel) => {
      cv.width = w;
      cv.height = h;
      const img = ctx.createImageData(w, h), d = img.data, hw = w / 2, hh = h / 2;
      for (let y = 0, i = 0; y < h; y++) {
        const py = y + .5 - hh, qy = Math.abs(py) - (hh - r), sy = py < 0 ? -1 : 1;
        for (let x = 0; x < w; x++, i += 4) {
          const px = x + .5 - hw, qx = Math.abs(px) - (hw - r), sx = px < 0 ? -1 : 1;
          let dist, nx = 0, ny = 0;
          if (qx > 0 && qy > 0) { const l = Math.hypot(qx, qy); dist = r - l; nx = sx * qx / l; ny = sy * qy / l; }
          else if (qx > qy) { dist = r - qx; nx = sx; }
          else { dist = r - qy; ny = sy; }
          let m = 0;
          if (dist >= 0 && dist < bezel) { const t = 1 - dist / bezel; m = t * t; }
          d[i] = 128 - nx * m * 127;
          d[i + 1] = 128 - ny * m * 127;
          d[i + 2] = 128;
          d[i + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
      return cv.toDataURL();
    };

    $$('[data-lens]').forEach((el, n) => {
      const id = 'lens-' + n;
      const filter = make('filter', { id, x: 0, y: 0, width: '100%', height: '100%', 'color-interpolation-filters': 'sRGB' });
      const image = make('feImage', { x: 0, y: 0, result: 'map', preserveAspectRatio: 'none' });
      const shift = make('feDisplacementMap', { in: 'SourceGraphic', in2: 'map', xChannelSelector: 'R', yChannelSelector: 'G' });
      filter.append(image, shift);
      svg.append(filter);

      let lw = 0, lh = 0;
      const update = () => {
        const w = el.offsetWidth, h = el.offsetHeight;
        if (!w || !h || (w === lw && h === lh)) return;
        lw = w;
        lh = h;
        const cs = getComputedStyle(el), br = cs.borderTopLeftRadius;
        const r = Math.min(br.endsWith('%') ? parseFloat(br) / 100 * Math.min(w, h) : parseFloat(br) || 0, w / 2, h / 2);
        const bezel = Math.max(4, Math.min(+el.dataset.lens || 16, r || 16));
        image.setAttribute('href', map(w, h, r, bezel));
        image.setAttribute('width', w);
        image.setAttribute('height', h);
        shift.setAttribute('scale', bezel * 2.2);
        el.style.backdropFilter = `url(#${id}) blur(${cs.getPropertyValue('--lens-blur').trim() || '2px'})`;
      };
      update();
      new ResizeObserver(update).observe(el);
    });
  }

  /* 实时协同区块：笔记所见即所得协同 / 白板实时协同双模式切换 + 3 步双端同拍演进动画 */
  function initCollab() {
    const stage = $('#collab-stage');
    if (!stage) return;
    const tabs = $$('.collab-tabs button');
    const thumb = $('.ct-thumb');
    const stepBtns = $$('#collab-steps button');

    let mode = 'note';
    let step = 0;
    let visible = false;
    let hovered = false;
    let manual = false;
    let timer = 0;

    const placeThumb = () => {
      const activeTab = tabs.find(b => b.dataset.mode === mode) || tabs[0];
      if (!activeTab || !thumb) return;
      thumb.style.width = activeTab.offsetWidth + 'px';
      thumb.style.transform = `translate3d(${activeTab.offsetLeft - tabs[0].offsetLeft}px, 0, 0)`;
    };

    const render = () => {
      stage.dataset.mode = mode;
      tabs.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.mode === mode)));
      placeThumb();

      window.RacoonDemo.collab(mode, step);
      stepBtns.forEach((b, i) => {
        b.setAttribute('aria-pressed', String(i === step));
        const sp = $('span', b);
        if (sp) sp.textContent = mode === 'note' ? sp.dataset.note : sp.dataset.wb;
      });
    };

    const syncTimer = () => {
      clearInterval(timer);
      timer = 0;
      if (reduce || document.hidden || !visible || hovered || manual) return;
      timer = setInterval(() => {
        step = (step + 1) % 3;
        render();
      }, 2400);
    };

    tabs.forEach(b => b.addEventListener('click', () => {
      mode = b.dataset.mode;
      step = 0;
      manual = false;
      render();
      syncTimer();
    }));

    stepBtns.forEach(b => b.addEventListener('click', () => {
      step = Number(b.dataset.step) || 0;
      manual = true;
      render();
      syncTimer();
    }));

    stage.addEventListener('pointerenter', () => { hovered = true; syncTimer(); });
    stage.addEventListener('pointerleave', () => { hovered = false; syncTimer(); });
    addEventListener('resize', placeThumb);
    document.addEventListener('visibilitychange',syncTimer);

    new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      syncTimer();
    }, { threshold: .2 }).observe(stage);

    render();
    // 等字体稳定后再精调一次滑块宽
    requestAnimationFrame(placeThumb);
  }


  initReveal();
  initNav();
  initParallax();
  initMascot();
  initCollab();
  initLens();
})();
