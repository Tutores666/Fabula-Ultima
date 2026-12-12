import { useEffect, useRef, useState } from "react";
import OBR from "@owlbear-rodeo/sdk";
import { useCharacters, useObrReady, usePlayer, usePortraits, useRoles, useSceneReady } from "./hooks";
import Portrait from "./Portrait";
import { turnOrder } from "./turnOrder";
import { outcome } from "./outcome";
import { isDown } from "./rules";
import { canEdit, updateCharacter, type CharacterToken } from "./storage";
import { rollInitiative } from "./initiative";
import { TRACKER_POPOVER_ID, nextSide, turnsPerRound, setCombat, useCombat, type Member, type Side } from "./combat";

const SIDE_LABEL: Record<Side, string> = { pc: "ผู้เล่น", npc: "ศัตรู" };

/** Starts the next round 1.5 s after the last turn is taken, so everyone sees the round end first. GM client only. */
function AutoRound({ enabled, round, advance }: { enabled: boolean; round: number; advance: () => void }) {
  const fn = useRef(advance);
  fn.current = advance;
  useEffect(() => {
    if (!enabled) return;
    const id = window.setTimeout(() => fn.current(), 1500);
    return () => window.clearTimeout(id);
  }, [enabled, round]);
  return null;
}

export default function TrackerApp() {
  const ready = useObrReady();
  const sceneReady = useSceneReady(ready);
  const { player } = usePlayer(ready);
  const tokens = useCharacters(ready && sceneReady);
  const state = useCombat(ready && sceneReady);
  const [rootEl, setRootEl] = useState<HTMLElement | null>(null);
  const roles = useRoles(ready);
  const pics = usePortraits(ready && sceneReady);
  const [leaderId, setLeaderId] = useState("");

  // Only as tall as its content, so the transparent frame never blocks the map underneath.
  useEffect(() => {
    if (!rootEl) return;
    const fit = () => {
      const h = Math.min(460, Math.max(60, Math.ceil(rootEl.getBoundingClientRect().height) + 6));
      OBR.popover.setHeight(TRACKER_POPOVER_ID, h).catch(() => undefined);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(rootEl);
    return () => ro.disconnect();
  }, [rootEl]);

  if (!ready || !player) return null;
  const gm = player.role === "GM";
  const roleOf = (id: string) => (id === player.id ? player.role : roles[id]);

  const members: Member[] = [];
  const excluded: CharacterToken[] = [];
  for (const t of tokens) {
    const o = state.sides[t.id];
    if (o === "out") {
      excluded.push(t);
      continue;
    }
    const auto: Side = roleOf(t.character.ownerId) === "PLAYER" ? "pc" : "npc";
    const turn = t.character.turn?.round === state.round ? t.character.turn : undefined;
    const down = isDown(t.character);
    const planned = turnsPerRound(t.character);
    const taken = turn ? Math.min(planned, turn.n ?? 1) : 0;
    // A creature at 0 HP gets no more turns this round, but the turns it already took still count for the order.
    const total = down ? taken : planned;
    members.push({ token: t, side: o ?? auto, acted: taken >= total, at: turn?.at ?? 0, total, taken, down });
  }
  const next = nextSide(members, state.first);
  const result = outcome(members);
  const roundDone = next === null && members.some((m) => m.total > 0);

  const toggleTurn = (m: Member) => {
    if (!canEdit(m.token.character, player) || (m.down && m.taken === 0)) return;
    updateCharacter(m.token.id, (n) => {
      // Each click spends one turn; clicking a creature that has used all its turns clears them.
      if (m.acted) delete n.turn;
      else n.turn = { round: state.round, at: Date.now(), n: m.taken + 1 };
    }).catch(() => undefined);
  };
  const setSide = (id: string, value: Side | "out" | undefined) => {
    const sides = { ...state.sides };
    if (value) sides[id] = value;
    else delete sides[id];
    setCombat({ ...state, sides }).catch(() => undefined);
  };

  // Initiative Group Check: heroes support the leader, the leader rolls against the best enemy Initiative.
  const pcs = members.filter((m) => m.side === "pc");
  const foes = members.filter((m) => m.side === "npc");
  const leader = pcs.find((m) => m.token.id === leaderId) ?? pcs[0];
  const canRollInit = gm && !!leader && foes.length > 0;
  const rollInit = () => {
    if (!leader || foes.length === 0) return;
    const result = rollInitiative(
      leader.token.character,
      pcs.filter((m) => m !== leader).map((m) => m.token.character),
      foes.map((m) => m.token.character)
    );
    setCombat({ ...state, first: result.ok ? "pc" : "npc", init: result }).catch(() => undefined);
  };

  const slots = turnOrder(members, next);
  const keyCount: Record<string, number> = {};

  const row = (side: Side) => (
    <div className={`tr-row ${side}`}>
      <span className="tr-side">{SIDE_LABEL[side]}</span>
      <div className="tr-chips">
        {members
          .filter((m) => m.side === side)
          .map((m) => {
            const mine = canEdit(m.token.character, player);
            return (
              <span key={m.token.id} className="tr-chip-wrap">
                <button
                  className={`tr-chip ${side}${m.acted ? " done" : ""}${!m.acted && next === side ? " ready" : ""}`}
                  disabled={!mine}
                  onClick={() => toggleTurn(m)}
                  title={mine ? (m.acted ? "เล่นครบแล้ว กดเพื่อล้างเทิร์นของรอบนี้" : "กดเมื่อจบเทิร์นของตัวละครนี้") : undefined}
                >
                  {m.acted ? "✓ " : ""}
                  {m.token.character.name}
                  {m.total > 1 ? ` ${m.taken}/${m.total}` : ""}
                </button>
                {gm && (
                  <>
                    <button
                      className="tr-mini"
                      title="สลับฝั่ง"
                      onClick={() => setSide(m.token.id, side === "pc" ? "npc" : "pc")}
                    >
                      ⇄
                    </button>
                    <button className="tr-mini" title="เอาออกจาก conflict" onClick={() => setSide(m.token.id, "out")}>
                      ✕
                    </button>
                  </>
                )}
              </span>
            );
          })}
      </div>
    </div>
  );

  return (
    <main className="tracker" ref={setRootEl}>
      <AutoRound
        enabled={gm && state.autoRound && roundDone && !result}
        round={state.round}
        advance={() => setCombat({ ...state, round: state.round + 1 }).catch(() => undefined)}
      />
      <div className="tr-strip" role="list" aria-label="ลำดับเทิร์น">
        <span className="tr-strip-label">
          <small>รอบ</small>
          <b>{state.round}</b>
        </span>
        {slots.map((s, i) => {
          const m = s.member;
          const id = m.token.id;
          keyCount[id] = (keyCount[id] ?? 0) + 1;
          const mine = canEdit(m.token.character, player);
          const ko = m.token.character.hp.current <= 0;
          const active = !s.done && next === m.side;
          const firstUp = !s.done && slots.findIndex((x) => !x.done) === i;
          return (
            <button
              key={`${id}-${keyCount[id]}`}
              role="listitem"
              className={`tr-orb ${m.side}${s.done ? " done" : ""}${active ? " ready" : ""}${firstUp ? " now" : ""}${ko ? " ko" : ""}`}
              disabled={!mine}
              onClick={() => toggleTurn(m)}
              title={`${m.token.character.name}${m.total > 1 ? ` (เทิร์น ${keyCount[id]}/${m.total})` : ""}${
                mine ? (s.done ? " · เล่นแล้ว กดเพื่อล้างเทิร์น" : " · กดเมื่อจบเทิร์น") : ""
              }`}
            >
              <Portrait c={m.token.character} url={pics[id]} />
              {s.done && <i className="tr-check">✓</i>}
            </button>
          );
        })}
        {slots.length === 0 && <span className="tr-empty">ยังไม่มีตัวละครใน conflict</span>}
      </div>
      <div className="tr-banner">
        <span className={`tr-ribbon ${next ?? ""}`}>{next ? `ตาฝั่ง${SIDE_LABEL[next]}` : "ทุกคนเล่นครบแล้ว"}</span>
        <small>ได้ Initiative: {SIDE_LABEL[state.first]}</small>
        {result && (
          <span className={`tr-result ${result}`}>{result === "win" ? "ศัตรูล้มหมดแล้ว — ชนะ!" : "ผู้เล่นล้มหมด — พ่ายแพ้"}</span>
        )}
        {state.init && (
          <span
            className={`tr-init ${state.init.ok ? "ok" : "bad"}`}
            title={state.init.rolls
              .map((r) => `${r.leader ? "หัวหน้า " : ""}${r.name}: ${r.total}${r.fumble ? " (Fumble)" : r.crit ? " (Critical)" : ""} ${r.ok ? "✓" : "✗"}`)
              .join("\n")}
          >
            {state.init.rolls[0]?.name} {state.init.rolls[0]?.total} / DL {state.init.dl}
            {state.init.bonus > 0 ? ` (+${state.init.bonus})` : ""}
          </span>
        )}
        {gm && (
          <span className="tr-gm">
            <button className="primary small-btn" onClick={() => setCombat({ ...state, round: state.round + 1 })}>
              รอบถัดไป
            </button>
            <button className="danger" onClick={() => setCombat({ ...state, active: false })}>
              จบ
            </button>
          </span>
        )}
      </div>
      {gm && (
        <details className="tr-gm-panel">
          <summary>ตัวควบคุม GM</summary>
          <div className="tr-gm tr-gm-tools">
            {pcs.length > 0 && (
              <select
                value={leader?.token.id ?? ""}
                aria-label="หัวหน้ากลุ่มตอนทอย Initiative"
                onChange={(e) => setLeaderId(e.target.value)}
              >
                {pcs.map((m) => (
                  <option key={m.token.id} value={m.token.id}>
                    หัวหน้า: {m.token.character.name}
                  </option>
                ))}
              </select>
            )}
            <button
              disabled={!canRollInit}
              title={canRollInit ? "ทอย Initiative Group Check ให้ทั้งทีมผู้เล่น" : "ต้องมีทั้งฝั่งผู้เล่นและศัตรู"}
              onClick={rollInit}
            >
              ทอย Initiative
            </button>
            <button onClick={() => setCombat({ ...state, first: state.first === "pc" ? "npc" : "pc" })}>
              สลับฝั่ง Initiative
            </button>
            <label className="tr-check-opt">
              <input
                type="checkbox"
                checked={state.autoRound}
                onChange={(e) => setCombat({ ...state, autoRound: e.target.checked }).catch(() => undefined)}
              />
              เริ่มรอบใหม่อัตโนมัติ
            </label>
          </div>
          {row("pc")}
          {row("npc")}
          {excluded.length > 0 && (
            <select
              value=""
              aria-label="เพิ่มตัวละครกลับเข้า conflict"
              onChange={(e) => e.target.value && setSide(e.target.value, undefined)}
            >
              <option value="">+ เพิ่มกลับ ({excluded.length})</option>
              {excluded.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.character.name}
                </option>
              ))}
            </select>
          )}
        </details>
      )}
    </main>
  );
}
