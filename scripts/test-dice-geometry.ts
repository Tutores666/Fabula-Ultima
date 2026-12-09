import { buildDie, type DieSides } from "../src/dice/geometry";

const fail = (msg: string): never => {
  console.error("FAIL:", msg);
  process.exit(1);
};

for (const sides of [6, 8, 10, 12] as DieSides[]) {
  const { faces, geometry } = buildDie(sides);

  if (faces.length !== sides) fail(`d${sides}: expected ${sides} faces, got ${faces.length}`);

  const values = faces.map((f) => f.value).sort((a, b) => a - b);
  const expected = Array.from({ length: sides }, (_, i) => i + 1);
  if (values.join() !== expected.join()) fail(`d${sides}: face values ${values.join()}`);

  // Opposite faces (antiparallel normals) must add up to sides + 1.
  for (const f of faces) {
    const opposite = faces.find((g) => f.normal.dot(g.normal) < -0.999);
    if (!opposite) fail(`d${sides}: face ${f.value} has no opposite face`);
    else if (f.value + opposite.value !== sides + 1)
      fail(`d${sides}: ${f.value} opposite ${opposite.value}`);
  }

  // Every face is planar: all vertices of a group share the face normal's plane.
  const pos = geometry.getAttribute("position");
  for (const g of geometry.groups) {
    const face = faces[g.materialIndex ?? 0];
    const d0 = face.normal.x * pos.getX(g.start) + face.normal.y * pos.getY(g.start) + face.normal.z * pos.getZ(g.start);
    for (let i = g.start; i < g.start + g.count; i++) {
      const d = face.normal.x * pos.getX(i) + face.normal.y * pos.getY(i) + face.normal.z * pos.getZ(i);
      if (Math.abs(d - d0) > 1e-5) fail(`d${sides}: face ${face.value} not planar (${d} vs ${d0})`);
    }
    // Triangles must wind counter-clockwise seen from outside.
    for (let i = g.start; i < g.start + g.count; i += 3) {
      const ax = pos.getX(i), ay = pos.getY(i), az = pos.getZ(i);
      const bx = pos.getX(i + 1) - ax, by = pos.getY(i + 1) - ay, bz = pos.getZ(i + 1) - az;
      const cx = pos.getX(i + 2) - ax, cy = pos.getY(i + 2) - ay, cz = pos.getZ(i + 2) - az;
      const nx = by * cz - bz * cy, ny = bz * cx - bx * cz, nz = bx * cy - by * cx;
      if (nx * face.normal.x + ny * face.normal.y + nz * face.normal.z <= 0)
        fail(`d${sides}: face ${face.value} triangle winds inward`);
    }
  }

  // Numbers must fit inside the face.
  for (const f of faces) if (!(f.rIn > 0.05)) fail(`d${sides}: face ${f.value} too small (${f.rIn})`);

  console.log(`d${sides}: ${faces.length} faces OK, inradius ${faces[0].rIn.toFixed(3)}`);
}
console.log("OK dice geometry");
