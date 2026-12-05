import { useEffect, useState } from "react";
import OBR from "@owlbear-rodeo/sdk";
import type { Ability, Character } from "./types";
import { bold, costHint, loadDescriptions } from "./descriptions";

type SaveFn = (mutate: (c: Character) => void) => void;

const MAX_ABILITIES = 40;
const toCost = (v: string) => Math.min(999, Math.max(0, Math.round(Number(v)) || 0));
const newId = () => `ab-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

function Desc({ text, loaded }: { text?: string; loaded: boolean }) {
  if (!text) {
    return <p className="desc muted small">{loaded ? "ไม่พบคำอธิบายของสกิลนี้" : "กำลังโหลดคำอธิบาย…"}</p>;
  }
  return (
    <p className="desc small">
      {bold(text).map((p, i) => (p.b ? <strong key={i}>{p.t}</strong> : <span key={i}>{p.t}</span>))}
    </p>
  );
}

export default function Abilities({
  c,
  editable,
  save,
}: {
  c: Character;
  editable: boolean;
  save: SaveFn;
}) {
  const list = c.abilities ?? [];
  const [editing, setEditing] = useState<string | undefined>();
  const [name, setName] = useState("");
  const [mp, setMp] = useState("0");
  const [ip, setIp] = useState("0");
  const [isItem, setIsItem] = useState(false);

  const [open, setOpen] = useState<string | undefined>();
  const [texts, setTexts] = useState<Record<string, string>>({});
  const [loaded, setLoaded] = useState(false);

  const taken = new Set(list.map((a) => a.name));
  const learned = c.classes
    .flatMap((cls) => cls.skills.map((s) => ({ ...s, cls: cls.name })))
    .filter((s) => !taken.has(s.name));

  const keyList = [...list.map((a) => a.desc), ...c.classes.flatMap((cls) => cls.skills.map((s) => s.desc))]
    .filter((k): k is string => !!k)
    .join("|");
  useEffect(() => {
    let off = false;
    setLoaded(false);
    loadDescriptions(keyList.split("|")).then((t) => {
      if (off) return;
      setTexts(t);
      setLoaded(true);
    });
    return () => {
      off = true;
    };
  }, [keyList]);

  const lack = (a: Ability) => {
    if (c.mp.current < a.mp) return `MP ไม่พอ (ต้อง ${a.mp}, มี ${c.mp.current})`;
    if (c.ip.current < a.ip) return `IP ไม่พอ (ต้อง ${a.ip}, มี ${c.ip.current})`;
    return "";
  };

  const use = (a: Ability) => {
    const problem = lack(a);
    if (problem) {
      OBR.notification.show(`${a.name}: ${problem}`, "WARNING").catch(() => undefined);
      return;
    }
    save((n) => {
      n.mp.current = Math.max(0, n.mp.current - a.mp);
      n.ip.current = Math.max(0, n.ip.current - a.ip);
    });
    const cost = [a.mp ? `MP -${a.mp}` : "", a.ip ? `IP -${a.ip}` : ""].filter(Boolean).join(" · ");
    OBR.notification
      .show(`${c.name} ใช้ ${a.name}${cost ? ` (${cost})` : ""}`, "DEFAULT")
      .catch(() => undefined);
  };

  const patch = (id: string, fn: (a: Ability) => void) =>
    save((n) => {
      const hit = n.abilities?.find((x) => x.id === id);
      if (hit) fn(hit);
    });

  const add = (a: Omit<Ability, "id">) =>
    save((n) => {
      n.abilities = [...(n.abilities ?? []), { ...a, id: newId() }].slice(0, MAX_ABILITIES);
    });

  return (
    <div className="stack">
      <div className="mini-gauges">
        <span className="gem mp">MP {c.mp.current}/{c.mp.max}</span>
        <span className="gem ip">IP {c.ip.current}/{c.ip.max}</span>
      </div>

      <div>
        <h3>คำสั่ง / สเปล</h3>
        {list.length === 0 ? (
          <p className="muted">
            ยังไม่มีรายการ{editable && " · เพิ่มจากสกิลที่เรียนด้านล่าง หรือสร้างเอง"}
          </p>
        ) : (
          <ul className="plain command-list">
            {list.map((a) => {
              const problem = lack(a);
              return (
                <li key={a.id} className={`command${problem ? " off" : ""}`}>
                  <div className="command-row">
                    <button
                      className="command-main"
                      disabled={!editable || !!problem}
                      title={problem || "ใช้"}
                      onClick={() => use(a)}
                    >
                      <span className="command-name">{a.name}</span>
                      {a.note && <span className="muted small">{a.note}</span>}
                    </button>
                    <span className="costs">
                      {a.mp > 0 && <span className="gem mp">MP {a.mp}</span>}
                      {a.ip > 0 && <span className="gem ip">IP {a.ip}</span>}
                      {a.mp === 0 && a.ip === 0 && <span className="gem free">ฟรี</span>}
                    </span>
                    {a.desc && (
                      <button
                        className="link"
                        aria-label="คำอธิบาย"
                        onClick={() => setOpen(open === a.id ? undefined : a.id)}
                      >
                        ⓘ
                      </button>
                    )}
                    {editable && (
                      <button
                        className="link"
                        aria-label="แก้ไข"
                        onClick={() => setEditing(editing === a.id ? undefined : a.id)}
                      >
                        ✎
                      </button>
                    )}
                  </div>
                  {open === a.id && a.desc && <Desc text={texts[a.desc]} loaded={loaded} />}
                  {editable && editing === a.id && (
                    <div className="command-edit">
                      <label className="field">
                        ชื่อ
                        <input
                          className="text-input"
                          defaultValue={a.name}
                          maxLength={40}
                          onBlur={(e) => {
                            const v = e.target.value.trim();
                            if (v && v !== a.name) patch(a.id, (x) => void (x.name = v));
                          }}
                        />
                      </label>
                      <div className="row two">
                        <label className="field">
                          MP
                          <input
                            className="text-input"
                            inputMode="numeric"
                            defaultValue={a.mp}
                            onBlur={(e) => patch(a.id, (x) => void (x.mp = toCost(e.target.value)))}
                          />
                        </label>
                        <label className="field">
                          IP
                          <input
                            className="text-input"
                            inputMode="numeric"
                            defaultValue={a.ip}
                            onBlur={(e) => patch(a.id, (x) => void (x.ip = toCost(e.target.value)))}
                          />
                        </label>
                      </div>
                      <button
                        className="danger"
                        onClick={() => {
                          setEditing(undefined);
                          save((n) => void (n.abilities = (n.abilities ?? []).filter((x) => x.id !== a.id)));
                        }}
                      >
                        ลบรายการนี้
                      </button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {editable && learned.length > 0 && (
        <div>
          <h3>สกิลที่เรียน</h3>
          <p className="muted small">
            กด + เพื่อเพิ่มเป็นคำสั่ง (ถ้าคำอธิบายระบุค่า MP/IP จะใส่ให้ ควรตรวจอีกครั้งด้วยปุ่ม ✎)
          </p>
          <ul className="plain">
            {learned.map((s) => (
              <li key={s.name} className="learned-item">
                <div className="learned">
                  <span>
                    {s.name} <span className="muted small">{s.lvl}/{s.max} · {s.cls}</span>
                  </span>
                  <span>
                    {s.desc && (
                      <button
                        className="link"
                        aria-label={`คำอธิบาย ${s.name}`}
                        onClick={() => setOpen(open === `s:${s.name}` ? undefined : `s:${s.name}`)}
                      >
                        ⓘ
                      </button>
                    )}
                    <button
                      className="link"
                      aria-label={`เพิ่ม ${s.name}`}
                      onClick={() => {
                        const hint = costHint(s.desc ? texts[s.desc] : undefined);
                        add({ name: s.name, src: "skill", mp: hint.mp, ip: hint.ip, desc: s.desc });
                      }}
                    >
                      +
                    </button>
                  </span>
                </div>
                {open === `s:${s.name}` && s.desc && <Desc text={texts[s.desc]} loaded={loaded} />}
              </li>
            ))}
          </ul>
        </div>
      )}

      {editable && (
        <div className="card">
          <h3>สร้างคำสั่งเอง</h3>
          <label className="field">
            ชื่อ
            <input
              className="text-input"
              value={name}
              maxLength={40}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <div className="row two">
            <label className="field">
              MP
              <input className="text-input" inputMode="numeric" value={mp} onChange={(e) => setMp(e.target.value)} />
            </label>
            <label className="field">
              IP
              <input className="text-input" inputMode="numeric" value={ip} onChange={(e) => setIp(e.target.value)} />
            </label>
          </div>
          <label className="check">
            <input type="checkbox" checked={isItem} onChange={() => setIsItem(!isItem)} />
            <span>เป็นไอเทม (แสดงในช่อง Items ของเมนูข้างโทเค็น)</span>
          </label>
          <button
            className="primary"
            disabled={!name.trim() || list.length >= MAX_ABILITIES}
            onClick={() => {
              add({ name: name.trim(), src: isItem ? "item" : "custom", mp: toCost(mp), ip: toCost(ip) });
              setName("");
              setIsItem(false);
              setMp("0");
              setIp("0");
            }}
          >
            เพิ่ม
          </button>
        </div>
      )}
    </div>
  );
}
