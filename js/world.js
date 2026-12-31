import * as THREE from 'three';
import { MOON, SURF, time, surface, makeSkyDome, makeStars, makeSea, frond, trunk, bush, rock, makeGrass } from './real.js';

const V = THREE.Vector3, TAU = Math.PI * 2;
// Two random streams: the first decides where trees and bushes stand (never change how it is used), the second only adds variation.
let seed = 7, seed2 = 99;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const range = (a, b) => a + rnd() * (b - a);
const vis = () => ((seed2 = (seed2 * 16807) % 2147483647) / 2147483647);
const vary = (a, b) => a + vis() * (b - a);

// Which material a colour stands for, unless a piece says otherwise.
const LOOK = {};
for (const [id, list] of Object.entries({
  stone: '#8f8a82 #9c958a #857f78 #a59c8e #3a332c #8d8579 #a39a8b #777a80 #64676e #8a7f70 #6f3a36 #39696c',
  plaster: '#cdbfa4 #d6cab2', wood: '#6b4630 #7c543a #5a3926 #8a6243 #75503a #9a7350 #4a2f22', leaf: '#2c5a30 #35663a #3f6f38 #4a7a3c #1c3a20',
  bark: '#7a6350', cloth: '#9c2f3c #2e6f76 #b9772f #3f4a86 #e2d7c2 #b8a27c', roof: '#8a4634',
})) for (const c of list.split(' ')) LOOK[c] = SURF[id];

const box = (x, y, z) => new THREE.BoxGeometry(x, y, z);
const cyl = (a, b, h, n = 8, rows = 1, open = false) => new THREE.CylinderGeometry(a, b, h, n, rows, open);
const ball = (r, w = 10, h = 8) => new THREE.SphereGeometry(r, w, h);
const lathe = (pts, n = 72) => new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(...p)), n);
const flat = g => { const f = g.index ? g.toNonIndexed() : g; f.computeVertexNormals(); return f; };

// Collects coloured pieces and merges them into a few meshes, one per area, so whatever is out of view is skipped.
class Kit {
  parts = [];
  base = new THREE.Matrix4();
  at(x = 0, y = 0, z = 0, ry = 0, s = 1) {
    this.base.compose(new V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), new V(s, s, s));
    return this;
  }
  add(geo, color, p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1], surf = LOOK[color] ?? SURF.paint) {
    const m = new THREE.Matrix4().compose(new V(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...r)), new V(...s)).premultiply(this.base);
    if (surf === SURF.wood) { // the grain follows the longest side
      geo.computeBoundingBox(); const d = geo.boundingBox.getSize(new V()).multiply(new V(...s)), v = d.x >= d.y && d.x >= d.z ? new V(1, 0, 0) : d.y >= d.z ? new V(0, 1, 0) : new V(0, 0, 1);
      v.transformDirection(m); const a = [v.x, v.y, v.z].map(Math.abs); surf += .1 * a.indexOf(Math.max(...a));
    }
    this.parts.push({ g: geo, m, c: new THREE.Color(color), surf });
    return this;
  }
  group(material, { cast = true, cell = 28 } = {}) {
    const cells = new Map(), out = new THREE.Group(), v = new V(), nm = new THREE.Matrix3();
    for (const p of this.parts) { p.g.computeBoundingBox(); p.g.boundingBox.getCenter(v).applyMatrix4(p.m); const k = Math.round(v.x / cell) + ',' + Math.round(v.z / cell); cells.has(k) ? cells.get(k).push(p) : cells.set(k, [p]); }
    for (const parts of cells.values()) {
      let nv = 0, ni = 0; for (const { g } of parts) { nv += g.attributes.position.count; ni += g.index ? g.index.count : g.attributes.position.count; }
      const P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), C = new Float32Array(nv * 3), S = new Float32Array(nv), I = new Uint32Array(ni); let o = 0, q = 0;
      for (const { g, m, c, surf } of parts) {
        const a = g.attributes.position, b = g.attributes.normal, e = m.elements, n = a.count; nm.getNormalMatrix(m);
        for (let i = 0; i < n; i++) {
          const x = a.getX(i), y = a.getY(i), z = a.getZ(i), k = (o + i) * 3;
          P[k] = e[0] * x + e[4] * y + e[8] * z + e[12]; P[k + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; P[k + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
          v.set(b.getX(i), b.getY(i), b.getZ(i)).applyMatrix3(nm).normalize(); N[k] = v.x; N[k + 1] = v.y; N[k + 2] = v.z;
          C[k] = c.r; C[k + 1] = c.g; C[k + 2] = c.b; S[o + i] = surf;
        }
        if (g.index) { const t = g.index.array; for (let i = 0; i < t.length; i++) I[q++] = t[i] + o; } else for (let i = 0; i < n; i++) I[q++] = o + i;
        o += n;
      }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setAttribute('color', new THREE.BufferAttribute(C, 3)); g.setAttribute('surf', new THREE.BufferAttribute(S, 1)); g.setIndex(new THREE.BufferAttribute(I, 1));
      const mesh = new THREE.Mesh(g, material); mesh.castShadow = cast; mesh.receiveShadow = true; out.add(mesh);
    }
    this.parts = []; return out;
  }
}

// A paving stone from four corners [x, z], with worn edges.
function slab(c, top) {
  const mx = (c[0][0] + c[1][0] + c[2][0] + c[3][0]) / 4, mz = (c[0][1] + c[1][1] + c[2][1] + c[3][1]) / 4, p = [];
  const ring = (k, y, j = 0) => c.map(([x, z]) => { const dx = mx - x, dz = mz - z, l = Math.hypot(dx, dz); return [x + dx / l * k, y + (j ? vary(-j, j) : 0), z + dz / l * k]; });
  const b = ring(0, 0), t = ring(.045, top, .004);
  for (const [l, u] of [[b, t]]) for (let i = 0; i < 4; i++) { const k = (i + 1) % 4; p.push(...l[i], ...l[k], ...u[k], ...l[i], ...u[k], ...u[i]); }
  p.push(...t[0], ...t[1], ...t[2], ...t[0], ...t[2], ...t[3]);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.computeVertexNormals(); return g;
}
const arch = (w, h, grow = 0) => { const s = new THREE.Shape(), a = w / 2 + grow; s.moveTo(-a, -grow); s.lineTo(a, -grow); s.lineTo(a, h - w / 2); s.absarc(0, h - w / 2, a, 0, Math.PI, false); s.lineTo(-a, -grow); return s; };
const bent = (g, fn) => { const a = g.attributes.position; for (let i = 0; i < a.count; i++) a.setXYZ(i, ...fn(a.getX(i), a.getY(i), a.getZ(i))); g.computeVertexNormals(); return g; };

export function radial(size = 64, stops = [[0, 'rgba(255,255,255,1)'], [.18, 'rgba(255,255,255,.75)'], [.45, 'rgba(255,255,255,.16)'], [1, 'rgba(255,255,255,0)']]) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const x = c.getContext('2d'), g = x.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  stops.forEach(s => g.addColorStop(...s)); x.fillStyle = g; x.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(c);
}

export function textTexture(text, { font = '"Rozha One"', size = 90, color = '#fbf3e2', glow = '#ffb84d' } = {}) {
  const c = document.createElement('canvas'), x = c.getContext('2d');
  x.font = `${size}px ${font}`;
  const lines = [].concat(text), step = size * 1.15;
  c.width = Math.ceil(Math.max(...lines.map(l => x.measureText(l).width))) + 80; c.height = size * 1.9 + step * (lines.length - 1);
  x.font = `${size}px ${font}`; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.shadowColor = glow; x.shadowBlur = 26; x.fillStyle = color;
  for (let k = 0; k < 2; k++) lines.forEach((l, i) => x.fillText(l, c.width / 2, c.height / 2 + (i - (lines.length - 1) / 2) * step));
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return { tex: t, ratio: c.width / c.height };
}
export function label(text, height, opts) {
  const { tex, ratio } = textTexture(text, opts);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, fog: false }));
  s.scale.set(height * ratio, height, 1);
  return s;
}

export const PIER = { x0: 36, x1: 57, half: 1.7 };
export const onPier = (x, z) => x > PIER.x0 && x < PIER.x1 && Math.abs(z) < PIER.half;
export function heightAt(x, z) {
  if (onPier(x, z)) return Math.min(.35, (x - PIER.x0) * .3);
  const r = Math.hypot(x, z);
  return r < 36 ? 0 : -(r - 36) * .1;
}

export function buildWorld(scene, photoCanvases, lane, tier = { name: 'mid', rich: true, grass: 7000, shadow: 1024 }) {
  seed = 7; seed2 = 99;
  const kit = new Kit(), small = new Kit(), lit = new Kit(), bulbs = [], pools = [], shades = [], wires = [], blocks = [];
  const Q = { high: 1, mid: .7, light: .45 }[tier.name] ?? .7, seg = (n, min = 6) => Math.max(min, Math.round(n * Q));
  const block = (x, z, r) => blocks.push({ x, z, r });
  const bulb = (x, y, z, c = '#ffd28a', s = 1, solid = true) => bulbs.push([x, y, z, new THREE.Color(c), s, solid]);
  const pool = (x, z, r, c = '#ffc58c', k = 1) => pools.push([x, z, r, new THREE.Color(c).multiplyScalar(k)]);
  const shade = (x, z, rx, rz = rx, ry = 0, k = .7) => shades.push([x, z, rx, rz, ry, k]);

  // Moonlight, a faint fill so faces stay readable, and the lamps.
  scene.fog = new THREE.Fog('#141a2c', 60, 270);
  scene.add(new THREE.HemisphereLight('#8ea3cc', '#4a4238', 1.05));
  const key = new THREE.DirectionalLight('#c3d3f5', 1.9);
  key.castShadow = true; key.shadow.mapSize.set(tier.shadow, tier.shadow); key.shadow.bias = -.0012; key.shadow.normalBias = .035; key.shadow.radius = 2.5;
  Object.assign(key.shadow.camera, { left: -17, right: 17, top: 17, bottom: -17, near: 1, far: 100 });
  const toMoon = new V(MOON.x, .62, MOON.z).normalize().multiplyScalar(46);
  const fill = new THREE.DirectionalLight('#ffdcb8', .75); fill.position.set(10, 14, 30);
  scene.add(key, key.target, fill);
  const lamps = [[0, 6.4, 9, 40], [0, 5, 24, 34], [-26, 4.6, 2, 40], [53, 4, 0, 24]];
  if (tier.name === 'high') lamps.push([-12.2, 2.5, 11.3, 14], [12.2, 2.5, 11.3, 14], [0, 4, -20, 26]);
  for (const [x, y, z, p] of lamps) { const l = new THREE.PointLight('#ffc088', p, 26, 1.7); l.position.set(x, y, z); scene.add(l); }

  const stars = makeStars(), sea = makeSea(), glow = radial(); sea.position.y = -.72;
  scene.add(makeSkyDome(), stars, sea);
  let skin = surface(tier.rich);

  // Island: a lawn that runs into sand, and a beach that slopes under the water.
  const ground = new Kit();
  ground.add(lathe([[.01, -.02], [12, -.02], [24, -.02], [35.4, -.02], [36.4, -.06]]), '#ffffff', undefined, undefined, undefined, SURF.grass);
  ground.add(lathe([[36.2, -.05], [38, -.2], [41, -.5], [43, -.92], [47, -1.9]], 96), '#ffffff', undefined, undefined, undefined, SURF.sand);
  const land = ground.group(skin, { cast: false, cell: 999 }); scene.add(land);

  // Paving: irregular worn stones laid on dark soil.
  const stone = ['#8f8a82', '#9c958a', '#857f78', '#a59c8e'], pick = a => a[Math.floor(vis() * a.length)];
  const pave = (x0, z0, x1, z1, w) => {
    const L = Math.hypot(x1 - x0, z1 - z0), a = Math.atan2(x1 - x0, z1 - z0), W = Math.floor(w / 1.25) * 1.25 + .5;
    for (let i = Math.floor(L / 1.15) * Math.floor(w / 1.25) * 3; i--;) rnd();
    small.at(x0, 0, z0, a).add(box(W + .25, .03, L), '#3a332c', [0, -.012, L / 2]);
    const step = Q > .5 ? .58 : .95, rows = Math.round(L / step), cols = Math.round(W / (step * 1.35)), cw = W / cols, rl = L / rows, gap = .02;
    for (let i = 0; i < rows; i++) {
      const off = i % 2 ? .5 : 0;
      for (let j = 0; j < cols + (off ? 1 : 0); j++) {
        const l = Math.max(-W / 2, -W / 2 + (j - off) * cw), r = Math.min(W / 2, -W / 2 + (j + 1 - off) * cw), n = i * rl, J = () => vary(.004, .045);
        small.add(slab([[l + gap + J(), n + gap + J()], [r - gap - J(), n + gap + J()], [r - gap - J(), n + rl - gap - J()], [l + gap + J(), n + rl - gap - J()]], vary(.032, .05)), pick(stone));
      }
      if (i % 2 === 0) for (const s of [-1, 1]) { const e = s * (W / 2 + .1), d = .085; small.add(slab([[e - d, i * rl + .03], [e + d, i * rl + .03], [e + d, (i + 2) * rl - .03], [e - d, (i + 2) * rl - .03]], vary(.06, .078)), '#777a80'); }
    }
  };
  for (let i = 1800; i--;) rnd();
  pave(0, 11.5, 0, 35, 5); pave(11.5, 0, 36.5, 0, 3.8); pave(-11.5, 0, -22, 0, 3.8); pave(0, -11.5, 0, -28, 3.8);
  const rings = (x, z, r0, r1, tint) => {
    small.at(x, 0, z).add(cyl(r1 + .08, r1 + .2, .04, 64), '#3a332c', [0, -.014, 0]);
    const n = Math.round((r1 - r0) / (Q > .5 ? .6 : .85)), h = (r1 - r0) / n;
    for (let i = 0; i < n; i++) {
      const a = r0 + i * h, b = a + h, m = Math.max(5, Math.round(TAU * (a + h / 2) / (Q > .5 ? .84 : 1.25))), turn = vis() * 6;
      for (let k = 0; k < m; k++) {
        const g = .02 / (a + .3), u = turn + k / m * TAU + g + vary(0, .02), v = turn + (k + 1) / m * TAU - g - vary(0, .02), i0 = a + .02 + vary(0, .025), i1 = b - .02 - vary(0, .025);
        small.add(slab([[Math.sin(u) * i0, Math.cos(u) * i0], [Math.sin(v) * i0, Math.cos(v) * i0], [Math.sin(v) * i1, Math.cos(v) * i1], [Math.sin(u) * i1, Math.cos(u) * i1]], vary(.032, .048)), tint?.(i, k, n) || pick(stone));
      }
    }
  };
  rings(0, 0, 3.7, 11.6, (i, k, n) => i === n - 4 ? (k % 2 ? '#39696c' : '#a59c8e') : i === 3 ? (k % 2 ? '#6f3a36' : '#a59c8e') : 0);
  rings(-26, 0, .3, 5, (i, k, n) => i === n - 2 && k % 2 ? '#39696c' : 0); rings(0, -31, .3, 3.6, (i, k, n) => i === n - 2 && k % 2 ? '#39696c' : 0);

  // Clock tower: round plastered shaft, arched windows, a square clock house and a tiled roof.
  const R = seg(48, 20), wall = y => 2.15 - (y - .7) / 9 * .4;
  kit.at().add(lathe([[0, .4], [3.6, .4], [3.7, .37], [3.74, .3], [3.74, .06], [3.86, .02], [3.86, -.03]], R), '#8d8579').add(lathe([[0, .76], [2.95, .76], [3.05, .72], [3.08, .64], [3.08, .44], [3.18, .4]], R), '#a39a8b');
  kit.add(cyl(1.75, 2.15, 9, R, 6, true), '#cdbfa4', [0, 5.2, 0]);
  const band = (y, r, h, c = '#a39a8b') => kit.add(lathe([[r - .16, -h / 2], [r, -h / 2], [r + .05, -h * .3], [r + .05, 0], [r + .12, h * .2], [r + .12, h * .42], [r, h / 2], [r - .16, h / 2]], R), c, [0, y, 0]);
  band(.95, 2.2, .3); band(3.72, wall(3.7) + .02, .22); band(6.3, wall(6.3) + .02, .26); band(9.05, wall(9) + .1, .4);
  const windowAt = (a, y, w, h, glass = '#ffb45e') => {
    const r = wall(y), c = Math.cos(a), s = Math.sin(a), put = (z, dy = 0, dx = 0) => [s * z + c * dx, y + dy, c * z - s * dx], o = arch(w, h, .13); o.holes.push(arch(w, h));
    kit.add(new THREE.ExtrudeGeometry(o, { depth: .2, bevelEnabled: true, bevelSize: .02, bevelThickness: .02, bevelSegments: 1, curveSegments: seg(12, 6) }), '#a39a8b', put(r - .12), [0, a, 0]);
    lit.add(new THREE.ShapeGeometry(arch(w, h), 10), new THREE.Color(glass).multiplyScalar(1.25), put(r + .015), [0, a, 0]);
    kit.add(box(.045, h, .05), '#4a2f22', put(r + .03, h / 2), [0, a, 0]); for (const k of [.33, .64]) kit.add(box(w, .04, .05), '#4a2f22', put(r + .03, h * k), [0, a, 0]);
    kit.add(box(w + .42, .1, .34), '#a39a8b', put(r + .04, -.15), [0, a, 0]);
  };
  for (let i = 0; i < 4; i++) windowAt(i * Math.PI / 2, 6.9, .62, 1.5); for (let i = 1; i < 4; i++) windowAt(i * Math.PI / 2, 4.15, .55, 1.3, '#f09a48');
  kit.at();
  { const o = arch(1.3, 2.35, .16); o.holes.push(arch(1.3, 2.35)); kit.add(new THREE.ExtrudeGeometry(o, { depth: .5, bevelEnabled: false, curveSegments: 14 }), '#8d8579', [0, .76, 1.86]);
    for (let i = 0; i < 5; i++) { const x = -.52 + i * .26, top = 1.7 + Math.sqrt(Math.max(0, .42 - x * x)); kit.add(box(.25, top, .1), i % 2 ? '#6b4630' : '#5a3926', [x, .76 + top / 2, 2.16]); }
    for (const y of [1.3, 2.3]) kit.add(box(1.25, .07, .03), '#64676e', [0, y, 2.22]); kit.add(new THREE.TorusGeometry(.08, .016, 6, 14), '#b08d4a', [.42, 1.75, 2.25]); }
  for (const [y, w, h] of [[9.3, 4.45, .16], [9.46, 4.75, .16], [9.62, 4.55, .12], [13.62, 4.5, .14], [13.78, 4.8, .16], [13.95, 5.1, .16]]) kit.add(box(w, h, w), '#a39a8b', [0, y, 0]);
  kit.add(box(4.2, 4.2, 4.2), '#d6cab2', [0, 11.6, 0]);
  for (const x of [-1, 1]) for (const z of [-1, 1]) kit.add(box(.42, 3.9, .42), '#a39a8b', [x * 2.02, 11.6, z * 2.02]);
  for (let s = 0; s < 4; s++) { const a = s * Math.PI / 2, c = Math.cos(a), n = Math.sin(a); for (let i = 0; i < 11; i++) { const x = -2.1 + i * .42; kit.add(box(.17, .16, .2), '#a39a8b', [c * x + n * 2.2, 13.48, c * 2.2 - n * x], [0, a, 0]); }
    kit.add(new THREE.TorusGeometry(1.88, .1, 8, seg(48, 24)), '#a39a8b', [n * 2.13, 11.6, c * 2.13], [0, a, 0]); }
  for (let i = 0; i < 10; i++) { const y = 14 + i * .37, r = 3.72 * (1 - i / 10); kit.add(flat(cyl(Math.max(.05, r - .33), r + .05, .4, 4, 1, true)), '#8a4634', [0, y + .19, 0], [0, Math.PI / 4, 0]); }
  for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + Math.PI / 4, d = new V(Math.sin(a) * -3.7, 3.72, Math.cos(a) * -3.7), e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new V(0, 1, 0), d.clone().normalize())); kit.add(cyl(.08, .1, d.length(), 8), '#8a4634', [Math.sin(a) * 1.86, 15.93, Math.cos(a) * 1.86], [e.x, e.y, e.z]); }
  kit.add(lathe([[0, 1.5], [.02, 1.5], [.035, .7], [.13, .62], [.17, .5], [.13, .38], [.05, .32], [.09, .12], [.16, 0]], 14), '#b08d4a', [0, 17.55, 0]);
  bulb(0, 19.1, 0, '#ffe2ac', 2.4); block(0, 0, 4.2); pool(0, 4, 11, '#ffc58c', .5); shade(0, 0, 5.4, 5.4, 0, .8);
  const hands = [];
  const face = document.createElement('canvas'); face.width = face.height = 512;
  const f = face.getContext('2d'); f.scale(2, 2);
  { const g = f.createRadialGradient(128, 128, 20, 128, 128, 128); g.addColorStop(0, '#fff0cf'); g.addColorStop(.7, '#f3dcae'); g.addColorStop(1, '#c79f66'); f.fillStyle = g; f.beginPath(); f.arc(128, 128, 126, 0, 7); f.fill(); }
  f.strokeStyle = '#4a3524'; for (const [r, w] of [[122, 5], [113, 1.2], [84, 1]]) { f.lineWidth = w; f.beginPath(); f.arc(128, 128, r, 0, 7); f.stroke(); }
  f.fillStyle = '#2a1d16'; f.textAlign = 'center'; f.textBaseline = 'middle'; f.font = '600 21px Georgia, serif';
  ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'].forEach((n, i) => { f.save(); f.translate(128, 128); f.rotate(i * Math.PI / 6); f.fillText(n, 0, -98); f.restore(); });
  for (let i = 0; i < 60; i++) { f.save(); f.translate(128, 128); f.rotate(i * Math.PI / 30); f.fillRect(-.7, -118, i % 5 ? 1.2 : 3, 6); f.restore(); }
  const ft = new THREE.CanvasTexture(face); ft.colorSpace = THREE.SRGBColorSpace; ft.anisotropy = 4;
  const faceMat = new THREE.MeshBasicMaterial({ map: ft }), handMat = new THREE.MeshBasicMaterial({ color: '#1d1410' });
  for (let i = 0; i < 4; i++) {
    const g = new THREE.Group(); g.rotation.y = i * Math.PI / 2; g.position.y = 11.6;
    const d = new THREE.Mesh(new THREE.CircleGeometry(1.85, 48), faceMat); d.position.z = 2.17; g.add(d);
    const hand = (w, l) => { const h = new THREE.BufferGeometry(); h.setAttribute('position', new THREE.Float32BufferAttribute([-w / 2, -.25, 0, w / 2, -.25, 0, w * .75, l * .55, 0, -w / 2, -.25, 0, w * .75, l * .55, 0, -w * .75, l * .55, 0, -w * .75, l * .55, 0, w * .75, l * .55, 0, 0, l, 0], 3)); const m = new THREE.Mesh(h, handMat); m.position.z = 2.2; g.add(m); return m; };
    hands.push([hand(.15, .95), hand(.1, 1.45)]); scene.add(g);
  }
  const board = document.createElement('canvas'); board.width = 512; board.height = 150;
  const boardTex = new THREE.CanvasTexture(board); boardTex.colorSpace = THREE.SRGBColorSpace;
  const bm = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 1.29), new THREE.MeshBasicMaterial({ map: boardTex })); bm.position.set(0, 5, 2.35); scene.add(bm);
  kit.at().add(box(4.6, 1.5, .16), '#5a3926', [0, 5, 2.24]);
  for (const s of [-1, 1]) kit.add(box(4.72, .1, .16), '#7c543a', [0, 5 + s * .71, 2.33]).add(box(.1, 1.5, .16), '#7c543a', [s * 2.31, 5, 2.33]).add(box(.09, .09, 1), '#64676e', [s * 1.5, 5.4, 1.75]);

  // String lights on turned iron poles
  const profile = [[.24, 0], [.24, .06], [.17, .1], [.15, .3], [.1, .38], [.075, .5]];
  const pole = (x, z, h = 4.6) => {
    kit.at(x, 0, z).add(lathe([...profile, [.06, h * .7], [.05, h - .08], [.08, h - .06], [.08, h], [.03, h + .03], [.055, h + .09], [.03, h + .15], [0, h + .16]], seg(12, 7)), '#2a3033', undefined, undefined, undefined, SURF.paint);
    block(x, z, .25); shade(x, z, .6);
  };
  const swag = (a, b, sag, n) => {
    const P = u => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u - Math.sin(u * Math.PI) * sag, a[2] + (b[2] - a[2]) * u];
    for (let i = 0; i < n * 2; i++) wires.push(...P(i / n / 2), ...P((i + 1) / n / 2));
    for (let i = 1; i < n; i++) { const p = P(i / n); bulb(p[0], p[1] - .1, p[2], i % 4 ? '#ffb35c' : '#ff9a5e', .95); }
  };
  const zs = [34, 28.6, 23.2, 17.8, 12.4];
  zs.forEach((z, i) => {
    pole(-5.9, z); pole(5.9, z); swag([-5.9, 4.6, z], [5.9, 4.6, z], .9, 12); pool(0, z, 5.2);
    if (i) for (const x of [-5.9, 5.9]) swag([x, 4.6, zs[i - 1]], [x, 4.6, z], .6, 6);
  });
  for (let i = 0; i < 8; i++) {
    const a = (i + .5) / 8 * TAU, b = (i + 1.5) / 8 * TAU, p = [Math.sin(a) * 12.6, 4.6, Math.cos(a) * 12.6], q = [Math.sin(b) * 12.6, 4.6, Math.cos(b) * 12.6];
    pole(p[0], p[2]); swag(p, [Math.sin(a) * 2, 9.2, Math.cos(a) * 2], 1.5, 13); if (i % 2 === 0) swag(p, q, .8, 9);
  }
  for (let i = 0; i < 8; i++) { const a = i / 8 * 6.2832 + .39, b = a + .7854, p = [-26 + Math.sin(a) * 6.2, 3.8, Math.cos(a) * 6.2]; pole(p[0], p[2], 3.8); swag(p, [-26 + Math.sin(b) * 6.2, 3.8, Math.cos(b) * 6.2], .6, 6); }
  pool(-26, 0, 9, '#ffcf9c', .5); pool(0, -31, 6, '#8fa8e0', .8); pool(0, -18, 7, '#ffc58c', .7);

  // Polaroids along the lane
  const photos = photoCanvases.map((c, i) => {
    // The first ones line the photo lane, the rest line the path to the sky heart.
    const kiss = i >= lane, k = kiss ? i - lane : i, rows = Math.ceil((kiss ? photoCanvases.length - lane : lane) / 2), row = Math.floor(k / 2), side = k % 2 ? 1 : -1;
    const z = kiss ? -15 - row * 3.6 : rows > 1 ? 30.8 - row * (16.4 / (rows - 1)) : 24, x = side * (kiss ? 3.7 : 4.5), ry = -side * .55;
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2.44), new THREE.MeshBasicMaterial({ map: tex, color: '#e6e0ee' }));
    m.position.set(x, 1.95, z); m.rotation.y = ry; scene.add(m);
    const back = new THREE.Mesh(m.geometry, m.material); back.position.set(x - Math.sin(ry) * .12, 1.95, z - Math.cos(ry) * .12); back.rotation.y = ry + Math.PI; scene.add(back);
    kit.at(x, 0, z, ry).add(box(2.1, 2.54, .08), '#8a6243', [0, 1.95, -.06]);
    for (const s of [-1, 1]) {
      kit.add(box(.11, 3.34, .11), '#6b4630', [s * 1.16, 1.67, -.06]).add(box(.15, .05, .15), '#7c543a', [s * 1.16, 3.42, -.06]).add(box(.24, .1, .24), '#64676e', [s * 1.16, .05, -.06]);
      const q = new V(s * 1.16, 0, -.06).applyMatrix4(kit.base); shade(q.x, q.z, .38);
    }
    kit.add(box(2.6, .1, .12), '#6b4630', [0, 3.3, -.06]).add(box(2.21, .08, .09), '#7c543a', [0, .64, -.06]);
    block(x, z, .9); shade(x, z, 1.25, .4, ry, .45);
    return { tex, faces: [m, back].map((mesh, k) => ({ mesh, home: mesh.position.clone(), nx: Math.sin(ry) * (k ? -1 : 1), nz: Math.cos(ry) * (k ? -1 : 1), lift: 0 })), px: x, pz: z, x: x - side * 1.7, z: z + .9, bx: x - side, bz: z - 1.6 };
  });

  if (photoCanvases.length > lane) { const s = label('Kiss lane', 1); s.position.set(0, 4.6, -14); scene.add(s); }

  // Stalls: plank counters, striped cloth roofs and something to sell on each.
  const goods = {
    Chai() {
      small.add(lathe([[0, 0], [.2, 0], [.24, .06], [.23, .2], [.14, .3], [.06, .32], [.05, .36], [0, .38]], 20), '#9a9388', [-1.05, 1.1, .75]).add(cyl(.02, .035, .3, 8), '#9a9388', [-.78, 1.28, .75], [0, 0, -.9]).add(new THREE.TorusGeometry(.15, .014, 6, 16, Math.PI), '#3a2a22', [-1.05, 1.36, .75]);
      for (let i = 0; i < 12; i++) { const x = -.45 + (i % 6) * .15, z = .7 + Math.floor(i / 6) * .17; small.add(cyl(.052, .038, .12, 10), i % 5 ? '#a8622c' : '#c9b79a', [x, 1.18, z]); } small.add(box(1.05, .025, .44), '#75503a', [-.08, 1.11, .79]);
      for (let i = 0; i < 3; i++) { const x = .75 + i * .3; small.add(cyl(.11, .11, .28, 14), ['#a5763f', '#c39a5c', '#7d4a2c'][i], [x, 1.24, .7]).add(cyl(.12, .12, .04, 14), '#7a2028', [x, 1.4, .7]); }
    },
    Jalebi() {
      for (let t = 0; t < 3; t++) { const x = -1.05 + t * 1.05; small.add(lathe([[0, .01], [.36, .01], [.42, .06], [.4, .07], [.35, .03], [0, .03]], 24), '#b08d4a', [x, 1.1, .8]);
        for (let i = 0; i < seg(13, 6); i++) { const l = i < 7 ? 0 : i < 11 ? 1 : 2, a = i * 2.4, r = [.24, .13, 0][l]; for (const q of [.085, .045]) small.add(new THREE.TorusGeometry(q, .017, 4, 11), t === 1 ? '#c98a2e' : '#cf6a18', [x + Math.sin(a) * r, 1.15 + l * .045, .8 + Math.cos(a) * r], [Math.PI / 2 + vary(-.25, .25), vary(-.2, .2), 0]); } }
      small.add(lathe([[.05, 0], [.3, .02], [.42, .16], [.44, .16], [.31, 0]], 22), '#2a2a2c', [.6, 1.12, .2]);
    },
    Bangles() {
      const cs = ['#a32742', '#b58a35', '#2d7a72', '#7a3c86', '#c4562c', '#c9c0ae'];
      for (let r = 0; r < 3; r++) { const y = 1.24 + r * .19, z = 1.02 - r * .22; small.add(cyl(.028, .028, 2.7, 8), '#8a6243', [0, y, z], [0, 0, Math.PI / 2]); for (const s of [-1, 1]) small.add(box(.05, y - 1.1, .05), '#8a6243', [s * 1.33, (y + 1.1) / 2, z]); for (let i = 0; i < seg(46, 20); i++) small.add(new THREE.TorusGeometry(.078, .013, 4, seg(13, 8)), cs[Math.floor(i / 4 + r * 2) % 6], [-1.2 + i * 2.4 / seg(46, 20), y - .045, z], [0, Math.PI / 2 + vary(-.08, .08), 0]); }
    },
    Kites() {
      const cs = [['#a5323a', '#d9b04a'], ['#2f6d86', '#d8d0bf'], ['#b8742c', '#6a2f5c'], ['#3f7a4a', '#d9b04a'], ['#6a3a7a', '#d8d0bf']];
      const kite = (x, y, z, s, r, tilt, [a, b]) => { const half = (sx, c) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, .5 * s, 0, 0, -.5 * s, 0, sx * .42 * s, .04 * s, -.05 * s], 3)); g.computeVertexNormals(); small.add(g, c, [x, y, z], [tilt, 0, r], undefined, SURF.cloth); }; half(-1, a); half(1, b); small.add(box(.012, s, .012), '#9a7350', [x, y, z + .012], [tilt, 0, r]); };
      for (let i = 0; i < 5; i++) kite(-1.25 + i * .62, 1.95 + (i % 2) * .28, -.86, .78, vary(-.25, .25), 0, cs[i]);
      for (let i = 0; i < 4; i++) kite(-1.05 + i * .62, 1.36, .72, .56, vary(-.12, .12), -.35, cs[(i + 2) % 5]);
      for (let i = 0; i < 3; i++) small.add(cyl(.09, .09, .16, 14), ['#a5323a', '#d8d0bf', '#2f6d86'][i], [1.45, 1.18, .6 + i * .2], [0, 0, Math.PI / 2]);
    },
  };
  const stall = (x, z, a, b, name) => {
    const ry = Math.atan2(-x, -z); kit.at(x, 0, z, ry); small.at(x, 0, z, ry);
    for (let i = 0; i < 12; i++) kit.add(box(.277, .96, .05), pick(['#6b4630', '#7c543a', '#75503a']), [-1.56 + i * .284, .52 + vary(-.01, .01), 1.33]);
    for (const s of [-1, 1]) kit.add(box(.05, .96, 1), '#6b4630', [s * 1.68, .52, .82]); kit.add(box(3.4, .07, .05), '#5a3926', [0, .2, 1.37]);
    for (let i = 0; i < 4; i++) kit.add(box(3.64, .06, .325), pick(['#8a6243', '#9a7350']), [0, 1.06, .33 + i * .333]);
    for (let i = 0; i < 9; i++) kit.add(box(.37, 2.6, .05), pick(['#5a3926', '#4a2f22', '#6b4630']), [-1.52 + i * .38, 1.32, -1]);
    kit.add(box(3.2, .05, .32), '#75503a', [0, 1.62, -.8]);
    for (const [px, pz] of [[-1.65, 1.3], [1.65, 1.3], [-1.65, -1], [1.65, -1]]) { const h = pz > 0 ? 2.7 : 3.12; kit.add(cyl(.05, .06, h, 9), '#8a6243', [px, h / 2, pz]); }
    kit.add(cyl(.04, .04, 3.6, 8), '#8a6243', [0, 2.7, 1.3], [0, 0, Math.PI / 2]).add(cyl(.04, .04, 3.6, 8), '#8a6243', [0, 3.12, -1], [0, 0, Math.PI / 2]);
    // Cloth roof: hangs between the poles, ripples, and ends in a scalloped edge.
    const N = seg(6, 3), drape = (X, Z) => 2.99 - Z * .19 - .16 * Math.sin(Math.min(1, Math.max(0, (Z + 1.3) / 3)) * Math.PI) * (1 - (X / 1.95) ** 4 * .6) + .022 * Math.sin(X * 9 + Z * 1.3) + .012 * Math.sin(X * 21 - Z * 2);
    for (let i = 0; i < 10; i++) {
      const w = .388, X = -1.94 + (i + .5) * w, c = i % 2 ? a : b;
      kit.add(bent(new THREE.PlaneGeometry(w, 3.1, N, seg(12, 6)).rotateX(-Math.PI / 2), (u, y, v) => [u + X, drape(u + X, v + .2), v + .2]), c);
      const y0 = X => drape(X, 1.75); kit.add(bent(new THREE.PlaneGeometry(w, 1, seg(8, 6), 3), (u, v) => { const k = .5 - v, d = .2 + .12 * Math.sqrt(Math.max(0, 1 - (u / w * 2) ** 2)); return [u + X, y0(u + X) - k * d, 1.75 + .05 * Math.sin((u + X) * 17) * k + .03 * k]; }), c);
    }
    goods[name]();
    // Sacks and a crate beside the counter
    for (const s of [0, 1]) kit.add(lathe([[0, 0], [.27, 0], [.31, .12], [.29, .36], [.2, .46], [.23, .52], [.18, .5], [0, .44]], 14), '#b8a27c', [-1.3 + s * .6, 0, -.55], [0, s, 0]);
    for (let i = 0; i < 3; i++) for (const d of [-1, 1]) kit.add(box(.7, .13, .025), '#8a6243', [1.2, .1 + i * .16, -.5 + d * .24]).add(box(.025, .13, .5), '#8a6243', [1.2 + d * .35, .1 + i * .16, -.5]);
    // A shaded lamp hanging over the counter
    const p = new V(0, 2.1, 1.0).applyMatrix4(kit.base); kit.add(lathe([[.03, .22], [.05, .2], [.2, .04], [.21, .03], [.045, .18]], 16), '#2a3033', [0, 2.12, 1]).add(cyl(.008, .008, .5, 5), '#2a3033', [0, 2.55, 1]);
    bulb(p.x, p.y, p.z, '#ffbe70', 1.7); pool(x * .87, z * .87, 4.4, '#ffd3a6', .6); block(x, z, 2.1); shade(x, z, 2.5, 1.9, ry, .75);
    const t = label(name, .85); t.position.set(x, 3.9, z); scene.add(t);
  };
  stall(-13.5, 12.5, '#9c2f3c', '#e2d7c2', 'Chai'); stall(13.5, 12.5, '#2e6f76', '#e2d7c2', 'Jalebi'); stall(-13.5, -12.5, '#b9772f', '#e2d7c2', 'Bangles'); stall(13.5, -12.5, '#3f4a86', '#e2d7c2', 'Kites');

  // Pier, letter box
  kit.at();
  for (let x = 36.4; x < 57; x += .62) {
    rnd(); rnd(); const y = heightAt(x, 0) - .06;
    for (const k of [0, 1]) kit.add(box(.285, .09, 3.6 + vary(-.1, .06)), pick(['#6b4630', '#7c543a', '#75503a', '#5a3926']), [x - .155 + k * .31, y + .015 + vary(-.006, .006), 0], [0, vary(-.01, .01), vary(-.012, .012)]);
  }
  for (const s of [-1.45, 1.45]) kit.add(box(19.4, .2, .16), '#4a2f22', [47.3, .13, s]);
  const lantern = (x, y, z, s = 1) => { kit.at(x, y, z, 0, s).add(cyl(.11, .13, .035, 8), '#2a3033', [0, -.13, 0]).add(cyl(.03, .15, .1, 8), '#2a3033', [0, .17, 0]).add(new THREE.TorusGeometry(.04, .009, 5, 12), '#2a3033', [0, .25, 0]); for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + .78; kit.add(box(.014, .26, .014), '#2a3033', [Math.sin(a) * .1, 0, Math.cos(a) * .1]); } kit.at(); };
  for (let x = 38; x < 58; x += 4.6) for (const s of [-1.85, 1.85]) {
    kit.add(cyl(.11, .14, 3.4, seg(12, 7), 3), '#5a3926', [x, -.2, s]).add(cyl(.125, .125, .16, seg(12, 7)), '#b8a27c', [x, 1.28, s]).add(cyl(.12, .115, .04, 10), '#4a2f22', [x, 1.52, s]); lantern(x, 1.72, s); bulb(x, 1.71, s, '#ff9f45', 1.45); pool(x, s * .55, 2.4, '#ffc58c', .5);
    if (x + 4.6 < 58) for (let k = 0; k < 8; k++) { const u = k / 8, v = (k + 1) / 8, y = t => 1.3 - Math.sin(t * Math.PI) * .42, A = new V(x + 4.6 * u, y(u), s), B = new V(x + 4.6 * v, y(v), s), d = B.clone().sub(A); kit.add(cyl(.025, .025, d.length() + .02, 6), '#b8a27c', A.add(B).multiplyScalar(.5).toArray(), [0, 0, Math.atan2(d.y, d.x) - Math.PI / 2]); }
  }
  kit.at(56, .35, 0, -Math.PI / 2).add(cyl(.08, .1, 1.1, 12), '#5a3926', [0, .55, 0]).add(box(.75, .6, 1), '#9e2630', [0, 1.35, 0]).add(cyl(.375, .375, 1, 24), '#9e2630', [0, 1.65, 0], [Math.PI / 2, 0, 0]).add(box(.42, .3, .02), '#e2d7c2', [0, 1.5, .505], undefined, undefined, SURF.paint).add(box(.46, .045, .04), '#1c1414', [0, 1.78, .5]).add(box(.03, .26, .16), '#b08d4a', [.4, 1.75, .1]);
  kit.add(cyl(.025, .03, 2.45, 8), '#2a3033', [0, 1.2, -.62]).add(cyl(.018, .018, .64, 6), '#2a3033', [0, 2.42, -.31], [Math.PI / 2, 0, 0]);
  bulb(56, 2.7, 0, '#ff9f86', 1.9); lantern(56, 2.7, 0, 1.15); block(56, 0, .6); pool(55, 0, 2.6, '#ffb48a', .5);

  // Wish lantern table, drawing easel
  kit.at(-29, 0, 0, Math.PI / 2);
  for (let i = 0; i < 4; i++) kit.add(box(2.6, .06, .265), i % 2 ? '#8a6243' : '#9a7350', [0, .92, -.41 + i * .273]); for (const X of [-1.12, 1.12]) for (const Z of [-.4, .4]) kit.add(box(.1, .9, .1), '#6b4630', [X, .45, Z]);
  kit.add(box(2.3, .12, .05), '#6b4630', [0, .82, .42]).add(box(2.3, .12, .05), '#6b4630', [0, .82, -.42]).add(box(2.2, .05, .7), '#75503a', [0, .25, 0]);
  for (let i = 0; i < 4; i++) {
    const X = -.9 + i * .6; lit.at(-29, 0, 0, Math.PI / 2).add(lathe([[.15, 0], [.19, .1], [.235, .28], [.24, .4], [.19, .5], [.09, .54]], 20), new THREE.Color('#ff9a45').multiplyScalar(1.05), [X, .97, 0]);
    for (const [y, r] of [[.0, .15], [.28, .238], [.5, .192]]) kit.add(new THREE.TorusGeometry(r, .008, 5, 20), '#8a6243', [X, .975 + y, 0], [Math.PI / 2, 0, 0], undefined, SURF.paint); bulb(-29, 1.25, .9 - i * .6, '#ffab55', 1.5, false);
  }
  block(-29, 0, 1.4); shade(-29, 0, .95, 1.6, 0, .7);
  kit.at(0, 0, -33.4).add(box(.08, 2.6, .06), '#7c543a', [-.6, 1.2, 0], [-.12, 0, .1]).add(box(.08, 2.6, .06), '#7c543a', [.6, 1.2, 0], [-.12, 0, -.1]).add(box(.07, 2.5, .06), '#6b4630', [0, 1.15, -.45], [.25, 0, 0]).add(box(1.8, 1.3, .05), '#141b3c', [0, 1.6, .1], [-.12, 0, 0]).add(box(1.9, .07, .16), '#7c543a', [0, .93, .22]);
  const hs = label('♥', .95, { color: '#ffd28a' }); hs.position.set(0, 1.62, -33.1); scene.add(hs); block(0, -33.4, .8); shade(0, -33.4, 1, .6);

  const signs = [];
  for (const [t, x, y, z] of [['Letter pier', 56, 4, 0], ['Wish lanterns', -29, 3.5, 0], ['Sky heart', 0, 3.6, -33.4]]) { const s = label(t, 1.1); s.position.set(x, y, z); scene.add(s); signs.push(s); }

  // Palms, bushes, rocks, flowers
  const clear = (x, z, pad) => !(Math.abs(x) < 7 + pad && z > 8) && !(Math.abs(z) < 3 + pad) && !(Math.abs(x) < 4 + pad && z < 0) && Math.hypot(x, z) > 14 + pad && Math.hypot(x + 26, z) > 7.5 + pad && !blocks.some(b => Math.hypot(b.x - x, b.z - z) < b.r + pad + .6);
  const fronds = Array.from({ length: 5 }, (_, i) => frond(2.9 + i * .12, .55 + i * .22, seg(20, 10))), bushes = Array.from({ length: 4 }, () => bush(1, seg(170, 75))), rocks = Array.from({ length: 6 }, () => rock(1, Q > .5 ? 2 : 1)), nut = ball(.14, seg(8, 5), seg(6, 4)), core = new THREE.IcosahedronGeometry(.8, Q > .5 ? 1 : 0);
  const tree = tier.name === 'light' ? small : kit; // on weak phones the plants keep only their soft contact shadow
  const palm = (x, z, s) => {
    const ry = range(0, 6.28), H = vary(5.2, 6.4), lean = vary(.7, 1.5); for (let i = 0; i < 8; i++) rnd(); tree.at(x, -.1, z, ry, s).add(trunk(H, lean, seg(18, 9)), '#7a6350');
    const n = seg(12, 8); for (let i = 0; i < n; i++) { const low = i % 3; tree.add(fronds[Math.floor(vis() * 5)], pick(['#2c5a30', '#35663a', '#3f6f38']), [lean, H - .04 + (2 - low) * .06, 0], [[-.38, -.05, .3][low] + vary(-.1, .1), i / n * TAU * 2 + vary(-.2, .2), 0, 'YXZ'], undefined, SURF.leaf); }
    for (let i = 0; i < 4; i++) tree.add(nut, '#4a3a22', [lean + Math.cos(i * 1.7) * .2, H - .22, Math.sin(i * 1.7) * .2], undefined, [1, 1.2, 1]);
    tree.add(nut, '#7a6350', [lean, H - .02, 0], undefined, [1.4, 1.8, 1.4]); block(x, z, .4); shade(x, z, 1.1 * s, 1.1 * s, 0, .75);
  };
  for (let i = 0, n = 0; i < 400 && n < 30; i++) { const a = range(0, 6.283), r = range(17, 38.5), x = Math.cos(a) * r, z = Math.sin(a) * r; if (clear(x, z, 1.5)) { palm(x, z, range(.8, 1.2)); n++; } }
  for (let i = 0, n = 0; i < 400 && n < 60; i++) { const a = range(0, 6.283), r = range(14, 35), x = Math.cos(a) * r, z = Math.sin(a) * r; if (clear(x, z, .4)) { const s = range(.4, .95); small.at(x, s * .42, z, range(0, 6), s).add(bushes[n % 4], ['#2c5a30', '#3f6f38', '#4a7a3c'][n % 3], [0, 0, 0], [0, 0, 0], [1.2, .9, 1.05]).add(core, '#1c3a20', [0, 0, 0], undefined, [1.15, .82, 1]); n++; if (s > .7) block(x, z, s * .8); shade(x, z, s * 1.55, s * 1.55, 0, .7); } }
  for (let i = 0; i < 40; i++) { const a = vary(.12, 6.16), r = vary(39, 43.5), x = Math.cos(a) * r, z = Math.sin(a) * r, s = vary(.25, 1); small.at(x, heightAt(x, z) + s * .12, z, vary(0, 6), s).add(rocks[i % 6], i % 2 ? '#777a80' : '#64676e'); if (r < 41.5) shade(x, z, s * 1.5, s * 1.5, 0, .7); }
  // Little wild flowers in the grass
  const petals = (() => { const p = [], n = []; for (let i = 0; i < 5; i++) { const a = i / 5 * TAU; for (const [d, r, y] of [[0, 0, 0], [-.42, .8, .28], [.42, .8, .28], [-.42, .8, .28], [0, 1, .3], [.42, .8, .28]]) { p.push(Math.sin(a + d) * r, y, Math.cos(a + d) * r); n.push(0, 1, 0); } } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); return g; })();
  for (let i = 0, n = 0; i < 900 && n < seg(170, 60); i++) { const a = vary(0, TAU), r = Math.sqrt(vis()) * 34, x = Math.cos(a) * r, z = Math.sin(a) * r; if (!clear(x, z, -.6)) continue; n++; small.at(x, vary(.17, .3), z, a, vary(.045, .075)).add(petals, pick(['#c98a94', '#d8cdb4', '#c9a552', '#9a86b8']), undefined, [vary(-.3, .3), 0, vary(-.3, .3)], undefined, SURF.cloth); }
  const solid = kit.group(skin), flatter = small.group(skin, { cast: false }); scene.add(solid, flatter);
  scene.add(lit.group(new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }), { cast: false, cell: 999 }));

  const grass = makeGrass(tier.grass, (x, z) => clear(x, z, -.9) || (Math.hypot(x, z) > 12.4 && Math.abs(x) > (z > 0 ? 3.1 : 2.4) && Math.abs(z) > 2.5 && Math.hypot(x + 26, z) > 5.4 && Math.hypot(x, z + 31) > 4 && !blocks.some(b => Math.hypot(b.x - x, b.z - z) < b.r * .8)));
  scene.add(grass);

  // Bulbs: a small glass shape with a soft halo
  const o = new THREE.Object3D(), real = bulbs.filter(b => b[5]);
  const glass = new THREE.InstancedMesh(lathe([[0, -.06], [.034, -.045], [.045, -.012], [.02, .042], [.018, .075]], seg(8, 5)), new THREE.MeshBasicMaterial(), real.length), tint = new THREE.Color();
  real.forEach((b, i) => { o.position.set(b[0], b[1], b[2]); o.rotation.set(0, 0, 0); o.scale.setScalar(Math.max(.8, b[4] * .85)); o.updateMatrix(); glass.setMatrixAt(i, o.matrix); glass.setColorAt(i, tint.copy(b[3]).lerp(new THREE.Color('#fff0d0'), .35).multiplyScalar(2.6)); });
  scene.add(glass);
  const bg = new THREE.BufferGeometry();
  bg.setAttribute('position', new THREE.Float32BufferAttribute(bulbs.flatMap(b => b.slice(0, 3)), 3));
  bg.setAttribute('tint', new THREE.Float32BufferAttribute(bulbs.flatMap(b => b[3].toArray()), 3));
  bg.setAttribute('size', new THREE.Float32BufferAttribute(bulbs.map(b => b[4]), 1));
  const bulbU = { scale: { value: 1 }, t: time };
  scene.add(new THREE.Points(bg, new THREE.ShaderMaterial({
    uniforms: bulbU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: 'attribute vec3 tint;attribute float size;uniform float scale,t;varying vec3 c;void main(){vec4 m=modelViewMatrix*vec4(position,1.);c=tint*(.93+.07*sin(t*2.+position.x*3.+position.z*2.));gl_Position=projectionMatrix*m;gl_PointSize=min(size*scale*.62/max(.1,-m.z),scale*.07);}',
    fragmentShader: 'varying vec3 c;void main(){float r=length(gl_PointCoord-.5)*2.,e=1.-smoothstep(.0,1.,r);float a=e*e*.32+exp(-r*r*34.)*.55;gl_FragColor=vec4(c,a);\n#include <colorspace_fragment>\n}' })));
  const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute(wires, 3));
  scene.add(new THREE.LineSegments(wg, new THREE.LineBasicMaterial({ color: '#15151a' })));

  // Contact shadows darken the ground; lamp pools brighten whatever is under them, so its texture stays visible.
  const decals = (list, blend, frag, order) => {
    const m = new THREE.InstancedMesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
      uniforms: { k: { value: 1 } }, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, blending: THREE.CustomBlending, ...blend,
      vertexShader: 'varying vec2 q;varying vec3 c;void main(){q=position.xz;c=instanceColor;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}',
      fragmentShader: `varying vec2 q;varying vec3 c;uniform float k;void main(){float r=length(q);if(r>1.)discard;float e=1.-r*r;${frag}}` }), list.length);
    list.forEach(([x, z, rx, rz, ry, col], i) => { o.position.set(x, heightAt(x, z) + (onPier(x, z) ? .03 : .055), z); o.rotation.set(0, ry, 0); o.scale.set(rx, 1, rz); o.updateMatrix(); m.setMatrixAt(i, o.matrix); m.setColorAt(i, col); });
    m.renderOrder = order; m.frustumCulled = false; scene.add(m); return m;
  };
  decals(shades.map(([x, z, a, b, ry, k]) => [x, z, a, b, ry, new THREE.Color(k, k, k)]), { blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor }, 'gl_FragColor=vec4(vec3(1.-c.r*e*e),1.);', 1);
  const poolMesh = decals(pools.map(([x, z, r, c]) => [x, z, r, r, 0, c]), { blendSrc: THREE.DstColorFactor, blendDst: THREE.OneFactor }, 'gl_FragColor=vec4(c*e*e*k,1.);', 2);
  const poolPower = t => { poolMesh.material.uniforms.k.value = t.post ? .65 : .4; }; poolPower(tier);

  let lastBoard = '', rich = tier.rich;
  return {
    blocks, photos, signs, key, bulbU, glow,
    setTier(t) {
      if (t.rich !== rich) { rich = t.rich; const old = skin; skin = surface(rich); for (const g of [solid, flatter, land]) g.children.forEach(m => { m.material = skin; }); old.dispose(); }
      grass.userData.thin(t.grass); poolPower(t);
      if (key.shadow.mapSize.x !== t.shadow) { key.shadow.mapSize.set(t.shadow, t.shadow); key.shadow.map?.dispose(); key.shadow.map = null; }
    },
    setPixels(ratio) { stars.userData.u.px.value = ratio; },
    update(t, focus) { time.value = t; grass.userData.near(focus.x, focus.z); key.position.set(focus.x + toMoon.x, toMoon.y, focus.z + toMoon.z); key.target.position.set(focus.x, 0, focus.z); },
    clock(ms, top, main) {
      const s = ms / 1000 + 5.5 * 3600, m = (s / 60) % 60, h = (s / 3600) % 12;
      for (const [a, b] of hands) { a.rotation.z = -h / 12 * 6.2832; b.rotation.z = -m / 60 * 6.2832; }
      if (lastBoard !== top + main) {
        lastBoard = top + main; const x = board.getContext('2d'); x.fillStyle = '#131735'; x.fillRect(0, 0, 512, 150); x.textAlign = 'center';
        x.fillStyle = '#fbf3e2'; x.font = '600 30px Hind'; x.fillText(top, 256, 42); x.fillStyle = '#ffc873'; x.font = '76px "Rozha One"'; x.fillText(main, 256, 122); boardTex.needsUpdate = true;
      }
    },
  };
}
