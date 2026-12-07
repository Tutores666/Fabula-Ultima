import OBR from "@owlbear-rodeo/sdk";
import { DICE_CHANNEL, MODAL_ID, OVERLAY_TOTAL_MS } from "./dice/constants";
import { isRollEntry } from "./rollFormat";
import { decodeTrack } from "./dice/track";
import { overlayEnabled } from "./settings";
import { registerTokenMenu, watchSelection } from "./actionMenu";
import { watchTokenBars } from "./tokenBars";
import { watchTracker } from "./combat";

/**
 * Hidden page that stays loaded while the extension is enabled in a room.
 * It listens for rolls and plays them as 3D dice in a transparent, full-screen
 * modal that does not block the map underneath.
 */
let current = 0;

OBR.onReady(() => {
  // Click your own token: the JRPG command window opens beside it. The context-menu button
  // "แอ็กชัน" does the same for any character (used by the GM).
  registerTokenMenu();
  watchSelection();
  watchTokenBars();
  watchTracker();
  OBR.broadcast.onMessage(DICE_CHANNEL, async (event) => {
    if (!overlayEnabled()) return;
    const data = event.data as { entry?: unknown; track?: unknown } | undefined;
    const entry = data?.entry;
    if (!isRollEntry(entry)) return;
    const track = decodeTrack(data?.track) && typeof data?.track === "string" ? data.track : "";

    const mine = ++current;
    try {
      await OBR.modal.close(MODAL_ID);
    } catch {
      // Nothing to close.
    }
    if (mine !== current) return;

    const url = `${window.location.origin}/dice.html?r=${encodeURIComponent(JSON.stringify(entry))}${
      track ? `&k=${encodeURIComponent(track)}` : ""
    }`;
    try {
      await OBR.modal.open({
        id: MODAL_ID,
        url,
        fullScreen: true,
        hideBackdrop: true,
        hidePaper: true,
        disablePointerEvents: true,
      });
    } catch {
      return;
    }
    window.setTimeout(() => {
      if (mine === current) OBR.modal.close(MODAL_ID).catch(() => undefined);
    }, OVERLAY_TOTAL_MS + 400);
  });
});
