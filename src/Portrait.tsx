import type { Character } from "./types";

/** The character's chosen portrait (with its zoom/offset) or, failing that, the token picture. */
export default function Portrait({ c, url, className }: { c: Character; url?: string; className?: string }) {
  const pic = c.portrait?.url || url;
  const z = c.portrait?.zoom ?? 1;
  const x = c.portrait?.x ?? 0;
  const y = c.portrait?.y ?? 0;
  return (
    <span className={`pt ${className ?? ""}`} aria-hidden="true">
      {pic ? <img src={pic} alt="" style={{ transform: `translate(${x}%, ${y}%) scale(${z})` }} /> : <b>{c.name.slice(0, 1)}</b>}
    </span>
  );
}
