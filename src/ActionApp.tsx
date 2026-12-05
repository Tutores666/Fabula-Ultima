import { useEffect, useMemo, useRef, useState } from "react";
import OBR from "@owlbear-rodeo/sdk";
import { ATTR_LABEL, ATTR_ORDER, type Ability, type AttrKey, type Character, type DieSize } from "./types";
import { useCharacters, useObrReady, usePlayer, useSceneReady } from "./hooks";
import { canEdit, updateCharacter } from "./storage";
import { effectiveSizes, runCheck, type CheckResult } from "./rules";
import { makeEntry, pushRoll, type RollEntry } from "./rolls";
import { sendRoll } from "./broadcast";
import { throwDice } from "./dice/physics";
import { encodeTrack } from "./dice/track";
import { REVEAL_MS } from "./dice/constants";
import { overlayEnabled } from "./settings";
import { RollCard } from "./RollLog";
import { ACTION_POPOVER_ID } from "./actionMenu";

type Menu = "root" | "attack" | "skill" | "check";
type Cmd = { key: string; label: string; sub?: string; cost?: [string, string][]; off?: string; run: () => void };

const itemId = new URLSearchParams(window.location.search).get("item") ?? "";
const close = () => OBR.popover.close(ACTION_POPOVER_ID).catch(() => undefined);

function Gauge({ kind, label, cur, max }: { kind: "hp" | "mp" | "ip"; label: string; cur: number; max: number }) {
  const pct = max > 0 ? Math.min(100, Math.round((cur / max) * 100)) : 0;
  return (
    <div className={`resource ${kind}`}>
      <div className="resource-top">
        <span className="resource-label">{label}</span>
        <span className="resource-values">
          {cur}/{max}
        </span>
      </div>
      <span className="bar" aria-hidden>
        <span className="bar-fill" style={{ width: `${pct}%` }} />
      </span>
    </div>
  );
}

export default function ActionApp() {
  const ready = useObrReady();
  const sceneReady = useSceneReady(ready);
  const { player } = usePlayer(ready);
  const tokens = useCharacters(ready && sceneReady);
  const token = tokens.find((t) => t.id === itemId);
  const [menu, setMenu] = useState<Menu>("root");
  const [a1, setA1] = useState<AttrKey>("dex");
  const [a2, setA2] = useState<AttrKey>("ins");
  const [mod, setMod] = useState("0");
  const [last, setLast] = useState<RollEntry>();
  const [busy, setBusy] = useState(false);
  const timer = useRef<number>();
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  // Up/Down move the cursor between commands, Esc goes back (or closes).
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") return menu === "root" ? void close() : setMenu("root");
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    const btns = Array.from(list.current?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)") ?? []);
    if (btns.length === 0) return;
    e.preventDefault();
    const at = btns.indexOf(document.activeElement as HTMLButtonElement);
    const next = e.key === "ArrowDown" ? (at + 1) % btns.length : (at - 1 + btns.length) % btns.length;
    btns[next]?.focus();
  };

  const c: Character | undefined = token?.character;
  const editable = !!(c && player && canEdit(c, player));
  const sizes = useMemo(() => (c ? effectiveSizes(c.attributes, c.statuses) : undefined), [c]);

  if (!ready || !player) return <main className="app action"><p className="muted">กำลังเชื่อมต่อ…</p></main>;
  if (!c || !sizes) return <main className="app action"><p className="muted">ไม่พบตัวละครบนโทเค็นนี้</p></main>;

  const toInt = (s: string) => (Number.isFinite(Number(s)) ? Math.trunc(Number(s)) : 0);

  const roll = async (label: string, attrs: [AttrKey, AttrKey], modifier: number, damageBase?: number) => {
    if (busy || !editable) return;
    setBusy(true);
    const dieSizes: [DieSize, DieSize] = [sizes[attrs[0]], sizes[attrs[1]]];
    const thrown = throwDice(dieSizes);
    const queue = [...thrown.values];
    const result: CheckResult = runCheck({ attrs, sizes: dieSizes, modifier, damageBase }, () => queue.shift() ?? 1);
    const entry = makeEntry(result, { who: player.name, whoId: player.id, char: c.name, label });
    sendRoll(entry, encodeTrack(thrown.track)).catch(() => undefined);
    try {
      await pushRoll(entry);
    } catch {
      await OBR.notification.show("ส่งผลทอยให้คนอื่นไม่สำเร็จ", "WARNING");
    }
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      setLast(entry);
      setBusy(false);
    }, overlayEnabled() ? REVEAL_MS : 0);
  };

  const lack = (a: Ability) =>
    c.mp.current < a.mp ? `MP ไม่พอ (ต้อง ${a.mp})` : c.ip.current < a.ip ? `IP ไม่พอ (ต้อง ${a.ip})` : "";

  const useAbility = (a: Ability) => {
    if (!editable || lack(a)) return;
    updateCharacter(itemId, (n) => {
      n.mp.current = Math.max(0, n.mp.current - a.mp);
      n.ip.current = Math.max(0, n.ip.current - a.ip);
    }).catch(() => undefined);
    const cost = [a.mp ? `MP -${a.mp}` : "", a.ip ? `IP -${a.ip}` : ""].filter(Boolean).join(" · ");
    OBR.notification.show(`${c.name} ใช้ ${a.name}${cost ? ` (${cost})` : ""}`, "DEFAULT").catch(() => undefined);
    close();
  };

  const weapons = c.gear.filter((g) => g.kind === "weapon");
  const equipped = weapons.filter((w) => w.equipped);
  const shown = equipped.length > 0 ? equipped : weapons.slice(0, 3);

  let title = "คำสั่ง";
  let cmds: Cmd[] = [];
  if (menu === "root") {
    cmds = [
      { key: "attack", label: "โจมตี", sub: `${shown.length} อาวุธ`, run: () => setMenu("attack") },
      { key: "skill", label: "สกิล / สเปล", sub: `${(c.abilities ?? []).length} รายการ`, run: () => setMenu("skill") },
      { key: "check", label: "เช็ก", sub: "เลือก attribute", run: () => setMenu("check") },
    ];
  } else if (menu === "attack") {
    title = "โจมตี";
    cmds = shown.map((w) => {
      const attrs: [AttrKey, AttrKey] | undefined = w.att1 && w.att2 ? [w.att1, w.att2] : undefined;
      return {
        key: w.name,
        label: w.name,
        sub: attrs ? `${ATTR_LABEL[attrs[0]]}+${ATTR_LABEL[attrs[1]]} · HR+${w.damage ?? 0}` : "ไม่มีข้อมูล attribute",
        off: attrs ? "" : "x",
        run: () => attrs && roll(`โจมตี: ${w.name}`, attrs, w.prec ?? 0, w.damage ?? 0),
      };
    });
  } else if (menu === "skill") {
    title = "สกิล / สเปล";
    cmds = (c.abilities ?? []).map((a) => ({
      key: a.id,
      label: a.name,
      sub: a.note,
      off: lack(a),
      cost: [
        ...(a.mp > 0 ? ([["mp", `MP ${a.mp}`]] as [string, string][]) : []),
        ...(a.ip > 0 ? ([["ip", `IP ${a.ip}`]] as [string, string][]) : []),
        ...(a.mp === 0 && a.ip === 0 ? ([["free", "ฟรี"]] as [string, string][]) : []),
      ],
      run: () => useAbility(a),
    }));
  } else {
    title = "เช็ก";
  }

  return (
    <main className="app action" onKeyDown={onKey}>
      <header className="action-head">
        <strong>{c.name}</strong>
        <span className="muted small">Lv {c.level} · FP {c.fabulaPoints}</span>
      </header>
      <div className="action-gauges">
        <Gauge kind="hp" label="HP" cur={c.hp.current} max={c.hp.max} />
        <Gauge kind="mp" label="MP" cur={c.mp.current} max={c.mp.max} />
        <Gauge kind="ip" label="IP" cur={c.ip.current} max={c.ip.max} />
      </div>

      {!editable && <p className="muted small">ตัวละครนี้ไม่ใช่ของคุณ ใช้คำสั่งไม่ได้</p>}

      <h3>{title}</h3>
      {menu === "check" ? (
        <div className="card">
          <div className="row two">
            {([a1, a2] as AttrKey[]).map((v, i) => (
              <select
                key={i}
                value={v}
                aria-label={`เต๋าลูกที่ ${i + 1}`}
                onChange={(e) => (i === 0 ? setA1 : setA2)(e.target.value as AttrKey)}
              >
                {ATTR_ORDER.map((k) => (
                  <option key={k} value={k}>
                    {ATTR_LABEL[k]} (d{sizes[k]})
                  </option>
                ))}
              </select>
            ))}
          </div>
          <label className="field">
            โบนัส/โทษ
            <input className="text-input" inputMode="numeric" value={mod} onChange={(e) => setMod(e.target.value)} />
          </label>
          <button className="primary" disabled={busy || !editable} onClick={() => roll("Check", [a1, a2], toInt(mod))}>
            ทอย {ATTR_LABEL[a1]} + {ATTR_LABEL[a2]}
          </button>
        </div>
      ) : cmds.length === 0 ? (
        <p className="muted small">
          {menu === "attack" ? "ยังไม่มีอาวุธ" : "ยังไม่มีคำสั่ง เพิ่มได้ที่แท็บสกิลในชีท"}
        </p>
      ) : (
        <ul className="plain command-list" ref={list}>
          {cmds.map((m) => (
            <li key={m.key} className={`command${m.off || busy || !editable ? " off" : ""}`}>
              <div className="command-row">
                <button
                  className="command-main"
                  disabled={busy || !editable || !!m.off}
                  title={m.off && m.off !== "x" ? m.off : undefined}
                  onClick={m.run}
                  autoFocus={m === cmds[0]}
                >
                  <span className="command-name">{m.label}</span>
                  {m.sub && <span className="muted small">{m.sub}</span>}
                </button>
                {m.cost && (
                  <span className="costs">
                    {m.cost.map(([k, t]) => (
                      <span key={k} className={`gem ${k}`}>
                        {t}
                      </span>
                    ))}
                  </span>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      {menu !== "root" && (
        <button className="link back" onClick={() => setMenu("root")}>
          ◀ ย้อนกลับ
        </button>
      )}
      {last && (
        <div>
          <h3>ผลล่าสุด</h3>
          <RollCard e={last} />
        </div>
      )}
    </main>
  );
}
