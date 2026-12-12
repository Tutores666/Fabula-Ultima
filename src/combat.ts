import { useEffect, useState } from "react";
import OBR from "@owlbear-rodeo/sdk";
import type { Character } from "./types";
import type { InitResult } from "./initiative";
import { updateCharacter, type CharacterToken } from "./storage";

export const COMBAT_KEY = "com.fabula-ultima.unofficial/combat";
export const TRACKER_POPOVER_ID = "com.fabula-ultima.unofficial/tracker";
export const PARTY_POPOVER_ID = "com.fabula-ultima.unofficial/party";

export type Side = "pc" | "npc";

export interface CombatState {
  active: boolean;
  round: number;
  /** Side that seized initiative: it takes the first turn of every round. */
  first: Side;
  /** Per-token overrides of the automatic side (owned by a player = PC); "out" hides the token. */
  sides: Record<string, Side | "out">;
  /** Outcome of the latest Initiative Group Check, shown in the tracker. */
  init?: InitResult;
  /** Start the next round by itself once everybody has taken their turns (on unless the GM turns it off). */
  autoRound: boolean;
}

export const emptyCombat = (): CombatState => ({ active: false, round: 1, first: "pc", sides: {}, autoRound: true });

export function readCombat(meta: Record<string, unknown>): CombatState {
  const v = meta[COMBAT_KEY] as Partial<CombatState> | undefined;
  if (!v || typeof v !== "object") return emptyCombat();
  return {
    active: v.active === true,
    round: typeof v.round === "number" && v.round >= 1 ? Math.floor(v.round) : 1,
    first: v.first === "npc" ? "npc" : "pc",
    sides: v.sides && typeof v.sides === "object" ? (v.sides as CombatState["sides"]) : {},
    autoRound: v.autoRound !== false,
    init: v.init && typeof v.init === "object" && Array.isArray(v.init.rolls) ? v.init : undefined,
  };
}

/** Only the GM can write scene metadata, so only the GM's controls call this. */
export const setCombat = (state: CombatState): Promise<void> =>
  OBR.scene.setMetadata({ [COMBAT_KEY]: state });

export function useCombat(enabled: boolean): CombatState {
  const [state, setState] = useState<CombatState>(emptyCombat());
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    OBR.scene.getMetadata().then((m) => !cancelled && setState(readCombat(m)));
    const off = OBR.scene.onMetadataChange((m) => setState(readCombat(m)));
    return () => {
      cancelled = true;
      off();
    };
  }, [enabled]);
  return state;
}

/** Turns per round: elite 2, champion N (rank "champion2"...), everyone else 1. */
export function turnsPerRound(c: Character): number {
  if (c.turns && c.turns > 1) return c.turns;
  const rank = c.npc?.rank ?? "";
  if (rank === "elite") return 2;
  const n = rank.match(/^champion([1-6])$/)?.[1];
  return n ? Number(n) : 1;
}

export async function startCombat(tokens: CharacterToken[]): Promise<void> {
  // Clear leftovers from an earlier conflict so nobody starts the first round marked as done.
  await Promise.all(tokens.map((t) => updateCharacter(t.id, (n: Character) => {
    delete n.turn;
    delete n.guard;
  })));
  await setCombat({ ...emptyCombat(), active: true });
}

export interface Member {
  token: CharacterToken;
  side: Side;
  /** All of this creature's turns for the round are used up. */
  acted: boolean;
  /** When it last took a turn this round (0 if it has not). */
  at: number;
  /** Turns per round (elite 2, champion N, everyone else 1) and how many it has taken so far. */
  total: number;
  taken: number;
  /** At 0 HP: out of the conflict, takes no further turns. */
  down: boolean;
}

/**
 * Turns alternate between the two sides, starting with the side that has initiative. Elites and champions
 * have several turns per round but still alternate. When one side has no turns left, the other side takes
 * all of its remaining turns. Returns null when the round is complete.
 */
export function nextSide(members: Member[], first: Side): Side | null {
  const left = { pc: 0, npc: 0 };
  let last: Member | undefined;
  for (const m of members) {
    left[m.side] += Math.max(0, m.total - m.taken);
    if (m.taken > 0 && (!last || m.at > last.at)) last = m;
  }
  if (left.pc === 0 && left.npc === 0) return null;
  if (left.pc === 0) return "npc";
  if (left.npc === 0) return "pc";
  if (!last) return first;
  return last.side === "pc" ? "npc" : "pc";
}

/** Shows the round tracker over the top of the map for everyone while a conflict is active. */
export function watchTracker(): void {
  let open = false;
  const apply = async () => {
    try {
      const ready = await OBR.scene.isReady();
      const active = ready && readCombat(await OBR.scene.getMetadata()).active;
      if (active && !open) {
        open = true;
        const width = await OBR.viewport.getWidth();
        await OBR.popover.open({
          id: TRACKER_POPOVER_ID,
          url: `${window.location.origin}/tracker.html`,
          // Never wider than the screen, so the bar does not spill over on laptops and tablets.
          width: Math.min(760, Math.max(300, Math.round(width) - 16)),
          height: 170,
          hidePaper: true,
          disableClickAway: true,
          anchorReference: "POSITION",
          anchorPosition: { left: Math.round(width / 2), top: 6 },
          anchorOrigin: { horizontal: "CENTER", vertical: "TOP" },
          transformOrigin: { horizontal: "CENTER", vertical: "TOP" },
        });
        // Party status panel on the right edge, like the party window of a console JRPG.
        await OBR.popover.open({
          id: PARTY_POPOVER_ID,
          url: `${window.location.origin}/party.html`,
          width: 270,
          height: 120,
          hidePaper: true,
          disableClickAway: true,
          anchorReference: "POSITION",
          anchorPosition: { left: Math.round(width) - 6, top: Math.round((await OBR.viewport.getHeight()) / 2) },
          anchorOrigin: { horizontal: "RIGHT", vertical: "CENTER" },
          transformOrigin: { horizontal: "RIGHT", vertical: "CENTER" },
        });
      } else if (!active && open) {
        open = false;
        await OBR.popover.close(TRACKER_POPOVER_ID);
        await OBR.popover.close(PARTY_POPOVER_ID);
      }
    } catch {
      open = false;
    }
  };
  OBR.scene.onMetadataChange(() => void apply());
  OBR.scene.onReadyChange(() => void apply());
  void apply();
}
