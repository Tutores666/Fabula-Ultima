import { parseOffense } from "./descriptions";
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
  const flagged = raw.isOffensive === true || str(raw.type).toLowerCase() === "offensive";
  // "description" is usually a translation key (the text is resolved when the spell is cast); older exports carry "effect" text.
  const text = `${str(raw.effect)} ${str(raw.description)}`;
  const found = parseOffense(text);
  if (!flagged && !found?.certain) return undefined;
  // Fultimator's default spell check is Insight + Willpower.
  const a1 = attrKeyOf(raw.attr1) ?? "ins";
  const a2 = attrKeyOf(raw.attr2) ?? "wlp";
  const dt = str(raw.damagetype).toLowerCase();
  return {
    a1,
    a2,
    dmg: found?.dmg,
    type: found?.type ?? (/^(physical|air|wind|bolt|dark|earth|fire|ice|light|poison)$/.test(dt) ? dt : undefined),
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
