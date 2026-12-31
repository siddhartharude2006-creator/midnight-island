// Direct phone-to-phone link. PeerJS's public server only introduces the two
// phones to each other using the room code; names, photos and letters never go through it.
const LIB = 'https://cdn.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js';

export function connect({ room, role, onOpen, onClose, onMessage, onTaken }) {
  const id = r => `island-${room}-${r}`, other = role === 'one' ? 'two' : 'one';
  let peer, conn, open = false, seen = 0, tried = 0, warned = false;
  const down = () => { if (open) { open = false; onClose(); } };

  function adopt(c) {
    if (conn && conn !== c) { const old = conn; conn = null; old.close(); down(); }
    conn = c; tried = Date.now();
    c.on('open', () => { if (c !== conn) return; open = true; seen = Date.now(); onOpen(); });
    c.on('data', m => { if (c !== conn) return; seen = Date.now(); if (m && typeof m === 'object' && m.t !== 'ping') onMessage(m); });
    c.on('close', () => { if (c === conn) { conn = null; down(); } });
    c.on('error', () => { if (c === conn) { conn = null; down(); } });
  }
  function boot() {
    peer = new window.Peer(id(role));
    peer.on('connection', c => c.peer === id(other) ? adopt(c) : c.close());
    peer.on('disconnected', () => setTimeout(() => { if (!peer.destroyed && peer.disconnected) try { peer.reconnect(); } catch { } }, 2500));
    peer.on('error', e => {
      if (e.type === 'peer-unavailable') { conn = null; return; }
      if (e.type === 'unavailable-id' || e.type === 'invalid-id') {
        if (Date.now() - started > 25000 && !warned) { warned = true; onTaken(); }
        peer.destroy(); setTimeout(boot, 4000);
      }
    });
  }
  const started = Date.now();
  (function load() {
    const s = document.createElement('script'); s.src = LIB; s.onload = boot; s.onerror = () => { s.remove(); setTimeout(load, 8000); }; document.head.append(s);
  })();

  setInterval(() => {
    const now = Date.now();
    if (open) { try { conn.send({ t: 'ping' }); } catch { } if (now - seen > 12000) { const c = conn; conn = null; c?.close(); down(); } }
    // Only the first person dials, so the two calls never cross.
    else if (role === 'one' && peer?.open && (!conn || now - tried > 9000)) { conn?.close(); conn = null; adopt(peer.connect(id(other), { reliable: true, serialization: 'json' })); }
  }, 2000);

  return { send(m) { if (open) try { conn.send(m); } catch { } }, get open() { return open; } };
}
