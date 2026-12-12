import { useState } from "react";
import { startCombat, setCombat, useCombat } from "./combat";
import { useRoles } from "./hooks";
import { rest, wakeUp } from "./rules";
import { updateCharacter, type CharacterToken, type PlayerInfo } from "./storage";

/** GM-only switches: the round tracker that floats over the map, and resting for the whole party. */
export default function CombatControls({ player, tokens }: { player: PlayerInfo; tokens: CharacterToken[] }) {
  const state = useCombat(true);
  const roles = useRoles(true);
  const [confirm, setConfirm] = useState(false);
  if (player.role !== "GM") return null;

  // Heroes are the characters owned by a player (the same rule the tracker uses for the hero side).
  const heroes = tokens.filter((t) => roles[t.character.ownerId] === "PLAYER");
  const restParty = async () => {
    setConfirm(false);
    await Promise.all(heroes.map((t) => updateCharacter(t.id, (n) => rest(n)))).catch(() => undefined);
  };

  const sleepers = tokens.filter((t) => t.character.surrendered);
  const newScene = () =>
    void Promise.all(sleepers.map((t) => updateCharacter(t.id, (n) => void wakeUp(n)))).catch(() => undefined);

  return (
    <>
      {state.active ? (
        <button className="danger" onClick={() => setCombat({ ...state, active: false }).catch(() => undefined)}>
          จบ Conflict (ปิดตัวติดตามรอบ)
        </button>
      ) : (
        <button className="primary" onClick={() => startCombat(tokens).catch(() => undefined)}>
          เริ่ม Conflict (เปิดตัวติดตามรอบ)
        </button>
      )}
      {confirm ? (
        <span className="rest-confirm">
          ให้ผู้เล่น {heroes.length} คนพัก (HP/MP เต็ม ล้างสถานะ)?
          <button className="primary small-btn" onClick={() => void restParty()}>
            ยืนยัน
          </button>
          <button className="small-btn" onClick={() => setConfirm(false)}>
            ยกเลิก
          </button>
        </span>
      ) : (
        <button disabled={heroes.length === 0 || state.active} title="ฟื้น HP/MP เต็มและล้างสถานะของฝั่งผู้เล่นทุกคน (กฎ Resting)" onClick={() => setConfirm(true)}>
          พักผ่อน (Rest)
        </button>
      )}
      {sleepers.length > 0 && !state.active && (
        <button title="ผู้ที่ยอมแพ้ฟื้นด้วย HP เท่า Crisis score (กฎ Surrender)" onClick={newScene}>
          เริ่มฉากใหม่ (ปลุกผู้ยอมแพ้ {sleepers.length} คน)
        </button>
      )}
    </>
  );
}
