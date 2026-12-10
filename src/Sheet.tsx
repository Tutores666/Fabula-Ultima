import { useEffect, useState } from "react";
import OBR from "@owlbear-rodeo/sdk";
import {
  ATTR_LABEL,
  ATTR_ORDER,
  STATUS_LABEL,
  STATUS_ORDER,
  type Character,
  type GearEntry,
  type StatusKey,
} from "./types";
import RollPanel from "./RollPanel";
import Abilities from "./Abilities";
import { ElementIcon } from "./elements";
import { StatusIcon } from "./statusIcons";
import { DefIcon, InitIcon, MdefIcon } from "./icons";
import ConfirmButton from "./ConfirmButton";
import { effectiveSizes, defenseOf } from "./rules";
import RollLog from "./RollLog";
import type { RollEntry } from "./rolls";
import {
  canEdit,
  clamp,
  detachCharacter,
  updateCharacter,
  type CharacterToken,
  type PlayerInfo,
} from "./storage";

interface Props {
  token: CharacterToken;
  player: PlayerInfo;
  rolls: RollEntry[];
  onBack: () => void;
}

type Tab = "overview" | "roll" | "skills" | "classes" | "gear";
type ResourceKey = "hp" | "mp" | "ip";

const RESOURCE_LABEL: Record<ResourceKey, string> = { hp: "HP", mp: "MP", ip: "IP" };

export default function Sheet({ token, player, rolls, onBack }: Props) {
  const c = token.character;
  const editable = canEdit(c, player);
  const [tab, setTab] = useState<Tab>("overview");

  const save = (mutate: (c: Character) => void) => {
    if (!editable) return;
    updateCharacter(token.id, mutate).catch(() =>
      OBR.notification.show("บันทึกไม่สำเร็จ ตรวจสอบสิทธิ์แก้ไขโทเค็นของห้อง", "ERROR")
    );
  };

  const remove = async () => {
    if (!editable) return;
    await detachCharacter(token.id);
    onBack();
  };

  return (
    <section className="panel">
      <header className="panel-head">
        <button className="link" onClick={onBack}>
          ← รายชื่อ
        </button>
        <div className="titles">
          <h2>{c.name}</h2>
          <div className="muted">
            Lv {c.level}
            {c.identity && ` · ${c.identity}`}
            {c.theme && ` · ${c.theme}`}
          </div>
        </div>
      </header>

      {!editable && (
        <p className="notice">ดูอย่างเดียว · เจ้าของ: {c.ownerName || "ไม่ระบุ"}</p>
      )}

      <nav className="tabs" role="tablist">
        {(
          [
            ["overview", "ภาพรวม"],
            ["roll", "ทอย"],
            ["skills", "สกิล"],
            ["classes", "Class"],
            ["gear", "อุปกรณ์"],
          ] as [Tab, string][]
        ).map(([key, label]) => (
          <button
            key={key}
            role="tab"
            aria-selected={tab === key}
            className={tab === key ? "tab active" : "tab"}
            onClick={() => setTab(key)}
          >
            {label}
          </button>
        ))}
      </nav>

      {tab === "overview" && <Overview c={c} editable={editable} save={save} />}
      {tab === "roll" &&
        (editable ? (
          <div className="stack">
            <RollPanel c={c} player={player} />
            <div>
              <h3>ผลทอยล่าสุดของโต๊ะ</h3>
              <RollLog rolls={rolls} limit={6} />
            </div>
          </div>
        ) : (
          <p className="muted">ทอยได้เฉพาะเจ้าของตัวละครหรือ GM</p>
        ))}
      {tab === "skills" && <Abilities c={c} editable={editable} save={save} />}
      {tab === "classes" && <Classes c={c} />}
      {tab === "gear" && <Gear c={c} editable={editable} save={save} />}

      {editable && (
        <footer className="foot">
          <ConfirmButton
            className="danger"
            question={`ถอด "${c.name}" ออกจากโทเค็น? (โทเค็นยังอยู่บนแผนที่)`}
            onConfirm={remove}
          >
            ถอดตัวละครออกจากโทเค็น
          </ConfirmButton>
        </footer>
      )}
    </section>
  );
}

type SaveFn = (mutate: (c: Character) => void) => void;

const AFFINITY: Record<string, string> = { vu: "อ่อนแอ", rs: "ต้านทาน", im: "อมตะ(ไม่โดน)", ab: "ดูดซับ" };

function Overview({ c, editable, save }: { c: Character; editable: boolean; save: SaveFn }) {
  const crisis = c.hp.max > 0 && c.hp.current > 0 && c.hp.current <= Math.floor(c.hp.max / 2);
  const down = c.hp.current === 0;
  const effective = effectiveSizes(c.attributes, c.statuses);
  const defense = defenseOf(c);

  return (
    <div className="stack">
      <div className="resources">
        {(["hp", "mp", "ip"] as ResourceKey[]).map((key) => (
          <ResourceRow
            key={key}
            label={RESOURCE_LABEL[key]}
            value={c[key].current}
            max={c[key].max}
            editable={editable}
            badge={key === "hp" ? (down ? "KO" : crisis ? "Crisis" : "") : ""}
            onChange={(v) => save((n) => void (n[key].current = clamp(v, 0, n[key].max)))}
          />
        ))}
      </div>

      {!c.npc && (
        <div className="def-strip" aria-label="ค่าป้องกัน">
          <span className="def-chip" title="Defense">
            <DefIcon /> <b>DEF</b> {defense.def}
          </span>
          <span className="def-chip" title="Magic Defense">
            <MdefIcon /> <b>MDEF</b> {defense.mdef}
          </span>
          <span className="def-chip" title="Initiative">
            <InitIcon /> <b>Init</b> {defense.init >= 0 ? `+${defense.init}` : defense.init}
          </span>
        </div>
      )}

      {c.npc && (
        <div className="card npc-card">
          <div className="npc-line">
            <span className="muted small">
              {[c.npc.species, c.npc.rank].filter(Boolean).join(" · ")} · Lv {c.level}
            </span>
          </div>
          <div className="npc-stats">
            <span className="gem free"><DefIcon size={14} /> DEF {c.npc.def}</span>
            <span className="gem free"><MdefIcon size={14} /> MDEF {c.npc.mdef}</span>
            <span className="gem free"><InitIcon size={14} /> Init {c.npc.init}</span>
            <span className="gem free">Magic {c.npc.magic}</span>
          </div>
        </div>
      )}

      {Object.keys({ ...c.npc?.affinities, ...c.affinities }).length > 0 && (
        <div className="npc-aff aff-row" aria-label="ความสัมพันธ์ต่อธาตุ">
          {Object.entries({ ...c.npc?.affinities, ...c.affinities }).map(([k, v]) => (
            <span key={k} className={`aff-chip aff-${v}`} title={`${k}: ${AFFINITY[v as string] ?? v}`}>
              <ElementIcon type={k} size={20} />
              <b>{String(v).toUpperCase()}</b>
            </span>
          ))}
        </div>
      )}

      {!c.npc && (
      <div className="row two">
        <Counter
          label="Fabula Points"
          value={c.fabulaPoints}
          editable={editable}
          onChange={(v) => save((n) => void (n.fabulaPoints = Math.max(0, v)))}
        />
        <Counter
          label="Zenit"
          value={c.zenit}
          step={10}
          editable={editable}
          onChange={(v) => save((n) => void (n.zenit = Math.max(0, v)))}
        />
      </div>
      )}

      <div>
        <h3>Attributes</h3>
        <div className="attrs">
          {ATTR_ORDER.map((k) => {
            const base = c.attributes[k];
            const now = effective[k];
            const trend = now > base ? "up" : now < base ? "down" : "";
            return (
              <div className={`attr ${k} ${trend}`.trim()} key={k}>
                <span className="attr-name">{ATTR_LABEL[k]}</span>
                <span className="attr-die">
                  d{now}
                  {trend && <span className="arrow">{trend === "up" ? "▲" : "▼"}</span>}
                </span>
                {trend && <span className="attr-base">ปกติ d{base}</span>}
              </div>
            );
          })}
        </div>
      </div>

      <div>
        <h3>สถานะ</h3>
        <div className="chips">
          {STATUS_ORDER.map((key) => (
            <StatusChip
              key={key}
              statusKey={key}
              active={c.statuses[key]}
              editable={editable}
              onToggle={() => save((n) => void (n.statuses[key] = !n.statuses[key]))}
            />
          ))}
        </div>
      </div>

      {editable && (
        <ConfirmButton
          className="rest-btn"
          question="พักผ่อน: ฟื้น HP/MP เต็มและล้างสถานะทั้งหมด?"
          onConfirm={() =>
            save((n) => {
              n.hp.current = n.hp.max;
              n.mp.current = n.mp.max;
              for (const k of STATUS_ORDER) n.statuses[k] = false;
            })
          }
        >
          ☾ พักผ่อน <span className="muted small">ฟื้น HP/MP · ล้างสถานะ</span>
        </ConfirmButton>
      )}

      {c.bonds.length > 0 && (
        <div>
          <h3>Bonds</h3>
          <ul className="plain">
            {c.bonds.map((b, i) => (
              <li key={`${b.name}-${i}`}>
                {b.name}
                {b.feelings && <span className="muted"> · {b.feelings}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}

      <NotesField value={c.notes} editable={editable} onCommit={(v) => save((n) => void (n.notes = v))} />
    </div>
  );
}

function ResourceRow(props: {
  label: string;
  value: number;
  max: number;
  editable: boolean;
  badge: string;
  onChange: (v: number) => void;
}) {
  const { label, value, max, editable, badge, onChange } = props;
  const pct = max > 0 ? Math.round((value / max) * 100) : 0;
  const [draft, setDraft] = useState(String(value));
  useEffect(() => setDraft(String(value)), [value]);

  const commit = () => {
    const n = Number(draft);
    if (Number.isFinite(n)) onChange(Math.round(n));
    else setDraft(String(value));
  };

  return (
    <div className={`resource ${label.toLowerCase()}${badge === "KO" ? " ko" : badge === "Crisis" ? " crisis" : ""}`}>
      <div className="resource-top">
        <span className="resource-label">{label}</span>
        {badge && <span className="badge">{badge}</span>}
        <span className="resource-values">
          <input
            className="num"
            inputMode="numeric"
            value={draft}
            disabled={!editable}
            aria-label={`${label} ปัจจุบัน`}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commit}
            onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
          />
          <span className="muted"> / {max}</span>
        </span>
      </div>
      <div className="bar" aria-hidden>
        <div className="bar-fill" style={{ width: `${pct}%` }} />
      </div>
      {editable && (
        <div className="steps-row">
          {[-5, -1, 1, 5].map((d) => (
            <button key={d} onClick={() => onChange(value + d)}>
              {d > 0 ? `+${d}` : d}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function Counter(props: {
  label: string;
  value: number;
  step?: number;
  editable: boolean;
  onChange: (v: number) => void;
}) {
  const { label, value, step = 1, editable, onChange } = props;
  return (
    <div className="counter">
      <span className="muted">{label}</span>
      <div className="counter-body">
        {editable && (
          <button onClick={() => onChange(value - step)} aria-label={`ลด ${label}`}>
            −
          </button>
        )}
        <strong>{value}</strong>
        {editable && (
          <button onClick={() => onChange(value + step)} aria-label={`เพิ่ม ${label}`}>
            +
          </button>
        )}
      </div>
    </div>
  );
}

function StatusChip(props: {
  statusKey: StatusKey;
  active: boolean;
  editable: boolean;
  onToggle: () => void;
}) {
  const { statusKey, active, editable, onToggle } = props;
  const positive = statusKey.endsWith("Up");
  return (
    <button
      className={`chip${active ? " on" : ""}${positive ? " up" : ""}`}
      aria-pressed={active}
      disabled={!editable}
      onClick={onToggle}
    >
      <StatusIcon status={statusKey} size={18} className="st-ico" />
      {STATUS_LABEL[statusKey]}
    </button>
  );
}

function NotesField(props: { value: string; editable: boolean; onCommit: (v: string) => void }) {
  const { value, editable, onCommit } = props;
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  return (
    <label className="field">
      โน้ต
      <textarea
        rows={3}
        value={draft}
        disabled={!editable}
        maxLength={1000}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => draft !== value && onCommit(draft)}
      />
    </label>
  );
}

function Classes({ c }: { c: Character }) {
  if (c.classes.length === 0) return <p className="muted">ไม่มีข้อมูล Class</p>;
  return (
    <div className="stack">
      {c.classes.map((cls) => (
        <div className="card" key={cls.name}>
          <div className="card-head">
            <strong>{cls.name}</strong>
            <span className="pill">Lv {cls.lvl}</span>
          </div>
          {cls.heroic && <div className="muted">Heroic: {cls.heroic}</div>}
          {cls.skills.length === 0 ? (
            <p className="muted">ยังไม่มีสกิลที่เรียน</p>
          ) : (
            <ul className="plain">
              {cls.skills.map((s) => (
                <li key={s.name}>
                  {s.name} <span className="muted">{s.lvl}/{s.max}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      ))}
      <p className="muted small">
        แสดงเฉพาะชื่อและเลเวลสกิล คำอธิบายสกิลดูได้จากหนังสือกฎหรือ CrysTools
      </p>
    </div>
  );
}

const att = (g: GearEntry) =>
  g.att1 && g.att2 ? `【${ATTR_LABEL[g.att1]} + ${ATTR_LABEL[g.att2]}】${g.prec ? ` ${g.prec > 0 ? "+" : ""}${g.prec}` : ""}` : "";

function Gear({ c, editable, save }: { c: Character; editable: boolean; save: SaveFn }) {
  const groups: { title: string; kind: GearEntry["kind"] }[] = [
    { title: "อาวุธ", kind: "weapon" },
    { title: "เกราะ", kind: "armor" },
    { title: "โล่", kind: "shield" },
  ];

  return (
    <div className="stack">
      {groups.map(({ title, kind }) => {
        const items = c.gear.map((g, index) => ({ g, index })).filter(({ g }) => g.kind === kind);
        if (items.length === 0) return null;
        return (
          <div key={kind}>
            <h3>{title}</h3>
            <ul className="plain gear">
              {items.map(({ g, index }) => (
                <li key={`${g.name}-${index}`}>
                  <label className="gear-row">
                    <input
                      type="checkbox"
                      checked={g.equipped}
                      disabled={!editable}
                      onChange={() => save((n) => void (n.gear[index].equipped = !n.gear[index].equipped))}
                    />
                    <span>
                      <strong>{g.name}</strong>
                      {kind === "weapon" ? (
                        <span className="muted">
                          {" "}
                          {att(g)} · HR + {g.damage ?? 0} {g.damageType ?? ""}
                          {g.category ? ` · ${g.category}` : ""}
                          {g.hands ? ` · ${g.hands} มือ` : ""}
                        </span>
                      ) : (
                        <span className="muted">
                          {" "}
                          DEF {g.def ?? 0} · MDEF {g.mdef ?? 0} · Init {g.init ?? 0}
                        </span>
                      )}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
      <p className="muted small">
        ค่า DEF/MDEF/Init ของเกราะและโล่เป็นค่าดิบจากไฟล์ Fultimator ยังไม่ได้คำนวณ DEF/MDEF รวมของตัวละคร
      </p>
    </div>
  );
}
