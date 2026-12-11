/**
 * Element icons: frameless pictures from public/icons (supplied by the project owner), one per element.
 * `physical` also answers to `phys`, `air` to `wind`, and `bolt` to `lightning`.
 */
type P = { size?: number; className?: string };

export const ELEMENTS: Record<string, { label: string }> = {
  physical: { label: "กายภาพ" },
  air: { label: "ลม" },
  bolt: { label: "สายฟ้า" },
  dark: { label: "มืด" },
  earth: { label: "ดิน" },
  fire: { label: "ไฟ" },
  ice: { label: "น้ำแข็ง" },
  light: { label: "แสง" },
  poison: { label: "พิษ" },
};

const ALIAS: Record<string, string> = { phys: "physical", wind: "air", lightning: "bolt" };
export const elementKey = (k?: string): string | undefined => {
  const n = k ? (ALIAS[k.toLowerCase()] ?? k.toLowerCase()) : "";
  return ELEMENTS[n] ? n : undefined;
};

export function ElementIcon({ type, size = 18, className }: P & { type?: string }) {
  const k = elementKey(type);
  if (!k) return null;
  return (
    <img
      src={`/icons/${k}.png`}
      width={size}
      height={size}
      className={`fu-ico${className ? ` ${className}` : ""}`}
      alt={ELEMENTS[k].label}
      title={ELEMENTS[k].label}
      draggable={false}
    />
  );
}
