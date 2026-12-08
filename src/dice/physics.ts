import * as CANNON from "cannon-es";
import { Quaternion, Vector3 } from "three";
import { buildDie, type DieSides, type DieShape } from "./geometry";
import type { Hit, Track } from "./track";

import { ARENA_X, ARENA_Y, DIE_SCALE } from "./arena";

const FPS = 30;
const STEP = 1 / 60;
const MAX_SECONDS = 3.2;
const QUIET_STEPS = 10;

/** Float in [0,1) from crypto randomness. */
function rnd(): number {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return buf[0] / 0x100000000;
}
const between = (a: number, b: number) => a + rnd() * (b - a);

const shapeCache = new Map<DieSides, DieShape>();
const hullCache = new Map<DieSides, CANNON.ConvexPolyhedron>();

function shapeOf(sides: DieSides): DieShape {
  let s = shapeCache.get(sides);
  if (!s) shapeCache.set(sides, (s = buildDie(sides)));
  return s;
}

function hullOf(sides: DieSides): CANNON.ConvexPolyhedron {
  let hull = hullCache.get(sides);
  if (hull) return hull;
  const pos = shapeOf(sides).geometry.getAttribute("position");
  const index = new Map<string, number>();
  const vertices: CANNON.Vec3[] = [];
  const idx: number[] = [];
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) * DIE_SCALE;
    const y = pos.getY(i) * DIE_SCALE;
    const z = pos.getZ(i) * DIE_SCALE;
    const key = `${x.toFixed(3)},${y.toFixed(3)},${z.toFixed(3)}`;
    let n = index.get(key);
    if (n === undefined) {
      n = vertices.length;
      vertices.push(new CANNON.Vec3(x, y, z));
      index.set(key, n);
    }
    idx.push(n);
  }
  const faces: number[][] = [];
  for (let i = 0; i < idx.length; i += 3) faces.push([idx[i], idx[i + 1], idx[i + 2]]);
  hull = new CANNON.ConvexPolyhedron({ vertices, faces });
  hullCache.set(sides, hull);
  return hull;
}

/** Which face points at the camera (+z) for a given rotation. */
export function topFace(sides: DieSides, q: { x: number; y: number; z: number; w: number }) {
  const rot = new Quaternion(q.x, q.y, q.z, q.w);
  let best = { value: 1, dot: -2 };
  for (const f of shapeOf(sides).faces) {
    const dot = f.normal.clone().applyQuaternion(rot).z;
    if (dot > best.dot) best = { value: f.value, dot };
  }
  return best;
}

function wall(world: CANNON.World, x: number, y: number, z: number, hx: number, hy: number, hz: number) {
  const body = new CANNON.Body({ mass: 0, shape: new CANNON.Box(new CANNON.Vec3(hx, hy, hz)) });
  body.position.set(x, y, z);
  body.material = world.defaultMaterial;
  world.addBody(body);
}

interface Attempt {
  values: number[];
  track: Track;
  settled: boolean;
  flat: boolean;
}

function attempt(sizes: DieSides[]): Attempt {
  const world = new CANNON.World({ gravity: new CANNON.Vec3(0, 0, -70) });
  world.defaultContactMaterial.friction = 0.3;
  world.defaultContactMaterial.restitution = 0.3;
  (world.solver as CANNON.GSSolver).iterations = 14;

  const floor = new CANNON.Body({ mass: 0, shape: new CANNON.Plane() });
  floor.material = world.defaultMaterial;
  world.addBody(floor);
  const W = 1;
  wall(world, ARENA_X + W, 0, 4, W, ARENA_Y + 4, 6);
  wall(world, -ARENA_X - W, 0, 4, W, ARENA_Y + 4, 6);
  wall(world, 0, ARENA_Y + W, 4, ARENA_X + 4, W, 6);
  wall(world, 0, -ARENA_Y - W, 4, ARENA_X + 4, W, 6);
  wall(world, 0, 0, 14 + W, ARENA_X + 4, ARENA_Y + 4, W);

  const side = rnd() < 0.5 ? -1 : 1;
  const bodies = sizes.map((sides, i) => {
    const body = new CANNON.Body({ mass: 1, shape: hullOf(sides) });
    body.position.set(
      side * (ARENA_X - 1.6) + between(-0.4, 0.4),
      (i - (sizes.length - 1) / 2) * 2.6 + between(-0.5, 0.5),
      between(3, 4)
    );
    const q = new Quaternion().setFromUnitVectors(
      new Vector3(0, 0, 1),
      new Vector3(between(-1, 1), between(-1, 1), between(-1, 1)).normalize()
    );
    body.quaternion.set(q.x, q.y, q.z, q.w);
    body.velocity.set(-side * between(16, 24), between(-6, 6), between(-1.5, 1));
    body.angularVelocity.set(between(-28, 28), between(-28, 28), between(-28, 28));
    body.linearDamping = 0.06;
    body.angularDamping = 0.25;
    body.material = world.defaultMaterial;
    world.addBody(body);
    return body;
  });

  const hits: Hit[] = [];
  const lastHit = new Map<number, number>();
  let stepNo = 0;
  for (const body of bodies) {
    body.addEventListener("collide", (e: { body: CANNON.Body; contact: CANNON.ContactEquation }) => {
      const speed = Math.abs(e.contact.getImpactVelocityAlongNormal());
      if (speed < 3) return;
      const isStatic = e.body.type === CANNON.Body.STATIC;
      const kind: Hit["kind"] = !isStatic ? "dice" : e.body.shapes[0] instanceof CANNON.Plane ? "floor" : "wall";
      const ms = stepNo * STEP * 1000;
      const last = lastHit.get(body.id) ?? -1e9;
      if (ms - last < 180) return; // like the Owlbear dice: one sound per die at a time
      lastHit.set(body.id, ms);
      const strength = Math.min(1, speed / 20);
      // One physical knock can report several contacts; keep the strongest.
      const near = hits.find((h) => h.kind === kind && Math.abs(h.ms - ms) < 45);
      if (near) {
        if (strength > near.strength) near.strength = strength;
      } else {
        hits.push({ ms, kind, strength });
      }
    });
  }
  const rows: number[][] = [];
  const snap = () => {
    const row: number[] = [];
    for (const b of bodies) {
      row.push(b.position.x, b.position.y, b.position.z);
      row.push(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w);
    }
    rows.push(row);
  };
  snap();

  const every = Math.round(1 / STEP / FPS);
  let quiet = 0;
  let settled = false;
  const maxSteps = Math.floor(MAX_SECONDS / STEP);
  for (let step = 1; step <= maxSteps; step++) {
    stepNo = step;
    world.step(STEP);
    if (step % every === 0) snap();
    const still = bodies.every((b) => b.velocity.length() < 0.25 && b.angularVelocity.length() < 0.5);
    quiet = still ? quiet + 1 : 0;
    if (quiet >= QUIET_STEPS) {
      settled = true;
      break;
    }
  }
  snap(); // final resting pose

  const tops = bodies.map((b, i) => topFace(sizes[i], b.quaternion));
  const data = new Float32Array(rows.length * bodies.length * 7);
  rows.forEach((r, i) => data.set(r, i * r.length));
  return {
    values: tops.map((t) => t.value),
    track: { dice: bodies.length, fps: FPS, frames: rows.length, data, hits: hits.sort((a, b) => a.ms - b.ms) },
    settled,
    // A die leaning on a wall or another die does not show one clear face.
    flat: tops.every((t) => t.dot > 0.985) && bodies.every((b) => b.position.z < DIE_SCALE * 1.05),
  };
}

export interface PhysicsRoll {
  values: number[];
  track: Track;
}

/** Throw the dice; the faces they land on are the result. */
export function throwDice(sizes: DieSides[]): PhysicsRoll {
  let last: Attempt | undefined;
  for (let i = 0; i < 8; i++) {
    last = attempt(sizes);
    if (last.settled && last.flat) break;
  }
  return { values: last!.values, track: last!.track };
}
