import type { Hit, Track } from "./track";

/** A knock to play (same shape as a recorded physics hit). */
export type Impact = Hit;

/**
 * Recorded sounds from the Owlbear Rodeo dice extension (GPL-3.0, see NOTICE.md).
 * Like there: the table floor is leather, the walls are wood, and dice on dice
 * have their own sound. Volume follows how hard the knock was.
 */
const SAMPLE_COUNT: Record<string, number> = { dice: 4, leather: 4, wood: 4, shake: 1 };
const samples: Record<string, AudioBuffer[]> = {};
const turn: Record<string, number> = {};
let loading = false;

function loadSamples(ctx: AudioContext): void {
  if (loading) return;
  loading = true;
  for (const [name, count] of Object.entries(SAMPLE_COUNT)) {
    samples[name] = [];
    for (let i = 1; i <= count; i++) {
      fetch(`${window.location.origin}/sounds/${name}/0${i}.mp3`)
        .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
        .then((data) => ctx.decodeAudioData(data))
        .then((buf) => samples[name].push(buf))
        .catch(() => undefined);
    }
  }
}

const materialOf = (kind: Impact["kind"]) => (kind === "dice" ? "dice" : kind === "wall" ? "wood" : "leather");

function playSample(ctx: AudioContext, im: Impact, when: number): boolean {
  const key = materialOf(im.kind);
  const list = samples[key];
  if (!list || list.length === 0) return false;
  const i = turn[key] ?? 0;
  turn[key] = (i + 1) % list.length;
  const src = ctx.createBufferSource();
  src.buffer = list[i];
  const gain = ctx.createGain();
  gain.gain.value = Math.min(1, 0.15 + im.strength * 2.2);
  src.connect(gain).connect(ctx.destination);
  src.start(when);
  return true;
}

/** The rattle of dice being shaken, played as the dice leave the hand. */
function playShake(ctx: AudioContext, when: number): void {
  const buf = samples.shake?.[0];
  if (!buf) return;
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.playbackRate.value = 0.9 + Math.random() * 0.2;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.55, when);
  gain.gain.linearRampToValueAtTime(0.0001, when + 0.7);
  src.connect(gain).connect(ctx.destination);
  src.start(when);
  src.stop(when + 0.75);
}

function knock(ctx: AudioContext, noise: AudioBuffer, when: number, strength: number) {
  const out = ctx.createGain();
  out.gain.value = 1;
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
  tick.gain.exponentialRampToValueAtTime(1.2 * strength + 0.15, when + 0.002);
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
  body.gain.exponentialRampToValueAtTime(0.9 * strength + 0.08, when + 0.003);
  body.gain.exponentialRampToValueAtTime(0.0001, when + 0.09);
  osc.connect(body).connect(out);
  osc.start(when);
  osc.stop(when + 0.1);
}

let shared: AudioContext | undefined;

function context(): AudioContext | undefined {
  try {
    const Ctx =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return undefined;
    if (!shared) {
      shared = new Ctx();
      loadSamples(shared);
    }
    return shared;
  } catch {
    return undefined;
  }
}

/** Call from a click / key press: browsers only let a page make sound after that. */
let gestureContext = false;

export function unlockAudio(): void {
  let ctx = context();
  if (!ctx) return;
  if (ctx.state !== "running" && !gestureContext) {
    // Some browsers only allow a context that was created during the click itself.
    gestureContext = true;
    try {
      const Ctx = ctx.constructor as typeof AudioContext;
      const fresh = new Ctx();
      ctx.close().catch(() => undefined);
      shared = ctx = fresh;
    } catch {
      // keep the old one
    }
  }
  if (ctx.state !== "running") ctx.resume().catch(() => undefined);
}

export function audioState(): string {
  return shared ? shared.state : "none";
}

/** Creates the audio context early so the recordings are downloaded and decoded before the first roll. */
export function prepareAudio(): void {
  context();
}

export function audioRunning(): boolean {
  return shared?.state === "running";
}

function noiseBuffer(ctx: AudioContext): AudioBuffer {
  const noise = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.1), ctx.sampleRate);
  const data = noise.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return noise;
}

/**
 * Plays the knocks of a roll, `delayMs` after now (to line up with the 3D dice,
 * which take a moment to appear). Silent if the browser still blocks audio.
 */
export function playRollSounds(t: Track, delayMs = 0): boolean {
  const ctx = context();
  if (!ctx || ctx.state !== "running") return false;
  const noise = noiseBuffer(ctx);
  if (delayMs >= 0) playShake(ctx, ctx.currentTime + delayMs / 1000);
  for (const im of t.hits ?? []) {
    if (delayMs + im.ms < 0) continue;
    const when = ctx.currentTime + (delayMs + im.ms) / 1000;
    if (!playSample(ctx, im, when)) knock(ctx, noise, when, im.strength);
  }
  return true;
}

/** A short sample so players can check their speakers. Returns whether audio is running. */
export async function playTestKnocks(): Promise<boolean> {
  const ctx = context();
  if (!ctx) return false;
  try {
    await ctx.resume();
  } catch {
    return false;
  }
  if (ctx.state !== "running") return false;
  const noise = noiseBuffer(ctx);
  [0, 0.16, 0.27, 0.45, 0.52].forEach((d, i) => {
    const im: Impact = { kind: i === 2 ? "dice" : i === 4 ? "wall" : "floor", ms: 0, strength: [0.9, 0.6, 0.8, 0.4, 0.3][i] };
    const when = ctx.currentTime + 0.02 + d;
    if (!playSample(ctx, im, when)) knock(ctx, noise, when, im.strength);
  });
  return true;
}
