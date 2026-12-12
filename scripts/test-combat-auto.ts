import { outcome } from "../src/outcome";
import { crisisScore, guardActive, isDown, rest, surrender, wakeUp, withGuard, opposedBonus } from "../src/rules";
import type { Character } from "../src/types";

const fail = (m: string): never => {
  console.error("FAIL:", m);
  process.exit(1);
};
const eq = (a: unknown, b: unknown, l: string) => a !== b && fail(`${l}: expected ${String(b)}, got ${String(a)}`);

eq(outcome([{ side: "pc", down: false }, { side: "npc", down: true }, { side: "npc", down: true }]), "win", "all foes down");
eq(outcome([{ side: "pc", down: true }, { side: "pc", down: true }, { side: "npc", down: false }]), "loss", "all heroes down");
eq(outcome([{ side: "pc", down: true }, { side: "pc", down: false }, { side: "npc", down: false }]), undefined, "ongoing");
eq(outcome([{ side: "pc", down: false }]), undefined, "no foes yet is not a win");
eq(outcome([{ side: "npc", down: true }]), undefined, "no heroes is not a loss");

const c = {
  hp: { current: 0, max: 40 }, mp: { current: 3, max: 25 },
  statuses: { slow: true, dazed: false, weak: true, shaken: false, enraged: true, poisoned: true, dexUp: true, insUp: false, migUp: false, wlpUp: false },
} as unknown as Character;
eq(isDown(c), true, "0 HP is down");
rest(c);
eq(c.hp.current, 40, "hp restored");
eq(c.mp.current, 25, "mp restored");
eq(Object.values(c.statuses).some(Boolean), false, "statuses cleared");
eq(isDown(c), false, "up after rest");

// Surrender: only at 0 HP, once, +2 FP; wake-up restores the Crisis score at the next scene.
const h = { fabulaPoints: 1, hp: { current: 0, max: 45 }, mp: { current: 0, max: 10 }, statuses: {} } as unknown as Character;
eq(crisisScore(h), 22, "crisis score rounds down");
eq(surrender(h), true, "surrender at 0 HP");
eq(h.fabulaPoints, 3, "+2 Fabula Points");
eq(surrender(h), false, "cannot surrender twice");
eq(h.hp.current, 0, "still down until the next scene");
eq(wakeUp(h), true, "wakes up");
eq(h.hp.current, 22, "HP = Crisis score");
eq(h.surrendered, undefined, "flag cleared");
eq(wakeUp(h), false, "nothing to wake");
const up = { fabulaPoints: 0, hp: { current: 5, max: 40 }, statuses: {} } as unknown as Character;
eq(surrender(up), false, "cannot surrender while standing");
eq(up.fabulaPoints, 0, "no FP when standing");

// Guard: Resistance cancels Vulnerability, Immunity/Absorption win, and it lasts until the next turn starts.
eq(withGuard("none"), "resist", "guard gives resistance");
eq(withGuard("vuln"), "none", "resistance cancels vulnerability");
eq(withGuard("resist"), "resist", "already resistant");
eq(withGuard("immune"), "immune", "immunity supersedes");
eq(withGuard("absorb"), "absorb", "absorption supersedes");
const g = { guard: { round: 2 } } as unknown as Character;
eq(guardActive(g, 2), true, "same round");
eq(guardActive(g, 3), true, "next round before its turn");
eq(guardActive({ ...g, turn: { round: 3, at: 1 } } as unknown as Character, 3), false, "ends once it takes its turn");
eq(guardActive(g, 4), false, "expired");
eq(guardActive({} as Character, 1), false, "no guard");
eq(guardActive(g, 0), false, "outside a conflict (round 0) Guard never counts");
eq(opposedBonus(g, 2), 2, "guard gives +2 to opposed checks");
eq(opposedBonus(g, 4), 0, "no bonus after guard ends");
eq(opposedBonus({} as Character, 1), 0, "no bonus without guard");
console.log("combat automation tests passed");
