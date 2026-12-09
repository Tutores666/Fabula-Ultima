import OBR from "@owlbear-rodeo/sdk";
import { DICE_CHANNEL } from "./dice/constants";
import { audioRunning, playRollSounds, prepareAudio, unlockAudio } from "./dice/sound";
import { decodeTrack, type Track } from "./dice/track";
import { overlayEnabled, soundEnabled } from "./settings";
import { LAST_KEY, OWNER_KEY, SYNC_CHANNEL, readKey, writeKey } from "./soundOwner";

/**
 * Dice sound is played from the pages the player actually clicks in (the sheet
 * and the token command window). Browsers refuse sound in the transparent dice
 * overlay because nobody clicked inside it, so those pages take over: they
 * unlock audio on the first click and play the knocks for every roll.
 *
 * While one of these pages can play, it leaves a timestamp in local storage so
 * the overlay stays quiet instead of doubling the sound.
 */
/** If the overlay never reports that it started, play after this long anyway. */
const FALLBACK_MS = 1200;

const get = readKey;
const set = writeKey;

/** What this page knows about sound, for the status line on the sheet. */
export const soundStatus = { lastRoll: "ยังไม่มีการทอย", plays: 0 };
const listeners = new Set<() => void>();
export function onSoundStatus(cb: () => void): () => void {
  listeners.add(cb);
  return () => void listeners.delete(cb);
}
const note = (text: string) => {
  soundStatus.lastRoll = `${new Date().toLocaleTimeString()} ${text}`;
  listeners.forEach((cb) => cb());
};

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

  // Rolls waiting for their dice to appear on screen.
  const waiting = new Map<string, { track: Track; timer: number }>();
  const play = (id: string) => {
    const w = waiting.get(id);
    if (!w) return;
    window.clearTimeout(w.timer);
    waiting.delete(id);
    if (get(LAST_KEY) === id) return; // another open page already played it
    set(LAST_KEY, id);
    set(OWNER_KEY, String(Date.now()));
    const ok = playRollSounds(w.track, 0);
    if (ok) soundStatus.plays++;
    note(ok ? `เล่นเสียง ${w.track.hits?.length ?? 0} ครั้ง` : "เล่นไม่ได้: เบราว์เซอร์ยังไม่ให้เสียง");
  };

  try {
    const sync = new BroadcastChannel(SYNC_CHANNEL);
    sync.onmessage = (e: MessageEvent) => {
      const id = (e.data as { id?: unknown } | undefined)?.id;
      if (typeof id === "string") play(id);
    };
  } catch {
    // The fallback timer below handles it.
  }

  OBR.onReady(() => {
    OBR.broadcast.onMessage(DICE_CHANNEL, (event) => {
      if (!soundEnabled()) return note("ข้าม: ปิดเสียงอยู่");
      if (!overlayEnabled()) return note("ข้าม: ปิดเต๋า 3D อยู่");
      if (!audioRunning()) return note("ข้าม: ยังไม่ได้คลิกในหน้านี้ (เสียงยังไม่ปลดล็อก)");
      const data = event.data as { entry?: { id?: unknown }; track?: unknown } | undefined;
      const track = decodeTrack(data?.track);
      const id = String(data?.entry?.id ?? "");
      if (!track?.hits?.length || !id) return note("ข้าม: การทอยนี้ไม่มีข้อมูลการชน");
      set(OWNER_KEY, String(Date.now())); // keep the overlay quiet while we wait for it
      const timer = window.setTimeout(() => play(id), FALLBACK_MS);
      waiting.set(id, { track, timer });
    });
  });
}
