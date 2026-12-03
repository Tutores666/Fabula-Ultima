import { DiceScene } from "./DiceScene";
import { ATTR_COLOR, BANNER_MS, ROLL_ANIM_MS } from "./constants";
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
  if (e.rollMode) tags.append(el("span", "tag", e.rollMode === "physics" ? "Physics" : "Fallback"));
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
        finalQuaternion: entry.physicsQuaternions?.[i],
        finalPosition: entry.physicsPositions?.[i],
        trajectory: entry.physicsFrames?.map((frame) => frame.dice[i]),
      })),
      { reduceMotion, totalMs: entry.physicsDurationMs ?? ROLL_ANIM_MS }
    );
  } catch {
    // WebGL unavailable: the result banner still tells everyone the outcome.
  }

  if (freeze !== null) {
    scene?.renderAt(Number(freeze));
    if (Number(freeze) >= ROLL_ANIM_MS) showBanner(entry);
    return;
  }

  scene?.start();
  const animationMs = reduceMotion ? 150 : (entry.physicsDurationMs ?? ROLL_ANIM_MS);
  window.setTimeout(() => showBanner(entry), animationMs);
  window.setTimeout(() => document.body.classList.add("leaving"), animationMs + BANNER_MS - 450);
}

main();
