// NEON PINBALL: Midnight Circuit — synthesized sound effects.
// Every sound is an oscillator through WebAudio, made at run time: no audio
// files, no network. Silent until the player's first gesture unlocks audio;
// screenshot staging never creates an AudioContext.

let ctx = null;
let unlocked = false;

function ensureContext() {
  if (ctx) return ctx;
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  } catch {
    return null;
  }
  return ctx;
}

/** Call from a user gesture (key, click) so the browser allows sound. */
export function unlockAudio() {
  const c = ensureContext();
  if (!c) return;
  unlocked = true;
  if (c.state === 'suspended') c.resume().catch(() => {});
}

function blip(freqStart, freqEnd, seconds, type, gainValue) {
  if (!unlocked) return;
  const c = ensureContext();
  if (!c) return;
  try {
    const now = c.currentTime;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + seconds);
    gain.gain.setValueAtTime(gainValue, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + seconds);
    osc.connect(gain);
    gain.connect(c.destination);
    osc.start(now);
    osc.stop(now + seconds + 0.02);
  } catch {
    // Sound is garnish; a failure must never break the game.
  }
}

export const sfx = {
  flipper() { blip(190, 320, 0.07, 'square', 0.10); },
  bumper() { blip(880, 420, 0.09, 'sine', 0.16); },
  sling() { blip(520, 260, 0.06, 'triangle', 0.12); },
  lane() { blip(660, 990, 0.10, 'sine', 0.14); },
  target() { blip(740, 740, 0.08, 'triangle', 0.14); },
  ramp() { blip(330, 1320, 0.35, 'sine', 0.12); },
  launch() { blip(180, 720, 0.25, 'sawtooth', 0.08); },
  drain() { blip(320, 70, 0.45, 'sawtooth', 0.12); },
  extraBall() { blip(520, 1040, 0.30, 'sine', 0.14); },
  jackpot() {
    if (!unlocked) return;
    [523, 659, 784, 1046].forEach((f, i) => {
      window.setTimeout(() => blip(f, f, 0.16, 'square', 0.12), i * 90);
    });
  },
  mission() {
    if (!unlocked) return;
    [392, 523, 659, 784, 1046, 1318].forEach((f, i) => {
      window.setTimeout(() => blip(f, f, 0.14, 'triangle', 0.12), i * 70);
    });
  },
};
