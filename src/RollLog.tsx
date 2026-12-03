import { describeDice, outcomeOf, type RollEntry } from "./rolls";

export function RollCard({ e }: { e: RollEntry }) {
  const outcome = outcomeOf(e);
  const tone = e.fumble ? " fumble" : e.crit ? " crit" : e.ok === false ? " miss" : e.ok ? " hit" : "";
  return (
    <div className={`roll${tone}`}>
      <div className="roll-main">
        <strong className="roll-total">{e.total}</strong>
        <span className="roll-text">
          <span>
            {e.char} · {e.label}
          </span>
          <span className="muted small">{describeDice(e)}</span>
        </span>
      </div>
      <div className="roll-tags">
        {e.dl !== undefined && <span className="tag">DL {e.dl}</span>}
        {outcome && <span className="tag strong">{outcome}</span>}
        <span className="tag">HR {e.hr}</span>
        {e.dmg !== undefined && <span className="tag strong">ดาเมจ {e.dmg}</span>}
        {e.rollMode && <span className="tag">{e.rollMode === "physics" ? "Physics" : "Fallback"}</span>}
      </div>
    </div>
  );
}

export default function RollLog({ rolls, limit }: { rolls: RollEntry[]; limit?: number }) {
  const shown = limit ? rolls.slice(0, limit) : rolls;
  if (shown.length === 0) return <p className="muted small">ยังไม่มีผลทอยในห้องนี้</p>;
  return (
    <ul className="plain roll-list">
      {shown.map((e) => (
        <li key={e.id}>
          <div className="muted small">
            {e.who} · {new Date(e.t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
          </div>
          <RollCard e={e} />
        </li>
      ))}
    </ul>
  );
}
