import type { Character } from "./types";
import { bondStrength, defenseOf, effectiveSizes, runCheck, secureRng, type Rng } from "./rules";

/** Difficulty Level of every supporting character's Check in a Group Check (core rulebook, "Group Checks"). */
export const SUPPORT_DL = 10;

export interface InitRoll {
  name: string;
  leader: boolean;
  /** Dice total plus the Initiative modifier (and, for the leader, the group bonus). */
  total: number;
  ok: boolean;
  crit?: boolean;
  fumble?: boolean;
}

/** Stored in the combat metadata so every player sees how the Initiative check went. */
export interface InitResult {
  /** Timestamp of the roll. */
  t: number;
  dl: number;
  /** Bonus the supporting characters granted to the leader: +1 each, plus the highest Bond. */
  bonus: number;
  bond: number;
  ok: boolean;
  rolls: InitRoll[];
}

/** Highest Initiative Score among the adversaries: the Difficulty Level of the leader's Check. */
export function initiativeDl(npcs: Character[]): number {
  return npcs.reduce((best, c) => Math.max(best, defenseOf(c).init), -Infinity);
}

/** Bond strength of `from` towards `to`, matched by name (0 when there is none). */
export function bondTowards(from: Character, to: Character): number {
  const target = to.name.trim().toLowerCase();
  if (!target) return 0;
  let best = 0;
  for (const b of from.bonds) {
    const n = b.name.trim().toLowerCase();
    if (n && (n === target || n.includes(target) || target.includes(n))) best = Math.max(best, bondStrength(b.feelings));
  }
  return best;
}

/** One Dexterity + Insight Check with the character's current die sizes and Initiative modifier. */
function check(c: Character, dl: number, rng: Rng, extra = 0) {
  const sizes = effectiveSizes(c.attributes, c.statuses);
  const mod = defenseOf(c).init + extra;
  return runCheck({ attrs: ["dex", "ins"], sizes: [sizes.dex, sizes.ins], modifier: mod, dl }, rng);
}

/**
 * Initiative Group Check (core rulebook, "Initiative" and "Group Checks"): each supporting hero rolls
 * DEX + INS against DL 10 and adds their Initiative modifier; every success gives the leader +1, plus the
 * single highest Bond towards the leader among the successful supporters. The leader then rolls against
 * the highest Initiative Score of the adversaries. Success means the heroes act first each round.
 */
export function rollInitiative(
  leader: Character,
  supporters: Character[],
  npcs: Character[],
  rng: Rng = secureRng
): InitResult {
  const dl = initiativeDl(npcs);
  const rolls: InitRoll[] = [];
  let bonus = 0;
  let bond = 0;

  for (const s of supporters) {
    const r = check(s, SUPPORT_DL, rng);
    // Fumbles and criticals generate no opportunities here but still count as failure / success.
    const ok = r.success === true;
    rolls.push({ name: s.name, leader: false, total: r.total, ok, crit: r.critical || undefined, fumble: r.fumble || undefined });
    if (ok) {
      bonus += 1;
      bond = Math.max(bond, bondTowards(s, leader));
    }
  }

  const r = check(leader, dl, rng, bonus + bond);
  const ok = r.success === true;
  rolls.unshift({ name: leader.name, leader: true, total: r.total, ok, crit: r.critical || undefined, fumble: r.fumble || undefined });
  return { t: Date.now(), dl, bonus: bonus + bond, bond, ok, rolls };
}
