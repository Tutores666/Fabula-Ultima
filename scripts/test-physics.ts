import { throwDice } from "../src/dice/physics";
import { encodeTrack, decodeTrack } from "../src/dice/track";
import type { DieSides } from "../src/dice/geometry";

(globalThis as any).btoa ??= (s: string) => Buffer.from(s, "binary").toString("base64");
for (const sides of [6, 8, 10, 12] as DieSides[]) {
  const counts = new Array(sides + 1).fill(0);
  let frames = 0, maxLen = 0;
  const N = 150;
  const t0 = Date.now();
  for (let i = 0; i < N; i++) {
    const r = throwDice([sides, sides]);
    r.values.forEach((v) => counts[v]++);
    frames += r.track.frames;
    maxLen = Math.max(maxLen, encodeTrack(r.track).length);
    if (i === 0) {
      const back = decodeTrack(encodeTrack(r.track));
      if (!back || back.frames !== r.track.frames) throw new Error("track roundtrip");
    }
  }
  const exp = (N * 2) / sides;
  const worst = Math.max(...counts.slice(1).map((c) => Math.abs(c - exp) / exp));
  console.log(`d${sides}: avg frames ${(frames / N).toFixed(0)}, max msg ${maxLen}B, min/max ${Math.min(...counts.slice(1))}/${Math.max(...counts.slice(1))}, worst dev ${(worst * 100).toFixed(0)}%, ${Date.now() - t0}ms`);
}
