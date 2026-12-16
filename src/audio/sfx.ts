import { settingsStore } from '../state/settings';

/** Synthesised sound effects (Web Audio) — no audio files to download. */
let ctx: AudioContext | null = null;
let master: GainNode | null = null;

function ac(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!ctx) {
    const C = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!C) return null;
    ctx = new C();
    master = ctx.createGain();
    master.gain.value = 0.55;
    master.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

/** Call from a user gesture (first tap) so iOS allows audio. */
export function unlockAudio() {
  const c = ac();
  if (!c) return;
  const b = c.createBuffer(1, 1, 22050);
  const s = c.createBufferSource();
  s.buffer = b;
  s.connect(master!);
  s.start(0);
}

function noiseBurst(c: AudioContext, t: number, dur: number, freq: number, q: number, gain: number) {
  const len = Math.floor(c.sampleRate * dur);
  const buf = c.createBuffer(1, len, c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
  const src = c.createBufferSource();
  src.buffer = buf;
  const f = c.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.value = freq;
  f.Q.value = q;
  const g = c.createGain();
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  src.connect(f).connect(g).connect(master!);
  src.start(t);
}

function tone(c: AudioContext, t: number, freq: number, dur: number, gain: number, type: OscillatorType = 'sine') {
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(master!);
  o.start(t);
  o.stop(t + dur + 0.02);
}

export type Sfx = 'deal' | 'flip' | 'chip' | 'chips' | 'check' | 'fold' | 'win' | 'lose' | 'tap' | 'achievement' | 'turn';

export function play(name: Sfx) {
  if (!settingsStore.get().sound) return;
  const c = ac();
  if (!c || !master) return;
  const t = c.currentTime + 0.005;
  switch (name) {
    case 'deal':
      noiseBurst(c, t, 0.07, 2400, 0.8, 0.5);
      break;
    case 'flip':
      noiseBurst(c, t, 0.06, 3200, 1.2, 0.35);
      noiseBurst(c, t + 0.03, 0.05, 1800, 1, 0.2);
      break;
    case 'chip':
      tone(c, t, 2600, 0.05, 0.18, 'triangle');
      tone(c, t + 0.012, 3900, 0.04, 0.1, 'sine');
      break;
    case 'chips':
      for (let i = 0; i < 5; i++) {
        const dt = i * 0.035 + Math.random() * 0.015;
        tone(c, t + dt, 2300 + Math.random() * 1600, 0.05, 0.13, 'triangle');
        noiseBurst(c, t + dt, 0.03, 5000, 2, 0.12);
      }
      break;
    case 'check':
      tone(c, t, 180, 0.08, 0.35, 'sine');
      noiseBurst(c, t, 0.05, 900, 1.5, 0.35);
      tone(c, t + 0.11, 170, 0.07, 0.28, 'sine');
      noiseBurst(c, t + 0.11, 0.04, 900, 1.5, 0.28);
      break;
    case 'fold':
      noiseBurst(c, t, 0.18, 1200, 0.6, 0.25);
      break;
    case 'win': {
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((f, i) => tone(c, t + i * 0.09, f, 0.5, 0.12, 'sine'));
      notes.forEach((f, i) => tone(c, t + i * 0.09, f * 2, 0.3, 0.03, 'triangle'));
      break;
    }
    case 'lose':
      tone(c, t, 330, 0.25, 0.08, 'sine');
      tone(c, t + 0.14, 262, 0.35, 0.07, 'sine');
      break;
    case 'achievement':
      [784, 988, 1175, 1568].forEach((f, i) => tone(c, t + i * 0.07, f, 0.4, 0.1, 'triangle'));
      break;
    case 'turn':
      tone(c, t, 880, 0.12, 0.06, 'sine');
      break;
    case 'tap':
      tone(c, t, 1400, 0.03, 0.06, 'sine');
      break;
  }
}

/** Light haptic tap where supported: Vibration API, or the iOS 18+ switch-input trick. */
let hapticLabel: HTMLLabelElement | null = null;
export function haptic(strength: 'light' | 'medium' = 'light') {
  if (!settingsStore.get().haptics) return;
  try {
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator && navigator.vibrate) {
      navigator.vibrate(strength === 'light' ? 8 : 18);
      return;
    }
    if (typeof document === 'undefined') return;
    if (!hapticLabel) {
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.setAttribute('switch', '');
      input.id = 'river-haptic';
      input.style.display = 'none';
      hapticLabel = document.createElement('label');
      hapticLabel.htmlFor = 'river-haptic';
      hapticLabel.style.display = 'none';
      document.body.append(input, hapticLabel);
    }
    hapticLabel.click();
  } catch {
    /* ignore */
  }
}
