/**
 * A recorded physics roll: for every frame, position (x,y,z) and rotation
 * quaternion (x,y,z,w) of every die. The roller simulates once and sends this
 * to everyone, so all players watch the very same tumble and end on the same
 * faces. Values are quantised to 16 bits to keep the message small.
 */
/** A real collision from the physics run: when it happened and how hard. */
export interface Hit {
  /** ms since the roll started */
  ms: number;
  /** dice on dice, or a die on the table / a wall */
  kind: "dice" | "floor" | "wall";
  /** 0..1 */
  strength: number;
}

export interface Track {
  dice: number;
  fps: number;
  frames: number;
  /** frames * dice * 7 floats: x y z qx qy qz qw */
  data: Float32Array;
  /** Collisions recorded by the physics engine (used for sound). */
  hits?: Hit[];
}

const POS = 100;
const QUAT = 30000;
const MAX_FRAMES = 240;

export function encodeTrack(t: Track): string {
  const bytes = new Uint8Array(t.data.length * 2);
  const view = new DataView(bytes.buffer);
  for (let i = 0; i < t.data.length; i++) {
    const scale = i % 7 < 3 ? POS : QUAT;
    const v = Math.max(-32767, Math.min(32767, Math.round(t.data[i] * scale)));
    view.setInt16(i * 2, v, true);
  }
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  const hits = (t.hits ?? [])
    .slice(0, 60)
    .map((h) => `${Math.round(h.ms)}${h.kind === "dice" ? "d" : h.kind === "wall" ? "w" : "f"}${Math.round(h.strength * 100)}`)
    .join(",");
  return `${t.dice}.${t.fps}.${btoa(bin)}${hits ? `.${hits}` : ""}`;
}

export function decodeTrack(text: unknown): Track | undefined {
  if (typeof text !== "string" || text.length > 60000) return undefined;
  const [d, f, b64, hitText] = text.split(".");
  const dice = Number(d);
  const fps = Number(f);
  if (!Number.isInteger(dice) || dice < 1 || dice > 4 || !(fps >= 10 && fps <= 60) || !b64) return undefined;
  try {
    const bin = atob(b64);
    if (bin.length % (dice * 14) !== 0) return undefined;
    const frames = bin.length / (dice * 14);
    if (frames < 2 || frames > MAX_FRAMES) return undefined;
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const view = new DataView(bytes.buffer);
    const data = new Float32Array(bin.length / 2);
    for (let i = 0; i < data.length; i++) {
      data[i] = view.getInt16(i * 2, true) / (i % 7 < 3 ? POS : QUAT);
    }
    const hits: Hit[] = [];
    for (const part of (hitText ?? "").split(",")) {
      const m = part.match(/^(\d{1,5})([dfwt])(\d{1,3})$/);
      if (m) hits.push({ ms: Number(m[1]), kind: m[2] === "d" ? "dice" : m[2] === "w" ? "wall" : "floor", strength: Math.min(1, Number(m[3]) / 100) });
    }
    return { dice, fps, frames, data, hits };
  } catch {
    return undefined;
  }
}
