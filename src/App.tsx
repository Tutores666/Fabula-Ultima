import { audioState, playTestKnocks } from "./dice/sound";
import { onSoundStatus, soundStatus } from "./soundHost";
import { useEffect, useState } from "react";
import OBR from "@owlbear-rodeo/sdk";
import CombatControls from "./CombatControls";
import { useCharacters, useObrReady, useParty, usePlayer, useSceneReady } from "./hooks";
import { canEdit } from "./storage";
import ImportPanel from "./ImportPanel";
import Sheet from "./Sheet";
import RollLog from "./RollLog";
import { useRollLog } from "./useRollLog";
import {
  autoMenuEnabled,
  barsEnabled,
  setBarsEnabled,
  overlayEnabled,
  setAutoMenuEnabled,
  setOverlayEnabled,
  setSoundEnabled,
  soundEnabled,
} from "./settings";

type View = { mode: "list" } | { mode: "import" } | { mode: "sheet"; id: string };

export default function App() {
  const obrReady = useObrReady();
  const sceneReady = useSceneReady(obrReady);
  const { player, selection } = usePlayer(obrReady);
  const characters = useCharacters(obrReady && sceneReady);
  const party = useParty(obrReady);
  const rolls = useRollLog(obrReady && sceneReady, player?.id);
  const [view, setView] = useState<View>({ mode: "list" });
  const [diceOn, setDiceOn] = useState(overlayEnabled());
  const [soundOn, setSoundOn] = useState(soundEnabled());
  const [soundMsg, setSoundMsg] = useState("");
  const [, refresh] = useState(0);
  useEffect(() => {
    const off = onSoundStatus(() => refresh((n) => n + 1));
    const id = window.setInterval(() => refresh((n) => n + 1), 1000);
    return () => {
      off();
      window.clearInterval(id);
    };
  }, []);
  const [autoOn, setAutoOn] = useState(autoMenuEnabled());
  const [barsOn, setBarsOn] = useState(barsEnabled());

  // If the open character's token is deleted or detached, fall back to the list.
  useEffect(() => {
    if (view.mode === "sheet" && !characters.some((c) => c.id === view.id)) {
      setView({ mode: "list" });
    }
  }, [characters, view]);

  if (!OBR.isAvailable) {
    return (
      <main className="app">
        <p className="notice">หน้านี้ต้องเปิดผ่าน Owlbear Rodeo ในรูปแบบ extension</p>
      </main>
    );
  }
  if (!obrReady || !player) {
    return (
      <main className="app">
        <p className="muted">กำลังเชื่อมต่อ…</p>
      </main>
    );
  }
  if (!sceneReady) {
    return (
      <main className="app">
        <p className="muted">เปิดซีนในห้องก่อน แล้วค่อยใช้ extension นี้</p>
      </main>
    );
  }

  if (view.mode === "import") {
    return (
      <main className="app">
        <ImportPanel
          player={player}
          selection={selection}
          characters={characters}
          party={party}
          onCancel={() => setView({ mode: "list" })}
          onDone={(id) => setView({ mode: "sheet", id })}
        />
      </main>
    );
  }

  if (view.mode === "sheet") {
    const token = characters.find((c) => c.id === view.id);
    if (!token) return null;
    return (
      <main className="app">
        <Sheet
          token={token}
          player={player}
          rolls={rolls}
          onBack={() => setView({ mode: "list" })}
        />
      </main>
    );
  }

  const visibleChars = characters.filter((c) => !c.character.npc || player.role === "GM" || c.character.ownerId === player.id);
  const sorted = [...visibleChars].sort((a, b) => {
    const mineA = a.character.ownerId === player.id ? 0 : 1;
    const mineB = b.character.ownerId === player.id ? 0 : 1;
    return mineA - mineB || a.character.name.localeCompare(b.character.name);
  });

  return (
    <main className="app">
      <section className="panel">
        <header className="panel-head">
          <h2>ตัวละครในซีน</h2>
          <button className="primary small-btn" onClick={() => setView({ mode: "import" })}>
            + นำเข้า
          </button>
        </header>

        {sorted.length === 0 ? (
          <div className="empty">
            <p>ยังไม่มีตัวละครในซีนนี้</p>
            <p className="muted">
              เลือกโทเค็นบนแผนที่ แล้วกด "นำเข้า" เพื่อผูกไฟล์ JSON จาก Fultimator
            </p>
          </div>
        ) : (
          <ul className="plain list">
            {sorted.map(({ id, character: c }) => {
              const pct = c.hp.max > 0 ? Math.round((c.hp.current / c.hp.max) * 100) : 0;
              return (
                <li key={id}>
                  <button
                    className={`list-item${selection.includes(id) ? " selected" : ""}`}
                    onClick={() => setView({ mode: "sheet", id })}
                  >
                    <span className="list-main">
                      <strong>{c.name}</strong>
                      <span className="muted">
                        Lv {c.level} · {c.classes.map((x) => x.name).join(" / ")}
                      </span>
                      <span className="muted small">
                        {c.ownerName || "ไม่ระบุเจ้าของ"}
                        {!canEdit(c, player) && " · ดูอย่างเดียว"}
                      </span>
                    </span>
                    <span className="list-hp">
                      <span className="small">
                        HP {c.hp.current}/{c.hp.max}
                      </span>
                      <span className="bar mini" aria-hidden>
                        <span className="bar-fill" style={{ width: `${pct}%` }} />
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="panel log">
        <h3>ผลทอยของโต๊ะ</h3>
        <RollLog rolls={rolls} limit={10} />
      </section>

      {player && <CombatControls player={player} tokens={characters} />}

      <label className="check setting">
        <input
          type="checkbox"
          checked={diceOn}
          onChange={() => {
            setOverlayEnabled(!diceOn);
            setDiceOn(!diceOn);
          }}
        />
        <span>แสดงเต๋า 3D บนแผนที่ (เฉพาะเครื่องนี้)</span>
      </label>
      <label className="check setting">
        <input
          type="checkbox"
          checked={soundOn}
          onChange={() => {
            setSoundEnabled(!soundOn);
            setSoundOn(!soundOn);
          }}
        />
        <span>เสียงเต๋า (เฉพาะเครื่องนี้)</span>
        <button
          className="link"
          onClick={async () => {
            const ok = await playTestKnocks();
            setSoundMsg(ok ? "ถ้าไม่ได้ยิน ตรวจเสียงเครื่อง/แท็บที่ถูกปิดเสียง" : "เบราว์เซอร์ไม่ให้เล่นเสียง");
          }}
        >
          ทดสอบเสียง
        </button>
      </label>
      {soundMsg && <p className="muted small">{soundMsg}</p>}
      <p className="muted small">
        สถานะเสียง: {audioState() === "running" ? "พร้อม" : "ยังไม่ปลดล็อก (คลิกในหน้านี้ 1 ครั้ง)"} · ทอยล่าสุด:{" "}
        {soundStatus.lastRoll}
      </p>
      <label className="check setting">
        <input
          type="checkbox"
          checked={autoOn}
          onChange={() => {
            setAutoMenuEnabled(!autoOn);
            setAutoOn(!autoOn);
          }}
        />
        <span>เปิดเมนูคำสั่งเองเมื่อกดโทเค็นของตัวเอง (เฉพาะเครื่องนี้)</span>
      </label>
      <label className="check setting">
        <input
          type="checkbox"
          checked={barsOn}
          onChange={() => {
            setBarsEnabled(!barsOn);
            setBarsOn(!barsOn);
          }}
        />
        <span>แสดงแถบ HP ใต้โทเค็นและตัวเลขดาเมจ (เฉพาะเครื่องนี้)</span>
      </label>
    </main>
  );
}
