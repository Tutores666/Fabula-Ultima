import { readFileSync } from "node:fs";
import { parseFultimatorCharacter, ImportError } from "../src/importFultimator";

const file = process.argv[2] ?? "./fixtures/kento.json";
const text = readFileSync(new URL(file, import.meta.url), "utf8");

const fail = (msg: string): never => {
  console.error("FAIL:", msg);
  process.exit(1);
};

const { character: c, warnings, bytes } = parseFultimatorCharacter(text);

if (c.name !== "Kento") fail(`name ${c.name}`);
if (c.level !== 5) fail(`level ${c.level}`);
if (c.attributes.mig !== 10 || c.attributes.dex !== 8 || c.attributes.ins !== 6 || c.attributes.wlp !== 8)
  fail(`attributes ${JSON.stringify(c.attributes)}`);
if (c.hp.max !== 60 || c.mp.max !== 50 || c.ip.max !== 8) fail("resources");
if (c.classes.map((x) => x.name).join(",") !== "Chimerist,Wayfarer,Fury") fail("classes");

const chim = c.classes.find((x) => x.name === "Chimerist")!;
if (chim.skills.length !== 3) fail(`chimerist learned skills ${chim.skills.length}`);

const equipped = c.gear.filter((g) => g.equipped).map((g) => g.name).sort().join(",");
if (equipped !== "Iron Knuckle,Travel Garb") fail(`equipped ${equipped}`);

// Failure paths
const expectError = (input: string, label: string) => {
  try {
    parseFultimatorCharacter(input);
  } catch (e) {
    if (e instanceof ImportError) return;
    fail(`${label}: wrong error type`);
  }
  fail(`${label}: expected ImportError`);
};
expectError("not json", "bad json");
expectError(JSON.stringify({ dataType: "npc" }), "npc without name");
expectError(JSON.stringify({ dataType: "pc" }), "missing name");

// Tolerates missing sections
const minimal = parseFultimatorCharacter(JSON.stringify({ name: "Min", dataType: "pc" }));
if (minimal.warnings.length < 2) fail("minimal should warn");

// Enemy file (Press Start "Desdemona Perses": level 10 elite, Might d8, Willpower d8)
const npc = parseFultimatorCharacter(readFileSync(new URL("./fixtures/desdemona.json", import.meta.url), "utf8"));
const nc = npc.character;
if (npc.kind !== "npc") fail("npc kind");
if (nc.hp.max !== 120) fail(`npc hp ${nc.hp.max} (2x10 + 5x8, doubled for elite = 120)`);
if (nc.mp.max !== 60) fail(`npc mp ${nc.mp.max} (10 + 5x8 + 10 = 60)`);
if (nc.turns !== 2) fail("elite takes 2 turns");
if (nc.mods?.meleePrec !== 4) fail("accuracy = level/10 + 3 (Specialized)");
if (nc.affinities?.air !== "rs") fail("wind affinity maps to air");
if (!nc.abilities?.[0]?.cast || nc.abilities[0].cast.dmg !== 15) fail("offensive spell cast data");

console.log("OK", { name: c.name, bytes, warnings, learned: c.classes.map((x) => `${x.name}:${x.skills.length}`) });
