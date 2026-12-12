import type { Ability, AttrKey } from "../types";
import type { Effect, StatusFx } from "../descriptions";
import type { ManualFx } from "../targeting";

export type Affinity = "none" | "resist" | "vuln" | "immune" | "absorb";
export const AFFINITY_LABEL: Record<Affinity, string> = {
  none: "ปกติ",
  resist: "ต้านทาน (ดาเมจครึ่งเดียว)",
  vuln: "อ่อนแอ (ดาเมจ 2 เท่า)",
  immune: "ภูมิคุ้มกัน (ไม่เสีย HP)",
  absorb: "ดูดซับ (ฟื้น HP เท่าดาเมจ)",
};

/** An attack or spell waiting for the player to click its targets on the map. */
export interface Plan {
  label: string;
  attrs: [AttrKey, AttrKey];
  modifier: number;
  max: number;
  opts: { base?: number; dtype?: string; magic?: boolean; ignores?: boolean; inflict?: StatusFx[] };
  cost?: Ability;
  /** Heal / buff / cleanse: no dice, the effect is applied straight to the chosen targets. */
  support?: { heal?: { hp?: number; mp?: number }; inflict: StatusFx[]; cure: StatusFx[] };
}

/** What an ability does, from its saved cast data and its rules text. */
export interface Resolved {
  attack?: { a1: AttrKey; a2: AttrKey; dmg?: number; type?: string; ignores?: boolean };
  heal?: { hp?: number; mp?: number };
  inflict: StatusFx[];
  cure: StatusFx[];
}
export interface SupportOut {
  id: string;
  name: string;
  notes: string[];
  manual: ManualFx[];
  failed?: boolean;
}
export const mergeFx = (a: Ability, f?: Effect): Resolved => {
  const found = f?.attack;
  let attack: Resolved["attack"];
  if (a.cast) {
    attack = {
      a1: a.cast.a1,
      a2: a.cast.a2,
      dmg: a.cast.dmg ?? found?.dmg,
      type: a.cast.type ?? found?.type,
      ignores: a.cast.ignoresResist || found?.ignoresResist,
    };
  } else if (a.src === "spell" && found?.certain) {
    attack = { a1: "ins", a2: "wlp", dmg: found.dmg, type: found.type, ignores: found.ignoresResist };
  }
  return { attack, heal: f?.heal, inflict: f?.inflict ?? [], cure: f?.cure ?? [] };
};
/** Spells always act; skills and items only when they cost something (otherwise they are passive text). */
export const isActive = (a: Ability) => a.src === "spell" || a.mp > 0 || a.ip > 0;

export type Menu = "root" | "attack" | "spell" | "skill" | "item" | "check";
export type Cmd = { el?: string; key: string; label: string; sub?: string; cost?: [string, string][]; off?: string; run: () => void };
