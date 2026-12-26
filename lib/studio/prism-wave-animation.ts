/**
 * Prism Wave — a deterministic chromatic wave transition for Studio elements.
 *
 * The effect sweeps a diagonal wave across an image/video, bending its pixels
 * and separating the RGB channels around the moving wavefront. Sampling is
 * driven only by absolute timeline time, so the same renderer serves preview,
 * playback and the recorded video export.
 */

export interface PrismWaveTiming { start: number; duration: number }
export type PrismWaveMode = "enter" | "exit" | "both";
export type PrismWavePhase = "hidden" | "delay" | "enter" | "hold" | "exit";
export interface PrismWaveSettings {
  mode: PrismWaveMode;
  duration: number;
  delay: number;
  speed: number;
  fps: number;
  intensity: number;
}
export interface PrismWaveSample {
  visible: boolean;
  phase: PrismWavePhase;
  progress: number | null;
  intensity?: number;
}
export const PRISM_WAVE_DEFAULTS: Readonly<PrismWaveSettings> = Object.freeze({
  mode: "both",
  duration: 0.7,
  delay: 0,
  speed: 1,
  fps: 30,
  intensity: 1,
});

function finite(value: number, name: string): void {
  if (!Number.isFinite(value)) throw new RangeError(name + " must be finite");
}
function positive(value: number, name: string): void {
  if (!Number.isFinite(value) || value <= 0) throw new RangeError(name + " must be > 0");
}
function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(maximum, Math.max(minimum, value));
}
function resolve(overrides: Partial<PrismWaveSettings>): PrismWaveSettings {
  const settings = { ...PRISM_WAVE_DEFAULTS, ...overrides };
  positive(settings.duration, "duration");
  positive(settings.speed, "speed");
  positive(settings.fps, "fps");
  finite(settings.delay, "delay");
  finite(settings.intensity, "intensity");
  if (settings.delay < 0) throw new RangeError("delay must be >= 0");
  if (!["enter", "exit", "both"].includes(settings.mode)) throw new RangeError("unknown mode");
  return { ...settings, intensity: clamp(settings.intensity, 0.1, 2) };
}

/** Deterministic transition sample for any point on the project timeline. */
export function samplePrismWave(
  time: number,
  timing: PrismWaveTiming,
  overrides: Partial<PrismWaveSettings> = {},
): PrismWaveSample {
  const settings = resolve(overrides);
  finite(time, "time");
  finite(timing.start, "start");
  positive(timing.duration, "element duration");
  const local = time - timing.start;
  if (local < -1e-9 || local >= timing.duration - 1e-9) {
    return { visible: false, phase: "hidden", progress: null, intensity: settings.intensity };
  }

  const enters = settings.mode !== "exit";
  const exits = settings.mode !== "enter";
  const full = settings.duration / settings.speed;
  const delay = enters ? Math.min(settings.delay, timing.duration) : 0;
  const wanted = (enters ? full : 0) + (exits ? full : 0);
  const length = wanted > 0
    ? full * Math.min(1, Math.max(0, timing.duration - delay) / wanted)
    : 0;

  if (enters && local < delay - 1e-9) {
    return { visible: true, phase: "delay", progress: null, intensity: settings.intensity };
  }
  if (exits && length > 0 && local >= timing.duration - length - 1e-9) {
    const lastFrame = Math.max(0, timing.duration - 1 / settings.fps);
    return {
      visible: true,
      phase: "exit",
      progress: clamp((lastFrame - local) / length, 0, 1),
      intensity: settings.intensity,
    };
  }
  if (enters && length > 0 && local - delay < length - 1e-9) {
    return {
      visible: true,
      phase: "enter",
      progress: clamp((local - delay) / length, 0, 1),
      intensity: settings.intensity,
    };
  }
  return { visible: true, phase: "hold", progress: null, intensity: settings.intensity };
}

/** Private-clock demo preview; the project playhead is never changed. */
export function samplePrismWavePreview(
  elapsed: number,
  overrides: Partial<PrismWaveSettings> = {},
): PrismWaveSample {
  finite(elapsed, "elapsed");
  const settings = resolve({ ...overrides, mode: "enter" });
  const time = Math.max(0, elapsed);
  return samplePrismWave(
    time,
    { start: 0, duration: Math.max(time, settings.duration / settings.speed) + 1 },
    settings,
  );
}

export interface PrismWaveElement {
  x: number; y: number; width: number; height: number;
  rotation?: number;
  skewX?: number; skewY?: number;
  flipX?: boolean; flipY?: boolean;
  opacity?: number;
  cornerRadius?: number;
  crop?: { x: number; y: number; width: number; height: number };
}
export type PrismWaveCanvas = HTMLCanvasElement | OffscreenCanvas;
type PrismWaveContext = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
export type PrismWaveRenderStatus = "hidden" | "static" | "animated" | "unavailable";
export interface PrismWaveDrawInput {
  ctx: CanvasRenderingContext2D;
  source: CanvasImageSource;
  sourceWidth: number;
  sourceHeight: number;
  element: PrismWaveElement;
  canvas: { width: number; height: number };
  sample: PrismWaveSample;
  pixelRatio?: number;
  fit?: "fill" | "contain";
  filter?: string;
  tint?: { color: string; strength: number };
  drawOverlay?: (ctx: CanvasRenderingContext2D, element: PrismWaveElement) => void;
}

const VERTEX_SHADER = `#version 300 es
out vec2 uv;
void main() {
  vec2 point = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  uv = vec2(point.x, 1.0 - point.y);
  gl_Position = vec4(point * 2.0 - 1.0, 0.0, 1.0);
}`;

const FRAGMENT_SHADER = `#version 300 es
precision highp float;
in vec2 uv;
out vec4 outputColor;
uniform sampler2D image;
uniform vec2 size;
uniform float progress;
uniform float intensity;

void main() {
  vec4 original = texture(image, uv);
  if (original.a <= 0.0001) {
    outputColor = vec4(0.0);
    return;
  }

  // A diagonal wavefront sweeps from the left edge to the right edge.
  float axis = uv.x * 0.78 + (1.0 - uv.y) * 0.22;
  float front = progress * 1.40 - 0.20;
  float distanceToWave = axis - front;
  float band = exp(-pow(distanceToWave / 0.115, 2.0));
  float ripple = sin(distanceToWave * 42.0) * band * 0.010 * intensity;

  vec2 warped = clamp(uv + vec2(ripple * 0.38, ripple), vec2(0.0), vec2(1.0));
  vec2 split = vec2(0.0075, 0.0018) * band * intensity;
  float redChannel = texture(image, clamp(warped + split, vec2(0.0), vec2(1.0))).r;
  float greenChannel = texture(image, warped).g;
  float blueChannel = texture(image, clamp(warped - split, vec2(0.0), vec2(1.0))).b;

  float spectralGlow = max(0.0, 1.0 - abs(distanceToWave) * 8.0) * band * 0.11 * intensity;
  vec3 chromatic = vec3(redChannel, greenChannel, blueChannel);
  chromatic += vec3(0.32, 0.62, 1.0) * spectralGlow * original.a;
  outputColor = vec4(clamp(chromatic, 0.0, 1.0), original.a);
}`;

const defaultCanvas = (width: number, height: number): PrismWaveCanvas => {
  if (typeof document !== "undefined") {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    return canvas;
  }
  if (typeof OffscreenCanvas !== "undefined") return new OffscreenCanvas(width, height);
  throw new Error("Canvas is unavailable in this environment.");
};

function roundedPath(
  ctx: PrismWaveContext,
  x: number, y: number, width: number, height: number, radius: number,
): void {
  ctx.beginPath();
  if (radius > 0) ctx.roundRect(x, y, width, height, Math.min(radius, width / 2, height / 2));
  else ctx.rect(x, y, width, height);
}

/** Reusable WebGL2 renderer. Never silently substitutes a still frame for an animated frame. */
export class PrismWaveRenderer {
  private readonly createCanvas: (width: number, height: number) => PrismWaveCanvas;
  private buffer: PrismWaveCanvas | null = null;
  private target: PrismWaveCanvas | null = null;
  private gl: WebGL2RenderingContext | null = null;
  private texture: WebGLTexture | null = null;
  private uniforms: Record<string, WebGLUniformLocation | null> = {};

  constructor(createCanvas: (width: number, height: number) => PrismWaveCanvas = defaultCanvas) {
    this.createCanvas = createCanvas;
  }

  dispose(): void {
    this.gl?.getExtension("WEBGL_lose_context")?.loseContext();
    this.gl = null;
    this.texture = null;
    this.target = null;
    this.buffer = null;
    this.uniforms = {};
  }

  private init(): boolean {
    if (this.gl && !this.gl.isContextLost()) return true;
    this.target = this.createCanvas(1, 1);
    const gl = this.target.getContext("webgl2", {
      alpha: true, premultipliedAlpha: true, antialias: false, preserveDrawingBuffer: true,
    }) as WebGL2RenderingContext | null;
    if (!gl) return false;

    const program = gl.createProgram();
    if (!program) return false;
    const shaders: WebGLShader[] = [];
    for (const [kind, source] of [
      [gl.VERTEX_SHADER, VERTEX_SHADER],
      [gl.FRAGMENT_SHADER, FRAGMENT_SHADER],
    ] as const) {
      const shader = gl.createShader(kind);
      if (!shader) {
        shaders.forEach(item => gl.deleteShader(item));
        gl.deleteProgram(program);
        return false;
      }
      gl.shaderSource(shader, source);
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
    for (const name of ["image", "size", "progress", "intensity"]) {
      this.uniforms[name] = gl.getUniformLocation(program, name);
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
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    this.texture = texture;
    this.gl = gl;
    return true;
  }

  private applyEffect(width: number, height: number, sample: PrismWaveSample, intensity: number): PrismWaveCanvas | null {
    if (!this.init()) return null;
    const gl = this.gl!;
    const target = this.target!;
    if (target.width !== width) target.width = width;
    if (target.height !== height) target.height = height;
    gl.viewport(0, 0, width, height);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    for (let attempt = 0; attempt < 8; attempt++) {
      if (gl.getError() === gl.NO_ERROR) break;
    }
    gl.texImage2D(
      gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE,
      this.buffer! as HTMLCanvasElement,
    );
    gl.uniform2f(this.uniforms.size!, width, height);
    gl.uniform1f(this.uniforms.progress!, clamp(sample.progress ?? 1, 0, 1));
    gl.uniform1f(this.uniforms.intensity!, clamp(intensity, 0.1, 2));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return gl.isContextLost() || gl.getError() !== gl.NO_ERROR ? null : target;
  }

  render(input: PrismWaveDrawInput): PrismWaveRenderStatus {
    const { ctx, source, element, canvas, sample } = input;
    const ratio = input.pixelRatio ?? 1;
    for (const [value, name] of [
      [element.width, "element.width"], [element.height, "element.height"],
      [canvas.width, "canvas.width"], [canvas.height, "canvas.height"],
      [input.sourceWidth, "sourceWidth"], [input.sourceHeight, "sourceHeight"], [ratio, "pixelRatio"],
    ] as Array<[number, string]>) positive(value, name);
    finite(element.x, "element.x");
    finite(element.y, "element.y");
    finite(element.rotation ?? 0, "element.rotation");
    finite(element.skewX ?? 0, "element.skewX");
    finite(element.skewY ?? 0, "element.skewY");
    finite(element.opacity ?? 1, "element.opacity");
    if (element.cornerRadius !== undefined && (!Number.isFinite(element.cornerRadius) || element.cornerRadius < 0)) {
      throw new RangeError("element.cornerRadius must be >= 0");
    }
    if (input.tint && (!Number.isFinite(input.tint.strength) || input.tint.strength < 0 || input.tint.strength > 1)) {
      throw new RangeError("tint.strength must be between 0 and 1");
    }
    if (!["fill", "contain", undefined].includes(input.fit)) throw new RangeError("fit must be fill or contain");
    if (!sample.visible) return "hidden";

    const crop = element.crop ?? { x: 0, y: 0, width: input.sourceWidth, height: input.sourceHeight };
    finite(crop.x, "crop.x");
    finite(crop.y, "crop.y");
    positive(crop.width, "crop.width");
    positive(crop.height, "crop.height");
    if (
      crop.x < 0 || crop.y < 0 ||
      crop.x + crop.width > input.sourceWidth + 1e-6 ||
      crop.y + crop.height > input.sourceHeight + 1e-6
    ) throw new RangeError("crop must fit inside the source dimensions");

    let pictureWidth = element.width;
    let pictureHeight = element.height;
    if (input.fit === "contain") {
      const aspect = crop.width / crop.height;
      if (aspect > element.width / element.height) pictureHeight = element.width / aspect;
      else pictureWidth = element.height * aspect;
    }
    const scale = Math.min(ratio, 4096 / Math.max(element.width, element.height));
    const width = Math.max(1, Math.round(pictureWidth * scale));
    const height = Math.max(1, Math.round(pictureHeight * scale));
    this.buffer ??= this.createCanvas(width, height);
    if (this.buffer.width !== width) this.buffer.width = width;
    if (this.buffer.height !== height) this.buffer.height = height;

    const bufferContext = this.buffer.getContext("2d") as PrismWaveContext | null;
    if (!bufferContext) throw new Error("2D canvas unavailable");
    bufferContext.clearRect(0, 0, width, height);
    bufferContext.save();
    roundedPath(
      bufferContext,
      ((pictureWidth - element.width) / 2) * scale,
      ((pictureHeight - element.height) / 2) * scale,
      element.width * scale,
      element.height * scale,
      (element.cornerRadius ?? 0) * scale,
    );
    bufferContext.clip();
    bufferContext.imageSmoothingQuality = "high";
    bufferContext.filter = input.filter || "none";
    bufferContext.drawImage(source, crop.x, crop.y, crop.width, crop.height, 0, 0, width, height);
    bufferContext.filter = "none";
    if (input.tint && input.tint.strength > 0) {
      bufferContext.save();
      bufferContext.globalCompositeOperation = "color";
      bufferContext.globalAlpha = input.tint.strength;
      bufferContext.fillStyle = input.tint.color;
      bufferContext.fillRect(0, 0, width, height);
      bufferContext.restore();
    }
    bufferContext.restore();

    const animated = sample.progress !== null && (sample.phase === "enter" || sample.phase === "exit");
    const effect = animated ? this.applyEffect(width, height, sample, sample.intensity ?? PRISM_WAVE_DEFAULTS.intensity) : null;
    const image: PrismWaveCanvas = effect ?? this.buffer;

    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, canvas.width, canvas.height);
    ctx.clip();
    ctx.translate(element.x + element.width / 2, element.y + element.height / 2);
    ctx.rotate(((element.rotation ?? 0) * Math.PI) / 180);
    const tan = (degrees = 0) => Math.tan((degrees * Math.PI) / 180);
    ctx.transform(1, tan(element.skewY), tan(element.skewX), 1, 0, 0);
    ctx.scale(element.flipX ? -1 : 1, element.flipY ? -1 : 1);
    roundedPath(ctx, -element.width / 2, -element.height / 2, element.width, element.height, element.cornerRadius ?? 0);
    ctx.clip();
    ctx.globalAlpha *= clamp(element.opacity ?? 1, 0, 1);
    ctx.drawImage(image, -pictureWidth / 2, -pictureHeight / 2, pictureWidth, pictureHeight);
    input.drawOverlay?.(ctx, element);
    ctx.restore();

    return animated ? (effect ? "animated" : "unavailable") : "static";
  }
}
