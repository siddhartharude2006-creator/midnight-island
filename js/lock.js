// Opens the locked copy. Everything personal is AES-256 encrypted; the key comes from the secret words.
const te = new TextEncoder();
const tidy = s => s.normalize('NFKC').trim().toLowerCase().replace(/\s+/g, ' ');
const get = async f => { const r = await fetch(`data/${f}`); if (!r.ok) throw new Error('network'); return new Uint8Array(await r.arrayBuffer()); };
const open = (key, d) => crypto.subtle.decrypt({ name: 'AES-GCM', iv: d.subarray(0, 12) }, key, d.subarray(12));
const bytes = b64 => Uint8Array.from(atob(b64), c => c.charCodeAt(0));

async function derive(words, { salt, rounds }) {
  const base = await crypto.subtle.importKey('raw', te.encode(tidy(words)), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: bytes(salt), iterations: rounds }, base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
}
// Remember the key (not the words) on this phone, so a reload at midnight does not ask again.
const store = (mode, fn) => new Promise(ok => {
  try {
    const q = indexedDB.open('island', 1); q.onupgradeneeded = () => q.result.createObjectStore('k'); q.onerror = () => ok();
    q.onsuccess = () => { try { const r = fn(q.result.transaction('k', mode).objectStore('k')); r.onsuccess = () => ok(r.result); r.onerror = () => ok(); } catch { ok(); } };
  } catch { ok(); }
});

export async function unlock() {
  const L = window.LOCKED; if (!L) return window.COUPLE;
  const box = document.querySelector('#lock'), form = box.querySelector('form'), input = box.querySelector('input'), msg = box.querySelector('#lock-msg'), go = box.querySelector('button');
  box.hidden = false; document.body.classList.add('locked');
  let key, text;
  const saved = await store('readonly', s => s.get(L.salt));
  if (saved) try { text = await open(saved, await get('main.bin')); key = saved; } catch { }
  while (!text) {
    await new Promise(ok => { form.onsubmit = e => { e.preventDefault(); if (input.value.trim()) ok(); }; });
    go.disabled = true; msg.textContent = 'Checking…';
    try {
      const main = await get('main.bin'); key = await derive(input.value, L);
      try { text = await open(key, main); store('readwrite', s => s.put(key, L.salt)); }
      catch { msg.textContent = 'Those aren’t the words. Try again.'; input.select(); }
    } catch { msg.textContent = 'Couldn’t reach the island. Check your internet and try again.'; }
    go.disabled = false;
  }
  form.hidden = true;
  const { couple, files } = JSON.parse(new TextDecoder().decode(text));
  const load = path => get(files[path]).then(d => open(key, d)).then(b => URL.createObjectURL(new Blob([b], { type: { mp4: 'video/mp4', m4a: 'audio/mp4', mp3: 'audio/mpeg' }[path.split('.').pop()] || 'image/jpeg' })));
  const retry = async path => { for (let i = 0; ; i++) try { return await load(path); } catch (e) { if (i > 3) throw e; await new Promise(r => setTimeout(r, 800 * (i + 1))); } };

  const all = [couple.photos, couple.kissPhotos, couple.skyPhotos].flatMap(x => x || []), jobs = [];
  const put = (o, k) => { if (o[k]) jobs.push(() => retry(o[k]).then(u => { o[k] = u; }, () => { o[k] = ''; })); };
  all.forEach(p => put(p, 'file'));
  for (const p of [couple.letterToOnePages, couple.letterToTwoPages]) p?.forEach((_, i) => put(p, i));
  const total = jobs.length; let n = 0; const wait = box.querySelector('#lock-wait'); wait.hidden = false;
  const show = () => { wait.textContent = `Lighting the island… ${Math.round(n / total * 100)}%`; }; show();
  await Promise.all(Array.from({ length: 5 }, async () => { while (jobs.length) { await jobs.shift()(); n++; show(); } }));
  // Videos arrive in the background, or at once when tapped.
  const heard = {}; couple.loadSound = path => heard[path] ??= retry(path).catch(e => { delete heard[path]; throw e; });
  const vids = all.filter(p => p.video).map(p => { const path = p.video; let got; p.load = () => got ??= retry(path).catch(e => { got = null; throw e; }); return p; });
  (async () => { for (const p of vids) try { await p.load(); } catch { } })();
  setTimeout(() => { box.hidden = true; document.body.classList.remove('locked'); }, 400);
  return couple;
}
