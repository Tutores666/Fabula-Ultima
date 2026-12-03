import {
  AmbientLight,
  CanvasTexture,
  DirectionalLight,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Quaternion,
  Scene,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
} from "three";
import { buildDie, type DieShape, type DieSides, type FaceInfo } from "./geometry";

export interface DieSpec {
  sides: DieSides;
  /** The face that must end up facing the camera. */
  value: number;
  color: string;
  /** Final orientation from the authoritative rigid-body simulation. */
  finalQuaternion?: [number, number, number, number];
  finalPosition?: [number, number, number];
  trajectory?: { position: [number, number, number]; quaternion: [number, number, number, number] }[];
}

interface Runtime {
  mesh: Mesh;
  shadow: Mesh;
  start: Vector3;
  end: Vector3;
  finalQuat: Quaternion;
  spinAxis: Vector3;
  spinAngle: number;
  delay: number;
  duration: number;
  baseScale: number;
  trajectory?: { position: [number, number, number]; quaternion: [number, number, number, number] }[];
}

const CAMERA_Z = 16;
const FOV = 35;
const DIE_RADIUS = 1.7;
const TEX_SIZE = 192;

const rand = (min: number, max: number) => min + Math.random() * (max - min);

// Cannon's tray uses Z-up; the overlay camera uses Y-up.
// Rotate the entire physical coordinate frame +90 degrees around X.
const PHYSICS_TO_VIEW = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), Math.PI / 2);
const VIEW_TO_PHYSICS = PHYSICS_TO_VIEW.clone().invert();

function physicsPositionToView(position: [number, number, number]): Vector3 {
  return new Vector3(position[0], position[2] + 2.5, -position[1]);
}

function physicsQuaternionToView(rotation: [number, number, number, number]): Quaternion {
  return PHYSICS_TO_VIEW.clone()
    .multiply(new Quaternion(...rotation))
    .multiply(VIEW_TO_PHYSICS)
    .normalize();
}

function faceTexture(face: FaceInfo, color: string): CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = TEX_SIZE;
  const ctx = canvas.getContext("2d")!;

  ctx.fillStyle = color;
  ctx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);

  // Soft light from the top of the face.
  const glow = ctx.createRadialGradient(TEX_SIZE / 2, TEX_SIZE * 0.35, 6, TEX_SIZE / 2, TEX_SIZE / 2, TEX_SIZE * 0.7);
  glow.addColorStop(0, "rgba(255,255,255,0.28)");
  glow.addColorStop(1, "rgba(0,0,0,0.18)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);

  // Edge outline following the real polygon.
  const pt = ([x, y]: [number, number]) => [
    TEX_SIZE * (0.5 + x / (2 * face.S)),
    TEX_SIZE * (0.5 - y / (2 * face.S)),
  ];
  ctx.beginPath();
  face.poly.forEach((p, i) => {
    const [cx, cy] = pt(p);
    if (i === 0) ctx.moveTo(cx, cy);
    else ctx.lineTo(cx, cy);
  });
  ctx.closePath();
  ctx.lineJoin = "round";
  ctx.lineWidth = 14;
  ctx.strokeStyle = "rgba(10,12,40,0.55)";
  ctx.stroke();
  ctx.lineWidth = 3;
  ctx.strokeStyle = "rgba(255,255,255,0.55)";
  ctx.stroke();

  const label = String(face.value);
  const rInPx = (face.rIn / face.S) * (TEX_SIZE / 2);
  const fontSize = Math.min(rInPx * 1.3, TEX_SIZE * 0.42) * (label.length > 1 ? 0.82 : 1);
  ctx.font = `700 ${fontSize}px Georgia, "Times New Roman", serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  ctx.lineWidth = fontSize * 0.14;
  ctx.strokeStyle = "rgba(8,10,40,0.6)";
  ctx.strokeText(label, TEX_SIZE / 2, TEX_SIZE / 2);
  ctx.fillStyle = "#ffffff";
  ctx.fillText(label, TEX_SIZE / 2, TEX_SIZE / 2);

  // 6 and 9 look alike upside down: underline them like real dice.
  if (label === "6" || label === "9") {
    ctx.fillRect(TEX_SIZE / 2 - fontSize * 0.28, TEX_SIZE / 2 + fontSize * 0.5, fontSize * 0.56, fontSize * 0.07);
  }

  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function shadowTexture(): CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext("2d")!;
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  g.addColorStop(0, "rgba(0,0,0,0.85)");
  g.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return new CanvasTexture(canvas);
}

/**
 * Presents the authoritative roll outcome in a synchronized 3D overlay.
 * Physics-derived final orientations and positions are used when available;
 * the legacy deterministic animation remains for older/fallback roll entries.
 */
export class DiceScene {
  private renderer: WebGLRenderer;
  private scene = new Scene();
  private camera = new PerspectiveCamera(FOV, 1, 0.1, 100);
  private dice: Runtime[] = [];
  private shapes = new Map<DieSides, DieShape>();
  private shadowTex = shadowTexture();
  private frame = 0;
  private startedAt = 0;
  private disposed = false;

  constructor(
    private canvas: HTMLCanvasElement,
    private specs: DieSpec[],
    private opts: { reduceMotion: boolean; totalMs: number }
  ) {
    this.renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.camera.position.set(0, 0, CAMERA_Z);
    this.camera.lookAt(0, 0, 0);

    this.scene.add(new AmbientLight(0xffffff, 1.5));
    const key = new DirectionalLight(0xffffff, 2.6);
    key.position.set(3, 6, 12);
    this.scene.add(key);
    const rim = new DirectionalLight(0x9fb4ff, 0.8);
    rim.position.set(-6, -3, 6);
    this.scene.add(rim);

    this.resize();
    this.build();
    window.addEventListener("resize", this.onResize);
  }

  private shape(sides: DieSides): DieShape {
    let shape = this.shapes.get(sides);
    if (!shape) {
      shape = buildDie(sides);
      this.shapes.set(sides, shape);
    }
    return shape;
  }

  private halfExtent(): { halfW: number; halfH: number } {
    const halfH = CAMERA_Z * Math.tan((FOV * Math.PI) / 360);
    return { halfW: halfH * this.camera.aspect, halfH };
  }

  private build() {
    const { halfW, halfH } = this.halfExtent();
    const n = this.specs.length;
    const baseScale = Math.max(0.45, Math.min(1, (halfW * 2) / (n * 4.4)));
    const spacing = DIE_RADIUS * 2.2 * baseScale;

    this.specs.forEach((spec, i) => {
      const shape = this.shape(spec.sides);
      const faceIndex = Math.max(
        0,
        shape.faces.findIndex((f) => f.value === spec.value)
      );
      const face = shape.faces[faceIndex];

      const materials = shape.faces.map(
        (f) =>
          new MeshStandardMaterial({
            map: faceTexture(f, spec.color),
            roughness: 0.38,
            metalness: 0.12,
          })
      );
      const mesh = new Mesh(shape.geometry, materials);
      const radius = DIE_RADIUS * (spec.sides === 6 ? 1.1 : 1);
      mesh.scale.setScalar(radius * baseScale);
      this.scene.add(mesh);

      const shadow = new Mesh(
        new PlaneGeometry(1, 1),
        new MeshBasicMaterial({ map: this.shadowTex, transparent: true, depthWrite: false })
      );
      shadow.position.z = -1.6;
      this.scene.add(shadow);

      // Land the chosen face toward the camera, with a random twist around it.
      const align = new Quaternion().setFromUnitVectors(face.normal, new Vector3(0, 0, 1));
      const twist = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), rand(0, Math.PI * 2));
      const finalQuat = spec.finalQuaternion
        ? physicsQuaternionToView(spec.finalQuaternion)
        : twist.multiply(align);

      const side = Math.random() < 0.5 ? -1 : 1;
      const end = spec.finalPosition
        ? physicsPositionToView(spec.finalPosition)
        : new Vector3((i - (n - 1) / 2) * spacing + rand(-0.25, 0.25), rand(0.9, 1.5), 0);
      const start = new Vector3(side * (halfW + 4), rand(-halfH * 0.8, halfH * 0.8), 0);

      this.dice.push({
        mesh,
        shadow,
        start,
        end,
        finalQuat,
        spinAxis: new Vector3(rand(-1, 1), rand(-1, 1), rand(-0.4, 0.4)).normalize(),
        spinAngle: rand(5, 8) * Math.PI * (Math.random() < 0.5 ? -1 : 1),
        delay: i * 90,
        duration: this.opts.totalMs - 120 - i * 90,
        baseScale: radius * baseScale,
        trajectory: spec.trajectory,
      });
    });
  }

  private onResize = () => {
    this.resize();
    this.render(performance.now());
  };

  private resize() {
    const w = window.innerWidth || 1;
    const h = window.innerHeight || 1;
    this.renderer.setSize(w, h, false);
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  start(): void {
    this.startedAt = performance.now();
    const tick = (now: number) => {
      if (this.disposed) return;
      const done = this.render(now);
      if (!done) this.frame = requestAnimationFrame(tick);
    };
    this.frame = requestAnimationFrame(tick);
  }

  /** Draws one frame. Returns true once every die has come to rest. */
  private render(now: number): boolean {
    const elapsed = now - this.startedAt;
    let allDone = true;
    const spin = new Quaternion();

    for (const d of this.dice) {
      const raw = this.opts.reduceMotion ? 1 : (elapsed - d.delay) / d.duration;
      const t = Math.min(1, Math.max(0, raw));
      if (t < 1) allDone = false;

      const travel = 1 - Math.pow(1 - t, 2.2);
      let x = d.start.x + (d.end.x - d.start.x) * travel;
      let y = d.start.y + (d.end.y - d.start.y) * travel;
      let depth = d.start.z + (d.end.z - d.start.z) * travel;
      let lift = t >= 1 ? 0 : Math.abs(Math.sin(Math.PI * 3 * Math.pow(t, 0.8))) * 3.2 * Math.pow(1 - t, 1.6);

      if (d.trajectory && d.trajectory.length > 1) {
        const scaled = t * (d.trajectory.length - 1);
        const index = Math.min(d.trajectory.length - 2, Math.floor(scaled));
        const fraction = Math.min(1, scaled - index);
        const from = d.trajectory[index];
        const to = d.trajectory[index + 1];
        const fromPosition = physicsPositionToView(from.position);
        const toPosition = physicsPositionToView(to.position);
        x = fromPosition.x + (toPosition.x - fromPosition.x) * fraction;
        y = fromPosition.y + (toPosition.y - fromPosition.y) * fraction;
        depth = fromPosition.z + (toPosition.z - fromPosition.z) * fraction;
        lift = 0;
        const q1 = physicsQuaternionToView(from.quaternion);
        const q2 = physicsQuaternionToView(to.quaternion);
        d.mesh.quaternion.copy(q1.slerp(q2, fraction));
      } else {
        d.mesh.quaternion.copy(d.finalQuat);
        spin.setFromAxisAngle(d.spinAxis, d.spinAngle * Math.pow(1 - t, 2));
        d.mesh.quaternion.premultiply(spin);
      }

      // Preserve the actual rigid-body height/depth instead of flattening every frame to Z=0.
      d.mesh.position.set(x, y, depth + lift);

      d.shadow.position.set(x + 0.35, y - 0.45, -1.6);
      const s = d.baseScale * (2.2 + lift * 0.35);
      d.shadow.scale.set(s, s, 1);
      (d.shadow.material as MeshBasicMaterial).opacity = (t < 0.02 ? 0 : 0.55) / (1 + lift * 0.7);
    }

    this.renderer.render(this.scene, this.camera);
    return allDone;
  }

  /** Render a single frame at a given time since the roll began (no animation loop). */
  renderAt(elapsedMs: number): void {
    const now = performance.now();
    this.startedAt = now - elapsedMs;
    this.render(now);
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frame);
    window.removeEventListener("resize", this.onResize);
    for (const d of this.dice) {
      const materials = d.mesh.material as MeshStandardMaterial[];
      for (const m of materials) {
        m.map?.dispose();
        m.dispose();
      }
      (d.shadow.material as MeshBasicMaterial).dispose();
      d.shadow.geometry.dispose();
    }
    for (const shape of this.shapes.values()) shape.geometry.dispose();
    this.shadowTex.dispose();
    this.renderer.dispose();
  }
}
