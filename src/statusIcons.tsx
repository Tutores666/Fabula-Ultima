/** Original status medallions (not the book's artwork): one colour and glyph per status effect. */
import type { StatusKey } from "./types";

type G = { d: string; stroke?: boolean };
const UP: G = { d: "M12 3l7.5 8.5h-4.700V21H9.200v-9.500H4.500z" };

export const STATUS_ICON: Record<StatusKey, { hi: string; lo: string; g: G }> = {
  slow: { hi: "#c3cbe0", lo: "#58628a", g: { d: "M6 2h12v4.500L13.5 12l4.5 5.500V22H6v-4.500L10.5 12 6 6.500z" } },
  dazed: { hi: "#ffe27a", lo: "#b3801a", g: { stroke: true, d: "M12 3.5a8.5 8.5 0 1 0 8.5 8.5M12 8a4 4 0 1 0 4 4M12 12h.1" } },
  weak: { hi: "#cfa8ff", lo: "#5f33a8", g: { stroke: true, d: "M6 5.500l6 6 6-6M6 12l6 6 6-6" } },
  shaken: { hi: "#86e6e6", lo: "#1b7a82", g: { stroke: true, d: "M8.5 3.500c-2.5 3 2.5 5 0 8.5s2.5 5 0 8.5M15.5 3.500c-2.5 3 2.5 5 0 8.5s2.5 5 0 8.5" } },
  enraged: { hi: "#ff9a4a", lo: "#a8220a", g: { stroke: true, d: "M9.5 3.5 8 20.500M16 3.500l-1.5 17M3.5 9h17M3.5 15.500h17" } },
  poisoned: { hi: "#b6e85a", lo: "#3f7f14", g: { d: "M12 3c3.9 0 7 2.7 7 6.2 0 2-1 3.6-2.5 4.600V17h-9v-3.200C5.9 12.8 5 11.2 5 9.2 5 5.7 8.1 3 12 3zM9.7 8.300a1.7 1.7 0 1 0 .01 0zm4.6 0a1.7 1.7 0 1 0 .01 0zM9 19h6" } },
  dexUp: { hi: "#6fe0a4", lo: "#12744a", g: UP },
  insUp: { hi: "#8cc4ff", lo: "#1f5fb8", g: UP },
  migUp: { hi: "#ff9a8a", lo: "#a8281c", g: UP },
  wlpUp: { hi: "#c9a0ff", lo: "#5f33a8", g: UP },
};

export function StatusIcon({ status, size = 16, className }: { status: StatusKey; size?: number; className?: string }) {
  const s = STATUS_ICON[status];
  const id = `fu-st-${status}`;
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" className={className} aria-hidden>
      <defs>
        <radialGradient id={id} cx="35%" cy="28%" r="85%">
          <stop offset="0" stopColor={s.hi} />
          <stop offset="1" stopColor={s.lo} />
        </radialGradient>
      </defs>
      <circle cx="12" cy="12" r="11" fill={`url(#${id})`} stroke="#e8c874" strokeWidth="1.2" />
      <g transform="translate(4.2 4.2) scale(.65)" filter="drop-shadow(0 1px 0 rgba(0,0,0,.45))">
        {s.g.stroke ? (
          <path d={s.g.d} fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        ) : (
          <path d={s.g.d} fill="#fff" fillRule="evenodd" />
        )}
      </g>
    </svg>
  );
}
