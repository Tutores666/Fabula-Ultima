import { STATUS_LABEL } from "../types";
import type { ManualFx } from "../targeting";

export function Gauge({ kind, label, cur, max }: { kind: "hp" | "mp" | "ip"; label: string; cur: number; max: number }) {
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

export const PATHS: Record<string, string> = {
  sword: "M19 3l2 2-9.5 9.5-2-2L19 3zM8 13l3 3-3.5 3.5L6 21l-1-1 1.5-1.5L5 17z",
  spell: "M11 2l2.3 6.700L20 11l-6.7 2.300L11 20l-2.3-6.700L2 11l6.7-2.300zM19 3l.9 2.100L22 6l-2.1.9L19 9l-.9-2.100L16 6l2.1-.9z",
  skill: "M4 20c6-1 10-5 11-10l2 1-1 4 5-2c-2 5-8 8-17 7zM15 4l5 2-3 4z",
  dice: "M12 2l9 5v10l-9 5-9-5V7l9-5zm0 5.500L7.3 15.500h9.400L12 7.500z",
  bag: "M9 2h6v2h-1v4.200l4.6 8.100A2.4 2.4 0 0116.5 20h-9a2.4 2.4 0 01-2.1-3.700L10 8.200V4H9V2zM8.2 15h7.600l-2.3-4h-3z",
  shield: "M12 2l8 3v6c0 5-3.5 9-8 11-4.5-2-8-6-8-11V5l8-3z",
};

export function Icon({ name }: { name: keyof typeof PATHS }) {
  return (
    <svg viewBox="0 0 24 24" width="100%" height="100%" aria-hidden fill="currentColor" fillRule="evenodd">
      <path d={PATHS[name]} />
    </svg>
  );
}

export function ManualButtons({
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

