import * as THREE from 'three';
import { heightAt } from './world.js';

// Small interaction effects: footsteps, ripples, bursts, the glow round the couple, place markers
// and the ribbon that leads one to the other. Everything animates on the GPU from shader time.
// Draw calls: 5 at most (burst pool, aura, ribbon, ground rings, light columns).
const SPARKLE = 0, HEART = 1, PAPER = 2, PETAL = 3;
const ROSE = 0, PINK = 1, GOLD = 2, CREAM = 3, TEAL = 4;
const PAL = ['#d8324c', '#ff6f88', '#ffc873', '#fbf3e2', '#2b8f98'].map(c => new THREE.Color(c));
const STRIDE = 16, BEACONS = 40, AURA = BEACONS, RIPPLES = 8, RINGS = BEACONS + 1 + RIPPLES, FADE = 1.2;

// c = colour + alpha, s = cos, sin, flatness (tumbling), shape
const VARY = 'varying vec4 c,s;\n';
const SHAPES = `uniform sampler2D map;${VARY}
  float dd(vec2 v){return dot(v,v);}
  float heart(vec2 p){p.x=abs(p.x);if(p.x+p.y>1.)return sqrt(dd(p-vec2(.25,.75)))-.35355;
    return sqrt(min(dd(p-vec2(0.,1.)),dd(p-.5*max(p.x+p.y,0.))))*sign(p.x-p.y);}
  void main(){
    if(c.a<.004)discard;
    float halo=texture2D(map,gl_PointCoord).a,k=s.w,a,add=0.;
    vec2 g=gl_PointCoord*2.-1.;g.y=-g.y;vec2 p=vec2(g.x*s.x-g.y*s.y,g.x*s.y+g.y*s.x);vec3 col=c.rgb;
    float rim=1.-smoothstep(.75,1.,length(g));
    if(k<.5){
      a=min(1.,halo+(exp(-abs(p.x)*13.-abs(p.y)*2.6)+exp(-abs(p.y)*13.-abs(p.x)*2.6))*.7)*rim;
      col+=smoothstep(.6,1.,a)*.35;add=1.;
    }else if(k<1.5){
      float d=heart(p*.7+vec2(0.,.55)),w=.02+s.z,b=1.-smoothstep(-w,w,d);
      col+=.3*(1.-smoothstep(0.,.5,length(p-vec2(-.35,.35))));
      a=max(b,.35*exp(-max(d,0.)*7.)*rim);add=mix(1.,.15,b);
    }else{
      float f=abs(s.z);p.x/=.12+.88*f;float d,w=.09;
      if(k<2.5)d=max(abs(p.x)-.52,abs(p.y)-.36);else d=length(vec2(abs(p.x)+.45,p.y+p.x*p.x*.2))-.92;
      a=1.-smoothstep(-w,w,d);col*=.62+.38*f+.12*step(0.,s.z);
    }
    a*=c.a;gl_FragColor=vec4(col,a);
    #include <colorspace_fragment>
    gl_FragColor=vec4(gl_FragColor.rgb*a,a*(1.-add));
  }`;
// Shared tail: project, keep points small on screen and clear of the lens.
const PLACE = `void place(vec4 m,float size,float least){
    gl_Position=projectionMatrix*m;float z=max(.1,-m.z);c.a*=smoothstep(1.2,2.8,z);
    gl_PointSize=c.a<.004?0.:clamp(size*scale/z,least,scale*.065);
    if(c.a<.004)gl_Position=vec4(2.,2.,2.,1.);}\n`;

const POOL_VS = `attribute vec3 vel,tint;attribute vec4 info;attribute vec3 more;uniform float t,scale;${VARY}${PLACE}
  void main(){float a=t-info.x,q=a/info.y,K=1.6,e=(1.-exp(-K*max(a,0.)))/K,k=more.x,r=more.y;
    vec3 p=position+vel*e;p.y-=info.w*(a-e);
    float loose=step(.5,k)*min(a,1.);p.x+=sin(a*2.6+r)*.13*loose;p.z+=cos(a*2.1+r*1.7)*.13*loose;
    float down=1.-smoothstep(0.,.6,p.y-more.z);p.y=max(p.y,more.z); // paper settles flat as it lands
   
    float on=step(0.,a)*step(q,1.),f=(1.-smoothstep(.6,1.,q))*min(1.,a*14.);
    if(k<.5)f*=.75+.25*sin(a*19.+r*5.);
    float turn=k<.5?r:k<1.5?sin(a*2.3+r)*.35:r+a*(1.+fract(r)*2.)*(1.-down);
    s=vec4(cos(turn),sin(turn),k<1.5?0.:mix(cos(a*(4.+fract(r*3.)*4.)*(k>2.5?.45:1.)+r),.75,down),k);
    c=vec4(tint,f*on);place(modelViewMatrix*vec4(p,1.),info.z*(k>.5&&k<1.5?min(1.,.35+a*3.):1.),0.);}`;

// Rises round the couple. Points in front of faces (head height, near the middle) are faded out.
const AURA_VS = `attribute vec3 tint;uniform vec4 hub;uniform float t,scale,live;${VARY}${PLACE}
  void main(){float h=fract(position.y+t*mix(.03,.085,live)),y=.15+h*2.9,g=position.x*6.2832+(t*.55+h*3.4)*live;
    float R=mix(1.7,.65,smoothstep(.74,1.,h))+position.z*.12;
    vec4 m=viewMatrix*vec4(hub.xyz+vec3(cos(g)*R,y,sin(g)*R),1.),o=viewMatrix*vec4(hub.xyz,1.);
    float face=smoothstep(.75,1.05,y)*(1.-smoothstep(2.,2.25,y))*(1.-smoothstep(1.25,1.5,abs(m.x-o.x)));
    float k=step(.42,position.z),w=sin(t*1.7*live+position.x*40.)*.3;
    c=vec4(tint,hub.w*smoothstep(0.,.1,h)*(1.-smoothstep(.8,1.,h))*(1.-face)*(k>.5?.9:.6+.3*sin(t*3.+position.x*60.)));
    s=vec4(cos(w),sin(w),0.,k);place(m,k>.5?.17+position.z*.08:.24,0.);}`;

// Knee-high, so it stays below faces and photos. Starts and ends a step away from each person.
const LINK_VS = `uniform vec3 a,b,rose,gold;uniform float t,scale,live,on,gap;${VARY}${PLACE}
  void main(){float d=max(.01,distance(a,b)),l=(position.x-2.+fract(t*.3)*2.*live)*gap,q=clamp(l/d,0.,1.);
    vec3 p=mix(a,b,q);p.y+=.42+.07*sin(l*1.5-t*1.6*live);
    float w=sin(l*2.)*.2,odd=mod(position.x,2.);
    c=vec4(mix(rose,gold,odd),on*.75*smoothstep(1.,2.4,l)*smoothstep(1.,2.4,d-l));
    s=vec4(cos(w),sin(w),.04,1.);place(viewMatrix*vec4(p,1.),odd>.5?.13:.19,4.);}`;

// Instanced quads. info = time, life (or on/off for markers), mode (0 marker, 1 ripple, 2 aura), column height
const LEVEL = 'float level(){float f=clamp((t-info.x)/' + FADE.toFixed(1) + ',0.,1.);return info.y>.5?f:1.-f;}\n';
const RING_VS = `attribute vec4 at,info;attribute vec3 tint;uniform vec4 hub;uniform float t;varying vec2 p;varying vec4 c;varying vec2 k;
  ${LEVEL}void main(){vec3 o=at.xyz;float r=at.w,f;
    if(info.z<.5)f=level();
    else if(info.z<1.5){float a=t-info.x,q=clamp(a/info.y,0.,1.),i=1.-q;f=step(0.,a)*i*i;r*=.12+.88*(1.-i*i*i);}
    else{o=hub.xyz;f=hub.w;}
    r*=step(.004,f);p=position.xz;c=vec4(tint,f);k=vec2(info.z,at.x*.37+at.z*.61);
    gl_Position=projectionMatrix*viewMatrix*vec4(o+vec3(p.x*r,.12,p.y*r),1.);}`;
const RING_FS = `uniform float t,live;varying vec2 p;varying vec4 c;varying vec2 k;
  float band(float r,float m,float w){r=(r-m)/w;return exp(-r*r);}
  void main(){float r=length(p),a;if(r>1.)discard;
    if(k.x<.5){float w=fract(t*.32+k.y);a=.5*band(r,.78,.05)+.13*(1.-r)+live*.32*band(r,w*.78,.07)*(1.-w);}
    else if(k.x<1.5)a=.85*band(r,.8,.08)+.22*band(r,.58,.14);
    else a=.24*band(r,.74+.03*live*sin(t*1.6),.1)+.07*(1.-r);
    gl_FragColor=vec4(c.rgb,a*c.a*(1.-smoothstep(.9,1.,r)));
    #include <colorspace_fragment>
  }`;
// Knee-high up close, so they never wash over a photo or a face; tall only from far away.
const COL_VS = `attribute vec4 at,info;attribute vec3 tint;uniform float t;varying vec2 p;varying vec4 c;
  ${LEVEL}void main(){float f=level()*step(.001,at.w),d=distance(cameraPosition,at.xyz),h=mix(min(.75,info.w),info.w,smoothstep(12.,21.,d));
    p=vec2(position.x*2.,position.y+.5);c=vec4(tint,f*(.2+.03*sin(t*1.3+at.x))*smoothstep(2.,4.5,d));
    vec3 side=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]);
    gl_Position=projectionMatrix*viewMatrix*vec4(at.xyz+side*position.x*at.w*1.5*step(.004,f)+vec3(0.,.1+p.y*h,0.),1.);}`;
const COL_FS = `varying vec2 p;varying vec4 c;void main(){float u=1.-p.y,e=1.-p.x*p.x;
    gl_FragColor=vec4(c.rgb,c.a*u*sqrt(u)*e*e*e*smoothstep(0.,.06,p.y));
    #include <colorspace_fragment>
  }`;

export function makeMoments(scene, { glow, calm = false } = {}) {
  const N = calm ? 420 : 1400, rand = Math.random, live = { value: calm ? 0 : 1 };
  const u = { map: { value: glow }, t: { value: 0 }, scale: { value: 1 }, live, hub: { value: new THREE.Vector4() } };
  const points = (geo, vertexShader, extra) => {
    const m = new THREE.Points(geo, new THREE.ShaderMaterial({
      uniforms: { ...u, ...extra }, vertexShader, fragmentShader: SHAPES, transparent: true, depthWrite: false,
      // Premultiplied: paper covers what is behind it while sparkles add light, in one draw.
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    }));
    m.frustumCulled = false; m.renderOrder = 2; scene.add(m); return m;
  };

  /* Pool: one interleaved buffer, so each frame sends at most one short stretch of it. */
  const data = new Float32Array(N * STRIDE), buf = new THREE.InterleavedBuffer(data, STRIDE).setUsage(THREE.DynamicDrawUsage), pg = new THREE.BufferGeometry();
  [['position', 3, 0], ['vel', 3, 3], ['tint', 3, 6], ['info', 4, 9], ['more', 3, 13]].forEach(([n, size, at]) => pg.setAttribute(n, new THREE.InterleavedBufferAttribute(buf, size, at)));
  for (let i = 0; i < N; i++) { data[i * STRIDE + 9] = -99; data[i * STRIDE + 10] = 1; }
  const pool = points(pg, POOL_VS);
  let head = 0, dirty = 0, busyUntil = 0;
  function emit(x, y, z, vx, vy, vz, color, delay, life, size, fall, shape, floor) {
    const i = head * STRIDE, c = PAL[color], born = u.t.value + delay;
    data[i] = x; data[i + 1] = y; data[i + 2] = z; data[i + 3] = vx; data[i + 4] = vy; data[i + 5] = vz;
    data[i + 6] = c.r; data[i + 7] = c.g; data[i + 8] = c.b;
    data[i + 9] = born; data[i + 10] = life; data[i + 11] = size; data[i + 12] = fall;
    data[i + 13] = shape; data[i + 14] = rand() * 6.2832; data[i + 15] = floor;
    head = (head + 1) % N; if (dirty < N) dirty++;
    if (born + life > busyUntil) busyUntil = born + life;
  }
  function flush() {
    if (!dirty) return;
    const from = head - dirty;
    if (dirty === N) buf.addUpdateRange(0, N * STRIDE);
    else if (from >= 0) buf.addUpdateRange(from * STRIDE, dirty * STRIDE);
    else { if (head) buf.addUpdateRange(0, head * STRIDE); buf.addUpdateRange((from + N) * STRIDE, -from * STRIDE); }
    buf.needsUpdate = true; dirty = 0;
  }

  /* Aura and ribbon: fixed points, moved only by uniforms. */
  const AN = calm ? 14 : 54, ap = new Float32Array(AN * 3), ac = new Float32Array(AN * 3);
  for (let i = 0; i < AN; i++) {
    ap[i * 3] = (i * .618) % 1; ap[i * 3 + 1] = (i + .5) / AN; ap[i * 3 + 2] = (i * .755) % 1;
    PAL[ap[i * 3 + 2] < .42 ? (i % 3 ? GOLD : CREAM) : i % 2 ? PINK : ROSE].toArray(ac, i * 3);
  }
  const ag = new THREE.BufferGeometry(); ag.setAttribute('position', new THREE.BufferAttribute(ap, 3)); ag.setAttribute('tint', new THREE.BufferAttribute(ac, 3));
  const halo = points(ag, AURA_VS), hub = u.hub.value;
  let auraWant = 0, ax = 0, ay = 0, az = 0;

  const LN = calm ? 24 : 48, lp = new Float32Array(LN * 3); for (let i = 0; i < LN; i++) lp[i * 3] = i;
  const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.BufferAttribute(lp, 3));
  const lu = { a: { value: new THREE.Vector3() }, b: { value: new THREE.Vector3() }, on: { value: 0 }, gap: { value: 1 }, rose: { value: PAL[PINK] }, gold: { value: PAL[GOLD] } };
  const ribbon = points(lg, LINK_VS, lu); let linkWant = 0;

  /* Rings and columns share their instance data; markers come first. */
  const inst = size => new THREE.InstancedBufferAttribute(new Float32Array(RINGS * size), size).setUsage(THREE.DynamicDrawUsage);
  const at = inst(4), tint = inst(3), info = inst(4), tc = new THREE.Color();
  const quads = (plane, vertexShader, fragmentShader, count) => {
    const g = new THREE.InstancedBufferGeometry(); g.index = plane.index; g.setAttribute('position', plane.attributes.position);
    g.setAttribute('at', at); g.setAttribute('tint', tint); g.setAttribute('info', info); g.instanceCount = count;
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: u, vertexShader, fragmentShader, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -3 }));
    m.frustumCulled = false; m.renderOrder = 1; scene.add(m); return m;
  };
  for (let i = 0; i < RINGS; i++) info.setXYZW(i, -99, i < BEACONS ? 0 : 1, i < BEACONS ? 0 : i === AURA ? 2 : 1, 0);
  at.setW(AURA, 2.2); PAL[GOLD].toArray(tint.array, AURA * 3);
  quads(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), RING_VS, RING_FS, RINGS);
  const columns = quads(new THREE.PlaneGeometry(1, 1), COL_VS, COL_FS, 0); columns.visible = false;
  const paint = (i, color) => { tc.set(color).toArray(tint.array, i * 3); at.needsUpdate = tint.needsUpdate = info.needsUpdate = true; };
  let ripples = 0, marked = 0, steps = 4, warm = 3;

  return {
    u,
    // Call once per footfall. Extra calls are dropped, so a call every frame is harmless.
    step(x, y, z) {
      if (steps < 1) return; steps--;
      for (let i = calm ? 1 : 5; i--;) {
        const a = rand() * 6.2832, v = .25 + rand() * .55;
        emit(x + Math.cos(a) * .08, y + .1, z + Math.sin(a) * .08, Math.cos(a) * v, .35 + rand() * .7, Math.sin(a) * v, i % 3 ? GOLD : CREAM, 0, .45 + rand() * .45, .1 + rand() * .09, .5, SPARKLE, y + .08);
      }
    },
    ripple(x, y, z, color = PAL[GOLD]) {
      const i = AURA + 1 + ripples; ripples = (ripples + 1) % RIPPLES;
      at.setXYZW(i, x, y, z, calm ? 1.3 : 2.6); info.setXYZW(i, u.t.value, calm ? 1.8 : 1.3, 1, 0); paint(i, color);
    },
    burst(x, y, z, kind = 'sparkle', count) {
      count ??= kind === 'confetti' ? 70 : kind === 'heart' ? 16 : 26;
      count = Math.min(N >> 1, Math.ceil(count * (calm ? .3 : 1)));
      const soft = calm ? .45 : 1, floor = Math.max(-.65, heightAt(x, z)) + .12;
      for (let i = 0; i < count; i++) {
        // Even spread round the circle, starting a little away from the middle.
        const a = (i + rand() * .8) / count * 6.2832, cx = Math.cos(a), cz = Math.sin(a), r = rand(), d = rand() * .12;
        if (kind === 'heart') { const v = (1 + r * 1.5) * soft; emit(x + cx * .3, y, z + cz * .3, cx * v, (.5 + rand() * 1.5) * soft, cz * v, i % 5 === 4 ? CREAM : i % 2 ? PINK : ROSE, d, 1.8 + rand(), .15 + r * .13, -.6 * soft, HEART, floor); }
        else if (kind === 'confetti') { const v = (.6 + r * 3.2) * soft; emit(x + cx * .2, y, z + cz * .2, cx * v, (4 + rand() * 4) * soft, cz * v, i % 5, d, 3.4 + rand() * 1.6, .13 + rand() * .07, 1.7, PAPER, floor); }
        else if (kind === 'petal') { const v = (.5 + r * 1.4) * soft; emit(x + cx * .3, y + r * .4, z + cz * .3, cx * v, (.8 + rand() * 1.6) * soft, cz * v, i % 4 === 3 ? CREAM : i % 2 ? PINK : ROSE, d * 3, 3.2 + rand() * 1.8, .13 + rand() * .07, .6, PETAL, floor); }
        else { const h = rand() * 2 - .7, v = (1.2 + r * 2) * soft; emit(x + cx * .15, y, z + cz * .15, cx * v, h * v, cz * v, i % 4 ? GOLD : CREAM, d, .6 + rand() * .8, .16 + rand() * .16, .4, SPARKLE, floor); }
      }
    },
    // Ground point midway between them. Call every frame while they are close; stopping also fades it.
    aura(x, y, z, strength) { ax = x; ay = y; az = z; auraWant = Math.min(1, Math.max(0, strength || 0)); },
    // Items may also carry: color, size (ring radius, default .95), h (column height seen from afar, default 2.8).
    beacon(list) {
      marked = Math.min(BEACONS, list.length);
      for (let i = 0; i < marked; i++) {
        const b = list[i]; at.setXYZW(i, b.x, b.y || 0, b.z, b.size ?? .95); info.setXYZW(i, u.t.value, 1, 0, b.h ?? 2.8); paint(i, b.color ?? PAL[GOLD]);
      }
      columns.geometry.instanceCount = marked; columns.visible = marked > 0;
    },
    setBeacon(index, on) {
      if (!(index >= 0 && index < marked) || info.getY(index) > .5 === !!on) return;
      // Start from the present brightness, so changing it halfway does not jump.
      const left = 1 - Math.min(1, Math.max(0, (u.t.value - info.getX(index)) / FADE));
      info.setX(index, u.t.value - left * FADE); info.setY(index, on ? 1 : 0); info.needsUpdate = true;
    },
    // Ground points. Call every frame while they are apart; on = false, or stopping, fades it.
    link(x0, y0, z0, x1, y1, z1, on) {
      linkWant = on ? 1 : 0; if (!on) return;
      lu.a.value.set(x0, y0, z0); lu.b.value.set(x1, y1, z1);
      lu.gap.value = Math.max(calm ? 1.7 : .9, lu.a.value.distanceTo(lu.b.value) / (LN - 4));
    },
    update(t, dt) {
      u.t.value = t; steps = Math.min(4, steps + dt * 14); flush();
      if (hub.w < .02) hub.set(ax, ay, az, hub.w);
      else { const k = 1 - Math.exp(-dt * 12); hub.x += (ax - hub.x) * k; hub.y += (ay - hub.y) * k; hub.z += (az - hub.z) * k; }
      hub.w += (auraWant - hub.w) * (1 - Math.exp(-dt * 2.6)); lu.on.value += (linkWant - lu.on.value) * (1 - Math.exp(-dt * 2.2));
      auraWant = linkWant = 0;
      // The first frames draw everything once, so shaders are ready before the first effect.
      if (warm) warm--;
      pool.visible = warm > 0 || t < busyUntil; halo.visible = warm > 0 || hub.w > .004; ribbon.visible = warm > 0 || lu.on.value > .004;
    },
  };
}
