import * as THREE from 'three';
import { label } from './world.js';

// Fireworks and paper lanterns. Every star and spark is solved in the vertex shader
// from its launch data, so nothing is simulated or uploaded per frame.
const RIBBONS = 3200, SPARKS = 14000, RISE = 1.05, TAU = Math.PI * 2;
// Burning metal salts: strontium, calcium, magnesium, barium, copper, potassium.
const COLORS = ['#ff2a20', '#ff7a18', '#ffe2b0', '#34e06a', '#3a7bff', '#b04dff', '#ff4a80', '#ffb43c'];
const GOLD = '#ffab42', SILVER = '#e9f0ff';
const COLD = [COLORS[2], COLORS[3], COLORS[4]];                  // never used for hearts
const STAR = 0, SHELL = 1, STROBE = 2, LINE = 3, GILT = 4;      // ribbon kinds
const SPARK = 0, FLASH = 1, SMOKE = 2, CRACKLE = 3, GLOW = 4;   // point kinds
const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
const rand = (a = 1, b = 0) => b + Math.random() * (a - b), any = a => a[Math.random() * a.length | 0];

// A: origin, birth. B: velocity, life. C: colour, kind.
// D: air drag, falling speed, trail seconds (points: seed), width.
const PATH = `attribute vec4 A,B,C,D;uniform float t,scale;varying vec4 c;
  vec3 path(float a){float e=1.-exp(-D.x*a);vec3 p=A.xyz+B.xyz*e/D.x;p.y-=D.y*(a-e/D.x);return p;}`;
const OUT = '\n#include <colorspace_fragment>\n}';

export function makeSky(scene, glow, sound) {
  const u = { map: { value: glow }, t: { value: 0 }, scale: { value: 1 } };
  const fire = { transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending, uniforms: u };

  /* ── Two pools, reused in a circle ───────────────────── */
  const tc = new THREE.Color();
  function pool(geo, n, Buffer) {
    const data = new Float32Array(n * 16), buf = new Buffer(data, 16); buf.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < n; i++) { data[i * 16 + 3] = -999; data[i * 16 + 7] = 1; data[i * 16 + 12] = 1; }
    ['A', 'B', 'C', 'D'].forEach((k, i) => geo.setAttribute(k, new THREE.InterleavedBufferAttribute(buf, 4, i * 4)));
    let head = 0, first = 0, fresh = 0; const s = { until: 0 };
    s.put = (px, py, pz, birth, vx, vy, vz, life, color, kind, drag, fall, extra, width) => {
      const o = head * 16; tc.set(color);
      data[o] = px; data[o + 1] = py; data[o + 2] = pz; data[o + 3] = u.t.value + birth;
      data[o + 4] = vx; data[o + 5] = vy; data[o + 6] = vz; data[o + 7] = life;
      data[o + 8] = tc.r; data[o + 9] = tc.g; data[o + 10] = tc.b; data[o + 11] = kind;
      data[o + 12] = drag; data[o + 13] = fall; data[o + 14] = extra; data[o + 15] = width;
      s.until = Math.max(s.until, u.t.value + birth + life + 2); head = (head + 1) % n; fresh++;
    };
    // Send only the new entries to the graphics card.
    s.flush = () => {
      if (!fresh) return;
      if (fresh >= n) buf.addUpdateRange(0, n * 16);
      else if (first + fresh <= n) buf.addUpdateRange(first * 16, fresh * 16);
      else { buf.addUpdateRange(first * 16, (n - first) * 16); buf.addUpdateRange(0, (first + fresh - n) * 16); }
      buf.needsUpdate = true; first = head; fresh = 0;
    };
    return s;
  }

  /* ── Stars with trails: thin ribbons along the real path ─ */
  const rg = new THREE.InstancedBufferGeometry(), rows = [-1, 0, .05, .13, .25, .42, .66, 1], rp = [], ri = [];
  rows.forEach((s, i) => { rp.push(-1, s, 0, 1, s, 0); if (i) { const n = i * 2; ri.push(n - 2, n - 1, n + 1, n - 2, n + 1, n); } });
  rg.setAttribute('position', new THREE.Float32BufferAttribute(rp, 3)); rg.setIndex(ri); rg.instanceCount = RIBBONS;
  const stars = pool(rg, RIBBONS, THREE.InstancedInterleavedBuffer);
  const ribbons = new THREE.Mesh(rg, new THREE.ShaderMaterial({
    ...fire, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor,
    vertexShader: `${PATH}varying vec3 q;
      void main(){float a=t-A.w,L=D.z,K=C.w,s=max(0.,position.y);c=vec4(0.);q=vec3(0.);
        if(a<0.||a>B.w+L){gl_Position=vec4(2.,2.,2.,1.);return;}
        float e=clamp(a-s*L,0.,B.w),old=a-e,since=clamp(old/L,0.,1.),l=e/B.w,seed=fract(dot(B.xyz,vec3(7.13,3.71,5.37)));
        vec3 p=path(e),v=B.xyz*exp(-D.x*e)-vec3(0.,D.y*(1.-exp(-D.x*e)),0.);
        // Sparks left behind sink and drift a little.
        p+=vec3(.35,-.55,.1)*old*old*(K==3.?0.:1.);
        if(K==1.){float w=min(e*3.,1.)*.16;p.x+=w*sin(e*17.+seed*40.);p.z+=w*cos(e*13.+seed*40.);}
        vec4 m=viewMatrix*vec4(p,1.);vec3 d=mat3(viewMatrix)*v;vec2 dir=d.xy*-m.z+m.xy*d.z;float dl=length(dir);dir=dl>.0001?dir/dl:vec2(0.,1.);
        float px=-m.z/scale,w=D.w*mix(1.,.5,since),wide=max(w,1.7*px);
        m.xy+=dir*wide*(position.y<0.?1.:0.)+vec2(-dir.y,dir.x)*position.x*wide;gl_Position=projectionMatrix*m;
        float f=pow(1.-since,1.5)*mix(1.,.68,smoothstep(0.,.12,since));
        f*=K==1.?.75+.25*sin(e*70.+seed*9.):1.-smoothstep(K==3.?.62:.6,1.,l)*.92;
        f*=1.-.28*(.5+.5*sin(t*(17.+seed*13.)+seed*60.))*smoothstep(.15,.5,l);
        if(K==2.)f*=mix(1.,.08+1.3*step(.6,fract(t*(5.+seed*3.)+seed*9.)),smoothstep(.42,.5,l));
        // White-hot, then the colour of the salt, then a dying ember.
        vec3 hot=vec3(1.,.95,.84),ember=vec3(1.,.20,.025);
        float heat=K==3.?exp(-e*4.)*.7:K==1.?.3:exp(-e*4.5);
        vec3 k=mix(C.rgb,hot,heat*(1.-since*.8));
        if(K!=3.)k=mix(k,K==4.?vec3(1.,.36,.06):mix(C.rgb,ember,.55),since*.75);
        k=mix(k,ember,(K==3.?.45:.85)*smoothstep(.62,1.,l));
        c=vec4(k*(K==3.?1.12:1.45),f*min(1.,w/wide*1.25));q=vec3(position.x,position.y<0.?1.:0.,(K==3.?.10:.10+.75*heat)*(1.-since));}`,
    fragmentShader: `varying vec4 c;varying vec3 q;void main(){float f=max(0.,1.-dot(q.xy,q.xy)),g=f*f,core=g*g*f;
      gl_FragColor=vec4(mix(c.rgb,vec3(1.,.97,.9),core*q.z),1.);
      #include <colorspace_fragment>
      float a=min(1.,(g*.55+core*.9)*c.a);gl_FragColor=vec4(gl_FragColor.rgb*a,a*.8);}`,
  }));

  /* ── Loose sparks, flashes and smoke: points ─────────── */
  const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(SPARKS * 3), 3));
  const dust = pool(pg, SPARKS, THREE.InterleavedBuffer);
  const points = new THREE.Points(pg, new THREE.ShaderMaterial({
    ...fire,
    vertexShader: `${PATH}varying vec2 n;
      void main(){float a=t-A.w,l=a/B.w,K=C.w;c=vec4(0.);n=vec2(-1.);gl_PointSize=1.;
        if(a<0.||l>1.){gl_Position=vec4(2.,2.,2.,1.);return;}
        vec3 p=path(a);float f,s=D.w;vec3 k=C.rgb;
        if(K==0.){f=(1.-l)*(.55+.45*sin(t*31.+D.z*60.));k=mix(mix(vec3(1.,.86,.6),k,smoothstep(0.,.12,l)),vec3(1.,.20,.025),smoothstep(.4,1.,l)*.8)*1.4;}
        else if(K==1.){f=exp(-l*5.)*(1.-l);s*=.55+.45*min(1.,l*5.);k=mix(vec3(1.,.97,.9),k,smoothstep(0.,.4,l));}
        else if(K==2.){p.x+=a*.55;f=smoothstep(0.,.06,l)*(1.-l)*(1.-l);f*=.035+.34*exp(-a*1.7);k=mix(vec3(.42,.46,.58),k,.25+.55*exp(-a*1.1));s*=.45+.75*sqrt(l);n=vec2(D.z*6.28,1.);}
        else if(K==3.){f=step(.45,fract(t*13.+D.z*7.))*(1.-l*.5);}
        else f=(1.-l)*(1.-l)*.2;
        vec4 m=viewMatrix*vec4(p,1.);gl_Position=projectionMatrix*m;
        float z=max(.1,-m.z),size=s*scale/z,small=K==0.||K==3.?3.2:1.;gl_PointSize=min(max(size,small),scale*.55);
        c=vec4(k,f*min(1.,size/small));}`,
    fragmentShader: `varying vec4 c;varying vec2 n;void main(){vec2 p=gl_PointCoord-.5;float r=max(0.,1.-dot(p,p)*4.),a=r*r;
      if(n.y>0.){p+=.05*sin(p.yx*13.+n.x);a*=(.55+.45*sin(p.x*11.+n.x)*sin(p.y*9.+n.x*1.7));}
      gl_FragColor=vec4(c.rgb,a*c.a);${OUT}`,
  }));
  for (const o of [ribbons, points]) { o.frustumCulled = false; o.visible = false; o.renderOrder = 2; scene.add(o); }
  const flush = () => { stars.flush(); dust.flush(); };

  /* ── One soft light shared by every burst ────────────── */
  const lamp = new THREE.PointLight('#ffffff', 0, 0, 0); lamp.position.set(0, 30, -30); scene.add(lamp);
  const pulses = Array.from({ length: 12 }, () => ({ at: -99, x: 0, y: 0, z: 0, r: 0, g: 0, b: 0, k: 0 })); let pulse = 0;
  const shine = (p, delay, color, k) => { const s = pulses[pulse]; pulse = (pulse + 1) % pulses.length; tc.set(color).lerp(white, .35); s.at = u.t.value + delay; s.x = p.x; s.y = p.y; s.z = p.z; s.r = tc.r; s.g = tc.g; s.b = tc.b; s.k = calm ? k * .35 : k; };
  const white = new THREE.Color('#ffe6c4');

  /* ── Pieces of a firework ────────────────────────────── */
  // The shell climbs, slowing as it goes, and arrives at p exactly when it breaks.
  function rise(p, delay) {
    const k = 1.5, reach = (1 - Math.exp(-k * RISE)) / k, x0 = p.x + rand(3, -3), z0 = p.z + rand(2, -2), y0 = -.5;
    const vx = (p.x - x0) / reach, vy = (p.y - y0) / reach, vz = (p.z - z0) / reach;
    stars.put(x0, y0, z0, delay, vx, vy, vz, RISE, '#ff9a3c', SHELL, k, 0, .42, .17);
    for (let i = 0; i < 46; i++) {
      const a = RISE * i / 46, e = (1 - Math.exp(-k * a)) / k, s = Math.exp(-k * a) * .12;
      dust.put(x0 + vx * e + rand(.12, -.12), y0 + vy * e, z0 + vz * e, delay + a, vx * s + rand(.7, -.7), vy * s, rand(.7, -.7), rand(1.1, .4), GOLD, SPARK, 2, 1.5, Math.random(), rand(.42, .22));
    }
  }
  function flash(p, d, color, size, puffs = 5) {
    const q = calm ? .5 : 1;
    dust.put(p.x, p.y, p.z, d, 0, 0, 0, .34, color, FLASH, 1, 0, 0, size * 1.2 * q);
    dust.put(p.x, p.y, p.z, d, 0, 0, 0, 1.5, color, GLOW, 1, 0, 0, size * 4.2);
    for (let i = 0; i < puffs; i++) dust.put(p.x, p.y, p.z, d + .04, rand(1.6, -1.6) * size * .55, rand(1.2, -.8) * size * .5, rand(1, -1) * size * .3, rand(6.5, 4.5), color, SMOKE, 2.1, .12, Math.random(), size * rand(1.35, .85));
    shine(p, d, color, Math.min(1, size / 9));
  }
  // A ball of stars. o: count, size, color, drag, fall, life, trail, width, kind, shell thickness.
  const S = { x: 0, y: 0, z: 0 };
  const sphere = (i, n, turn) => { const y = 1 - 2 * (i + .5) / n, q = Math.sqrt(1 - y * y), a = i * 2.39996 + turn; S.x = Math.cos(a) * q; S.y = y; S.z = Math.sin(a) * q; };
  function ball(p, d, o) {
    const turn = rand(TAU), rough = o.rough ?? .06;
    for (let i = 0; i < o.n; i++) {
      sphere(i, o.n, turn); const v = o.size * o.drag * rand(1 + rough, 1 - rough * 1.6), j = rough * v;
      const vx = S.x * v + rand(j, -j), vy = S.y * v + rand(j, -j) + (o.lift || 0), vz = S.z * v + rand(j, -j), life = o.life * rand(1.12, .86);
      stars.put(p.x, p.y, p.z, d, vx, vy, vz, life, o.color, o.kind ?? STAR, o.drag, o.fall, o.trail, (o.width ?? .17) * 1.7);
      if (o.glitter) for (let g = 0; g < o.glitter; g++) shed(p, d, vx, vy, vz, o.drag, o.fall, rand(life * .95, life * .22), o.gold || GOLD, SPARK, rand(1.7, .7), .35);
      if (o.crackle && !calm) for (let g = 0; g < o.crackle; g++) shed(p, d, vx, vy, vz, o.drag, o.fall, life * rand(1.05, .8), '#ffdf9e', CRACKLE, rand(.34, .12), 3.4);
    }
  }
  // Leaves a loose spark where a star will be after `a` seconds.
  function shed(p, d, vx, vy, vz, k, fall, a, color, kind, life, loose) {
    const q = Math.exp(-k * a), e = (1 - q) / k;
    dust.put(p.x + vx * e, p.y + vy * e - fall * (a - e), p.z + vz * e, d + a, vx * q * .4 + rand(loose, -loose), vy * q * .4 - fall * .5 + rand(loose, -loose), vz * q * .4 + rand(loose, -loose), life, color, kind, 2.4, 1.3, Math.random(), kind === CRACKLE ? rand(.52, .34) : rand(.6, .32));
  }
  function ring(p, d, o) {
    const tilt = rand(1.1, .35), spin = rand(TAU), ct = Math.cos(tilt), st = Math.sin(tilt), cs = Math.cos(spin), ss = Math.sin(spin);
    for (let i = 0; i < o.n; i++) {
      const a = i / o.n * TAU, v = o.size * o.drag * rand(1.025, .975), x = Math.cos(a), y = Math.sin(a) * ct, z = Math.sin(a) * st;
      stars.put(p.x, p.y, p.z, d, (x * cs - y * ss) * v, (x * ss + y * cs) * v, z * v, o.life * rand(1.08, .92), o.color, STAR, o.drag, o.fall, o.trail, .36);
    }
  }

  const TYPES = {
    // Round and full, with a second colour in the heart of it.
    peony(p, d, s, c, c2) { ball(p, d, { n: 130, size: s, color: c, drag: 2.5, fall: 1.7, life: 2.3, trail: .3, width: .24 }); ball(p, d, { n: 44, size: s * .48, color: c2, drag: 2.5, fall: 1.5, life: 2, trail: .24, width: .22 }); },
    // Long trails, ending in crackle.
    chrysanthemum(p, d, s, c) { ball(p, d, { n: 104, size: s * 1.12, color: c, drag: 1.9, fall: 2.2, life: 2.7, trail: .85, width: .17, crackle: 5 }); },
    // Heavy golden strands that hang and fall.
    willow(p, d, s) { ball(p, d, { n: 74, size: s * 1.05, color: '#ff9a30', drag: 1.55, fall: 3.3, life: 3.9, trail: 2.3, width: .16, kind: GILT, rough: .12, lift: 2, glitter: 10 }); },
    ring(p, d, s, c, c2) { ring(p, d, { n: 58, size: s * 1.08, color: c, drag: 2.3, fall: 1.6, life: 2.4, trail: .3 }); ball(p, d, { n: 46, size: s * .46, color: c2, drag: 2.5, fall: 1.5, life: 2.1, trail: .22 }); },
    // White stars that blink out one by one.
    strobe(p, d, s, c) { ball(p, d, { n: 60, size: s * .98, color: SILVER, drag: 2.3, fall: 1.5, life: 3.2, trail: .1, width: .22, kind: calm ? STAR : STROBE, rough: .12 }); ball(p, d, { n: 62, size: s * .72, color: c, drag: 2.4, fall: 1.7, life: 2, trail: .3 }); },
    // Six comets that each break again.
    multi(p, d, s, c, c2) {
      const turn = rand(TAU), k = 1.7, wait = .62, e = (1 - Math.exp(-k * wait)) / k;
      ball(p, d, { n: 40, size: s * .42, color: GOLD, drag: 2.4, fall: 1.7, life: 1.4, trail: .35 });
      for (let i = 0; i < 6; i++) {
        const a = turn + i * TAU / 6, v = s * k * 1.15, vx = Math.cos(a) * v, vy = Math.sin(a) * v * .8 + 2, vz = rand(.5, -.5) * v, q = { x: p.x + vx * e, y: p.y + vy * e, z: p.z + vz * e };
        stars.put(p.x, p.y, p.z, d, vx, vy, vz, wait, GOLD, GILT, k, 0, .5, .34);
        const late = d + wait + i * .045; ball(q, late, { n: 26, size: s * .4, color: i % 2 ? c : c2, drag: 2.9, fall: 1.7, life: 1.6, trail: .26, crackle: 1 });
        dust.put(q.x, q.y, q.z, late, 0, 0, 0, .22, SILVER, FLASH, 1, 0, 0, s * (calm ? .3 : .6));
      }
    },
  };
  const BAG = ['peony', 'peony', 'chrysanthemum', 'chrysanthemum', 'willow', 'willow', 'ring', 'strobe', 'multi']; let last = '';

  function burst(p, kind = 'ball', color, size = 9, delay = 0) {
    color ??= any(COLORS); let second = any(COLORS); if (second === color) second = GOLD;
    rise(p, delay); const d = delay + RISE;
    if (kind === 'heart') {
      if (COLD.includes(color)) color = '#ff2852'; const k = 2.3;
      for (let i = 0; i < 168; i++) {
        const out = i < 112, a = ((out ? i / 112 : (i - 112) / 56) + rand(.004, -.004)) * TAU, s = (out ? 1 : .58) * size / 16 * k * rand(1.03, .965);
        stars.put(p.x, p.y, p.z, d, 16 * Math.sin(a) ** 3 * s, (13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a) + 2) * s, rand(.3, -.3), rand(3.5, 2.9), out ? color : GOLD, STAR, k, .5, .3, rand(.4, .26));
      }
    } else {
      let type = TYPES[kind] ? kind : any(BAG); if (type === last && !TYPES[kind]) type = any(BAG); last = type;
      if (type === 'willow') color = GOLD; TYPES[type](p, d, size, color, second);
    }
    flash(p, d, color, size); flush(); sound.boom(d);
  }

  // Draws the couple's own strokes in fire. strokes: arrays of [u,v] in 0..1
  function skyDrawing(strokes) {
    const X = 0, Y = 21, Z = -85, k = 1.7, path = []; let total = 0;
    for (const s of strokes) for (let i = 1; i < s.length; i++) { const l = Math.hypot(s[i][0] - s[i - 1][0], (s[i][1] - s[i - 1][1]) * .75); if (l) { path.push([s[i - 1], s[i], l]); total += l; } }
    if (!total) return;
    const centre = { x: X, y: Y, z: Z }, count = 560, d = RISE; rise(centre, 0);
    // Even spacing along the whole drawing, so every part of the line burns equally.
    let seg = 0, gone = 0;
    for (let i = 0; i < count; i++) {
      const want = (i + .5) / count * total; while (seg < path.length - 1 && gone + path[seg][2] < want) gone += path[seg++][2];
      const [a, b, l] = path[seg], q = Math.min(1, (want - gone) / l), x = (a[0] + (b[0] - a[0]) * q - .5) * 34, y = (.5 - (a[1] + (b[1] - a[1]) * q)) * 25.5;
      const gold = i % 3 === 2, j = gold ? .4 : .12, vx = (x + rand(j, -j)) * k, vy = (y + rand(j, -j)) * k, vz = rand(j, -j) * k, life = rand(8.4, 6.8);
      stars.put(X, Y, Z, d, vx, vy, vz, life, gold ? '#ffa01c' : i % 3 ? '#ff1450' : '#f5062e', LINE, k, .06, .16, gold ? .27 : .34);
      if (i % 2) shed(centre, d, vx, vy, vz, k, .06, rand(6, 1.6), i % 4 === 1 ? '#ff5a7c' : GOLD, SPARK, rand(1.8, .8), .35);
    }
    flash(centre, d, '#ff5a78', 9, 4); flush(); sound.boom(d);
    for (let i = 0; i < 6; i++) burst({ x: (i % 2 ? 1 : -1) * rand(31, 21), y: rand(30, 14), z: -92 }, i % 3 ? 'ball' : 'heart', undefined, 6, 2.6 + i * .6);
  }

  /* ── Paper lanterns ──────────────────────────────────── */
  // Paper skin (part 0), flame (1) and wire hoop (2) in one shape.
  function lanternShape() {
    const p = [], n = [], q = [], idx = [];
    const add = (profile, seg, part) => {
      const g = new THREE.LatheGeometry(profile.map(v => new THREE.Vector2(...v)), seg), base = p.length / 3, P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv;
      for (let i = 0; i < P.count; i++) { p.push(P.getX(i), P.getY(i), P.getZ(i)); n.push(N.getX(i), N.getY(i), N.getZ(i)); q.push(U.getX(i), (P.getY(i) + .66) / 1.42, part); }
      for (const i of g.index.array) idx.push(base + i); g.dispose();
    };
    add([[.36, -.66], [.405, -.45], [.475, -.12], [.535, .2], [.55, .42], [.5, .58], [.37, .69], [.18, .745], [.001, .76]], 16, 0);
    add([[.001, -.63], [.06, -.59], [.075, -.52], [.045, -.4], [.001, -.27]], 6, 1);
    add([[.345, -.665], [.375, -.665], [.375, -.63]], 16, 2);
    const g = new THREE.BufferGeometry(); for (const [k, d] of [['position', p], ['normal', n], ['q', q]]) g.setAttribute(k, new THREE.Float32BufferAttribute(d, 3)); g.setIndex(idx); return g;
  }
  const lg = lanternShape(), lm = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { t: { value: 0 } }]), side: THREE.DoubleSide, fog: true,
    vertexShader: `attribute vec3 q;uniform float t;varying vec3 k;varying vec4 w;
      #include <fog_pars_vertex>
      void main(){mat4 M=modelMatrix;float s=1.;vec3 p=position;
      #ifdef USE_INSTANCING
        M=M*instanceMatrix;s=float(gl_InstanceID)*1.7;
      #endif
        float fl=.5+.27*sin(t*9.1+s)+.23*sin(t*14.7+s*2.3);
        if(q.z==1.){float h=(p.y+.63)*2.8;p.x+=.05*h*h*sin(t*8.3+s);p.y+=h*.07*fl;}
        vec4 mvPosition=viewMatrix*M*vec4(p,1.);vec3 N=normalize(mat3(viewMatrix)*mat3(M)*normal);
        k=q;w=vec4(abs(dot(N,normalize(mvPosition.xyz))),fl,s,0.);gl_Position=projectionMatrix*mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `varying vec3 k;varying vec4 w;
      #include <fog_pars_fragment>
      void main(){vec3 c;float y=clamp(k.y,0.,1.);
        if(k.z>1.5)c=vec3(.10,.035,.012);
        else if(k.z>.5)c=mix(vec3(1.5,1.15,.62),vec3(1.4,.55,.10),smoothstep(.05,.27,k.y));
        else{
          // Light from the flame falls off up the paper and shows through it most where we look straight in.
          float b=1.05*exp(-y*2.1)+.12,d=y-.13,spot=exp(-d*d*26.)*w.x*w.x;b=b*(.62+.38*w.x)+spot*.85;b*=.84+.22*w.y;
          float a=k.x*6.2832,x=k.x*8.,seam=abs(fract(x)-.5)*2.,rib=abs(fract(y*4.6+.12)-.5)*2.;
          float wrinkle=sin(a*7.+y*17.+w.z)*sin(y*31.-a*3.)+.6*sin(a*19.+sin(y*23.+w.z)*1.7);
          b*=1.+.055*wrinkle;b*=1.-.30*smoothstep(.90,.985,seam);b*=1.-.20*smoothstep(.90,.99,rib);b*=1.-.55*(1.-smoothstep(.0,.035,y));
          if(!gl_FrontFacing)b=b*.9+.12;
          c=mix(vec3(.62,.115,.018),vec3(1.,.40,.085),smoothstep(.08,.55,b))*b*1.25;c=mix(c,vec3(1.15,.80,.38),smoothstep(.75,1.6,b)*.75);
        }
        gl_FragColor=vec4(c,1.);
        #include <fog_fragment>
        #include <colorspace_fragment>
      }` });
  const FLOCK = 90, flock = new THREE.InstancedMesh(lg, lm, FLOCK), o = new THREE.Object3D();
  flock.frustumCulled = false; scene.add(flock);
  const fg = new THREE.BufferGeometry(), fp = new THREE.BufferAttribute(new Float32Array(FLOCK * 3), 3); fg.setAttribute('position', fp);
  const halo = new THREE.PointsMaterial({ map: glow, size: 4.4, color: '#ff8430', transparent: true, opacity: .26, depthWrite: false, blending: THREE.AdditiveBlending });
  const fpts = new THREE.Points(fg, halo); fpts.frustumCulled = false; scene.add(fpts);
  const seeds = Array.from({ length: FLOCK }, (_, i) => ({ a: i * 2.4, r: 48 + (i * 37 % 60), y: (i * 13 % 50), v: .35 + (i % 7) * .07, s: 1.05 + (i * 29 % 11) * .035 }));
  let amount = 26;

  const wishes = [];
  function wish(text) {
    const g = new THREE.Group(), body = new THREE.Mesh(lg, lm); body.scale.setScalar(1.15); g.add(body);
    const h = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: '#ff8430', opacity: .34, depthWrite: false, blending: THREE.AdditiveBlending })); h.scale.setScalar(4.4); h.position.y = -.25; g.add(h);
    const l = label(text, .8, { font: 'Kalam', size: 64 }); l.position.y = -1.45; l.renderOrder = 3; g.add(l);
    g.position.set(-26 + Math.random() * 1.5, 1.4, Math.random() * 1.5); g.userData = { age: 0, p: Math.random() * 6 };
    scene.add(g); wishes.push(g);
    if (wishes.length > 14) { const old = wishes.shift(); scene.remove(old); old.children[1].material.dispose(); old.children[2].material.map.dispose(); old.children[2].material.dispose(); }
    return g;
  }

  return {
    burst, skyDrawing, wish, u,
    many(on) { amount = on ? FLOCK : 26; },
    update(t, dt) {
      u.t.value = lm.uniforms.t.value = t; ribbons.visible = t < stars.until; points.visible = t < dust.until;
      // The scene light follows whichever burst is brightest.
      let r = 0, g = 0, b = 0, sum = 0, best = 0;
      for (let i = 0; i < pulses.length; i++) {
        const s = pulses[i], a = t - s.at; if (a < 0 || a > 2.5) continue;
        const k = s.k * Math.min(1, a * 18) * (Math.exp(-a * 7) * .55 + Math.exp(-a * 1.9) * .45); sum += k; r += s.r * k; g += s.g * k; b += s.b * k;
        if (k > best) { best = k; lamp.position.set(s.x, s.y, s.z); }
      }
      if (sum > .002) { lamp.color.setRGB(r / sum, g / sum, b / sum); lamp.intensity = Math.min(1.3, sum) * 1.1; } else lamp.intensity = 0;

      for (let i = 0; i < FLOCK; i++) {
        const s = seeds[i], y = 4 + (s.y + t * s.v) % 52, a = s.a + t * .004, grow = i < amount ? Math.min(1, (y - 4) / 4, (56 - y) / 6) : 0;
        o.position.set(Math.cos(a) * s.r + Math.sin(t * .3 + i), y, Math.sin(a) * s.r); o.rotation.set(Math.sin(t * .6 + i) * .09, i, Math.cos(t * .47 + i * 1.3) * .07); o.scale.setScalar(Math.max(.0001, grow * s.s)); o.updateMatrix(); flock.setMatrixAt(i, o.matrix);
        fp.setXYZ(i, o.position.x, grow > .3 ? y - .35 : -60, o.position.z);
      }
      flock.instanceMatrix.needsUpdate = fp.needsUpdate = true;
      for (const g of wishes) {
        const d = g.userData; d.age += dt;
        // Rise, then hang in the sky above the clearing.
        const top = 15 + d.p * 2.5; g.position.y += Math.max(0, top - g.position.y) * dt * .09 + (g.position.y < top - .5 ? dt * .45 : 0);
        if (g.position.y < top - 1) g.position.z -= dt * .25;
        g.position.x += Math.sin(t * .5 + d.p) * dt * .12;
        g.children[0].rotation.set(Math.sin(t * .8 + d.p) * .07, d.p + Math.sin(t * .21 + d.p) * .3, Math.cos(t * .63 + d.p) * .06);
      }
    },
  };
}
