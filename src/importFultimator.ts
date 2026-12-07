import {
  type Ability,
  ATTR_ORDER,
  STATUS_ORDER,
  type AttrKey,
  type Bond,
  type Character,
  type ClassEntry,
  type DieSize,
  type GearEntry,
  type StatusKey,
} from "./types";

type Json = Record<string, unknown>;

export class ImportError extends Error {}

const isObj = (v: unknown): v is Json =>
  typeof v === "object" && v !== null && !Array.isArray(v);

const str = (v: unknown, fallback = ""): string =>
  typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : fallback;

const num = (v: unknown, fallback = 0): number => {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
  return Number.isFinite(n) ? n : fallback;
};

const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

const toDie = (v: unknown): DieSize => {
  const n = num(v, 8);
  return (n === 6 || n === 8 || n === 10 || n === 12 ? n : 8) as DieSize;
};

/**
 * Fultimator is not consistent about attribute names:
 * PCs use "willpower", companions use "will". Accept all common spellings.
 */
const ATTR_ALIASES: Record<AttrKey, string[]> = {
  dex: ["dexterity", "dex"],
  ins: ["insight", "ins"],
  mig: ["might", "mig"],
  wlp: ["willpower", "will", "wlp"],
};

const readAttr = (obj: Json, key: AttrKey): DieSize => {
  for (const alias of ATTR_ALIASES[key]) {
    if (alias in obj) return toDie(obj[alias]);
  }
  return 8;
};

const attrFromName = (v: unknown): AttrKey | undefined => {
  const s = str(v).toLowerCase();
  for (const key of ATTR_ORDER) {
    if (ATTR_ALIASES[key].includes(s)) return key;
  }
  return undefined;
};

const readResource = (v: unknown): { current: number; max: number } => {
  const o = isObj(v) ? v : {};
  const max = Math.max(0, num(o.max, 0));
  const current = Math.min(Math.max(0, num(o.current, max)), max || Infinity);
  return { current, max };
};

const AFFINITY_KEYS = ["phys", "air", "bolt", "dark", "earth", "fire", "ice", "light", "poison"];

const readAffinities = (v: unknown): Character["affinities"] => {
  if (!isObj(v)) return undefined;
  const out: NonNullable<Character["affinities"]> = {};
  for (const k of [...AFFINITY_KEYS, "wind"]) {
    const a = v[k];
    // NPC files call air damage "wind".
    if (a === "vu" || a === "rs" || a === "im" || a === "ab") out[k === "wind" ? "air" : k] = a;
  }
  return Object.keys(out).length > 0 ? out : undefined;
};

const readMods = (v: unknown): Character["mods"] => {
  if (!isObj(v)) return undefined;
  const mods = {
    def: num(v.def),
    mdef: num(v.mdef),
    init: num(v.init),
    meleePrec: num(v.meleePrec),
    rangedPrec: num(v.rangedPrec),
    magicPrec: num(v.magicPrec),
  };
  return Object.values(mods).some((n) => n !== 0) ? mods : undefined;
};

const readGear = (list: unknown, kind: GearEntry["kind"]): GearEntry[] => {
  const out: GearEntry[] = [];
  for (const raw of arr(list)) {
    if (!isObj(raw)) continue;
    const name = str(raw.name);
    if (!name) continue;
    const entry: GearEntry = {
      name,
      kind,
      equipped: raw.isEquipped === true,
      category: str(raw.category) || undefined,
    };
    if (kind === "weapon") {
      entry.damageType = str(raw.type) || undefined;
      entry.damage = num(raw.damage);
      entry.prec = num(raw.prec);
      entry.hands = num(raw.hands, 1);
      entry.melee = raw.melee === true;
      entry.ranged = raw.ranged === true;
      entry.att1 = attrFromName(raw.att1);
      entry.att2 = attrFromName(raw.att2);
    } else {
      entry.martial = raw.martial === true;
      entry.def = num(raw.def);
      entry.mdef = num(raw.mdef);
      entry.init = num(raw.init);
    }
    out.push(entry);
  }
  return out;
};

const readClasses = (list: unknown): ClassEntry[] => {
  const out: ClassEntry[] = [];
  for (const raw of arr(list)) {
    if (!isObj(raw)) continue;
    const name = str(raw.name);
    if (!name) continue;
    const skills = arr(raw.skills)
      .filter(isObj)
      .map((s) => ({
        name: str(s.skillName),
        desc: descKey(s.description),
        lvl: num(s.currentLvl),
        max: num(s.maxLvl, 1),
      }))
      // Only keep learned skills to keep the stored payload small.
      .filter((s) => s.name && s.lvl > 0);
    const heroic = isObj(raw.heroic) ? str(raw.heroic.name) : "";
    out.push({
      name,
      lvl: Math.max(1, num(raw.lvl, 1)),
      skills,
      heroic: heroic || undefined,
    });
  }
  return out;
};

/** Spells listed under each class. Fultimator stores the MP cost as text, e.g. "10" or "10 x T". */
/** Keys look like "Consume_desc"; anything else is free text and not stored. */
const descKey = (v: unknown): string | undefined => {
  const s = typeof v === "string" ? v.trim() : "";
  return /^[A-Za-z0-9_.-]{1,60}$/.test(s) ? s : undefined;
};

const attrKeyOf = (v: unknown): AttrKey | undefined => {
  const name = str(v).toLowerCase();
  return (Object.keys(ATTR_ALIASES) as AttrKey[]).find((k) => ATTR_ALIASES[k].includes(name));
};

/** Offensive spells carry their check attributes; damage and type are read from the description text. */
const readCast = (raw: Json): Ability["cast"] => {
  if (raw.isOffensive !== true) return undefined;
  const a1 = attrKeyOf(raw.attr1);
  const a2 = attrKeyOf(raw.attr2);
  if (!a1 || !a2) return undefined;
  const text = str(raw.description);
  const dmg = text.match(/HR\s*\+\s*(\d+)/i)?.[1];
  const type = text.match(/\*\*(physical|air|bolt|dark|earth|fire|ice|light|poison)\*\*/i)?.[1]?.toLowerCase();
  return {
    a1,
    a2,
    dmg: dmg ? parseInt(dmg, 10) : undefined,
    type,
    ignoresResist: /ignores?\s+(?:all\s+)?Resistances?/i.test(text) || undefined,
  };
};

const readSpells = (list: unknown): Ability[] => {
  const out: Ability[] = [];
  for (const cls of arr(list)) {
    if (!isObj(cls)) continue;
    for (const raw of arr(cls.spells)) {
      if (!isObj(raw)) continue;
      const name = str(raw.name);
      if (!name) continue;
      const mp = parseInt(String(raw.mp ?? "").match(/\d+/)?.[0] ?? "0", 10);
      const note = [str(raw.targetDesc ?? raw.target), str(raw.duration)]
        .filter(Boolean)
        .join(" · ")
        .slice(0, 60);
      out.push({
        id: `sp-${out.length}-${name.slice(0, 12)}`,
        name: name.slice(0, 40),
        src: "spell",
        mp: Number.isFinite(mp) ? mp : 0,
        ip: 0,
        note: note || undefined,
        desc: descKey(raw.description),
        cast: readCast(raw),
      });
    }
  }
  return out.slice(0, 40);
};

const readBonds = (list: unknown): Bond[] => {
  const out: Bond[] = [];
  for (const raw of arr(list)) {
    if (!isObj(raw)) continue;
    const name = str(raw.name);
    // Fultimator stores bond feelings as separate boolean-ish fields; keep a
    // readable summary and tolerate anything else.
    const feelings = [raw.admiration, raw.loyalty, raw.affection]
      .filter((x) => typeof x === "string" && x)
      .join(" / ");
    if (name || feelings) out.push({ name: name || "(bond)", feelings });
  }
  return out;
};

const readStatuses = (v: unknown): Record<StatusKey, boolean> => {
  const o = isObj(v) ? v : {};
  const out = {} as Record<StatusKey, boolean>;
  for (const key of STATUS_ORDER) out[key] = o[key] === true;
  return out;
};

/** Rough upper bound for what we are willing to put in item metadata. */
export const MAX_CHARACTER_BYTES = 12_000;

export interface ImportResult {
  kind?: "pc" | "npc";
  character: Omit<Character, "ownerId" | "ownerName" | "importedAt">;
  warnings: string[];
  bytes: number;
}

export function parseFultimatorCharacter(text: string): ImportResult {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new ImportError("ไฟล์ไม่ใช่ JSON ที่อ่านได้");
  }
  if (!isObj(data)) throw new ImportError("โครงสร้างไฟล์ไม่ถูกต้อง (ต้องเป็น object)");

  const warnings: string[] = [];

  if (data.dataType === "npc") return parseFultimatorNpc(data);

  if (data.dataType !== undefined && data.dataType !== "pc") {
    throw new ImportError(
      `ไฟล์นี้เป็นข้อมูลชนิด "${String(data.dataType)}" ไม่ใช่ตัวละครผู้เล่น (pc)`
    );
  }
  if (data.dataType === undefined) {
    warnings.push("ไม่พบ dataType ในไฟล์ จึงเดาว่าเป็นตัวละครผู้เล่น");
  }

  const name = str(data.name);
  if (!name) throw new ImportError("ไม่พบชื่อตัวละคร (name) ในไฟล์");

  const attrs = isObj(data.attributes) ? data.attributes : {};
  if (!isObj(data.attributes)) warnings.push("ไม่พบ attributes ใช้ค่าเริ่มต้น d8 ทั้งหมด");

  const stats = isObj(data.stats) ? data.stats : {};
  if (!isObj(data.stats)) warnings.push("ไม่พบ stats (HP/MP/IP) ค่าทรัพยากรจะเป็น 0");

  const info = isObj(data.info) ? data.info : {};

  const attributes = {} as Record<AttrKey, DieSize>;
  for (const key of ATTR_ORDER) attributes[key] = readAttr(attrs, key);

  const gear: GearEntry[] = [
    ...readGear(data.weapons, "weapon"),
    ...readGear(data.customWeapons, "weapon"),
    ...readGear(data.armor, "armor"),
    ...readGear(data.shields, "shield"),
  ];

  const character: ImportResult["character"] = {
    v: 1,
    sourceId: str(data.id) || undefined,
    name,
    level: Math.max(1, num(data.lvl, 5)),
    identity: str(info.identity),
    theme: str(info.theme),
    origin: str(info.origin),
    pronouns: str(info.pronouns),
    zenit: num(info.zenit),
    fabulaPoints: num(info.fabulapoints),
    attributes,
    hp: readResource(stats.hp),
    mp: readResource(stats.mp),
    ip: readResource(stats.ip),
    statuses: readStatuses(data.statuses),
    classes: readClasses(data.classes),
    gear,
    bonds: readBonds(info.bonds),
    abilities: readSpells(data.classes),
    notes: "",
    mods: readMods(data.modifiers),
    affinities: readAffinities(data.affinities),
  };

  if (character.classes.length === 0) warnings.push("ไม่พบข้อมูล Class");

  const bytes = new TextEncoder().encode(JSON.stringify(character)).length;
  if (bytes > MAX_CHARACTER_BYTES) {
    throw new ImportError(
      `ข้อมูลตัวละครใหญ่เกินไป (${bytes} bytes, จำกัด ${MAX_CHARACTER_BYTES}) ลองลดจำนวนไอเทมแล้ว export ใหม่`
    );
  }

  return { kind: "pc", character, warnings, bytes };
}

// ---------------------------------------------------------------------------------------------
// Enemies (Fultimator "npc" files). Derived scores follow the core rulebook's NPC design rules:
// HP = 2 x level + 5 x Might die, MP = level + 5 x Willpower die, Defense / Magic Defense = current
// Dexterity / Insight die size, accuracy bonus = level / 10 (rounded down), +5 / +10 / +15 damage at level 20 / 40 / 60,
// elite = double HP and 2 turns, champion N = HP x N, double MP and N turns.
// ---------------------------------------------------------------------------------------------

const DAMAGE_TYPES = "physical|air|wind|bolt|dark|earth|fire|ice|light|poison";
const damageTypeOf = (v: unknown): string | undefined => {
  const t = str(v).toLowerCase();
  if (!t) return undefined;
  return t === "wind" ? "air" : t;
};
const specialText = (v: unknown): string =>
  arr(v)
    .map((x) => str(x))
    .join(" ");
const ignoresResist = (text: string): boolean => /ignores?\s+(?:all\s+)?Resistances?/i.test(text);

function parseFultimatorNpc(data: Json): ImportResult {
  const warnings: string[] = [];
  const name = str(data.name);
  if (!name) throw new ImportError("ไม่พบชื่อศัตรู (name) ในไฟล์");

  const level = Math.max(1, num(data.lvl, 5));
  const accBonus = Math.floor(level / 10);
  const extraDmg = level >= 60 ? 15 : level >= 40 ? 10 : level >= 20 ? 5 : 0;
  const extra = isObj(data.extra) ? data.extra : {};

  const attrs = isObj(data.attributes) ? data.attributes : {};
  const attributes = {} as Record<AttrKey, DieSize>;
  for (const key of ATTR_ORDER) attributes[key] = readAttr(attrs, key);

  const rank = str(data.rank).toLowerCase();
  const championN = rank.startsWith("champion")
    ? Math.max(2, Math.floor(num(rank.match(/\d+/)?.[0], num(data.champion, 2))))
    : 0;
  const turns = championN > 0 ? championN : rank === "elite" ? 2 : 1;
  const hpMult = championN > 0 ? championN : rank === "elite" ? 2 : 1;
  if (championN > 0 && !/\d/.test(rank) && data.champion === undefined) {
    warnings.push("ไม่พบจำนวนทหารที่ champion นี้แทน จึงใช้ 2 ตรวจ HP และจำนวนเทิร์นเอง");
  }

  const hpMax = (2 * level + 5 * attributes.mig + num(extra.hp)) * hpMult;
  const mpMax = (level + 5 * attributes.wlp + num(extra.mp)) * (championN > 0 ? 2 : 1);
  const precision = extra.precision === true ? 3 : 0;
  const magic = extra.magic === true ? 3 : 0;

  const gear: GearEntry[] = [];
  for (const raw of arr(data.weaponattacks)) {
    if (!isObj(raw) || !isObj(raw.weapon)) continue;
    const w = raw.weapon;
    const a1 = attrKeyOf(w.att1);
    const a2 = attrKeyOf(w.att2);
    if (!a1 || !a2) continue;
    const melee = str(w.range, "melee").toLowerCase() === "melee";
    gear.push({
      name: str(raw.name, str(w.name)).slice(0, 40) || "Attack",
      kind: "weapon",
      equipped: true,
      damageType: damageTypeOf(w.type),
      damage: num(w.damage) + extraDmg,
      prec: num(w.prec) + num(raw.flathit),
      hands: num(w.hands) || undefined,
      melee,
      ranged: !melee,
      att1: a1,
      att2: a2,
      ignoresResist: ignoresResist(specialText(raw.special)) || undefined,
    });
  }
  for (const raw of arr(data.attacks)) {
    if (!isObj(raw)) continue;
    const a1 = attrKeyOf(raw.attr1);
    const a2 = attrKeyOf(raw.attr2);
    if (!a1 || !a2) continue;
    const melee = str(raw.range, "melee").toLowerCase() === "melee";
    gear.push({
      name: str(raw.name).slice(0, 40) || "Attack",
      kind: "weapon",
      equipped: true,
      damageType: damageTypeOf(raw.type),
      damage: 5 + extraDmg + (raw.extraDamage === true ? 5 : 0),
      prec: 0,
      melee,
      ranged: !melee,
      att1: a1,
      att2: a2,
      ignoresResist: ignoresResist(specialText(raw.special)) || undefined,
    });
  }
  const readNpcArmor = (v: unknown, kind: "armor" | "shield") => {
    if (!isObj(v) || !str(v.name)) return;
    const martial = v.martial === true;
    gear.push({
      name: str(v.name).slice(0, 40),
      kind,
      equipped: true,
      martial,
      def: martial ? num(v.def) : num(v.defbonus, num(v.def)),
      mdef: num(v.mdefbonus, num(v.mdef)),
      init: num(v.init),
    });
  };
  readNpcArmor(data.armor, "armor");
  readNpcArmor(data.shield, "shield");

  const abilities: Ability[] = [];
  for (const raw of arr(data.spells)) {
    if (!isObj(raw)) continue;
    const spellName = str(raw.name);
    if (!spellName) continue;
    const mp = parseInt(str(raw.mp).match(/\d+/)?.[0] ?? "0", 10);
    const perTarget = /x\s*T/i.test(str(raw.mp));
    const effect = str(raw.effect);
    const note = [str(raw.target), str(raw.duration), perTarget ? "MP ต่อเป้าหมาย" : ""]
      .filter(Boolean)
      .join(" · ")
      .slice(0, 60);
    let cast: Ability["cast"];
    const a1 = attrKeyOf(raw.attr1);
    const a2 = attrKeyOf(raw.attr2);
    if (str(raw.type).toLowerCase() === "offensive" && a1 && a2) {
      const dmg = effect.match(/HR\s*\+\s*(\d+)/i)?.[1];
      const type = effect.match(new RegExp(`HR\\s*\\+\\s*\\d+\\s*\\]?\\**\\s*(${DAMAGE_TYPES})`, "i"))?.[1];
      cast = {
        a1,
        a2,
        dmg: dmg ? parseInt(dmg, 10) + extraDmg : undefined,
        type: damageTypeOf(type),
        ignoresResist: ignoresResist(effect) || undefined,
      };
    }
    abilities.push({
      id: `sp-${abilities.length}-${spellName.slice(0, 12)}`,
      name: spellName.slice(0, 40),
      src: "spell",
      mp: Number.isFinite(mp) ? mp : 0,
      ip: 0,
      note: note || undefined,
      cast,
    });
  }

  const rankBonus = championN > 0 ? championN : rank === "elite" ? 2 : 0;
  const mods = {
    def: num(extra.def),
    mdef: num(extra.mDef),
    init: rankBonus + num(extra.extrainit),
    meleePrec: accBonus + precision,
    rangedPrec: accBonus + precision,
    magicPrec: accBonus + magic,
  };

  const character: ImportResult["character"] = {
    v: 1,
    sourceId: str(data.id) || undefined,
    name,
    level,
    identity: str(data.species),
    theme: [rank, str(data.villain)].filter((x) => x && x !== "soldier").join(" · "),
    origin: "",
    pronouns: "",
    zenit: 0,
    fabulaPoints: 0,
    attributes,
    hp: { current: hpMax, max: hpMax },
    mp: { current: mpMax, max: mpMax },
    ip: { current: 0, max: 0 },
    statuses: readStatuses(data.statuses),
    classes: [],
    gear: gear.slice(0, 20),
    bonds: [],
    abilities: abilities.slice(0, 40),
    notes: str(data.traits).slice(0, 300),
    mods: Object.values(mods).some((n) => n !== 0) ? mods : undefined,
    affinities: readAffinities(data.affinities),
    turns: turns > 1 ? turns : undefined,
  };
  if (gear.length === 0) warnings.push("ไม่พบการโจมตีของศัตรู เพิ่มเองไม่ได้ในเวอร์ชันนี้");
  if (rank === "") warnings.push("ไม่พบ rank ใช้เป็น soldier");

  const bytes = new TextEncoder().encode(JSON.stringify(character)).length;
  if (bytes > MAX_CHARACTER_BYTES) {
    throw new ImportError(`ข้อมูลศัตรูใหญ่เกินไป (${bytes} bytes, จำกัด ${MAX_CHARACTER_BYTES})`);
  }
  return { kind: "npc", character, warnings, bytes };
}
