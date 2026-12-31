import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const V = THREE.Vector3;
let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const range = (a, b) => a + rnd() * (b - a);

// Collects coloured low-poly pieces and merges them into a single mesh.
class Kit {
  parts = [];
  base = new THREE.Matrix4();
  at(x = 0, y = 0, z = 0, ry = 0, s = 1) {
    this.base.compose(new V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), new V(s, s, s));
    return this;
  }
  add(geo, color, p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1]) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    g.deleteAttribute('uv');
    g.applyMatrix4(new THREE.Matrix4().compose(new V(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...r)), new V(...s)));
    g.applyMatrix4(this.base);
    g.computeVertexNormals();
    const c = new THREE.Color(color), n = g.attributes.position.count, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(a, 3));
    this.parts.push(g);
    return this;
  }
  mesh() {
    const m = new THREE.Mesh(mergeGeometries(this.parts), new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
    m.castShadow = m.receiveShadow = true;
    return m;
  }
}
const box = (x, y, z) => new THREE.BoxGeometry(x, y, z);
const cyl = (a, b, h, n = 8) => new THREE.CylinderGeometry(a, b, h, n);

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

export function buildWorld(scene, photoCanvases, lane) {
  const kit = new Kit(), bulbs = [], pools = [], wires = [], blocks = [];
  const block = (x, z, r) => blocks.push({ x, z, r });
  const bulb = (x, y, z, c = '#ffd28a', s = 1) => bulbs.push([x, y, z, new THREE.Color(c), s]);
  const pool = (x, z, r, c = '#ffb255') => pools.push([x, z, r, new THREE.Color(c)]);

  scene.fog = new THREE.Fog('#27367f', 55, 190);
  scene.add(new THREE.HemisphereLight('#a9b8ff', '#41594f', 2.1));
  const key = new THREE.DirectionalLight('#dfe4ff', 1.7);
  key.castShadow = true; key.shadow.mapSize.set(1024, 1024); key.shadow.bias = -.002; key.shadow.normalBias = .04;
  Object.assign(key.shadow.camera, { left: -17, right: 17, top: 17, bottom: -17, near: 1, far: 90 });
  scene.add(key, key.target);
  for (const [x, y, z, p] of [[0, 7, 9, 90], [0, 6, 24, 60], [-26, 5, 2, 60], [53, 5, 0, 45]]) {
    const l = new THREE.PointLight('#ffb765', p, 24, 1.6); l.position.set(x, y, z); scene.add(l);
  }

  // Sky, stars, moon
  const sky = new THREE.Mesh(new THREE.SphereGeometry(400, 24, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: 'varying vec3 d;void main(){d=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec3 d;void main(){float h=clamp(d.y,0.,1.);
      vec3 c=mix(vec3(.055,.10,.30),vec3(.013,.017,.095),smoothstep(0.,.42,h));
      c+=vec3(.20,.09,.10)*exp(-h*13.);gl_FragColor=vec4(c,1.);
      #include <colorspace_fragment>
    }` }));
  sky.renderOrder = -2; scene.add(sky);
  const sp = new Float32Array(900 * 3);
  for (let i = 0; i < 900; i++) { const a = range(0, 6.283), y = range(.06, 1), q = Math.sqrt(1 - y * y); sp.set([Math.cos(a) * q * 380, y * 380, Math.sin(a) * q * 380], i * 3); }
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
  const glow = radial();
  scene.add(new THREE.Points(sg, new THREE.PointsMaterial({ map: glow, size: 4.2, color: '#dfe6ff', transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending })));
  const mc = document.createElement('canvas'); mc.width = mc.height = 256;
  const mx = mc.getContext('2d'); mx.fillStyle = '#fff3cf'; mx.beginPath(); mx.arc(128, 128, 84, 0, 7); mx.fill();
  mx.globalCompositeOperation = 'destination-out'; mx.beginPath(); mx.arc(164, 106, 76, 0, 7); mx.fill();
  const mt = new THREE.CanvasTexture(mc); mt.colorSpace = THREE.SRGBColorSpace;
  const moon = new THREE.Sprite(new THREE.SpriteMaterial({ map: mt, fog: false, depthWrite: false })); moon.position.set(-105, 120, -260); moon.scale.setScalar(44);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: '#8fa2ff', opacity: .35, fog: false, depthWrite: false, blending: THREE.AdditiveBlending })); halo.position.copy(moon.position); halo.scale.setScalar(150);
  scene.add(halo, moon);

  // Sea
  const seaU = { t: { value: 0 } };
  const sea = new THREE.Mesh(new THREE.CircleGeometry(390, 48).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
    uniforms: seaU,
    vertexShader: 'varying vec3 w;void main(){w=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);}',
    fragmentShader: `varying vec3 w;uniform float t;void main(){vec2 p=w.xz;float r=length(p);
      float n=sin(p.x*.5+t*.9+sin(p.y*.3))*sin(p.y*.62-t*.7+sin(p.x*.27))+.5*sin(p.x*1.3+p.y*1.1+t*1.5);
      vec3 c=mix(vec3(.03,.19,.29),vec3(.018,.055,.20),smoothstep(44.,95.,r));
      c+=vec3(.05,.12,.17)*smoothstep(.5,1.35,n);
      c+=vec3(.75,.48,.20)*smoothstep(.85,1.45,n)*exp(-abs(r-52.)*.06)*.5;
      float shore=43.6+sin(atan(p.y,p.x)*9.+t*.5)*.35+sin(t*.8)*.5;
      c=mix(c,vec3(.72,.86,.9),(1.-smoothstep(0.,.55,abs(r-shore)))*.7);
      c=mix(c,vec3(.10,.13,.36),smoothstep(110.,380.,r));gl_FragColor=vec4(c,1.);
      #include <colorspace_fragment>
    }` }));
  sea.position.y = -.72; scene.add(sea);

  // Island
  const lathe = (pts, n = 72) => new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(...p)), n);
  const ground = new Kit();
  ground.add(lathe([[0.01, -.02], [35.4, -.02], [36.4, -.1]]), '#4f8f57');
  ground.add(lathe([[36.2, -.08], [41, -.5], [46, -1.6]]), '#d9bd8a');
  const gm = ground.mesh(); gm.castShadow = false; scene.add(gm);

  // Paving
  const stone = ['#b9b0a4', '#c9c0b2', '#aaa39c', '#d3c9b8'];
  const pave = (x0, z0, x1, z1, w) => {
    const L = Math.hypot(x1 - x0, z1 - z0), a = Math.atan2(x1 - x0, z1 - z0), rows = Math.floor(L / 1.15), cols = Math.floor(w / 1.25);
    for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
      const u = (i + .5) * 1.15, v = (j + .5 - cols / 2) * 1.25 + (i % 2 ? .3 : -.3);
      kit.at(x0 + Math.sin(a) * u + Math.cos(a) * v, 0, z0 + Math.cos(a) * u - Math.sin(a) * v, a + range(-.05, .05));
      kit.add(box(1.14, .07, 1.04), stone[Math.floor(rnd() * 4)], [0, range(0, .015), 0]);
    }
  };
  pave(0, 11.5, 0, 35, 5); pave(11.5, 0, 36.5, 0, 3.8); pave(-11.5, 0, -22, 0, 3.8); pave(0, -11.5, 0, -28, 3.8);
  kit.at();
  kit.add(cyl(11.6, 11.8, .08, 64), '#cfc6b6', [0, 0, 0]);
  for (let i = 0; i < 56; i++) kit.at(0, 0, 0, i / 56 * 6.2832).add(box(1, .04, 1.2), i % 2 ? '#2b8f98' : '#e6dccb', [0, .05, 9.3]);
  for (let i = 0; i < 24; i++) kit.at(0, 0, 0, i / 24 * 6.2832).add(box(1.2, .04, .7), i % 2 ? '#c9455a' : '#e6dccb', [0, .05, 5.7]);
  for (const [x, z, r] of [[-26, 0, 5], [0, -31, 3.6]]) kit.at(x, 0, z).add(cyl(r, r + .1, .08, 36), '#cfc6b6').add(new THREE.RingGeometry(r - .7, r - .2, 36).rotateX(-Math.PI / 2), '#2b8f98', [0, .06, 0]);

  // Clock tower
  kit.at();
  kit.add(cyl(3.7, 3.9, .4, 8), '#b8ad9d', [0, .2, 0]).add(cyl(3, 3.2, .4, 8), '#cabfae', [0, .55, 0]);
  kit.add(cyl(1.75, 2.15, 9, 8), '#e9dcc3', [0, 5.2, 0]);
  for (const y of [2.6, 6.4]) kit.add(cyl(2.25 - y * .035, 2.3 - y * .035, .3, 8), '#c9455a', [0, y, 0]);
  kit.add(box(4.3, 4.3, 4.3), '#f2e7d0', [0, 11.6, 0]).add(box(4.8, .4, 4.8), '#2b8f98', [0, 9.4, 0]).add(box(4.9, .4, 4.9), '#2b8f98', [0, 13.8, 0]);
  kit.add(new THREE.ConeGeometry(3.5, 3.6, 4), '#a83249', [0, 15.8, 0], [0, Math.PI / 4, 0]).add(cyl(.06, .1, 1.6), '#ffd28a', [0, 18.2, 0]);
  kit.add(box(1.5, 2.5, .3), '#6d3f2c', [0, 2, 2.2]).add(new THREE.SphereGeometry(.08, 6, 5), '#ffd28a', [.5, 1.9, 2.4]);
  bulb(0, 19.1, 0, '#ffe9b8', 3); block(0, 0, 4.2); pool(0, 4, 11);
  const hands = [];
  const face = document.createElement('canvas'); face.width = face.height = 256;
  const f = face.getContext('2d'); f.fillStyle = '#fff4d6'; f.beginPath(); f.arc(128, 128, 126, 0, 7); f.fill(); f.lineWidth = 9; f.strokeStyle = '#a83249'; f.beginPath(); f.arc(128, 128, 120, 0, 7); f.stroke();
  for (let i = 0; i < 12; i++) { f.save(); f.translate(128, 128); f.rotate(i * Math.PI / 6); f.fillStyle = '#2b2140'; f.fillRect(-4, -106, 8, i % 3 ? 13 : 26); f.restore(); }
  const ft = new THREE.CanvasTexture(face); ft.colorSpace = THREE.SRGBColorSpace;
  for (let i = 0; i < 4; i++) {
    const g = new THREE.Group(); g.rotation.y = i * Math.PI / 2; g.position.y = 11.6;
    const d = new THREE.Mesh(new THREE.CircleGeometry(1.85, 40), new THREE.MeshBasicMaterial({ map: ft })); d.position.z = 2.17; g.add(d);
    const hand = (w, l) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, l).translate(0, l / 2 - .15, 0), new THREE.MeshBasicMaterial({ color: '#2b2140' })); m.position.z = 2.2; g.add(m); return m; };
    hands.push([hand(.2, 1.05), hand(.13, 1.6)]); scene.add(g);
  }
  const board = document.createElement('canvas'); board.width = 512; board.height = 150;
  const boardTex = new THREE.CanvasTexture(board); boardTex.colorSpace = THREE.SRGBColorSpace;
  const bm = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 1.29), new THREE.MeshBasicMaterial({ map: boardTex })); bm.position.set(0, 5, 2.35); scene.add(bm);
  kit.at().add(box(4.6, 1.5, .16), '#6d3f2c', [0, 5, 2.24]);

  // String lights
  const pole = (x, z, h = 4.6) => { kit.at(x, 0, z).add(cyl(.07, .1, h, 6), '#e9dcc3', [0, h / 2, 0]).add(cyl(.2, .26, .4, 6), '#2b8f98', [0, .2, 0]); block(x, z, .25); };
  const swag = (a, b, sag, n) => {
    let prev;
    for (let i = 0; i <= n; i++) {
      const u = i / n, p = [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u - Math.sin(u * Math.PI) * sag, a[2] + (b[2] - a[2]) * u];
      if (prev) wires.push(...prev, ...p); prev = p;
      if (i && i < n) bulb(p[0], p[1] - .1, p[2], i % 4 ? '#ffbe62' : '#ff7f66', .95);
    }
  };
  const zs = [34, 28.6, 23.2, 17.8, 12.4];
  zs.forEach((z, i) => {
    pole(-5.9, z); pole(5.9, z); swag([-5.9, 4.6, z], [5.9, 4.6, z], .9, 12); pool(0, z, 4.5);
    if (i) for (const x of [-5.9, 5.9]) swag([x, 4.6, zs[i - 1]], [x, 4.6, z], .6, 6);
  });
  for (let i = 0; i < 8; i++) {
    const a = (i + .5) / 8 * 6.2832, b = (i + 1.5) / 8 * 6.2832, p = [Math.sin(a) * 12.6, 4.6, Math.cos(a) * 12.6], q = [Math.sin(b) * 12.6, 4.6, Math.cos(b) * 12.6];
    pole(p[0], p[2]); swag(p, [Math.sin(a) * 2.4, 9.6, Math.cos(a) * 2.4], 1.5, 13); if (i % 2 === 0) swag(p, q, .8, 9);
  }
  for (let i = 0; i < 8; i++) { const a = i / 8 * 6.2832 + .39, b = a + .7854, p = [-26 + Math.sin(a) * 6.2, 3.8, Math.cos(a) * 6.2]; pole(p[0], p[2], 3.8); swag(p, [-26 + Math.sin(b) * 6.2, 3.8, Math.cos(b) * 6.2], .6, 6); }
  pool(-26, 0, 9); pool(0, -31, 6, '#7fa0ff');

  // Polaroids along the lane
  const photos = photoCanvases.map((c, i) => {
    // The first ones line the photo lane, the rest line the path to the sky heart.
    const kiss = i >= lane, k = kiss ? i - lane : i, rows = Math.ceil((kiss ? photoCanvases.length - lane : lane) / 2), row = Math.floor(k / 2), side = k % 2 ? 1 : -1;
    const z = kiss ? -15 - row * 3.6 : rows > 1 ? 30.8 - row * (16.4 / (rows - 1)) : 24, x = side * (kiss ? 3.7 : 4.5), ry = -side * .55;
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2.44), new THREE.MeshBasicMaterial({ map: tex, color: '#e6e0ee' }));
    m.position.set(x, 1.95, z); m.rotation.y = ry; scene.add(m);
    const back = new THREE.Mesh(m.geometry, m.material); back.position.set(x - Math.sin(ry) * .12, 1.95, z - Math.cos(ry) * .12); back.rotation.y = ry + Math.PI; scene.add(back);
    kit.at(x, 0, z, ry).add(box(2.1, 2.54, .08), '#f4ead6', [0, 1.95, -.06]).add(box(.1, 3.3, .1), '#7a4a33', [-1.16, 1.65, -.06]).add(box(.1, 3.3, .1), '#7a4a33', [1.16, 1.65, -.06]).add(box(2.6, .1, .12), '#7a4a33', [0, 3.3, -.06]);
    block(x, z, .9);
    return { tex, faces: [m, back].map((mesh, k) => ({ mesh, home: mesh.position.clone(), nx: Math.sin(ry) * (k ? -1 : 1), nz: Math.cos(ry) * (k ? -1 : 1), lift: 0 })), px: x, pz: z, x: x - side * 1.7, z: z + .9, bx: x - side, bz: z - 1.6 };
  });

  if (photoCanvases.length > lane) { const s = label('Kiss lane', 1); s.position.set(0, 4.6, -14); scene.add(s); }

  // Stalls
  const stall = (x, z, a, b, name) => {
    const ry = Math.atan2(-x, -z);
    kit.at(x, 0, z, ry).add(box(3.4, 1, 1.1), '#8a5238', [0, .5, .8]).add(box(3.6, .1, 1.3), '#e9c792', [0, 1.05, .8]).add(box(3.4, 2.6, .12), '#5c3a4a', [0, 1.3, -1]);
    for (const [px, pz] of [[-1.65, 1.3], [1.65, 1.3], [-1.65, -1], [1.65, -1]]) kit.add(box(.1, 2.8, .1), '#e9dcc3', [px, 1.4, pz]);
    for (let i = 0; i < 8; i++) kit.add(box(.48, .07, 3.1), i % 2 ? a : b, [-1.68 + i * .48, 2.95, .25], [.2, 0, 0]);
    for (let i = 0; i < 6; i++) kit.add(cyl(.12, .09, .22, 7), ['#d8324c', '#ffc873', '#2b8f98'][i % 3], [-1.2 + i * .48, 1.21, .8 + (i % 2) * .25]);
    const p = new V(0, 2.1, 1.4).applyMatrix4(kit.base); bulb(p.x, p.y, p.z, '#ffc873', 1.8); pool(x * .87, z * .87, 4); block(x, z, 2.1);
    const t = label(name, .85); t.position.set(x, 3.9, z); scene.add(t);
  };
  stall(-13.5, 12.5, '#d8324c', '#fbf3e2', 'Chai'); stall(13.5, 12.5, '#2b8f98', '#fbf3e2', 'Jalebi'); stall(-13.5, -12.5, '#e79a3c', '#fbf3e2', 'Bangles'); stall(13.5, -12.5, '#4b5bbf', '#fbf3e2', 'Kites');

  // Pier, letter box
  kit.at();
  for (let x = 36.4; x < 57; x += .62) kit.add(box(.55, .12, 3.6), rnd() > .5 ? '#9a6b4a' : '#86593d', [x, heightAt(x, 0) - .06, 0], [0, range(-.015, .015), 0]);
  for (let x = 38; x < 58; x += 4.6) for (const s of [-1.85, 1.85]) {
    kit.add(cyl(.12, .14, 3.4, 6), '#6d4531', [x, -.2, s]); bulb(x, 1.75, s, '#ffa63d', 1.5); pool(x, s * .8, 1.8);
    if (x + 4.6 < 58) for (let k = 0; k < 6; k++) { const u = k / 6, v = (k + 1) / 6, y = t => 1.3 - Math.sin(t * Math.PI) * .4; wires.push(x + 4.6 * u, y(u), s, x + 4.6 * v, y(v), s); }
  }
  kit.at(56, .35, 0, -Math.PI / 2).add(cyl(.09, .11, 1.1, 6), '#e9dcc3', [0, .55, 0]).add(box(.75, .6, 1), '#d8324c', [0, 1.35, 0]).add(cyl(.375, .375, 1, 12), '#d8324c', [0, 1.65, 0], [Math.PI / 2, 0, 0]).add(box(.42, .3, .04), '#fbf3e2', [0, 1.55, .52]);
  bulb(56, 2.7, 0, '#ff8c9b', 2.4); block(56, 0, .6);

  // Wish lantern table, drawing easel
  kit.at(-29, 0, 0, Math.PI / 2).add(box(2.6, .1, 1.1), '#e9c792', [0, .9, 0]).add(box(2.3, .85, .8), '#8a5238', [0, .43, 0]);
  for (let i = 0; i < 4; i++) { kit.add(cyl(.24, .17, .5, 8), '#ffd596', [-.9 + i * .6, 1.2, 0]); bulb(-29, 1.25, .9 - i * .6, '#ffb85c', 1.6); }
  block(-29, 0, 1.4);
  kit.at(0, 0, -33.4).add(box(.09, 2.6, .09), '#8a5238', [-.6, 1.2, 0], [-.12, 0, .1]).add(box(.09, 2.6, .09), '#8a5238', [.6, 1.2, 0], [-.12, 0, -.1]).add(box(1.8, 1.3, .07), '#1b2566', [0, 1.6, .1], [-.12, 0, 0]);
  const hs = label('♥', .95, { color: '#ffd28a' }); hs.position.set(0, 1.62, -33.1); scene.add(hs); block(0, -33.4, .8);

  const signs = [];
  for (const [t, x, y, z] of [['Letter pier', 56, 4, 0], ['Wish lanterns', -29, 3.5, 0], ['Sky heart', 0, 3.6, -33.4]]) { const s = label(t, 1.1); s.position.set(x, y, z); scene.add(s); signs.push(s); }

  // Palms, bushes, rocks, flowers
  const clear = (x, z, pad) => !(Math.abs(x) < 7 + pad && z > 8) && !(Math.abs(z) < 3 + pad) && !(Math.abs(x) < 4 + pad && z < 0) && Math.hypot(x, z) > 14 + pad && Math.hypot(x + 26, z) > 7.5 + pad && !blocks.some(b => Math.hypot(b.x - x, b.z - z) < b.r + pad + .6);
  const palm = (x, z, s) => {
    const ry = range(0, 6.28); kit.at(x, -.1, z, ry, s);
    let px = 0, py = 0;
    for (let i = 0; i < 6; i++) { const tilt = .05 + i * .045; kit.add(cyl(.17 - i * .012, .22 - i * .012, 1, 7), i % 2 ? '#8b6246' : '#9b7051', [px + .45 * Math.sin(tilt), py + .45, 0], [0, 0, -tilt]); px += Math.sin(tilt) * .9; py += Math.cos(tilt) * .9; }
    for (let i = 0; i < 8; i++) {
      const g = new THREE.PlaneGeometry(.75, 2.9, 2, 5).rotateX(-Math.PI / 2).translate(0, 0, 1.45), a = g.attributes.position;
      for (let k = 0; k < a.count; k++) { const q = a.getZ(k) / 2.9, w = a.getX(k); a.setX(k, w * Math.sin(Math.min(1, q * .86 + .12) * Math.PI) * 1.2); a.setY(k, .7 * Math.sin(q * 2.2) - q * q * 1.7 - Math.abs(w) * .45); }
      kit.add(g, i % 2 ? '#3f9e62' : '#2f8557', [px, py, 0], [0, i / 8 * 6.2832 + range(-.15, .15), 0]);
    }
    for (let i = 0; i < 3; i++) kit.add(new THREE.IcosahedronGeometry(.16, 0), '#6d4531', [px + Math.cos(i * 2.1) * .22, py - .15, Math.sin(i * 2.1) * .22]);
    block(x, z, .4);
  };
  for (let i = 0, n = 0; i < 400 && n < 30; i++) { const a = range(0, 6.283), r = range(17, 38.5), x = Math.cos(a) * r, z = Math.sin(a) * r; if (clear(x, z, 1.5)) { palm(x, z, range(.8, 1.2)); n++; } }
  for (let i = 0, n = 0; i < 400 && n < 60; i++) { const a = range(0, 6.283), r = range(14, 35), x = Math.cos(a) * r, z = Math.sin(a) * r; if (clear(x, z, .4)) { const s = range(.4, .95); kit.at(x, s * .45, z, range(0, 6)).add(new THREE.IcosahedronGeometry(s, 1), ['#3b8a58', '#2f7a58', '#58a05a'][n % 3], [0, 0, 0], [0, 0, 0], [1.2, .85, 1]); n++; if (s > .7) block(x, z, s * .8); } }
  for (let i = 0; i < 40; i++) { const a = range(.12, 6.16), r = range(39, 43.5); kit.at(Math.cos(a) * r, -.6, Math.sin(a) * r, range(0, 6)).add(new THREE.DodecahedronGeometry(range(.25, 1), 0), i % 2 ? '#7d7f9c' : '#6b6c8c'); }
  scene.add(kit.mesh());

  const tuft = new THREE.InstancedMesh(new THREE.ConeGeometry(.07, .4, 3), new THREE.MeshLambertMaterial(), 1500), o = new THREE.Object3D(), tc = new THREE.Color();
  for (let i = 0; i < 1500; i++) {
    let x, z, k = 0; do { const a = range(0, 6.283), r = Math.sqrt(rnd()) * 35; x = Math.cos(a) * r; z = Math.sin(a) * r; } while (!clear(x, z, -.9) && k++ < 20);
    const flower = i % 9 === 0; o.position.set(x, flower ? .22 : .14, z); o.rotation.set(range(-.3, .3), range(0, 6), range(-.3, .3)); o.scale.set(flower ? 1.5 : 1, flower ? .45 : range(.7, 1.6), flower ? 1.5 : 1); o.updateMatrix();
    tuft.setMatrixAt(i, o.matrix); tuft.setColorAt(i, tc.set(flower ? ['#ff8fa5', '#ffd28a', '#fbf3e2'][i % 3] : i % 2 ? '#62ab62' : '#478f58'));
  }
  scene.add(tuft);

  // Bulb glow, wires, light pools
  const bg = new THREE.BufferGeometry();
  bg.setAttribute('position', new THREE.Float32BufferAttribute(bulbs.flatMap(b => b.slice(0, 3)), 3));
  bg.setAttribute('tint', new THREE.Float32BufferAttribute(bulbs.flatMap(b => b[3].toArray()), 3));
  bg.setAttribute('size', new THREE.Float32BufferAttribute(bulbs.map(b => b[4]), 1));
  const bulbU = { map: { value: glow }, scale: { value: 1 }, t: seaU.t };
  scene.add(new THREE.Points(bg, new THREE.ShaderMaterial({
    uniforms: bulbU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: 'attribute vec3 tint;attribute float size;uniform float scale,t;varying vec3 c;void main(){vec4 m=modelViewMatrix*vec4(position,1.);c=tint*(.88+.12*sin(t*2.+position.x*3.+position.z*2.));gl_Position=projectionMatrix*m;gl_PointSize=min(size*scale*.95/max(.1,-m.z),scale*.085);}',
    fragmentShader: 'uniform sampler2D map;varying vec3 c;void main(){float a=texture2D(map,gl_PointCoord).a;gl_FragColor=vec4(mix(c,vec3(1.,.84,.52),smoothstep(.75,1.,a)),a);\n#include <colorspace_fragment>\n}' })));
  const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute(wires, 3));
  scene.add(new THREE.LineSegments(wg, new THREE.LineBasicMaterial({ color: '#4a4468' })));
  const pm = new THREE.InstancedMesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: glow, transparent: true, opacity: .3, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -2 }), pools.length);
  pools.forEach(([x, z, r, c], i) => { o.position.set(x, heightAt(x, z) + .11, z); o.rotation.set(0, 0, 0); o.scale.set(r, 1, r); o.updateMatrix(); pm.setMatrixAt(i, o.matrix); pm.setColorAt(i, c); });
  scene.add(pm);

  let lastBoard = '';
  return {
    blocks, photos, signs, key, bulbU, glow,
    update(t, focus) { seaU.t.value = t; key.position.set(focus.x + 16, 34, focus.z + 20); key.target.position.set(focus.x, 0, focus.z); },
    clock(ms, top, main) {
      const s = ms / 1000 + 5.5 * 3600, m = (s / 60) % 60, h = (s / 3600) % 12;
      for (const [a, b] of hands) { a.rotation.z = -h / 12 * 6.2832; b.rotation.z = -m / 60 * 6.2832; }
      if (lastBoard !== top + main) {
        lastBoard = top + main; const x = board.getContext('2d'); x.fillStyle = '#1b2059'; x.fillRect(0, 0, 512, 150); x.textAlign = 'center';
        x.fillStyle = '#fbf3e2'; x.font = '600 30px Hind'; x.fillText(top, 256, 42); x.fillStyle = '#ffc873'; x.font = '76px "Rozha One"'; x.fillText(main, 256, 122); boardTex.needsUpdate = true;
      }
    },
  };
}
