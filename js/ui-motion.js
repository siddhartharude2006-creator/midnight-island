// Interface motion that CSS alone cannot do. Import it statically: the lock screen is watched from import time,
// because unlock() finishes before initUiMotion() can be called.
const $ = s => document.querySelector(s);
let still = matchMedia('(prefers-reduced-motion:reduce)').matches || !Element.prototype.animate, ready = false;
const rnd = (a, b) => a + Math.random() * (b - a);
const make = (cls, parent) => { const e = document.createElement('b'); if (cls) e.className = cls; parent?.append(e); return e; };
const watch = (node, opts, fn) => { if (node) new MutationObserver(fn).observe(node, opts); };

/* ── Bursts ───────────────────────────────────────────── */
let layer = null, alive = 0;
function raise() { // A popover sits above open dialogs, and outlives one that closes on the same tap.
  if (!layer) { layer = document.createElement('div'); layer.id = 'm-layer'; layer.setAttribute('aria-hidden', 'true'); if (layer.showPopover) layer.popover = 'manual'; document.body.append(layer); }
  if (layer.showPopover) { if (layer.matches(':popover-open')) layer.hidePopover(); layer.showPopover(); }
}
export function burstFrom(element, kind = 'heart') {
  if (still || !element || alive > 60) return;
  const r = element.getBoundingClientRect(); if (!r.width) return;
  try { raise(); } catch { return; }
  const heart = kind !== 'confetti', n = heart ? 12 : 22, cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  const tints = heart ? ['#d8324c', '#ff6f88', '#ffc873'] : ['#d8324c', '#ffc873', '#fbf3e2', '#8ea2ff', '#6fe3a2'];
  for (let i = 0; i < n; i++) {
    const p = make('', layer), a = i / n * 6.283 + rnd(-.25, .25), d = heart ? rnd(45, 105) : rnd(70, 160), tint = tints[i % tints.length];
    if (heart) p.style.cssText = `color:${tint};font-size:${rnd(14, 28)}px`; else p.style.cssText = `background:${tint};width:${rnd(6, 10)}px;height:${rnd(9, 15)}px;border-radius:2px`;
    if (heart) p.textContent = '♥';
    const x = cx + Math.cos(a) * d, y = cy + Math.sin(a) * d * .8 - 30, turn = rnd(-50, 50), spin = heart ? 0 : rnd(300, 800);
    const at = (px, py, s, k) => `translate(${px}px,${py}px) translate(-50%,-50%) rotate(${turn * k}deg) rotateX(${spin * k}deg) scale(${s})`;
    alive++;
    const m = p.animate([
      { transform: at(cx, cy, .2, 0), opacity: 1, easing: 'cubic-bezier(.1,.8,.3,1)' },
      { transform: at(x, y, 1, .5), opacity: 1, offset: .45, easing: 'ease-in' },
      { transform: at(x + rnd(-15, 15), y + (heart ? -60 : 130), heart ? .6 : 1, 1), opacity: 0 },
    ], { duration: rnd(800, 1200), fill: 'both' });
    m.onfinish = m.oncancel = () => { p.remove(); if (!--alive && layer.hidePopover && layer.matches(':popover-open')) layer.hidePopover(); };
  }
}

/* ── Lock screen (runs on import) ─────────────────────── */
const lock = $('#lock');
if (lock && !still) {
  const heart = lock.querySelector('svg'), form = lock.querySelector('form'), msg = $('#lock-msg');
  const shake = [0, -12, 11, -8, 6, -3, 0].map(x => ({ transform: `translateX(${x}px) rotate(${x * .6}deg)` }));
  watch(msg, { childList: true, characterData: true, subtree: true }, () => { if (/words/i.test(msg.textContent)) for (const e of [heart, lock.querySelector('input')]) e.animate(shake, { duration: 420, easing: 'ease-out' }); });
  watch(form, { attributes: true, attributeFilter: ['hidden'] }, () => { if (form.hidden && !lock.classList.contains('m-open')) { lock.classList.add('m-open'); burstFrom(heart, 'heart'); } });
}

/* ── Names, letter by letter ──────────────────────────── */
function splitNames(h) {
  if (!h || !h.textContent.trim() || h.querySelector('.m-l')) return;
  // Screen readers get the whole name once; the separate letters are only for the eyes.
  const say = document.createElement('span'); say.textContent = h.textContent.trim(); say.style.cssText = 'position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap';
  [...h.children].forEach((line, row) => {
    line.setAttribute('aria-hidden', 'true'); let i = row * 7;
    for (const node of [...line.childNodes]) {
      if (node.nodeType !== 3 || !node.data.trim()) continue;
      node.replaceWith(...node.data.split(/(\s+)/).filter(Boolean).map(w => {
        if (!w.trim()) return w;
        const word = make('m-w'); // Scripts with joined letters move as one word.
        for (const c of /[^\u0000-\u024f]/.test(w) ? [w] : w) { const l = make('m-l', word); l.textContent = c; l.style.setProperty('--i', i++); }
        return word;
      }));
    }
  });
  h.prepend(say);
}

/* ── Ticking digits ───────────────────────────────────── */
// main.js rewrites these five times a second. Catching the write lets only the digits that changed move.
function tickDigits(el) {
  if (!el) return;
  let text = null, cells = [], shape = '';
  const set = v => {
    v = String(v); if (v === text) return;
    const s = v.replace(/\d/g, '0'), digits = v.match(/\d/g) || [];
    if (s !== shape) { shape = s; cells = []; el.replaceChildren(...v.split(/(\d)/).filter(Boolean).map(c => { if (!/\d/.test(c)) return c; const b = document.createElement('span'); b.className = 'm-d'; b.textContent = c; cells.push(b); return b; })); }
    else digits.forEach((c, i) => { if (cells[i].textContent === c) return; cells[i].textContent = c; if (el.offsetParent) cells[i].animate([{ transform: 'translateY(-40%)', opacity: .55 }, { transform: 'translateY(8%)', opacity: 1, offset: .7 }, { transform: 'none' }], { duration: 260, easing: 'ease-out' }); });
    text = v; el.setAttribute('aria-label', v);
  };
  el.setAttribute('role', 'timer'); const first = el.textContent;
  Object.defineProperty(el, 'textContent', { configurable: true, get: () => text ?? '', set });
  if (first) set(first);
}

/* ── Polaroid tilt and glare ──────────────────────────── */
function tilt(dialog) {
  const card = dialog?.querySelector('.polaroid'); if (!card) return;
  let x = 0, y = 0, tx = 0, ty = 0, raf = 0, glare = null;
  const addGlare = () => { if (!card.querySelector('canvas') || card.querySelector('.m-glare')) return; const g = document.createElement('div'); g.className = 'm-glare'; g.setAttribute('aria-hidden', 'true'); glare = make('', g); card.append(g); };
  const step = () => {
    x += (tx - x) * .16; y += (ty - y) * .16;
    const rest = !tx && !ty && Math.abs(x) + Math.abs(y) < .01; if (rest) x = y = 0;
    card.style.transform = rest ? '' : `rotateX(${(-y * 9).toFixed(2)}deg) rotateY(${(x * 11).toFixed(2)}deg) rotate(-2deg) scale(1)`;
    if (glare) glare.style.transform = `translate(${(x * 30).toFixed(1)}%,${(y * 14).toFixed(1)}%)`;
    raf = rest || Math.abs(tx - x) + Math.abs(ty - y) < .002 ? 0 : requestAnimationFrame(step);
  };
  const go = (a, b) => { tx = a; ty = b; if (glare) glare.style.opacity = a || b ? 1 : 0; raf ||= requestAnimationFrame(step); };
  const home = () => go(0, 0), lim = v => Math.max(-1, Math.min(1, v));
  // A playing video stays flat so its controls are easy to hit.
  dialog.addEventListener('pointermove', e => { if (!card.querySelector('canvas')) return; const r = dialog.getBoundingClientRect(); go(lim((e.clientX - r.left) / r.width * 2 - 1), lim((e.clientY - r.top) / r.height * 2 - 1)); });
  dialog.addEventListener('pointerleave', home); dialog.addEventListener('pointercancel', home); dialog.addEventListener('close', home);
  dialog.addEventListener('pointerup', e => { if (e.pointerType !== 'mouse') home(); });
  watch(card, { childList: true }, addGlare); addGlare();
}

/* ── Button presses ───────────────────────────────────── */
function ripple(e) {
  const b = e.target.closest?.('button,summary'); if (!b || b.disabled || b.matches('.envelope,.page')) return;
  if (getComputedStyle(b).position === 'static') b.classList.add('m-rel');
  const r = b.getBoundingClientRect(), d = Math.hypot(r.width, r.height) * 2, box = document.createElement('span'), dot = make('', box);
  box.className = 'm-rip'; box.setAttribute('aria-hidden', 'true');
  dot.style.cssText = `width:${d}px;height:${d}px;left:${e.clientX - r.left - d / 2}px;top:${e.clientY - r.top - d / 2}px`;
  b.append(box); dot.animate([{ transform: 'scale(0)', opacity: .32 }, { transform: 'scale(1)', opacity: 0 }], { duration: 520, easing: 'ease-out', fill: 'both' }).onfinish = () => box.remove();
}
const BEAT = [1, .78, 1.3, .95, 1.14, 1].map(s => ({ transform: `scale(${s})` }));
function press(e) { // Capture phase: measure the button before its own handler closes the dialog.
  const b = e.target.closest?.('button'); if (!b || b.disabled) return;
  if (b.id === 'b-heart') { b.querySelector('svg')?.animate(BEAT, { duration: 480, easing: 'ease-out' }); burstFrom(b, 'heart'); }
  else if (b.matches('.who button,#h-go')) burstFrom(b, 'heart');
  else if (b.id === 'c-go' || (b.matches('#d-wish .go') && $('#wish')?.value.trim())) burstFrom(b, 'confetti');
}

export function initUiMotion({ calm = false } = {}) {
  still ||= calm; if (still || ready) return; ready = true;
  splitNames($('#w-names')); tickDigits($('#count')); tickDigits($('#w-count')); tilt($('#d-photo'));
  document.addEventListener('pointerdown', ripple, { passive: true });
  document.addEventListener('click', press, true);

  // The welcome sequence waits until the lock screen has gone.
  const welcome = $('#welcome'), body = document.body, begin = () => { if (body.classList.contains('locked')) return false; welcome?.classList.add('m-in'); return true; };
  if (!begin()) { const o = new MutationObserver(() => { if (begin()) o.disconnect(); }); o.observe(body, { attributes: true, attributeFilter: ['class'] }); }

  const places = $('#places');
  watch(places, { attributes: true, attributeFilter: ['open'] }, () => {
    if (places.open) places.querySelectorAll('li').forEach((li, i) => li.animate([{ opacity: 0, transform: 'translateX(-26px)' }, { opacity: 1, transform: 'translateX(4px)', offset: .7 }, { opacity: 1, transform: 'none' }], { duration: 320, delay: i * 45, easing: 'ease-out', fill: 'backwards' }));
  });
}
