import OBR from "@owlbear-rodeo/sdk";
import { ATTR_LABEL, type AttrKey, type DieSize } from "./types";
import type { CheckResult } from "./rules";

/**
 * Rolls are stored in each player's own metadata (small, newest first) and
 * read back by everyone through the party list. This avoids depending on who
 * may write room metadata, and keeps recent rolls even when the extension
 * popover was closed while someone rolled.
 */
export const ROLL_KEY = "com.fabula-ultima.unofficial/rolls";
export const MAX_ROLLS_PER_PLAYER = 10;

export interface RollEntry {
  id: string;
  /** Timestamp in ms. */
  t: number;
  who: string;
  whoId: string;
  /** Character name. */
  char: string;
  /** What was rolled, e.g. "Accuracy: Iron Knuckle" or "Check". */
  label: string;
  a: [AttrKey, AttrKey];
  s: [DieSize, DieSize];
  d: [number, number];
  mod: number;
  total: number;
  hr: number;
  crit: boolean;
  fumble: boolean;
  dl?: number;
  ok?: boolean;
  dmg?: number;
}

export const isRollEntry = (v: unknown): v is RollEntry =>
  typeof v === "object" &&
  v !== null &&
  typeof (v as RollEntry).id === "string" &&
  typeof (v as RollEntry).t === "number" &&
  Array.isArray((v as RollEntry).d);

export const readRolls = (metadata: Record<string, unknown> | undefined): RollEntry[] => {
  const raw = metadata?.[ROLL_KEY];
  return Array.isArray(raw) ? raw.filter(isRollEntry) : [];
};

export function makeEntry(
  result: CheckResult,
  info: { who: string; whoId: string; char: string; label: string }
): RollEntry {
  return {
    id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    t: Date.now(),
    ...info,
    a: [result.dice[0].attr, result.dice[1].attr],
    s: [result.dice[0].sides, result.dice[1].sides],
    d: [result.dice[0].value, result.dice[1].value],
    mod: result.modifier,
    total: result.total,
    hr: result.hr,
    crit: result.critical,
    fumble: result.fumble,
    dl: result.dl,
    ok: result.success,
    dmg: result.damage,
  };
}

export async function pushRoll(entry: RollEntry): Promise<void> {
  const meta = await OBR.player.getMetadata();
  const previous = readRolls(meta);
  await OBR.player.setMetadata({
    [ROLL_KEY]: [entry, ...previous].slice(0, MAX_ROLLS_PER_PLAYER),
  });
}

export const describeDice = (e: RollEntry): string =>
  `【${ATTR_LABEL[e.a[0]]} + ${ATTR_LABEL[e.a[1]]}】 d${e.s[0]}+d${e.s[1]}: ${e.d[0]} + ${e.d[1]}` +
  (e.mod ? ` ${e.mod > 0 ? "+" : "−"} ${Math.abs(e.mod)}` : "");

export const outcomeOf = (e: RollEntry): string => {
  if (e.fumble) return "Fumble";
  if (e.crit) return "Critical!";
  if (e.ok === true) return "สำเร็จ";
  if (e.ok === false) return "ล้มเหลว";
  return "";
};

/** One-line summary used for toast notifications. */
export const summarize = (e: RollEntry): string => {
  const parts = [`${e.char} · ${e.label}: ${e.total}`, `(${e.d[0]}+${e.d[1]}${e.mod ? (e.mod > 0 ? `+${e.mod}` : e.mod) : ""})`];
  if (e.dl !== undefined) parts.push(`DL ${e.dl}`);
  const outcome = outcomeOf(e);
  if (outcome) parts.push(outcome);
  if (e.dmg !== undefined) parts.push(`ดาเมจ ${e.dmg}`);
  return parts.join(" ");
};
