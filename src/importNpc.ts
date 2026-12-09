import { ImportError, parseFultimatorCharacter, type ImportResult, MAX_CHARACTER_BYTES } from "./importFultimator";
import type { Ability, AttrKey, DieSize, GearEntry } from "./types";

type Json = Record<string, unknown>;
const isObj = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v);
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const str = (v: unknown): string => (typeof v === "string" ? v.trim() : "");
const num = (v: unknown, d = 0): number => {
  const n = typeof v === "number" ? v : typeof v === "string" ? parseFloat(v) : NaN;
  return Number.isFinite(n) ? n : d;
};

const ATTR_MAP: Record<string, AttrKey> = {
  dexterity: "dex",
  dex: "dex",
  insight: "ins",
  ins: "ins",
  might: "mig",
  mig: "mig",
  will: "wlp",
  willpower: "wlp",
  wlp: "wlp",
};

const toDie = (v: unknown): DieSize => {
  const n = num(v, 8);
  return n >= 12 ? 12 : n >= 10 ? 10 : n >= 8 ? 8 : 6;
};

/** HP multiplier by rank, as in Fultimator's NPC sheet. */
const RANK_HP: Record<string, number> = {
  elite: 2,
  champion1: 1,
  champion2: 2,
  champion3: 3,
  champion4: 4,
  champion5: 5,
  champion6: 6,
};
const CHAMPION = /^champion[1-6]$/;

const text = (v: unknown, max: number): string => {
  const s = typeof v === "string" ? v.replace(/\*\*/g, "").replace(/\s+/g, " ").trim() : "";
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
};

export function looksLikeNpc(data: unknown): boolean {
  if (!isObj(data)) return false;
  if (data.dataType === "npc") return true;
  if (data.dataType !== undefined) return false;
  return isObj(data.attributes) && ("might" in data.attributes || "will" in data.attributes) && !Array.isArray(data.classes);
}

export function parseFultimatorNpc(raw: string): ImportResult {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    throw new ImportError("ไฟล์ไม่ใช่ JSON ที่อ่านได้");
  }
  if (!isObj(data)) throw new ImportError("โครงสร้างไฟล์ไม่ถูกต้อง (ต้องเป็น object)");
  const name = str(data.name);
  if (!name) throw new ImportError("ไม่พบชื่อศัตรู (name) ในไฟล์");

  const warnings: string[] = [];
  const lvl = Math.max(1, num(data.lvl, 5));
  const rank = str(data.rank) || "soldier";
  const species = str(data.species);
  const extra = isObj(data.extra) ? data.extra : {};
  const armor = isObj(data.armor) ? data.armor : {};
  const shield = isObj(data.shield) ? data.shield : {};
  const attrs = isObj(data.attributes) ? data.attributes : {};
  if (!isObj(data.attributes)) warnings.push("ไม่พบ attributes ใช้ d8 ทั้งหมด");

  const attributes = { dex: 8, ins: 8, mig: 8, wlp: 8 } as Record<AttrKey, DieSize>;
  for (const [k, v] of Object.entries(attrs)) {
    const key = ATTR_MAP[k];
    if (key) attributes[key] = toDie(v);
  }
  const raw5 = (k: string) => num((attrs as Json)[k]);
  const might = raw5("might") || attributes.mig;
  const will = raw5("will") || raw5("willpower") || attributes.wlp;
  const dexRaw = raw5("dexterity") || attributes.dex;
  const insRaw = raw5("insight") || attributes.ins;

  // Same formulas as Fultimator's NPC sheet (src/libs/npcs.js).
  let hp = 2 * lvl + 5 * might + num(extra.hp);
  if (rank === "companion") {
    const sl = num(data.companionlvl, 1) || 1;
    const pc = num(data.companionpclvl, 5) || 5;
    hp = sl * might + Math.floor(pc / 2) + num(extra.hp);
  } else hp *= RANK_HP[rank] ?? 1;
  let mp = lvl + 5 * will + num(extra.mp);
  if (CHAMPION.test(rank)) mp *= 2;
  let init = (dexRaw + insRaw) / 2 + num(extra.extrainit);
  if (extra.init) init += 4;
  const rankInit = CHAMPION.test(rank) ? Number(rank.slice(-1)) : rank === "elite" ? 2 : 0;
  init = rank === "groupvehicle" ? 0 : init + rankInit + num(armor.init);
  // Core rulebook (NPC design): Defense = Dexterity die size and Magic Defense = Insight die size, plus armor.
  // Martial armor (a non-zero fixed `def`) replaces the Dexterity die size instead of adding to it.
  const def = extra.defOverride
    ? num(extra.def)
    : (num(armor.def) > 0 ? num(armor.def) : dexRaw) +
      num(armor.defbonus) +
      num(shield.def) +
      num(shield.defbonus) +
      num(extra.def);
  const mdef = extra.mDefOverride
    ? num(extra.mDef)
    : insRaw + num(armor.mdefbonus) + num(shield.mdefbonus) + num(extra.mDef);
  const magic = Math.floor(lvl / 10) + (extra.magic ? 3 : 0);

  const baseDamage = 5 + Math.floor(lvl / 20) * 5 + (rank === "groupvehicle" ? 5 : 0);
  const basePrec = Math.floor(lvl / 10) + (extra.precision ? 3 : 0);

  const gear: GearEntry[] = [];
  for (const a of [...arr(data.attacks), ...arr(data.weaponattacks)]) {
    if (!isObj(a) || gear.length >= 10) continue;
    const weapon = isObj(a.weapon) ? a.weapon : undefined;
    const a1 = ATTR_MAP[str(a.attr1 ?? weapon?.att1)] ?? "dex";
    const a2 = ATTR_MAP[str(a.attr2 ?? weapon?.att2)] ?? "dex";
    const melee = (str(a.range) || str(weapon?.type)) !== "distance" && str(a.range) !== "ranged";
    gear.push({
      name: text(a.name, 40) || "Attack",
      kind: "weapon",
      equipped: true,
      category: "NPC",
      damageType: str(a.type) || "physical",
      damage: baseDamage + (a.extraDamage ? 5 : 0) + num(a.flatdmg) + (weapon ? num(weapon.damage) - 5 : 0),
      prec: basePrec + num(a.flathit) + (weapon ? num(weapon.prec) : 0),
      melee,
      ranged: !melee,
      att1: a1,
      att2: a2,
    });
  }

  const abilities: Ability[] = [];
  for (const s of arr(data.spells)) {
    if (!isObj(s) || abilities.length >= 30) continue;
    const n = text(s.name, 40);
    if (!n) continue;
    const cost = parseInt(String(s.mp ?? "").match(/\d+/)?.[0] ?? "0", 10);
    const note = [text(s.target ?? s.targetDesc, 30), text(s.duration, 20), text(s.effect, 80)]
      .filter(Boolean)
      .join(" · ");
    // Offensive spells roll their own check: "HR + 15 [type]" in the effect text, plus the level damage bonus.
    const a1 = ATTR_MAP[str(s.attr1).toLowerCase()];
    const a2 = ATTR_MAP[str(s.attr2).toLowerCase()];
    const effect = str(s.effect);
    let cast: Ability["cast"];
    if (str(s.type).toLowerCase() === "offensive" && a1 && a2) {
      const dmg = effect.match(/HR\s*\+\s*(\d+)/i)?.[1];
      const type = effect.match(/HR\s*\+\s*\d+\s*\]?\**\s*(physical|air|wind|bolt|dark|earth|fire|ice|light|poison)/i)?.[1];
      cast = {
        a1,
        a2,
        dmg: dmg ? parseInt(dmg, 10) + Math.floor(lvl / 20) * 5 : undefined,
        type: type?.toLowerCase(),
        ignoresResist: /ignores?\s+(?:all\s+)?Resistances?/i.test(effect) || undefined,
      };
    }
    abilities.push({
      id: `n-sp-${abilities.length}`,
      name: n,
      src: "spell",
      mp: Number.isFinite(cost) ? cost : 0,
      ip: 0,
      note: note || undefined,
      cast,
    });
  }
  for (const s of arr(data.special)) {
    if (!isObj(s) || abilities.length >= 40) continue;
    const n = text(s.name, 40);
    if (!n) continue;
    abilities.push({ id: `n-sk-${abilities.length}`, name: n, src: "skill", mp: 0, ip: 0, note: text(s.effect, 140) || undefined });
  }

  const affinities: Record<string, string> = {};
  if (isObj(data.affinities)) {
    for (const [k, v] of Object.entries(data.affinities)) {
      const code = str(v);
      if (code && /^[a-z]{1,3}$/.test(code)) affinities[k.slice(0, 12)] = code;
    }
  }

  const character: ImportResult["character"] = {
    v: 1,
    sourceId: str(data.id) || undefined,
    name,
    level: lvl,
    identity: "",
    theme: "",
    origin: species,
    pronouns: "",
    zenit: 0,
    fabulaPoints: 0,
    attributes,
    hp: { current: hp, max: hp },
    mp: { current: mp, max: mp },
    ip: { current: 0, max: 0 },
    statuses: {
      slow: false,
      dazed: false,
      weak: false,
      shaken: false,
      enraged: false,
      poisoned: false,
      dexUp: false,
      insUp: false,
      migUp: false,
      wlpUp: false,
    },
    classes: [{ name: [species, rank].filter(Boolean).join(" · ") || "NPC", lvl, skills: [] }],
    gear,
    bonds: [],
    abilities,
    notes: "",
    npc: { rank, species, def, mdef, init: Math.round(init * 10) / 10, magic, affinities },
  };

  const bytes = new TextEncoder().encode(JSON.stringify(character)).length;
  if (bytes > MAX_CHARACTER_BYTES) throw new ImportError(`ข้อมูลศัตรูใหญ่เกินไป (${bytes} bytes)`);
  return { kind: "npc", character, warnings, bytes };
}

/** Accepts either a player character or an NPC export from Fultimator. */
export function parseFultimatorAny(raw: string): ImportResult {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    throw new ImportError("ไฟล์ไม่ใช่ JSON ที่อ่านได้");
  }
  return looksLikeNpc(data) ? parseFultimatorNpc(raw) : parseFultimatorCharacter(raw);
}
