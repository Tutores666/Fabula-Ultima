/** Shared by the sound host (sheet / command window) and the dice overlay. No OBR import: the overlay stays small. */
export const OWNER_KEY = "fu-sound-owner";
export const LAST_KEY = "fu-sound-last";
/** The dice overlay announces here the moment its dice start moving, so sound can line up. */
export const SYNC_CHANNEL = "fu-dice-sync";

export const readKey = (k: string): string | null => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};
export const writeKey = (k: string, v: string): void => {
  try {
    localStorage.setItem(k, v);
  } catch {
    // ignore
  }
};

/** True when a clicked page is handling the sound right now. */
export function soundHandledElsewhere(): boolean {
  return Date.now() - Number(readKey(OWNER_KEY) ?? 0) < 2500;
}
