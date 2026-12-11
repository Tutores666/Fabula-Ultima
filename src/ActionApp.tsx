import { useEffect, useMemo, useRef, useState } from "react";
import OBR, { type Image } from "@owlbear-rodeo/sdk";
import {
  ATTR_LABEL,
  ATTR_ORDER,
  STATUS_LABEL,
  STATUS_ORDER,
  type Ability, type AttrKey, type Character,
  type DieSize,
  type StatusKey,
} from "./types";
import { useCharacters, useObrReady, usePlayer, useSceneReady } from "./hooks";
import { canEdit, updateCharacter } from "./storage";
import { affinityOf, defenseOf, effectiveSizes, runCheck, secureRng, type CheckResult } from "./rules";
import { makeEntry, pushRoll, type RollEntry } from "./rolls";
import { sendRoll } from "./broadcast";
import { throwDice } from "./dice/physics";
import { encodeTrack } from "./dice/track";
import { REVEAL_MS } from "./dice/constants";
import { overlayEnabled } from "./settings";
import { RollCard } from "./RollLog";
import { ACTION_POPOVER_ID, setPicking } from "./actionMenu";
import { ElementIcon } from "./elements";
import { StatusIcon } from "./statusIcons";
import { computeOutcome, maxTargets, type ManualFx, type Outcome } from "./targeting";
import { loadDescriptions, parseEffect, type Effect, type StatusFx } from "./descriptions";

type Affinity = "none" | "resist" | "vuln" | "immune" | "absorb";
const AFFINITY_LABEL: Record<Affinity, string> = {
  none: "ปกติ",
  resist: "ต้านทาน (ดาเมจครึ่งเดียว)",
  vuln: "อ่อนแอ (ดาเมจ 2 เท่า)",
  immune: "ภูมิคุ้มกัน (ไม่เสีย HP)",
  absorb: "ดูดซับ (ฟื้น HP เท่าดาเมจ)",
};

/** An attack or spell waiting for the player to click its targets on the map. */
interface Plan {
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
interface Resolved {
  attack?: { a1: AttrKey; a2: AttrKey; dmg?: number; type?: string; ignores?: boolean };
  heal?: { hp?: number; mp?: number };
  inflict: StatusFx[];
  cure: StatusFx[];
}
interface SupportOut {
  id: string;
  name: string;
  notes: string[];
  manual: ManualFx[];
  failed?: boolean;
}
const mergeFx = (a: Ability, f?: Effect): Resolved => {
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
const isActive = (a: Ability) => a.src === "spell" || a.mp > 0 || a.ip > 0;

type Menu = "root" | "attack" | "spell" | "skill" | "item" | "check";
type Cmd = { el?: string; key: string; label: string; sub?: string; cost?: [string, string][]; off?: string; run: () => void };

const itemId = new URLSearchParams(window.location.search).get("item") ?? "";
const close = () => OBR.popover.close(ACTION_POPOVER_ID).catch(() => undefined);

function Gauge({ kind, label, cur, max }: { kind: "hp" | "mp" | "ip"; label: string; cur: number; max: number }) {
  const pct = max > 0 ? Math.min(100, Math.round((cur / max) * 100)) : 0;
  return (
    <div className={`resource ${kind}`}>
      <div className="resource-top">
        <span className="resource-label">{label}</span>
        <span className="resource-values">
          {cur}/{max}
        </span>
      </div>
      <span className="bar" aria-hidden>
        <span className="bar-fill" style={{ width: `${pct}%` }} />
      </span>
    </div>
  );
}

const PATHS: Record<string, string> = {
  sword: "M19 3l2 2-9.5 9.5-2-2L19 3zM8 13l3 3-3.5 3.5L6 21l-1-1 1.5-1.5L5 17z",
  spell: "M11 2l2.3 6.700L20 11l-6.7 2.300L11 20l-2.3-6.700L2 11l6.7-2.300zM19 3l.9 2.100L22 6l-2.1.9L19 9l-.9-2.100L16 6l2.1-.9z",
  skill: "M4 20c6-1 10-5 11-10l2 1-1 4 5-2c-2 5-8 8-17 7zM15 4l5 2-3 4z",
  dice: "M12 2l9 5v10l-9 5-9-5V7l9-5zm0 5.500L7.3 15.500h9.400L12 7.500z",
  bag: "M9 2h6v2h-1v4.200l4.6 8.100A2.4 2.4 0 0116.5 20h-9a2.4 2.4 0 01-2.1-3.700L10 8.200V4H9V2zM8.2 15h7.600l-2.3-4h-3z",
  shield: "M12 2l8 3v6c0 5-3.5 9-8 11-4.5-2-8-6-8-11V5l8-3z",
};

function Icon({ name }: { name: keyof typeof PATHS }) {
  return (
    <svg viewBox="0 0 24 24" width="100%" height="100%" aria-hidden fill="currentColor" fillRule="evenodd">
      <path d={PATHS[name]} />
    </svg>
  );
}

function ManualButtons({
  id,
  list,
  done,
  off,
  onApply,
}: {
  id: string;
  list: ManualFx[];
  done: string[];
  off: boolean;
  onApply: (id: string, f: ManualFx) => void;
}) {
  const todo = list.filter((f) => !done.includes(`${id}:${f.status}:${f.add}`));
  if (todo.length === 0) return null;
  return (
    <span className="fp-row">
      {todo.map((f) => (
        <button key={`${f.status}:${f.add}`} disabled={off} onClick={() => onApply(id, f)} title="ข้อความสเปลระบุเงื่อนไข ให้ผู้เล่นยืนยันเอง">
          {f.add ? "ติด" : "รักษา"} {STATUS_LABEL[f.status]}
        </button>
      ))}
    </span>
  );
}

export default function ActionApp() {
  const ready = useObrReady();
  const sceneReady = useSceneReady(ready);
  const { player } = usePlayer(ready);
  const tokens = useCharacters(ready && sceneReady);
  const token = tokens.find((t) => t.id === itemId);
  const [menu, setMenu] = useState<Menu>("root");
  const [a1, setA1] = useState<AttrKey>("dex");
  const [a2, setA2] = useState<AttrKey>("ins");
  const [mod, setMod] = useState("0");
  const [last, setLast] = useState<RollEntry>();
  const [busy, setBusy] = useState(false);
  const [claimed, setClaimed] = useState(false);
  const [bondUsed, setBondUsed] = useState(false);
  const [target, setTarget] = useState("");
  const [picking, setPickingState] = useState(false);
  const [rootEl, setRootEl] = useState<HTMLElement | null>(null);
  const [portrait, setPortrait] = useState("");
  const [editPortrait, setEditPortrait] = useState(false);
  const [affinity, setAffinity] = useState<Affinity>("none");
  const [defText, setDefText] = useState("");
  const [dmgText, setDmgText] = useState("0");
  const [appliedId, setAppliedId] = useState("");
  const [plan, setPlan] = useState<Plan>();
  const [picks, setPicks] = useState<string[]>([]);
  const [volley, setVolley] = useState<Outcome[]>();
  const [fx, setFx] = useState<Record<string, Effect>>({});
  const [support, setSupport] = useState<SupportOut[]>();
  const [manualDone, setManualDone] = useState<string[]>([]);
  const inflictRef = useRef<StatusFx[]>([]);
  const casting = useRef(false);
  const volleyRef = useRef<{ ids: string[]; applied: Outcome[] } | undefined>();
  const fireRef = useRef<(ids: string[]) => void>();
  const damageBase = useRef<number | undefined>();
  const damageType = useRef<string | undefined>();
  const magicRoll = useRef(false);
  const ignoresResist = useRef(false);
  const timer = useRef<number>();
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const lastDmg = last?.dmg;
  useEffect(() => {
    if (lastDmg !== undefined) setDmgText(String(lastDmg));
  }, [lastDmg]);

  // The popover is click-through, so keep it only as tall as its content: the transparent
  // rest of the frame would otherwise swallow clicks meant for the map.
  useEffect(() => {
    if (!rootEl) return;
    const fit = () => {
      const h = Math.min(760, Math.max(120, Math.ceil(rootEl.getBoundingClientRect().height) + 6));
      OBR.popover.setHeight(ACTION_POPOVER_ID, h).catch(() => undefined);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(rootEl);
    return () => ro.disconnect();
  }, [rootEl]);

  // Portrait: the token's own picture.
  useEffect(() => {
    if (!ready) return;
    OBR.scene.items
      .getItems([itemId])
      .then((items) => {
        const it = items[0];
        if (it && it.type === "IMAGE") setPortrait((it as Image).image.url);
      })
      .catch(() => undefined);
  }, [ready]);

  // A newly chosen target (or a new roll) pre-fills Defense, or Magic Defense after a spell.
  const tokensRef = useRef(tokens);
  tokensRef.current = tokens;

  // Read every spell / skill / item description ahead of time so the menu can show what each one does.
  const descList = (token?.character.abilities ?? []).map((a) => a.desc ?? "").filter(Boolean).join("|");
  useEffect(() => {
    if (!descList) return;
    let live = true;
    loadDescriptions(descList.split("|")).then((texts) => {
      if (!live) return;
      const next: Record<string, Effect> = {};
      for (const a of tokensRef.current.find((x) => x.id === itemId)?.character.abilities ?? []) {
        if (a.desc && texts[a.desc]) next[a.id] = parseEffect(texts[a.desc]);
      }
      setFx(next);
    });
    return () => {
      live = false;
    };
  }, [descList]);
  const lastId = last?.id;
  useEffect(() => {
    const t = tokensRef.current.find((x) => x.id === target);
    if (!t) return;
    const d = defenseOf(t.character);
    setDefText(String(magicRoll.current ? d.mdef : d.def));
  }, [target, lastId]);

  // Pre-select the target's affinity for the weapon's damage type when the sheet records one.
  useEffect(() => {
    const t = tokensRef.current.find((x) => x.id === target);
    const code = t ? affinityOf(t.character, damageType.current) : undefined;
    setAffinity(code === "vu" ? "vuln" : code === "rs" ? "resist" : code === "im" ? "immune" : code === "ab" ? "absorb" : "none");
  }, [target, lastId]);

  // Click-to-target: while picking, the next token the player selects on the map becomes the target.
  useEffect(() => {
    if (!picking) return;
    return OBR.player.onChange((p) => {
      const id = p.selection?.length === 1 ? p.selection[0] : undefined;
      if (!id || id === itemId || !tokens.some((t) => t.id === id)) return;
      setTarget(id);
      setPickingState(false);
      setPicking(false);
    });
  }, [picking, tokens]);
  useEffect(
    () => () => {
      setPicking(false);
    },
    []
  );
  const togglePick = () => {
    const on = !picking;
    setPickingState(on);
    setPicking(on);
  };

  // Targeting: every token the player clicks on the map joins the target list until the action's limit is reached.
  useEffect(() => {
    if (!plan) return;
    return OBR.player.onChange((p) => {
      const ids = (p.selection ?? []).filter(
        (id) => (plan.support || id !== itemId) && tokensRef.current.some((t) => t.id === id)
      );
      if (ids.length === 0) return;
      setPicks((prev) => {
        const next = [...prev];
        for (const id of ids) if (!next.includes(id) && next.length < plan.max) next.push(id);
        return next.length === prev.length ? prev : next;
      });
    });
  }, [plan]);
  // The last target fills the limit: roll straight away.
  useEffect(() => {
    if (plan && picks.length >= plan.max) fireRef.current?.(picks);
  }, [picks, plan]);

  const c: Character | undefined = token?.character;
  const editable = !!(c && player && canEdit(c, player));
  const sizes = useMemo(() => (c ? effectiveSizes(c.attributes, c.statuses) : undefined), [c]);

  if (!ready || !player) return <main className="app action"><p className="muted">กำลังเชื่อมต่อ…</p></main>;
  if (!c || !sizes) return <main className="app action"><p className="muted">ไม่พบตัวละครบนโทเค็นนี้</p></main>;

  const pv = { zoom: c.portrait?.zoom ?? 1, x: c.portrait?.x ?? 0, y: c.portrait?.y ?? 0 };
  const pic = c.portrait?.url || portrait;
  const setPv = (patch: Partial<NonNullable<Character["portrait"]>>) => {
    if (!editable) return;
    updateCharacter(itemId, (n) => {
      const cur = n.portrait ?? { zoom: 1, x: 0, y: 0 };
      n.portrait = { ...cur, ...patch };
      if (!n.portrait.url) delete n.portrait.url;
    }).catch(() => undefined);
  };

  const toInt = (s: string) => (Number.isFinite(Number(s)) ? Math.trunc(Number(s)) : 0);

  // Send a roll to the table, then reveal it in this window once the 3D dice have settled.
  const publish = async (entry: RollEntry, track?: string) => {
    setBusy(true);
    sendRoll(entry, track).catch(() => undefined);
    try {
      await pushRoll(entry);
    } catch {
      await OBR.notification.show("ส่งผลทอยให้คนอื่นไม่สำเร็จ", "WARNING");
    }
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      setLast(entry);
      setBusy(false);
      if (volleyRef.current) void settle(entry);
    }, overlayEnabled() ? REVEAL_MS : 0);
  };

  const roll = async (
    label: string,
    attrs: [AttrKey, AttrKey],
    modifier: number,
    opts: { base?: number; dtype?: string; magic?: boolean; ignores?: boolean; targets?: string[]; dl?: number; inflict?: StatusFx[] } = {}
  ) => {
    if (busy || !editable) return;
    const dieSizes: [DieSize, DieSize] = [sizes[attrs[0]], sizes[attrs[1]]];
    const thrown = throwDice(dieSizes);
    const queue = [...thrown.values];
    const result: CheckResult = runCheck(
      { attrs, sizes: dieSizes, modifier, damageBase: opts.base, dl: opts.dl },
      () => queue.shift() ?? 1
    );
    volleyRef.current = opts.targets?.length ? { ids: opts.targets, applied: [] } : undefined;
    inflictRef.current = opts.inflict ?? [];
    setVolley(undefined);
    setSupport(undefined);
    setManualDone([]);
    damageBase.current = opts.base;
    damageType.current = opts.dtype;
    magicRoll.current = !!opts.magic;
    ignoresResist.current = !!opts.ignores;
    setClaimed(false);
    setBondUsed(false);
    await publish(
      makeEntry(result, { who: player.name, whoId: player.id, char: c.name, label }),
      encodeTrack(thrown.track)
    );
  };

  // Compare the roll with every target's Defense, then take (or give back) the HP. A Trait or Bond re-roll
  // first returns what the earlier result took, so the final result is what stays applied.
  const settle = async (entry: RollEntry) => {
    const v = volleyRef.current;
    if (!v) return;
    const flags = { magic: magicRoll.current, dtype: damageType.current, ignores: ignoresResist.current };
    const outs: Outcome[] = [];
    for (const id of v.ids) {
      const t = tokensRef.current.find((x) => x.id === id);
      if (!t) continue;
      const prev = v.applied.find((a) => a.id === id);
      const o = computeOutcome(entry, id, t.character, flags);
      try {
        await updateCharacter(id, (n) => {
          // Give back statuses the earlier result added, then apply the ones this result earns.
          if (prev) for (const st of prev.added ?? []) n.statuses[st] = false;
          const added: StatusKey[] = [];
          const manual: ManualFx[] = [];
          if (o.hit) {
            for (const f of inflictRef.current) {
              if (n.statuses[f.status]) continue;
              if (f.auto) {
                n.statuses[f.status] = true;
                added.push(f.status);
              } else manual.push({ status: f.status, add: true });
            }
          }
          o.added = added;
          o.manual = manual;
          const start = n.hp.current;
          if (prev && !prev.failed) n.hp.current = Math.min(n.hp.max, Math.max(0, n.hp.current + prev.delta));
          const base = n.hp.current;
          n.hp.current = Math.min(n.hp.max, Math.max(0, base - o.delta));
          o.hpBefore = prev && !prev.failed ? prev.hpBefore : start;
          o.hpAfter = n.hp.current;
          o.delta = base - n.hp.current;
        });
      } catch {
        o.failed = true;
      }
      outs.push(o);
    }
    v.applied = outs;
    setVolley(outs);
    const text = outs
      .map((o) => {
        const st = o.added?.length ? ` +${o.added.map((k) => STATUS_LABEL[k]).join("/")}` : "";
        return (!o.hit ? `${o.name}: พลาด` : o.delta < 0 ? `${o.name}: ฟื้น ${-o.delta}` : `${o.name}: -${o.delta} HP`) + st;
      })
      .join(" · ");
    OBR.notification.show(`${entry.char} ${entry.label.replace(/^โจมตี: /, "")} → ${text}`, "DEFAULT").catch(() => undefined);
  };

  const begin = (p: Plan, auto?: string[]) => {
    if (busy || !editable) return;
    if (auto) return void fire(auto, p);
    setPlan(p);
    setPicks([]);
    setPicking(true);
  };
  const cancelPlan = () => {
    setPlan(undefined);
    setPicks([]);
    setPicking(false);
  };
  const fire = async (ids: string[], given?: Plan) => {
    const p = given ?? plan;
    if (!p || busy) return;
    setPlan(undefined);
    setPicks([]);
    setPicking(false);
    if (p.cost) {
      const a = p.cost;
      await updateCharacter(itemId, (n) => {
        n.mp.current = Math.max(0, n.mp.current - a.mp);
        n.ip.current = Math.max(0, n.ip.current - a.ip);
      }).catch(() => undefined);
    }
    if (p.support) return applySupport(p, ids);
    const only = ids.length === 1 ? tokensRef.current.find((t) => t.id === ids[0]) : undefined;
    const dl = only ? (p.opts.magic ? defenseOf(only.character).mdef : defenseOf(only.character).def) : undefined;
    await roll(p.label, p.attrs, p.modifier, { ...p.opts, targets: ids, dl });
  };
  // Heal / cleanse / buff: no dice, apply the effect to every chosen target.
  const applySupport = async (p: Plan, ids: string[]) => {
    const sup = p.support;
    if (!sup) return;
    const outs: SupportOut[] = [];
    for (const id of ids) {
      const t = tokensRef.current.find((x) => x.id === id);
      if (!t) continue;
      const o: SupportOut = { id, name: t.character.name, notes: [], manual: [] };
      try {
        await updateCharacter(id, (n) => {
          const notes: string[] = [];
          const manual: ManualFx[] = [];
          if (sup.heal?.hp) {
            const b = n.hp.current;
            n.hp.current = Math.min(n.hp.max, b + sup.heal.hp);
            notes.push(`ฟื้น HP ${b}→${n.hp.current}`);
          }
          if (sup.heal?.mp) {
            const b = n.mp.current;
            n.mp.current = Math.min(n.mp.max, b + sup.heal.mp);
            notes.push(`ฟื้น MP ${b}→${n.mp.current}`);
          }
          for (const f of sup.cure) {
            if (!n.statuses[f.status]) continue;
            if (f.auto) {
              n.statuses[f.status] = false;
              notes.push(`หาย ${STATUS_LABEL[f.status]}`);
            } else manual.push({ status: f.status, add: false });
          }
          for (const f of sup.inflict) {
            if (n.statuses[f.status]) continue;
            if (f.auto) {
              n.statuses[f.status] = true;
              notes.push(`ติด ${STATUS_LABEL[f.status]}`);
            } else manual.push({ status: f.status, add: true });
          }
          o.notes = notes;
          o.manual = manual;
        });
      } catch {
        o.failed = true;
      }
      outs.push(o);
    }
    volleyRef.current = undefined;
    setLast(undefined);
    setVolley(undefined);
    setManualDone([]);
    setSupport(outs);
    OBR.notification
      .show(`${c.name} ใช้ ${p.label} → ${outs.map((o) => `${o.name}${o.notes.length ? `: ${o.notes.join(", ")}` : ""}`).join(" · ")}`, "DEFAULT")
      .catch(() => undefined);
  };

  // A status change the rules text left to the player ("if...", "must fail a check"): one button per target.
  const applyManual = async (id: string, f: ManualFx) => {
    setManualDone((d) => [...d, `${id}:${f.status}:${f.add}`]);
    await updateCharacter(id, (n) => void (n.statuses[f.status] = f.add)).catch(() => undefined);
  };
  fireRef.current = (ids) => void fire(ids);

  const spendFp = () =>
    updateCharacter(itemId, (n) => void (n.fabulaPoints = Math.max(0, n.fabulaPoints - 1))).catch(() => undefined);
  const canSpend = editable && !busy && c.fabulaPoints >= 1;

  // Rebuild the result from given dice values (keeps crit/fumble/damage rules in one place).
  const rebuild = (e: RollEntry, dice: [number, number], mod: number, label: string, dl = e.dl) => {
    const queue = [...dice];
    const r = runCheck(
      { attrs: e.a, sizes: e.s, modifier: mod, dl, damageBase: damageBase.current },
      () => queue.shift() ?? 1
    );
    return makeEntry(r, { who: e.who, whoId: e.whoId, char: e.char, label });
  };
  const baseLabel = (l: string) => l.replace(/ \((Trait|Bond[^)]*)\)$/, "");

  // Invoke a Trait (1 FP): reroll one or both dice. The new results replace the old ones; not allowed after a fumble.
  const trait = async (which: 0 | 1 | 2) => {
    if (!last || !canSpend || last.fumble) return;
    const dice: [number, number] = [...last.d];
    if (which !== 1) dice[0] = secureRng(last.s[0]);
    if (which !== 0) dice[1] = secureRng(last.s[1]);
    await spendFp();
    await publish(rebuild(last, dice, last.mod, `${baseLabel(last.label)} (Trait)`));
  };

  // Invoke a Bond (1 FP): add the bond's strength to the result. Once per Check, not after a fumble.
  const bond = async (name: string, strength: number) => {
    if (!last || !canSpend || bondUsed || last.fumble) return;
    setBondUsed(true);
    await spendFp();
    await publish(rebuild(last, last.d, last.mod + strength, `${baseLabel(last.label)} (Bond ${name} +${strength})`));
  };

  // Compare the result with the target's DEF/MDEF (a fumble always misses, a critical always hits).
  const checkHit = () => {
    const n = Number(defText);
    if (!last || defText.trim() === "" || !Number.isFinite(n)) return;
    setLast({ ...rebuild(last, last.d, last.mod, last.label, Math.trunc(n)), id: last.id, t: last.t });
  };

  const targets = tokens.filter((t) => t.id !== itemId);
  const targetTok = targets.find((t) => t.id === target);
  const mayHurt = !!(targetTok && canEdit(targetTok.character, player));
  const dmgAmount = Math.max(0, Math.trunc(Number(dmgText)) || 0);
  // Affinities (core rulebook): resistance halves (rounded down here), vulnerability doubles, immunity ignores,
  // absorption turns the damage into healing.
  const ignored = ignoresResist.current && affinity === "resist";
  const effective =
    affinity === "resist" && !ignored
      ? Math.floor(dmgAmount / 2)
      : affinity === "vuln"
        ? dmgAmount * 2
        : affinity === "immune"
          ? 0
          : dmgAmount;
  const applyDamage = async () => {
    if (!last || !targetTok || !mayHurt || dmgAmount <= 0 || appliedId === last.id) return;
    if (effective <= 0 && affinity !== "absorb") return;
    setAppliedId(last.id);
    await updateCharacter(targetTok.id, (n) => {
      n.hp.current =
        affinity === "absorb"
          ? Math.min(n.hp.max, n.hp.current + dmgAmount)
          : Math.max(0, n.hp.current - effective);
    }).catch(() => undefined);
    const note = affinity === "none" ? "" : ` (${AFFINITY_LABEL[affinity].split(" ")[0]})`;
    OBR.notification
      .show(
        affinity === "absorb"
          ? `${targetTok.character.name} ดูดซับดาเมจ ${dmgAmount} จาก ${c.name} ฟื้น HP`
          : `${c.name} ทำดาเมจ ${effective} ใส่ ${targetTok.character.name}${note}`,
        "DEFAULT"
      )
      .catch(() => undefined);
  };

  const claimFumble = () => {
    if (!editable || claimed) return;
    setClaimed(true);
    updateCharacter(itemId, (n) => void (n.fabulaPoints += 1)).catch(() => undefined);
  };

  // Bond strength = number of emotions in the bond (1-3). Feelings are free text, so count separators.
  const strengthOf = (feelings: string) =>
    Math.min(3, Math.max(1, feelings.split(/[,/;·&+]|\s{2,}/).filter((t) => t.trim()).length));

  const lack = (a: Ability) =>
    c.mp.current < a.mp ? `MP ไม่พอ (ต้อง ${a.mp})` : c.ip.current < a.ip ? `IP ไม่พอ (ต้อง ${a.ip})` : "";

  const useAbility = (a: Ability) => {
    if (!editable || lack(a)) return;
    updateCharacter(itemId, (n) => {
      n.mp.current = Math.max(0, n.mp.current - a.mp);
      n.ip.current = Math.max(0, n.ip.current - a.ip);
    }).catch(() => undefined);
    const cost = [a.mp ? `MP -${a.mp}` : "", a.ip ? `IP -${a.ip}` : ""].filter(Boolean).join(" · ");
    OBR.notification.show(`${c.name} ใช้ ${a.name}${cost ? ` (${cost})` : ""}`, "DEFAULT").catch(() => undefined);
    close();
  };

  // Offensive spells: pay the cost, then roll the spell's own check (target's MDEF, magic precision bonus).
  // Work out what an ability does (reading its rules text when it has not been loaded yet), then either
  // roll an attack at chosen targets, apply a heal / status effect to them, or just spend the cost.
  const resolveFx = async (a: Ability): Promise<Resolved> => {
    let f = fx[a.id];
    if (!f && a.desc) f = parseEffect((await loadDescriptions([a.desc]))[a.desc]);
    return mergeFx(a, f);
  };
  const activate = async (a: Ability) => {
    if (!editable || busy || casting.current || lack(a)) return;
    casting.current = true;
    let r: Resolved;
    try {
      r = await resolveFx(a);
    } finally {
      casting.current = false;
    }
    if (r.attack) {
      if (r.attack.dmg === undefined) {
        OBR.notification.show(`${a.name}: ไม่พบดาเมจพื้นฐานของสเปลนี้ ใช้ HR+0`, "WARNING").catch(() => undefined);
      }
      return begin({
        label: a.name,
        attrs: [r.attack.a1, r.attack.a2],
        modifier: c.mods?.magicPrec ?? c.npc?.magic ?? 0,
        max: maxTargets(a.note),
        opts: { base: r.attack.dmg ?? 0, dtype: r.attack.type, magic: true, ignores: r.attack.ignores, inflict: r.inflict },
        cost: a,
      });
    }
    if (isActive(a) && (r.heal || r.inflict.length > 0 || r.cure.length > 0)) {
      const self = /^\s*(self|you)\b/i.test(a.note ?? "");
      return begin(
        {
          label: a.name,
          attrs: ["ins", "wlp"],
          modifier: 0,
          max: self ? 1 : maxTargets(a.note),
          opts: {},
          cost: a,
          support: { heal: r.heal, inflict: r.inflict, cure: r.cure },
        },
        self ? [itemId] : undefined
      );
    }
    useAbility(a);
  };

  const guard = () => {
    if (!editable) return;
    OBR.notification
      .show(`${c.name} ใช้ Guard: ต้านทานดาเมจทุกประเภท, +2 ผล Opposed Check, คุ้มกันเป้าหมายจากการโจมตีระยะประชิดได้ 1 ตัว (จนถึงต้นเทิร์นหน้า)`, "DEFAULT").catch(() => undefined);
    close();
  };

  const weapons = c.gear.filter((g) => g.kind === "weapon");
  const equipped = weapons.filter((w) => w.equipped);
  const shown = equipped.length > 0 ? equipped : weapons.slice(0, 3);
  const abilities = c.abilities ?? [];
  const spells = abilities.filter((a) => a.src === "spell");
  const skills = abilities.filter((a) => a.src === "skill" || a.src === "custom");
  const items = abilities.filter((a) => a.src === "item");

  // Weapon accuracy plus the sheet's flat precision bonus for melee or ranged attacks.
  const precOf = (w: (typeof weapons)[number]) =>
    (w.prec ?? 0) + (w.melee ? (c.mods?.meleePrec ?? 0) : w.ranged ? (c.mods?.rangedPrec ?? 0) : 0);

  const weaponRoll = (w: (typeof shown)[number]) => {
    const attrs: [AttrKey, AttrKey] | undefined = w.att1 && w.att2 ? [w.att1, w.att2] : undefined;
    if (attrs)
      begin({
        label: `โจมตี: ${w.name}`,
        attrs,
        modifier: precOf(w),
        max: 1,
        opts: { base: w.damage ?? 0, dtype: w.damageType, ignores: w.ignoresResist },
      });
  };
  const attack = () => {
    const only = shown[0];
    if (shown.length === 1 && only && only.att1 && only.att2) weaponRoll(only);
    else setMenu("attack");
  };

  const go = (m: Menu) => {
    if (m === "spell" && spells.length === 0) return;
    if (m === "skill" && skills.length === 0) return;
    if (m === "item" && items.length === 0) return;
    setMenu(m);
  };

  // Q / E / X / C / D shortcuts on the main wheel; Up/Down move the cursor in lists; Esc goes back.
  const onKey = (e: React.KeyboardEvent) => {
    const tag = (e.target as HTMLElement).tagName;
    if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") return;
    if (e.key === "Escape") {
      if (plan) return cancelPlan();
      if (picking) return togglePick();
      return menu === "root" ? void close() : setMenu("root");
    }
    if (plan) return;
    if (menu === "root") {
      const k = e.key.toLowerCase();
      if (k === "q") return go("spell");
      if (k === "e") return go("skill");
      if (k === "x") return go("item");
      if (k === "c") return go("check");
      if (k === "d") return guard();
      if (k === "a") return attack();
    }
    if (menu !== "root" && menu !== "check" && /^[1-9]$/.test(e.key)) {
      const btn = list.current?.querySelectorAll<HTMLButtonElement>("button.command-main")[Number(e.key) - 1];
      if (btn && !btn.disabled) btn.click();
      return;
    }
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    const btns = Array.from(list.current?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)") ?? []);
    if (btns.length === 0) return;
    e.preventDefault();
    const at = btns.indexOf(document.activeElement as HTMLButtonElement);
    const next = e.key === "ArrowDown" ? (at + 1) % btns.length : (at - 1 + btns.length) % btns.length;
    btns[next]?.focus();
  };

  const abilityCmds = (src: Ability[]): Cmd[] =>
    src.map((a) => {
      const r = mergeFx(a, fx[a.id]);
      const bits: string[] = [];
      if (r.attack) {
        bits.push(`ทอย ${ATTR_LABEL[r.attack.a1]}+${ATTR_LABEL[r.attack.a2]}${r.attack.dmg !== undefined ? ` · HR+${r.attack.dmg}` : ""}`);
      }
      if (isActive(a)) {
        if (!r.attack && r.heal?.hp) bits.push(`ฟื้น HP ${r.heal.hp}`);
        if (!r.attack && r.heal?.mp) bits.push(`ฟื้น MP ${r.heal.mp}`);
        if (r.inflict.length) bits.push(`ติด ${r.inflict.map((f) => STATUS_LABEL[f.status]).join("/")}`);
        if (!r.attack && r.cure.length) bits.push(`รักษา ${r.cure.map((f) => STATUS_LABEL[f.status]).join("/")}`);
      }
      return {
        key: a.id,
        label: a.name,
        el: r.attack?.type,
        sub: [a.note, ...bits].filter(Boolean).join(" · ") || undefined,
        off: lack(a),
        cost: [
          ...(a.mp > 0 ? ([["mp", `MP ${a.mp}`]] as [string, string][]) : []),
          ...(a.ip > 0 ? ([["ip", `IP ${a.ip}`]] as [string, string][]) : []),
          ...(a.mp === 0 && a.ip === 0 ? ([["free", "ฟรี"]] as [string, string][]) : []),
        ],
        run: () => void activate(a),
      };
    });

  let title = "";
  let cmds: Cmd[] = [];
  if (menu === "attack") {
    title = "โจมตี";
    cmds = shown.map((w) => {
      const ok = !!(w.att1 && w.att2);
      return {
        key: w.name,
        label: w.name,
        el: w.damageType,
        sub: ok ? `${ATTR_LABEL[w.att1!]}+${ATTR_LABEL[w.att2!]} · HR+${w.damage ?? 0}` : "ไม่มีข้อมูล attribute",
        off: ok ? "" : "x",
        run: () => weaponRoll(w),
      };
    });
  } else if (menu === "spell") {
    title = "สเปล";
    cmds = abilityCmds(spells);
  } else if (menu === "item") {
    title = "ไอเทม";
    cmds = abilityCmds(items);
  } else if (menu === "skill") {
    title = "สกิล";
    cmds = abilityCmds(skills);
  } else if (menu === "check") {
    title = "เช็ก";
  }
  const off = busy || !editable;

  return (
    <main className="app action" onKeyDown={onKey} ref={setRootEl}>
      <section className="party">
        <div className="party-top">
          <button
            className={`portrait${editPortrait ? " on" : ""}`}
            aria-label="ปรับรูปตัวละคร"
            title="กดเพื่อปรับรูป"
            onClick={() => setEditPortrait((v) => !v)}
          >
            {pic ? (
              <img src={pic} alt="" style={{ transform: `translate(${pv.x}%, ${pv.y}%) scale(${pv.zoom})` }} />
            ) : (
              <span>{c.name.slice(0, 1)}</span>
            )}
          </button>
          <div className="party-info">
            <strong className="party-name">{c.name}</strong>
            <span className="small party-sub">
              Lv {c.level} · FP {c.fabulaPoints}
            </span>
            <span className="party-def">
              <span className="gem free">DEF {defenseOf(c).def}</span>
              <span className="gem free">MDEF {defenseOf(c).mdef}</span>
            </span>
          </div>
          <button className="x-close" aria-label="ปิดเมนู (Esc)" title="ปิด (Esc)" onClick={close}>
            ✕
          </button>
        </div>
        <div className="action-gauges">
          <Gauge kind="hp" label="HP" cur={c.hp.current} max={c.hp.max} />
          <Gauge kind="mp" label="MP" cur={c.mp.current} max={c.mp.max} />
          <Gauge kind="ip" label="IP" cur={c.ip.current} max={c.ip.max} />
        </div>
        {STATUS_ORDER.some((k) => c.statuses[k]) && (
          <div className="st-row">
            {STATUS_ORDER.filter((k) => c.statuses[k]).map((k) => (
              <span key={k} className={`st-chip st-${k}${k.endsWith("Up") ? " up" : ""}`}>
                <StatusIcon status={k} size={16} className="st-ico" />
                {STATUS_LABEL[k]}
              </span>
            ))}
          </div>
        )}
      </section>

      {editPortrait && (
        <section className="sub-panel portrait-edit">
          <h3>ปรับรูป</h3>
          {!editable && <p className="small muted">ปรับได้เฉพาะเจ้าของตัวละครหรือ GM</p>}
          {(
            [
              ["ซูม", "zoom", 1, 4, 0.05],
              ["ซ้าย–ขวา", "x", -50, 50, 1],
              ["บน–ล่าง", "y", -50, 50, 1],
            ] as const
          ).map(([label, key, min, max, step]) => (
            <label key={key} className="field">
              {label}
              <input
                type="range"
                min={min}
                max={max}
                step={step}
                value={pv[key]}
                disabled={!editable}
                onChange={(e) => setPv({ [key]: Number(e.target.value) })}
              />
            </label>
          ))}
          <label className="field">
            ลิงก์รูปของตัวเอง (เว้นว่าง = ใช้รูปโทเค็น)
            <input
              className="text-input"
              placeholder="https://…"
              maxLength={500}
              defaultValue={c.portrait?.url ?? ""}
              disabled={!editable}
              onBlur={(e) => setPv({ url: e.target.value.trim() })}
            />
          </label>
          <div className="fp-row">
            <button disabled={!editable} onClick={() => updateCharacter(itemId, (n) => void delete n.portrait).catch(() => undefined)}>
              รีเซ็ต
            </button>
            <button className="primary" onClick={() => setEditPortrait(false)}>
              เสร็จ
            </button>
          </div>
        </section>
      )}

      {!editable && <p className="small hint">ตัวละครนี้ไม่ใช่ของคุณ ใช้คำสั่งไม่ได้</p>}

      {plan ? (
        <section className="sub-panel target-panel">
          <h3>
            {plan.support ? "เลือกเป้าหมายที่จะใช้" : "เลือกเป้าหมาย"} {picks.length}/{plan.max}
          </h3>
          <p className="small muted">
            <ElementIcon type={plan.opts.dtype} size={16} /> {plan.label.replace(/^โจมตี: /, "")} · คลิกโทเค็นบนแผนที่
            {plan.max > 1
              ? ` ได้สูงสุด ${plan.max} ตัว (ครบแล้ว${plan.support ? "ใช้" : "ทอย"}เอง หรือกดปุ่มก่อนก็ได้)`
              : plan.support
                ? " แล้วใช้ทันที"
                : " แล้วทอยทันที"}
          </p>
          <ul className="plain target-list">
            {picks.map((id) => {
              const t = tokens.find((x) => x.id === id);
              if (!t) return null;
              const d = defenseOf(t.character);
              return (
                <li key={id} className="tchip">
                  <span>
                    ◎ {t.character.name}{" "}
                    <small>
                      HP {t.character.hp.current}/{t.character.hp.max}
                      {!plan.support && ` · ${plan.opts.magic ? "MDEF" : "DEF"} ${plan.opts.magic ? d.mdef : d.def}`}
                    </small>
                  </span>
                  <button className="link" aria-label={`เอา ${t.character.name} ออก`} onClick={() => setPicks((p) => p.filter((x) => x !== id))}>
                    ✕
                  </button>
                </li>
              );
            })}
          </ul>
          <details>
            <summary className="small">หรือเลือกจากรายการ</summary>
            <select
              value=""
              onChange={(e) => {
                const v = e.target.value;
                if (v) setPicks((p) => (p.includes(v) || p.length >= plan.max ? p : [...p, v]));
              }}
              aria-label="เพิ่มเป้าหมายจากรายการ"
            >
              <option value="">— เพิ่มเป้าหมาย —</option>
              {(plan.support ? tokens : targets)
                .filter((t) => !picks.includes(t.id))
                .map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.character.name} (HP {t.character.hp.current}/{t.character.hp.max})
                  </option>
                ))}
            </select>
          </details>
          <div className="fp-row">
            <button className="primary" disabled={picks.length === 0 || busy} onClick={() => fire(picks)}>
              {plan.support ? "ใช้เลย" : "ทอยเลย"} ({picks.length} เป้า)
            </button>
            {plan.support && !picks.includes(itemId) && (
              <button disabled={busy || picks.length >= plan.max} onClick={() => setPicks((p) => [...p, itemId])}>
                ตัวเอง
              </button>
            )}
            {!plan.support && (
              <button disabled={busy} onClick={() => fire([])} title="ทอยโดยไม่หัก HP อัตโนมัติ ใช้ช่องตรวจโดน/พลาดเอง">
                ไม่เลือกเป้า
              </button>
            )}
          </div>
          <button className="link back" onClick={cancelPlan}>
            ◀ ยกเลิก (Esc)
          </button>
        </section>
      ) : menu === "root" ? (
        <div className="wheel">
          <button className="badge x" disabled={off || items.length === 0} onClick={() => go("item")}>
            <span className="orb"><Icon name="bag" /></span>
            <span className="b-label">ไอเทม {items.length > 0 && <small>{items.length}</small>}</span>
            <kbd>X</kbd>
          </button>
          <button className="attack-bar" disabled={off} onClick={attack} autoFocus>
            <span className="diamond"><span className="unrot"><Icon name="sword" /></span></span>
            <span className="atk-name">โจมตี</span>
            <kbd>A</kbd>
          </button>
          <div className="badge-row">
            <button className="badge q" disabled={off || spells.length === 0} onClick={() => go("spell")}>
              <span className="orb"><Icon name="spell" /></span>
              <span className="b-label">สเปล {spells.length > 0 && <small>{spells.length}</small>}</span>
              <kbd>Q</kbd>
            </button>
            <button className="badge e" disabled={off || skills.length === 0} onClick={() => go("skill")}>
              <span className="orb"><Icon name="skill" /></span>
              <span className="b-label">สกิล {skills.length > 0 && <small>{skills.length}</small>}</span>
              <kbd>E</kbd>
            </button>
            <button className="badge c" disabled={off} onClick={() => go("check")}>
              <span className="orb"><Icon name="dice" /></span>
              <span className="b-label">เช็ก</span>
              <kbd>C</kbd>
            </button>
          </div>
          <button className="defend-bar" disabled={off} onClick={guard}>
            <span className="d-icon"><Icon name="shield" /></span>
            <span>ป้องกัน (Guard)</span>
            <kbd>D</kbd>
          </button>
        </div>
      ) : (
        <section className="sub-panel">
          <h3>{title}</h3>
          {menu === "check" ? (
            <div>
              <div className="row two">
                {([a1, a2] as AttrKey[]).map((v, i) => (
                  <select
                    key={i}
                    value={v}
                    aria-label={`เต๋าลูกที่ ${i + 1}`}
                    onChange={(e) => (i === 0 ? setA1 : setA2)(e.target.value as AttrKey)}
                  >
                    {ATTR_ORDER.map((k) => (
                      <option key={k} value={k}>
                        {ATTR_LABEL[k]} (d{sizes[k]})
                      </option>
                    ))}
                  </select>
                ))}
              </div>
              <label className="field">
                โบนัส/โทษ
                <input className="text-input" inputMode="numeric" value={mod} onChange={(e) => setMod(e.target.value)} />
              </label>
              <button className="primary" disabled={off} onClick={() => roll("Check", [a1, a2], toInt(mod))}>
                ทอย {ATTR_LABEL[a1]} + {ATTR_LABEL[a2]}
              </button>
            </div>
          ) : cmds.length === 0 ? (
            <p className="muted small">ยังไม่มีอาวุธ ไปติ๊ก equipped ในแท็บอุปกรณ์ของชีท</p>
          ) : (
            <ul className="plain command-list" ref={list}>
              {cmds.map((m) => (
                <li key={m.key} className={`command${m.off || off ? " off" : ""}`}>
                  <div className="command-row">
                    <button
                      className="command-main"
                      disabled={off || !!m.off}
                      title={m.off && m.off !== "x" ? m.off : undefined}
                      onClick={m.run}
                      autoFocus={m === cmds[0]}
                    >
                      <span className="command-name">
                        <span className="cmd-no">{cmds.indexOf(m) + 1}</span>
                        {m.label}
                        <ElementIcon type={m.el} size={16} className="el-ico" />
                      </span>
                      {m.sub && <span className="muted small">{m.sub}</span>}
                    </button>
                    {m.cost && (
                      <span className="costs">
                        {m.cost.map(([k, t]) => (
                          <span key={k} className={`gem ${k}`}>
                            {t}
                          </span>
                        ))}
                      </span>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
          <button className="link back" onClick={() => setMenu("root")}>
            ◀ ย้อนกลับ (Esc)
          </button>
        </section>
      )}

      {support && (
        <section className="sub-panel">
          <h3>ผลต่อเป้าหมาย</h3>
          <div className="fp-menu volley">
            <ul className="plain">
              {support.map((o) => (
                <li key={o.id} className={o.failed ? "bad" : "hit"}>
                  <b>{o.name}</b>
                  <span>{o.failed ? "แก้ไม่ได้ (ห้องไม่อนุญาต?) ให้ GM แก้เอง" : o.notes.join(" · ") || "ไม่มีผลต่อเป้าหมายนี้"}</span>
                  <ManualButtons id={o.id} list={o.manual} done={manualDone} off={off} onApply={applyManual} />
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      {last && (
        <section className="sub-panel">
          <h3>ผลล่าสุด</h3>
          <RollCard e={last} />
          {volley && (
            <div className="fp-menu volley">
              <span className="small muted">ผลต่อเป้าหมาย (หัก HP ให้อัตโนมัติแล้ว)</span>
              <ul className="plain">
                {volley.map((o) => (
                  <li key={o.id} className={o.failed ? "bad" : o.hit ? "hit" : "miss"}>
                    <b>{o.name}</b> <small>{o.defLabel} {o.def}</small>
                    {o.aff && <ElementIcon type={damageType.current} size={14} />}
                    <span>
                      {o.failed
                        ? "แก้ HP ไม่ได้ (ห้องไม่อนุญาต?) ให้ GM หักเอง"
                        : !o.hit
                          ? "พลาด"
                          : o.aff === "im"
                            ? "โดน แต่ภูมิคุ้มกัน (0)"
                            : o.delta < 0
                              ? `ดูดซับ ฟื้น ${-o.delta} · HP ${o.hpBefore}→${o.hpAfter}`
                              : o.dmg > 0
                                ? `โดน ดาเมจ ${o.delta}${o.aff === "rs" ? " (ต้านทาน)" : o.aff === "vu" ? " (อ่อนแอ ×2)" : ""} · HP ${o.hpBefore}→${o.hpAfter}`
                                : "โดน"}
                    </span>
                    {(o.added?.length ?? 0) > 0 && <span className="small">ติด {o.added!.map((k) => STATUS_LABEL[k]).join(", ")}</span>}
                    <ManualButtons id={o.id} list={o.manual ?? []} done={manualDone} off={off} onApply={applyManual} />
                  </li>
                ))}
              </ul>
              <span className="small muted">ใช้ Trait/Bond ต่อได้ ระบบจะคืน HP ผลเดิมแล้วคิดใหม่ให้</span>
            </div>
          )}
          {last.dmg !== undefined && !volleyRef.current && (
            <div className="fp-menu">
              <span className="small muted">เป้าหมาย</span>
              <button className={picking ? "primary" : undefined} onClick={togglePick}>
                {picking ? "คลิกโทเค็นเป้าหมายบนแผนที่… (กดอีกครั้งเพื่อยกเลิก)" : targetTok ? "เปลี่ยนเป้าหมาย (คลิกโทเค็น)" : "เลือกเป้าหมาย (คลิกโทเค็นบนแผนที่)"}
              </button>
              {targetTok && (
                <span className="target-card">
                  ◎ {targetTok.character.name}{" "}
                  <small>
                    HP {targetTok.character.hp.current}/{targetTok.character.hp.max}
                  </small>
                </span>
              )}
              <details>
                <summary className="small">หรือเลือกจากรายการ</summary>
                <select value={target} onChange={(e) => setTarget(e.target.value)} aria-label="เลือกเป้าหมายจากรายการ">
                  <option value="">— เลือกเป้าหมาย —</option>
                  {targets.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.character.name} (HP {t.character.hp.current}/{t.character.hp.max})
                    </option>
                  ))}
                </select>
              </details>
              <div className="fp-row">
                <input
                  className="text-input"
                  inputMode="numeric"
                  placeholder="DEF/MDEF"
                  value={defText}
                  onChange={(e) => setDefText(e.target.value)}
                  aria-label="DEF หรือ MDEF ของเป้าหมาย"
                />
                <button onClick={checkHit} disabled={defText.trim() === ""}>
                  ตรวจโดน/พลาด
                </button>
              </div>
              {targetTok && (
                <div className="fp-row">
                  <button onClick={() => setDefText(String(defenseOf(targetTok.character).def))}>
                    DEF {defenseOf(targetTok.character).def}
                  </button>
                  <button onClick={() => setDefText(String(defenseOf(targetTok.character).mdef))}>
                    MDEF {defenseOf(targetTok.character).mdef}
                  </button>
                </div>
              )}
              <div className="fp-row">
                <input
                  className="text-input"
                  inputMode="numeric"
                  value={dmgText}
                  onChange={(e) => setDmgText(e.target.value)}
                  aria-label="ดาเมจที่จะหัก"
                />
                <select
                  value={affinity}
                  onChange={(e) => setAffinity(e.target.value as Affinity)}
                  aria-label="ความสัมพันธ์ต่อประเภทดาเมจของเป้าหมาย"
                >
                  {(Object.keys(AFFINITY_LABEL) as Affinity[]).map((k) => (
                    <option key={k} value={k}>
                      {AFFINITY_LABEL[k]}
                    </option>
                  ))}
                </select>
              </div>
              <div className="fp-row">
                <button
                  className="primary"
                  disabled={
                    !targetTok ||
                    !mayHurt ||
                    dmgAmount <= 0 ||
                    appliedId === last.id ||
                    (effective <= 0 && affinity !== "absorb")
                  }
                  onClick={applyDamage}
                >
                  {appliedId === last.id ? "หักแล้ว" : affinity === "absorb" ? "ฟื้น HP เป้าหมาย" : `หัก HP ${effective}`}
                </button>
              </div>
              {ignored && <span className="small muted">สเปลนี้ไม่สนความต้านทาน จึงคิดดาเมจเต็ม</span>}
              {targetTok && !mayHurt && (
                <span className="small muted">แก้ HP ตัวละครนี้ได้เฉพาะเจ้าของหรือ GM</span>
              )}
              <span className="small muted">ดาเมจเริ่มต้น = HR + ดาเมจอาวุธ ปรับเองได้ (ต้านทาน/อ่อนแอ/โบนัสสกิล)</span>
            </div>
          )}
          {editable && (
            <div className="fp-menu">
              <span className="small muted">Fabula Points: {c.fabulaPoints} (ใช้ 1 แต้มต่อครั้ง)</span>
              <div className="fp-row">
                <button disabled={!canSpend || last.fumble} onClick={() => trait(0)}>
                  Trait: ทอย d{last.s[0]} ใหม่
                </button>
                <button disabled={!canSpend || last.fumble} onClick={() => trait(1)}>
                  Trait: ทอย d{last.s[1]} ใหม่
                </button>
              </div>
              <button disabled={!canSpend || last.fumble} onClick={() => trait(2)}>
                Trait: ทอยใหม่ทั้งคู่
              </button>
              <div className="fp-row">
                {c.bonds.length === 0 ? (
                  <span className="small muted">ไม่มี Bond ในชีท</span>
                ) : (
                  c.bonds.map((b) => {
                    const n = strengthOf(b.feelings);
                    return (
                      <button
                        key={b.name}
                        disabled={!canSpend || bondUsed || last.fumble}
                        onClick={() => bond(b.name, n)}
                        title={b.feelings}
                      >
                        Bond: {b.name} +{n}
                      </button>
                    );
                  })
                )}
              </div>
              {last.fumble && <span className="small muted">Fumble: ใช้ Trait/Bond ไม่ได้</span>}
              {bondUsed && !last.fumble && <span className="small muted">ใช้ Bond ไปแล้ว (ได้ครั้งเดียวต่อการเช็ก)</span>}
              {last.fumble && (
                <button className="primary" disabled={claimed} onClick={claimFumble}>
                  {claimed ? "รับ Fabula Point แล้ว" : "รับ 1 Fabula Point (Fumble)"}
                </button>
              )}
            </div>
          )}
        </section>
      )}
      <div className="action-tag" aria-hidden>
        <span>ACTION</span>
      </div>
    </main>
  );
}
