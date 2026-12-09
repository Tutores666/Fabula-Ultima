import { DiceScene } from "./DiceScene";
import { ATTR_COLOR, BANNER_MS, ROLL_ANIM_MS } from "./constants";
import { decodeTrack } from "./track";
import { playRollSounds, prepareAudio, unlockAudio } from "./sound";
import { SYNC_CHANNEL, soundHandledElsewhere } from "../soundOwner";
import { soundEnabled } from "../settings";
import { describeDice, isRollEntry, outcomeOf } from "../rollFormat";
import type { RollEntry } from "../rolls";
import "./overlay.css";

function el(tag: string, className: string, text?: string): HTMLElement {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function showBanner(e: RollEntry) {
  const root = document.getElementById("banner-root");
  if (!root) return;
  root.textContent = "";

  const tone = e.fumble ? "fumble" : e.crit ? "crit" : e.ok === false ? "miss" : e.ok ? "hit" : "";
  const banner = el("div", `banner ${tone}`.trim());

  banner.append(el("div", "banner-who", `${e.char} · ${e.label}`));

  const total = el("div", "banner-total", String(e.total));
  banner.append(total);
  banner.append(el("div", "banner-detail", describeDice(e)));

  const tags = el("div", "banner-tags");
  if (e.dl !== undefined) tags.append(el("span", "tag", `DL ${e.dl}`));
  const outcome = outcomeOf(e);
  if (outcome) tags.append(el("span", "tag strong", outcome));
  tags.append(el("span", "tag", `HR ${e.hr}`));
  if (e.dmg !== undefined) tags.append(el("span", "tag strong", `ดาเมจ ${e.dmg}`));
  banner.append(tags);

  banner.append(el("div", "banner-who-small", e.who));
  root.append(banner);
  requestAnimationFrame(() => banner.classList.add("in"));
}

function main() {
  const params = new URLSearchParams(window.location.search);
  let entry: unknown;
  try {
    entry = JSON.parse(params.get("r") ?? "");
  } catch {
    return;
  }
  if (!isRollEntry(entry)) return;

  // ?t=<ms> freezes the animation at that moment (used for visual checks).
  const freeze = params.get("t");
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  let scene: DiceScene | undefined;
  try {
    scene = new DiceScene(
      document.getElementById("dice") as HTMLCanvasElement,
      entry.s.map((sides, i) => ({
        sides,
        value: entry.d[i],
        color: ATTR_COLOR[entry.a[i]],
      })),
      {
        reduceMotion,
        totalMs: ROLL_ANIM_MS,
        track: decodeTrack(params.get("k"))?.dice === entry.s.length ? decodeTrack(params.get("k")) : undefined,
      }
    );
  } catch {
    // WebGL unavailable: the result banner still tells everyone the outcome.
  }

  if (freeze !== null) {
    scene?.renderAt(Number(freeze));
    if (Number(freeze) >= (scene?.durationMs ?? ROLL_ANIM_MS)) showBanner(entry);
    return;
  }

  scene?.start();
  try {
    const sync = new BroadcastChannel(SYNC_CHANNEL);
    sync.postMessage({ id: entry.id });
    sync.close();
  } catch {
    // BroadcastChannel unavailable: sound falls back to a fixed delay.
  }
  const track = decodeTrack(params.get("k"));
  if (track && !reduceMotion && soundEnabled() && !soundHandledElsewhere()) {
    // Best effort: works only if the browser lets this page make sound.
    prepareAudio();
    unlockAudio();
    const began = performance.now();
    window.setTimeout(() => playRollSounds(track, -(performance.now() - began) + 150), 150);
  }
  window.setTimeout(() => showBanner(entry), reduceMotion ? 150 : (scene?.durationMs ?? ROLL_ANIM_MS) + 100);
  window.setTimeout(() => document.body.classList.add("leaving"), ROLL_ANIM_MS + BANNER_MS - 450);
}

main();
