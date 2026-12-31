import * as THREE from 'three';

// The two people. Each one is a small skeleton with a few skinned meshes, one per material,
// so elbows, knees and shoulders bend smoothly and a person costs about ten draw calls.
// Everything (shapes and textures) is made here in code. Units are metres, facing +z.

const { sin, cos, abs, min, max, PI, sqrt, exp, sign, pow, floor, hypot } = Math;
const clamp = (v, a = 0, b = 1) => min(b, max(a, v)), mix = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const bump = (x, y, cx, cy, sx, sy) => exp(-((x - cx) ** 2) / (2 * sx * sx) - ((y - cy) ** 2) / (2 * sy * sy));
const seeded = s => () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
// Smooth curve through [x, y] pairs.
function curve(...p) {
  const n = p.length, m = p.map((q, i) => { const a = p[max(0, i - 1)], b = p[min(n - 1, i + 1)]; return (b[1] - a[1]) / (b[0] - a[0]); });
  return x => {
    if (x <= p[0][0]) return p[0][1]; if (x >= p[n - 1][0]) return p[n - 1][1];
    let i = 0; while (x > p[i + 1][0]) i++;
    const h = p[i + 1][0] - p[i][0], t = (x - p[i][0]) / h, u = t * t, w = u * t;
    return (2 * w - 3 * u + 1) * p[i][1] + (w - 2 * u + t) * h * m[i] + (3 * u - 2 * w) * p[i + 1][1] + (w - u) * h * m[i + 1];
  };
}
const path = pts => { const n = pts.length - 1, c = [0, 1, 2].map(k => curve(...pts.map((p, i) => [i / n, p[k]]))); return t => [c[0](t), c[1](t), c[2](t)]; };

/* ── Textures ─────────────────────────────────────────── */
function data(w, h, px, srgb) {
  const t = new THREE.DataTexture(px, w, h); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 4; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t;
}
// A height pattern becomes a light/dark map and a normal map.
function weave(w, h, height, low, strength) {
  const H = new Float32Array(w * h), a = new Uint8Array(w * h * 4), b = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) H[y * w + x] = height(x / w, y / h, x, y);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, k = i * 4, v = 255 * (low + (1 - low) * clamp(H[i])); a[k] = a[k + 1] = a[k + 2] = v; a[k + 3] = b[k + 3] = 255;
    const dx = (H[y * w + (x + w - 1) % w] - H[y * w + (x + 1) % w]) * strength, dy = (H[(y + h - 1) % h * w + x] - H[(y + 1) % h * w + x]) * strength, l = 1 / hypot(dx, dy, 1);
    b[k] = (dx * l * .5 + .5) * 255; b[k + 1] = (dy * l * .5 + .5) * 255; b[k + 2] = (l * .5 + .5) * 255;
  }
  return { map: data(w, h, a, true), normalMap: data(w, h, b) };
}
let cloth;
function cloths() {
  if (cloth) return cloth;
  const r = seeded(7), N = Float32Array.from({ length: 65536 }, r), grain = (x, y) => N[(y & 255) * 256 + (x & 255)], blur = (x, y) => (grain(x, y) + grain(x + 1, y) + grain(x, y + 1) + grain(x + 1, y + 1)) / 4;
  cloth = {
    // Four by four plain knit stitches.
    knit: weave(128, 128, (u, v, x, y) => { const c = abs(u * 4 % 1 - .5) * 2, f = (v * 4 + c * .75) % 1; return sqrt(sin(PI * f)) * pow(sin(PI * clamp(c * .92 + .04)), .6) * .88 + blur(x, y) * .12; }, .5, 2.6),
    wool: weave(256, 256, (u, v, x, y) => { const p = u * 24, q = v * 24, over = (floor(p) + floor(q)) % 2, t = over ? sin(PI * (p % 1)) : sin(PI * (q % 1)); return .3 + .45 * sqrt(abs(t)) + .25 * blur(x, y); }, .8, 1.2),
    denim: weave(256, 256, (u, v, x, y) => .35 + .4 * (.5 + .5 * sin((u + v) * 2 * PI * 32)) + .25 * blur(x, y * 3), .76, 1),
    hair: weave(256, 256, (u, v, x, y) => { let s = 0; for (const [k, a] of [[1, .4], [2, .35], [4, .25]]) { const q = x / k, i = floor(q), f = q - i; s += a * mix(grain(i + k * 31, (y >> 6) + k), grain((i + 1) % (256 / k) + k * 31, (y >> 6) + k), f); } return s; }, .45, 1.6),
  };
  return cloth;
}
const canvasTex = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };
const HAIRLINE = curve([0, .077], [.45, .075], [.8, .056], [1.05, .03], [1.25, -.012], [1.42, -.022], [1.6, .012], [1.8, -.014], [2.1, -.055], [2.6, -.082], [3.15, -.088]);
const FW = .19, FH = .26, PLAIN = [.03, .03];
function faceTexture(look, fem, rnd) {
  const skin = new THREE.Color(look.skin).lerp(new THREE.Color('#f0cfc2'), .45), css = (c, a) => `rgba(${c.map(v => v | 0)},${a})`, base = [skin.clone().convertLinearToSRGB()].map(c => [c.r * 255, c.g * 255, c.b * 255])[0];
  const S = (c, k) => base.map((v, i) => mix(v, c[i], k)), hair = new THREE.Color(look.hairColor).multiplyScalar(.3).convertLinearToSRGB(), dark = [hair.r * 150, hair.g * 140, hair.b * 140];
  return canvasTex(512, 512, x => {
    x.fillStyle = css(base, 1); x.fillRect(0, 0, 512, 512);
    x.setTransform(512 / FW, 0, 0, -512 / FH, 256, 256);
    const blot = (cx, cy, r, c, a, sy = 1) => { x.save(); x.translate(cx, cy); x.scale(1, sy); const g = x.createRadialGradient(0, 0, 0, 0, 0, r); g.addColorStop(0, css(c, a)); g.addColorStop(.5, css(c, a * .55)); g.addColorStop(1, css(c, 0)); x.fillStyle = g; x.fillRect(-r, -r, 2 * r, 2 * r); x.restore(); };
    for (let i = 0; i < 500; i++) { const px = (rnd() - .5) * .16, py = (rnd() - .5) * .24; if (hypot(px, py) > .02) blot(px, py, .003 + rnd() * .005, rnd() < .5 ? [190, 90, 60] : [255, 215, 180], .045); }
    const rose = [214, 78, 66], shade = [110, 48, 34];
    for (const s of [-1, 1]) {
      blot(s * .043, -.036, .029, rose, fem ? .34 : .22, .8); blot(s * .033, .004, .024, shade, fem ? .3 : .24, .62); blot(s * .035, .013, .017, fem ? [150, 62, 52] : shade, .24, .5);
      blot(s * .0125, -.038, .008, shade, .22); blot(s * .026, -.0625, .006, shade, .3);
      x.fillStyle = css([120, 56, 44], .4); x.beginPath(); x.ellipse(s * .0074, -.0455, .0029, .0012, s * .35, 0, 7); x.fill();
      // Eyebrows, hair by hair.
      const n = fem ? 90 : 130; x.lineCap = 'round';
      for (let i = 0; i < n; i++) {
        const t = rnd(), th = (fem ? .0021 : .0034) * (1 - pow(t, 2.4) * .8), bx = mix(.0155, fem ? .053 : .055, t), by = .0215 + sin(min(1, t * 1.35) * PI * .55) * (fem ? .0068 : .0045) - smooth(.6, 1, t) * .0045 + (rnd() - .5) * 2 * th, a = mix(1.1, -.28, min(1, t * 1.3)), l = .0045 + rnd() * .003;
        x.strokeStyle = css(dark, .5 + rnd() * .3); x.lineWidth = .00075; x.beginPath(); x.moveTo(s * bx, by); x.lineTo(s * (bx + cos(a) * l), by + sin(a) * l); x.stroke();
      }
    }
    // Fine hairs where the hair begins.
    x.lineWidth = .0007; for (let i = 0; i < 420; i++) { const a = (rnd() - .5) * 2.5, px = sin(a) * .0735, py = HAIRLINE(abs(a)) - .001 + (rnd() - .3) * .006; x.strokeStyle = css(dark, .25 + rnd() * .35); x.beginPath(); x.moveTo(px, py); x.lineTo(px * 1.03 + (rnd() - .5) * .003, py + .007); x.stroke(); }
    blot(0, -.036, .012, rose, .16); blot(0, -.084, .014, shade, .26, .35); blot(0, -.053, .005, shade, .14, 1.3); blot(0, .012, .008, [255, 224, 190], .18, 3);
    if (!fem) { blot(0, -.095, .04, [70, 50, 45], .13, .55); for (const s of [-1, 1]) blot(s * .042, -.082, .026, [70, 50, 45], .12, .9); }
    // Lips with a small smile.
    const lip = fem ? S([176, 58, 66], .5) : S([165, 66, 58], .55), cw = fem ? .0252 : .0268, top = fem ? -.0565 : -.0585, low = fem ? -.0785 : -.0765;
    x.shadowBlur = 0; x.fillStyle = css(lip.map(v => v * .88), .95); x.beginPath(); x.moveTo(-cw, -.0582); x.bezierCurveTo(-.014, -.06, -.007, top + .0002, -.0045, top); x.quadraticCurveTo(0, top - .0022, .0045, top); x.bezierCurveTo(.007, top + .0002, .014, -.06, cw, -.0582); x.quadraticCurveTo(0, -.0728, -cw, -.0582); x.fill();
    x.fillStyle = css(lip, .95); x.beginPath(); x.moveTo(-cw, -.0582); x.quadraticCurveTo(0, -.0728, cw, -.0582); x.bezierCurveTo(.014, low + .001, .006, low, 0, low); x.bezierCurveTo(-.006, low, -.014, low + .001, -cw, -.0582); x.fill();
    blot(.002, -.0728, .008, [255, 205, 195], fem ? .5 : .24, .35);
    x.strokeStyle = css([84, 24, 26], .8); x.lineWidth = .00115; x.beginPath(); x.moveTo(-cw - .001, -.0572); x.quadraticCurveTo(0, -.0732, cw + .001, -.0572); x.stroke();
  });
}
const eyeTexture = () => canvasTex(256, 256, x => {
  x.fillStyle = '#efe6e0'; x.fillRect(0, 0, 256, 256);
  for (const X of [0, 256]) { const g = x.createRadialGradient(X, 128, 0, X, 128, 90); g.addColorStop(0, 'rgba(196,120,104,.75)'); g.addColorStop(1, 'rgba(196,120,104,0)'); x.fillStyle = g; x.fillRect(0, 0, 256, 256); }
  const R = 63, g = x.createRadialGradient(128, 134, 14, 128, 128, R); g.addColorStop(0, '#5b2f16'); g.addColorStop(.55, '#74421f'); g.addColorStop(.82, '#4a2512'); g.addColorStop(1, '#1d0f0a'); x.fillStyle = g; x.beginPath(); x.arc(128, 128, R, 0, 7); x.fill();
  for (let i = 0; i < 70; i++) { const a = i / 70 * PI * 2, l = R * (.7 + .22 * abs(sin(i * 7.3))); x.strokeStyle = i % 2 ? 'rgba(200,130,70,.28)' : 'rgba(30,12,6,.3)'; x.lineWidth = 1.6; x.beginPath(); x.moveTo(128 + cos(a) * 26, 128 + sin(a) * 26); x.lineTo(128 + cos(a) * l, 128 + sin(a) * l); x.stroke(); }
  x.fillStyle = '#0a0606'; x.beginPath(); x.arc(128, 128, 28, 0, 7); x.fill();
  const s = x.createLinearGradient(0, 56, 0, 122); s.addColorStop(0, 'rgba(40,16,14,.75)'); s.addColorStop(1, 'rgba(40,16,14,0)'); x.fillStyle = s; x.fillRect(0, 0, 256, 256);
  x.fillStyle = '#fff'; x.beginPath(); x.arc(148, 106, 11.5, 0, 7); x.fill(); x.fillStyle = 'rgba(255,255,255,.5)'; x.beginPath(); x.arc(106, 152, 6.5, 0, 7); x.fill();
});

/* ── Detail levels ────────────────────────────────────── */
// Numbers scale the segment counts of each sheet; fold = depth of cloth wrinkles that this mesh can still show.
const LEVELS = {
  high: { skin: .84, eyes: .8, hair: .8, coat: .8, jeans: .8, knit: .78, trim: .72, short: 430, front: 80, long: 150, rows: 1, tufts: 100, fringe: 9, fold: 1 },
  mid: { skin: .58, eyes: .6, hair: .6, coat: .56, jeans: .58, knit: .5, trim: .5, short: 230, front: 46, long: 78, rows: .72, tufts: 40, fringe: 5, fold: .5 },
  light: { skin: .42, eyes: .5, hair: .42, coat: .39, jeans: .42, knit: .33, trim: .36, short: 120, front: 26, long: 40, rows: .5, tufts: 0, fringe: 0, fold: .15 },
};
const levelOf = tier => Object.hasOwn(LEVELS, tier?.name ?? '') ? tier.name : 'high';

/* ── Mesh building ────────────────────────────────────── */
// Collects curved sheets into one skinned geometry.
class Sheet {
  constructor(detail) { this.detail = detail; }
  P = []; N = []; U = []; C = []; J = []; W = []; I = [];
  // fn(u, v) returns [x, y, z, texU, texV, weights, colour]. v runs down, u runs towards +x, seen from outside.
  grid(nu, nv, fn, { closed = false, color, bones = [[0, 1]], exact = false } = {}) {
    if (!exact) { nu = max(min(nu, closed ? 5 : 2), Math.round(nu * this.detail)); nv = max(min(nv, 2), Math.round(nv * this.detail)); }
    const at = this.P.length / 3, w = nu + 1, count = w * (nv + 1), n = new Float32Array(count * 3), p = this.P;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const q = fn(i / nu, j / nv), b = q[5] || bones, c = q[6] || color || WHITE;
      p.push(q[0], q[1], q[2]); this.U.push(q[3] || 0, q[4] || 0); this.C.push(c.r, c.g, c.b);
      let sum = 0; for (const e of b) sum += e[1];
      for (let k = 0; k < 4; k++) { this.J.push(b[k] ? b[k][0] : 0); this.W.push(b[k] ? b[k][1] / sum : 0); }
    }
    const o = at * 3, tri = (a, b, c) => {
      const A = o + a * 3, B = o + b * 3, D = o + c * 3, ux = p[B] - p[A], uy = p[B + 1] - p[A + 1], uz = p[B + 2] - p[A + 2], vx = p[D] - p[A], vy = p[D + 1] - p[A + 1], vz = p[D + 2] - p[A + 2];
      const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; if (x * x + y * y + z * z < 1e-20) return;
      for (const k of [a, b, c]) { n[k * 3] += x; n[k * 3 + 1] += y; n[k * 3 + 2] += z; } this.I.push(at + a, at + b, at + c);
    };
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * w + i; tri(a, a + w, a + 1); tri(a + 1, a + w, a + w + 1); }
    if (closed) for (let j = 0; j <= nv; j++) for (let k = 0; k < 3; k++) { const a = j * w * 3 + k, b = a + nu * 3; n[a] = n[b] = n[a] + n[b]; }
    for (const j of [0, nv]) { // closed ends share one normal
      const a = j * w; if (hypot(p[o + a * 3] - p[o + (a + (nu >> 1)) * 3], p[o + a * 3 + 1] - p[o + (a + (nu >> 1)) * 3 + 1], p[o + a * 3 + 2] - p[o + (a + (nu >> 1)) * 3 + 2]) > 1e-6) continue;
      for (let k = 0; k < 3; k++) { let s = 0; for (let i = 0; i <= nu; i++) s += n[(a + i) * 3 + k]; for (let i = 0; i <= nu; i++) n[(a + i) * 3 + k] = s; }
    }
    for (let i = 0; i < count; i++) { const l = hypot(n[i * 3], n[i * 3 + 1], n[i * 3 + 2]) || 1; this.N.push(n[i * 3] / l, n[i * 3 + 1] / l, n[i * 3 + 2] / l); }
  }
  // A tube along at(v); radius(v, angle) gives [side, up]; up is the rough "outside" direction.
  tube(nu, nv, at, radius, up, opt = {}) {
    if (!opt.exact) { nu = max(min(nu, 5), Math.round(nu * this.detail)); nv = max(min(nv, 3), Math.round(nv * this.detail)); }
    const f = frames(at, nv, up), arc = opt.open;
    this.grid(nu, nv, (u, v) => {
      const [c, B, N] = f[Math.round(v * nv)], a = arc ? 0 : (u * 2 - 1) * PI, [r, h] = radius(v, a), s = arc ? (u * 2 - 1) * r : sin(a) * r, k = arc ? (1 - (u * 2 - 1) ** 2) * h : cos(a) * h, uv = opt.uv || [1, 1], o = opt.shift || 0;
      return [c[0] + B[0] * s + N[0] * k, c[1] + B[1] * s + N[1] * k, c[2] + B[2] * s + N[2] * k, opt.plain ? PLAIN[0] : u * uv[0] + o, opt.plain ? PLAIN[1] : v * uv[1] + o, opt.weigh?.(v, c)];
    }, { closed: !arc, color: opt.color, bones: opt.bones, exact: true });
  }
  ball(cx, cy, cz, rx, ry, rz, nu, nv, opt) { this.grid(nu, nv, (u, v) => { const a = (u * 2 - 1) * PI, b = v * PI; return [cx + sin(a) * sin(b) * rx, cy + cos(b) * ry, cz + cos(a) * sin(b) * rz, ...(opt.uv ? [u * opt.uv[0], v * opt.uv[1]] : PLAIN)]; }, { closed: true, ...opt }); }
  geometry() {
    const g = new THREE.BufferGeometry(), f = (a, k) => new THREE.Float32BufferAttribute(a, k);
    g.setAttribute('position', f(this.P, 3)); g.setAttribute('normal', f(this.N, 3)); g.setAttribute('uv', f(this.U, 2)); g.setAttribute('color', f(this.C, 3));
    g.setAttribute('skinIndex', new THREE.Uint8BufferAttribute(this.J, 4)); g.setAttribute('skinWeight', f(this.W, 4)); g.setIndex(this.I);
    return g;
  }
}
const WHITE = new THREE.Color(1, 1, 1);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = a => { const l = hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
function frames(at, nv, up) {
  const out = [];
  for (let j = 0; j <= nv; j++) {
    const v = j / nv, a = at(max(0, v - .02)), b = at(min(1, v + .02)), T = unit([b[0] - a[0], b[1] - a[1], b[2] - a[2]]), c = at(v), B = unit(cross(typeof up === 'function' ? up(c, v) : up, T)); out.push([c, B, cross(T, B)]);
  }
  return out;
}

/* ── One person ───────────────────────────────────────── */
const crowd = new WeakMap(); // who else is in this scene, so that hands can meet
const EYE = 1.7, HS = 1.06, SHOULDER = 1.415, ELBOW = 1.145, WRIST = .9, HIP = .92, KNEE = .5, ANKLE = .085;
const BONES = [['hips', -1, 0, .95, 0], ['spine', 0, 0, 1.06, 0], ['chest', 1, 0, 1.2, 0], ['neck', 2, 0, 1.49, -.012], ['head', 3, 0, 1.6, -.005], ['lid', 4, 0, EYE, .08], ['hairA', 4, 0, 1.64, -.05], ['hairB', 6, 0, 1.44, -.08],
  ['arm0', 2, -1, SHOULDER, 0], ['fore0', 8, -1, ELBOW, 0], ['hand0', 9, -1, WRIST, 0], ['fa0', 10, -1, WRIST - .088, 0], ['fb0', 11, -1, WRIST - .125, 0],
  ['arm1', 2, 1, SHOULDER, 0], ['fore1', 13, 1, ELBOW, 0], ['hand1', 14, 1, WRIST, 0], ['fa1', 15, 1, WRIST - .088, 0], ['fb1', 16, 1, WRIST - .125, 0],
  ['leg0', 0, -2, HIP, 0], ['shin0', 18, -2, KNEE, 0], ['foot0', 19, -2, ANKLE, 0], ['leg1', 0, 2, HIP, 0], ['shin1', 21, 2, KNEE, 0], ['foot1', 22, 2, ANKLE, 0]];
const B = Object.fromEntries(BONES.map((b, i) => [b[0], i]));

const widths = fem => [fem ? .163 : .192, fem ? .084 : .092]; // shoulders and hips
function makeSkeleton(body, fem) {
  const [sx, lx] = widths(fem);
  const bones = BONES.map(([name, , x, y, z]) => { const b = new THREE.Bone(); b.name = name; b.userData.at = [abs(x) === 1 ? x * sx : x / 2 * lx, y, z]; return b; });
  BONES.forEach(([, p], i) => { const a = bones[i].userData.at, q = p < 0 ? [0, 0, 0] : bones[p].userData.at; bones[i].position.set(a[0] - q[0], a[1] - q[1], a[2] - q[2]); (p < 0 ? body : bones[p]).add(bones[i]); });
  body.updateMatrixWorld(true); return new THREE.Skeleton(bones);
}
// All shapes of one person at one detail level: { skin, eyes, hair, coat, jeans, knit, trim } geometries.
function shapes(look, level) {
  const L = LEVELS[level], fem = look.hair === 'long', rnd = seeded(fem ? 41 : 17), tint = (c, k = 1) => new THREE.Color(c).multiplyScalar(k), [sx, lx] = widths(fem);
  const skin = new Sheet(L.skin), eyes = new Sheet(L.eyes), hair = new Sheet(L.hair), coat = new Sheet(L.coat), jeans = new Sheet(L.jeans), knit = new Sheet(L.knit), trim = new Sheet(L.trim);

  /* Head: rings from the crown down, then nose, brow, cheeks and lips are pushed out. y = 0 is eye level. */
  const w = fem ? curve([-.121, 0], [-.117, .019], [-.106, .033], [-.088, .046], [-.06, .058], [-.03, .0665], [0, .0705], [.03, .0735], [.06, .073], [.09, .062], [.11, .043], [.122, .02], [.126, 0])
    : curve([-.125, 0], [-.121, .024], [-.11, .041], [-.088, .0545], [-.06, .063], [-.03, .068], [0, .0715], [.03, .0745], [.06, .074], [.09, .063], [.11, .044], [.122, .02], [.126, 0]);
  const bot = fem ? -.121 : -.125, zf = curve([bot, .05], [bot + .005, .073], [-.108, .083], [-.098, .0855], [-.084, .0815], [-.07, .0855], [-.05, .0865], [-.03, .085], [-.005, .0815], [.012, .0845], [.028, .089], [.05, .0885], [.075, .077], [.1, .054], [.118, .022], [.126, -.012]);
  const zb = curve([bot, .05], [bot + .005, .03], [-.1, .002], [-.08, -.025], [-.05, -.058], [-.02, -.082], [.02, -.097], [.05, -.099], [.08, -.089], [.105, -.064], [.12, -.034], [.126, -.012]);
  const pw = (v, e) => sign(v) * pow(abs(v), e);
  const bumps = (x, y) => {
    const X = abs(x), bridge = smooth(.02, -.03, y) * smooth(-.047, -.037, y), nw = mix(.0055, .0085, smooth(0, -.035, y));
    return bridge * (fem ? .0145 : .0165) * exp(-x * x / (2 * nw * nw)) + bump(x, y, 0, -.036, .0065, .0055) * .0045 + bump(X, y, .0115, -.039, .0042, .0045) * .0065
      - bump(X, y, .031, .001, .0135, .0105) * .0085 + bump(X, y, .03, .021, .016, .006) * (fem ? .0015 : .0035) + bump(X, y, .042, -.031, .015, .013) * (fem ? .0055 : .004)
      + bump(X, y, .006, -.0605, .0095, .0032) * .0034 + bump(x, y, 0, -.0735, .0115, .0036) * .0046 - bump(x, y, 0, -.0668, .018, .0013) * .0022 - bump(X, y, .027, -.0625, .004, .004) * .0018 + bump(x, y, 0, -.1, .013, .009) * .003;
  };
  const headAt = (a, y, off = 0) => {
    const s = sin(a), c = cos(a), F = zf(y), K = zb(y), m = mix(K, F, .46), W = w(y) + off, x = pw(s, .94) * W, z = m + pw(c, .9) * ((c > 0 ? F - m : m - K) + off);
    return [x, y, off ? z : z + (c > 0 ? bumps(x, y) * smooth(0, .3, c) : 0)];
  };
  const faceZ = (x, y) => { const F = zf(y), m = mix(zb(y), F, .46), s = pow(min(.999, abs(x) / w(y)), 1 / .94); return m + pow(sqrt(1 - s * s), .9) * (F - m) + bumps(x, y); };
  const H = (p, u, v, wt, c) => [p[0] * HS, EYE + p[1] * HS, p[2] * HS, u, v, wt, c], onHead = [[B.head, 1]];
  const rows = curve([0, .126], [.05, .121], [.16, .085], [.27, .04], [.5, -.02], [.8, -.078], [.95, bot + .007], [1, bot]);
  skin.grid(62, look.hat ? 50 : 54, (u, v) => { const t = u * 2 - 1, a = PI * sign(t) * (.42 * abs(t) + .58 * pow(abs(t), 2.1)), p = headAt(a, rows(look.hat ? mix(.13, 1, v) : v)), front = cos(a) > -.2; return H(p, front ? .5 + p[0] / FW : PLAIN[0], front ? .5 + p[1] / FH : PLAIN[1]); }, { closed: true, bones: onHead });
  for (const s of [-1, 1]) { // ears
    const ear = tint('#ffd9cc');
    skin.grid(12, 9, (u, v) => { const a = (u * 2 - 1) * PI, b = v * PI, y = cos(b), r = sin(b), dish = s * sin(a) > 0 ? 1 - .75 * exp(-((y * y + cos(a) ** 2 * r * r) / .3)) : 1; const z = cos(a) * r * .0165 * (1 - .28 * smooth(0, -1, y)); return H([s * .0725 + sin(a) * r * .0075 * dish + s * (z < 0 ? -z * .55 : 0), y * .03 - .014, -.008 + z + y * -.005], ...PLAIN); }, { closed: true, color: ear, bones: onHead });
  }
  skin.grid(20, 8, (u, v) => { const a = (u * 2 - 1) * PI, r = (fem ? .0425 : .0535) * (1 + .22 * v * v + .1 * (1 - v) ** 3), y = mix(1.625, 1.45, v); return [sin(a) * r, y, cos(a) * r * 1.02 - .012 + .012 * (1 - v), ...PLAIN, [[B.head, smooth(1.52, 1.6, y)], [B.neck, 1.001 - smooth(1.52, 1.6, y)]]]; }, { closed: true, color: tint('#efe4de') });

  /* Eyes: a curved almond, a lid that slides down over it, and lashes along the lid. */
  const EX = .0325, HW = fem ? .0172 : .0162, up = t => (fem ? .0092 : .0078) * pow(max(0, 1 - pow(abs(t + .08) / 1.08, 2.3)), .8) + .0014 * t, low = t => -(fem ? .0062 : .0058) * pow(max(0, 1 - pow(abs(t), 2.4)), .85) + .0014 * t;
  const OPEN = fem ? .0156 : .0138, dome = (t, y) => .0012 + .0034 * max(0, 1 - t * t * .9 - (y / .011) ** 2 * .35), dark = tint('#1c100c');
  for (const s of [-1, 1]) {
    const X = t => s * (EX + t * HW), eyeAt = (t, y, o) => [X(t), y, faceZ(X(t), y * .8) + o], T = u => s > 0 ? u * 2 - 1 : 1 - u * 2;
    eyes.grid(14, 8, (u, v) => { const t = T(u), y = mix(up(t), low(t), v); return H(eyeAt(t, y, dome(t, y)), .5 + s * t * .5, .5 + y / (2 * HW)); }, { bones: onHead });
    const lid = (t, d, y, o, c) => H([X(t), y, faceZ(X(t), up(t) * .8) + dome(t, up(t) * .3) + o], ...PLAIN, [[B.head, 1.0001 - d], [B.lid, d + .0001]], c);
    skin.grid(14, 6, (u, v) => { const t = T(u), span = (up(t) - low(t)) / OPEN, o = sin(v * PI * .85) * .0022, d = v < .25 ? 0 : (v - .25) / .75; return lid(t, clamp(d * span), up(t) + mix(.0042, -.0012, v) * (1 - t * t * .6), o - (1 - v) * .0016); }, { color: tint(fem ? '#d3a190' : '#dcb3a2') });
    skin.grid(12, 3, (u, v) => { const t = T(u), y = low(t) - v * .0026 + .0004; return H(eyeAt(t, y, dome(t, low(t)) * .9 + sin(v * PI) * .0009 - v * .0012), ...PLAIN); }, { color: tint('#f3cfc3'), bones: onHead });
    trim.grid(14, 3, (u, v) => { const t = T(u), span = (up(t) - low(t)) / OPEN, wing = fem ? smooth(.45, 1, t) * .0026 : 0, th = (fem ? .0021 : .0013) * (1 - .6 * smooth(-.4, -1, t)); return lid(t + (v > .5 ? wing * 40 * (v - .5) * .5 : 0), clamp(span), up(t) - .0008 + (v - .55) * th * -1 + (1 - v) * wing * .8, .0012 + sin(v * PI) * .0013); }, { color: dark });
  }

  /* Hair */
  const strand = new THREE.Color(look.hairColor).multiplyScalar(.3), shadeOf = () => { const k = .72 + rnd() * .62; return strand.clone().multiplyScalar(k).offsetHSL((rnd() - .5) * .015, 0, 0); }, under = strand.clone().multiplyScalar(.5);
  const line = HAIRLINE;
  const cover = (a, y) => .0085 * smooth(-.004, .022, y - line(abs(a))) - .0015, tilt = -.23;
  if (!look.hat || !fem) hair.grid(40, 16, (u, v) => { const a = (u * 2 - 1) * PI, y = mix(.1262, line(abs(a)), pow(v, .8)); return H(headAt(a, min(.1259, y), cover(a, y) + .0005), u * 7, v); }, { closed: true, color: under, bones: onHead });
  const lock = (at, width, lift, n, out, weigh, color) => hair.tube(2, max(4, Math.round(n * L.rows)), at, v => { const k = pow(sin(PI * min(1, .05 + v * .95)), .6) * (1 - .25 * v); return [width * k, lift * k]; }, out, { open: true, exact: true, uv: [width * 9, 1], shift: rnd(), weigh, color });
  const outward = p => [p[0], (p[1] - EYE - .01) * .8, p[2] + .01];
  if (!fem) {
    // Short and layered: swept back and to the side on top, combed down at the sides and back.
    const n = L.short, fat = sqrt(680 / n) * .92;
    for (let i = 0; i < n; i++) {
      const y = 1 - (i + .5) / n * 1.62, g = i * 2.39996 + rnd() * .3, r = sqrt(1 - y * y); let d = [sin(g) * r, y, cos(g) * r];
      const world = (q, l) => [q[0] * .0785 * l, .018 + q[1] * .1115 * l, -.006 + q[2] * .0985 * l], a0 = Math.atan2(d[0], d[2]), p0 = world(d, 1);
      if (p0[1] < line(abs(a0)) + .004 || (look.hat && p0[1] > .04 - p0[2] * tilt)) continue;
      const top = smooth(.3, .72, d[1]), front = smooth(.15, .8, d[2]) * top, side = .55 + rnd() * .35, flow = [mix(0, side, top) + (rnd() - .5) * .3, mix(-.9, .1, top), mix(-.55, -1, top) + (rnd() - .5) * .25];
      const len = mix(.3, .74, top) * (.8 + rnd() * .4), lift = mix(.035, .1, top) + front * (.13 + rnd() * .07), pts = [], steps = 6;
      for (let k = 0; k <= steps; k++) {
        const t = k / steps, l = 1.02 + lift * pow(sin(PI * min(1, t * .8 + .06)), .9) + t * .025 * rnd(), p = world(d, l); if (k > 2 && p[1] < line(abs(Math.atan2(p[0], p[2]))) - .006 - (p[2] < -.03 ? rnd() * .018 : 0)) break;
        pts.push([p[0] * HS, EYE + p[1] * HS, p[2] * HS]); const dot = flow[0] * d[0] + flow[1] * d[1] + flow[2] * d[2], f = unit([flow[0] - d[0] * dot, flow[1] - d[1] * dot, flow[2] - d[2] * dot]), h = len / steps; d = unit([d[0] + f[0] * h, d[1] + f[1] * h, d[2] + f[2] * h]);
      }
      if (pts.length < 4) continue; lock(path(pts), mix(.0066, .0088, top) * (.75 + rnd() * .5) * pts.length / 7 * fat, .0028, 6, outward, () => onHead, shadeOf());
    }
    // The front row rises from the hairline and falls back to the side.
    if (!look.hat) for (let i = 0; i < L.front; i++) {
      const a = mix(-1.12, 1.12, (i + rnd()) / L.front), k = 1 - smooth(.6, 1.1, abs(a)), y0 = line(abs(a)) + .001 + rnd() * .01, sweep = .028 + rnd() * .014, h = (.026 + rnd() * .016) * k + .006, p0 = headAt(a, y0, .001), pts = [];
      for (let j = 0; j <= 5; j++) { const t = j / 5, y = min(.1215, y0 + t * (.05 - .012 * k)), q = headAt(a, y, .004 + .004 * sin(t * PI)); pts.push([(q[0] + sweep * t * t * k + (1 - k) * sign(a) * .002) * HS, EYE + (y + h * sin(t * PI * .72)) * HS, (mix(p0[2], q[2], t) - .012 * t + .006 * sin(t * PI) * k) * HS]); }
      lock(path(pts), (.0062 + rnd() * .004) * sqrt(110 / L.front), .0028, 7, outward, () => onHead, shadeOf());
    }
  } else {
    // Long: parted in the middle, over the shoulders in front, down the back behind.
    const start = look.hat ? .082 : .12, points = (a, out, end, wave, front) => {
      const s = sign(a) || 1, A = abs(a), low = max(A, 1.12), b = smooth(1.3, PI, A), head = (q, y, o) => { const p = headAt(s * q, y, o + out); return [p[0], p[1], p[2]]; };
      const p = [head(max(.12, A * (look.hat ? 1 : .5 + .5 * smooth(1, 3, A))), start, look.hat ? .008 : .006), head(mix(A, low, look.hat ? .35 : .15), .055, .012), head(mix(A, low, .85), .008, .014), head(low + .06, -.055, .022 + (front ? .004 : 0))];
      if (front) p.push([s * (.108 + out), -.15, .052], [s * (.12 + out), -.225, .1 + out], [s * (.103 + out * .6), -.31, .142 + out], [s * (.098 - out * .4), end, .148 + out]);
      else { const x = s * mix(.128, 0, b), k = smooth(1.1, 1.95, A); p.push([x * .84, -.14, -mix(.05, .125, k) - out], [x * 1.05, -.225, -mix(.088, .139, k) - out], [x * 1.1, -.32, -mix(.122, .142, k) - out], [x * .95, end, -mix(.128, .14, k) - out]); }
      return p.map(([x, y, z], i) => { const k = i < 3 ? 0 : (i - 2) / 5, q = sin(i * 1.9 + wave) * .011 * k; return [(x + q) * HS, EYE + y * HS, (z + (front ? abs(q) * .5 : -abs(q) * .5)) * HS]; });
    };
    const fall = v => [[B.head, 1.0001 - smooth(.3, .56, v)], [B.hairA, smooth(.3, .56, v) * (1 - smooth(.62, .95, v))], [B.hairB, smooth(.62, .95, v)]];
    const sheetPath = Array.from({ length: 27 }, (_, i) => { const a = mix(1.16, 2 * PI - 1.16, i / 26); return path(points(a > PI ? a - 2 * PI : a, -.004, -.4, 0, false)); });
    hair.grid(26, 14, (u, v) => [...sheetPath[Math.round(u * 26)](v), u * 5, v, fall(v)], { color: under });
    for (const s of [-1, 1]) { const f = Array.from({ length: 7 }, (_, i) => path(points(s * mix(.66, 1.4, (s > 0 ? i : 6 - i) / 6), -.003, -.36, 0, true))); hair.grid(6, 14, (u, v) => [...f[Math.round(u * 6)](v), u, v, fall(v)], { color: under }); }
    const n = L.long, fat = sqrt(210 / n);
    for (let i = 0; i < n; i++) {
      const front = i % 5 < 2, s = i % 2 ? 1 : -1, a = s * (front ? .58 + rnd() * .8 : 1.12 + rnd() * (PI - 1.12)), pts = points(a, rnd() * .011, (front ? -.36 : -.415) + (rnd() - .5) * .085, floor(abs(a) * 4) * .9 + rnd() * .5, front);
      lock(path(pts), (.0085 + rnd() * .006) * fat, .0036, 13, (c, v) => { const o = outward(c); return v > .45 ? [o[0] * .8, 0, front ? .09 : -.1] : o; }, fall, shadeOf());
    }
    if (!look.hat) for (let i = 0; i < L.long * .4; i++) { const s = i % 2 ? 1 : -1, z = mix(.066, -.085, rnd()), pts = []; for (let k = 0; k <= 6; k++) { const t = k / 6, g = t * 1.35, y = .02 + cos(g) * .113, h = headAt(s * mix(.25, 1.35 - z * 4, .5), min(.12, y), .012); pts.push([s * sin(g) * .084 * HS, EYE + (y + .004) * HS, (z * cos(g * .4) + (h[2] > 0 ? .004 : -.004)) * HS]); } lock(path(pts), .009 * fat, .003, 7, outward, () => onHead, shadeOf()); }
  }
  if (look.hat) {
    // Ribbed beanie with a folded cuff and a pompom.
    const c = tint(look.hat), hatAt = (a, y, r) => { const x = sin(a) * .0965 * r, z = cos(a) * .1165 * r; return [x, .046 + y * cos(tilt) - z * sin(tilt), -.006 + y * sin(tilt) + z * cos(tilt)]; };
    const rib = a => 1 + (level === 'high' ? .009 : 0) * cos(a * 26);
    knit.grid(78, 13, (u, v) => { const a = (u * 2 - 1) * PI, b = v * PI / 2, f = 1 + .012 * sin(a * 3 + v * 5) * sin(v * PI); return H(hatAt(a, cos(b) * .118 * f, pow(sin(b), .82) * mix(1, rib(a), v) * f), u * 13, v * 5); }, { closed: true, color: c, bones: onHead });
    knit.grid(78, 8, (u, v) => { const a = (u * 2 - 1) * PI, t = v * PI * 1.5 - .95; return H(hatAt(a, .012 + cos(t) * .029, 1.035 + sin(t) * .072 * rib(a) + .02 * (rib(a) - 1) * 8), u * 13, v * 1.5); }, { closed: true, color: tint(look.hat, .9), bones: onHead });
    const top = hatAt(0, .148, 0), wool = tint('#fbf3e2');
    knit.ball(top[0], EYE + top[1] * HS, top[2] * HS, ...(L.tufts ? [.03, .029, .03] : [.038, .036, .038]), 14, 10, { uv: [4, 3], color: tint(L.tufts ? '#cdbfa8' : '#fbf3e2'), bones: onHead });
    for (let i = 0; i < L.tufts; i++) { const y = 1 - (i + .5) * 2 / L.tufts, g = i * 2.39996, r = sqrt(max(0, 1 - y * y)), d = [sin(g) * r, y, cos(g) * r], l = .037 + rnd() * .006, o = [top[0], EYE + top[1] * HS, top[2] * HS], j = [rnd() - .5, rnd() - .5, rnd() - .5]; knit.tube(3, 2, v => [0, 1, 2].map(k => o[k] + d[k] * mix(.02, l, v) + j[k] * .012 * v * v), v => [.0105 * (1 - v * .8), .0105 * (1 - v * .8)], abs(y) > .9 ? [1, 0, 0] : [0, 1, 0], { plain: true, exact: true, color: tint('#fbf3e2', .95 + rnd() * .5), bones: onHead }); }
  }

  /* Jacket */
  const cw = fem ? curve([.8, .18], [.88, .175], [.96, .16], [1.07, .137], [1.18, .141], [1.28, .153], [1.36, .166], [1.4, .168], [1.44, .138], [1.47, .092], [1.5, .07]) : curve([.83, .175], [.9, .173], [1, .164], [1.1, .158], [1.22, .174], [1.32, .194], [1.38, .208], [1.42, .203], [1.452, .165], [1.48, .108], [1.5, .078]);
  const cf = fem ? curve([.8, .122], [.9, .118], [1.07, .103], [1.17, .114], [1.27, .134], [1.34, .126], [1.41, .098], [1.46, .078], [1.5, .066]) : curve([.83, .122], [.95, .118], [1.1, .117], [1.25, .13], [1.34, .126], [1.42, .102], [1.465, .082], [1.5, .072]);
  const cb = fem ? curve([.8, .132], [.9, .13], [1.07, .096], [1.2, .108], [1.33, .114], [1.42, .1], [1.5, .078]) : curve([.83, .126], [.95, .12], [1.1, .112], [1.28, .128], [1.38, .122], [1.45, .1], [1.5, .084]);
  const hem = fem ? .8 : .83, folds = (a, y) => L.fold * (.0042 * sin(a * 3 + y * 34) * smooth(1.25, 1, y) + .0034 * sin(a * 5 - y * 51 + 1) * (1 - smooth(.95, 1.35, y)) + .0026 * sin(y * 68 + cos(a) * 3) * bump(0, y, 0, fem ? 1.07 : 1.02, 1, .07));
  const torsoAt = (a, y, off = 0) => { const s = sin(a), c = cos(a), o = off + folds(a, y); return [pw(s, .88) * (cw(y) + o), y, pw(c, .88) * ((c > 0 ? cf(y) : cb(y)) + o) - .008]; };
  const torsoBones = p => { const y = p[1], a = smooth(.98, 1.12, y), b = smooth(1.1, 1.26, y), leg = .62 * smooth(.95, hem, y), side = smooth(-.07, .07, p[0]); return leg > 0 ? [[B.hips, 1 - leg], [B.leg1, leg * side], [B.leg0, leg * (1 - side)]] : [[B.hips, 1.0001 - a], [B.spine, a * (1 - b)], [B.chest, a * b]]; };
  const jacket = tint(look.jacket), seam = tint(look.jacket, .72);
  coat.grid(44, 36, (u, v) => { const a = (u * 2 - 1) * PI, y = mix(1.5, hem, v), p = torsoAt(a, y, v > .985 ? -.012 : 0); return [...p, u * 12, y * 12, torsoBones(p)]; }, { closed: true, color: jacket });
  // Raised panels follow the body: pockets, front, hem.
  const panel = (sheet, a0, a1, y1, y0, off, nu, nv, color, uv = 12) => sheet.grid(nu, nv, (u, v) => { const e = min(1, min(u, 1 - u, v, 1 - v) * 8), y = mix(y1, y0, v), p = torsoAt(mix(a0, a1, u), y, mix(-.002, off, e)); return [...p, u * (a1 - a0) * uv / 6.3 * 1, y * uv, torsoBones(p)]; }, { color });
  panel(coat, -.13, .13, 1.43, hem + .002, .006, 6, 34, jacket); if (level !== 'light') panel(coat, -PI, PI, hem + .045, hem, .005, 48, 8, seam);
  for (const s of [-1, 1]) {
    const a0 = s > 0 ? .52 : -1.12, y = fem ? .985 : 1.03; if (level !== 'light') panel(coat, a0, a0 + .6, y, y - .125, .006, 10, 10, jacket); panel(coat, a0 - .02, a0 + .62, y + .012, y - .03, .011, 10, 8, seam);
    if (!fem) { const b0 = s > 0 ? .3 : -.86; panel(coat, b0, b0 + .56, 1.29, 1.255, .008, 8, 8, seam); }
  }
  const button = (a, y, r, off, c) => { const p = torsoAt(a, y, off); trim.ball(p[0], p[1], p[2], r, r, r * .42, 12, 6, { color: c, bones: torsoBones(p) }); };
  if (fem) for (let i = 0; i < 6; i++) button(0, 1.36 - i * .098, .0115, .008, tint('#5b3a26'));
  else { panel(trim, -.022, .022, 1.42, hem + .01, .0095, 4, 34, tint('#b9b4a8')); const p = torsoAt(0, 1.385, .014); trim.ball(p[0], p[1], p[2], .0055, .013, .003, 8, 6, { color: tint('#d8d2c4'), bones: torsoBones(p) }); }
  for (const s of [-1, 1]) button(s * .82, (fem ? .985 : 1.03) - .016, .0075, .013, tint(fem ? '#5b3a26' : '#b9b4a8'));
  // Turned-down collar, open at the front.
  { const open = .42, r = curve([0, .1], [.25, .115], [.45, .127], [.6, .139], [1, .152]), h = curve([0, 1.455], [.25, 1.5], [.45, 1.532], [.56, 1.53], [1, 1.452]);
    for (const [k, c] of [[0, jacket], [1, seam]]) coat.grid(26, 10, (u, v) => { const q = k ? 1 - v : v, a = mix(-PI + 0, PI, u), b = a + PI, A = mix(open, 2 * PI - open, u), pt = smooth(0, .14, min(u, 1 - u)), R = r(q) * (fem ? .87 : .95) - k * .0035, y = h(q) - (fem ? .02 : .008) - (1 - pt) * .035 - (q > .5 ? (1 - pt) * .02 * (q - .5) * 2 : 0); return [sin(A) * R * 1.06, y - k * .002, cos(A) * R * .93 - .012, u * 10, q * 2.2, [[B.chest, .8], [B.neck, .2]]]; }, { color: c }); }

  /* Sleeves and hands */
  const sleeve = fem ? curve([0, .05], [.06, .0525], [.2, .05], [.5, .044], [.75, .04], [1, .034]) : curve([0, .058], [.06, .0605], [.2, .0575], [.5, .052], [.75, .047], [1, .04]);
  const HK = fem ? .92 : 1.04;
  for (const i of [0, 1]) {
    const s = i ? 1 : -1, X = s * sx, arm = B['arm' + i], fore = B['fore' + i], hand = B['hand' + i], fa = B['fa' + i], fb = B['fb' + i];
    const bend = y => { const k = smooth(ELBOW + .055, ELBOW - .055, y); return [[arm, 1.0001 - k], [fore, k]]; }, mid = SHOULDER - .012, dome = .046, end = WRIST - .008;
    coat.grid(16, 32, (u, v) => {
      const a = (u * 2 - 1) * PI, g = v < .2 ? v / .2 * PI / 2 : 0, y = v < .2 ? mid + dome * cos(g) : mix(mid, end, (v - .2) / .8), q = (SHOULDER - y) / (SHOULDER - end), cap = v < .2 ? sin(g) : 1, near = bump(0, y, 0, ELBOW, 1, .06), wr = L.fold * (.003 * sin(y * 115 + cos(a) * 2.2) * near + .003 * sin(y * 62 + a * 2 + i) * smooth(0, .3, q) + .004 * sin(y * 95 + a) * smooth(.78, .92, q) * smooth(1, .95, q));
      const r = (sleeve(clamp(q)) + wr) * cap; return [X + sin(a) * r, y, cos(a) * r * 1.06, u * 4, y * 12, bend(y)];
    }, { closed: true, color: jacket });
    coat.grid(16, 6, (u, v) => { const a = (u * 2 - 1) * PI, r = (fem ? .0355 : .0415) + .0035 * sin(v * PI) + .001 * cos(a * 12) - (v > .9 ? .009 : 0), y = mix(end + .045, end - .004, v); return [X + sin(a) * r, y, cos(a) * r * 1.04, u * 3, v * .6, [[fore, 1]]]; }, { closed: true, color: seam });
    // Palm faces the body, thumb forwards. Four fingers bend together at two joints.
    const pw2 = curve([0, .021], [.3, .024], [.65, .036], [1, .037]), pt2 = curve([0, .0165], [.35, .0165], [.8, .0145], [1, .011]);
    skin.grid(14, 9, (u, v) => { const a = (u * 2 - 1) * PI, k = v > .93 ? .8 : 1; return [X + sin(a) * pt2(v) * HK * k, WRIST + .02 - v * .112 * HK, cos(a) * pw2(v) * HK * k, ...PLAIN]; }, { closed: true, bones: [[hand, 1]] });
    [[.0275, .062, .0082], [.0095, .069, .0085], [-.0085, .065, .0082], [-.0255, .051, .0072]].forEach(([z, len, r]) => {
      const y0 = WRIST - .08 * HK; skin.tube(7, 8, v => [X - s * .004 * v * v, y0 - (len + .012) * v * HK, (z + (z * .1) * v) * HK], v => { const k = v > .86 ? sqrt(max(0, 1 - ((v - .86) / .14) ** 2)) : 1 + .07 * exp(-((v - .52) ** 2) / .004); return [r * 1.1 * HK * k * (1 - v * .14), r * 1.1 * HK * k * (1 - v * .14)]; }, [0, 0, 1], { plain: true, color: tint('#fff0ea'), weigh: v => { const q = smooth(.05, .28, v), p = smooth(.45, .62, v); return [[hand, 1.0001 - q], [fa, q * (1 - p)], [fb, q * p]]; } });
    });
    const th = path([[X - s * .004, WRIST - .012, .014 * HK], [X - s * .012, WRIST - .04, .035 * HK], [X - s * .015, WRIST - .068 * HK, .046 * HK], [X - s * .014, WRIST - .092 * HK, .049 * HK]]);
    skin.tube(8, 8, th, v => { const k = (v > .82 ? sqrt(max(0, 1 - ((v - .82) / .18) ** 2)) : 1) * mix(.0135, .0088, v) * HK; return [k, k]; }, [s, 0, 0], { plain: true, bones: [[hand, 1]] });
  }

  /* Trousers and shoes */
  const denim = tint(fem ? '#44546e' : '#4b4d55');
  jeans.grid(28, 8, (u, v) => { const a = (u * 2 - 1) * PI, y = mix(.96, .8, v), k = v > .5 ? sqrt(max(0, 1 - ((v - .5) / .5) ** 2 * .96)) : 1; return [sin(a) * (fem ? .14 : .145) * k, y, cos(a) * .1 * k - .01, u * 8, y * 8]; }, { closed: true, color: denim, bones: [[B.hips, 1]] });
  const lr = fem ? curve([.12, .041], [.25, .047], [.36, .055], [.47, .054], [.53, .058], [.68, .069], [.8, .073], [.93, .064]) : curve([.075, .063], [.13, .06], [.25, .061], [.36, .067], [.47, .066], [.54, .068], [.68, .078], [.8, .08], [.93, .068]);
  const cuff = fem ? .13 : .078;
  for (const i of [0, 1]) {
    const s = i ? 1 : -1, X = s * lx, leg = B['leg' + i], shin = B['shin' + i], foot = B['foot' + i];
    const legBones = y => { const k = smooth(KNEE + .07, KNEE - .07, y), h = .75 * smooth(.86, .94, y); return [[B.hips, h + .0001], [leg, (1 - h) * (1 - k)], [shin, k]]; };
    const back = y => -.012 * bump(0, y, 0, .36, 1, .09) + .006 * bump(0, y, 0, .7, 1, .12) - .006;
    jeans.grid(16, 32, (u, v) => { const a = (u * 2 - 1) * PI, y = mix(.94, cuff, v), wr = .0034 * sin(y * 90 + cos(a) * 2) * bump(0, y, 0, .5, 1, .06) + .0045 * sin(y * 105 + a + i * 2) * smooth(.24, .12, y) * (fem ? .4 : 1) + .0024 * sin(y * 40 + a * 2) + (v > .97 ? -.004 : 0), r = lr(y) * (fem ? 1 : .94) + wr; return [X + sin(a) * r - s * .006 * smooth(.6, .1, y), y, cos(a) * r * 1.05 + back(y), u * 4, y * 8, legBones(y)]; }, { closed: true, color: denim });
    const fx = X - s * .004, hide = tint(fem ? '#6b3f2a' : '#4a3226'), sole = tint(fem ? '#3a261c' : '#d9cfbd'), long = fem ? .92 : 1.02;
    const top = curve([0, .05], [.12, .088], [.35, .098], [.55, .082], [.75, .062], [.92, .05], [1, .03]), wide = curve([0, .012], [.06, .028], [.2, .036], [.45, .038], [.7, .047], [.88, .041], [.96, .026], [1, .006]), zAt = v => mix(-.082, .182, v) * long, at = [[foot, 1]];
    trim.grid(14, 16, (u, v) => { const a = (u * 2 - 1) * PI, t = top(v), y = .022 + max(0, cos(a) * .5 + .5) * (t - .022) * (abs(a) > 2.4 ? .3 : 1); return [fx + pw(sin(a), .75) * wide(v), y, zAt(v)]; }, { closed: true, color: hide, bones: at });
    trim.grid(14, 16, (u, v) => { const a = (u * 2 - 1) * PI, c = cos(a); return [fx + pw(sin(a), .45) * (wide(v) + .004), .015 + pw(c, .35) * .014 + smooth(.8, 1, v) * .006, zAt(v) + (v < .03 ? -.003 : v > .97 ? .004 : 0)]; }, { closed: true, color: sole, bones: at });
    if (fem) trim.grid(16, 6, (u, v) => { const a = (u * 2 - 1) * PI, r = .05 - .003 * sin(v * PI) - (v < .1 ? .006 : 0); return [fx + sin(a) * r * .94, mix(.185, .06, v), cos(a) * r - .02, 0, 0, [[shin, 1.0001 - smooth(.13, .08, mix(.185, .06, v))], [foot, smooth(.13, .08, mix(.185, .06, v))]]]; }, { closed: true, color: hide });
    else if (level === 'high') for (let k = 0; k < 4; k++) trim.tube(5, 6, v => [fx + mix(-.02, .02, v), .087 - k * .009 + sin(v * PI) * .006, (.062 + k * .017) * long], () => [.0026, .0026], [0, 1, 0], { color: sole, bones: at });
  }

  /* Scarf: two loose turns round the neck and an end hanging in front. */
  const wool = tint(fem ? '#f6ead6' : '#d8c6a6'), wrap = [[B.chest, .55], [B.neck, .45]];
  for (const [y, r, thick, turn] of [[1.482, .083, .031, PI], [1.518, .077, .027, 2.7]]) knit.tube(12, 34, v => { const a = -v * PI * 2 + turn; return [sin(a) * r * 1.02, y - .017 * cos(a) + .006 * sin(a * 2 + turn), cos(a) * r * .98 - .008]; }, (v, a) => { const k = thick * (1 + .07 * sin(a * 4 + v * PI * 4) + .05 * sin(v * PI * 14)); return [k * 1.05, k]; }, c => [c[0], .001, c[2] + .008], { uv: [2.5, 9], color: wool, bones: wrap });
  const tx = fem ? .042 : -.045, tail = path([[tx * .7, 1.505, .095], [tx, 1.45, .128], [tx * 1.15, 1.36, .143], [tx * 1.2, 1.26, fem ? .148 : .141], [tx * 1.25, fem ? 1.17 : 1.12, .135]]);
  const hang = v => [[B.chest, v < .5 ? 1 : 1.4 - v * .8], [B.spine, v < .5 ? .0001 : v * .8 - .4]];
  knit.tube(12, 16, tail, (v, a) => [mix(.028, .036, smooth(0, .3, v)) + .002 * sin(v * 21), .0105 + .003 * cos(a * 3 + v * 6)], [0, 0, 1], { uv: [2.2, 4.5], color: wool, weigh: hang });
  const tip = tail(1); for (let k = 0; k < L.fringe; k++) { const x = tip[0] + (k - (L.fringe - 1) / 2) * .066 / L.fringe, j = (rnd() - .5) * .006; knit.tube(3, 3, v => [x + j * v, tip[1] - v * .042, tip[2] - .002], v => [.0235 / L.fringe * (1 - v * .5), .0026], [0, 0, 1], { color: wool, weigh: () => hang(1) }); }

  return Object.fromEntries(Object.entries({ skin, eyes, hair, coat, jeans, knit, trim }).map(([k, v]) => [k, v.geometry()]));
}
function materials(look, level) {
  const T = cloths(), fem = look.hair === 'long', scale = k => new THREE.Vector2(k, k), std = o => new THREE.MeshStandardMaterial({ vertexColors: true, ...o }), face = { vertexColors: true, map: faceTexture(look, fem, seeded(fem ? 5 : 3)), roughness: .56 };
  return {
    skin: level === 'high' ? new THREE.MeshPhysicalMaterial({ ...face, sheen: .35, sheenRoughness: .5, sheenColor: new THREE.Color('#ff9a78') }) : std(face),
    eyes: std({ map: eyeTexture(), roughness: .12, envMapIntensity: .8 }),
    hair: std({ ...T.hair, roughness: .42, normalScale: scale(.7), side: THREE.DoubleSide, envMapIntensity: 1.3 }),
    coat: std({ ...T.wool, roughness: .88, normalScale: scale(.8), side: THREE.DoubleSide }),
    jeans: std({ ...T.denim, roughness: .85, normalScale: scale(.6) }),
    knit: std({ ...T.knit, roughness: .95, normalScale: scale(1.1) }),
    trim: std({ roughness: .42 }),
  };
}
const CASTS = ['skin', 'coat', 'jeans']; // head and hands, body and arms, legs

// tier.name: 'high', 'mid' or 'light' (fewer triangles, same skeleton and moves).
export function makePerson(look, scene, tier) {
  let level = levelOf(tier);
  const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  const fem = look.hair === 'long', SIZE = fem ? .955 : 1, skeleton = makeSkeleton(body, fem), b = Object.fromEntries(skeleton.bones.map(x => [x.name, x])), meshes = {};
  { const G = shapes(look, level), M = materials(look, level); for (const k in G) { const m = meshes[k] = new THREE.SkinnedMesh(G[k], M[k]); m.castShadow = CASTS.includes(k); m.receiveShadow = true; m.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.1, 0), 1.9); body.add(m); m.bind(skeleton); } }
  body.scale.setScalar(SIZE); scene.add(root);
  if (!crowd.has(scene)) crowd.set(scene, []); const all = crowd.get(scene), self = { root }; all.push(self);
  const arms = [b.arm0, b.arm1], fores = [b.fore0, b.fore1], hands = [b.hand0, b.hand1], fas = [b.fa0, b.fa1], fbs = [b.fb0, b.fb1], legs = [b.leg0, b.leg1], shins = [b.shin0, b.shin1], feet = [b.foot0, b.foot1];
  // Joint angles for this frame, [left, right]. ax: arm forward (-), az: arm out, ex: elbow, ez: elbow sideways, ty: hand twist, c: finger curl, h: hip forward, k: knee, lz: leg out, f: foot.
  const J = { ax: [0, 0], az: [0, 0], ay: [0, 0], ex: [0, 0], ez: [0, 0], ty: [0, 0], c: [0, 0], h: [0, 0], k: [0, 0], lz: [0, 0], f: [0, 0] };
  const to = (list, i, v, k) => { list[i] += (v - list[i]) * k; };
  const goal = new THREE.Vector3(), dir = new THREE.Vector3(), bend = new THREE.Vector3(), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), basis = new THREE.Matrix4(), q0 = new THREE.Quaternion(), hipY = b.hips.position.y;
  let phase = 0, pace = 0, reach = 0, side = 1, move = null, age = 0, blink = 1.5 + Math.random() * 3, sway = 0, swayV = 0, near = null, ground = NaN;
  const LONG = { wave: 2.4, jump: 1.05, spin: 1.4, dance: 6, hug: 3.4 };
  const L1 = SHOULDER - ELBOW, L2 = ELBOW - WRIST + .066;

  // Bend one arm so that its palm lands on the point halfway between the two people.
  function holdHands(i, r) {
    const A = root.position, O = near.root.position, d = hypot(A.x - O.x, A.z - O.z), half = max(.02, d / 2 - .172), y = (A.y + O.y) / 2 + 1.375 - sqrt(max(.12, .545 * .545 - half * half));
    b.chest.updateWorldMatrix(true, false); goal.set((A.x + O.x) / 2, y, (A.z + O.z) / 2); b.chest.worldToLocal(goal); goal.sub(arms[i].position); goal.z += (i ? 1 : -1) * .014;
    const D = clamp(goal.length(), .12, L1 + L2 - .004); dir.copy(goal).normalize(); r *= smooth(.95, .72, goal.length());
    bend.set(0, 0, 1).addScaledVector(dir, -dir.z); if (bend.lengthSq() < .02) bend.set(0, 1, 0).addScaledVector(dir, -dir.y); bend.normalize();
    const c = clamp((L1 * L1 + D * D - L2 * L2) / (2 * L1 * D), -1, 1), s = sqrt(1 - c * c), e = Math.acos(clamp((D * D - L1 * L1 - L2 * L2) / (2 * L1 * L2), -1, 1));
    Y.copy(dir).multiplyScalar(-c).addScaledVector(bend, s); Z.copy(bend).multiplyScalar(c).addScaledVector(dir, s); X.crossVectors(Y, Z); q0.setFromRotationMatrix(basis.makeBasis(X, Y, Z));
    arms[i].quaternion.slerp(q0, r); to(J.ex, i, -e, r); to(J.ez, i, 0, r); to(J.ty, i, -PI / 2, r); to(J.c, i, .78, r);
  }

  return {
    root,
    emote(k) { if (Object.hasOwn(LONG, k)) { move = k; age = 0; } },
    get busy() { return move; },
    // Swaps the shapes only; bones, materials and the running move stay.
    setTier(t) { const next = levelOf(t); if (next === level) return; const G = shapes(look, next); level = next; for (const k in G) { meshes[k].geometry.dispose(); meshes[k].geometry = G[k]; } },
    // hold: -1/1 = reach toward the partner on that side, 0 = no
    animate(dt, t, moving, hold) {
      if (!near) for (const o of all) if (o !== self) near = o;
      pace += ((moving ? 1 : 0) - pace) * min(1, dt * 9); phase += dt * 11.6; if (pace < .01) phase = 0;
      if (hold) side = hold; reach += ((hold && move !== 'hug' ? 1 : 0) - reach) * min(1, dt * 6);
      const run = pace, rest = 1 - pace, breath = sin(t * 1.7), shift = sin(t * .43) * smooth(.1, .7, abs(sin(t * .43))) * rest, S = sin(phase), C = cos(phase), s2 = sin(phase * 2);

      // Standing: breathing and moving the weight from foot to foot. Going somewhere: an easy jog.
      let lift = 0, lean = .13 * run, twist = S * .13 * run, turn = 0, slide = 0, hx = shift * .02, hz = -shift * .035 - C * .035 * run, cz = shift * .03 + C * .03 * run, cx = breath * .008, headX = sin(t * .37) * .03 * rest - .05 * run, headY = (sin(t * .29) + .5 * sin(t * .71)) * .11 * rest - twist * .5, headZ = sin(t * .53) * .025;
      for (let i = 0; i < 2; i++) {
        const o = i ? 1 : -1, f = i ? S : -S, g = i ? C : -C; // leg i swings forward by f, its arm goes the other way
        J.h[i] = run * (.15 + .52 * f) + rest * .012; J.k[i] = run * (.3 + 1.15 * pow(max(0, g * .88 - f * .47), 1.3)) + rest * (.03 + .16 * max(0, -o * shift)); J.lz[i] = o * .03 * rest - hx / .835 - hz * rest; J.f[i] = run * (.42 * max(0, -f) - .16 * max(0, f));
        J.ax[i] = run * (.12 + .62 * f) + rest * (sin(t * .8 + i * 2) * .025 + .02); J.az[i] = .1 + .05 * run + rest * breath * .006; J.ay[i] = 0; J.ex[i] = -(.2 * rest + run * (1.25 - .3 * f)); J.ez[i] = -o * .12 * run; J.ty[i] = .12 * o; J.c[i] = .24 + .4 * run;
      }
      lift += S * S * .085 * run; // both feet leave the ground at full stride
      headY += side * .3 * reach * (.6 + .4 * sin(t * .23)) * rest; headZ += -side * .05 * reach; cz += -side * .015 * reach;

      if (move) {
        age += dt; const L = LONG[move], p = age / L, e = smooth(0, 1, min(1, age * 4.5, (L - age) * 3.6));
        if (p >= 1) move = null;
        else if (move === 'wave') {
          const w = sin(age * 11.5), i = reach > .3 && side > 0 ? 0 : 1, o = i ? 1 : -1;
          to(J.az, i, 1.5, e); to(J.ax, i, -.12, e); to(J.ex, i, -.1, e); to(J.ez, i, o * (1.22 + w * .34), e); to(J.ty, i, o * PI / 2, e); to(J.c, i, .05, e); headZ -= o * .1 * e; cz -= o * .04 * e; headX -= .05 * e; hx -= o * .012 * e;
        } else if (move === 'jump') {
          const dip = smooth(0, .16, p) * smooth(.3, .2, p) + smooth(.76, .84, p) * smooth(1, .86, p) * .8, air = clamp((p - .22) / .56), up = 4 * air * (1 - air), tuck = up * .75;
          lift += up * .62; lean += dip * .35 - up * .06; headX -= up * .15;
          for (let i = 0; i < 2; i++) { const o = i ? 1 : -1; J.h[i] += dip * .85 + tuck * .55; J.k[i] += dip * 1.55 + tuck * 1.35; J.lz[i] += o * up * .1; J.f[i] += up * .5; J.ax[i] += dip * .75 - up * .25; J.az[i] += up * 2.05; to(J.ex, i, -.35, up); J.c[i] *= 1 - up * .8; }
        } else if (move === 'spin') {
          const g = smooth(0, 1, p), a = sin(PI * p); turn = g * PI * 4; lift += a * .05; headZ += a * .08;
          for (let i = 0; i < 2; i++) { const o = i ? 1 : -1; to(J.az, i, 1.25 + o * .14, a); to(J.ex, i, -.35, a); J.c[i] *= 1 - a * .7; J.f[i] += a * .32; } J.h[1] += a * .35; J.k[1] += a * 1.05; J.f[1] += a * .3;
        } else if (move === 'dance') {
          const q = age * 6.04, w = sin(q), h = sin(q / 2), high = smooth(2.4, 3, age) * smooth(5.6, 5, age); hx += h * .075 * e; hz += h * .1 * e; cz -= h * .13 * e; twist += w * .2 * e; turn = sin(q / 4) * .4 * e; lean += .05 * e; headX += (.05 + .09 * cos(q * 2 / 2)) * e; headZ += h * .13 * e;
          for (let i = 0; i < 2; i++) {
            const o = i ? 1 : -1, load = max(0, -o * h), beat = .5 + .5 * cos(q + i * PI); J.h[i] += (.16 + .22 * load) * e; J.k[i] += (.3 + .55 * load) * e; J.lz[i] += (o * .1 - h * .075 / .8 - h * .06) * e; J.f[i] += .3 * load * e;
            to(J.ax, i, mix(-.45 - .3 * beat, -.15, high), e); to(J.az, i, mix(.38 + .12 * beat, 2.35 + .22 * h, high), e); to(J.ex, i, mix(-1.35 - .45 * beat, -.7 - .25 * beat, high), e); to(J.ez, i, mix(-o * .25, 0, high), e); to(J.c, i, mix(.75, .2, high), e);
          }
        } else if (move === 'hug') {
          // Step into the hug when the other person is right in front.
          
          if (near) { const O = near.root.position, A = root.position, x = O.x - A.x, z = O.z - A.z, d = hypot(x, z) || 1; if (near.root.visible && d < 2.4 && (x * sin(root.rotation.y) + z * cos(root.rotation.y)) / d > .7) slide = max(0, (d - .36) / 2) * e; }
          const sq = .5 + .5 * sin(age * 2.6 - 1); lean += .07 * e; headZ += .2 * e; headY += .3 * e; headX += .06 * e; hx += sin(age * 1.9) * .02 * e; hz += sin(age * 1.9) * .025 * e;
          for (let i = 0; i < 2; i++) { const o = i ? 1 : -1, high = fem ? 1 : 0; to(J.ax, i, high ? -1.62 : -1.02, e); to(J.az, i, high ? .3 : .34, e); to(J.ay, i, -o * .35, e); to(J.ex, i, -.38 - .1 * sq, e); to(J.ez, i, -o * (.95 + .06 * sq), e); to(J.ty, i, 0, e); to(J.c, i, .25, e); }
        }
      }

      // Put the lower foot on the ground.
      let floorY = 9;
      for (let i = 0; i < 2; i++) { const h = -J.h[i], k = J.k[i], pitch = J.f[i], y = HIP - .95 + hipY - (HIP - KNEE) * cos(h) - (KNEE - ANKLE) * cos(h + k) - .12 * max(0, sin(pitch)) - .06 * max(0, -sin(pitch)); if (y < floorY) floorY = y; }
      ground = ground === ground ? ground + (floorY - ground) * min(1, dt * 24) : floorY; // soft landing from foot to foot
      body.position.y = (ANKLE - ground + lift) * SIZE; body.position.z = slide; body.rotation.y = turn;
      b.hips.position.x = hx; b.hips.rotation.set(0, -twist * .7, hz);
      b.spine.rotation.set(lean * .5 + cx, twist * .8, cz * .5); b.chest.rotation.set(lean * .5 - cx * .6, twist * .9, cz * .5 - hz); b.chest.scale.setScalar(1 + breath * .003);
      b.neck.rotation.set(headX * .4 - lean * .45, headY * .4, headZ * .4); b.head.rotation.set(headX * .6 - lean * .45, headY * .6, headZ * .6);
      for (let i = 0; i < 2; i++) {
        legs[i].rotation.set(-J.h[i], 0, J.lz[i]); shins[i].rotation.x = J.k[i]; feet[i].rotation.set(J.h[i] - J.k[i] + J.f[i], 0, -J.lz[i] - hz * rest);
        arms[i].rotation.set(J.ax[i], J.ay[i], (i ? 1 : -1) * J.az[i]);
      }
      if (reach > .01 && near) holdHands(side > 0 ? 1 : 0, reach);
      for (let i = 0; i < 2; i++) { const o = i ? 1 : -1; fores[i].rotation.set(J.ex[i], 0, J.ez[i]); hands[i].rotation.set(0, J.ty[i], 0); fas[i].rotation.z = -o * J.c[i]; fbs[i].rotation.z = -o * J.c[i] * 1.15; }

      // Hair follows late, like a soft spring.
      if (fem) {
        const want = -(headZ + cz) * .7 + sin(t * 1.3) * .012, step = min(dt, .04); swayV += ((want - sway) * 60 - swayV * 7) * step; sway = clamp(sway + swayV * step, -.3, .3);
        const flap = run * (.1 + s2 * .045) + sin(t * .9) * .008 + (move === 'spin' ? sin(PI * age / LONG.spin) * .3 : 0);
        b.hairA.rotation.set(-headX * .8 + lean * .2 + flap * .5, -headY * .75, sway * .6); b.hairB.rotation.set(flap, -headY * .1, sway * .7);
      }

      // Blinking: down fast, up a little slower.
      blink -= dt; if (blink < -.24) blink = 1.6 + Math.random() * 3.8; const shut = blink > 0 ? 0 : blink > -.08 ? -blink / .08 : 1 - (-blink - .08) / .16;
      b.lid.position.y = EYE - 1.6 - OPENING[fem ? 1 : 0] * max(shut, move === 'hug' ? .92 * smooth(0, .5, age) * smooth(LONG.hug, LONG.hug - .5, age) : 0);
    },
  };
}
const OPENING = [.0138 * HS, .0156 * HS];
