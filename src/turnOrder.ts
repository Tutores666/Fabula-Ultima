import type { Side } from "./combat";

/** The minimum a turn-order slot needs; `Member` in combat.ts satisfies it. */
export interface OrderMember {
  side: Side;
  at: number;
  total: number;
  taken: number;
}

export interface Slot<M extends OrderMember> {
  member: M;
  /** This turn has already been taken this round. */
  done: boolean;
}

/**
 * Turn-order strip for the round: turns already taken (oldest first), then the turns still to come.
 * Sides alternate starting with `next` (see nextSide in combat.ts); when one side runs out the other
 * takes its remaining turns. Inside a side the heroes choose who goes, so that part is only a preview.
 */
export function turnOrder<M extends OrderMember>(members: M[], next: Side | null): Slot<M>[] {
  const done: Slot<M>[] = [];
  for (const m of [...members].sort((a, b) => a.at - b.at)) {
    for (let i = 0; i < m.taken; i++) done.push({ member: m, done: true });
  }
  const queue: Record<Side, Slot<M>[]> = { pc: [], npc: [] };
  for (const m of members) {
    for (let i = m.taken; i < m.total; i++) queue[m.side].push({ member: m, done: false });
  }
  const upcoming: Slot<M>[] = [];
  let cur: Side | null = next;
  while (cur && (queue.pc.length > 0 || queue.npc.length > 0)) {
    const other: Side = cur === "pc" ? "npc" : "pc";
    const pick = queue[cur].length > 0 ? cur : other;
    const slot = queue[pick].shift();
    if (slot) upcoming.push(slot);
    cur = other;
  }
  return [...done, ...upcoming];
}
