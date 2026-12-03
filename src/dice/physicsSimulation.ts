import * as CANNON from "cannon-es";
import { Quaternion, Vector3 } from "three";
import { buildDie, type DieSides } from "./geometry";
import { resolveTopFace } from "./faceResolver";

export interface PhysicsDieSpec {
  sides: DieSides;
  color: string;
}

export interface SettledPhysicsDie {
  sides: DieSides;
  value: number;
  color: string;
  position: [number, number, number];
  quaternion: [number, number, number, number];
  topAlignment: number;
}

export interface PhysicsDieTransform {
  position: [number, number, number];
  quaternion: [number, number, number, number];
}

export interface PhysicsFrame {
  dice: PhysicsDieTransform[];
}

export interface PhysicsRollResult {
  mode: "physics";
  dice: SettledPhysicsDie[];
  frames: PhysicsFrame[];
  durationMs: number;
}

export interface PhysicsRollOptions {
  timeoutMs?: number;
  maxDice?: number;
  onCollision?: (intensity: number) => void;
}

const STEP = 1 / 60;
const FLOOR_Z = -2.5;
const DIE_RADIUS = 1.35;
const ARENA_HALF_WIDTH = 8;
const ARENA_HALF_DEPTH = 4.5;

function secureFloat(): number {
  const words = new Uint32Array(1);
  crypto.getRandomValues(words);
  return words[0] / 0x100000000;
}

function secureRange(min: number, max: number): number {
  return min + secureFloat() * (max - min);
}

function makeConvexShape(sides: DieSides, scale: number): CANNON.ConvexPolyhedron {
  const { geometry } = buildDie(sides);
  const positions = geometry.getAttribute("position");
  const vertexMap = new Map<string, number>();
  const vertices: CANNON.Vec3[] = [];
  const faces: number[][] = [];

  const getVertexIndex = (x: number, y: number, z: number): number => {
    const key = [x, y, z].map((v) => v.toFixed(5)).join(",");
    const existing = vertexMap.get(key);
    if (existing !== undefined) return existing;
    const index = vertices.length;
    vertexMap.set(key, index);
    vertices.push(new CANNON.Vec3(x * scale, y * scale, z * scale));
    return index;
  };

  for (const group of geometry.groups) {
    const polygon: number[] = [];
    for (let offset = 0; offset < group.count; offset += 3) {
      const ids = [0, 1, 2].map((corner) => {
        const index = group.start + offset + corner;
        return getVertexIndex(
          positions.getX(index),
          positions.getY(index),
          positions.getZ(index)
        );
      });
      if (offset === 0) polygon.push(...ids);
      else polygon.push(ids[2]);
    }
    // Remove adjacent duplicate indices caused by triangulation.
    const clean = polygon.filter((id, index) => index === 0 || id !== polygon[index - 1]);
    if (clean.length > 2 && clean[0] === clean[clean.length - 1]) clean.pop();
    faces.push(clean);
  }

  geometry.dispose();
  return new CANNON.ConvexPolyhedron({ vertices, faces });
}


function addStaticBox(
  world: CANNON.World,
  position: CANNON.Vec3,
  halfExtents: CANNON.Vec3
): void {
  const body = new CANNON.Body({ mass: 0 });
  body.addShape(new CANNON.Box(halfExtents));
  body.position.copy(position);
  world.addBody(body);
}

/**
 * Runs an authoritative rigid-body simulation. No result face is selected in
 * advance: values are resolved from each body's final physical orientation.
 * A timeout rejects the physics roll so the caller can visibly choose fallback.
 */
export async function simulatePhysicsRoll(
  specs: PhysicsDieSpec[],
  options: PhysicsRollOptions = {}
): Promise<PhysicsRollResult> {
  if (!specs.length || specs.length > (options.maxDice ?? 8)) {
    throw new Error("Unsupported number of dice for physics simulation");
  }

  const world = new CANNON.World({
    gravity: new CANNON.Vec3(0, 0, -9.82),
    allowSleep: true,
  });
  world.broadphase = new CANNON.NaiveBroadphase();
  const solver = new CANNON.GSSolver();
  solver.iterations = 12;
  solver.tolerance = 0.001;
  world.solver = solver;

  const dieMaterial = new CANNON.Material("dice");
  const floorMaterial = new CANNON.Material("felt");
  world.addContactMaterial(new CANNON.ContactMaterial(dieMaterial, floorMaterial, {
    friction: 0.42,
    restitution: 0.28,
  }));
  world.addContactMaterial(new CANNON.ContactMaterial(dieMaterial, dieMaterial, {
    friction: 0.38,
    restitution: 0.22,
  }));

  const floor = new CANNON.Body({ mass: 0, material: floorMaterial });
  floor.addShape(new CANNON.Plane());
  floor.position.set(0, 0, FLOOR_Z);
  world.addBody(floor);

  addStaticBox(world, new CANNON.Vec3(-ARENA_HALF_WIDTH, 0, 0), new CANNON.Vec3(0.25, ARENA_HALF_DEPTH, 5));
  addStaticBox(world, new CANNON.Vec3(ARENA_HALF_WIDTH, 0, 0), new CANNON.Vec3(0.25, ARENA_HALF_DEPTH, 5));
  addStaticBox(world, new CANNON.Vec3(0, -ARENA_HALF_DEPTH, 0), new CANNON.Vec3(ARENA_HALF_WIDTH, 0.25, 5));
  addStaticBox(world, new CANNON.Vec3(0, ARENA_HALF_DEPTH, 0), new CANNON.Vec3(ARENA_HALF_WIDTH, 0.25, 5));

  const bodies = specs.map((spec, index) => {
    const shape = makeConvexShape(spec.sides, DIE_RADIUS);
    const body = new CANNON.Body({
      mass: 1,
      material: dieMaterial,
      shape,
      linearDamping: 0.16,
      angularDamping: 0.18,
      allowSleep: true,
      sleepSpeedLimit: 0.12,
      sleepTimeLimit: 0.7,
    });
    const spacing = Math.min(3.1, (ARENA_HALF_WIDTH * 1.4) / specs.length);
    body.position.set(
      (index - (specs.length - 1) / 2) * spacing + secureRange(-0.25, 0.25),
      secureRange(-1.8, 1.8),
      secureRange(2.5, 4.5)
    );
    body.velocity.set(
      secureRange(-2.8, 2.8),
      secureRange(-2.8, 2.8),
      secureRange(-0.5, 0.8)
    );
    body.angularVelocity.set(
      secureRange(-13, 13),
      secureRange(-13, 13),
      secureRange(-13, 13)
    );
    world.addBody(body);
    body.addEventListener("collide", () => {
      // Cannon dispatches this event for each contact. Use the body's
      // instantaneous speed as a bounded impact-volume hint; the result
      // itself is never derived from audio or presentation data.
      const impact = body.velocity.length();
      if (impact > 1.2) options.onCollision?.(Math.min(1, impact / 10));
    });
    return { body, spec };
  });

  const started = performance.now();
  const timeoutMs = options.timeoutMs ?? 12000;
  let elapsed = 0;
  let settledFrames = 0;
  let frameCount = 0;
  const frames: PhysicsFrame[] = [];

  while (elapsed < timeoutMs) {
    world.step(STEP);
    frameCount++;
    elapsed += STEP * 1000;

    if (frameCount % 4 === 0) {
      frames.push({
        dice: bodies.map(({ body }) => ({
          position: [body.position.x, body.position.y, body.position.z],
          quaternion: [body.quaternion.x, body.quaternion.y, body.quaternion.z, body.quaternion.w],
        })),
      });
    }

    if (bodies.every(({ body }) => body.sleepState === CANNON.Body.SLEEPING)) {
      settledFrames++;
      if (settledFrames >= 8) break;
    } else {
      settledFrames = 0;
    }

    if (frameCount % 8 === 0) {
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
    }
  }

  if (!bodies.every(({ body }) => body.sleepState === CANNON.Body.SLEEPING)) {
    for (const body of [...world.bodies]) world.removeBody(body);
    throw new Error("Physics dice did not settle before timeout");
  }

  const dice = bodies.map(({ body, spec }): SettledPhysicsDie => {
    const visualQuaternion = new Quaternion(
      body.quaternion.x,
      body.quaternion.y,
      body.quaternion.z,
      body.quaternion.w
    ).normalize();
    const resolved = resolveTopFace(spec.sides, visualQuaternion, new Vector3(0, 0, 1));
    return {
      sides: spec.sides,
      value: resolved.value,
      color: spec.color,
      position: [body.position.x, body.position.y, body.position.z],
      quaternion: [
        visualQuaternion.x,
        visualQuaternion.y,
        visualQuaternion.z,
        visualQuaternion.w,
      ],
      topAlignment: resolved.alignment,
    };
  });

  frames.push({
    dice: bodies.map(({ body }) => ({
      position: [body.position.x, body.position.y, body.position.z],
      quaternion: [body.quaternion.x, body.quaternion.y, body.quaternion.z, body.quaternion.w],
    })),
  });
  for (const body of [...world.bodies]) world.removeBody(body);
  return { mode: "physics", dice, frames, durationMs: elapsed };
}
