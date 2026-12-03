import { Quaternion, Vector3 } from "three";
import { buildDie, type DieSides } from "./geometry";

export interface ResolvedFace {
  value: number;
  alignment: number;
}

/**
 * Resolve the face physically pointing upward after a rigid-body simulation.
 * The quaternion must be the final world orientation of the die mesh.
 * This function never selects or forces an outcome.
 */
export function resolveTopFace(
  sides: DieSides,
  worldQuaternion: Quaternion,
  worldUp: Vector3 = new Vector3(0, 0, 1)
): ResolvedFace {
  const shape = buildDie(sides);
  const up = worldUp.clone().normalize();
  let best: ResolvedFace = { value: 0, alignment: -Infinity };

  for (const face of shape.faces) {
    const worldNormal = face.normal.clone().applyQuaternion(worldQuaternion).normalize();
    const alignment = worldNormal.dot(up);
    if (alignment > best.alignment) {
      best = { value: face.value, alignment };
    }
  }

  shape.geometry.dispose();
  return best;
}
