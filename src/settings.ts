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
