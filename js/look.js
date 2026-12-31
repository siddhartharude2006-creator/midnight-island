// Quality levels and the final image.
//
// high   scene → half-float target (MSAA) → bloom → one final pass (glow, grade, vignette, grain)
// mid    plain renderer.render
// light  plain renderer.render, fewer pixels
//
// The high target holds the picture exactly as the canvas would (tone mapped, sRGB), only without the
// clipping at 1. So photos, additive lights and custom shaders look the same on every level, nothing has
// to be recompiled when the level changes, and the final pass only adds to the picture.
import * as THREE from 'three';

export const TIERS = {
  high: { name: 'high', rich: true, grass: 15000, dpr: 1.75, shadow: 2048, post: true },
  mid: { name: 'mid', rich: true, grass: 7000, dpr: 1.4, shadow: 1024, post: false },
  light: { name: 'light', rich: false, grass: 2500, dpr: 1, shadow: 1024, post: false },
};
const BELOW = { high: 'mid', mid: 'light' }, KEY = 'island-look', KEEP = 3 * 864e5;
const forced = () => { const q = new URLSearchParams(location.search).get('quality'); return Object.hasOwn(TIERS, q || '') ? q : ''; };
const remember = name => { try { localStorage.setItem(KEY, JSON.stringify({ name, at: Date.now() })); } catch { /* private mode */ } };
function remembered() {
  // Forgotten after three days, so one bad evening (hot phone, low battery) is not forever.
  try { const s = JSON.parse(localStorage.getItem(KEY)); return s && Object.hasOwn(TIERS, s.name) && Math.abs(Date.now() - s.at) < KEEP ? s.name : ''; } catch { return ''; }
}

export function chooseTier() {
  const name = forced() || remembered(); if (name) return TIERS[name];
  // Safari does not report memory; there only the cores count.
  const mem = navigator.deviceMemory || 0, cores = navigator.hardwareConcurrency || 0, touch = matchMedia('(pointer:coarse)').matches;
  const small = (mem && mem <= 4) || (cores && cores <= 4), tiny = (mem && mem <= 2) || (cores && cores <= 2);
  if (tiny || (touch && mem && mem <= 4 && cores && cores <= 4)) return TIERS.light;
  const dots = screen.width * screen.height * Math.min(devicePixelRatio || 1, TIERS.high.dpr) ** 2;
  return touch || small || dots > 9e6 ? TIERS.mid : TIERS.high;
}

/* ── High level: bloom and the final pass ─────────────── */
const VERT = 'varying vec2 uv0;void main(){uv0=uv;gl_Position=vec4(position.xy,0.,1.);}';
// What glows: additive light raises the target's alpha above 1 (photos and text never do), and tone mapped
// surfaces pass .9 only when they are brighter than white, which a photo cannot be.
const PICK = `uniform sampler2D map;uniform vec2 px;varying vec2 uv0;
  vec4 tap(vec2 o){vec4 s=texture2D(map,uv0+o*px);vec3 c=pow(clamp(s.rgb,0.,1.6),vec3(2.2));float m=max(c.r,max(c.g,c.b));
    c*=.9*smoothstep(.35,1.1,s.a-1.)+1.2*smoothstep(.90,.98,m);m=max(c.r,max(c.g,c.b));return vec4(c,1.)/(1.+m);}
  void main(){vec4 s=tap(vec2(-1.,-1.))+tap(vec2(1.,-1.))+tap(vec2(-1.,1.))+tap(vec2(1.,1.));gl_FragColor=vec4(min(s.rgb/s.a,vec3(2.)),1.);}`;
const DOWN = `uniform sampler2D map;uniform vec2 px;varying vec2 uv0;
  void main(){vec3 s=texture2D(map,uv0).rgb*4.;for(int i=0;i<4;i++)s+=texture2D(map,uv0+px*vec2(i<2?-1.:1.,i==0||i==2?-1.:1.)).rgb;gl_FragColor=vec4(s/8.,1.);}`;
const UP = `uniform sampler2D map;uniform vec2 px;uniform float k;varying vec2 uv0;
  vec3 t(float x,float y){return texture2D(map,uv0+px*vec2(x,y)).rgb;}
  void main(){gl_FragColor=vec4((t(-2.,0.)+t(2.,0.)+t(0.,-2.)+t(0.,2.)+2.*(t(-1.,-1.)+t(1.,-1.)+t(-1.,1.)+t(1.,1.)))/12.*k,1.);}`;
const LAST = `uniform sampler2D map,bloom;uniform float glow,seed;varying vec2 uv0;
  float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
  void main(){
    vec3 c=clamp(texture2D(map,uv0).rgb,0.,1.),b=texture2D(bloom,uv0).rgb*vec3(1.05,1.,.93)*glow;
    // Screen the glow over the picture in linear light; with no glow the pixel is untouched.
    vec3 l=mix(c/12.92,pow((c+.055)/1.055,vec3(2.4)),step(.04045,c));l+=min(b,1.)*(1.-l);
    c=mix(l*12.92,1.055*pow(max(l,.0031308),vec3(1./2.4))-.055,step(.0031308,l));
    float y=dot(c,vec3(.2126,.7152,.0722)),dark=y*(1.-smoothstep(.05,.42,y));
    c*=1.+dark/max(y,.001)*vec3(-.05,.0,.06);
    vec2 d=uv0-.5;c*=1.-.26*smoothstep(.16,.56,dot(d,d));
    c+=(hash(gl_FragCoord.xy+seed)+hash(gl_FragCoord.yx+seed+71.)-1.)*(1.7/255.);
    gl_FragColor=vec4(c,1.);
  }`;

function makePost(renderer, scene, camera) {
  const gl = renderer.getContext(), calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
  if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) return null;
  const size = renderer.getDrawingBufferSize(new THREE.Vector2()), LEVELS = 6;
  const target = (w, h, extra) => new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false, ...extra });
  const main = target(size.x, size.y, { depthBuffer: true, samples: Math.min(size.x * size.y > 5e6 ? 2 : 4, renderer.capabilities.maxSamples), colorSpace: THREE.SRGBColorSpace });
  // three then treats this target like the canvas: same tone mapping, same colour space, same programs.
  main.isXRRenderTarget = true;
  const mips = Array.from({ length: LEVELS }, () => target(1, 1));
  const pass = (fragmentShader, uniforms, extra) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader, uniforms: { map: { value: null }, px: { value: new THREE.Vector2() }, ...uniforms }, depthTest: false, depthWrite: false, toneMapped: false, ...extra });
  const pick = pass(PICK), down = pass(DOWN), last = pass(LAST, { bloom: { value: mips[0].texture }, glow: { value: .21 }, seed: { value: 0 } });
  const up = pass(UP, { k: { value: .8 } }, { transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), last), flat = new THREE.Scene(), eye = new THREE.Camera(); quad.frustumCulled = false; flat.add(quad);
  const draw = (mat, from, to) => { mat.uniforms.map.value = from.texture; mat.uniforms.px.value.set(1 / from.width, 1 / from.height); quad.material = mat; renderer.setRenderTarget(to); renderer.render(flat, eye); };
  let checked = false;
  function fit() {
    renderer.getDrawingBufferSize(size); const w = Math.max(1, size.x), h = Math.max(1, size.y); main.setSize(w, h);
    mips.forEach((m, i) => m.setSize(Math.max(1, w >> i + 1), Math.max(1, h >> i + 1)));
  }
  fit();
  return {
    fit,
    // Returns false when this device cannot do it after all.
    render() {
      const auto = renderer.autoClear;
      try {
        renderer.setRenderTarget(main);
        if (!checked) { renderer.clear(); if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) return false; }
        renderer.render(scene, camera);
        draw(pick, main, mips[0]); for (let i = 1; i < LEVELS; i++) draw(down, mips[i - 1], mips[i]);
        renderer.autoClear = false; for (let i = LEVELS - 1; i > 0; i--) draw(up, mips[i], mips[i - 1]);
        renderer.autoClear = auto; last.uniforms.seed.value = calm ? 0 : performance.now() * .06 % 997 | 0; draw(last, main, null);
        if (!checked) { checked = true; for (const m of [pick, down, up, last]) { const p = renderer.properties.get(m).currentProgram?.program; if (p && !gl.isContextLost() && !gl.getProgramParameter(p, gl.LINK_STATUS)) return false; } }
        return true;
      } finally { renderer.autoClear = auto; renderer.setRenderTarget(null); }
    },
    dispose() { main.dispose(); mips.forEach(m => m.dispose()); [pick, down, up, last].forEach(m => m.dispose()); quad.geometry.dispose(); },
  };
}

/* ── Choosing by measured frame times ─────────────────── */
const SLOW = 1 / 45, AWFUL = 1 / 24, SPAN = 1.2;

export function makeLook(renderer, scene, camera, { tier, onTier }) {
  let now = tier, post = null, broken = false, lost = false;
  const auto = !forced();
  let rest = 4, sum = 0, bad = 0, good = 0, before = null, locked = false; const times = [];
  const again = wait => { rest = Math.max(rest, wait); sum = bad = 0; times.length = 0; };
  const drop = () => { try { post?.dispose(); } catch { /* the context is gone */ } post = null; };

  // Changing level costs a hitch, so not in the last seconds before midnight or during the show.
  const count = document.querySelector('#count'), skip = document.querySelector('#skip');
  const showtime = () => (skip && !skip.hidden) || /^00:00:(0\d|1[0-2])$/.test(count?.textContent || '');

  function set(t) {
    if (!t || t === now) return; now = t; if (!t.post) drop(); good = 0; again(2.5); onTier(t);
  }
  function judge() {
    const s = times.slice().sort((a, b) => a - b), n = s.length, keep = Math.max(1, Math.floor(n * .88)); let mean = 0;
    for (let i = 0; i < keep; i++) mean += s[i] / keep; // The worst frames are left out: single hitches are not the level's fault.
    const steady = s[Math.floor(n * .85)] - s[Math.floor(n * .15)] < .005; sum = 0; times.length = 0;
    if (mean <= SLOW) { bad = 0; good++; if (good === 12) remember(now.name); return; }
    good = 0; if (showtime() && mean <= AWFUL) { bad = 0; return; }
    if (++bad < 2 || locked) return;
    // Steady 30 both before and after a step: the phone is capped (battery saver), and going lower gains nothing.
    if (before && steady && before.steady && Math.abs(mean - before.mean) < .002 && mean < .036) { locked = true; remember(now.name); return; }
    const next = BELOW[now.name]; if (!next) { locked = true; return; }
    before = { mean, steady }; remember(next); set(TIERS[next]);
  }
  function measure(raw) {
    if (!(raw > 0) || locked || !BELOW[now.name]) return;
    if (raw > 1 || document.hidden) return again(1.5);
    if (rest > 0) { rest -= Math.min(raw, .1); return; }
    times.push(raw); sum += raw;
    if (sum >= SPAN && times.length >= 8) { if (document.querySelector('dialog[open]')) again(.5); else judge(); }
  }
  document.addEventListener('visibilitychange', () => again(1.5));

  const canvas = renderer.domElement;
  canvas.addEventListener('webglcontextlost', () => { lost = true; drop(); });
  canvas.addEventListener('webglcontextrestored', () => {
    // Usually the phone ran out of graphics memory: come back without the extra targets.
    lost = false; again(5); if (now.post && auto) { remember('mid'); set(TIERS.mid); }
  });

  return {
    get tier() { return now; },
    resize() { again(1.2); if (post) post.fit(); },
    render(raw) {
      if (lost) return;
      if (auto) measure(raw);
      if (now.post && !broken) {
        try { post ??= makePost(renderer, scene, camera); if (post?.render()) return; } catch (e) { console.warn('Plain rendering instead:', e); }
        broken = true; drop();
      }
      renderer.render(scene, camera);
    },
    set,
  };
}
