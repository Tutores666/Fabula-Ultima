import ConfirmButton from "./ConfirmButton";
import { useMemo, useState } from "react";
import OBR from "@owlbear-rodeo/sdk";
import { ImportError } from "./importFultimator";
import { parseFultimatorAny } from "./importNpc";
import { attachCharacter, canEdit, type CharacterToken, type PlayerInfo } from "./storage";
import type { Character } from "./types";

interface Props {
  player: PlayerInfo;
  selection: string[];
  characters: CharacterToken[];
  party: { id: string; name: string }[];
  onDone: (itemId: string) => void;
  onCancel: () => void;
}

export default function ImportPanel({
  player,
  selection,
  characters,
  party,
  onDone,
  onCancel,
}: Props) {
  const [text, setText] = useState("");
  const [fileName, setFileName] = useState("");
  const [ownerId, setOwnerId] = useState(player.id);
  const [busy, setBusy] = useState(false);

  const parsed = useMemo(() => {
    if (!text.trim()) return undefined;
    try {
      const result = parseFultimatorAny(text);
      if (result.kind === "npc" && player.role !== "GM") {
        return { ok: false as const, message: "ไฟล์ศัตรู (NPC) นำเข้าได้เฉพาะ GM" };
      }
      return { ok: true as const, ...result };
    } catch (e) {
      const message = e instanceof ImportError ? e.message : "อ่านไฟล์ไม่สำเร็จ";
      return { ok: false as const, message };
    }
  }, [text, player.role]);

  const targetId = selection.length === 1 ? selection[0] : undefined;
  const existing = targetId ? characters.find((c) => c.id === targetId) : undefined;
  const existingLocked = existing ? !canEdit(existing.character, player) : false;

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setFileName(file.name);
    setText(await file.text());
  };

  const submit = async () => {
    if (!parsed?.ok || !targetId || existingLocked) return;
    setBusy(true);
    try {
      const owner =
        player.role === "GM" ? party.find((p) => p.id === ownerId) : undefined;
      const character: Character = {
        ...parsed.character,
        notes: existing?.character.notes ?? "",
        ownerId: owner?.id ?? existing?.character.ownerId ?? player.id,
        ownerName: owner?.name ?? existing?.character.ownerName ?? player.name,
        importedAt: Date.now(),
      };
      await attachCharacter(targetId, character);
      await OBR.notification.show(`นำเข้า ${character.name} เรียบร้อย`, "SUCCESS");
      onDone(targetId);
    } catch {
      await OBR.notification.show("บันทึกลงโทเค็นไม่สำเร็จ ตรวจสอบสิทธิ์แก้ไขโทเค็นของห้อง", "ERROR");
    } finally {
      setBusy(false);
    }
  };

  let blocker = "";
  if (!parsed) blocker = "เลือกไฟล์ JSON จาก Fultimator ก่อน";
  else if (!parsed.ok) blocker = "";
  else if (parsed.character.npc && player.role !== "GM") blocker = "ไฟล์ศัตรู/NPC นำเข้าได้เฉพาะ GM";
  else if (selection.length === 0) blocker = "คลิกเลือกโทเค็นบนแผนที่ 1 อัน เพื่อผูกตัวละคร";
  else if (selection.length > 1) blocker = "เลือกโทเค็นได้ครั้งละ 1 อันเท่านั้น";
  else if (existingLocked) blocker = "โทเค็นนี้เป็นตัวละครของผู้เล่นคนอื่น";

  return (
    <section className="panel">
      <header className="panel-head">
        <button className="link" onClick={onCancel}>
          ← กลับ
        </button>
        <h2>นำเข้าจาก Fultimator</h2>
      </header>

      <ol className="steps">
        <li>เลือกโทเค็นบนแผนที่</li>
        <li>เลือกไฟล์ JSON ที่ export จาก Fultimator</li>
        <li>กดผูกตัวละครกับโทเค็น</li>
      </ol>

      <label className="file">
        <input
          type="file"
          accept=".json,application/json"
          onChange={(e) => onFile(e.target.files?.[0])}
        />
        <span>{fileName || "เลือกไฟล์ .json"}</span>
      </label>

      <details>
        <summary>หรือวางข้อความ JSON</summary>
        <textarea
          rows={5}
          value={text}
          placeholder="วาง JSON ที่นี่"
          onChange={(e) => {
            setFileName("");
            setText(e.target.value);
          }}
        />
      </details>

      {parsed && !parsed.ok && <p className="error">{parsed.message}</p>}

      {parsed?.ok && (
        <div className="preview">
          <strong>
            {parsed.character.name} · Lv {parsed.character.level}
          </strong>
          <div className="muted">
            {parsed.character.classes.map((c) => `${c.name} ${c.lvl}`).join(" / ") || "ไม่มี Class"}
          </div>
          <div className="muted">
            HP {parsed.character.hp.max} · MP {parsed.character.mp.max} · IP {parsed.character.ip.max}
            {" · "}
            {parsed.bytes.toLocaleString()} bytes
          </div>
          {parsed.warnings.map((w) => (
            <p className="warn" key={w}>
              ⚠ {w}
            </p>
          ))}
        </div>
      )}

      {parsed?.ok && player.role === "GM" && party.length > 0 && (
        <label className="field">
          เจ้าของตัวละคร
          <select value={ownerId} onChange={(e) => setOwnerId(e.target.value)}>
            <option value={player.id}>{player.name} (GM)</option>
            {party.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
      )}

      {existing && !existingLocked && parsed?.ok && (
        <p className="warn">⚠ โทเค็นที่เลือกมี "{existing.character.name}" อยู่ จะถูกแทนที่ (โน้ตเดิมจะถูกเก็บไว้)</p>
      )}

      {blocker && <p className="muted">{blocker}</p>}

      {existing ? (
        <ConfirmButton
          className="primary"
          disabled={busy || !parsed?.ok || !targetId || existingLocked || !!(parsed?.ok && parsed.character.npc && player.role !== "GM")}
          question={`โทเค็นนี้มี "${existing.character.name}" อยู่แล้ว แทนที่หรือไม่?`}
          onConfirm={submit}
        >
          แทนที่ตัวละครบนโทเค็นนี้
        </ConfirmButton>
      ) : (
        <button
          className="primary"
          disabled={busy || !parsed?.ok || !targetId || existingLocked || !!(parsed?.ok && parsed.character.npc && player.role !== "GM")}
          onClick={submit}
        >
          ผูกตัวละครกับโทเค็นที่เลือก
        </button>
      )}
    </section>
  );
}
