import OBR from "@owlbear-rodeo/sdk";
import type { AttrKey, DieSize } from "./types";
import type { CheckResult } from "./rules";
import type { PhysicsFrame } from "./dice/physicsSimulation";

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
  /** Whether the values came from rigid-body physics or the explicit fallback. */
  rollMode?: "physics" | "fallback";
  /** Final rigid-body orientation, retained for the shared 3D presentation. */
  physicsQuaternions?: [number, number, number, number][];
  physicsPositions?: [number, number, number][];
  /** Transient authoritative frames; omitted from persistent player metadata. */
  physicsFrames?: PhysicsFrame[];
  physicsDurationMs?: number;
}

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
  const { physicsFrames: _frames, physicsDurationMs: _duration, ...storedEntry } = entry;
  await OBR.player.setMetadata({
    [ROLL_KEY]: [storedEntry, ...previous].slice(0, MAX_ROLLS_PER_PLAYER),
  });
}

import { isRollEntry } from "./rollFormat";
export { describeDice, outcomeOf, summarize, isRollEntry } from "./rollFormat";
