import OBR from "@owlbear-rodeo/sdk";
import { DICE_CHANNEL, MODAL_ID, OVERLAY_TOTAL_MS } from "./dice/constants";
import { isRollEntry } from "./rollFormat";
import { overlayEnabled } from "./settings";

/**
 * Hidden page that stays loaded while the extension is enabled in a room.
 * It listens for rolls and plays them as 3D dice in a transparent, full-screen
 * modal that does not block the map underneath.
 */
let current = 0;

OBR.onReady(() => {
  OBR.broadcast.onMessage(DICE_CHANNEL, async (event) => {
    if (!overlayEnabled()) return;
    const entry = (event.data as { entry?: unknown } | undefined)?.entry;
    if (!isRollEntry(entry)) return;

    const mine = ++current;
    try {
      await OBR.modal.close(MODAL_ID);
    } catch {
      // Nothing to close.
    }
    if (mine !== current) return;

    const url = `${window.location.origin}/dice.html?r=${encodeURIComponent(JSON.stringify(entry))}`;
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
