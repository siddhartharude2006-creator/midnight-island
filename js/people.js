import * as THREE from 'three';

export function makePerson(look, scene) {
  const root = new THREE.Group(), mats = {};
  const mat = c => mats[c] ??= new THREE.MeshLambertMaterial({ color: c });
  const put = (parent, geo, c, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1) => {
    const m = new THREE.Mesh(geo, mat(c)); m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.castShadow = true; parent.add(m); return m;
  };
  const pivot = (x, y, z = 0) => { const g = new THREE.Group(); g.position.set(x, y, z); body.add(g); return g; };
  const ball = (r, d = 20) => new THREE.SphereGeometry(r, d, d * .75 | 0);
  const pill = (r, l) => new THREE.CapsuleGeometry(r, l, 5, 12);
  const body = new THREE.Group(); root.add(body);

  const legs = [-.13, .13].map(x => { const g = pivot(x, .5); put(g, pill(.1, .24), '#2c2f52', 0, -.2); put(g, ball(.13, 12), '#f4ead6', 0, -.42, .05, .9, .62, 1.35); return g; });
  put(body, new THREE.CylinderGeometry(.2, .3, .52, 16), look.jacket, 0, .72);
  put(body, ball(.2), look.jacket, 0, .97, 0, 1, .5, 1);
  const scarf = new THREE.Mesh(new THREE.TorusGeometry(.17, .065, 8, 18), mat('#fbf3e2')); scarf.rotation.x = Math.PI / 2; scarf.position.y = 1.04; body.add(scarf);
  const arms = [-1, 1].map(s => { const g = pivot(s * .24, .95); put(g, pill(.075, .26), look.jacket, 0, -.17); put(g, ball(.08, 10), look.skin, 0, -.37); return g; });

  const head = pivot(0, 1.4);
  put(head, ball(.37), look.skin, 0, 0, 0, 1, .95, .95);
  for (const s of [-1, 1]) {
    put(head, ball(.045, 10), '#21172b', s * .13, 0, .335, .85, 1.3, .5);
    put(head, ball(.05, 10), '#e8806f', s * .22, -.1, .28, 1, .6, .5);
    put(head, ball(.06, 8), look.skin, s * .365, -.02, 0);
  }
  const smile = new THREE.Mesh(new THREE.TorusGeometry(.05, .011, 5, 10, Math.PI), mat('#8a3a3a')); smile.rotation.z = Math.PI; smile.position.set(0, -.1, .345); head.add(smile);
  const cap = new THREE.SphereGeometry(.41, 22, 14, 0, Math.PI * 2, 0, Math.PI * .52);
  const top = put(head, cap, look.hairColor, 0, .03, -.045); top.rotation.x = -.32;
  put(head, ball(.33), look.hairColor, 0, .02, -.14, 1.08, 1, .85);
  for (let i = 0; i < 4; i++) put(head, ball(.12, 10), look.hairColor, -.2 + i * .13, .26 - Math.abs(i - 1.2) * .025, .25, 1.1, .75, .7);
  if (look.hair === 'long') {
    put(head, pill(.24, .42), look.hairColor, 0, -.3, -.2, 1.2, 1, .62);
    for (const s of [-1, 1]) put(head, pill(.075, .4), look.hairColor, s * .33, -.24, .04);
  }
  if (look.hat) {
    const h = put(head, new THREE.SphereGeometry(.435, 22, 12, 0, Math.PI * 2, 0, Math.PI * .45), look.hat, 0, .09, -.05); h.rotation.x = -.2;
    const rim = new THREE.Mesh(new THREE.TorusGeometry(.415, .055, 8, 24), mat(look.hat)); rim.rotation.x = Math.PI / 2 - .2; rim.position.set(0, .15, -.06); head.add(rim);
    put(head, ball(.11, 10), '#fbf3e2', 0, .55, -.14);
  }
  scene.add(root);

  let phase = 0, pace = 0, reach = 0, move = null, age = 0;
  const LONG = { wave: 2.2, jump: .9, spin: 1.3, dance: 6, hug: 3.2 };
  return {
    root,
    emote(k) { if (Object.hasOwn(LONG, k)) { move = k; age = 0; } },
    get busy() { return move; },
    // hold: -1/1 = reach toward the partner on that side, 0 = no
    animate(dt, t, moving, hold) {
      pace += ((moving ? 1 : 0) - pace) * Math.min(1, dt * 10); phase += dt * 10.5 * pace;
      reach += ((hold ? 1 : 0) - reach) * Math.min(1, dt * 6);
      const s = Math.sin(phase) * .75 * pace;
      legs[0].rotation.x = s; legs[1].rotation.x = -s;
      arms.forEach((a, i) => { const side = i ? 1 : -1, r = hold === side ? reach : 0; a.rotation.x = (i ? s : -s) * .8 * (1 - r); a.rotation.z = side * (.16 + r * .55); });
      body.position.y = Math.abs(Math.cos(phase)) * .06 * pace + Math.sin(t * 2.2) * .008;
      head.rotation.z = Math.sin(t * 1.1) * .03; body.rotation.x = pace * .06; body.rotation.y = 0; body.rotation.z = 0; body.scale.set(1, 1, 1);
      if (!move) return;
      age += dt; const q = age / LONG[move], ease = Math.sin(Math.min(1, q) * Math.PI), hold2 = Math.min(1, age * 6, (LONG[move] - age) * 6);
      if (q >= 1) { move = null; return; }
      if (move === 'wave') { arms[1].rotation.z = (2.5 + Math.sin(age * 13) * .35) * hold2 + .16 * (1 - hold2); head.rotation.z = .12 * hold2; }
      if (move === 'jump') { const s2 = q < .15 ? q / .15 : q > .85 ? (1 - q) / .15 : 0; body.position.y += Math.max(0, Math.sin((q - .12) / .76 * Math.PI)) * .95 * (q > .12 && q < .88 ? 1 : 0); body.scale.set(1 + s2 * .1, 1 - s2 * .16, 1 + s2 * .1); arms.forEach((a, i) => { a.rotation.z = (i ? 1 : -1) * (.16 + ease * 2.3); }); }
      if (move === 'spin') { body.rotation.y = (1 - Math.pow(1 - q, 3)) * Math.PI * 4; body.position.y += ease * .22; arms.forEach((a, i) => { a.rotation.z = (i ? 1 : -1) * (.16 + ease * 1.3); }); }
      if (move === 'dance') { const b = age * 6.04; body.position.y += Math.abs(Math.sin(b)) * .13 * hold2; body.rotation.y = Math.sin(b / 2) * .55 * hold2; body.rotation.z = Math.sin(b) * .11 * hold2; head.rotation.z = -Math.sin(b) * .2 * hold2; arms.forEach((a, i) => { a.rotation.z = (i ? 1 : -1) * (.16 + (1.5 + Math.sin(b + i * Math.PI) * .9) * hold2); }); legs.forEach((l, i) => { l.rotation.x = Math.sin(b + i * Math.PI) * .45 * hold2; }); }
      if (move === 'hug') { arms.forEach((a, i) => { a.rotation.x = -1.45 * hold2; a.rotation.z = (i ? -1 : 1) * .32 * hold2; }); body.rotation.x = .1 * hold2; body.rotation.z = Math.sin(age * 3) * .05 * hold2; head.rotation.z = .2 * hold2; }
    },
  };
}
