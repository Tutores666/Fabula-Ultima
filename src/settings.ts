const OVERLAY_KEY = "fu-dice-overlay";

/** Whether rolls should be shown as 3D dice over the map on this device. */
export function overlayEnabled(): boolean {
  try {
    return localStorage.getItem(OVERLAY_KEY) !== "off";
  } catch {
    return true;
  }
}

export function setOverlayEnabled(on: boolean): void {
  try {
    localStorage.setItem(OVERLAY_KEY, on ? "on" : "off");
  } catch {
    // Storage can be blocked; the setting just won't persist.
  }
}

const SOUND_KEY = "fu-dice-sound";

/** Dice sounds are on unless the player turned them off on this device. */
export function soundEnabled(): boolean {
  try {
    return localStorage.getItem(SOUND_KEY) !== "0";
  } catch {
    return true;
  }
}

export function setSoundEnabled(on: boolean): void {
  try {
    localStorage.setItem(SOUND_KEY, on ? "1" : "0");
  } catch {
    // Storage unavailable: the setting just does not persist.
  }
}

const AUTO_KEY = "fu-action-auto";

/** Whether selecting your own character token opens the command window by itself. */
export function autoMenuEnabled(): boolean {
  try {
    return localStorage.getItem(AUTO_KEY) !== "0";
  } catch {
    return true;
  }
}

export function setAutoMenuEnabled(on: boolean): void {
  try {
    localStorage.setItem(AUTO_KEY, on ? "1" : "0");
  } catch {
    // Storage unavailable: the setting just does not persist.
  }
}
