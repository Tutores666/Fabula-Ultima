import OBR from "@owlbear-rodeo/sdk";
import { DICE_CHANNEL, MODAL_ID, BANNER_MS, OVERLAY_TOTAL_MS, ROLL_ANIM_MS } from "./dice/constants";
import { isRollEntry } from "./rollFormat";
import { overlayEnabled } from "./settings";

/**
 * Hidden page that stays loaded while the extension is enabled in a room.
 * Rolls are queued so simultaneous player rolls are shown in order instead
 * of closing one another's modal before the animation can finish.
 */
let rollQueue: Promise<void> = Promise.resolve();

async function playRoll(entry: import("./rolls").RollEntry): Promise<void> {
  try {
    await OBR.modal.close(MODAL_ID);
  } catch {
    // Nothing to close.
  }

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

  // Physics simulations can take longer than the legacy fixed animation.
  // Keep the modal alive until its dice and result banner have both finished.
  const expectedDuration = Math.max(
    OVERLAY_TOTAL_MS,
    (entry.physicsDurationMs ?? ROLL_ANIM_MS) + BANNER_MS
  );
  await new Promise<void>((resolve) => window.setTimeout(resolve, expectedDuration + 400));
  await OBR.modal.close(MODAL_ID).catch(() => undefined);
}

OBR.onReady(() => {
  OBR.broadcast.onMessage(DICE_CHANNEL, (event) => {
    if (!overlayEnabled()) return;
    const entry = (event.data as { entry?: unknown } | undefined)?.entry;
    if (!isRollEntry(entry)) return;

    // Chain each roll after the previous one. Recover the chain after any
    // unexpected error so one malformed modal cannot block future rolls.
    rollQueue = rollQueue
      .then(() => playRoll(entry))
      .catch(() => undefined);
  });
});
