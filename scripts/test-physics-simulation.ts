import { simulatePhysicsRoll } from "../src/dice/physicsSimulation";
import type { DieSides } from "../src/dice/geometry";

const fail = (message: string): never => {
  console.error("FAIL:", message);
  process.exit(1);
};

const specs: { sides: DieSides; color: string }[] = [
  { sides: 6, color: "#2e9e62" },
  { sides: 8, color: "#2f7fd8" },
  { sides: 10, color: "#d4473d" },
  { sides: 12, color: "#8c58d8" },
];

const result = await simulatePhysicsRoll(specs);

if (result.mode !== "physics") fail("simulation did not report physics mode");
if (result.dice.length !== specs.length) fail("simulation returned the wrong dice count");
if (result.frames.length < 2 || result.frames.length > 200) {
  fail(`trajectory frame count out of bounds: ${result.frames.length}`);
}
if (!(result.durationMs > 0 && result.durationMs <= 12000)) {
  fail(`invalid simulation duration: ${result.durationMs}`);
}

for (const die of result.dice) {
  if (!Number.isInteger(die.value) || die.value < 1 || die.value > die.sides) {
    fail(`d${die.sides}: invalid resolved value ${die.value}`);
  }
  if (!Number.isFinite(die.topAlignment) || die.topAlignment < 0.5) {
    fail(`d${die.sides}: invalid top-face alignment ${die.topAlignment}`);
  }
  if (die.position.some((value) => !Number.isFinite(value))) {
    fail(`d${die.sides}: non-finite settled position`);
  }
  if (die.position[2] < -2.3) {
    fail(`d${die.sides}: die settled below the tray floor (${die.position[2]})`);
  }
  const quaternionLength = Math.hypot(...die.quaternion);
  if (Math.abs(quaternionLength - 1) > 0.02) {
    fail(`d${die.sides}: invalid settled quaternion length ${quaternionLength}`);
  }
  console.log(`d${die.sides}: settled on face ${die.value}, alignment ${die.topAlignment.toFixed(3)}`);
}

for (const frame of result.frames) {
  if (frame.dice.length !== specs.length) fail("trajectory frame has a mismatched dice count");
  for (const die of frame.dice) {
    if (die.position.some((value) => !Number.isFinite(value))) fail("non-finite trajectory position");
    const quaternionLength = Math.hypot(...die.quaternion);
    if (Math.abs(quaternionLength - 1) > 0.02) fail("invalid trajectory quaternion");
  }
}

let timeoutRejected = false;
try {
  await simulatePhysicsRoll([{ sides: 6, color: "#ffffff" }], { timeoutMs: 1 });
} catch {
  timeoutRejected = true;
}
if (!timeoutRejected) fail("a one-millisecond timeout should reject an unsettled roll");

console.log(`OK physics simulation: ${result.frames.length} frames, ${result.durationMs} ms`);
console.log("OK timeout fallback gate");
