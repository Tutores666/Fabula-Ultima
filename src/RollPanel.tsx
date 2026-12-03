import { useEffect, useRef, useState } from "react";
import OBR from "@owlbear-rodeo/sdk";
import { ATTR_LABEL, ATTR_ORDER, type AttrKey, type Character, type DieSize } from "./types";
import { effectiveSizes, runCheck, runCheckWithValues, type CheckResult } from "./rules";
import { makeEntry, pushRoll, type RollEntry } from "./rolls";
import { RollCard } from "./RollLog";
import { sendRoll } from "./broadcast";
import { ATTR_COLOR, REVEAL_MS } from "./dice/constants";
import { simulatePhysicsRoll } from "./dice/physicsSimulation";
import { overlayEnabled } from "./settings";
import type { PlayerInfo } from "./storage";

interface Props {
  c: Character;
  player: PlayerInfo;
}

const toInt = (s: string, fallback: number): number => {
  const n = Number(s);
  return Number.isFinite(n) ? Math.trunc(n) : fallback;
};

export default function RollPanel({ c, player }: Props) {
  const [a1, setA1] = useState<AttrKey>("dex");
  const [a2, setA2] = useState<AttrKey>("ins");
  const [mod, setMod] = useState("0");
  const [dl, setDl] = useState("");
  const [useStatus, setUseStatus] = useState(true);
  const [last, setLast] = useState<RollEntry>();
  const [busy, setBusy] = useState(false);
  const timer = useRef<number>();
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const sizes: Record<AttrKey, DieSize> = useStatus
    ? effectiveSizes(c.attributes, c.statuses)
    : c.attributes;
  const anyStatus = ATTR_ORDER.some((k) => sizes[k] !== c.attributes[k]);

  const dlValue = dl.trim() === "" ? undefined : toInt(dl, 0);

  const roll = async (opts: {
    label: string;
    attrs: [AttrKey, AttrKey];
    modifier: number;
    damageBase?: number;
  }) => {
    if (busy) return;
    setBusy(true);
    const input = {
      attrs: opts.attrs,
      sizes: [sizes[opts.attrs[0]], sizes[opts.attrs[1]]] as [DieSize, DieSize],
      modifier: opts.modifier,
      dl: dlValue,
      damageBase: opts.damageBase,
    };

    let result: CheckResult;
    let rollMode: "physics" | "fallback" = "physics";
    let physicsQuaternions: [number, number, number, number][] | undefined;
    let physicsPositions: [number, number, number][] | undefined;
    let physicsFrames: import("./dice/physicsSimulation").PhysicsFrame[] | undefined;
    let physicsDurationMs: number | undefined;
    try {
      const physical = await simulatePhysicsRoll([
        { sides: input.sizes[0], color: ATTR_COLOR[opts.attrs[0]] },
        { sides: input.sizes[1], color: ATTR_COLOR[opts.attrs[1]] },
      ]);
      result = runCheckWithValues(input, [
        physical.dice[0].value,
        physical.dice[1].value,
      ]);
      physicsQuaternions = physical.dice.map((die) => die.quaternion);
      physicsPositions = physical.dice.map((die) => die.position);
      physicsFrames = physical.frames;
      physicsDurationMs = physical.durationMs;
    } catch {
      // Never silently disguise a conventional random roll as a physics roll.
      rollMode = "fallback";
      result = runCheck(input);
      OBR.notification.show(
        "เต๋าฟิสิกส์ไม่สามารถหยุดได้ จึงใช้การสุ่มมาตรฐานแทน",
        "WARNING"
      ).catch(() => undefined);
    }

    const entry = {
      ...makeEntry(result, {
        who: player.name,
        whoId: player.id,
        char: c.name,
        label: opts.label,
      }),
      rollMode,
      physicsQuaternions,
      physicsPositions,
      physicsFrames,
      physicsDurationMs,
    };
    // Everyone (including this client) plays the dice, then the result shows.
    sendRoll(entry).catch(() => undefined);
    try {
      await pushRoll(entry);
    } catch {
      await OBR.notification.show("ส่งผลทอยให้คนอื่นไม่สำเร็จ (ผลยังแสดงในหน้านี้)", "WARNING");
    }
    window.clearTimeout(timer.current);
    const revealDelay = overlayEnabled()
      ? (physicsDurationMs ?? REVEAL_MS - 300) + 300
      : 0;
    timer.current = window.setTimeout(() => {
      setLast(entry);
      setBusy(false);
    }, revealDelay);
  };

  const weapons = c.gear.filter((g) => g.kind === "weapon");
  const equipped = weapons.filter((w) => w.equipped);
  const shown = equipped.length > 0 ? equipped : weapons.slice(0, 3);

  return (
    <div className="stack">
      <div className="card">
        <h3>เช็กทั่วไป</h3>
        <div className="row two">
          <label className="field">
            เต๋าลูกที่ 1
            <select value={a1} onChange={(e) => setA1(e.target.value as AttrKey)}>
              {ATTR_ORDER.map((k) => (
                <option key={k} value={k}>
                  {ATTR_LABEL[k]} (d{sizes[k]})
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            เต๋าลูกที่ 2
            <select value={a2} onChange={(e) => setA2(e.target.value as AttrKey)}>
              {ATTR_ORDER.map((k) => (
                <option key={k} value={k}>
                  {ATTR_LABEL[k]} (d{sizes[k]})
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="row two">
          <label className="field">
            โบนัส/โทษ
            <input
              className="text-input"
              inputMode="numeric"
              value={mod}
              onChange={(e) => setMod(e.target.value)}
            />
          </label>
          <label className="field">
            DL (ไม่ใส่ก็ได้)
            <input
              className="text-input"
              inputMode="numeric"
              placeholder="เช่น 10"
              value={dl}
              onChange={(e) => setDl(e.target.value)}
            />
          </label>
        </div>
        <label className="check">
          <input type="checkbox" checked={useStatus} onChange={() => setUseStatus(!useStatus)} />
          <span>ใช้ผลของสถานะกับขนาดเต๋า</span>
        </label>
        {useStatus && anyStatus && (
          <p className="muted small">
            ขนาดเต๋าถูกปรับตามสถานะที่เปิดอยู่ ปิดตัวเลือกนี้ถ้าโต๊ะของคุณคิดต่างออกไป
          </p>
        )}
        <button
          className="primary"
          disabled={busy}
          onClick={() =>
            roll({ label: "Check", attrs: [a1, a2], modifier: toInt(mod, 0) })
          }
        >
          ทอย {ATTR_LABEL[a1]} + {ATTR_LABEL[a2]}
        </button>
      </div>

      {shown.length > 0 && (
        <div>
          <h3>โจมตี (Accuracy + ดาเมจ)</h3>
          <ul className="plain stack tight">
            {shown.map((w) => {
              const attrs: [AttrKey, AttrKey] | undefined =
                w.att1 && w.att2 ? [w.att1, w.att2] : undefined;
              return (
                <li key={w.name}>
                  <button
                    className="wide"
                    disabled={busy || !attrs}
                    onClick={() =>
                      attrs &&
                      roll({
                        label: `โจมตี: ${w.name}`,
                        attrs,
                        modifier: (w.prec ?? 0) + toInt(mod, 0),
                        damageBase: w.damage ?? 0,
                      })
                    }
                  >
                    <strong>{w.name}</strong>
                    <span className="muted small">
                      {attrs ? `${ATTR_LABEL[attrs[0]]} + ${ATTR_LABEL[attrs[1]]}` : "ไม่มีข้อมูล attribute"}
                      {w.prec ? ` ${w.prec > 0 ? "+" : ""}${w.prec}` : ""} · HR + {w.damage ?? 0}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          <p className="muted small">
            ดาเมจที่แสดงคือ HR + ดาเมจพื้นฐานของอาวุธเท่านั้น ยังไม่รวมโบนัสจากสกิล และยังไม่หักค่า DEF/MDEF ของเป้าหมาย
          </p>
        </div>
      )}

      {last && (
        <div>
          <h3>ผลล่าสุด</h3>
          <RollCard e={last} />
        </div>
      )}
    </div>
  );
}
