/**
 * Skill and spell descriptions are not shipped with this extension. Fultimator
 * stores only a key in the export file, so the text is read from Fultimator's
 * public translation file (English entry) when needed and kept in this
 * browser's local storage. All text belongs to its respective owners.
 */
const SOURCE = "https://raw.githubusercontent.com/fultimator/fultimator/main/src/translation/data.json";
const CACHE_KEY = "fu-descriptions-v1";

type Cache = Record<string, string>;

const readCache = (): Cache => {
  try {
    return JSON.parse(localStorage.getItem(CACHE_KEY) ?? "{}") as Cache;
  } catch {
    return {};
  }
};

const writeCache = (cache: Cache) => {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(cache));
  } catch {
    // Storage full or blocked: descriptions are simply fetched again next time.
  }
};

let pending: Promise<Map<string, string>> | undefined;

function fetchAll(): Promise<Map<string, string>> {
  pending ??= fetch(SOURCE)
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
    .then((rows: unknown) => {
      const map = new Map<string, string>();
      if (Array.isArray(rows)) {
        for (const row of rows) {
          const r = row as { key?: unknown; en?: unknown };
          if (typeof r.key === "string" && typeof r.en === "string") map.set(r.key, r.en);
        }
      }
      return map;
    })
    .catch((e) => {
      pending = undefined; // allow a retry later
      throw e;
    });
  return pending;
}

/** Descriptions for the given keys. Keys that cannot be found are left out. */
export async function loadDescriptions(keys: string[]): Promise<Record<string, string>> {
  const cache = readCache();
  const wanted = [...new Set(keys.filter(Boolean))];
  const missing = wanted.filter((k) => !(k in cache));
  if (missing.length > 0) {
    try {
      const all = await fetchAll();
      for (const k of missing) {
        const text = all.get(k);
        if (text) cache[k] = text.slice(0, 1500);
      }
      writeCache(cache);
    } catch {
      // Offline or blocked: show whatever is cached.
    }
  }
  const out: Record<string, string> = {};
  for (const k of wanted) if (cache[k]) out[k] = cache[k];
  return out;
}

/** Cost mentioned in a description, e.g. "spend 10 Mind Points". Only a hint. */
export function costHint(text: string | undefined): { mp: number; ip: number } {
  const hint = { mp: 0, ip: 0 };
  if (!text) return hint;
  const mp = text.match(/(?:spend|pay)[^.]{0,30}?(\d+)\s+Mind Points/i);
  const ip = text.match(/(?:spend|pay)[^.]{0,30}?(\d+)\s+Inventory Points/i);
  if (mp) hint.mp = Number(mp[1]);
  if (ip) hint.ip = Number(ip[1]);
  return hint;
}

const DAMAGE_TYPES = "physical|air|wind|bolt|dark|earth|fire|ice|light|poison";

/** Damage of an offensive spell read from its rules text, e.g. "The target suffers 【HR + 15】 Light damage". */
export function parseOffense(
  text: string | undefined
): { dmg: number; type?: string; ignoresResist?: boolean; certain: boolean } | undefined {
  if (!text) return undefined;
  const m = text.match(/HR\s*\+\s*(\d+)([^.]{0,60})/i);
  if (!m) return undefined;
  const type = m[2].match(new RegExp(`\\b(${DAMAGE_TYPES})\\b`, "i"))?.[1]?.toLowerCase();
  return {
    dmg: parseInt(m[1], 10),
    type,
    ignoresResist: /ignores?\s+(?:all\s+)?Resistances?/i.test(text) || undefined,
    // Healing spells can also say "HR +": count it as an attack only when a damage type and "damage" follow.
    certain: !!type && /damage/i.test(m[2]),
  };
}

/** Split **bold** markers into pieces for rendering. */
export function bold(text: string): { t: string; b: boolean }[] {
  return text
    .split(/(\*\*[^*]+\*\*)/g)
    .filter(Boolean)
    .map((part) =>
      part.startsWith("**") && part.endsWith("**")
        ? { t: part.slice(2, -2), b: true }
        : { t: part, b: false }
    );
}
