// Procedural sound: Web Audio, started on first gesture. Bronze-and-bell family to match the gold line look.
let ctx: AudioContext | null = null;
let enabled = (() => { try { return localStorage.getItem('gt.sound') !== 'off'; } catch { return true; } })();

function ac() {
  if (!enabled) return null;
  if (!ctx) {
    try { ctx = new AudioContext(); } catch { return null; }
  }
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}
export function unlockAudio() { ac(); }
export function setSound(on: boolean) {
  enabled = on;
  try { localStorage.setItem('gt.sound', on ? 'on' : 'off'); } catch { /* ignore */ }
}
export function soundOn() { return enabled; }

function tone(freq: number, dur: number, type: OscillatorType = 'sine', gain = 0.12, delay = 0, glide?: number) {
  const a = ac();
  if (!a) return;
  const t = a.currentTime + delay;
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (glide) o.frequency.exponentialRampToValueAtTime(glide, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(a.destination);
  o.start(t);
  o.stop(t + dur + 0.02);
}
function noise(dur: number, gain = 0.08, delay = 0, hp = 1200) {
  const a = ac();
  if (!a) return;
  const t = a.currentTime + delay;
  const buf = a.createBuffer(1, Math.floor(a.sampleRate * dur), a.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
  const src = a.createBufferSource();
  src.buffer = buf;
  const f = a.createBiquadFilter();
  f.type = 'highpass';
  f.frequency.value = hp;
  const g = a.createGain();
  g.gain.value = gain;
  src.connect(f).connect(g).connect(a.destination);
  src.start(t);
}

export const sfx = {
  tap: () => tone(660, 0.06, 'triangle', 0.05),
  deny: () => { tone(180, 0.12, 'square', 0.04); tone(150, 0.14, 'square', 0.04, 0.06); },
  page: () => noise(0.18, 0.05, 0, 2500),
  chime: () => { tone(880, 0.6, 'sine', 0.07); tone(1320, 0.5, 'sine', 0.04, 0.05); },
  diceRoll: () => { for (let i = 0; i < 7; i++) noise(0.05, 0.1, i * 0.11, 900 + i * 200); },
  diceLand: () => { noise(0.08, 0.14, 0, 600); tone(220, 0.12, 'triangle', 0.08); },
  success: () => { tone(523, 0.5, 'sine', 0.08); tone(784, 0.6, 'sine', 0.07, 0.08); tone(1046, 0.7, 'sine', 0.05, 0.16); },
  crit: () => { [523, 659, 784, 1046, 1318].forEach((f, i) => tone(f, 0.9, 'sine', 0.06, i * 0.07)); },
  fail: () => { tone(220, 0.6, 'sine', 0.08, 0, 160); tone(165, 0.8, 'sine', 0.06, 0.1, 120); },
  hurt: () => { noise(0.14, 0.12, 0, 300); tone(110, 0.25, 'sawtooth', 0.05, 0, 70); },
  heal: () => { tone(392, 0.5, 'sine', 0.05); tone(587, 0.6, 'sine', 0.05, 0.1); },
  bell: () => { tone(196, 2.4, 'sine', 0.1); tone(392.5, 2.0, 'sine', 0.05); tone(587, 1.6, 'sine', 0.03); },
};
