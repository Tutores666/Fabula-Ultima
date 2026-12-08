import { useEffect, useState } from "react";
import OBR from "@owlbear-rodeo/sdk";
import { useCharacters, useObrReady, usePlayer, useSceneReady } from "./hooks";
import { canEdit, updateCharacter, type CharacterToken } from "./storage";
import { TRACKER_POPOVER_ID, nextSide, turnsPerRound, setCombat, useCombat, type Member, type Side } from "./combat";

const SIDE_LABEL: Record<Side, string> = { pc: "ผู้เล่น", npc: "ศัตรู" };

export default function TrackerApp() {
  const ready = useObrReady();
  const sceneReady = useSceneReady(ready);
  const { player } = usePlayer(ready);
  const tokens = useCharacters(ready && sceneReady);
  const state = useCombat(ready && sceneReady);
  const [rootEl, setRootEl] = useState<HTMLElement | null>(null);
  const [roles, setRoles] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!ready) return;
    const load = () =>
      OBR.party
        .getPlayers()
        .then((ps) => setRoles(Object.fromEntries(ps.map((p) => [p.id, p.role]))))
        .catch(() => undefined);
    load();
    return OBR.party.onChange(load);
  }, [ready]);

  // Only as tall as its content, so the transparent frame never blocks the map underneath.
  useEffect(() => {
    if (!rootEl) return;
    const fit = () => {
      const h = Math.min(400, Math.max(60, Math.ceil(rootEl.getBoundingClientRect().height) + 6));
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
    const total = turnsPerRound(t.character);
    const taken = turn ? Math.min(total, turn.n ?? 1) : 0;
    members.push({ token: t, side: o ?? auto, acted: taken >= total, at: turn?.at ?? 0, total, taken });
  }
  const next = nextSide(members, state.first);

  const toggleTurn = (m: Member) => {
    if (!canEdit(m.token.character, player)) return;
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
      <div className="tr-head">
        <strong className="tr-round">รอบ {state.round}</strong>
        <span className="tr-next">
          {next ? `ถึงตาฝั่ง${SIDE_LABEL[next]}` : "ทุกคนเล่นครบแล้ว"}
          <small> · ได้ Initiative: {SIDE_LABEL[state.first]}</small>
        </span>
        {gm && (
          <span className="tr-gm">
            <button onClick={() => setCombat({ ...state, first: state.first === "pc" ? "npc" : "pc" })}>
              สลับฝั่ง Initiative
            </button>
            <button className="primary small-btn" onClick={() => setCombat({ ...state, round: state.round + 1 })}>
              รอบถัดไป
            </button>
            <button className="danger" onClick={() => setCombat({ ...state, active: false })}>
              จบ
            </button>
          </span>
        )}
      </div>
      {row("pc")}
      {row("npc")}
      {gm && excluded.length > 0 && (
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
    </main>
  );
}
