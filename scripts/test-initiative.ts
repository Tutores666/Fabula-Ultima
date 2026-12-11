import { bondTowards, initiativeDl, rollInitiative } from "../src/initiative";
import type { Character } from "../src/types";
import type { Rng } from "../src/rules";

const fail = (m: string): never => {
  console.error("FAIL:", m);
  process.exit(1);
};
const eq = (a: unknown, b: unknown, l: string) => {
  if (a !== b) fail(`${l}: expected ${String(b)}, got ${String(a)}`);
};
const scripted = (...v: number[]): Rng => () => v.shift() ?? fail("rng ran out");

const pc = (name: string, bonds: Character["bonds"] = []): Character => ({
  v: 1, name, level: 5, identity: "", theme: "", origin: "", pronouns: "", zenit: 0, fabulaPoints: 3,
  attributes: { dex: 8, ins: 8, mig: 8, wlp: 8 },
  hp: { current: 10, max: 10 }, mp: { current: 10, max: 10 }, ip: { current: 6, max: 6 },
  statuses: { slow: false, dazed: false, weak: false, shaken: false, enraged: false, poisoned: false, dexUp: false, insUp: false, migUp: false, wlpUp: false },
  classes: [], gear: [], bonds, notes: "", ownerId: "", ownerName: "", importedAt: 0,
});
const npc = (init: number): Character => ({
  ...pc("Golem"),
  npc: { rank: "soldier", species: "", def: 10, mdef: 10, init, magic: 0 },
});

eq(initiativeDl([npc(4), npc(9), npc(-1)]), 9, "dl = highest adversary init");

const ricard = pc("Ricard", [{ name: "Silida", feelings: "Loyalty, Affection" }]);
const silida = pc("Silida");
eq(bondTowards(ricard, silida), 2, "bond strength");
eq(bondTowards(silida, ricard), 0, "no bond");

// Rulebook example: supporter succeeds with a bond of strength 2 -> leader gets +3 total (+1 success, +2 bond).
{
  const r = rollInitiative(silida, [ricard], [npc(9)], scripted(5, 6, 3, 3)); // Ricard 11 >= 10; Silida 6 + 3 = 9
  eq(r.bonus, 3, "group bonus");
  eq(r.rolls[0].total, 9, "leader total");
  eq(r.ok, true, "9 >= 9 seizes initiative");
}
// Supporter failing grants nothing; leader below DL loses initiative.
{
  const r = rollInitiative(silida, [ricard], [npc(9)], scripted(2, 3, 3, 3));
  eq(r.bonus, 0, "no bonus on failed support");
  eq(r.ok, false, "6 < 9");
}
// Supporter fumble is a failure, leader critical always succeeds.
{
  const r = rollInitiative(silida, [ricard], [npc(20)], scripted(1, 1, 6, 6));
  eq(r.rolls[1].ok, false, "fumble support fails");
  eq(r.rolls[0].crit, true, "leader crit");
  eq(r.ok, true, "crit always succeeds");
}
console.log("initiative tests passed");
