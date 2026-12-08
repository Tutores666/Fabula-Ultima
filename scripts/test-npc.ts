import { parseFultimatorAny } from "../src/importNpc";

const npc = {
  dataType: "npc",
  name: "Ash Wolf",
  lvl: 10,
  rank: "elite",
  species: "Beast",
  attributes: { dexterity: 10, insight: 8, might: 10, will: 6 },
  extra: { hp: 10, init: true, precision: true, def: 1 },
  armor: { def: 11, defbonus: 0, init: -2 },
  attacks: [{ name: "Bite", range: "melee", attr1: "dexterity", attr2: "might", type: "physical", extraDamage: true, flatdmg: 2 }],
  weaponattacks: [{ name: "Claw", weapon: { name: "Claw", att1: "dexterity", att2: "dexterity", prec: 1, damage: 8, type: "melee" }, type: "physical" }],
  spells: [{ name: "Howl", mp: "10", target: "All enemies", duration: "Scene", effect: "Scares **everyone**." }],
  special: [{ name: "Pack Hunter", effect: "Gains bonus when allies are near." }],
  affinities: { fire: "vu", ice: "rs" },
};
const { character: c } = parseFultimatorAny(JSON.stringify(npc));
const fail = (m: string): never => { console.error("FAIL", m); process.exit(1); };
if (c.hp.max !== (20 + 50 + 10) * 2) fail(`hp ${c.hp.max}`);
if (c.mp.max !== 10 + 30) fail(`mp ${c.mp.max}`);
if (c.npc?.def !== 12) fail(`def ${c.npc?.def}`);
if (c.npc?.init !== 9 + 4 + 2 - 2) fail(`init ${c.npc?.init}`);
const bite = c.gear[0], claw = c.gear[1];
if (bite.damage !== 5 + 5 + 2 || bite.prec !== 1 + 3) fail(`bite ${bite.damage}/${bite.prec}`);
if (claw.damage !== 8 || claw.prec !== 1 + 3 + 1) fail(`claw ${claw.damage}/${claw.prec}`);
if (c.abilities?.[0].mp !== 10 || c.abilities?.length !== 2) fail("abilities");
if (c.attributes.mig !== 10 || c.attributes.wlp !== 6) fail("attrs");
console.log("OK npc", c.hp.max, c.mp.max, c.npc);

// Press Start "Desdemona Perses" (elite, level 10, Dex d8, Insight d8, Combat Tunic +1/+1):
// core rulebook NPC rules give Defense = Dex die + 1 = 9 and Magic Defense = Insight die + 1 = 9.
import { readFileSync } from "node:fs";
const des = parseFultimatorAny(readFileSync(new URL("./fixtures/desdemona.json", import.meta.url), "utf8")).character;
if (des.npc?.def !== 9 || des.npc?.mdef !== 9) fail(`desdemona def/mdef ${des.npc?.def}/${des.npc?.mdef}`);
if (!des.abilities?.[0]?.cast || des.abilities[0].cast.dmg !== 15) fail("offensive spell cast data");
console.log("OK desdemona", des.npc);
