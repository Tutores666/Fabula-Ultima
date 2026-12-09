import { startCombat, setCombat, useCombat } from "./combat";
import type { CharacterToken, PlayerInfo } from "./storage";

/** GM-only switch for the round tracker that floats over the map. */
export default function CombatControls({ player, tokens }: { player: PlayerInfo; tokens: CharacterToken[] }) {
  const state = useCombat(true);
  if (player.role !== "GM") return null;
  return state.active ? (
    <button className="danger" onClick={() => setCombat({ ...state, active: false }).catch(() => undefined)}>
      จบ Conflict (ปิดตัวติดตามรอบ)
    </button>
  ) : (
    <button className="primary" onClick={() => startCombat(tokens).catch(() => undefined)}>
      เริ่ม Conflict (เปิดตัวติดตามรอบ)
    </button>
  );
}
