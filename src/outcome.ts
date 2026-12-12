import type { Side } from "./combat";

/** Who has been knocked out of the conflict: "win" when every adversary is down, "loss" when every hero is. */
export function outcome(members: { side: Side; down: boolean }[]): "win" | "loss" | undefined {
  const pcs = members.filter((m) => m.side === "pc");
  const foes = members.filter((m) => m.side === "npc");
  if (pcs.length > 0 && pcs.every((m) => m.down)) return "loss";
  if (pcs.length > 0 && foes.length > 0 && foes.every((m) => m.down)) return "win";
  return undefined;
}
