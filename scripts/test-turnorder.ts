import { turnOrder, type OrderMember } from "../src/turnOrder";

const fail = (m: string): never => {
  console.error("FAIL:", m);
  process.exit(1);
};
const m = (id: string, side: "pc" | "npc", total = 1, taken = 0, at = 0): OrderMember & { id: string } => ({ id: id, side, total, taken, at });
const ids = (s: { member: { id: string }; done: boolean }[]) => s.map((x) => `${x.done ? "*" : ""}${x.member.id}`).join(" ");

const a = turnOrder([m("A", "pc"), m("B", "pc"), m("G", "npc")], "pc");
if (ids(a) !== "A G B") fail(`alternate: ${ids(a)}`);

// Elite with 2 turns alternates, then the leftover side finishes.
const b = turnOrder([m("A", "pc"), m("E", "npc", 2)], "npc");
if (ids(b) !== "E A E") fail(`elite: ${ids(b)}`);

// Taken turns come first, oldest first.
const c = turnOrder([m("A", "pc", 1, 1, 20), m("G", "npc", 1, 1, 10), m("B", "pc")], "npc");
if (ids(c) !== "*G *A B") fail(`done first: ${ids(c)}`);

if (turnOrder([m("A", "pc", 1, 1, 5)], null).length !== 1) fail("complete round");
console.log("turn order tests passed");
