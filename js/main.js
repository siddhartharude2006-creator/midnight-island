import * as THREE from 'three';
import { buildWorld, heightAt, onPier, PIER, textTexture } from './world.js';
import { makePerson } from './people.js';
import { makeSky } from './sky.js';
import { makeSound } from './sound.js';
import { connect } from './net.js';
import { unlock } from './lock.js';
import { makeAmbience } from './ambience.js';
import { makeMoments } from './moments.js';
import { initUiMotion } from './ui-motion.js';
import { chooseTier, makeLook } from './look.js';
import { nightEnvironment } from './real.js';

const C = await unlock(), $ = s => document.querySelector(s);
const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
const params = new URLSearchParams(location.search);
// ?midnight=20 puts midnight 20 seconds away, for testing.
const MIDNIGHT = params.has('midnight') ? Date.now() + (+params.get('midnight') || 20) * 1000 : Date.parse(C.midnight);
const YEAR = new Date(Date.parse(C.midnight) + 5.5 * 3600e3).getUTCFullYear();
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const num = (v, a, b) => Number.isFinite(v) ? clamp(v, a, b) : 0;

/* ── Photos ───────────────────────────────────────────── */
const HUES = [['#f2a65a', '#d8324c'], ['#5fb8c4', '#26307a'], ['#26307a', '#11143a'], ['#f3c98b', '#b5563f'], ['#f08fa0', '#6a3d7d'], ['#8ea2ff', '#2b3a80'], ['#ffc873', '#2b8f98'], ['#d8324c', '#3a1f57']];
function polaroid(img, caption, i, play) {
  const c = document.createElement('canvas'); c.width = 656; c.height = 800; const x = c.getContext('2d');
  x.fillStyle = '#fffaf0'; x.fillRect(0, 0, 656, 800); const X = 36, Y = 36, W = 584, H = 600;
  x.save(); x.beginPath(); x.rect(X, Y, W, H); x.clip();
  if (img) { const s = Math.max(W / img.width, H / img.height), w = img.width * s, h = img.height * s; x.drawImage(img, X + (W - w) / 2, Y + (H - h) / 2, w, h); }
  else {
    const [a, b] = HUES[i % 8], g = x.createLinearGradient(0, Y, 0, Y + H); g.addColorStop(0, b); g.addColorStop(1, a); x.fillStyle = g; x.fillRect(X, Y, W, H);
    x.fillStyle = '#fff1cf'; x.beginPath(); x.arc(170 + (i * 97) % 330, 210 + (i % 3) * 40, 58, 0, 7); x.fill();
    for (let k = 0; k < 3; k++) { x.fillStyle = `rgba(17,20,58,${.25 + k * .2})`; x.beginPath(); x.moveTo(X, Y + H); for (let q = 0; q <= 20; q++) x.lineTo(X + W * q / 20, 440 + k * 58 + Math.sin(q * .55 + i * 1.7 + k * 2) * 36); x.lineTo(X + W, Y + H); x.fill(); }
    x.fillStyle = '#11143a'; for (const s of [-1, 1]) { x.beginPath(); x.arc(328 + s * 27, 500, 21, 0, 7); x.fill(); x.beginPath(); x.roundRect(328 + s * 27 - 23, 524, 46, 120, 20); x.fill(); }
  }
  x.restore();
  if (play) { x.fillStyle = '#d8324c'; x.beginPath(); x.arc(562, 566, 40, 0, 7); x.fill(); x.fillStyle = '#fffaf0'; x.beginPath(); x.moveTo(550, 545); x.lineTo(585, 566); x.lineTo(550, 587); x.fill(); }
  x.fillStyle = '#2b2140'; x.textAlign = 'center'; let f = 46; do x.font = `700 ${f}px Kalam`; while (x.measureText(caption).width > 580 && --f > 18);
  x.fillText(caption, 328, 735); return c;
}
const loadImg = src => new Promise(ok => { if (!src) return ok(null); const i = new Image(); i.onload = () => ok(i); i.onerror = () => { console.warn('Photo not found:', src); ok(null); }; i.src = src; });

const NAMES = { one: C.one.name, two: C.two.name };
const FULL = { one: C.one.fullName || NAMES.one, two: C.two.fullName || NAMES.two };
document.title = `${NAMES.one} & ${NAMES.two} at midnight`;
{ const h = $('#w-names'), i = document.createElement('i'); i.textContent = '♥'; const line = (...x) => { const s = document.createElement('span'); s.append(...x); h.append(s, ' '); }; line(FULL.one, ' ', i); line(FULL.two); h.classList.toggle('long', Math.max(FULL.one.length, FULL.two.length) > 14); }
document.querySelectorAll('.who button').forEach(b => { const p = C[b.dataset.role], i = document.createElement('i'); i.style.setProperty('--c', p.hat || p.jacket); i.style.setProperty('--s', p.skin); b.append(i, `I’m ${p.name}`); });

await Promise.race([Promise.all(['90px "Rozha One"', '700 40px Kalam', '400 40px Kalam', '600 30px Hind'].map(f => document.fonts.load(f))), new Promise(r => setTimeout(r, 4000))]).catch(() => { });
const lane = Math.min(12, C.photos.length), list = [...C.photos.slice(0, 12), ...(C.kissPhotos || []).slice(0, 8)];
const cards = await Promise.all(list.map(async (p, i) => polaroid(await loadImg(p.file), p.caption, i, p.video)));
const extras = await Promise.all((C.skyPhotos || []).slice(0, 8).map(async (p, i) => polaroid(await loadImg(p.file), p.caption, i)));

/* ── Scene ────────────────────────────────────────────── */
const tier = chooseTier();
const renderer = new THREE.WebGLRenderer({ canvas: $('#view'), antialias: true, powerPreference: 'high-performance' });
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 1.05;
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(55, 1, .1, 900);
const sound = makeSound(), world = buildWorld(scene, cards, lane, tier), sky = makeSky(scene, world.glow, sound);
const ambience = makeAmbience(scene, { glow: world.glow, calm }), fx = makeMoments(scene, { glow: world.glow, calm });
const people = { one: makePerson(C.one, scene, tier), two: makePerson(C.two, scene, tier) };
let portrait = false;
scene.environment = nightEnvironment(renderer);
$('#view').addEventListener('webglcontextrestored', () => setTimeout(() => { scene.environment = nightEnvironment(renderer); }, 0));
// Drops to a lighter level by itself when a phone cannot keep up.
const look3 = makeLook(renderer, scene, camera, { tier, onTier(t) { world.setTier?.(t); people.one.setTier?.(t); people.two.setTier?.(t); resize(); } });
function resize() {
  const w = innerWidth, h = innerHeight; portrait = w < h; renderer.setPixelRatio(Math.min(devicePixelRatio, look3.tier.dpr)); renderer.setSize(w, h, false);
  camera.aspect = w / h; camera.fov = portrait ? 68 : 52; camera.updateProjectionMatrix();
  const s = h * renderer.getPixelRatio() / (2 * Math.tan(camera.fov * Math.PI / 360)); world.bulbU.scale.value = sky.u.scale.value = fx.u.scale.value = s; ambience.scaleUniforms.forEach(u => u.value = s); world.setPixels?.(renderer.getPixelRatio()); look3.resize(w, h);
}
addEventListener('resize', resize); resize();

// Finale: photos in a heart around the clock, and both names above it.
const collage = new THREE.Group(); collage.visible = false; scene.add(collage);
const curve = a => [16 * Math.sin(a) ** 3 * .5, 12.4 + (13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)) * .47];
{ // Space the photos evenly along the heart.
  const tex = [...world.photos.map(p => p.tex), ...extras.map(c => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })];
  const FR = Math.min(24, Math.max(16, tex.length)), size = (16 / FR) ** .35, path = [[0, ...curve(0)]]; for (let i = 1; i <= 400; i++) { const p = curve(i / 400 * 6.2832), q = path.at(-1); path.push([q[0] + Math.hypot(p[0] - q[1], p[1] - q[2]), ...p]); }
  for (let i = 0; i < FR && tex.length; i++) {
    const p = path.find(q => q[0] >= (i + .5) / FR * path.at(-1)[0]), m = new THREE.Mesh(new THREE.PlaneGeometry(1.95 * size, 2.38 * size), new THREE.MeshBasicMaterial({ map: tex[i % tex.length], side: THREE.DoubleSide }));
    m.position.set(p[1], p[2], 3.6 + (i % 2) * .12); m.rotation.z = Math.sin(i * 5) * .1; collage.add(m);
  }
}
const nt = textTexture([`${FULL.one} ♥`, FULL.two], { size: 130 }), nameSign = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: nt.tex, transparent: true, fog: false, depthWrite: false }));
{ const w = Math.min(17, 4.2 * nt.ratio); nameSign.scale.set(w, w / nt.ratio, 1); nameSign.position.set(0, 22.3, 3); collage.add(nameSign); }

/* ── State ────────────────────────────────────────────── */
let swoop = -9, role = null, other = null, net = null, entered = 0, cine = null, finale = null, finaleDone = false, route = [], stuck = 0;
const me = { x: 0, z: 0, r: Math.PI, moving: false }, you = { x: 0, z: 0, r: 0, tx: 0, tz: 0, tr: 0, moving: false, here: false };
const cam = { yaw: Math.PI, pitch: .3, p: new THREE.Vector3(), look: new THREE.Vector3(), touched: 0 };
const done = new Set(), myWishes = [];
let inks = { one: [], two: [] };
people.one.root.position.set(-.9, 0, 32); people.two.root.position.set(.9, 0, 32); people.one.root.rotation.y = people.two.root.rotation.y = Math.PI;

let toastT; const toast = (s, ms = 3400) => { const t = $('#toast'); t.textContent = s; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), ms); };
const big = (s, words) => { const b = $('#big'); b.classList.toggle('words', !!words); b.replaceChildren(); if (s) { const e = document.createElement('span'); e.textContent = s; b.append(e); } };

/* ── Name tags, bubbles, hearts ───────────────────────── */
const tags = {}, floats = [];
for (const r of ['one', 'two']) { const e = document.createElement('div'), q = document.createElement('q'), b = document.createElement('b'); e.className = 'tag'; b.textContent = NAMES[r]; q.hidden = true; e.append(q, b); $('#tags').append(e); tags[r] = { e, q, t: 0 }; e.hidden = true; }
const speak = (r, s) => { const t = tags[r]; t.q.textContent = s; t.q.hidden = false; clearTimeout(t.t); t.t = setTimeout(() => t.q.hidden = true, 5000); sound.pop(); };
const ht = textTexture('♥', { color: '#ff6f88', glow: '#ff3d63' }).tex;
function hearts(r) {
  for (let i = 0; i < 5; i++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: ht, transparent: true, depthWrite: false })); s.userData = { age: -i * .13, x: (Math.random() - .5) * 1.1, r }; s.scale.setScalar(.0001); scene.add(s); floats.push(s); }
  const p = people[r].root.position; fx.burst(p.x, p.y + 1.8, p.z, 'heart', 12);
  sound.pop();
}

/* ── Places ───────────────────────────────────────────── */
const spots = [
  ...world.photos.map((p, i) => ({ id: i < lane ? 'photos' : 'kiss', x: p.x, z: p.z, px: p.px, pz: p.pz, r: 1.7, text: list[i].video ? 'Play this memory' : 'Look at this photo', go: () => openPhoto(i) })),
  { id: 'letter', x: 54.6, z: 0, r: 2.2, text: 'Open your letter', go: openLetter },
  { id: 'wish', x: -26.6, z: 0, r: 3, text: 'Light a wish lantern', go: () => show('#d-wish') },
  { id: 'heart', x: 0, z: -31.4, r: 2.6, text: 'Draw a heart in the sky', go: openHeart },
  { id: 'clock', x: 0, z: 5.6, r: 2.6, text: 'Look at the clock', go: openClock },
];
const places = [['photos', 'Photo lane', 0, 31.5], ['clock', 'Clock tower', 0, 5.6], ['letter', 'Letter pier', 54.6, 0], ['wish', 'Wish lanterns', -26.6, 0], ...(list.length > lane ? [['kiss', 'Kiss lane', 0, -13]] : []), ['heart', 'Sky heart', 0, -31.4]];
fx.beacon(spots.map(s => s.id === 'photos' || s.id === 'kiss' ? { x: s.x, y: .05, z: s.z, size: .55, h: 1.1, color: s.id === 'kiss' ? '#ff6f88' : '#ff9468' } : { x: s.x, y: heightAt(s.x, s.z) + .05, z: s.z, size: 1.1, h: 3.4 }));
// Every poster also opens from behind.
const backs = world.photos.map((p, i) => ({ ...spots[i], x: p.bx, z: p.bz, r: 2, front: spots[i] })), reach = [...spots, ...backs];
const visited = s => fx.setBeacon(spots.indexOf(s.front || s), false);
const marks = {};
for (const [id, name, x, z] of places) {
  const li = document.createElement('li'), b = document.createElement('button'), m = document.createElement('em'); b.append(name, m); li.append(b); $('#places ul').append(li); marks[id] = m;
  b.onclick = () => { $('#places').open = false; walkTo(x, z); };
}
const mark = id => { done.add(id); marks[id].textContent = 'done'; };
function walkTo(x, z) {
  route = []; stuck = 0;
  const gate = [34.5, 0], tp = onPier(x, z), mp = me.x > PIER.x0;
  if (mp && !tp) route.push(gate); // off the pier first
  if (!mp) { // go round through the plaza so stalls and poles are not in the way
    const mr = Math.hypot(me.x, me.z), sameSpoke = Math.hypot(me.x, me.z) > 10 && (me.x * x + me.z * z) / (mr * Math.hypot(x, z) || 1) > .97;
    if (mr > 10 && !sameSpoke) { const horiz = Math.abs(me.x) > Math.abs(me.z); route.push(horiz ? [Math.sign(me.x) * 8, 0] : [0, Math.sign(me.z) * 8]); }
  } else if (!tp) route.push([8, 0]);
  if (Math.hypot(x, z) > 10) route.push(Math.abs(x) > Math.abs(z) ? [Math.sign(x) * 8, 0] : [0, Math.sign(z) * 8]);
  if (tp && !mp) route.push(gate);
  // Skip the plaza stop if we are already out on the same path.
  if (Math.hypot(x, z) > 10 && Math.hypot(me.x, me.z) > 10 && (me.x * x + me.z * z) / (Math.hypot(me.x, me.z) * Math.hypot(x, z)) > .97) route = tp && !mp ? [gate] : [];
  route.push([x, z]);
}

/* ── Panels ───────────────────────────────────────────── */
const show = s => { const d = $(s); stopStick(); keys.clear(); route = []; if (!d.open) d.showModal(); };
document.querySelectorAll('dialog').forEach(d => { d.querySelectorAll('.close').forEach(b => b.addEventListener('click', () => d.close())); d.addEventListener('click', e => { if (e.target === d) d.close(); }); });
const muted = () => $('#b-sound').getAttribute('aria-pressed') === 'true';
$('#d-photo').addEventListener('close', () => { const v = $('#d-photo video'); if (!v || $('#d-photo').open) return; v.pause(); v.removeAttribute('src'); v.load(); $('#d-photo .polaroid').replaceChildren(); sound.mute(muted()); });
function openVideo(i) {
  const f = document.createElement('figure'), v = document.createElement('video'), c = document.createElement('figcaption');
  Object.assign(v, { poster: list[i].file, loop: true, playsInline: true, controls: true, muted: muted() }); v.setAttribute('aria-label', list[i].caption); c.textContent = list[i].caption;
  f.append(v, c); $('#d-photo .polaroid').replaceChildren(f); mark('photos'); sound.mute(true); show('#d-photo');
  Promise.resolve(list[i].load ? list[i].load() : list[i].video).then(u => { if (!v.isConnected) return; v.src = u; return v.play(); }).catch(() => { });
}
function openPhoto(i) { if (list[i].video) return openVideo(i); sound.mute(muted()); $('#d-photo .polaroid').replaceChildren(cards[i]); cards[i].setAttribute('role', 'img'); cards[i].setAttribute('aria-label', list[i].caption); mark(i < lane ? 'photos' : 'kiss'); show('#d-photo'); }
function openLetter() {
  const d = $('#d-letter'); d.querySelector('.envelope').hidden = false; d.querySelector('.paper').hidden = true; d.querySelector('.envelope span').textContent = NAMES[role];
  d.querySelector('.to').textContent = `Dear ${NAMES[role]},`; d.querySelector('.body').textContent = role === 'one' ? C.letterToOne : C.letterToTwo; d.querySelector('.from').textContent = NAMES[other];
  const pages = (role === 'one' ? C.letterToOnePages : C.letterToTwoPages) || [];
  d.querySelector('.paper').classList.toggle('handwritten', pages.length > 0);
  d.querySelector('.pages').replaceChildren(...pages.map((src, i) => {
    const b = document.createElement('button'), m = document.createElement('img'); b.className = 'page'; m.src = src; m.alt = `Handwritten letter from ${NAMES[other]}, page ${i + 1}`; b.setAttribute('aria-label', `Page ${i + 1}. Tap to zoom`); b.append(m);
    // Tap to zoom in where you touched, tap again to fit.
    b.onclick = e => { const r = b.getBoundingClientRect(), x = (e.clientX - r.left) / r.width || 0, y = (e.clientY - r.top) / r.height || 0; if (b.classList.toggle('zoom')) { b.scrollLeft = x * b.scrollWidth - b.clientWidth / 2; b.scrollTop = y * b.scrollHeight - b.clientHeight / 2; } };
    return b;
  }));
  show('#d-letter');
}
$('#d-letter .envelope').onclick = e => { e.currentTarget.hidden = true; $('#d-letter .paper').hidden = false; $('#d-letter .paper .close').focus({ preventScroll: true }); mark('letter'); sound.pop(); };

$('#d-wish form').onsubmit = () => {
  const s = $('#wish').value.trim().slice(0, 48); $('#wish').value = ''; if (!s) return; myWishes.push(s); net?.send({ t: 'wish', s }); mark('wish');
  const g = sky.wish(s); cine = { until: now() + (calm ? 3 : 7), at: new THREE.Vector3(-17.5, 2, 6.5), look: () => g.position };
};
const say = s => { s = s.trim().slice(0, 80); if (!s) return; speak(role, s); net.send({ t: 'say', s }); $('#say').value = ''; };
$('#d-say form').onsubmit = () => say($('#say').value);
document.querySelectorAll('.quick button').forEach(b => b.onclick = () => { $('#d-say').close(); say(b.textContent); });
$('#b-say').onclick = () => show('#d-say');
$('#b-heart').onclick = () => { hearts(role); net.send({ t: 'heart' }); };
// Moves: both people see them.
function emote(r, k) {
  people[r].emote(k); sound.pop();
  const p = people[r].root.position;
  if (k === 'dance') { fx.burst(p.x, p.y + 1.6, p.z, 'confetti'); fx.ripple(p.x, p.y, p.z, '#ff6f88'); }
  if (k === 'spin') fx.burst(p.x, p.y + 1.1, p.z, 'petal');
  if (k === 'wave') fx.burst(p.x, p.y + 1.9, p.z, 'sparkle', 14);
  if (k === 'jump') setTimeout(() => fx.ripple(p.x, p.y, p.z), 760);
  if (k === 'hug' && you.here && Math.hypot(me.x - you.x, me.z - you.z) < 2.2) { me.r = Math.atan2(you.x - me.x, you.z - me.z); people[r === role ? other : role].emote('hug'); hearts(role); hearts(other); fx.burst((me.x + you.x) / 2, p.y + 1.7, (me.z + you.z) / 2, 'heart', 26); fx.ripple((me.x + you.x) / 2, p.y, (me.z + you.z) / 2, '#ff6f88'); }
}
document.querySelectorAll('#moves [data-move]').forEach(b => b.onclick = () => { $('#moves').open = false; route = []; emote(role, b.dataset.move); net.send({ t: 'emote', k: b.dataset.move }); });
$('#b-sound').onclick = e => { const m = e.currentTarget.getAttribute('aria-pressed') !== 'true'; e.currentTarget.setAttribute('aria-pressed', m); e.currentTarget.setAttribute('aria-label', m ? 'Turn sound on' : 'Turn sound off'); sound.mute(m); };

function openClock() {
  const after = Date.now() >= MIDNIGHT; mark('clock');
  $('#c-title').textContent = after ? `It’s ${YEAR}` : 'Midnight is coming';
  $('#c-text').textContent = after ? 'Set off the fireworks again for both of you.' : `At 12:00 India time the sky opens for both of you. You can watch a preview now. ${NAMES[other]} won’t see it.`;
  $('#c-go').textContent = after ? 'Light up midnight' : 'Preview midnight'; show('#d-clock');
}
$('#c-go').onclick = () => { $('#d-clock').close(); if (Date.now() >= MIDNIGHT) net.send({ t: 'finale' }); startFinale(); };

/* ── Drawing together ─────────────────────────────────── */
const pad = $('#pad'), px = pad.getContext('2d'); let line = null, unsent = [], invited = 0;
function paint() {
  px.fillStyle = '#141a55'; px.fillRect(0, 0, 800, 600);
  px.fillStyle = '#ffffff55'; for (let i = 0; i < 50; i++) px.fillRect(i * 173 % 800, i * 97 % 600, 2.5, 2.5);
  px.setLineDash([4, 16]); px.lineCap = px.lineJoin = 'round'; px.lineWidth = 4; px.strokeStyle = '#ffffff50'; px.beginPath();
  for (let i = 0; i <= 80; i++) { const a = i / 80 * 6.2832; px.lineTo(400 + 16 * Math.sin(a) ** 3 * 15, 290 - (13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)) * 15); } px.stroke(); px.setLineDash([]);
  for (const r of ['one', 'two']) for (const s of inks[r]) { px.strokeStyle = r === 'one' ? '#ffc873' : '#ff7d94'; px.shadowColor = px.strokeStyle; px.shadowBlur = 16; px.lineWidth = 9; px.beginPath(); s.forEach(p => px.lineTo(p[0] * 800, p[1] * 600)); px.stroke(); px.shadowBlur = 0; }
  $('#h-go').disabled = [...inks.one, ...inks.two].reduce((n, s) => n + s.length, 0) < 10;
}
function openHeart() {
  $('#h-hint').textContent = you.here ? `You take the ${role === 'one' ? 'left' : 'right'} half, ${NAMES[other]} takes the ${role === 'one' ? 'right' : 'left'}. You’ll see each other’s lines.` : 'Trace the dots, or draw your own.';
  paint(); show('#d-heart'); net.send({ t: 'draw' });
}
const at = e => { const b = pad.getBoundingClientRect(); return [+clamp((e.clientX - b.left) / b.width, 0, 1).toFixed(4), +clamp((e.clientY - b.top) / b.height, 0, 1).toFixed(4)]; };
const flushInk = () => { if (unsent.length) { net.send({ t: 'ink', i: inks[role].length - 1, p: unsent }); unsent = []; } };
pad.onpointerdown = e => { pad.setPointerCapture(e.pointerId); line = [at(e)]; inks[role].push(line); unsent = [line[0]]; };
pad.onpointermove = e => { if (!line) return; const p = at(e), l = line.at(-1); if (Math.hypot(p[0] - l[0], p[1] - l[1]) < .006 || line.length > 1500) return; line.push(p); unsent.push(p); paint(); };
pad.onpointerup = pad.onpointercancel = () => { flushInk(); line = null; };
setInterval(() => line && flushInk(), 80);
const wipe = () => { inks = { one: [], two: [] }; line = null; unsent = []; paint(); };
$('#h-clear').onclick = () => { wipe(); net.send({ t: 'clear' }); };
$('#h-go').onclick = () => { flushInk(); net.send({ t: 'launch' }); launch(); };
function launch() {
  const s = [...inks.one, ...inks.two]; if (!s.length) return; if ($('#d-heart').open) $('#d-heart').close(); wipe(); mark('heart');
  if (finale) return; cine = { until: now() + 9, at: new THREE.Vector3(0, 2.7, -25), look: () => new THREE.Vector3(0, portrait ? 17 : 19, -85) }; sky.skyDrawing(s);
}

/* ── Midnight ─────────────────────────────────────────── */
function startFinale() {
  if (finale) return; document.querySelectorAll('dialog[open]').forEach(d => d.close()); cine = null; route = [];
  finale = { t: now(), shot: 0, party: .4 }; collage.visible = true; sky.many(true); ambience.setFinale(true); $('#hud').hidden = true; $('#skip').hidden = false; big(`Happy New Year ${YEAR}`, true); setTimeout(() => finale && big(''), 5200);
  me.x = role === 'one' ? -.55 : .55; me.z = 9.5; me.r = Math.PI; cam.yaw = Math.PI; for (let i = 0; i < (sound.song('midnight', 1.2) ? 1 : 6); i++) sound.bell(i * 1.3);
  const spoken = finale; setTimeout(() => { if (finale === spoken) sound.voice(); }, 6500);
}
function endFinale() { finale = null; sound.hush(); big(''); collage.visible = false; ambience.setFinale(false); sky.many(Date.now() > MIDNIGHT); $('#hud').hidden = false; $('#skip').hidden = true; }
$('#skip').onclick = endFinale;
const pad2 = n => String(n).padStart(2, '0');
let lastTen = 0;
function tick() {
  const left = Math.ceil((MIDNIGHT - Date.now()) / 1000), d = Math.floor(left / 86400);
  const hms = `${pad2(Math.floor(left / 3600) % 24)}:${pad2(Math.floor(left / 60) % 60)}:${pad2(left % 60)}`;
  const txt = left > 0 ? (d ? `${d}d ${hms}` : hms) : `It’s ${YEAR}`;
  $('#count').textContent = txt; $('#w-count').textContent = left > 0 ? `${txt} to ${YEAR}` : `It’s ${YEAR}. Come in anyway.`;
  world.clock(Date.now(), left > 0 ? `until ${YEAR}` : 'Happy New Year', left > 0 ? txt : String(YEAR));
  if (!entered) return;
  if (left > 0 && left <= 10) { if (finale) endFinale(); if (lastTen !== left) { lastTen = left; document.querySelectorAll('dialog[open]').forEach(x => x.close()); big(left); sound.pop(); } }
  if (left <= 0 && !finaleDone) { finaleDone = true; if (entered < MIDNIGHT) startFinale(); }
}
setInterval(tick, 200);

/* ── Entering, and the other phone ────────────────────── */
function status() { const s = $('#status'); s.classList.toggle('on', you.here); s.textContent = you.here ? `${NAMES[other]} is here` : `Waiting for ${NAMES[other]}`; }
const hello = () => { net.send({ t: 'hi', w: myWishes.slice(-6) }); sendPos(true); };
const greeted = new Set();
function gotWish(s) { if (typeof s !== 'string' || greeted.size > 60) return false; s = s.slice(0, 48); if (!s || greeted.has(s)) return false; greeted.add(s); sky.wish(s); return s; }
const handlers = {
  pos(m) { you.tx = num(m.x, -60, 60); you.tz = num(m.z, -60, 60); you.tr = num(m.r, -99, 99); you.moving = !!m.m; if (!you.placed) { you.placed = true; you.x = you.tx; you.z = you.tz; you.r = you.tr; } },
  hi(m) { if (Array.isArray(m.w)) m.w.slice(0, 6).forEach(gotWish); },
  heart() { hearts(other); },
  emote(m) { if (['wave', 'jump', 'spin', 'dance', 'hug'].includes(m.k)) emote(other, m.k); },
  say(m) { if (typeof m.s === 'string') speak(other, m.s.slice(0, 80)); },
  wish(m) { const s = gotWish(m.s); if (s) toast(`${NAMES[other]} let go of a wish: “${s}”`, 5000); },
  draw() { if (!$('#d-heart').open && now() - invited > 15) { invited = now(); toast(`${NAMES[other]} is drawing a heart. Meet at Sky heart.`, 5000); } else if ($('#d-heart').open) openHint(); },
  ink(m) { const i = m.i | 0; if (i < 0 || i > 60 || !Array.isArray(m.p)) return; const s = inks[other][i] ??= []; for (const p of m.p.slice(0, 200)) if (Array.isArray(p) && s.length < 1500) s.push([num(p[0], 0, 1), num(p[1], 0, 1)]); for (let k = 0; k < i; k++) inks[other][k] ??= []; paint(); },
  clear: wipe, launch, finale: startFinale,
};
const openHint = () => $('#h-hint').textContent = `${NAMES[other]} is drawing with you.`;
function enter(r) {
  role = r; other = r === 'one' ? 'two' : 'one'; swoop = T; entered = Date.now(); finaleDone = entered >= MIDNIGHT; sound.start();
  const S = C.sounds || {}, mine = { walking: S.walking, midnight: S.midnight, voice: r === 'one' ? S.voiceToOne : S.voiceToTwo }, names = Object.keys(mine).filter(k => mine[k]);
  sound.prepare(names); sound.onEnd('midnight', () => sound.song('walking', 3) || sound.song(''));
  // Midnight first when it is close; otherwise the walking song.
  (async () => { if (MIDNIGHT - Date.now() < 9e5) names.reverse(); for (const k of names) for (let i = 0; i < 4; i++) try { sound.load(k, C.loadSound ? await C.loadSound(mine[k]) : mine[k]); if (k === 'walking' && !finale) sound.song('walking', 4); break; } catch { await new Promise(ok => setTimeout(ok, 3000)); } })();
  me.x = r === 'one' ? -.9 : .9; me.z = 33.6; you.x = you.tx = -me.x; you.z = you.tz = 33.6;
  const w = $('#welcome'); w.classList.add('gone'); setTimeout(() => w.hidden = true, 800); $('#hud').hidden = false; tags[role].e.hidden = false; sky.many(finaleDone); status();
  net = connect({
    room: C.room, role,
    onOpen() { you.here = true; setTimeout(() => { fx.ripple(you.x, heightAt(you.x, you.z), you.z, '#ff6f88'); fx.burst(you.x, 1.4, you.z, 'petal', 34); }, 500); you.placed = false; status(); hello(); toast(`${NAMES[other]} is here`); sound.pop(); },
    onClose() { you.here = false; status(); toast(`${NAMES[other]} stepped away. Reconnecting…`); },
    onMessage(m) { if (Object.hasOwn(handlers, m.t)) handlers[m.t](m); },
    onTaken() { toast(`Someone is already here as ${NAMES[role]}. Close the other tab, or reload and choose ${NAMES[other]}.`, 9000); },
  });
  setTimeout(() => toast(matchMedia('(pointer:coarse)').matches ? 'Use your left thumb to walk. Drag anywhere to look around.' : 'Walk with the arrow keys or WASD. Drag to look around.', 5000), 900);
}
document.querySelectorAll('.who button').forEach(b => b.onclick = () => { if (!role) enter(b.dataset.role); });
let sent = '', sentAt = 0;
function sendPos(force) { const m = { t: 'pos', x: +me.x.toFixed(2), z: +me.z.toFixed(2), r: +me.r.toFixed(2), m: me.moving }, s = JSON.stringify(m); if (force || s !== sent || Date.now() - sentAt > 2000) { net.send(m); sent = s; sentAt = Date.now(); } }
setInterval(() => net?.open && sendPos(), 90);

/* ── Controls ─────────────────────────────────────────── */
const keys = new Set(), stick = { x: 0, y: 0, id: null }, el = $('#stick'), knob = $('#stick i');
const typing = () => document.querySelector('dialog[open]') || !entered;
const MOVE = { arrowup: [0, 1], w: [0, 1], arrowdown: [0, -1], s: [0, -1], arrowleft: [-1, 0], a: [-1, 0], arrowright: [1, 0], d: [1, 0] };
addEventListener('keydown', e => { if (typing()) return; const k = e.key.toLowerCase(); if (MOVE[k]) { keys.add(k); e.preventDefault(); } else if (k === 'e' && !$('#act').hidden) $('#act').click(); else if (k === 'escape' && finale) endFinale(); });
addEventListener('keyup', e => keys.delete(e.key.toLowerCase())); addEventListener('blur', () => { keys.clear(); stopStick(); });
function stopStick() { stick.x = stick.y = 0; stick.id = null; knob.style.transform = ''; }
const moveStick = e => { if (e.pointerId !== stick.id) return; const b = el.getBoundingClientRect(); let x = (e.clientX - b.left - b.width / 2) / 46, y = (e.clientY - b.top - b.height / 2) / 46; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } stick.x = x; stick.y = -y; knob.style.transform = `translate(${x * 40}px,${y * 40}px)`; };
el.onpointerdown = e => { stick.id = e.pointerId; el.setPointerCapture(e.pointerId); moveStick(e); }; el.onpointermove = moveStick; el.onpointerup = el.onpointercancel = stopStick;
const view = $('#view'); let drag = null;
view.onpointerdown = e => { $('#places').open = $('#moves').open = false; drag = { id: e.pointerId, x: e.clientX, y: e.clientY }; view.setPointerCapture(e.pointerId); };
view.onpointermove = e => { if (drag?.id !== e.pointerId) return; cam.yaw -= (e.clientX - drag.x) * .006; cam.pitch = clamp(cam.pitch + (e.clientY - drag.y) * .004, -.12, .95); drag.x = e.clientX; drag.y = e.clientY; cam.touched = now(); };
view.onpointerup = view.onpointercancel = () => drag = null;
let spot = null; $('#act').onclick = () => { if (!spot) return; visited(spot); fx.burst(me.x, heightAt(me.x, me.z) + 1.2, me.z, 'sparkle', 18); spot.go(); };

/* ── Loop ─────────────────────────────────────────────── */
const clock = new THREE.Clock(); let T = 0; function now() { return T; }
const turn = (a, b, k) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k;
const allowed = (x, z) => Math.hypot(x, z) < 40 || (x > 35 && x < PIER.x1 - .5 && Math.abs(z) < PIER.half - .2);
function walk(dt) {
  let ix = stick.x, iy = stick.y; for (const k of keys) { ix += MOVE[k][0]; iy += MOVE[k][1]; }
  let l = Math.hypot(ix, iy), dx = 0, dz = 0, auto = false;
  if (l > .12) { route = []; if (l > 1) { ix /= l; iy /= l; } const fx = Math.sin(cam.yaw), fz = Math.cos(cam.yaw); dx = fx * iy - fz * ix; dz = fz * iy + fx * ix; }
  else if (route.length) { const [tx, tz] = route[0], ax = tx - me.x, az = tz - me.z, d = Math.hypot(ax, az); if (d < (route.length > 1 ? 1.4 : .25)) route.shift(); else { dx = ax / d; dz = az / d; auto = true; } }
  me.moving = !!(dx || dz); if (!me.moving) return;
  const sp = 5.4 * dt, ox = me.x, oz = me.z; let nx = me.x + dx * sp, nz = me.z + dz * sp;
  for (const b of world.blocks) { const bx = nx - b.x, bz = nz - b.z, d = Math.hypot(bx, bz) || .01, R = b.r + .32; if (d < R) { nx = b.x + bx / d * R; nz = b.z + bz / d * R; if (auto) { const s = Math.sign(dx * -bz + dz * bx) || 1; nx += -bz / d * s * sp; nz += bx / d * s * sp; } } }
  if (allowed(nx, nz)) { me.x = nx; me.z = nz; } else if (allowed(nx, me.z)) me.x = nx; else if (allowed(me.x, nz)) me.z = nz;
  if (auto) { stuck = Math.hypot(me.x - ox, me.z - oz) < sp * .3 ? stuck + dt : 0; if (stuck > .8) route = []; }
  me.r = turn(me.r, Math.atan2(dx, dz), Math.min(1, dt * 12));
  if (T - cam.touched > 1.2 && !drag) { const away = Math.cos(me.r - cam.yaw); if (away > -.6 || auto) cam.yaw = turn(cam.yaw, me.r, Math.min(1, dt * (auto ? 2.4 : 1.1))); }
}
const goal = new THREE.Vector3(), look = new THREE.Vector3(), v = new THREE.Vector3();
function frame() {
  const raw = Math.min(20, clock.getDelta()), dt = Math.min(.1, raw); T += raw; const t = T;
  if (!entered) {
    const a = calm ? .5 : .35 + Math.sin(t * .07) * .55, R = portrait ? 34 : 27; goal.set(Math.sin(a) * R, 6.5, Math.cos(a) * R); look.set(0, portrait ? 5 : 6.5, 0); if (portrait) look.y = 2.5; else look.set(-Math.cos(a) * 9, 6.5, Math.sin(a) * 9);
    cam.p.copy(goal); cam.look.copy(look); people.one.animate(dt, t, false, 0); people.two.animate(dt, t, false, 0);
  } else {
    if (!finale && !cine) walk(dt); else me.moving = false;
    const k = Math.min(1, dt * 9); you.x += (you.tx - you.x) * k; you.z += (you.tz - you.z) * k; you.r = turn(you.r, you.tr, k);
    const near = you.here && Math.hypot(me.x - you.x, me.z - you.z) < 1.7;
    const side = (a, b) => near ? ((b.x - a.x) * Math.cos(a.r) - (b.z - a.z) * Math.sin(a.r) > 0 ? 1 : -1) : 0;
    const P = people[role], Q = people[other]; Q.root.visible = you.here;
    P.root.position.set(me.x, heightAt(me.x, me.z) + .04, me.z); P.root.rotation.y = me.r; P.animate(dt, t, me.moving, side(me, you));
    Q.root.position.set(you.x, heightAt(you.x, you.z) + .04, you.z); Q.root.rotation.y = you.r; Q.animate(dt, t + 1.7, you.moving, side(you, me));

    // Footsteps, the glow when they stand close, and a ribbon of hearts when they are apart.
    for (const [o, r] of [[me, role], [you, other]]) if (o.moving && (r === role || you.here) && t > (o.foot || 0)) { o.foot = t + .27; const q = people[r].root.position; fx.step(q.x, q.y, q.z); }
    if (you.here) {
      const d = Math.hypot(me.x - you.x, me.z - you.z), my = P.root.position.y, yy = Q.root.position.y;
      if (d < 2.6) fx.aura((me.x + you.x) / 2, (my + yy) / 2, (me.z + you.z) / 2, 1 - Math.max(0, d - 1.4) / 1.2);
      fx.link(me.x, my, me.z, you.x, yy, you.z, d > 6 && !finale && !cine);
    }
    if (cine && t > cine.until) { cine = null; }
    if (finale) {
      const a = t - finale.t; if (a > 46) endFinale();
      else {
        const s = calm ? 0 : Math.sin(a * .13) * .13, R = portrait ? 37 : 31; goal.set(Math.sin(s) * R, 3.6 + a * .05, Math.cos(s) * R); look.set(0, portrait ? 13.5 : 11.8, 0);
        collage.children.forEach((m, i) => { if (m === nameSign) { m.material.opacity = clamp((a - 8.5) / 2, 0, 1); return; } m.scale.setScalar(Math.max(.001, 1 - Math.pow(1 - clamp((a - 5.2 - i * .16) / .8, 0, 1), 3))); });
        if (a > finale.party) { finale.party = a + 4.5; fx.burst(me.x, .4, me.z - 1, a % 9 < 4.5 ? 'confetti' : 'heart', a < 1 ? 160 : 60); }
        if (a > finale.shot) { finale.shot = a + (a < 8 || a > 34 ? .5 : .95); sky.burst({ x: (Math.random() - .5) * (portrait ? 42 : 72), y: 19 + Math.random() * 17, z: -22 - Math.random() * 26 }, Math.random() < .3 ? 'heart' : 'ball', undefined, 7 + Math.random() * 5); }
      }
    } else if (cine) { goal.copy(cine.at); look.copy(cine.look()); }
    else {
      const d = portrait ? 7.2 : 6.6, cp = Math.cos(cam.pitch), y = heightAt(me.x, me.z); goal.set(me.x - Math.sin(cam.yaw) * d * cp, y + 1.5 + Math.sin(cam.pitch) * d, me.z - Math.cos(cam.yaw) * d * cp);
      const r = Math.hypot(goal.x, goal.z); if (r < 3.4 && goal.y < 14) { goal.x *= 3.4 / (r || 1); goal.z *= 3.4 / (r || 1); } goal.y = Math.max(goal.y, .5); look.set(me.x, y + 1.75, me.z);
    }
    // Swoop down from the sky on the way in, then follow closely.
    const since = t - swoop, follow = since < 3 && !calm ? 1.2 + (since / 3) ** 2 * 7.8 : 9, e = 1 - Math.exp(-raw * (finale || cine ? 1.9 : follow)); cam.p.lerp(goal, e); cam.look.lerp(look, e);

    world.signs[2].visible = !cine;
    let best = null, bd = 1e9; if (!finale && !cine) for (const s of reach) {
      const d = Math.hypot(me.x - s.x, me.z - s.z); if (d >= s.r) continue;
      // Between two posters, choose the one being looked at.
      const w = d + (s.px !== undefined && (s.px - me.x) * Math.sin(cam.yaw) + (s.pz - me.z) * Math.cos(cam.yaw) < 0 ? 3 : 0); if (w < bd) { best = s; bd = w; }
    }
    if (best !== spot) { spot = best; $('#act').hidden = !spot; if (spot) $('#act').textContent = spot.text; }
  }
  camera.position.copy(cam.p); camera.lookAt(cam.look);
  for (const r of ['one', 'two']) { const g = tags[r], vis = entered && !finale && (r === role || you.here); g.e.hidden = !vis; if (!vis) continue; v.copy(people[r].root.position); v.y += 2.12; v.project(camera); g.e.hidden = v.z > 1 || Math.abs(v.x) > 1.2; g.e.style.transform = `translate(${(v.x + 1) / 2 * innerWidth}px,${(1 - v.y) / 2 * innerHeight}px) translate(-50%,-100%)`; }
  for (let i = floats.length; i--;) { const s = floats[i], d = s.userData; d.age += dt; const p = people[d.r].root.position; if (d.age > 2.2) { scene.remove(s); s.material.dispose(); floats.splice(i, 1); continue; } if (d.age > 0) { s.position.set(p.x + d.x + Math.sin(d.age * 4 + d.x * 9) * .12, p.y + 1.9 + d.age * 1.1, p.z); s.scale.setScalar(.75 * Math.min(1, d.age * 5)); s.material.opacity = 1 - Math.max(0, d.age - 1.2); } }
  // Photos lift towards whoever is near.
  if (entered) for (const p of world.photos) for (const f of p.faces) {
    const dx = me.x - p.px, dz = me.z - p.pz, d = Math.hypot(dx, dz), want = d < 3.4 && dx * f.nx + dz * f.nz > 0 ? 1 - Math.max(0, d - 1.8) / 1.6 : 0; if (!want && f.lift < .002) continue;
    f.lift += (want - f.lift) * Math.min(1, dt * 7); const l = f.lift, bob = calm ? 0 : Math.sin(t * 2.3 + p.px) * .035 * l;
    f.mesh.position.set(f.home.x + f.nx * .34 * l, f.home.y + .1 * l + bob, f.home.z + f.nz * .34 * l); f.mesh.scale.setScalar(1 + .13 * l); f.mesh.rotation.z = calm ? 0 : Math.sin(t * 1.7 + p.pz) * .022 * l;
  }
  world.update(t, entered ? me : { x: 0, z: 14 }); sky.update(t, dt); ambience.update(t, dt, entered ? me : { x: 0, z: 99 }); fx.update(t, dt); look3.render(raw);
}
tick(); initUiMotion({ calm }); renderer.setAnimationLoop(frame);
if (params.has('debug')) window.island = { me, you, walkTo, cam, spots, renderer, startFinale, frame, fx, backs, sound, scene, camera, look: look3, people };
