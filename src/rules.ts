import type { AttrKey, DieSize, StatusKey } from "./types";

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

/**
 * Calculate Fabula Ultima check rules from already-resolved die values.
 * This is shared by physics outcomes and the existing secure RNG roller.
 */
export function runCheckWithValues(
  input: CheckInput,
  values: [number, number]
): CheckResult {
  const [a, b] = input.attrs;
  const [sa, sb] = input.sizes;
  const [firstValue, secondValue] = values;
  if (
    !Number.isInteger(firstValue) || firstValue < 1 || firstValue > sa ||
    !Number.isInteger(secondValue) || secondValue < 1 || secondValue > sb
  ) {
    throw new RangeError("Die result is outside its die's valid range");
  }
  const first: DieResult = { attr: a, sides: sa, value: firstValue };
  const second: DieResult = { attr: b, sides: sb, value: secondValue };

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

export function runCheck(input: CheckInput, rng: Rng = secureRng): CheckResult {
  const [sa, sb] = input.sizes;
  return runCheckWithValues(input, [rng(sa), rng(sb)]);
}
