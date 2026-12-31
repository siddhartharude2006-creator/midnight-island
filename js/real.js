import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

// Realistic surfaces, sea, sky and plants. Every texture is calculated here, so nothing extra is downloaded.
export const MOON = new THREE.Vector3(-105, 105, -260).normalize();
const glsl = v => `vec3(${v.x.toFixed(4)},${v.y.toFixed(4)},${v.z.toFixed(4)})`;
export const time = { value: 0 };

/* ── Tileable noise ───────────────────────────────────── */
let seed = 1234;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
function lattice(n) { const a = new Float32Array(n * n); for (let i = 0; i < a.length; i++) a[i] = rnd(); return a; }
function field(size, layers) { // layers: [cells x, cells y, weight]
  const out = new Float32Array(size * size);
  for (const [cx, cy, w] of layers) {
    const n = Math.max(cx, cy), L = lattice(n), s = v => v * v * (3 - 2 * v);
    for (let y = 0; y < size; y++) {
      const fy = y / size * cy, y0 = fy | 0, ty = s(fy - y0), y1 = (y0 + 1) % cy;
      for (let x = 0; x < size; x++) {
        const fx = x / size * cx, x0 = fx | 0, tx = s(fx - x0), x1 = (x0 + 1) % cx;
        const a = L[y0 * n + x0], b = L[y0 * n + x1], c = L[y1 * n + x0], d = L[y1 * n + x1];
        out[y * size + x] += w * (a + (b - a) * tx + (c - a + (a - b - c + d) * tx) * ty);
      }
    }
  }
  let lo = 1e9, hi = -1e9; for (const v of out) { if (v < lo) lo = v; if (v > hi) hi = v; }
  for (let i = 0; i < out.length; i++) out[i] = (out[i] - lo) / (hi - lo); return out;
}
function texture(size, fill) {
  const data = new Uint8Array(size * size * 4); fill(data);
  const t = new THREE.DataTexture(data, size, size); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
}
const N = 256;
const broad = field(N, [[4, 4, 1], [8, 8, .5], [16, 16, .27], [32, 32, .15], [64, 64, .08]]);
const fine = field(N, [[32, 32, .5], [64, 64, .7], [128, 128, 1]]);
const grain = field(N, [[3, 48, 1], [5, 96, .8], [9, 128, .5], [24, 128, .25]]);
// r: broad patches, g: fine grain, b: wood grain (runs along u), a: ridges
export const detail = { value: texture(N, d => { for (let i = 0; i < N * N; i++) { d[i * 4] = broad[i] * 255; d[i * 4 + 1] = fine[i] * 255; d[i * 4 + 2] = grain[i] * 255; d[i * 4 + 3] = (1 - Math.abs(broad[i] * 2 - 1)) * 255; } }) };
const waves = { value: texture(N, d => {
  const h = field(N, [[7, 7, 1], [13, 15, .7], [29, 27, .35], [61, 57, .16]]);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const at = (a, b) => h[((b + N) % N) * N + (a + N) % N], i = (y * N + x) * 4, dx = (at(x - 1, y) - at(x + 1, y)) * 7, dy = (at(x, y - 1) - at(x, y + 1)) * 7, l = Math.hypot(dx, dy, 1);
    d[i] = (dx / l * .5 + .5) * 255; d[i + 1] = (dy / l * .5 + .5) * 255; d[i + 2] = h[y * N + x] * 255; d[i + 3] = 255;
  }
}) };

/* ── Surfaces ─────────────────────────────────────────── */
export const SURF = { paint: 0, stone: 1, plaster: 2, wood: 3, leaf: 4, bark: 5, cloth: 6, roof: 7, grass: 8, sand: 9 };
const NOISE = `uniform sampler2D detail;
  vec4 tri(vec3 p,vec3 n){vec3 b=abs(n);b*=b;b*=b;b/=b.x+b.y+b.z;return texture2D(detail,p.zy)*b.x+texture2D(detail,p.xz)*b.y+texture2D(detail,p.xy)*b.z;}`;

export function surface(rich) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: .85, metalness: 0 });
  m.onBeforeCompile = s => {
    s.uniforms.detail = detail; s.uniforms.wt = time;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float surf;uniform float wt;varying float vS;varying vec3 vP,vN;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vS=surf;vN=normal;
        if(surf>3.9&&surf<4.5){float k=max(0.,position.y-.4)*.012;transformed.x+=sin(wt*1.3+position.x*.35+position.z*.2)*k*(1.+.5*sin(wt*3.1+position.z*2.));transformed.z+=cos(wt*1.1+position.z*.3)*k*.7;transformed.y+=sin(wt*2.3+position.x*2.+position.z)*k*.35;}
        vP=transformed;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        varying float vS;varying vec3 vP,vN;float gH,gR,gB;${NOISE}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        {vec3 n=normalize(vN);float id=floor(vS+.05),ax=floor(fract(vS+.001)*10.+.5);gH=0.;gR=.8;gB=.02;float r=length(vP.xz);
        ${rich ? 'vec4 a=tri(vP*.21,n),b=tri(vP*1.3,n);' : 'vec4 a=texture2D(detail,vP.xz*.21+vP.y*.13),b=texture2D(detail,vP.xz*1.3+vP.y*.9);'}
        vec3 c=diffuseColor.rgb;
        if(id<.5){c*=.82+.3*a.r;c*=.93+.14*b.g;gR=.52+.25*b.r;gH=b.g*.25;}
        else if(id<1.5){c*=(.5+.75*a.r)*(.72+.5*b.r);c=mix(c,c*vec3(.75,.85,.62),smoothstep(.55,.8,a.g*.4+a.r*.7)*.5);gH=b.r*.8+b.g*.25;gR=.62+.33*b.r;gB=.035;}
        else if(id<2.5){float ang=atan(vP.z,vP.x)*2.5465;vec2 q=vec2(ang,vP.y/.7);q.x+=.5*mod(floor(q.y),2.);vec2 f=abs(fract(q)-.5);float tower=step(r,3.6)*step(1.,vP.y);
          float j=max(smoothstep(.455,.49,f.x),smoothstep(.45,.485,f.y))*tower;float block=fract(sin(dot(floor(q),vec2(12.99,78.23)))*43758.5);
          c*=(.68+.42*a.r)*(.9+.16*b.g);c*=mix(1.,.86+.24*block,tower);c*=1.-.45*j;c*=mix(1.,.62+.38*smoothstep(.2,3.,vP.y),tower);gH=b.r*.4+b.g*.25-j*.9;gR=.88;gB=.045;}
        else if(id<3.5){vec3 p=ax<.5?vP.xyz:ax<1.5?vP.yzx:vP.zxy;vec4 w=texture2D(detail,vec2(p.x*.16,(p.y+p.z)*.46+floor(p.z*1.7)*.37));
          c=mix(c,vec3(dot(c,vec3(.33))),.4);c*=.62+.72*w.b;c*=.75+.45*a.r;gH=w.b*.8+b.g*.2;gR=.62+.3*w.b;gB=.016;}
        else if(id<4.5){c*=.55+.85*a.r;c=mix(c,c*vec3(1.5,1.25,.45),smoothstep(.62,.95,b.r)*.45);gR=.7+.15*b.g;gH=b.g*.2;}
        else if(id<5.5){float k=sin(vP.y*21.+b.r*5.)*.5+.5;c*=(.5+.6*k)*(.7+.5*b.r);gH=k*.8+b.g*.5;gR=.95;gB=.045;}
        else if(id<6.5){c*=.85+.2*a.r;gH=b.g*.35;gR=.95;}
        else if(id<7.5){float row=fract(vP.y*2.6),col=fract((vP.x+vP.z)*1.5+.5*mod(floor(vP.y*2.6),2.));c*=(.55+.6*row)*(.75+.4*b.r)*(1.-.35*smoothstep(.42,.5,abs(col-.5)));gH=row*.9;gR=.7;gB=.05;}
        else if(id<8.5){vec4 e=texture2D(detail,vP.xz*.07),g=texture2D(detail,vP.zx*3.1);float soil=smoothstep(.62,.9,e.r+.25*b.g);c=mix(vec3(.020,.050,.012),vec3(.062,.100,.022),e.r);c*=.45+1.1*g.g;c=mix(c,vec3(.075,.052,.032)*(.6+.8*b.r),soil*.75);
          c=mix(c,vec3(.30,.235,.15)*(.7+.5*b.g),smoothstep(34.2,35.8,r+e.r*1.4-.7));gH=g.g*.9;gR=.95;gB=.06;}
        else{vec4 e=texture2D(detail,vP.xz*.09);float wet=smoothstep(41.6,43.,r+e.r*1.2),rip=sin(r*7.+e.r*26.+atan(vP.z,vP.x)*9.)*.5+.5;c=vec3(.36,.285,.185)*(.72+.35*e.r)*(.82+.36*b.g);c*=mix(1.,.42,wet);
          gH=(rip*.55+b.g*.5)*(1.-wet*.85);gR=mix(.96,.2,wet);gB=.05;}
        diffuseColor.rgb=c;}`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=gR;');
    if (rich) s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        {vec3 sx=dFdx(-vViewPosition),sy=dFdy(-vViewPosition),r1=cross(sy,normal),r2=cross(normal,sx);float dt=dot(sx,r1);
        float fade=1.-smoothstep(12.,34.,length(vViewPosition));vec3 g=sign(dt)*(dFdx(gH)*r1+dFdy(gH)*r2);
        normal=normalize(abs(dt)*normal-g*gB*fade);}`);
  };
  m.customProgramCacheKey = () => 'surface' + rich; return m;
}

/* ── Sky ──────────────────────────────────────────────── */
const SKY = `vec3 skyAt(vec3 d){float h=max(d.y,0.);vec3 c=mix(vec3(.030,.048,.105),vec3(.0035,.0065,.024),smoothstep(0.,.55,h));
  c+=vec3(.085,.040,.026)*exp(-h*15.);float m=max(dot(d,${glsl(MOON)}),0.);c+=vec3(.10,.125,.19)*(pow(m,9.)*.35+pow(m,90.)*.55);return c;}`;
export function makeSkyDome() {
  const dome = new THREE.Mesh(new THREE.SphereGeometry(400, 40, 24), new THREE.ShaderMaterial({
    uniforms: { detail, t: time }, side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: 'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec3 d;uniform float t;${NOISE}${SKY}
      void main(){vec3 v=normalize(d);vec3 c=skyAt(v);
        // Milky Way: a soft band broken up by dust.
        float band=dot(v,normalize(vec3(.62,.35,.70))),core=exp(-band*band*26.);vec4 a=tri(v*.9,v),b=tri(v*2.7,v);
        c+=(vec3(.055,.058,.090)*a.r+vec3(.060,.040,.045)*b.r*a.r)*core*smoothstep(.02,.35,v.y)*(1.-.75*smoothstep(.45,.75,b.a*a.a+.1));
        // The moon: a lit sphere with darker seas and a faint night side.
        vec3 M=${glsl(MOON)},X=normalize(cross(vec3(0.,1.,0.),M)),Y=cross(M,X);vec2 q=vec2(dot(v,X),dot(v,Y))/.052;float r2=dot(q,q);
        if(r2<1.&&dot(v,M)>0.){float z=sqrt(1.-r2);vec3 n=vec3(q,z);float sun=max(0.,dot(n,normalize(vec3(.62,.35,.62))));vec4 e=texture2D(detail,q*.21+.3),f=texture2D(detail,q*.75);
          float seas=.55+.55*smoothstep(.25,.62,e.r)-.12*f.a+.12*f.g;c+=vec3(1.28,1.18,.98)*seas*(pow(sun,.8)*1.05+.012)*(1.-smoothstep(.93,1.,r2));}
        // Thin moving cloud, brighter near the moon.
        if(v.y>.015){vec2 u=v.xz/(v.y+.22);vec4 k=texture2D(detail,u*.055+vec2(t*.0011,0.)),l=texture2D(detail,u*.17-vec2(t*.0017,t*.0006));
          float cl=smoothstep(.50,.92,k.r*.72+l.r*.38)*smoothstep(.015,.2,v.y)*.55,near=pow(max(dot(v,M),0.),14.);c=mix(c,vec3(.040,.050,.085)+vec3(.30,.32,.38)*near,cl);}
        gl_FragColor=vec4(c,1.);
        #include <colorspace_fragment>
      }` }));
  dome.renderOrder = -2; dome.frustumCulled = false; return dome;
}
export function makeStars() {
  const n = 2600, p = new Float32Array(n * 3), k = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { const a = rnd() * 6.2832, y = .02 + rnd() * .98, q = Math.sqrt(1 - y * y); p.set([Math.cos(a) * q * 385, y * 385, Math.sin(a) * q * 385], i * 3); const b = rnd() ** 9; k.set([.7 + b * 2.6, .22 + rnd() * .35 + b * .7, rnd()], i * 3); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('k', new THREE.BufferAttribute(k, 3));
  const u = { t: time, px: { value: 1 } };
  const s = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `attribute vec3 k;uniform float t,px;varying vec4 c;void main(){gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_PointSize=(1.1+k.x)*px;
      float low=1.-smoothstep(0.,130.,position.y);vec3 M=${glsl(MOON)};float w=1.-.85*smoothstep(.965,.999,dot(normalize(position),M));
      c=vec4(mix(vec3(1.,.82,.66),vec3(.72,.82,1.),k.z),k.y*w*smoothstep(4.,60.,position.y)*(1.-(.12+.35*low)*(.5+.5*sin(t*(2.+k.z*4.)+k.z*90.))));}`,
    fragmentShader: 'varying vec4 c;void main(){float r=length(gl_PointCoord-.5)*2.;gl_FragColor=vec4(c.rgb,c.a*(1.-smoothstep(.15,1.,r)));\n#include <colorspace_fragment>\n}' }));
  s.frustumCulled = false; s.renderOrder = -1; s.userData.u = u; return s;
}

/* ── Sea ──────────────────────────────────────────────── */
export function makeSea() {
  return new THREE.Mesh(new THREE.CircleGeometry(392, 64).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
    uniforms: { t: time, waves, detail },
    vertexShader: 'varying vec3 w;void main(){w=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);}',
    fragmentShader: `varying vec3 w;uniform float t;uniform sampler2D waves,detail;${SKY}
      void main(){vec2 p=w.xz;float r=length(p),dist=distance(cameraPosition,w);
        vec2 n=(texture2D(waves,p*.021+vec2(t*.006,t*.004)).xy-.5)*1.5+(texture2D(waves,p*.063-vec2(t*.011,t*.007)).xy-.5)*1.15+(texture2D(waves,p.yx*.19+vec2(t*.021,-t*.017)).xy-.5)*.8*(1.-smoothstep(20.,90.,dist));
        float calm=mix(.30,.085,smoothstep(15.,220.,dist));vec3 N=normalize(vec3(n.x*calm,1.,n.y*calm)),V=normalize(cameraPosition-w);
        float f=.022+.978*pow(1.-max(dot(N,V),0.),5.);vec3 R=reflect(-V,N);R.y=abs(R.y);
        float depth=smoothstep(43.,62.,r);vec3 body=mix(vec3(.010,.052,.060),vec3(.002,.012,.026),depth);
        body+=vec3(.006,.026,.028)*texture2D(waves,p*.05+t*.004).b*(1.-depth);
        vec3 c=mix(body,skyAt(R)*1.15,f);
        float m=max(dot(R,${glsl(MOON)}),0.);c+=vec3(1.,.93,.80)*(pow(m,900.)*9.+pow(m,120.)*.75+pow(m,22.)*.05);
        // Lamplight from the island broken up by the ripples.
        float home=max(dot(normalize(R.xz+1e-4),-p/max(r,1.)),0.);c+=vec3(1.,.50,.16)*pow(home,5.)*exp(-(r-44.)*.055)*(.06+f)*smoothstep(-.05,.35,n.x+n.y)*.85;
        // Foam that breathes in and out over the sand.
        float q=texture2D(detail,p*.11+t*.004).r,edge=43.4+sin(t*.55+atan(p.y,p.x)*3.)*.55+(q-.5)*2.2,lace=texture2D(detail,p*.42-t*.01).a;
        float foam=(1.-smoothstep(0.,.9,abs(r-edge)))*smoothstep(.35,.8,lace)+(1.-smoothstep(0.,.28,abs(r-edge+.25)))*.8;
        float edge2=edge+3.6+sin(t*.4)*.8;foam+=(1.-smoothstep(0.,.7,abs(r-edge2)))*smoothstep(.55,.9,lace)*.45;c=mix(c,vec3(.40,.47,.55),clamp(foam,0.,1.)*.75);
        c=mix(c,skyAt(vec3(0.,.01,-1.))*.95,smoothstep(120.,385.,dist));
        gl_FragColor=vec4(c,1.);
        #include <colorspace_fragment>
      }` }));
}

/* ── Light picked up from the surroundings ────────────── */
export function nightEnvironment(renderer) {
  const s = new THREE.Scene(); s.add(makeSkyDome());
  const ball = (x, y, z, r, c, k) => { const m = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k) })); m.position.set(x, y, z); s.add(m); };
  for (let i = 0; i < 12; i++) { const a = i / 12 * 6.2832; ball(Math.sin(a) * 30, 9 + (i % 3) * 3, Math.cos(a) * 30, 1.5, '#ffa550', 7); }
  ball(MOON.x * 90, MOON.y * 90, MOON.z * 90, 7, '#cfdcff', 9);
  const g = new THREE.Mesh(new THREE.CircleGeometry(200, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#17201c' })); g.position.y = -5; s.add(g);
  const p = new THREE.PMREMGenerator(renderer), e = p.fromScene(s, .03, .1, 500).texture; p.dispose(); return e;
}

/* ── Plants and rocks ─────────────────────────────────── */
const V = THREE.Vector3;
function fromTriangles(pos, nor) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); if (nor) g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); else g.computeVertexNormals(); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2)); return g; }
export function frond(length, droop, leaflets = 26) {
  const p = [], at = s => new V(0, .75 * Math.sin(s * 1.9) * length * .28 - droop * s * s * length * .55, length * s * (1 - .12 * s));
  const tri = (...v) => v.forEach(a => p.push(a.x, a.y, a.z));
  for (let i = 0; i < 9; i++) { const a = at(i / 9), b = at((i + 1) / 9), w = .035 * (1 - i / 10); tri(new V(a.x - w, a.y, a.z), new V(a.x + w, a.y, a.z), new V(b.x + w * .85, b.y, b.z)); tri(new V(a.x - w, a.y, a.z), new V(b.x + w * .85, b.y, b.z), new V(b.x - w * .85, b.y, b.z)); }
  for (let i = 0; i < leaflets; i++) for (const side of [-1, 1]) {
    const s = .1 + i / leaflets * .9, a = at(s), l = length * .36 * Math.sin(Math.PI * Math.min(1, .16 + s * .8)) * (.85 + rnd() * .3), w = .045 + .02 * rnd(), hang = .35 + s * .45 + rnd() * .2;
    const mid = new V(a.x + side * l * .55, a.y - l * hang * .22 + .02, a.z + l * .3), tip = new V(a.x + side * l * .88, a.y - l * hang * .85, a.z + l * .55);
    const a1 = new V(a.x, a.y, a.z - w), a2 = new V(a.x, a.y, a.z + w), m1 = new V(mid.x, mid.y, mid.z - w * 1.1), m2 = new V(mid.x, mid.y, mid.z + w * 1.1);
    tri(a1, a2, m2); tri(a1, m2, m1); tri(m1, m2, tip);
  }
  return fromTriangles(p);
}
export function trunk(height, lean, segments = 14) {
  const g = new THREE.CylinderGeometry(1, 1, 1, 10, segments, true), a = g.attributes.position;
  for (let i = 0; i < a.count; i++) { const s = a.getY(i) + .5, r = (.27 - .13 * s + .16 * Math.exp(-s * 16)) * (1 + .05 * Math.sin(s * segments * 6.2832)); a.setXYZ(i, a.getX(i) * r + lean * s * s, s * height, a.getZ(i) * r); }
  g.computeVertexNormals(); return g;
}
export function bush(radius, leaves = 130) {
  const p = [], n = [];
  for (let i = 0; i < leaves; i++) {
    const y = 1 - (i + .5) / leaves * 1.35, a = i * 2.39996 + rnd() * .4, q = Math.sqrt(Math.max(0, 1 - y * y)), d = new V(Math.cos(a) * q, y, Math.sin(a) * q).normalize(), c = d.clone().multiplyScalar(radius * (.82 + rnd() * .3));
    const u = new V(rnd() - .5, rnd() - .2, rnd() - .5).cross(d).normalize(), v = d.clone().cross(u).addScaledVector(d, .5).normalize(), L = radius * (.16 + rnd() * .12), W = L * .42;
    const a1 = c.clone().addScaledVector(v, -L), a2 = c.clone().addScaledVector(v, L), b1 = c.clone().addScaledVector(u, W), b2 = c.clone().addScaledVector(u, -W);
    const out = b1.clone().sub(a1).cross(a2.clone().sub(a1)).dot(d) > 0;
    for (const k of out ? [a1, b1, a2, a1, a2, b2] : [a1, a2, b1, a1, b2, a2]) { p.push(k.x, k.y, k.z); n.push(d.x, d.y, d.z); }
  }
  return fromTriangles(p, n);
}
export function rock(r, fine = 3) {
  const ico = new THREE.IcosahedronGeometry(r, fine); ico.deleteAttribute('uv'); ico.deleteAttribute('normal');
  const g = mergeVertices(ico, 1e-4), a = g.attributes.position, k = rnd() * 20, v = new V();
  for (let i = 0; i < a.count; i++) { v.fromBufferAttribute(a, i).divideScalar(r); const s = 1 + .22 * Math.sin(v.x * 3.1 + k) * Math.sin(v.y * 2.7 + k * 2) + .12 * Math.sin(v.z * 6.3 + k) * Math.sin(v.x * 5.7) + .06 * Math.sin(v.y * 13 + v.z * 11 + k); v.multiplyScalar(r * s); a.setXYZ(i, v.x, v.y * .72, v.z); }
  g.computeVertexNormals(); return g;
}

/* ── Grass that moves in the wind ─────────────────────── */
export function makeGrass(count, allowed) {
  const g = new THREE.BufferGeometry(), p = [], n = [], b = [];
  // Three crossing blades per clump, each bending over at the tip.
  for (let k = 0; k < 3; k++) { const a = k * 2.1, cx = Math.cos(a), cz = Math.sin(a), ox = Math.cos(a + 1.3) * .1, oz = Math.sin(a + 1.3) * .1, W = .024, lean = .10 + k * .035;
    const at = (s, side) => { const w = W * (1 - s) * side, l = lean * s * s; return [ox + cx * w - cz * l, s * (1 - k * .17), oz + cz * w + cx * l]; };
    for (const q of [[at(0, -1), at(0, 1), at(.5, 1)], [at(0, -1), at(.5, 1), at(.5, -1)], [at(.5, -1), at(.5, 1), at(1, 0)]]) q.forEach(v => { p.push(...v); n.push(0, 1, 0); b.push(v[1]); }); }
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('tall', new THREE.Float32BufferAttribute(b, 1));
  const m = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
  m.onBeforeCompile = s => {
    s.uniforms.wt = time;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float tall;uniform float wt;varying float vT;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvT=tall;vec3 o=instanceMatrix[3].xyz;float gust=sin(wt*1.4+o.x*.25+o.z*.18)*.6+sin(wt*3.7+o.x*1.3)*.25;transformed.x+=gust*.16*tall*tall;transformed.z+=gust*.09*tall*tall;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vT;').replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb*=.28+1.05*vT;')
      .replace('#include <normal_fragment_begin>', 'float faceDirection=1.;vec3 normal=normalize(vNormal);vec3 nonPerturbedNormal=normal;'); // lit like the ground, from both sides
  };
  // Split into patches so that grass out of view is skipped. Blades are in random order, so drawing fewer thins it evenly.
  const patches = new Map(), group = new THREE.Group(), o = new THREE.Object3D(), c = new THREE.Color(); let i = 0;
  for (let k = 0; i < count && k < count * 6; k++) {
    const a = rnd() * 6.2832, r = Math.sqrt(rnd()) * 35.2, x = Math.cos(a) * r, z = Math.sin(a) * r; if (!allowed(x, z)) continue;
    const h = .16 + rnd() * .2 + (rnd() < .06 ? .16 : 0), id = Math.round(x / 24) + ',' + Math.round(z / 24); o.position.set(x, -.02, z); o.rotation.y = rnd() * 6.28; o.scale.set(1.15, h, 1.15); o.updateMatrix();
    if (!patches.has(id)) patches.set(id, []); patches.get(id).push([o.matrix.clone(), c.setHSL(.24 + rnd() * .07, .42 + rnd() * .2, .17 + rnd() * .1).clone()]); i++;
  }
  for (const list of patches.values()) { const mesh = new THREE.InstancedMesh(g, m, list.length); list.forEach(([t, h], k) => { mesh.setMatrixAt(k, t); mesh.setColorAt(k, h); }); mesh.computeBoundingSphere(); mesh.boundingSphere.radius += 1; mesh.receiveShadow = true; mesh.userData.full = list.length; group.add(mesh); }
  // Patches far from the visitor are drawn thinner; from there nobody can tell.
  let share = 1;
  group.userData.thin = n => { share = Math.min(1, n / Math.max(1, i)); };
  group.userData.near = (x, z) => group.children.forEach(p => { const q = p.boundingSphere.center, d = Math.hypot(q.x - x, q.z - z); p.count = Math.ceil(p.userData.full * share * Math.min(1, Math.max(.3, 1.35 - d / 30))); });
  return group;
}
