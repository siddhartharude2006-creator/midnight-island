import * as THREE from 'three';

// Living details for the island. Seven draw calls; nearly all motion happens in the shaders.
const TAU = Math.PI * 2, SEA = -.72;
let seed = 41;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const range = (a, b) => a + rnd() * (b - a);
const pick = a => a[Math.floor(rnd() * a.length)];
const lin = c => new THREE.Color(c).toArray();

// Shared by hulls, lamps and flames so that they all ride the same wave.
// a: anchor xyz + phase. m: bob height, tilt, drift radius.
const BOB = `vec3 bob(vec3 p,vec4 a,vec3 m,float t){
  p.y+=p.x*m.y*sin(t*.8+a.w)+p.z*m.y*1.4*sin(t*1.1+a.w*2.)+m.x*sin(t*1.2+a.w*1.7);
  return p+a.xyz+vec3(sin(t*.11+a.w),0.,cos(t*.09+a.w))*m.z;}
  float flick(float t,float w){return .5+.5*sin(t*7.3+w*5.)*sin(t*11.9+w*3.);}`;
const OUT = '\n#include <colorspace_fragment>\n}';

const BOATS = [[70, 15, 1.9], [21, -66, .35], [-60, -25, -1.1]]; // x, z, heading
const KITE_STALL = [13.5, 3, -12.5];

export function makeAmbience(scene, { glow, calm = false } = {}) {
  const time = { value: 0 }, scale = { value: 1 }, flicker = { value: calm ? 0 : 1 }, boost = { value: 0 }, focusU = { value: new THREE.Vector2(0, 99) };

  const geometry = attrs => {
    const g = new THREE.BufferGeometry();
    for (const [name, [data, size]] of Object.entries(attrs)) g.setAttribute(name, new THREE.Float32BufferAttribute(data, size));
    return g;
  };
  const add = (Type, geo, opts, order = 0) => {
    const o = new Type(geo, new THREE.ShaderMaterial(opts));
    o.frustumCulled = false; o.renderOrder = order; scene.add(o); return o;
  };
  const light = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending };

  /* ── Boats and diyas: solid parts ───────────────────── */
  const B = { p: [], n: [], c: [], a: [], m: [], e: [] };   // e: own light, flame sway
  const L = { p: [], c: [], a: [], m: [], k: [] };          // lamps, fireflies, steam. k: size, kind
  const S = { p: [], a: [], s: [], i: [] };                 // light on the water
  const lamp = (p, color, a, m, size, kind = 0) => { L.p.push(...p); L.c.push(...lin(color)); L.a.push(...a); L.m.push(...m); L.k.push(size, kind); };
  const shine = (a, len, width, round) => {
    const n = S.p.length / 3;
    for (const [x, y] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) { S.p.push(x, y, 0); S.a.push(...a); S.s.push(len, width, round); }
    S.i.push(n, n + 1, n + 2, n, n + 2, n + 3);
  };
  const part = (geo, color, a, m, { at = [0, 0, 0], yaw = 0, own = 0, flame = 0 } = {}) => {
    const g = geo.index ? geo.toNonIndexed() : geo; g.translate(...at); g.rotateY(yaw); g.computeVertexNormals();
    const p = g.attributes.position, n = g.attributes.normal, c = lin(color), tip = lin('#ff7a1c');
    for (let i = 0; i < p.count; i++) {
      const h = flame ? Math.min(1, Math.max(0, (p.getY(i) - at[1]) / flame + .5)) : 0;
      B.p.push(p.getX(i), p.getY(i), p.getZ(i)); B.n.push(n.getX(i), n.getY(i), n.getZ(i));
      B.c.push(...c.map((v, k) => v + (tip[k] - v) * h * h)); B.a.push(...a); B.m.push(...m); B.e.push(own, h * h * .07);
    }
    g.dispose();
  };
  // Bends a flat grid; f gets u and v in 0..1 and returns a point.
  const sheet = (nu, nv, f) => {
    const g = new THREE.PlaneGeometry(1, 1, nu, nv), p = g.attributes.position, uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) p.setXYZ(i, ...f(uv.getX(i), uv.getY(i)));
    return g;
  };
  const box = (x, y, z) => new THREE.BoxGeometry(x, y, z);

  BOATS.forEach(([x, z, yaw], i) => {
    const a = [x, SEA, z, i * 2.1 + .4], m = [.13, .035, 1.6], o = { yaw };
    const wide = u => .95 * Math.pow(Math.max(0, 1 - u * u), .55) + .02, top = u => .5 + .6 * u ** 4, keel = u => -.3 + .75 * u ** 4;
    part(sheet(12, 5, (u, v) => { u = u * 2 - 1; const q = v * Math.PI; return [u * 3.1, top(u) - Math.sin(q) * (top(u) - keel(u)), Math.cos(q) * wide(u)]; }), ['#8a4a2c', '#2b7f88', '#9c3348'][i], a, m, { ...o, own: .1 });
    part(sheet(10, 1, (u, v) => { u = (u * 2 - 1) * .92; return [u * 3.1, .2 + .5 * u ** 4, (.5 - v) * 1.8 * wide(u)]; }), '#c48a55', a, m, { ...o, own: .4 });
    part(sheet(2, 6, (u, v) => { v = v * 2 - 1; return [(u - .5) * 2.7, 2 - v * v * .42, -v * .92]; }), ['#d8324c', '#e79a3c', '#2b8f98'][i], a, m, { ...o, own: .42 });
    for (const px of [-1.2, 1.2]) for (const pz of [-.78, .78]) part(box(.07, 1.35, .07), '#e9c792', a, m, { ...o, at: [px, 1.05, pz], own: .3 });
    part(box(1.7, .28, 1), '#d8324c', a, m, { ...o, at: [0, .38, 0], own: .35 });
    for (const px of [-1.5, 1.5]) {
      part(new THREE.SphereGeometry(.16, 7, 5), '#ffd99a', a, m, { ...o, at: [px, 1.5, 0], own: 1 });
      lamp([px * Math.cos(yaw), 1.5, -px * Math.sin(yaw)], '#ff9a38', a, m, 5.5);
    }
    shine(a, 13, 1.9, 0);
  });

  const diya = (x, y, z, floating) => {
    const a = [x, y, z, rnd() * TAU], m = floating ? [.035, .07, .25] : [0, 0, 0];
    part(new THREE.LatheGeometry([[.001, -.03], [.12, -.02], [.23, .09], [.19, .09], [.001, .05]].map(p => new THREE.Vector2(...p)), 9), floating ? '#c8623a' : '#b8502f', a, m, { own: .22 });
    part(new THREE.SphereGeometry(.05, 6, 6).scale(1, 2.1, 1), '#fff0b0', a, m, { at: [0, .19, 0], own: 1, flame: .21 });
    lamp([0, .2, 0], '#ff9a3c', a, m, 1.15);
    shine([x, floating ? SEA : .01, z, a[3]], floating ? 1.7 : .62, floating ? .3 : .62, floating ? 0 : 1);
  };
  for (let i = 0; i < 14; i++) diya(46.5 + i * .95 + range(-.3, .3), SEA + .03, (i % 2 ? 1 : -1) * range(3, 6.6), true);
  for (let i = 0; i < 8; i++) { const q = (Math.floor(i / 2) * 90 + (i % 2 ? 55 : 35)) / 360 * TAU; diya(Math.sin(q) * 11.1, .08, Math.cos(q) * 11.1, false); }

  add(THREE.Mesh, geometry({ position: [B.p, 3], normal: [B.n, 3], tint: [B.c, 3], a: [B.a, 4], m: [B.m, 3], e: [B.e, 2] }), {
    uniforms: { t: time, fl: flicker }, side: THREE.DoubleSide,
    vertexShader: `attribute vec3 tint,m;attribute vec4 a;attribute vec2 e;uniform float t,fl;varying vec3 c;${BOB}
      void main(){vec3 p=position;p.x+=e.y*fl*sin(t*6.+a.w*4.);p.z+=e.y*fl*sin(t*7.7+a.w);
      vec4 v=viewMatrix*vec4(bob(p,a,m,t),1.);gl_Position=projectionMatrix*v;
      vec3 k=vec3(.20,.24,.42)*(.65+.35*normal.y)+vec3(.30,.32,.42)*max(0.,dot(normal,vec3(.38,.80,.47)));
      c=mix(tint*(k+vec3(1.,.72,.42)*e.x),vec3(.020,.037,.212),clamp((-v.z-55.)/135.,0.,1.)*.75*(1.-e.x));}`,
    fragmentShader: 'varying vec3 c;void main(){gl_FragColor=vec4(c,1.);' + OUT,
  });

  /* ── Light on the water, reaching towards the viewer ── */
  const sg = geometry({ position: [S.p, 3], a: [S.a, 4], s: [S.s, 3] }); sg.setIndex(S.i);
  add(THREE.Mesh, sg, {
    ...light, uniforms: { t: time, fl: flicker }, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    vertexShader: `attribute vec4 a;attribute vec3 s;uniform float t,fl;varying vec2 q;varying vec4 k;${BOB}
      void main(){vec2 d=cameraPosition.xz-a.xz;d/=max(.01,length(d));
      float along=mix(position.y*1.1-.1,position.y*2.-1.,s.z)*s.x;
      vec3 w=bob(vec3(0.),a,vec3(0.,0.,s.z>.5?0.:(s.x>5.?1.6:.25)),t);
      w.xz+=d*along+vec2(-d.y,d.x)*position.x*s.y;w.y+=.07;
      q=vec2(position.x,position.y);k=vec4(s.x>5.?17.:9.,mod(t*1.7+a.w,6.2832),s.z,(s.x>5.?1.5:1.)*(1.-fl*.22*flick(t,a.w)));
      gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);}`,
    fragmentShader: `varying vec2 q;varying vec4 k;void main(){
      float r=clamp(1.-dot(vec2(q.x,q.y*2.-1.),vec2(q.x,q.y*2.-1.)),0.,1.);
      float x=q.x+.22*sin(q.y*k.x*1.3+k.y);
      float band=.45+.55*sin(q.y*k.x*2.+sin(q.x*2.5+k.y)*1.2-k.y);
      float f=clamp(1.-x*x,0.,1.)*smoothstep(0.,.1,q.y)*(1.-q.y)*(1.-q.y)*max(0.,band)*(1.-smoothstep(.7,1.,abs(q.x)));
      gl_FragColor=vec4(1.,.40,.09,min(1.,mix(f,r*r*.3,k.z)*k.w));${OUT}`,
  });

  /* ── Lamps, fireflies and steam: one cloud of points ── */
  const grass = (x, z) => Math.abs(z) > 5 && !(Math.abs(x) < 8.5 && z > 6) && !(Math.abs(x) < 6 && z < 0) && Math.hypot(x, z) > 15 && Math.hypot(x + 26, z) > 9 && Math.hypot(Math.abs(x) - 13.5, Math.abs(z) - 12.5) > 3.6;
  for (let n = 0, i = 0; n < 130 && i < 3000; i++) {
    const q = rnd() * TAU, r = Math.sqrt(range(.17, 1)) * 34, x = Math.cos(q) * r, z = Math.sin(q) * r;
    if (!grass(x, z)) continue;
    lamp([0, 0, 0], pick(['#dcff72', '#ffe27a', '#b8ff8a']), [x, range(.45, 1.7), z, rnd() * TAU], [range(.5, 1.1), range(.25, .5), range(.7, 1.5)], range(.5, .8), 1); n++;
  }
  // The chai counter faces the clock; steam slips out in front of the awning.
  for (let i = 0; i < 24; i++) { const w = i % 3 - 1; lamp([.734, 0, -.679], '#aab4d8', [-12.72 + w * .62, 1.2, 11.78 + w * .67, i / 24 + range(0, .03)], [range(.09, .13), range(.1, .25), rnd() * TAU], range(1, 1.5), 2); }

  add(THREE.Points, geometry({ position: [L.p, 3], tint: [L.c, 3], a: [L.a, 4], m: [L.m, 3], k: [L.k, 2] }), {
    ...light, uniforms: { t: time, scale, map: { value: glow }, fl: flicker, me: focusU },
    vertexShader: `attribute vec3 tint,m;attribute vec4 a;attribute vec2 k;uniform float t,scale,fl;uniform vec2 me;varying vec4 c;${BOB}
      void main(){vec3 p;float s=k.x,f=1.,cap=.12;
      if(k.y<.5){p=bob(position,a,m,t);f=.9*(1.-fl*.3*flick(t,a.w));}
      else if(k.y<1.5){
        p=a.xyz+vec3(sin(t*m.y+a.w)+.4*sin(t*m.y*2.3+a.w*3.),.45*sin(t*m.y*1.7+a.w*2.),cos(t*m.y*.8+a.w*1.3))*vec3(m.x,1.,m.x);
        vec2 d=p.xz-me;float l=length(d);p.xz+=d/max(.1,l)*max(0.,2.-l)*.6;
        f=.06+.94*smoothstep(.05,.85,sin(t*m.z+a.w*4.));cap=.05;}
      else{
        float q=fract(t*m.x+a.w);p=a.xyz+position*q*.8;p.y+=q*1.9;
        p.xz+=vec2(sin(q*5.+m.z),cos(q*4.+m.z))*m.y*q;
        s*=.45+q*1.1;f=.3*smoothstep(0.,.18,q)*(1.-smoothstep(.45,1.,q));cap=.5;}
      vec4 v=viewMatrix*vec4(p,1.);gl_Position=projectionMatrix*v;
      c=vec4(tint,f*smoothstep(.4,1.6,-v.z));gl_PointSize=min(s/max(.1,-v.z),cap)*scale;}`,
    fragmentShader: `uniform sampler2D map;varying vec4 c;void main(){float a=texture2D(map,gl_PointCoord).a;
      gl_FragColor=vec4(mix(c.rgb,vec3(1.,.93,.72),smoothstep(.72,1.,a)*step(.32,c.a)*.8),a*c.a);${OUT}`,
  });

  /* ── Petals ─────────────────────────────────────────── */
  const pg = new THREE.InstancedBufferGeometry(), rim = [[0, -1], [.62, -.25], [.7, .4], [.28, .92], [-.28, .92], [-.7, .4], [-.62, -.25]];
  pg.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, ...rim.flatMap(([x, y]) => [x, y, .32 * (x * x + y * y)])], 3));
  pg.setIndex(rim.flatMap((_, i) => [0, i + 1, (i + 1) % rim.length + 1]));
  const PETALS = 170, pa = [], pb = [], pc = [];
  for (let i = 0; i < PETALS; i++) {
    const kiss = i >= 115, side = rnd() < .5 ? -1 : 1;
    // Down the middle or outside the frames, so none hang in front of a photo.
    const x = kiss ? range(-2.1, 2.1) : rnd() < .78 ? range(-2.6, 2.6) : side * range(5.5, 6);
    pa.push(x, kiss ? range(-28, -14) : range(12, 34), rnd(), range(.055, .095));
    pb.push(range(.065, .105), range(5, 10), rnd() * TAU, range(3.9, 5.4));
    pc.push(...lin(pick(['#ff5fa2', '#ff86b8', '#e63e86', '#ffb3cf', '#f2557c'])).map(v => v * (kiss ? .62 : .85)));
  }
  for (const [n, d, s] of [['a', pa, 4], ['b', pb, 4], ['tint', pc, 3]]) pg.setAttribute(n, new THREE.InstancedBufferAttribute(new Float32Array(d), s));
  pg.instanceCount = PETALS;
  add(THREE.Mesh, pg, {
    uniforms: { t: time }, side: THREE.DoubleSide,
    // Each petal falls for 80% of its cycle, then rests flat before it fades.
    vertexShader: `attribute vec4 a,b;attribute vec3 tint;uniform float t;varying vec3 c;
      void main(){float q=fract(t*b.x+a.z),f=min(1.,q/.8),air=1.-smoothstep(.86,1.,f),s=f*b.y+b.z;
      vec3 p=vec3(a.x+sin(s)*.38,mix(b.w,.12,f)+air*.12*sin(s*2.),a.y+cos(s*.8)*.55);
      float tilt=(.9+.7*sin(s*1.7))*air+1.5708*(1.-air),ct=cos(tilt),st=sin(tilt),cy=cos(s*1.3),sy=sin(s*1.3);
      float near=smoothstep(1.4,3.4,distance(cameraPosition,p));
      vec3 l=position*a.w*smoothstep(0.,.05,q)*(1.-smoothstep(.93,1.,q))*near;
      l=vec3(l.x,l.y*ct-l.z*st,l.y*st+l.z*ct);l=vec3(l.x*cy+l.z*sy,l.y,l.z*cy-l.x*sy);
      c=tint*(.6+.28*position.z/.32+.2*sin(s*1.7)*air);
      gl_Position=projectionMatrix*viewMatrix*vec4(p+l,1.);}`,
    fragmentShader: 'varying vec3 c;void main(){gl_FragColor=vec4(c,1.);' + OUT,
  });

  /* ── Kites ──────────────────────────────────────────── */
  const K = { p: [], c: [], a: [], q: [], i: [] };          // q: tail, string (both 0..1)
  const KITES = [[16.5, 10.5, -17, '#ff4f6d', '#ffd36b'], [21, 13, -13.5, '#ffb52e', '#e8355a'], [13, 14.5, -21, '#36c5c9', '#fff1cf'], [19.5, 16.5, -20, '#a06bff', '#ff9ec0']];
  KITES.forEach(([x, y, z, c1, c2], i) => {
    const a = [x, y, z, i * 1.9], one = lin(c1), two = lin(c2);
    const v = (px, py, c, tail = 0, str = 0) => { K.p.push(px, py, 0); K.c.push(...c); K.a.push(...a); K.q.push(tail, str); return K.p.length / 3 - 1; };
    const edge = [[0, 1.05], [.85, .15], [0, -1.05], [-.85, .15]];
    edge.forEach((e, j) => { const f = edge[(j + 1) % 4], c = j % 2 ? two : one; K.i.push(v(0, .15, c), v(...e, c), v(...f, c)); });
    const strip = (n, w, tail) => {
      for (let j = 0, l, r; j <= n; j++) {
        const q = j / n, c = tail ? (j % 4 < 2 ? one : two) : [.30, .30, .38], h = w * (tail ? 1 - q * .6 : 1), nl = v(-h, 0, c, tail ? q + .001 : 0, tail ? 0 : q + .001), nr = v(h, 0, c, tail ? q + .001 : 0, tail ? 0 : q + .001);
        if (j) K.i.push(l, r, nr, l, nr, nl); l = nl; r = nr;
      }
    };
    strip(18, .11, true); strip(12, .012, false);
  });
  const kg = geometry({ position: [K.p, 3], tint: [K.c, 3], a: [K.a, 4], q: [K.q, 2] }); kg.setIndex(K.i);
  add(THREE.Mesh, kg, {
    uniforms: { t: time, hand: { value: new THREE.Vector3(...KITE_STALL) } }, side: THREE.DoubleSide,
    vertexShader: `attribute vec3 tint;attribute vec4 a;attribute vec2 q;uniform float t;uniform vec3 hand;varying vec3 c;
      const vec3 R=vec3(.7071,0.,.7071),U=vec3(-.297,.905,.297);
      vec3 fly(float s){return a.xyz+vec3(sin(s*.45+a.w)*1.5,sin(s*.7+a.w*2.)*.6,cos(s*.38+a.w)*1.2);}
      void main(){vec3 w;float r=.3*sin(t*.8+a.w);vec2 d=vec2(cos(r),sin(r));
      vec3 low=(R*d.y-U*d.x)*1.05;
      if(q.x>0.)w=mix(fly(t),fly(t-q.x*1.6),q.x)+low+vec3(.35,-3.2,-.35)*q.x+(R*position.x+vec3(.7,0.,.2)*sin(t*2.6-q.x*8.+a.w)*q.x*.45);
      else if(q.y>0.){w=mix(hand,fly(t),q.y)+R*position.x;w.y-=sin(q.y*3.1416)*.9;}
      else w=fly(t)+R*(position.x*d.x-position.y*d.y)+U*(position.x*d.y+position.y*d.x);
      c=tint*(.62+.12*sin(t*.8+a.w+position.x*2.));gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);}`,
    fragmentShader: 'varying vec3 c;void main(){gl_FragColor=vec4(c,1.);' + OUT,
  });

  /* ── Aurora ribbon, drawn before the moon ───────────── */
  const AU = new THREE.PlaneGeometry(1, 1, 56, 4);
  add(THREE.Mesh, AU, {
    ...light, uniforms: { t: time, boost }, side: THREE.DoubleSide,
    vertexShader: `uniform float t;varying vec2 q;varying vec3 h;
      void main(){q=uv;h=mod(vec3(t*.06,t*-.045,t*.11),6.2832);
      float z=mix(-1.75,1.1,uv.x),e=.17+.07*sin(uv.x*7.+h.x)+.035*sin(uv.x*15.+h.y)+uv.y*(.40+.08*sin(uv.x*5.+h.y));
      vec3 p=vec3(sin(z)*cos(e),sin(e),-cos(z)*cos(e))*366.;gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`,
    fragmentShader: `uniform float boost;varying vec2 q;varying vec3 h;void main(){
      float ray=.55+.25*sin(q.x*31.+h.x+2.*sin(q.x*9.+h.y))+.2*sin(q.x*67.+h.z+q.y);
      float a=smoothstep(0.,.22,q.y)*(1.-q.y)*(1.-q.y)*smoothstep(0.,.2,q.x)*(1.-smoothstep(.78,1.,q.x));
      a*=ray*(.6+.4*sin(q.x*6.+h.y));
      gl_FragColor=vec4(mix(vec3(.10,.62,.50),vec3(.42,.20,.78),smoothstep(.1,.75,q.y)),a*(.5+.15*boost));${OUT}`,
  }, -1);

  /* ── Shooting stars ─────────────────────────────────── */
  const SLOTS = 4, from = [], going = [], M = { p: [], i: [] };
  for (let i = 0; i < SLOTS; i++) {
    from.push(new THREE.Vector4(0, 0, 0, -99)); going.push(new THREE.Vector4(1, 0, 0, 1)); // start + birth, velocity + life
    M.p.push(-1, 0, i, 1, 0, i, 1, 1, i, -1, 1, i); M.i.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
  }
  const mg = geometry({ position: [M.p, 3] }); mg.setIndex(M.i);
  const meteors = add(THREE.Mesh, mg, {
    ...light, uniforms: { t: time, from: { value: from }, going: { value: going } }, side: THREE.DoubleSide,
    vertexShader: `uniform float t;uniform vec4 from[${SLOTS}],going[${SLOTS}];varying vec3 q;
      void main(){int i=int(position.z+.5);vec4 f=from[i],g=going[i];float s=t-f.w,l=s/g.w,on=step(0.,s)*step(l,1.);
      vec3 d=normalize(g.xyz),p=f.xyz+g.xyz*s,side=normalize(cross(p,d));
      p+=-d*position.y*min(length(g.xyz)*s,62.)+side*position.x*mix(1.5,.35,position.y);
      q=vec3(position.xy,on*smoothstep(0.,.15,l)*(1.-smoothstep(.55,1.,l)));
      gl_Position=on*projectionMatrix*viewMatrix*vec4(p,1.);}`,
    fragmentShader: `varying vec3 q;void main(){float w=clamp(1.-q.x*q.x,0.,1.),y=1.-q.y;
      gl_FragColor=vec4(mix(vec3(.45,.60,1.),vec3(1.,.95,.82),y*y),w*w*y*y*smoothstep(0.,.025,q.y)*q.z*.9);${OUT}`,
  });
  meteors.visible = false;
  let finale = false, next = 5, slot = 0, busy = 0;
  function shoot(t) {
    // In the finale the camera looks towards -z, so keep them in that part of the sky.
    const az = finale ? (Math.random() - .5) * 1.7 : Math.random() * TAU, e = .24 + Math.random() * .4, dir = Math.random() < .5 ? -1 : 1, v = 95 + Math.random() * 60, life = .9 + Math.random() * .6;
    const drop = -.25 - Math.random() * .3, R = 300;
    from[slot].set(Math.sin(az) * Math.cos(e) * R, Math.sin(e) * R, -Math.cos(az) * Math.cos(e) * R, t);
    going[slot].set(Math.cos(az) * dir * v, drop * v, Math.sin(az) * dir * v, life);
    slot = (slot + 1) % SLOTS; busy = t + life;
  }

  return {
    scaleUniforms: [scale],
    setFinale(on) { finale = !!on; if (finale) next = Math.min(next, time.value + 1.5); },
    update(t, dt, focus) {
      time.value = calm ? t * .2 : t;
      if (focus) focusU.value.set(focus.x, focus.z);
      boost.value += ((finale ? 1 : 0) - boost.value) * Math.min(1, dt * .5);
      if (calm) return;
      if (t > next) { shoot(t); next = t + (finale ? .7 + Math.random() * 1.7 : 7 + Math.random() * 9); }
      meteors.visible = t < busy;
    },
  };
}
