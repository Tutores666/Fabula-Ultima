import { performance } from "node:perf_hooks";
import { simulatePhysicsRoll } from "../src/dice/physicsSimulation";
import type { DieSides } from "../src/dice/geometry";

const sidesList: DieSides[] = [6, 8, 10, 12];
const iterations = Math.max(1, Math.floor(Number(process.argv[2] ?? 1000)));
if (!Number.isFinite(iterations) || iterations > 10000) {
  throw new Error("Iterations must be between 1 and 10000");
}

const counts = new Map<DieSides, number[]>(
  sidesList.map((sides) => [sides, new Array(sides).fill(0)])
);
let failedRolls = 0;
let totalSimulationMs = 0;
let minAlignment = 1;
const started = performance.now();

for (let i = 0; i < iterations; i++) {
  try {
    const result = await simulatePhysicsRoll(
      sidesList.map((sides) => ({ sides, color: "#ffffff" }))
    );
    totalSimulationMs += result.durationMs;
    for (const die of result.dice) {
      const bucket = counts.get(die.sides);
      if (!bucket || die.value < 1 || die.value > die.sides) {
        throw new Error(`Invalid result for d${die.sides}: ${die.value}`);
      }
      bucket[die.value - 1]++;
      minAlignment = Math.min(minAlignment, die.topAlignment);
    }
  } catch (error) {
    failedRolls++;
    console.error(`Roll ${i + 1} failed:`, error);
  }
}

console.log(`Physics fairness sample: ${iterations} attempts, ${iterations - failedRolls} completed`);
console.log(`Wall time: ${((performance.now() - started) / 1000).toFixed(1)}s`);
console.log(`Average simulated settle time: ${(totalSimulationMs / Math.max(1, iterations - failedRolls)).toFixed(0)}ms per batch`);
console.log(`Minimum top-face alignment: ${minAlignment.toFixed(4)}`);

for (const sides of sidesList) {
  const bucket = counts.get(sides)!;
  const total = bucket.reduce((sum, value) => sum + value, 0);
  const expected = total / sides;
  const chiSquare = bucket.reduce((sum, observed) => {
    const delta = observed - expected;
    return sum + (delta * delta) / expected;
  }, 0);
  const spread = Math.max(...bucket) - Math.min(...bucket);
  console.log(
    `d${sides}: n=${total}, counts=[${bucket.join(", ")}], chi-square=${chiSquare.toFixed(2)} (df=${sides - 1}), spread=${spread}`
  );
}

if (failedRolls > 0) {
  console.error(`WARNING: ${failedRolls} simulation batches failed; inspect timeout and stability.`);
  process.exitCode = 1;
} else {
  console.log("Sampling complete. Interpret chi-square with the sample size; this report alone is not a certification of fairness.");
}
