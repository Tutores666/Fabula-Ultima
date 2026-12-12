import type { AttrKey, Character, DieSize, StatusKey } from "./types";

/** Returns an integer in 1..sides. Injected so tests can script the dice. */
export type Rng = (sides: number) => number;

/** Unbiased dice using crypto randomness (rejection sampling). */
export const secureRng: Rng = (sides) => {
  const limit = Math.floor(0x100000000 / sides) * sides;
  const buf = new Uint32Array(1);
  let n: number;
  do {
    crypto.getRandomValues(buf);
    n = buf[0];
  } while (n >= limit);
  return (n % sides) + 1;
};

export interface DieResult {
  attr: AttrKey;
  sides: DieSize;
  value: number;
}

export interface CheckInput {
  attrs: [AttrKey, AttrKey];
  sizes: [DieSize, DieSize];
  /** Flat modifier added to the total (accuracy bonus, extra modifier). */
  modifier: number;
  /** Difficulty Level, when the table has set one. */
  dl?: number;
  /** Base damage of the weapon; when set, a damage figure is computed. */
  damageBase?: number;
}

export interface CheckResult {
  dice: [DieResult, DieResult];
  modifier: number;
  total: number;
  /** High Roll: the higher of the two dice. */
  hr: number;
  /** Both dice show the same result and it is 6 or higher. */
  critical: boolean;
  /** Both dice show 1. */
  fumble: boolean;
  dl?: number;
  /** Only set when a DL was given. A fumble always fails, a critical always succeeds. */
  success?: boolean;
  /** HR + weapon base damage, without bonuses from skills or traits. */
  damage?: number;
}

const SIZES: DieSize[] = [6, 8, 10, 12];

/** Move a die size up (+1) or down (-1) one step, staying within d6..d12. */
export function stepDie(size: DieSize, delta: number): DieSize {
  const i = SIZES.indexOf(size);
  return SIZES[Math.min(SIZES.length - 1, Math.max(0, i + delta))];
}

/** Which attributes each status lowers by one die step. */
const STATUS_DOWN: Partial<Record<StatusKey, AttrKey[]>> = {
  slow: ["dex"],
  dazed: ["ins"],
  weak: ["mig"],
  shaken: ["wlp"],
  enraged: ["dex", "ins"],
  poisoned: ["mig", "wlp"],
};

/** Which attribute each "up" status raises by one die step. */
const STATUS_UP: Partial<Record<StatusKey, AttrKey>> = {
  dexUp: "dex",
  insUp: "ins",
  migUp: "mig",
  wlpUp: "wlp",
};

/**
 * Attribute die sizes after active statuses are applied. Each status moves
 * the die one step; effects on the same attribute stack.
 */
export function effectiveSizes(
  base: Record<AttrKey, DieSize>,
  statuses: Record<StatusKey, boolean>
): Record<AttrKey, DieSize> {
  const steps: Record<AttrKey, number> = { dex: 0, ins: 0, mig: 0, wlp: 0 };
  for (const key of Object.keys(statuses) as StatusKey[]) {
    if (!statuses[key]) continue;
    for (const attr of STATUS_DOWN[key] ?? []) steps[attr] -= 1;
    const up = STATUS_UP[key];
    if (up) steps[up] += 1;
  }
  return {
    dex: stepDie(base.dex, steps.dex),
    ins: stepDie(base.ins, steps.ins),
    mig: stepDie(base.mig, steps.mig),
    wlp: stepDie(base.wlp, steps.wlp),
  };
}

export function runCheck(input: CheckInput, rng: Rng = secureRng): CheckResult {
  const [a, b] = input.attrs;
  const [sa, sb] = input.sizes;
  const first: DieResult = { attr: a, sides: sa, value: rng(sa) };
  const second: DieResult = { attr: b, sides: sb, value: rng(sb) };

  const hr = Math.max(first.value, second.value);
  const critical = first.value === second.value && first.value >= 6;
  const fumble = first.value === 1 && second.value === 1;
  const total = first.value + second.value + input.modifier;

  let success: boolean | undefined;
  if (input.dl !== undefined) {
    success = fumble ? false : critical ? true : total >= input.dl;
  }

  return {
    dice: [first, second],
    modifier: input.modifier,
    total,
    hr,
    critical,
    fumble,
    dl: input.dl,
    success,
    damage: input.damageBase !== undefined ? hr + input.damageBase : undefined,
  };
}

/**
 * Defense, Magic Defense and Initiative modifier from the equipped armor and shields (core rulebook, "Armor").
 * Unarmored: Defense = Dexterity die size, Magic Defense = Insight die size. Martial armor sets a fixed Defense;
 * other armor adds a bonus to the die size. Shields add to both. Bonuses from skills or accessories are not included.
 * Saves imported before the martial flag existed are treated as martial when the armor value is 8 or more.
 */
export function defenseOf(c: Character): { def: number; mdef: number; init: number } {
  // Imported enemies carry their final scores (importNpc.ts).
  if (c.npc) return { def: c.npc.def, mdef: c.npc.mdef, init: Math.round(c.npc.init) };
  const sizes = effectiveSizes(c.attributes, c.statuses);
  const armor = c.gear.find((g) => g.kind === "armor" && g.equipped);
  const martial = armor ? (armor.martial ?? (armor.def ?? 0) >= 8) : false;
  let def = armor ? (martial ? armor.def ?? 0 : sizes.dex + (armor.def ?? 0)) : sizes.dex;
  let mdef = sizes.ins + (armor?.mdef ?? 0);
  let init = armor?.init ?? 0;
  for (const g of c.gear) {
    if (g.kind !== "shield" || !g.equipped) continue;
    def += g.def ?? 0;
    mdef += g.mdef ?? 0;
    init += g.init ?? 0;
  }
  return { def: def + (c.mods?.def ?? 0), mdef: mdef + (c.mods?.mdef ?? 0), init: init + (c.mods?.init ?? 0) };
}

/** Affinity code (vu / rs / im / ab) of a character towards a weapon damage type, if the sheet records one. */
export function affinityOf(c: Character, damageType?: string): "vu" | "rs" | "im" | "ab" | undefined {
  if (!damageType) return undefined;
  // Fultimator calls physical "phys" and air damage "air" or "wind", depending on the file.
  const keys =
    damageType === "physical" ? ["phys", "physical"] : damageType === "air" || damageType === "wind" ? ["air", "wind"] : [damageType];
  for (const src of [c.affinities, c.npc?.affinities]) {
    for (const k of keys) {
      const v = src?.[k];
      if (v === "vu" || v === "rs" || v === "im" || v === "ab") return v;
    }
  }
  return undefined;
}

/** Bond strength = number of emotions in the bond (1-3). Feelings are free text, so count separators. */
export const bondStrength = (feelings: string): number =>
  Math.min(3, Math.max(1, feelings.split(/[,/;·&+]|\s{2,}/).filter((t) => t.trim()).length));

/** Resting (core rulebook, "The Effects of Resting"): full HP and MP, and every status effect is cleared. */
export function rest(c: Character): void {
  c.hp.current = c.hp.max;
  c.mp.current = c.mp.max;
  for (const k of Object.keys(c.statuses) as (keyof Character["statuses"])[]) c.statuses[k] = false;
  delete c.surrendered;
  delete c.guard;
}

/** Crisis score: half of maximum HP, rounded down. */
export const crisisScore = (c: Character): number => Math.floor(c.hp.max / 2);

/**
 * Surrender (core rulebook): a hero at 0 HP who gives up immediately gains 2 Fabula Points. Returns false
 * when the hero is still standing or has already surrendered.
 */
export function surrender(c: Character): boolean {
  if (c.hp.current > 0 || c.surrendered) return false;
  c.fabulaPoints += 2;
  c.surrendered = true;
  return true;
}

/** At the start of the next scene a hero who surrendered wakes up with HP equal to their Crisis score. */
export function wakeUp(c: Character): boolean {
  if (!c.surrendered) return false;
  c.hp.current = Math.min(c.hp.max, Math.max(c.hp.current, crisisScore(c)));
  delete c.surrendered;
  return true;
}

/** A hero at 0 HP is out of the conflict (they Surrender); an adversary at 0 HP is defeated. */
export const isDown = (c: Character): boolean => c.hp.current <= 0;

export type AffinityName = "none" | "resist" | "vuln" | "immune" | "absorb";

/**
 * Guard grants Resistance to every damage type. Affinities combine as in the rulebook: Resistance cancels
 * Vulnerability, while Immunity and Absorption supersede it.
 */
export function withGuard(a: AffinityName): AffinityName {
  if (a === "vuln") return "none";
  if (a === "none") return "resist";
  return a;
}

/**
 * A creature that used Guard in `guard.round` stays guarded until the start of its next turn: the rest of that
 * round, and the following round until it takes its turn (the tracker marks a turn as taken when it ends).
 */
export function guardActive(c: Character, round: number): boolean {
  if (!c.guard) return false;
  if (round === c.guard.round) return true;
  return round === c.guard.round + 1 && c.turn?.round !== round;
}

/** Guard gives +2 to Opposed Checks until the start of the next turn (core rulebook, Guard action). */
export const opposedBonus = (c: Character, round: number): number => (guardActive(c, round) ? 2 : 0);
