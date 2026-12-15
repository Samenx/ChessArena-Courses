/*
 * Board and lesson sounds, synthesized with Web Audio (no audio files to load).
 * Muting is a per-visitor preference stored in localStorage.
 */
let ctx = null;
const KEY = 'chessarena-sound';

export function soundEnabled() {
  try { return localStorage.getItem(KEY) !== 'off'; } catch { return true; }
}
export function setSoundEnabled(on) {
  try { localStorage.setItem(KEY, on ? 'on' : 'off'); } catch { /* private mode */ }
}

function audio() {
  if (!soundEnabled() || typeof window === 'undefined') return null;
  // Browsers keep sound off until the first tap or key; asking earlier only fails and logs a warning.
  if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return null;
  const Ctor = window.AudioContext || window.webkitAudioContext;
  if (!Ctor) return null;
  if (!ctx) ctx = new Ctor();
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}

/** A short filtered noise burst: the "knock" of a wooden piece on a board. */
function knock(ac, { at = 0, freq = 900, q = 1.2, gain = 0.5, decay = 0.07 }) {
  const t = ac.currentTime + at;
  const length = Math.floor(ac.sampleRate * (decay + 0.02));
  const buffer = ac.createBuffer(1, length, ac.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, 3);
  const src = ac.createBufferSource();
  src.buffer = buffer;
  const filter = ac.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = freq;
  filter.Q.value = q;
  const body = ac.createOscillator();
  body.type = 'sine';
  body.frequency.setValueAtTime(freq / 4, t);
  body.frequency.exponentialRampToValueAtTime(freq / 8, t + decay);
  const bodyGain = ac.createGain();
  bodyGain.gain.setValueAtTime(gain * 0.5, t);
  bodyGain.gain.exponentialRampToValueAtTime(0.0001, t + decay);
  const g = ac.createGain();
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
  src.connect(filter).connect(g).connect(ac.destination);
  body.connect(bodyGain).connect(ac.destination);
  src.start(t);
  body.start(t);
  body.stop(t + decay + 0.02);
}

function tone(ac, { at = 0, freq, dur = 0.5, gain = 0.12, type = 'sine' }) {
  const t = ac.currentTime + at;
  const osc = ac.createOscillator();
  osc.type = type;
  osc.frequency.value = freq;
  const g = ac.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.015);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(g).connect(ac.destination);
  osc.start(t);
  osc.stop(t + dur + 0.05);
}

export function playMoveSound() {
  const ac = audio();
  if (ac) knock(ac, { freq: 1100, gain: 0.45, decay: 0.06 });
}

export function playCaptureSound() {
  const ac = audio();
  if (!ac) return;
  knock(ac, { freq: 1500, gain: 0.5, decay: 0.05 });
  knock(ac, { at: 0.045, freq: 800, gain: 0.55, decay: 0.09 });
}

/** A rising major arpeggio for finishing a lesson. */
export function playCompleteSound() {
  const ac = audio();
  if (!ac) return;
  [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => tone(ac, { at: i * 0.11, freq, dur: 0.9 - i * 0.1, gain: 0.11 }));
  tone(ac, { at: 0.44, freq: 1318.5, dur: 1.1, gain: 0.05, type: 'triangle' });
}

/**
 * A small, bright "ding-ding" for a right answer or a solved exercise: two soft bell notes
 * with a little sparkle on top. Short and quiet so it never gets tiring. The delay lets
 * the piece's own move sound finish first. `streak`: right answers in a row before this one; each
 * lifts the bell one note of a pentatonic scale, so a good run is heard climbing.
 */
const SCALE = [0, 2, 4, 7, 9, 12];
export function playCorrectSound({ delay = 0.12, streak = 0 } = {}) {
  const ac = audio();
  if (!ac) return;
  const up = 2 ** (SCALE[Math.min(Math.max(0, streak), SCALE.length - 1)] / 12);
  tone(ac, { at: delay, freq: 1318.5 * up, dur: 0.32, gain: 0.07 });
  tone(ac, { at: delay + 0.09, freq: 1975.5 * up, dur: 0.5, gain: 0.06 });
  tone(ac, { at: delay + 0.09, freq: 3951 * up, dur: 0.22, gain: 0.012, type: 'triangle' });
}

/**
 * A tiny wooden tick, for numbers counting up (Guess the Elo's reveal). `pitch` from 0 to 1 rises
 * as the count nears its end, so the run of ticks builds toward the answer.
 */
export function playTickSound({ pitch = 0 } = {}) {
  const ac = audio();
  if (ac) knock(ac, { freq: 2200 + pitch * 1400, q: 4, gain: 0.12, decay: 0.025 });
}

/** A soft falling two-note sigh for a guess that was far off: gentle, never a buzzer. */
export function playMissSound() {
  const ac = audio();
  if (!ac) return;
  tone(ac, { at: 0.05, freq: 392, dur: 0.28, gain: 0.07, type: 'triangle' });
  tone(ac, { at: 0.2, freq: 311.1, dur: 0.5, gain: 0.06, type: 'triangle' });
}
