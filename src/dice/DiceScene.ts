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
import type { Track } from "./track";
import { ARENA_X, ARENA_Y, DIE_SCALE } from "./arena";

export interface DieSpec {
  sides: DieSides;
  /** The face that must end up facing the camera. */
  value: number;
  color: string;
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
}

const CAMERA_Z = 16;
const FOV = 35;
const DIE_RADIUS = 1.7;
const TEX_SIZE = 192;
/** Moves the arena up on screen so the result banner has room below it. */
const ARENA_SHIFT = 1.1;

const rand = (min: number, max: number) => min + Math.random() * (max - min);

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
 * Plays a roll as 3D dice. The outcome is decided before this runs: each die
 * tumbles in from the edge of the screen and always comes to rest with the
 * requested face toward the camera, so every player sees the same result.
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
    private opts: { reduceMotion: boolean; totalMs: number; track?: Track }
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
    const baseScale = this.opts.track ? 1 : Math.max(0.45, Math.min(1, (halfW * 2) / (n * 4.4)));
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
      const radius = this.opts.track ? DIE_SCALE : DIE_RADIUS * (spec.sides === 6 ? 1.1 : 1);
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
      const finalQuat = twist.multiply(align);

      const side = Math.random() < 0.5 ? -1 : 1;
      const end = new Vector3((i - (n - 1) / 2) * spacing + rand(-0.25, 0.25), rand(0.9, 1.5), 0);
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
    if (this.opts.track) {
      // Pull the camera back until the whole arena is in view.
      const t = Math.tan((FOV * Math.PI) / 360);
      const dist = Math.max((ARENA_Y + 1.5) / t, (ARENA_X + 1.2) / (t * this.camera.aspect));
      this.camera.position.set(0, -ARENA_SHIFT - dist * 0.32, dist);
      this.camera.lookAt(0, -ARENA_SHIFT, 0);
    }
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
    if (this.opts.track) return this.renderTrack(elapsed);
    let allDone = true;
    const spin = new Quaternion();

    for (const d of this.dice) {
      const raw = this.opts.reduceMotion ? 1 : (elapsed - d.delay) / d.duration;
      const t = Math.min(1, Math.max(0, raw));
      if (t < 1) allDone = false;

      const travel = 1 - Math.pow(1 - t, 2.2);
      const x = d.start.x + (d.end.x - d.start.x) * travel;
      const y = d.start.y + (d.end.y - d.start.y) * travel;
      // Bounce toward the camera, shrinking with every hop.
      const lift = t >= 1 ? 0 : Math.abs(Math.sin(Math.PI * 3 * Math.pow(t, 0.8))) * 3.2 * Math.pow(1 - t, 1.6);

      d.mesh.position.set(x, y, lift);
      spin.setFromAxisAngle(d.spinAxis, d.spinAngle * Math.pow(1 - t, 2));
      d.mesh.quaternion.copy(d.finalQuat).premultiply(spin);

      d.shadow.position.set(x + 0.35, y - 0.45, -1.6);
      const s = d.baseScale * (2.2 + lift * 0.35);
      d.shadow.scale.set(s, s, 1);
      (d.shadow.material as MeshBasicMaterial).opacity = (t < 0.02 ? 0 : 0.55) / (1 + lift * 0.7);
    }

    this.renderer.render(this.scene, this.camera);
    return allDone;
  }

  /** Length of the recorded tumble, in ms. */
  get durationMs(): number {
    const t = this.opts.track;
    return t ? ((t.frames - 1) / t.fps) * 1000 : this.opts.totalMs;
  }

  private renderTrack(elapsed: number): boolean {
    const t = this.opts.track!;
    const f = this.opts.reduceMotion ? t.frames - 1 : Math.min(t.frames - 1, Math.max(0, (elapsed / 1000) * t.fps));
    const i0 = Math.floor(f);
    const i1 = Math.min(t.frames - 1, i0 + 1);
    const k = f - i0;
    const qa = new Quaternion();
    const qb = new Quaternion();
    const stride = t.dice * 7;

    this.dice.forEach((d, n) => {
      const a = i0 * stride + n * 7;
      const b = i1 * stride + n * 7;
      const x = t.data[a] + (t.data[b] - t.data[a]) * k;
      const y = t.data[a + 1] + (t.data[b + 1] - t.data[a + 1]) * k;
      const z = t.data[a + 2] + (t.data[b + 2] - t.data[a + 2]) * k;
      qa.set(t.data[a + 3], t.data[a + 4], t.data[a + 5], t.data[a + 6]).normalize();
      qb.set(t.data[b + 3], t.data[b + 4], t.data[b + 5], t.data[b + 6]).normalize();
      d.mesh.position.set(x, y, z);
      d.mesh.quaternion.copy(qa).slerp(qb, k);

      const height = Math.max(0, z - DIE_SCALE * 0.6);
      d.shadow.position.set(x + 0.25 + height * 0.12, y - 0.25 - height * 0.12, 0.02);
      const s = DIE_SCALE * (2.3 + height * 0.25);
      d.shadow.scale.set(s, s, 1);
      (d.shadow.material as MeshBasicMaterial).opacity = 0.6 / (1 + height * 0.5);
    });
    this.renderer.render(this.scene, this.camera);
    return f >= t.frames - 1;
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
