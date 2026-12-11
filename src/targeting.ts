import type { Character, StatusKey } from "./types";

/** A status change the player confirms per target (the rules text made it conditional). */
export interface ManualFx {
  status: StatusKey;
  add: boolean;
}
import { affinityOf, defenseOf } from "./rules";

const WORDS: Record<string, number> = {
  one: 1, a: 1, an: 1, single: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8,
};
const MAX_CAP = 8;
const num = (w: string | undefined): number | undefined =>
  w === undefined ? undefined : /^\d+$/.test(w) ? Number(w) : WORDS[w.toLowerCase()];

/**
 * How many targets an action may pick, read from its target text ("One creature", "Up to three creatures",
 * "One or two creatures", "All enemies"...). Anything unclear counts as one target.
 */
export function maxTargets(note?: string): number {
  const t = (note ?? "").toLowerCase().split("·")[0] ?? "";
  if (/\b(all|each|every|any number)\b/.test(t)) return MAX_CAP;
  const upTo = num(t.match(/up to\s+(\w+)/)?.[1]);
  if (upTo) return Math.min(MAX_CAP, upTo);
  const orN = num(t.match(/\b\w+\s+or\s+(\w+)\s+(?:creature|target|enem|ally|allies|person|opponent)/)?.[1]);
  if (orN) return Math.min(MAX_CAP, orN);
  const n = num(t.match(/\b(\w+)\s+(?:creature|target|enem|ally|allies|person|opponent)/)?.[1]);
  return n ? Math.min(MAX_CAP, n) : 1;
}

export interface HitInput {
  crit: boolean;
  fumble: boolean;
  total: number;
  dmg?: number;
}
export interface Outcome {
  id: string;
  name: string;
  defLabel: "DEF" | "MDEF";
  def: number;
  hit: boolean;
  /** Affinity code that changed the damage, if any. */
  aff?: "vu" | "rs" | "im" | "ab";
  /** Damage before affinity. */
  dmg: number;
  /** HP change as a loss: positive hurts, negative heals (absorption). */
  delta: number;
  hpBefore: number;
  hpAfter: number;
  failed?: boolean;
  /** Statuses this result newly gave the target (taken back if a re-roll turns the hit into a miss). */
  added?: StatusKey[];
  manual?: ManualFx[];
}

/**
 * One check is compared with every target's own Defense (Magic Defense for spells). A fumble always misses
 * and a critical always hits. Resistance halves the damage (rounded down), vulnerability doubles it, immunity
 * ignores it and absorption heals the same amount. Spells that ignore Resistances deal full damage.
 */
export function computeOutcome(
  e: HitInput,
  id: string,
  c: Character,
  o: { magic: boolean; dtype?: string; ignores: boolean }
): Outcome {
  const d = defenseOf(c);
  const def = o.magic ? d.mdef : d.def;
  const hit = !e.fumble && (e.crit || e.total >= def);
  const dmg = Math.max(0, e.dmg ?? 0);
  const code = affinityOf(c, o.dtype);
  let delta = 0;
  let aff: Outcome["aff"];
  if (hit && dmg > 0) {
    if (code === "vu") (delta = dmg * 2), (aff = code);
    else if (code === "rs" && !o.ignores) (delta = Math.floor(dmg / 2)), (aff = code);
    else if (code === "im") (delta = 0), (aff = code);
    else if (code === "ab") (delta = -dmg), (aff = code);
    else delta = dmg;
  }
  return {
    id, name: c.name, defLabel: o.magic ? "MDEF" : "DEF", def, hit, aff, dmg, delta,
    hpBefore: c.hp.current, hpAfter: c.hp.current,
  };
}
