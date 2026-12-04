import type { AttrKey } from "../types";

/** Broadcast channel used to tell every connected client to play a roll. */
export const DICE_CHANNEL = "com.fabula-ultima.unofficial/roll";
/** Id of the full-screen modal that hosts the 3D dice. */
export const MODAL_ID = "com.fabula-ultima.unofficial/dice";

/** How long the dice tumble before they settle. */
export const ROLL_ANIM_MS = 3400;
/** How long the result banner stays after the dice settle. */
export const BANNER_MS = 3200;
export const OVERLAY_TOTAL_MS = ROLL_ANIM_MS + BANNER_MS;
/** Results are kept out of logs and panels until the dice have stopped. */
export const REVEAL_MS = ROLL_ANIM_MS + 300;

/** Die colour per attribute so the two dice are easy to tell apart. */
export const ATTR_COLOR: Record<AttrKey, string> = {
  dex: "#2e9e62",
  ins: "#2f7fd8",
  mig: "#d4473d",
  wlp: "#8c58d8",
};
