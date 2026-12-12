import { useEffect, useRef, useState } from "react";
import OBR from "@owlbear-rodeo/sdk";
import { useCharacters, useObrReady, usePlayer, usePortraits, useRoles, useSceneReady } from "./hooks";
import ConfirmButton from "./ConfirmButton";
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
  const [drawer, setDrawer] = useState(false);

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
  const firstUp = slots.findIndex((x) => !x.done);
  const doneCount = slots.filter((x) => x.done).length;
  const keyCount: Record<string, number> = {};

  const rosterRow = (m: Member) => {
    const mine = canEdit(m.token.character, player);
    return (
      <li key={m.token.id} className={`to-r ${m.side}${m.acted ? " done" : ""}`}>
        <Portrait c={m.token.character} url={pics[m.token.id]} className="to-r-pt" />
        <span className="to-r-name">{m.token.character.name}</span>
        <span className="to-r-turns">
          {m.taken}/{m.total}
        </span>
        <button
          className="to-ic"
          disabled={!mine || (m.down && m.taken === 0)}
          title={m.acted ? "ล้างเทิร์นของรอบนี้" : "ทำเครื่องหมายว่าเล่นแล้ว"}
          aria-label={m.acted ? "ล้างเทิร์น" : "จบเทิร์น"}
          onClick={() => toggleTurn(m)}
        >
          {m.acted ? "↺" : "✓"}
        </button>
        <button
          className="to-ic"
          title="สลับฝั่ง"
          aria-label="สลับฝั่ง"
          onClick={() => setSide(m.token.id, m.side === "pc" ? "npc" : "pc")}
        >
          ⇄
        </button>
        <button className="to-ic danger" title="เอาออกจาก conflict" aria-label="เอาออกจาก conflict" onClick={() => setSide(m.token.id, "out")}>
          ✕
        </button>
      </li>
    );
  };

  return (
    <main className="to" ref={setRootEl}>
      <AutoRound
        enabled={gm && state.autoRound && roundDone && !result}
        round={state.round}
        advance={() => setCombat({ ...state, round: state.round + 1 }).catch(() => undefined)}
      />
      <div className="to-bar">
        <div className="to-round" aria-label={`รอบที่ ${state.round}`}>
          <small>ROUND</small>
          <b>{state.round}</b>
        </div>

        <div className="to-track" role="list" aria-label="ลำดับเทิร์น">
          {slots.map((s, i) => {
            const m = s.member;
            const id = m.token.id;
            keyCount[id] = (keyCount[id] ?? 0) + 1;
            const mine = canEdit(m.token.character, player);
            const ko = m.token.character.hp.current <= 0;
            const now = i === firstUp;
            const cls = `to-slot ${m.side}${s.done ? " done" : ""}${now ? " now" : ""}${!s.done && next === m.side ? " ready" : ""}${ko ? " ko" : ""}`;
            return (
              <span key={`${id}-${keyCount[id]}`} className="to-cell" role="listitem">
                {i === firstUp && doneCount > 0 && <i className="to-div" aria-hidden="true" />}
                <button
                  className={cls}
                  disabled={!mine}
                  onClick={() => toggleTurn(m)}
                  title={`${m.token.character.name}${m.total > 1 ? ` (เทิร์น ${keyCount[id]}/${m.total})` : ""}${
                    mine ? (s.done ? " · เล่นแล้ว กดเพื่อล้างเทิร์น" : " · กดเมื่อจบเทิร์น") : ""
                  }`}
                >
                  {now && <span className="to-now-tag">NOW</span>}
                  <span className="to-orb">
                    <Portrait c={m.token.character} url={pics[id]} />
                    {s.done && <i className="to-mark">✓</i>}
                    {ko && !s.done && <i className="to-mark ko">✕</i>}
                    {m.total > 1 && (
                      <em className="to-multi">
                        {keyCount[id]}/{m.total}
                      </em>
                    )}
                  </span>
                  {!s.done && <span className="to-name">{m.token.character.name}</span>}
                </button>
              </span>
            );
          })}
          {slots.length === 0 && <span className="to-empty">ยังไม่มีตัวละครใน conflict</span>}
        </div>

        {gm && (
          <div className="to-actions">
            <button className="to-next" onClick={() => setCombat({ ...state, round: state.round + 1 }).catch(() => undefined)}>
              รอบถัดไป ▸
            </button>
            <button
              className={`to-gear${drawer ? " on" : ""}`}
              aria-expanded={drawer}
              aria-label="ตัวควบคุม GM"
              title="ตัวควบคุม GM"
              onClick={() => setDrawer(!drawer)}
            >
              <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="currentColor">
                <path d="M19.4 13a7.7 7.7 0 000-2l2-1.6-2-3.4-2.4 1a7.4 7.4 0 00-1.7-1L15 3.4h-4l-.4 2.6a7.4 7.4 0 00-1.7 1l-2.4-1-2 3.4 2 1.6a7.7 7.7 0 000 2l-2 1.6 2 3.4 2.4-1a7.4 7.4 0 001.7 1l.4 2.6h4l.4-2.6a7.4 7.4 0 001.7-1l2.4 1 2-3.4-2-1.6zM13 15.5a3.5 3.5 0 110-7 3.5 3.5 0 010 7z" />
              </svg>
            </button>
          </div>
        )}
      </div>

      <div className="to-sub">
        <span className={`to-ribbon ${next ?? ""}`}>{next ? `ตาฝั่ง${SIDE_LABEL[next]}` : "ทุกคนเล่นครบแล้ว"}</span>
        <span className="to-first">ได้ Initiative: {SIDE_LABEL[state.first]}</span>
        {state.init && (
          <span
            className={`to-init ${state.init.ok ? "ok" : "bad"}`}
            title={state.init.rolls
              .map((r) => `${r.leader ? "หัวหน้า " : ""}${r.name}: ${r.total}${r.fumble ? " (Fumble)" : r.crit ? " (Critical)" : ""} ${r.ok ? "✓" : "✗"}`)
              .join("\n")}
          >
            {state.init.rolls[0]?.name} {state.init.rolls[0]?.total} / DL {state.init.dl}
            {state.init.bonus > 0 ? ` (+${state.init.bonus})` : ""}
          </span>
        )}
        {result && (
          <span className={`to-result ${result}`}>{result === "win" ? "ศัตรูล้มหมดแล้ว — ชนะ!" : "ผู้เล่นล้มหมด — พ่ายแพ้"}</span>
        )}
      </div>

      {gm && drawer && (
        <div className="to-drawer">
          <div className="to-tools">
            {pcs.length > 0 && (
              <select
                className="to-select"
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
              className="to-btn primary"
              disabled={!canRollInit}
              title={canRollInit ? "ทอย Initiative Group Check ให้ทั้งทีมผู้เล่น" : "ต้องมีทั้งฝั่งผู้เล่นและศัตรู"}
              onClick={rollInit}
            >
              ทอย Initiative
            </button>
            <button className="to-btn" onClick={() => setCombat({ ...state, first: state.first === "pc" ? "npc" : "pc" })}>
              สลับฝั่ง Initiative
            </button>
            <label className="to-switch">
              <input
                type="checkbox"
                checked={state.autoRound}
                onChange={(e) => setCombat({ ...state, autoRound: e.target.checked }).catch(() => undefined)}
              />
              <span aria-hidden="true" />
              รอบใหม่อัตโนมัติ
            </label>
            <ConfirmButton
              className="to-btn danger"
              question="จบ Conflict?"
              onConfirm={() => setCombat({ ...state, active: false }).catch(() => undefined)}
            >
              จบ Conflict
            </ConfirmButton>
          </div>
          <div className="to-roster">
            <section className="pc">
              <h4>ผู้เล่น</h4>
              <ul>{pcs.map(rosterRow)}</ul>
            </section>
            <section className="npc">
              <h4>ศัตรู</h4>
              <ul>{foes.map(rosterRow)}</ul>
            </section>
          </div>
          {excluded.length > 0 && (
            <select
              className="to-select"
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
        </div>
      )}
    </main>
  );
}
