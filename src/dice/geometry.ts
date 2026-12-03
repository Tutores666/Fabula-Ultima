import { BufferGeometry, Float32BufferAttribute, Vector3 } from "three";

export type DieSides = 6 | 8 | 10 | 12;

export interface FaceInfo {
  /** Outward unit normal in the die's local space. */
  normal: Vector3;
  /** Number printed on this face. */
  value: number;
  /** Face polygon in its own plane (x right, y up), used to draw the texture. */
  poly: [number, number][];
  /** Half-size of the square texture area, in the same units as `poly`. */
  S: number;
  /** Radius of the largest circle around the centre that fits in the polygon. */
  rIn: number;
}

export interface DieShape {
  geometry: BufferGeometry;
  faces: FaceInfo[];
}

const PHI = (1 + Math.sqrt(5)) / 2;
const SIGNS = [-1, 1];

const vec = (x: number, y: number, z: number) => new Vector3(x, y, z);

/** Faces of a convex solid, found as the vertices that lie farthest along each given normal. */
function facesFromNormals(verts: Vector3[], normals: Vector3[]): Vector3[][] {
  return normals.map((n) => {
    const dir = n.clone().normalize();
    let max = -Infinity;
    for (const p of verts) max = Math.max(max, p.dot(dir));
    return verts.filter((p) => p.dot(dir) > max - 1e-4);
  });
}

function cubeFaces(): Vector3[][] {
  const verts: Vector3[] = [];
  for (const x of SIGNS) for (const y of SIGNS) for (const z of SIGNS) verts.push(vec(x, y, z));
  const normals = [vec(1, 0, 0), vec(-1, 0, 0), vec(0, 1, 0), vec(0, -1, 0), vec(0, 0, 1), vec(0, 0, -1)];
  return facesFromNormals(verts, normals);
}

function octahedronFaces(): Vector3[][] {
  const verts = [vec(1, 0, 0), vec(-1, 0, 0), vec(0, 1, 0), vec(0, -1, 0), vec(0, 0, 1), vec(0, 0, -1)];
  const normals: Vector3[] = [];
  for (const x of SIGNS) for (const y of SIGNS) for (const z of SIGNS) normals.push(vec(x, y, z));
  return facesFromNormals(verts, normals);
}

function dodecahedronFaces(): Vector3[][] {
  const verts: Vector3[] = [];
  for (const x of SIGNS) for (const y of SIGNS) for (const z of SIGNS) verts.push(vec(x, y, z));
  for (const a of SIGNS) {
    for (const b of SIGNS) {
      verts.push(vec(0, a / PHI, b * PHI));
      verts.push(vec(a / PHI, b * PHI, 0));
      verts.push(vec(a * PHI, 0, b / PHI));
    }
  }
  const normals: Vector3[] = [];
  for (const a of SIGNS) {
    for (const b of SIGNS) {
      normals.push(vec(0, a * PHI, b));
      normals.push(vec(a, 0, b * PHI));
      normals.push(vec(a * PHI, b, 0));
    }
  }
  return facesFromNormals(verts, normals);
}

/** Pentagonal trapezohedron: ten kite faces, the classic d10. */
function trapezohedronFaces(): Vector3[][] {
  const c = Math.cos(Math.PI / 5);
  const h = 1;
  // Chosen so each kite is exactly planar.
  const z0 = (h * (1 - c)) / (1 + c);
  const ring: Vector3[] = [];
  for (let k = 0; k < 10; k++) {
    const angle = (k * Math.PI) / 5;
    ring.push(vec(Math.cos(angle), Math.sin(angle), k % 2 === 0 ? z0 : -z0));
  }
  const top = vec(0, 0, h);
  const bottom = vec(0, 0, -h);
  const r = (k: number) => ring[((k % 10) + 10) % 10];
  const faces: Vector3[][] = [];
  for (let j = 0; j < 5; j++) {
    faces.push([top, r(2 * j), r(2 * j + 1), r(2 * j + 2)]);
    faces.push([bottom, r(2 * j + 1), r(2 * j + 2), r(2 * j + 3)]);
  }
  return faces;
}

const POLYHEDRA: Record<DieSides, () => Vector3[][]> = {
  6: cubeFaces,
  8: octahedronFaces,
  10: trapezohedronFaces,
  12: dodecahedronFaces,
};

/**
 * Build the geometry and per-face data for a die. The solid is scaled so its
 * circumradius is 1. Numbers are placed so opposite faces add up to sides + 1.
 */
export function buildDie(sides: DieSides): DieShape {
  const raw = POLYHEDRA[sides]();
  const radius = Math.max(...raw.flat().map((p) => p.length()));

  const prepared = raw.map((verts) => {
    const pts = verts.map((p) => p.clone().divideScalar(radius));
    const center = pts.reduce((acc, p) => acc.add(p), vec(0, 0, 0)).divideScalar(pts.length);
    const normal = new Vector3()
      .crossVectors(pts[1].clone().sub(pts[0]), pts[2].clone().sub(pts[0]))
      .normalize();
    if (normal.dot(center) < 0) normal.negate();

    const u = pts[0].clone().sub(center);
    u.sub(normal.clone().multiplyScalar(u.dot(normal))).normalize();
    const w = new Vector3().crossVectors(normal, u);

    const sorted = pts
      .map((p) => {
        const d = p.clone().sub(center);
        return { p, x: d.dot(u), y: d.dot(w) };
      })
      .sort((a, b) => Math.atan2(a.y, a.x) - Math.atan2(b.y, b.x));

    const S = Math.max(...sorted.map((s) => Math.hypot(s.x, s.y)));
    let rIn = Infinity;
    for (let i = 0; i < sorted.length; i++) {
      const a = sorted[i];
      const b = sorted[(i + 1) % sorted.length];
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      rIn = Math.min(rIn, Math.abs(a.x * b.y - b.x * a.y) / len);
    }
    return { center, normal, sorted, S, rIn };
  });

  // Number the faces so opposite faces sum to sides + 1.
  const values: number[] = new Array(prepared.length).fill(0);
  let next = 1;
  for (let i = 0; i < prepared.length; i++) {
    if (values[i]) continue;
    let opposite = -1;
    let best = Infinity;
    for (let j = 0; j < prepared.length; j++) {
      if (j === i || values[j]) continue;
      const d = prepared[i].normal.dot(prepared[j].normal);
      if (d < best) {
        best = d;
        opposite = j;
      }
    }
    values[i] = next;
    if (opposite >= 0) values[opposite] = sides + 1 - next;
    next++;
  }

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const geometry = new BufferGeometry();
  const faces: FaceInfo[] = [];

  prepared.forEach((f, index) => {
    const start = positions.length / 3;
    const { sorted, normal, S } = f;
    for (let i = 1; i < sorted.length - 1; i++) {
      for (const s of [sorted[0], sorted[i], sorted[i + 1]]) {
        positions.push(s.p.x, s.p.y, s.p.z);
        normals.push(normal.x, normal.y, normal.z);
        uvs.push(0.5 + s.x / (2 * S), 0.5 + s.y / (2 * S));
      }
    }
    geometry.addGroup(start, positions.length / 3 - start, index);
    faces.push({
      normal: normal.clone(),
      value: values[index],
      poly: sorted.map((s) => [s.x, s.y] as [number, number]),
      S,
      rIn: f.rIn,
    });
  });

  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new Float32BufferAttribute(normals, 3));
  geometry.setAttribute("uv", new Float32BufferAttribute(uvs, 2));
  return { geometry, faces };
}
