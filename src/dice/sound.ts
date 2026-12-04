import type { Track } from "./track";

export interface Impact {
  /** Time since the roll started, in ms. */
  ms: number;
  /** 0..1 */
  strength: number;
}

const THRESHOLD = 7; // change of speed (units/s) between frames that counts as a knock
const MIN_GAP_MS = 70;

/**
 * Finds the knocks in a recorded roll: moments when a die suddenly changes
 * velocity, which is when it hits the table, a wall or the other die.
 * (Free fall alone changes speed by about 2.3 per frame, well under the threshold.)
 */
export function findImpacts(t: Track): Impact[] {
  const out: Impact[] = [];
  const stride = t.dice * 7;
  for (let n = 0; n < t.dice; n++) {
    let last = -Infinity;
    const vel = (f: number): [number, number, number] => {
      const a = (f - 1) * stride + n * 7;
      const b = f * stride + n * 7;
      return [
        (t.data[b] - t.data[a]) * t.fps,
        (t.data[b + 1] - t.data[a + 1]) * t.fps,
        (t.data[b + 2] - t.data[a + 2]) * t.fps,
      ];
    };
    for (let f = 2; f < t.frames; f++) {
      const v0 = vel(f - 1);
      const v1 = vel(f);
      const dv = Math.hypot(v1[0] - v0[0], v1[1] - v0[1], v1[2] - v0[2]);
      const ms = ((f - 0.5) / t.fps) * 1000;
      if (dv > THRESHOLD && ms - last >= MIN_GAP_MS) {
        out.push({ ms, strength: Math.min(1, Math.max(0.12, (dv - THRESHOLD) / 30)) });
        last = ms;
      }
    }
  }
  return out.sort((a, b) => a.ms - b.ms);
}

function knock(ctx: AudioContext, noise: AudioBuffer, when: number, strength: number) {
  const out = ctx.createGain();
  out.gain.value = 0.7;
  out.connect(ctx.destination);

  // Sharp "tick" from filtered noise.
  const src = ctx.createBufferSource();
  src.buffer = noise;
  const band = ctx.createBiquadFilter();
  band.type = "bandpass";
  band.frequency.value = 1500 + Math.random() * 2200;
  band.Q.value = 1.1;
  const tick = ctx.createGain();
  tick.gain.setValueAtTime(0.0001, when);
  tick.gain.exponentialRampToValueAtTime(0.9 * strength + 0.05, when + 0.002);
  tick.gain.exponentialRampToValueAtTime(0.0001, when + 0.07);
  src.connect(band).connect(tick).connect(out);
  src.start(when);
  src.stop(when + 0.09);

  // Low "thock" body.
  const osc = ctx.createOscillator();
  osc.type = "sine";
  osc.frequency.setValueAtTime(190 + Math.random() * 90, when);
  osc.frequency.exponentialRampToValueAtTime(90, when + 0.06);
  const body = ctx.createGain();
  body.gain.setValueAtTime(0.0001, when);
  body.gain.exponentialRampToValueAtTime(0.5 * strength + 0.03, when + 0.003);
  body.gain.exponentialRampToValueAtTime(0.0001, when + 0.09);
  osc.connect(body).connect(out);
  osc.start(when);
  osc.stop(when + 0.1);
}

let shared: AudioContext | undefined;

/**
 * Plays the knocks of a roll. Browsers may refuse to start audio in a page the
 * player has not clicked; in that case this stays silent.
 */
export function playRollSounds(t: Track): void {
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    shared ??= new Ctx();
    const ctx = shared;
    const began = performance.now();
    const impacts = findImpacts(t);
    const play = () => {
      if (ctx.state !== "running") return;
      const noise = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.1), ctx.sampleRate);
      const data = noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      const late = performance.now() - began;
      for (const im of impacts) {
        if (im.ms < late) continue;
        knock(ctx, noise, ctx.currentTime + (im.ms - late) / 1000, im.strength);
      }
    };
    if (ctx.state === "running") play();
    else ctx.resume().then(play, () => undefined);
  } catch {
    // No audio available.
  }
}
