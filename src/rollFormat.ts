import { ATTR_LABEL } from "./types";
import type { RollEntry } from "./rolls";

/** Pure text helpers shared by the sheet, the toasts and the 3D overlay. */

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
  const parts = [
    `${e.char} · ${e.label}: ${e.total}`,
    `(${e.d[0]}+${e.d[1]}${e.mod ? (e.mod > 0 ? `+${e.mod}` : e.mod) : ""})`,
  ];
  if (e.dl !== undefined) parts.push(`DL ${e.dl}`);
  const outcome = outcomeOf(e);
  if (outcome) parts.push(outcome);
  if (e.dmg !== undefined) parts.push(`ดาเมจ ${e.dmg}`);
  return parts.join(" ");
};

const SIDES = [6, 8, 10, 12];
const ATTRS = ["dex", "ins", "mig", "wlp"];
const finiteNumber = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);
const boundedText = (value: unknown, max: number): value is string =>
  typeof value === "string" && value.length <= max;

/**
 * Strict check for roll data that came from another player's client. Anything
 * that does not look exactly like a roll is ignored.
 */
export const isRollEntry = (v: unknown): v is RollEntry => {
  if (typeof v !== "object" || v === null) return false;
  const e = v as Partial<RollEntry>;
  const pair = (x: unknown, ok: (n: unknown, i: number) => boolean) =>
    Array.isArray(x) && x.length === 2 && x.every(ok);
  return (
    boundedText(e.id, 128) &&
    finiteNumber(e.t) && e.t >= 0 &&
    boundedText(e.who, 128) &&
    boundedText(e.whoId, 128) &&
    boundedText(e.char, 128) &&
    boundedText(e.label, 256) &&
    pair(e.a, (a) => ATTRS.includes(a as string)) &&
    pair(e.s, (s) => SIDES.includes(s as number)) &&
    pair(
      e.d,
      (d, i) =>
        typeof d === "number" &&
        Number.isInteger(d) &&
        d >= 1 &&
        d <= (Array.isArray(e.s) ? Number(e.s[i]) : 0)
    ) &&
    finiteNumber(e.mod) &&
    finiteNumber(e.total) &&
    finiteNumber(e.hr) &&
    typeof e.crit === "boolean" &&
    typeof e.fumble === "boolean" &&
    (e.dl === undefined || finiteNumber(e.dl)) &&
    (e.ok === undefined || typeof e.ok === "boolean") &&
    (e.dmg === undefined || finiteNumber(e.dmg)) &&
    (e.rollMode === undefined || e.rollMode === "physics" || e.rollMode === "fallback") &&
    (e.physicsQuaternions === undefined ||
      (Array.isArray(e.physicsQuaternions) &&
        e.physicsQuaternions.length === 2 &&
        e.physicsQuaternions.every((q) =>
          Array.isArray(q) &&
          q.length === 4 &&
          q.every((n) => typeof n === "number" && Number.isFinite(n)) &&
          Math.abs(Math.hypot(q[0], q[1], q[2], q[3]) - 1) < 0.02
        ))) &&
    (e.physicsDurationMs === undefined || (typeof e.physicsDurationMs === "number" && Number.isFinite(e.physicsDurationMs) && e.physicsDurationMs >= 0 && e.physicsDurationMs <= 12000)) &&
    (e.physicsFrames === undefined || (Array.isArray(e.physicsFrames) && e.physicsFrames.length <= 200 && e.physicsFrames.every((frame) => frame && Array.isArray(frame.dice) && frame.dice.length === 2 && frame.dice.every((die) => die && Array.isArray(die.position) && die.position.length === 3 && die.position.every((n) => typeof n === "number" && Number.isFinite(n) && Math.abs(n) < 100) && Array.isArray(die.quaternion) && die.quaternion.length === 4 && die.quaternion.every((n) => typeof n === "number" && Number.isFinite(n)) && Math.abs(Math.hypot(...die.quaternion) - 1) < 0.02)))) &&
    (e.physicsPositions === undefined ||
      (Array.isArray(e.physicsPositions) &&
        e.physicsPositions.length === 2 &&
        e.physicsPositions.every((p) =>
          Array.isArray(p) && p.length === 3 &&
          p.every((n) => typeof n === "number" && Number.isFinite(n) && Math.abs(n) < 100)
        )))
  );
};
