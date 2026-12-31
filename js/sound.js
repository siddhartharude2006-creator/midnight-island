// All sound is made in the browser: sea, a slow music box, fireworks and the bell.
export function makeSound() {
  let ctx, out, noise, muted = false, next = 0, step = 0;
  const scale = [392, 440, 523.25, 587.33, 659.25, 783.99, 880];
  const tune = [2, 4, 5, 4, 2, 1, 0, -1, 1, 2, 4, 2, 1, -1, 0, -1];
  const tone = (f, at, dur, vol, type = 'sine') => {
    const o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.value = f;
    g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(vol, at + .008); g.gain.exponentialRampToValueAtTime(.0001, at + dur);
    o.connect(g).connect(out); o.start(at); o.stop(at + dur + .05);
  };
  return {
    start() {
      if (ctx) return ctx.resume();
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
      ctx = new AC(); out = ctx.createGain(); out.gain.value = muted ? 0 : .8; out.connect(ctx.destination);
      noise = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), l = ctx.createOscillator(), lg = ctx.createGain();
      s.buffer = noise; s.loop = true; f.type = 'lowpass'; f.frequency.value = 420; g.gain.value = .05; l.frequency.value = .11; lg.gain.value = .03;
      l.connect(lg).connect(g.gain); s.connect(f).connect(g).connect(out); s.start(); l.start(); next = ctx.currentTime + 1;
      setInterval(() => {
        if (ctx.state !== 'running') return; if (next < ctx.currentTime) next = ctx.currentTime + .1;
        while (next < ctx.currentTime + .6) { const n = tune[step % 16]; if (n >= 0) { const f = scale[n] * (step % 64 > 47 ? 1.5 : 1); tone(f, next, 2.2, .045); tone(f * 3, next, .7, .008); } if (step % 8 === 0) tone([196, 146.83, 164.81, 130.81][(step / 8 | 0) % 4], next, 3.6, .05, 'triangle'); next += .52; step++; }
      }, 200);
    },
    mute(v) { muted = v; if (ctx) out.gain.setTargetAtTime(v ? 0 : .8, ctx.currentTime, .05); },
    boom(delay = 0) {
      if (!ctx) return; const t = ctx.currentTime + delay, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
      s.buffer = noise; f.type = 'lowpass'; f.frequency.setValueAtTime(900, t); f.frequency.exponentialRampToValueAtTime(70, t + .9);
      g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(.24, t + .012); g.gain.exponentialRampToValueAtTime(.0001, t + 1.1); s.connect(f).connect(g).connect(out); s.start(t, Math.random()); s.stop(t + 1.2);
    },
    pop() { if (ctx) { tone(880, ctx.currentTime, .35, .06); tone(1318, ctx.currentTime + .07, .4, .05); } },
    bell(delay = 0) { if (ctx) [[220, .16], [441, .09], [554, .07], [663, .05], [1108, .03]].forEach(([f, v]) => tone(f, ctx.currentTime + delay, 3.4, v)); },
  };
}
