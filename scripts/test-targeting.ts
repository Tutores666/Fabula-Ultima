import { computeOutcome, maxTargets } from "../src/targeting";
import type { Character } from "../src/types";

const eq = (a: unknown, b: unknown, l: string) => {
  if (a !== b) {
    console.error(`FAIL ${l}: expected ${String(b)}, got ${String(a)}`);
    process.exit(1);
  }
};
eq(maxTargets("One creature · Instant"), 1, "one");
eq(maxTargets("Up to three creatures"), 3, "up to three");
eq(maxTargets("Up to 2 creatures · Scene"), 2, "up to 2");
eq(maxTargets("One or two creatures"), 2, "one or two");
eq(maxTargets("Self"), 1, "self");
eq(maxTargets(undefined), 1, "undef");
eq(maxTargets("All enemies"), 8, "all");
eq(maxTargets("Two creatures"), 2, "two");

const mk = (over: Partial<Character> = {}): Character =>
  ({
    name: "T", attributes: { dex: 8, ins: 8, mig: 8, wlp: 8 }, statuses: {}, gear: [],
    hp: { current: 30, max: 40 }, mp: { current: 0, max: 0 }, ip: { current: 0, max: 0 },
    ...over,
  }) as unknown as Character;
const ok = { magic: false, dtype: "fire", ignores: false };
const t = mk(); // unarmored DEF 8, MDEF 8
eq(computeOutcome({ crit: false, fumble: false, total: 8, dmg: 10 }, "a", t, ok).delta, 10, "hit on =");
eq(computeOutcome({ crit: false, fumble: false, total: 7, dmg: 10 }, "a", t, ok).hit, false, "miss");
eq(computeOutcome({ crit: true, fumble: false, total: 2, dmg: 10 }, "a", t, ok).hit, true, "crit hits");
eq(computeOutcome({ crit: false, fumble: true, total: 99, dmg: 10 }, "a", t, ok).hit, false, "fumble misses");
const aff = (code: "vu" | "rs" | "im" | "ab") => mk({ affinities: { fire: code } });
eq(computeOutcome({ crit: false, fumble: false, total: 20, dmg: 11 }, "a", aff("rs"), ok).delta, 5, "resist");
eq(computeOutcome({ crit: false, fumble: false, total: 20, dmg: 11 }, "a", aff("rs"), { ...ok, ignores: true }).delta, 11, "ignores resist");
eq(computeOutcome({ crit: false, fumble: false, total: 20, dmg: 11 }, "a", aff("vu"), ok).delta, 22, "vuln");
eq(computeOutcome({ crit: false, fumble: false, total: 20, dmg: 11 }, "a", aff("im"), ok).delta, 0, "immune");
eq(computeOutcome({ crit: false, fumble: false, total: 20, dmg: 11 }, "a", aff("ab"), ok).delta, -11, "absorb");
const m = computeOutcome({ crit: false, fumble: false, total: 8, dmg: 5 }, "a", mk({ attributes: { dex: 6, ins: 10, mig: 8, wlp: 8 } } as never), { ...ok, magic: true });
eq(m.def, 10, "mdef uses ins"); eq(m.hit, false, "mdef miss");
console.log("OK targeting");
