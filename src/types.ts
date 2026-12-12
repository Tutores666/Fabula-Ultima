/** Die size for an attribute (Fabula Ultima uses d6/d8/d10/d12). */
export type DieSize = 6 | 8 | 10 | 12;

export type AttrKey = "dex" | "ins" | "mig" | "wlp";

export const ATTR_LABEL: Record<AttrKey, string> = {
  dex: "DEX",
  ins: "INS",
  mig: "MIG",
  wlp: "WLP",
};

export const ATTR_ORDER: AttrKey[] = ["dex", "ins", "mig", "wlp"];

export type StatusKey =
  | "slow"
  | "dazed"
  | "weak"
  | "shaken"
  | "enraged"
  | "poisoned"
  | "dexUp"
  | "insUp"
  | "migUp"
  | "wlpUp";

export const STATUS_LABEL: Record<StatusKey, string> = {
  slow: "Slow",
  dazed: "Dazed",
  weak: "Weak",
  shaken: "Shaken",
  enraged: "Enraged",
  poisoned: "Poisoned",
  dexUp: "DEX up",
  insUp: "INS up",
  migUp: "MIG up",
  wlpUp: "WLP up",
};

export const STATUS_ORDER: StatusKey[] = [
  "slow",
  "dazed",
  "weak",
  "shaken",
  "enraged",
  "poisoned",
  "dexUp",
  "insUp",
  "migUp",
  "wlpUp",
];

export interface Resource {
  current: number;
  max: number;
}

export interface SkillEntry {
  name: string;
  /** Fultimator description key (the text itself is fetched on demand). */
  desc?: string;
  lvl: number;
  max: number;
}

/** A skill or spell the player can "use": spending MP and/or IP. */
export interface Ability {
  id: string;
  name: string;
  src: "spell" | "skill" | "custom" | "item";
  mp: number;
  ip: number;
  /** Short reminder text (target, duration...). */
  note?: string;
  /** Fultimator description key. */
  desc?: string;
  /** Offensive spells: casting rolls a check with these attributes (damage and type parsed from the description). */
  cast?: { a1: AttrKey; a2: AttrKey; dmg?: number; type?: string; ignoresResist?: boolean };
}

export interface ClassEntry {
  name: string;
  lvl: number;
  /** Only skills the character has actually learned (lvl > 0). */
  skills: SkillEntry[];
  /** Name of the heroic skill, if one is set. */
  heroic?: string;
}

export interface GearEntry {
  name: string;
  kind: "weapon" | "armor" | "shield";
  equipped: boolean;
  category?: string;
  /** Weapon damage type, e.g. physical / fire. */
  damageType?: string;
  /** Weapon base damage. */
  damage?: number;
  /** Weapon accuracy bonus. */
  prec?: number;
  hands?: number;
  melee?: boolean;
  ranged?: boolean;
  att1?: AttrKey;
  att2?: AttrKey;
  /** Martial armor: `def` is a fixed Defense score instead of a bonus to the Dexterity die size. */
  martial?: boolean;
  /** Armor / shield raw values as stored by Fultimator. */
  def?: number;
  mdef?: number;
  init?: number;
  /** The attack ignores Resistances (stated in the attack text). */
  ignoresResist?: boolean;
}

export interface Bond {
  name: string;
  /** Free text describing the feelings that make up the bond. */
  feelings: string;
}

/**
 * Compact character model stored in token metadata.
 * Kept deliberately small: metadata has size limits, and descriptions of
 * rules text are not stored (only names and levels).
 */
export interface Character {
  v: 1;
  /** Fultimator id, used to detect re-imports of the same character. */
  sourceId?: string;
  name: string;
  level: number;
  identity: string;
  theme: string;
  origin: string;
  pronouns: string;
  zenit: number;
  fabulaPoints: number;
  /** Command-window portrait: optional own picture URL plus zoom and offset (percent of the frame). */
  portrait?: { url?: string; zoom: number; x: number; y: number };
  attributes: Record<AttrKey, DieSize>;
  hp: Resource;
  mp: Resource;
  ip: Resource;
  statuses: Record<StatusKey, boolean>;
  classes: ClassEntry[];
  gear: GearEntry[];
  bonds: Bond[];
  /** Usable skills and spells with their MP / IP costs. Older saves may lack it. */
  abilities?: Ability[];
  notes: string;
  /** Present for enemies / NPCs imported from Fultimator: derived stats that PCs get from gear. */
  npc?: {
    rank: string;
    species: string;
    def: number;
    mdef: number;
    init: number;
    magic: number;
    /** damage type -> code (vu, rs, im, ab) */
    affinities?: Record<string, string>;
  };
  /** Flat bonuses from the Fultimator "modifiers" block (only present when any is non-zero). */
  mods?: { def: number; mdef: number; init: number; meleePrec: number; rangedPrec: number; magicPrec: number };
  /** Damage affinities by Fultimator key (phys, air, bolt, dark, earth, fire, ice, light, poison): vu, rs, im, ab. */
  affinities?: Partial<Record<string, "vu" | "rs" | "im" | "ab">>;
  /** Set when this character has taken its turn in the given conflict round. */
  turn?: { round: number; at: number; n?: number };
  /** Guard action: Resistance to all damage types until the start of the next turn (see guardActive). */
  guard?: { round: number };
  /** The player chose to Surrender at 0 HP: +2 Fabula Points taken, wakes up at the start of the next scene. */
  surrendered?: boolean;
  /** Turns per conflict round (elite 2, champion N); default 1. */
  turns?: number;
  /** OBR player id of the owner (set at import time). */
  ownerId: string;
  ownerName: string;
  importedAt: number;
}

export const METADATA_KEY = "com.fabula-ultima.unofficial/character";
