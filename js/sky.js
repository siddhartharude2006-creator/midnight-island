import * as THREE from 'three';
import { label } from './world.js';

const N = 14000, K = 1.5;
const COLORS = ['#ff5d78', '#ffc873', '#fff1cf', '#5fd6d0', '#8ea2ff', '#ff9ec0'];

// Fireworks (GPU particles) and paper lanterns.
export function makeSky(scene, glow, sound) {
  const geo = new THREE.BufferGeometry();
  const attr = (n, size) => { const a = new THREE.BufferAttribute(new Float32Array(N * size), size); a.setUsage(THREE.DynamicDrawUsage); geo.setAttribute(n, a); return a; };
  const pos = attr('position', 3), vel = attr('vel', 3), col = attr('tint', 3), info = attr('info', 4); // birth, life, size, gravity
  for (let i = 0; i < N; i++) info.setXYZW(i, -99, 1, 0, 0);
  const u = { map: { value: glow }, t: { value: 0 }, scale: { value: 1 } };
  const pts = new THREE.Points(geo, new THREE.ShaderMaterial({
    uniforms: u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `attribute vec3 vel,tint;attribute vec4 info;uniform float t,scale;varying vec4 c;
      void main(){float a=t-info.x,q=a/info.y;vec3 p=position+vel*(1.-exp(-${K.toFixed(1)}*a))/${K.toFixed(1)};p.y-=info.w*a*a;
      vec4 m=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*m;
      float on=step(0.,a)*step(q,1.);float f=1.-smoothstep(.55,1.,q);f*=.8+.2*sin(a*24.+position.x*9.+vel.x*31.);
      c=vec4(tint*.72,f*on);gl_PointSize=on*info.z*scale/max(.1,-m.z);}`,
    fragmentShader: `uniform sampler2D map;varying vec4 c;void main(){float a=texture2D(map,gl_PointCoord).a;
      gl_FragColor=vec4(mix(c.rgb,c.rgb*1.5+.12,smoothstep(.7,1.,a)*.7),a*c.a);
      #include <colorspace_fragment>
    }` }));
  pts.frustumCulled = false; scene.add(pts);
  let head = 0; const tc = new THREE.Color();
  const spark = (p, v, c, delay, life, size, g) => {
    pos.setXYZ(head, p.x, p.y, p.z); vel.setXYZ(head, v.x, v.y, v.z); tc.set(c); col.setXYZ(head, tc.r, tc.g, tc.b);
    info.setXYZW(head, u.t.value + delay, life, size, g); head = (head + 1) % N;
  };
  const flush = () => { pos.needsUpdate = vel.needsUpdate = col.needsUpdate = info.needsUpdate = true; };
  const V = (x, y, z) => ({ x, y, z });
  const trail = (p, delay) => { for (let i = 0; i < 26; i++) { const q = i / 26; spark(V(p.x + (Math.random() - .5) * .2, p.y * q, p.z), V(0, -.6, 0), '#ffd596', delay + q * .8, .5, 1.3, 0); } };

  function burst(p, kind = 'ball', color, size = 9, delay = 0) {
    color ??= COLORS[Math.random() * COLORS.length | 0];
    const second = COLORS[Math.random() * COLORS.length | 0];
    trail(p, delay); const d = delay + .8;
    if (kind === 'heart') for (let i = 0; i < 300; i++) {
      const a = i / 150 * Math.PI * 2, s = (i < 150 ? 1 : .62) * size / 16;
      spark(p, V(16 * Math.sin(a) ** 3 * s * K, (13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a) + 2) * s * K, 0), i < 150 ? color : '#ffb04a', d, 3 + Math.random() * .6, 1.5, .12);
    } else for (let i = 0; i < 230; i++) {
      const y = Math.random() * 2 - 1, a = Math.random() * 6.2832, q = Math.sqrt(1 - y * y), s = size * K * (i % 3 ? 1 : .55) * (.92 + Math.random() * .12);
      spark(p, V(Math.cos(a) * q * s, y * s, Math.sin(a) * q * s), i % 3 ? color : second, d, 1.9 + Math.random(), 1.9, .45);
    }
    flush(); sound.boom(d);
  }

  // Draws the couple's own strokes in fire. strokes: arrays of [u,v] in 0..1
  function skyDrawing(strokes) {
    const centre = V(0, 21, -85), path = []; let total = 0;
    for (const s of strokes) for (let i = 1; i < s.length; i++) { const l = Math.hypot(s[i][0] - s[i - 1][0], (s[i][1] - s[i - 1][1]) * .75); if (l) { path.push([s[i - 1], s[i], l]); total += l; } }
    if (!total) return;
    const count = 950; trail(centre, 0);
    for (const [a, b, l] of path) {
      const n = Math.max(1, Math.round(l / total * count));
      for (let i = 0; i < n; i++) {
        const q = Math.random(), x = ((a[0] + (b[0] - a[0]) * q) - .5) * 34, y = (.5 - (a[1] + (b[1] - a[1]) * q)) * 25.5, j = () => (Math.random() - .5) * .5;
        spark(centre, V((x + j()) * K, (y + j()) * K, j()), Math.random() < .3 ? '#ffb04a' : '#ff2f55', .8, 6 + Math.random() * 2, 1.7, .02);
      }
    }
    flush(); sound.boom(.8);
    for (let i = 0; i < 6; i++) burst(V((i % 2 ? 1 : -1) * (17 + Math.random() * 12), 14 + Math.random() * 16, -90), i % 3 ? 'ball' : 'heart', undefined, 6, 2.4 + i * .55);
  }

  // Paper lanterns
  const lg = new THREE.CylinderGeometry(.55, .38, 1.2, 10, 3, true), lp = lg.attributes.position, lc = [];
  for (let i = 0; i < lp.count; i++) { tc.set('#ffdf9a').lerp(new THREE.Color('#ff8a3c'), Math.max(0, .5 - lp.getY(i)) * .75); lc.push(tc.r, tc.g, tc.b); }
  lg.setAttribute('color', new THREE.Float32BufferAttribute(lc, 3));
  const lm = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const FLOCK = 90, flock = new THREE.InstancedMesh(lg, lm, FLOCK), o = new THREE.Object3D();
  flock.frustumCulled = false; scene.add(flock);
  const fg = new THREE.BufferGeometry(), fp = new THREE.BufferAttribute(new Float32Array(FLOCK * 3), 3); fg.setAttribute('position', fp);
  const halo = new THREE.PointsMaterial({ map: glow, size: 5, color: '#ff9b45', transparent: true, opacity: .5, depthWrite: false, blending: THREE.AdditiveBlending });
  const fpts = new THREE.Points(fg, halo); fpts.frustumCulled = false; scene.add(fpts);
  const seeds = Array.from({ length: FLOCK }, (_, i) => ({ a: i * 2.4, r: 48 + (i * 37 % 60), y: (i * 13 % 50), v: .35 + (i % 7) * .07 }));
  let amount = 26;

  const wishes = [];
  function wish(text) {
    const g = new THREE.Group(); g.add(new THREE.Mesh(lg, lm));
    const h = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: '#ff9b45', opacity: .7, depthWrite: false, blending: THREE.AdditiveBlending })); h.scale.setScalar(5); g.add(h);
    const l = label(text, .8, { font: 'Kalam', size: 64 }); l.position.y = -1.3; g.add(l);
    g.position.set(-26 + Math.random() * 1.5, 1.4, Math.random() * 1.5); g.userData = { age: 0, p: Math.random() * 6 };
    scene.add(g); wishes.push(g);
    if (wishes.length > 14) { const old = wishes.shift(); scene.remove(old); old.children[2].material.map.dispose(); }
    return g;
  }

  return {
    burst, skyDrawing, wish, u,
    many(on) { amount = on ? FLOCK : 26; },
    update(t, dt) {
      u.t.value = t;
      for (let i = 0; i < FLOCK; i++) {
        const s = seeds[i], y = 4 + (s.y + t * s.v) % 52, a = s.a + t * .004, grow = i < amount ? Math.min(1, (y - 4) / 4, (56 - y) / 6) : 0;
        o.position.set(Math.cos(a) * s.r + Math.sin(t * .3 + i), y, Math.sin(a) * s.r); o.rotation.set(Math.sin(t * .6 + i) * .08, i, 0); o.scale.setScalar(Math.max(.0001, grow * 1.25)); o.updateMatrix(); flock.setMatrixAt(i, o.matrix);
        fp.setXYZ(i, o.position.x, grow > .3 ? y : -60, o.position.z);
      }
      flock.instanceMatrix.needsUpdate = fp.needsUpdate = true;
      for (const g of wishes) {
        const d = g.userData; d.age += dt;
        // Rise, then hang in the sky above the clearing.
        const top = 15 + d.p * 2.5; g.position.y += Math.max(0, top - g.position.y) * dt * .09 + (g.position.y < top - .5 ? dt * .45 : 0);
        if (g.position.y < top - 1) g.position.z -= dt * .25;
        g.position.x += Math.sin(t * .5 + d.p) * dt * .12;
      }
    },
  };
}
