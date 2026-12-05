import OBR from "@owlbear-rodeo/sdk";
import { DICE_CHANNEL } from "./dice/constants";
import { audioRunning, playRollSounds, prepareAudio, unlockAudio } from "./dice/sound";
import { decodeTrack } from "./dice/track";
import { overlayEnabled, soundEnabled } from "./settings";
import { LAST_KEY, OWNER_KEY, readKey, writeKey } from "./soundOwner";

/**
 * Dice sound is played from the pages the player actually clicks in (the sheet
 * and the token command window). Browsers refuse sound in the transparent dice
 * overlay because nobody clicked inside it, so those pages take over: they
 * unlock audio on the first click and play the knocks for every roll.
 *
 * While one of these pages can play, it leaves a timestamp in local storage so
 * the overlay stays quiet instead of doubling the sound.
 */
/** The overlay needs a moment to open after a roll is sent. */
const OVERLAY_LAG_MS = 350;

const get = readKey;
const set = writeKey;

let started = false;

export function startSoundHost(): void {
  if (started) return;
  started = true;
  prepareAudio();

  const unlock = () => {
    unlockAudio();
  };
  window.addEventListener("pointerdown", unlock, { capture: true });
  window.addEventListener("keydown", unlock, { capture: true });

  window.setInterval(() => {
    if (audioRunning() && soundEnabled()) set(OWNER_KEY, String(Date.now()));
  }, 1000);

  OBR.onReady(() => {
    OBR.broadcast.onMessage(DICE_CHANNEL, (event) => {
      if (!soundEnabled() || !overlayEnabled() || !audioRunning()) return;
      const data = event.data as { entry?: { id?: unknown }; track?: unknown } | undefined;
      const track = decodeTrack(data?.track);
      const id = String(data?.entry?.id ?? "");
      if (!track || !id) return;
      if (get(LAST_KEY) === id) return; // another open page already played it
      set(LAST_KEY, id);
      set(OWNER_KEY, String(Date.now()));
      playRollSounds(track, OVERLAY_LAG_MS);
    });
  });
}
