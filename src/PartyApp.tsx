import { useEffect, useState } from "react";
import OBR from "@owlbear-rodeo/sdk";
import { usePortraits, useCharacters, useObrReady, usePlayer, useRoles, useSceneReady } from "./hooks";
import { PARTY_POPOVER_ID, useCombat, type Side } from "./combat";
import Portrait from "./Portrait";
import { canEdit, updateCharacter } from "./storage";
import { guardActive, surrender } from "./rules";

/** Party status panel: portrait, HP / MP / IP gauges, Crisis and KO, for the heroes in the conflict. */
export default function PartyApp() {
  const ready = useObrReady();
  const sceneReady = useSceneReady(ready);
  const { player } = usePlayer(ready);
  const tokens = useCharacters(ready && sceneReady);
  const pics = usePortraits(ready && sceneReady);
  const roles = useRoles(ready);
  const state = useCombat(ready && sceneReady);
  const [rootEl, setRootEl] = useState<HTMLElement | null>(null);

  useEffect(() => {
    if (!rootEl) return;
    const fit = () => {
      const h = Math.min(640, Math.max(60, Math.ceil(rootEl.getBoundingClientRect().height) + 6));
      OBR.popover.setHeight(PARTY_POPOVER_ID, h).catch(() => undefined);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(rootEl);
    return () => ro.disconnect();
  }, [rootEl]);

  if (!ready || !player) return null;
  const roleOf = (id: string) => (id === player.id ? player.role : roles[id]);
  const party = tokens.filter((t) => {
    const o = state.sides[t.id];
    if (o === "out") return false;
    const side: Side = o ?? (roleOf(t.character.ownerId) === "PLAYER" ? "pc" : "npc");
    return side === "pc";
  });
  if (party.length === 0) return null;

  const pct = (cur: number, max: number) => `${max > 0 ? Math.max(0, Math.min(100, (cur / max) * 100)) : 0}%`;

  return (
    <main className="party-panel" ref={setRootEl}>
      {party.map((t) => {
        const c = t.character;
        const ko = c.hp.current <= 0;
        const crisis = !ko && c.hp.max > 0 && c.hp.current <= Math.floor(c.hp.max / 2);
        return (
          <section key={t.id} className={`pp-card${ko ? " ko" : ""}${crisis ? " crisis" : ""}`}>
            <div className="pp-name">
              <strong>{c.name}</strong>
              {ko && <em className="pp-tag ko">KO</em>}
              {crisis && <em className="pp-tag crisis">Crisis</em>}
              {!ko && guardActive(c, state.active ? state.round : 0) && <em className="pp-tag guard">Guard</em>}
              {c.surrendered && <em className="pp-tag sur">ยอมแพ้</em>}
            </div>
            <div className="pp-bars">
              <div className="pp-bar hp" title={`HP ${c.hp.current}/${c.hp.max}`}>
                <label>HP</label>
                <i style={{ width: pct(c.hp.current, c.hp.max) }} />
                <span>{c.hp.current}</span>
              </div>
              <div className="pp-bar mp" title={`MP ${c.mp.current}/${c.mp.max}`}>
                <label>MP</label>
                <i style={{ width: pct(c.mp.current, c.mp.max) }} />
                <span>{c.mp.current}</span>
              </div>
              <div className="pp-ip" title={`IP ${c.ip.current}/${c.ip.max}`}>
                <label>IP</label>
                {Array.from({ length: Math.min(c.ip.max, 12) }, (_, i) => (
                  <b key={i} className={i < c.ip.current ? "on" : ""} />
                ))}
              </div>
            </div>
            {ko && !c.surrendered && canEdit(c, player) && (
              <button
                className="pp-surrender"
                title="ยอมแพ้: ได้ 2 Fabula Points และฟื้นเป็น Crisis score ตอนเริ่มฉากถัดไป"
                onClick={() => updateCharacter(t.id, (n) => void surrender(n)).catch(() => undefined)}
              >
                ยอมแพ้ +2 FP
              </button>
            )}
            <Portrait c={c} url={pics[t.id]} className="pp-face" />
          </section>
        );
      })}
    </main>
  );
}
