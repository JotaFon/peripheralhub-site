// Peripheral Hub website. Everything here is progressive: the page reads fine without it, and
// with "reduce motion" on only the plain behaviour stays (language memory, the system hint).
(function () {
  'use strict';
  window.PH_READY = true;
  const doc = document.documentElement;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fine = matchMedia('(hover: hover) and (pointer: fine)').matches;
  const all = (selector, root) => Array.prototype.slice.call((root || document).querySelectorAll(selector));
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

  // Remember the language picked by hand, so the root page opens it next time.
  all('.langs a').forEach((a) => {
    a.addEventListener('click', () => { try { localStorage.setItem('ph-lang', a.dataset.lang); } catch (e) {} });
  });

  // The visitor's system: a hint beside the downloads, and the install steps that open first.
  const system = (function () {
    const ua = navigator.userAgent;
    const platform = (navigator.userAgentData && navigator.userAgentData.platform) || navigator.platform || '';
    if (/Android|iPhone|iPad|iPod/i.test(ua)) return 'mobile';
    if (/Win/i.test(platform)) return 'windows';
    if (/Linux|X11/i.test(platform) && !/CrOS/i.test(ua)) return 'linux';
    return null;
  })();
  (function () {
    const note = document.querySelector('.os-note');
    if (note && system && note.dataset[system]) { note.textContent = note.dataset[system]; note.hidden = false; }
  })();

  // Headlines: each word goes in a mask so it can rise into place. Punctuation right after an
  // element (the comma after "mouse") joins the word before it, so a line never starts with it.
  function split(el) {
    const nodes = Array.prototype.slice.call(el.childNodes);
    let index = 0, lastInner = null;
    const word = (content) => {
      const outer = document.createElement('span'), inner = document.createElement('span');
      outer.className = 'w';
      inner.style.setProperty('--i', index++);
      inner.appendChild(content);
      outer.appendChild(inner);
      el.appendChild(outer);
      lastInner = inner;
    };
    el.textContent = '';
    nodes.forEach((node) => {
      if (node.nodeType !== 3) { word(node); return; }
      node.textContent.split(/(\s+)/).forEach((part) => {
        if (!part) return;
        if (/^\s+$/.test(part)) { el.appendChild(document.createTextNode(' ')); lastInner = null; return; }
        if (lastInner && /^[,.;:!?]/.test(part)) { lastInner.appendChild(document.createTextNode(part)); return; }
        word(document.createTextNode(part));
      });
    });
    el.classList.add('split');
  }
  all('[data-split]').forEach(split);

  // Reveal on reaching the screen; things arriving together come in one after another.
  const revealables = all('.reveal, [data-split]');
  let sweep = () => {};
  if (reduce || !('IntersectionObserver' in window)) {
    revealables.forEach((el) => el.classList.add('in'));
  } else {
    const seen = new IntersectionObserver((entries) => {
      let n = 0;
      entries.forEach((entry) => {
        // Already above the screen (a jump to a section further down): show it with no delay,
        // so going back up finds the page in place instead of replaying everything.
        const passed = !entry.isIntersecting && entry.boundingClientRect.bottom < 0;
        if (!entry.isIntersecting && !passed) return;
        entry.target.style.setProperty('--d', (passed ? 0 : Math.min(n++, 12) * 45) + 'ms');
        entry.target.classList.add('in');
        seen.unobserve(entry.target);
      });
    }, { rootMargin: '0px 0px -7% 0px' });
    revealables.forEach((el) => seen.observe(el));
    // A jump (the End key, a dragged scroll bar) passes things without ever showing them, and
    // the observer says nothing about that; the scroll loop calls this after a big step.
    sweep = () => {
      revealables.forEach((el) => {
        if (el.classList.contains('in') || el.getBoundingClientRect().bottom >= 0) return;
        el.style.setProperty('--d', '0ms');
        el.classList.add('in');
        seen.unobserve(el);
      });
    };
  }

  // Features: on wide screens the drawings move into the sticky stage, and the stage shows the
  // one whose text is closest to the middle of the screen.
  const pickFeature = (function () {
    const grid = document.querySelector('.feat-grid');
    if (!grid) return () => {};
    const slot = grid.querySelector('.stage-slot'), feats = all('.feat', grid);
    const vizs = feats.map((f) => f.querySelector('.viz'));
    const count = grid.querySelector('.stage-count b'), bars = all('.stage-bar i', grid);
    const wide = matchMedia('(min-width: 960px)');
    let staged = false, active = -1;
    function pick() {
      if (!staged) return;
      const mid = innerHeight / 2;
      let best = 0, distance = Infinity;
      feats.forEach((f, i) => {
        const r = f.getBoundingClientRect(), d = Math.abs(r.top + r.height / 2 - mid);
        if (d < distance) { distance = d; best = i; }
      });
      if (best === active) return;
      active = best;
      feats.forEach((f, i) => f.classList.toggle('active', i === best));
      vizs.forEach((v, i) => { v.classList.toggle('active', i === best); v.classList.toggle('run', i === best && !reduce); });
      count.textContent = ('0' + (best + 1)).slice(-2);
      bars.forEach((b, i) => b.classList.toggle('on', i <= best));
    }
    function place() {
      staged = wide.matches;
      grid.classList.toggle('staged', staged);
      vizs.forEach((v, i) => {
        if (staged) slot.appendChild(v); else feats[i].insertBefore(v, feats[i].firstChild);
        v.classList.remove('active');
        v.classList.toggle('run', !staged && !reduce);
      });
      feats.forEach((f) => f.classList.remove('active'));
      active = -1;
      pick();
    }
    wide.addEventListener('change', place);
    place();
    return pick;
  })();

  // One loop for everything tied to the scroll position. It runs only while something moves.
  // [data-scroll] elements get --p from 0 (entering at the bottom) to 1 (in place), eased a
  // little so wheel steps do not show. "self" means: 1 when the whole element is on screen;
  // a number is the share of the screen height the element travels to get to 1.
  const nav = document.querySelector('.nav'), bar = document.querySelector('.progress i');
  const track = document.querySelector('.marquee-track');
  const parade = !reduce && track && track.getAnimations ? track.getAnimations()[0] : null;
  const tracked = reduce ? [] : all('[data-scroll]').map((el) => ({ el: el, mode: el.dataset.scroll, cur: -1, target: 0, visible: false }));
  if (tracked.length && 'IntersectionObserver' in window) {
    const near = new IntersectionObserver((entries) => {
      entries.forEach((entry) => { tracked.find((t) => t.el === entry.target).visible = entry.isIntersecting; });
      request();
    }, { rootMargin: '20% 0px 20% 0px' });
    tracked.forEach((t) => near.observe(t.el));
  } else {
    tracked.forEach((t) => { t.visible = true; });
  }
  let lastY = window.scrollY, velocity = 0, queued = false;
  function frame() {
    queued = false;
    const y = window.scrollY, vh = innerHeight, max = Math.max(1, doc.scrollHeight - vh);
    let moving = false;

    bar.style.setProperty('--w', Math.floor((y / max) * innerWidth / 8) * 8 + 'px');
    nav.classList.toggle('scrolled', y > 8);
    if (y > lastY + 4 && y > 420) nav.classList.add('away');
    else if (y < lastY - 4 || y <= 420) nav.classList.remove('away');

    tracked.forEach((t) => {
      if (t.visible) {
        const r = t.el.getBoundingClientRect();
        const travel = t.mode === 'self' ? r.height : vh * (parseFloat(t.mode) || 0.85);
        t.target = clamp((vh - r.top) / travel, 0, 1);
      }
      // First sight, or back on screen after a jump: start from where it belongs, no catching up.
      if (t.cur < 0 || (t.visible && !t.shown)) t.cur = t.target;
      t.shown = t.visible;
      const d = t.target - t.cur;
      if (Math.abs(d) > 0.0008) { t.cur += d * 0.14; moving = true; } else t.cur = t.target;
      t.el.style.setProperty('--p', t.cur.toFixed(4));
    });

    pickFeature();
    if (Math.abs(y - lastY) > vh * 0.8) sweep();

    velocity += ((y - lastY) - velocity) * 0.2;
    lastY = y;
    if (parade) parade.playbackRate = 1 + Math.min(Math.abs(velocity) * 0.08, 2);
    if (Math.abs(velocity) > 0.05) moving = true;

    if (moving) request();
  }
  function request() { if (!queued) { queued = true; requestAnimationFrame(frame); } }
  addEventListener('scroll', request, { passive: true });
  addEventListener('resize', request);
  request();

  // Install steps: one system at a time, starting with the visitor's own. Without this script
  // the lists follow one another, each under its name.
  (function () {
    const list = document.querySelector('.os-tabs');
    if (!list) return;
    const tabs = all('[role="tab"]', list), panels = all('.os-panel');
    if (tabs.length < 2) return;
    function show(os, focus) {
      tabs.forEach((tab) => {
        const on = tab.dataset.os === os;
        tab.setAttribute('aria-selected', String(on));
        tab.tabIndex = on ? 0 : -1;
        if (on && focus) tab.focus();
      });
      panels.forEach((panel) => { panel.hidden = panel.dataset.os !== os; });
      request();
    }
    tabs.forEach((tab, i) => {
      tab.addEventListener('click', () => show(tab.dataset.os));
      tab.addEventListener('keydown', (ev) => {
        const step = ev.key === 'ArrowRight' ? 1 : ev.key === 'ArrowLeft' ? -1 : 0;
        if (!step) return;
        ev.preventDefault();
        show(tabs[(i + step + tabs.length) % tabs.length].dataset.os, true);
      });
    });
    panels.forEach((panel) => {
      panel.setAttribute('role', 'tabpanel');
      panel.setAttribute('aria-labelledby', 'tab-' + panel.dataset.os);
    });
    list.hidden = false;
    show(tabs.some((tab) => tab.dataset.os === system) ? system : 'mac');
  })();

  // The hero headline starts once the page has painted.
  requestAnimationFrame(() => requestAnimationFrame(() => {
    const h1 = document.querySelector('.hero h1');
    if (h1) h1.classList.add('in');
  }));

  if (reduce) return;

  // Hero background: a grid of pixels that light up near the pointer and fade, plus a few that
  // twinkle on their own. The resting dots are a CSS background; the canvas draws only lit ones.
  (function () {
    const canvas = document.querySelector('.pixels');
    if (!canvas || !canvas.getContext) return;
    const ctx = canvas.getContext('2d'), CELL = 22;
    let cols = 0, rows = 0, w = 0, h = 0, energy = new Float32Array(0), accent = new Uint8Array(0);
    let ink = '#000', ok = '#080', onScreen = true, raf = 0, lastTwinkle = 0;
    function colors() {
      const cs = getComputedStyle(doc);
      ink = cs.getPropertyValue('--ink').trim() || ink;
      ok = cs.getPropertyValue('--ok').trim() || ok;
    }
    function resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = canvas.clientWidth; h = canvas.clientHeight;
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      cols = Math.ceil(w / CELL); rows = Math.ceil(h / CELL);
      energy = new Float32Array(cols * rows); accent = new Uint8Array(cols * rows);
    }
    function excite(x, y) {
      const R = 120;
      const c0 = Math.max(0, Math.floor((x - R) / CELL)), c1 = Math.min(cols - 1, Math.floor((x + R) / CELL));
      const r0 = Math.max(0, Math.floor((y - R) / CELL)), r1 = Math.min(rows - 1, Math.floor((y + R) / CELL));
      for (let r = r0; r <= r1; r++) {
        for (let c = c0; c <= c1; c++) {
          const dx = c * CELL + CELL / 2 - x, dy = r * CELL + CELL / 2 - y, d = Math.sqrt(dx * dx + dy * dy);
          if (d >= R) continue;
          const v = Math.pow(1 - d / R, 2), i = r * cols + c;
          if (v > energy[i]) { energy[i] = v; accent[i] = 0; }
        }
      }
    }
    function tick(time) {
      raf = 0;
      if (!onScreen || document.hidden) return;
      if (time - lastTwinkle > 240 && energy.length) {
        lastTwinkle = time;
        const i = Math.floor(Math.random() * energy.length);
        energy[i] = 0.5 + Math.random() * 0.5; accent[i] = 1;
      }
      ctx.clearRect(0, 0, w, h);
      for (let i = 0; i < energy.length; i++) {
        const v = energy[i];
        if (v < 0.03) continue;
        const size = 2 + Math.round(v * 4) * 2;
        const x = (i % cols) * CELL + CELL / 2, y = Math.floor(i / cols) * CELL + CELL / 2;
        ctx.globalAlpha = accent[i] ? 0.25 + v * 0.75 : 0.1 + v * 0.42;
        ctx.fillStyle = accent[i] ? ok : ink;
        ctx.fillRect(x - size / 2, y - size / 2, size, size);
        energy[i] = v * 0.94;
      }
      raf = requestAnimationFrame(tick);
    }
    function start() { if (!raf) raf = requestAnimationFrame(tick); }
    colors(); resize(); start();
    addEventListener('resize', () => { resize(); start(); });
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', colors);
    document.addEventListener('visibilitychange', start);
    if ('IntersectionObserver' in window) {
      new IntersectionObserver((entries) => { onScreen = entries[0].isIntersecting; start(); }).observe(canvas);
    }
    if (fine) {
      addEventListener('pointermove', (ev) => {
        if (!onScreen) return;
        const r = canvas.getBoundingClientRect();
        const x = ev.clientX - r.left, y = ev.clientY - r.top;
        if (x >= 0 && y >= 0 && x <= r.width && y <= r.height) excite(x, y);
      }, { passive: true });
    }
  })();

  if (!fine) return;

  // "Try it on this page": the browser glides each wheel step, the way the app does for the
  // whole system. Opt-in, this page only, off again on reload.
  (function () {
    const box = document.querySelector('[data-smooth]');
    if (!box) return;
    const button = box.querySelector('button');
    let on = false, target = 0, current = 0, raf = 0;
    const limit = () => Math.max(0, doc.scrollHeight - innerHeight);
    function step() {
      current += (target - current) * 0.12;
      if (Math.abs(target - current) < 0.5) { current = target; raf = 0; } else raf = requestAnimationFrame(step);
      window.scrollTo({ top: current, behavior: 'instant' });
    }
    function wheel(ev) {
      if (ev.ctrlKey || ev.metaKey || ev.deltaY === 0) return;
      ev.preventDefault();
      const unit = ev.deltaMode === 1 ? 32 : ev.deltaMode === 2 ? innerHeight : 1;
      if (!raf) current = target = window.scrollY;
      target = clamp(target + ev.deltaY * unit, 0, limit());
      if (!raf) raf = requestAnimationFrame(step);
    }
    // Anything else that scrolls (keys, the scroll bar, links) takes over at once.
    const release = () => { if (raf) { cancelAnimationFrame(raf); raf = 0; } };
    button.addEventListener('click', () => {
      on = !on;
      button.setAttribute('aria-pressed', String(on));
      button.textContent = on ? button.dataset.off : button.dataset.on;
      if (on) {
        addEventListener('wheel', wheel, { passive: false });
        addEventListener('keydown', release); addEventListener('pointerdown', release);
      } else {
        release();
        removeEventListener('wheel', wheel, { passive: false });
        removeEventListener('keydown', release); removeEventListener('pointerdown', release);
      }
    });
    box.hidden = false;
  })();
})();
