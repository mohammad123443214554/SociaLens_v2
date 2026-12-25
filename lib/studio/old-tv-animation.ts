/**
 * Old TV element animation (CRT switch-on) for SociaLens Studio.
 *
 * Measured from a 30 fps recording of Canva "Old TV", Medium speed (1.0 s):
 *   dot -> thin vertical line -> opens sideways -> CRT curvature, red/blue fringing
 *   and a muted grade -> bright flash -> settles (identical to the original at frame 29).
 *
 * Sampling is pure: the pose depends only on the time passed in. Rendering is a
 * WebGL2 pass into an element-sized buffer, composited onto your 2D canvas, and is
 * shared by preview, playback and export. Self-contained; no dependencies.
 */

// ------------------------------------------------------------------ Types

export interface OldTvPose {
  scaleX: number; scaleY: number;
  /** Position offset as a fraction of element width / height (+ = right / down). */
  x: number; y: number;
  /** Screen curvature. */
  curveX: number; curveY: number;
  /** Red and blue channel offsets relative to green, as fractions of width / height. */
  redX: number; redY: number; blueX: number; blueY: number;
  /** Row-major RGB matrix and per-channel gamma, both applied to darkness (1 - colour). */
  matrix: number[];
  gamma: [number, number, number];
}

export type OldTvMode = "enter" | "exit" | "both";

export interface OldTvSettings {
  mode: OldTvMode;
  /** Length of one entrance or exit at speed 1, in seconds. */
  duration: number;
  /** Seconds after the element starts before the entrance begins. */
  delay: number;
  speed: number;
  fps: number;
  /** What to show during the delay. */
  duringDelay: "original" | "hidden";
}

export const OLD_TV_DEFAULTS: Readonly<OldTvSettings> = Object.freeze({
  mode: "enter", duration: 1, delay: 0, speed: 1, fps: 30, duringDelay: "original",
});

export interface OldTvTiming { start: number; duration: number }
export type OldTvPhase = "hidden" | "delay" | "enter" | "hold" | "exit";
export interface OldTvSample { visible: boolean; phase: OldTvPhase; pose: OldTvPose | null }

export interface OldTvElement {
  x: number; y: number; width: number; height: number; // unrotated box, project units
  rotation?: number; // degrees, clockwise, about the box centre
  skewX?: number; skewY?: number; // degrees, applied after rotation
  flipX?: boolean; flipY?: boolean;
  opacity?: number;
  cornerRadius?: number; // project units
  crop?: { x: number; y: number; width: number; height: number }; // source pixels
}

// ------------------------------------------------------------------ Keyframes

/** [frame@30, sx, sy, x, y, curveX, curveY, redX, redY, blueX, blueY, m0..m8, gR, gG, gB] */
export const OLD_TV_KEYFRAMES: ReadonlyArray<readonly number[]> = [
  [0, 0.012, 0.019, 0, 0.0096, 0, 0, 0, 0.0046, 0, 0.0081, 0.782, -0.19, 0.388, -0.005, 0.432, 0.501, -0.083, 0.269, 0.836, 0.782, 1.169, 1.62],
  [3, 0.012, 0.019, 0, 0.0096, 0, 0, 0, 0.0046, 0, 0.0081, 0.782, -0.19, 0.388, -0.005, 0.432, 0.501, -0.083, 0.269, 0.836, 0.782, 1.169, 1.62],
  [4, 0.012, 0.027, 0, 0.0096, 0, 0, 0, 0.0046, 0, 0.0081, 0.782, -0.19, 0.388, -0.005, 0.432, 0.501, -0.083, 0.269, 0.836, 0.782, 1.169, 1.62],
  [5, 0.012, 0.027, 0, 0.0096, 0, 0, 0, 0.0046, 0, 0.0081, 0.782, -0.19, 0.388, -0.005, 0.432, 0.501, -0.083, 0.269, 0.836, 0.782, 1.169, 1.62],
  [6, 0.012, 0.031, 0, 0.0096, 0, 0, 0, 0.0046, 0, 0.0081, 0.782, -0.19, 0.388, -0.005, 0.432, 0.501, -0.083, 0.269, 0.836, 0.782, 1.169, 1.62],
  [7, 0.012, 0.035, 0, 0.0096, 0, 0, 0, 0.0046, 0, 0.0081, 0.782, -0.19, 0.388, -0.005, 0.432, 0.501, -0.083, 0.269, 0.836, 0.782, 1.169, 1.62],
  [8, 0.012, 0.05, 0, 0.0096, 0, 0, 0, 0.0046, 0, 0.0081, 0.782, -0.19, 0.388, -0.005, 0.432, 0.501, -0.083, 0.269, 0.836, 0.782, 1.169, 1.62],
  [9, 0.015, 0.085, 0, 0.0096, 0, 0, 0, 0.0046, 0, 0.0081, 0.782, -0.19, 0.388, -0.005, 0.432, 0.501, -0.083, 0.269, 0.836, 0.782, 1.169, 1.62],
  [10, 0.0432, 0.3543, 0.0029, 0.0049, 0.0678, 0.0882, 0.0012, 0.0046, -0.0025, 0.0081, 0.782, -0.19, 0.388, -0.005, 0.432, 0.501, -0.083, 0.269, 0.836, 0.782, 1.169, 1.62],
  [11, 0.1273, 0.4904, 0.0002, 0.005, 0.0893, 0.046, -0, 0.0001, 0.0024, 0.0082, 0.741, 0.087, 0.031, 0.003, 0.818, -0, -0.087, 0.521, 0.41, 0.697, 1.031, 0.993],
  [12, 0.419, 0.6568, 0.0011, 0.0005, 0.1421, 0.0345, -0.0012, 0.0043, 0.0022, 0.0108, 0.845, 0.059, 0.02, 0.012, 0.79, 0.057, -0.067, 0.297, 0.641, 0.896, 1.232, 1.239],
  [14, 0.7403, 0.6968, 0.0001, 0.0013, 0.1231, 0.0554, -0.0026, 0.0023, 0.0091, 0.0118, 0.82, 0.058, 0.034, 0.002, 0.836, 0.021, -0.106, 0.46, 0.54, 0.772, 1.06, 1.19],
  [15, 0.9368, 0.7445, -0.0012, -0.0014, 0.109, 0.0506, -0.0027, 0.0042, 0.007, 0.0121, 0.977, -0.007, 0.032, -0.003, 0.878, 0.057, -0.105, 0.275, 0.752, 1.054, 1.373, 1.395],
  [16, 0.9906, 0.7992, -0.0006, -0.0024, 0.0989, 0.0721, -0.0042, 0.0057, 0.0057, 0.0123, 0.795, 0.043, 0.041, 0.025, 0.755, 0.07, -0.057, 0.262, 0.65, 0.807, 1.092, 1.105],
  [18, 1.0034, 0.9023, -0.0003, 0.0006, 0.0954, 0.0494, -0.0013, 0.0005, -0.0007, 0.0123, 0.891, 0.02, 0.03, -0.01, 0.922, 0.013, -0.262, 0.995, 0.2, 0.883, 1.195, 1.32],
  [19, 1.0056, 0.9416, -0.0004, -0.0003, 0.0877, 0.0537, -0.0013, 0.0004, 0.0018, 0.0123, 0.893, 0.015, 0.029, -0.012, 0.924, 0.019, -0.272, 1.039, 0.167, 0.919, 1.237, 1.203],
  [21, 1.0108, 0.9656, -0.0013, -0.0022, 0.084, 0.0461, -0.0002, 0.0024, 0.0058, 0.0092, 0.792, 0.015, 0.054, 0.004, 0.82, 0.046, -0.121, 0.483, 0.501, 0.821, 1.054, 1.032],
  [22, 1.0147, 0.9795, -0.0008, -0.0018, 0.0974, 0.048, -0.0001, 0.0012, 0.0092, 0.0117, 0.977, -0.022, 0.044, -0.001, 0.952, 0.039, -0.218, 0.776, 0.414, 0.994, 1.192, 1.246],
  [23, 1.0154, 0.9868, -0.0007, -0.0033, 0.0756, 0.0547, -0.0015, 0.0008, 0.0073, 0.0118, 0.858, -0.001, 0.111, -0.082, 0.992, 0.082, -0.218, 1.018, 0.199, 1.466, 1.878, 0.639],
  [24, 1.0155, 1.0006, -0.0008, -0.0048, 0.0706, 0.0615, -0.0019, 0.0003, 0.0081, 0.0107, 1.051, 0.121, 0.082, 0.241, 0.813, 0.108, -0.102, 1.067, 0.161, 3.238, 3.029, 0.495],
  [25, 1.0144, 1.0093, -0.0008, -0.0046, 0.0652, 0.0612, -0.0012, 0.0008, 0.0073, 0.011, 0.794, 0.035, 0.099, 0.014, 0.831, 0.093, -0.111, 0.97, 0.137, 2.113, 2.186, 0.421],
  [26, 1.0164, 1.0134, 0.0004, -0.0028, 0.0882, 0.0563, -0.0003, 0.0005, 0.0007, 0.0009, 1.038, -0.139, 0.127, -0.187, 1.275, -0.049, -0.152, 0.712, 0.473, 1.856, 2.144, 1.721],
  [27, 1.0163, 1.0163, -0.0013, -0.0045, 0.082, 0.0553, 0.0014, 0.0033, 0.007, 0.0106, 0.875, 0.041, -0.025, 0.021, 0.913, 0.056, -0.195, 0.721, 0.461, 1.112, 1.373, 1.48],
  [28, 1.0084, 1.0161, -0.003, -0.0048, 0.07, 0.0594, 0.0047, 0.0044, 0.0094, 0.0074, 0.727, 0.098, -0.025, 0.05, 0.728, 0.087, -0.069, 0.418, 0.532, 0.78, 0.831, 0.961],
  [29, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 1, 1, 1],
  [30, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 1, 1, 1],
];

const LAST_FRAME = 30;

// ------------------------------------------------------------------ Sampling

function finite(v: number, name: string): void {
  if (!Number.isFinite(v)) throw new RangeError(`${name} must be a finite number`);
}
function positive(v: number, name: string): void {
  if (!Number.isFinite(v) || v <= 0) throw new RangeError(`${name} must be > 0`);
}

/** Pose at progress 0..1 through the entrance (clamped). Linear between measured frames. */
export function sampleOldTvPose(progress: number): OldTvPose {
  finite(progress, "progress");
  const f = Math.min(1, Math.max(0, progress)) * LAST_FRAME;
  const keys = OLD_TV_KEYFRAMES;
  let i = 0;
  while (i < keys.length - 2 && f > keys[i + 1]![0]!) i++;
  const a = keys[i]!, b = keys[i + 1]!;
  const u = Math.min(1, Math.max(0, (f - a[0]!) / (b[0]! - a[0]!)));
  const v = a.map((n, k) => n + (b[k]! - n) * u).slice(1);
  const [scaleX, scaleY, x, y, curveX, curveY, redX, redY, blueX, blueY] = v as number[];
  return {
    scaleX: scaleX!, scaleY: scaleY!, x: x!, y: y!, curveX: curveX!, curveY: curveY!,
    redX: redX!, redY: redY!, blueX: blueX!, blueY: blueY!,
    matrix: v.slice(10, 19), gamma: [v[19]!, v[20]!, v[21]!],
  };
}

function resolve(overrides: Partial<OldTvSettings>): OldTvSettings {
  const s = { ...OLD_TV_DEFAULTS, ...overrides };
  positive(s.duration, "duration");
  positive(s.speed, "speed");
  positive(s.fps, "fps");
  finite(s.delay, "delay");
  if (s.delay < 0) throw new RangeError("delay must be >= 0");
  if (!["enter", "exit", "both"].includes(s.mode)) throw new RangeError("unknown mode");
  return s;
}

/** Timeline sampling. The element exists on [start, start + duration). */
export function sampleOldTv(
  time: number, timing: OldTvTiming, overrides: Partial<OldTvSettings> = {},
): OldTvSample {
  const s = resolve(overrides);
  finite(time, "time");
  finite(timing.start, "start");
  positive(timing.duration, "element duration");
  const local = time - timing.start;
  if (local < -1e-9 || local >= timing.duration - 1e-9) return { visible: false, phase: "hidden", pose: null };

  const enters = s.mode !== "exit", exits = s.mode !== "enter";
  const full = s.duration / s.speed;
  const delay = enters ? Math.min(s.delay, timing.duration) : 0;
  const wanted = (enters ? full : 0) + (exits ? full : 0);
  const length = full * Math.min(1, (timing.duration - delay) / wanted); // compress if too short

  if (enters && local < delay - 1e-9) {
    return { visible: s.duringDelay === "original", phase: "delay", pose: null };
  }
  if (exits && length > 0 && local >= timing.duration - length - 1e-9) {
    const lastFrame = timing.duration - 1 / s.fps; // the last rendered frame is the first dot
    return { visible: true, phase: "exit", pose: sampleOldTvPose((lastFrame - local) / length) };
  }
  if (enters && length > 0 && local - delay < length - 1e-9) {
    return { visible: true, phase: "enter", pose: sampleOldTvPose((local - delay) / length) };
  }
  return { visible: true, phase: "hold", pose: null }; // pose null = draw the original
}

/**
 * Entrance-only preview on its own clock. It reads nothing from, and writes nothing
 * to, the project timeline. After the entrance it returns the original element.
 */
export function sampleOldTvPreview(elapsed: number, overrides: Partial<OldTvSettings> = {}): OldTvSample {
  const s = resolve({ ...overrides, mode: "enter" });
  finite(elapsed, "elapsed");
  const t = Math.max(0, elapsed);
  return sampleOldTv(t, { start: 0, duration: Math.max(t, s.delay + s.duration / s.speed) + 1 }, s);
}

/** True when the pose would leave the picture unchanged. */
export function isAtRest(p: OldTvPose): boolean {
  const identity = [p.scaleX, p.scaleY, ...p.gamma, p.matrix[0]!, p.matrix[4]!, p.matrix[8]!];
  const zero = [p.x, p.y, p.curveX, p.curveY, p.redX, p.redY, p.blueX, p.blueY,
    p.matrix[1]!, p.matrix[2]!, p.matrix[3]!, p.matrix[5]!, p.matrix[6]!, p.matrix[7]!];
  return identity.every((v) => Math.abs(v - 1) < 1e-6) && zero.every((v) => Math.abs(v) < 1e-6);
}

// ------------------------------------------------------------------ Studio adapter

/**
 * ASSUMED settings shape. Map your real element animation settings onto this one
 * function; nothing else in the module depends on them.
 */
export interface StudioAnimationSettings {
  type: string;
  mode?: "enter" | "exit" | "both";
  durationMs?: number;
  delayMs?: number;
  speed?: number;
}

export function fromStudioSettings(a: StudioAnimationSettings, fps = 30): OldTvSettings | null {
  if (a.type !== "old-tv") return null;
  return resolve({
    mode: a.mode ?? "enter",
    duration: (a.durationMs ?? 1000) / 1000,
    delay: (a.delayMs ?? 0) / 1000,
    speed: a.speed ?? 1,
    fps,
  });
}

// ------------------------------------------------------------------ Rendering

const VERTEX = `#version 300 es
out vec2 uv;
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  uv = vec2(p.x, 1.0 - p.y);           // top-left origin, matching the 2D canvas
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

const FRAGMENT = `#version 300 es
precision highp float;
in vec2 uv;
out vec4 result;
uniform sampler2D image;
uniform vec2 size, scale, shift, curve, red, blue;
uniform mat3 grade;
uniform vec3 gam;

// Premultiplied sample of the warped element; transparent outside the picture.
vec4 warped(vec2 at, vec2 channel) {
  vec2 n = 2.0 * (at - 0.5 - shift - channel) / scale;
  vec2 s = (n * (1.0 + curve * n.yx * n.yx) + 1.0) * 0.5;
  if (any(lessThan(s, vec2(0.0))) || any(greaterThan(s, vec2(1.0)))) return vec4(0.0);
  return textureLod(image, s, 0.0);
}

void main() {
  vec2 r = vec2(0.0), g = vec2(0.0), b = vec2(0.0);
  float ar = 0.0, ag = 0.0, ab = 0.0;
  // 4 x 2 supersampling keeps the thin line and dot anti-aliased at any size
  for (int i = 0; i < 4; i++) for (int j = 0; j < 2; j++) {
    vec2 at = uv + (vec2(float(i), float(j)) + 0.5) / vec2(4.0, 2.0) / size - 0.5 / size;
    vec4 cr = warped(at, red), cg = warped(at, vec2(0.0)), cb = warped(at, blue);
    r.x += cr.r; ar += cr.a; g.x += cg.g; ag += cg.a; b.x += cb.b; ab += cb.a;
  }
  r.x /= 8.0; g.x /= 8.0; b.x /= 8.0; ar /= 8.0; ag /= 8.0; ab /= 8.0;
  float alpha = max(ag, max(ar, ab));
  if (alpha <= 0.0) { result = vec4(0.0); return; }
  // darkness of the straight colour; a missing channel copy counts as white
  vec3 dark = clamp((vec3(ar, ag, ab) - vec3(r.x, g.x, b.x)) / alpha, 0.0, 1.0);
  vec3 graded = clamp(grade * pow(dark, gam), 0.0, 1.0);
  result = vec4((1.0 - graded) * alpha, alpha);
}`;

export type CanvasLike = HTMLCanvasElement | OffscreenCanvas;
type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

const defaultCanvas = (w: number, h: number): CanvasLike => {
  // Studio preview/export runs on the main thread. Prefer a normal HTML canvas
  // because WebGL2 support on OffscreenCanvas is not consistent across browsers.
  // OffscreenCanvas remains available for worker-only environments.
  if (typeof document !== "undefined") {
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    return c;
  }
  if (typeof OffscreenCanvas !== "undefined") return new OffscreenCanvas(w, h);
  throw new Error("Canvas is unavailable in this environment.");
};

function roundedPath(ctx: Ctx, x: number, y: number, w: number, h: number, radius: number): void {
  ctx.beginPath();
  if (radius > 0) ctx.roundRect(x, y, w, h, Math.min(radius, w / 2, h / 2));
  else ctx.rect(x, y, w, h);
}

export interface OldTvDrawInput {
  ctx: Ctx;
  /** Image, ImageBitmap, VideoFrame, or a video already seeked to this timeline time. */
  source: CanvasImageSource;
  sourceWidth: number;
  sourceHeight: number;
  element: OldTvElement;
  canvas: { width: number; height: number }; // project size
  sample: OldTvSample;
  /** Device pixels per project unit. */
  pixelRatio?: number;
  /** Match the editor's CSS object-fit behavior for mismatched source/box ratios. */
  fit?: "fill" | "contain";
  /** Match the selected element's adjustments before the CRT shader. */
  filter?: string;
  /** Optional colour tint for video overlays. */
  tint?: { color: string; strength: number };
  /** Draw Studio borders and overlays in the same transformed element space. */
  drawOverlay?: (ctx: Ctx, element: OldTvElement) => void;
}

/** Reuse one instance per preview or export pipeline. */
export class OldTvRenderer {
  private readonly createCanvas: (w: number, h: number) => CanvasLike;
  private buffer: CanvasLike | null = null;
  private target: CanvasLike | null = null;
  private gl: WebGL2RenderingContext | null = null;
  private uniforms: Record<string, WebGLUniformLocation | null> = {};

  constructor(createCanvas: (w: number, h: number) => CanvasLike = defaultCanvas) {
    this.createCanvas = createCanvas;
  }

  /** Releases the GL context. The renderer rebuilds itself if used again. */
  dispose(): void {
    this.gl?.getExtension("WEBGL_lose_context")?.loseContext();
    this.gl = null; this.target = null; this.buffer = null;
  }

  private init(): boolean {
    if (this.gl && !this.gl.isContextLost()) return true;
    this.target = this.createCanvas(1, 1);
    const gl = this.target.getContext("webgl2", {
      premultipliedAlpha: true, alpha: true, antialias: false, preserveDrawingBuffer: true,
    }) as WebGL2RenderingContext | null;
    if (!gl) return false;
    const program = gl.createProgram();
    if (!program) return false;
    const shaders: WebGLShader[] = [];
    for (const [type, code] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
      const shader = gl.createShader(type);
      if (!shader) {
        shaders.forEach(item => gl.deleteShader(item));
        gl.deleteProgram(program);
        return false;
      }
      gl.shaderSource(shader, code);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        shaders.forEach(item => gl.deleteShader(item));
        gl.deleteShader(shader);
        gl.deleteProgram(program);
        return false;
      }
      shaders.push(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    shaders.forEach(item => gl.deleteShader(item));
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      gl.deleteProgram(program);
      return false;
    }
    gl.useProgram(program);
    const vao = gl.createVertexArray();
    if (!vao) {
      gl.deleteProgram(program);
      return false;
    }
    gl.bindVertexArray(vao);
    for (const n of ["image", "size", "scale", "shift", "curve", "red", "blue", "grade", "gam"]) {
      this.uniforms[n] = gl.getUniformLocation(program, n);
    }
    gl.uniform1i(this.uniforms.image!, 0);
    gl.activeTexture(gl.TEXTURE0);
    const texture = gl.createTexture();
    if (!texture) {
      gl.deleteVertexArray(vao);
      gl.deleteProgram(program);
      return false;
    }
    gl.bindTexture(gl.TEXTURE_2D, texture);
    for (const [k, v] of [
      [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
    ] as const) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    this.gl = gl;
    return true;
  }

  private applyEffect(w: number, h: number, p: OldTvPose): CanvasLike | null {
    if (!this.init()) return null;
    const gl = this.gl!, target = this.target!;
    if (target.width !== w || target.height !== h) { target.width = w; target.height = h; }
    gl.viewport(0, 0, w, h);
    // WebGL2 accepts OffscreenCanvas as a TexImageSource at runtime; the
    // current DOM lib overload omits OffscreenCanvas, so cast only at this API boundary.
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.buffer! as HTMLCanvasElement);
    const u = this.uniforms, m = p.matrix;
    gl.uniform2f(u.size!, w, h);
    gl.uniform2f(u.scale!, p.scaleX, p.scaleY);
    gl.uniform2f(u.shift!, p.x, p.y);
    gl.uniform2f(u.curve!, p.curveX, p.curveY);
    gl.uniform2f(u.red!, p.redX, p.redY);
    gl.uniform2f(u.blue!, p.blueX, p.blueY);
    gl.uniformMatrix3fv(u.grade!, false, [m[0]!, m[3]!, m[6]!, m[1]!, m[4]!, m[7]!, m[2]!, m[5]!, m[8]!]);
    gl.uniform3f(u.gam!, ...p.gamma);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return gl.isContextLost() ? null : target;
  }

  /** Draws one frame. If WebGL is unavailable, the original element is drawn instead. */
  render(input: OldTvDrawInput): void {
    const { ctx, source, element: el, canvas, sample } = input;
    const ratio = input.pixelRatio ?? 1;
    positive(el.width, "element.width");
    positive(el.height, "element.height");
    positive(canvas.width, "canvas.width");
    positive(canvas.height, "canvas.height");
    positive(input.sourceWidth, "sourceWidth");
    positive(input.sourceHeight, "sourceHeight");
    positive(ratio, "pixelRatio");
    finite(el.x, "element.x");
    finite(el.y, "element.y");
    finite(el.rotation ?? 0, "element.rotation");
    finite(el.skewX ?? 0, "element.skewX");
    finite(el.skewY ?? 0, "element.skewY");
    finite(el.opacity ?? 1, "element.opacity");
    if (el.cornerRadius !== undefined && (!Number.isFinite(el.cornerRadius) || el.cornerRadius < 0)) {
      throw new RangeError("element.cornerRadius must be >= 0");
    }
    if (input.tint && (!Number.isFinite(input.tint.strength) || input.tint.strength < 0 || input.tint.strength > 1)) {
      throw new RangeError("tint.strength must be between 0 and 1");
    }
    if (input.fit !== undefined && input.fit !== "fill" && input.fit !== "contain") {
      throw new RangeError("fit must be fill or contain");
    }
    if (!sample.visible) return;

    // 1. Element content (crop, corner radius) in its own pixel buffer. Capped at 4096.
    const k = Math.min(ratio, 4096 / Math.max(el.width, el.height));
    const w = Math.max(1, Math.round(el.width * k)), h = Math.max(1, Math.round(el.height * k));
    this.buffer ??= this.createCanvas(w, h);
    if (this.buffer.width !== w || this.buffer.height !== h) { this.buffer.width = w; this.buffer.height = h; }
    const b = this.buffer.getContext("2d") as Ctx | null;
    if (!b) throw new Error("2D canvas unavailable");
    const crop = el.crop ?? { x: 0, y: 0, width: input.sourceWidth, height: input.sourceHeight };
    finite(crop.x, "crop.x");
    finite(crop.y, "crop.y");
    positive(crop.width, "crop.width");
    positive(crop.height, "crop.height");
    if (crop.x < 0 || crop.y < 0 || crop.x + crop.width > input.sourceWidth + 1e-6 || crop.y + crop.height > input.sourceHeight + 1e-6) {
      throw new RangeError("crop must fit inside the source dimensions");
    }
    b.clearRect(0, 0, w, h);
    b.save();
    roundedPath(b, 0, 0, w, h, ((el.cornerRadius ?? 0) * w) / el.width);
    b.clip();
    b.imageSmoothingQuality = "high";
    b.filter = input.filter || "none";
    if (input.fit === "contain") {
      // Match the editor's <img>/<video object-fit="contain"> instead of
      // stretching portraits or landscapes into a differently shaped element.
      const sourceAspect = crop.width / crop.height;
      const targetAspect = w / h;
      let dx = 0, dy = 0, dw = w, dh = h;
      if (sourceAspect > targetAspect) {
        dh = w / sourceAspect;
        dy = (h - dh) / 2;
      } else {
        dw = h * sourceAspect;
        dx = (w - dw) / 2;
      }
      b.drawImage(source, crop.x, crop.y, crop.width, crop.height, dx, dy, dw, dh);
    } else {
      b.drawImage(source, crop.x, crop.y, crop.width, crop.height, 0, 0, w, h);
    }
    b.filter = "none";
    if (input.tint && input.tint.strength > 0) {
      b.save();
      b.globalCompositeOperation = "color";
      b.globalAlpha = Math.min(1, Math.max(0, input.tint.strength));
      b.fillStyle = input.tint.color;
      b.fillRect(0, 0, w, h);
      b.restore();
    }
    b.restore();

    // 2. Effect (skipped when the element is at rest).
    const image: CanvasLike = (sample.pose && !isAtRest(sample.pose) && this.applyEffect(w, h, sample.pose)) || this.buffer;

    // 3. Composite, clipped to the canvas and the element's own box.
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, canvas.width, canvas.height);
    ctx.clip();
    ctx.translate(el.x + el.width / 2, el.y + el.height / 2);
    ctx.rotate(((el.rotation ?? 0) * Math.PI) / 180);
    const tan = (deg = 0) => Math.tan((deg * Math.PI) / 180);
    ctx.transform(1, tan(el.skewY), tan(el.skewX), 1, 0, 0);
    ctx.scale(el.flipX ? -1 : 1, el.flipY ? -1 : 1);
    roundedPath(ctx, -el.width / 2, -el.height / 2, el.width, el.height, el.cornerRadius ?? 0);
    ctx.clip();
    ctx.globalAlpha *= Math.min(1, Math.max(0, el.opacity ?? 1));
    ctx.drawImage(image, -el.width / 2, -el.height / 2, el.width, el.height);
    input.drawOverlay?.(ctx, el);
    ctx.restore();
  }
}