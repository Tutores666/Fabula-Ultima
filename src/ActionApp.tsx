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

type Menu = "root" | "attack" | "spell" | "skill" | "check";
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

const PATHS: Record<string, string> = {
  sword: "M19 3l2 2-9.5 9.5-2-2L19 3zM8 13l3 3-3.5 3.5L6 21l-1-1 1.5-1.5L5 17z",
  spell: "M12 2l2.2 6.3L21 9l-5 4.4L17.5 20 12 16.6 6.5 20 8 13.4 3 9l6.8-.7z",
  skill: "M4 20c6-1 10-5 11-10l2 1-1 4 5-2c-2 5-8 8-17 7zM15 4l5 2-3 4z",
  dice: "M12 2l9 5v10l-9 5-9-5V7l9-5zm0 4a1.4 1.4 0 100 2.8A1.4 1.4 0 0012 6zM8 12a1.4 1.4 0 100 2.8A1.4 1.4 0 008 12zm8 0a1.4 1.4 0 100 2.8 1.4 1.4 0 000-2.8z",
  shield: "M12 2l8 3v6c0 5-3.5 9-8 11-4.5-2-8-6-8-11V5l8-3z",
};

function Icon({ name }: { name: keyof typeof PATHS }) {
  return (
    <svg viewBox="0 0 24 24" width="100%" height="100%" aria-hidden fill="currentColor" fillRule="evenodd">
      <path d={PATHS[name]} />
    </svg>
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

  const guard = () => {
    if (!editable) return;
    OBR.notification.show(`${c.name} ตั้งท่า Guard`, "DEFAULT").catch(() => undefined);
    close();
  };

  const weapons = c.gear.filter((g) => g.kind === "weapon");
  const equipped = weapons.filter((w) => w.equipped);
  const shown = equipped.length > 0 ? equipped : weapons.slice(0, 3);
  const abilities = c.abilities ?? [];
  const spells = abilities.filter((a) => a.src === "spell");
  const skills = abilities.filter((a) => a.src !== "spell");

  const weaponRoll = (w: (typeof shown)[number]) => {
    const attrs: [AttrKey, AttrKey] | undefined = w.att1 && w.att2 ? [w.att1, w.att2] : undefined;
    if (attrs) roll(`โจมตี: ${w.name}`, attrs, w.prec ?? 0, w.damage ?? 0);
  };
  const attack = () => {
    const only = shown[0];
    if (shown.length === 1 && only && only.att1 && only.att2) weaponRoll(only);
    else setMenu("attack");
  };

  const go = (m: Menu) => {
    if (m === "spell" && spells.length === 0) return;
    if (m === "skill" && skills.length === 0) return;
    setMenu(m);
  };

  // Q / E / X / D shortcuts on the main wheel; Up/Down move the cursor in lists; Esc goes back.
  const onKey = (e: React.KeyboardEvent) => {
    const tag = (e.target as HTMLElement).tagName;
    if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") return;
    if (e.key === "Escape") return menu === "root" ? void close() : setMenu("root");
    if (menu === "root") {
      const k = e.key.toLowerCase();
      if (k === "q") return go("spell");
      if (k === "e") return go("skill");
      if (k === "x") return go("check");
      if (k === "d") return guard();
      if (k === "a") return attack();
    }
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    const btns = Array.from(list.current?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)") ?? []);
    if (btns.length === 0) return;
    e.preventDefault();
    const at = btns.indexOf(document.activeElement as HTMLButtonElement);
    const next = e.key === "ArrowDown" ? (at + 1) % btns.length : (at - 1 + btns.length) % btns.length;
    btns[next]?.focus();
  };

  const abilityCmds = (src: Ability[]): Cmd[] =>
    src.map((a) => ({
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

  let title = "";
  let cmds: Cmd[] = [];
  if (menu === "attack") {
    title = "โจมตี";
    cmds = shown.map((w) => {
      const ok = !!(w.att1 && w.att2);
      return {
        key: w.name,
        label: w.name,
        sub: ok ? `${ATTR_LABEL[w.att1!]}+${ATTR_LABEL[w.att2!]} · HR+${w.damage ?? 0}` : "ไม่มีข้อมูล attribute",
        off: ok ? "" : "x",
        run: () => weaponRoll(w),
      };
    });
  } else if (menu === "spell") {
    title = "สเปล";
    cmds = abilityCmds(spells);
  } else if (menu === "skill") {
    title = "สกิล";
    cmds = abilityCmds(skills);
  } else if (menu === "check") {
    title = "เช็ก";
  }
  const off = busy || !editable;

  return (
    <main className="app action" onKeyDown={onKey}>
      <section className="party">
        <div className="action-head">
          <strong>{c.name}</strong>
          <span className="small">Lv {c.level} · FP {c.fabulaPoints}</span>
        </div>
        <div className="action-gauges">
          <Gauge kind="hp" label="HP" cur={c.hp.current} max={c.hp.max} />
          <Gauge kind="mp" label="MP" cur={c.mp.current} max={c.mp.max} />
          <Gauge kind="ip" label="IP" cur={c.ip.current} max={c.ip.max} />
        </div>
      </section>

      {!editable && <p className="small hint">ตัวละครนี้ไม่ใช่ของคุณ ใช้คำสั่งไม่ได้</p>}

      {menu === "root" ? (
        <div className="wheel">
          <button className="badge x" disabled={off} onClick={() => go("check")}>
            <span className="orb"><Icon name="dice" /></span>
            <span className="b-label">เช็ก</span>
            <kbd>X</kbd>
          </button>
          <button className="attack-bar" disabled={off} onClick={attack} autoFocus>
            <span className="diamond"><span className="unrot"><Icon name="sword" /></span></span>
            <span className="atk-name">โจมตี</span>
            <kbd>A</kbd>
          </button>
          <div className="badge-row">
            <button className="badge q" disabled={off || spells.length === 0} onClick={() => go("spell")}>
              <span className="orb"><Icon name="spell" /></span>
              <span className="b-label">สเปล {spells.length > 0 && <small>{spells.length}</small>}</span>
              <kbd>Q</kbd>
            </button>
            <button className="badge e" disabled={off || skills.length === 0} onClick={() => go("skill")}>
              <span className="orb"><Icon name="skill" /></span>
              <span className="b-label">สกิล {skills.length > 0 && <small>{skills.length}</small>}</span>
              <kbd>E</kbd>
            </button>
          </div>
          <button className="defend-bar" disabled={off} onClick={guard}>
            <span className="d-icon"><Icon name="shield" /></span>
            <span>ป้องกัน (Guard)</span>
            <kbd>D</kbd>
          </button>
        </div>
      ) : (
        <section className="sub-panel">
          <h3>{title}</h3>
          {menu === "check" ? (
            <div>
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
              <button className="primary" disabled={off} onClick={() => roll("Check", [a1, a2], toInt(mod))}>
                ทอย {ATTR_LABEL[a1]} + {ATTR_LABEL[a2]}
              </button>
            </div>
          ) : cmds.length === 0 ? (
            <p className="muted small">ยังไม่มีอาวุธ ไปติ๊ก equipped ในแท็บอุปกรณ์ของชีท</p>
          ) : (
            <ul className="plain command-list" ref={list}>
              {cmds.map((m) => (
                <li key={m.key} className={`command${m.off || off ? " off" : ""}`}>
                  <div className="command-row">
                    <button
                      className="command-main"
                      disabled={off || !!m.off}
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
          <button className="link back" onClick={() => setMenu("root")}>
            ◀ ย้อนกลับ (Esc)
          </button>
        </section>
      )}

      {last && (
        <section className="sub-panel">
          <h3>ผลล่าสุด</h3>
          <RollCard e={last} />
        </section>
      )}
      <div className="action-tag" aria-hidden>
        <span>ACTION</span>
      </div>
    </main>
  );
}
