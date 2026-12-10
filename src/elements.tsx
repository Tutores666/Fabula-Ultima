/**
 * Original element medallions drawn for this extension (not the book's artwork): a gradient gem with a
 * gold rim and a white glyph, one colour per element so a row of them reads at a glance.
 */
type P = { size?: number; className?: string };
type Glyph = { d: string; stroke?: boolean };

export const ELEMENTS: Record<string, { label: string; hi: string; lo: string; glyph: Glyph }> = {
  physical: { label: "กายภาพ", hi: "#b7c0d4", lo: "#5b6580", glyph: { d: "M19 3l2 2-9.5 9.5-2-2L19 3zM8 13l3 3-3.5 3.5L6 21l-1-1 1.5-1.5L5 17z" } },
  air: { label: "ลม", hi: "#7fe3a4", lo: "#1f8f5a", glyph: { stroke: true, d: "M4 9h10a2.8 2.8 0 1 0-2.8-2.8M4 13.5h14a2.8 2.8 0 1 1-2.8 2.8M4 18h6" } },
  bolt: { label: "สายฟ้า", hi: "#ffe066", lo: "#d18a00", glyph: { d: "M13.5 2.5 5.5 13.5H11l-1 8 8.5-11.5H13l.5-7.5z" } },
  dark: { label: "มืด", hi: "#b667ea", lo: "#4b1f86", glyph: { d: "M19.5 14.5A8 8 0 1 1 9.5 4.5a6.6 6.6 0 0 0 10 10z" } },
  earth: { label: "ดิน", hi: "#d9a35b", lo: "#7a4a1c", glyph: { d: "M2.5 19.5 9 8l3.6 6 2.4-3.6 6.5 9.1z" } },
  fire: { label: "ไฟ", hi: "#ff9a4a", lo: "#c4310f", glyph: { d: "M12 2.5c.9 3.6 5.6 5.4 5.6 11a5.6 5.6 0 0 1-11.2 0c0-2.6 1.2-3.9 2.3-5.1.3 1.7 1 2.5 1.8 2.900C10.4 8.3 11 5.5 12 2.500z" } },
  ice: { label: "น้ำแข็ง", hi: "#9be4ff", lo: "#2a86c9", glyph: { stroke: true, d: "M12 3v18M4.2 7.500l15.6 9M4.2 16.500l15.6-9M9.5 4.5 12 7l2.5-2.500M9.5 19.5 12 17l2.5 2.5" } },
  light: { label: "แสง", hi: "#fff3a8", lo: "#e0a82a", glyph: { d: "M12 2.5l2.1 6.1 6.4-.1-5.2 3.8 2 6.1-5.3-3.7-5.3 3.7 2-6.1-5.2-3.8 6.4.1L12 2.500z" } },
  poison: { label: "พิษ", hi: "#b6e85a", lo: "#4a8a14", glyph: { d: "M12 3c3.9 0 7 2.7 7 6.2 0 2-1 3.6-2.5 4.600V17h-9v-3.200C5.9 12.8 5 11.2 5 9.2 5 5.7 8.1 3 12 3zM9.7 8.300a1.7 1.7 0 1 0 .01 0zm4.6 0a1.7 1.7 0 1 0 .01 0zM9 19h6" } },
};

const ALIAS: Record<string, string> = { phys: "physical", wind: "air", lightning: "bolt" };
export const elementKey = (k?: string): string | undefined => {
  const n = k ? (ALIAS[k.toLowerCase()] ?? k.toLowerCase()) : "";
  return ELEMENTS[n] ? n : undefined;
};

export function ElementIcon({ type, size = 18, className }: P & { type?: string }) {
  const k = elementKey(type);
  if (!k) return null;
  const e = ELEMENTS[k];
  const g = `fu-el-${k}`;
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" className={className} role="img" aria-label={e.label}>
      <title>{e.label}</title>
      <defs>
        <radialGradient id={g} cx="35%" cy="28%" r="85%">
          <stop offset="0" stopColor={e.hi} />
          <stop offset="1" stopColor={e.lo} />
        </radialGradient>
      </defs>
      <circle cx="12" cy="12" r="11" fill={`url(#${g})`} stroke="#e8c874" strokeWidth="1.2" />
      <circle cx="12" cy="12" r="9.6" fill="none" stroke="rgba(255,255,255,.35)" strokeWidth=".5" />
      <g transform="translate(4.2 4.2) scale(.65)" filter="drop-shadow(0 1px 0 rgba(0,0,0,.45))">
        {e.glyph.stroke ? (
          <path d={e.glyph.d} fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        ) : (
          <path d={e.glyph.d} fill="#fff" fillRule="evenodd" />
        )}
      </g>
    </svg>
  );
}
