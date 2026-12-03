import { Quaternion, Vector3 } from "three";
import { buildDie, type DieSides } from "../src/dice/geometry";
import { resolveTopFace } from "../src/dice/faceResolver";

const fail = (message: string): never => {
  console.error("FAIL:", message);
  process.exit(1);
};

for (const sides of [6, 8, 10, 12] as DieSides[]) {
  const { faces, geometry } = buildDie(sides);
  for (const face of faces) {
    // Rotate the chosen local face normal exactly onto world-up.
    const orientation = new Quaternion().setFromUnitVectors(
      face.normal.clone().normalize(),
      new Vector3(0, 0, 1)
    );
    const resolved = resolveTopFace(sides, orientation);
    if (resolved.value !== face.value) {
      fail(`d${sides}: expected face ${face.value}, got ${resolved.value}`);
    }
    if (resolved.alignment < 0.999) {
      fail(`d${sides}: expected near-perfect upward alignment, got ${resolved.alignment}`);
    }
  }
  geometry.dispose();
  console.log(`d${sides}: all ${sides} face orientations resolve correctly`);
}
console.log("OK physics face resolver");
