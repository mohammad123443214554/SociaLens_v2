/**
 * Prism Wave — a deterministic, expanding chromatic ripple transition for Studio elements.
 *
 * A turbulent chromatic ripple expands through an image/video while its horizontal
 * edge guard preserves the original left/right boundaries on every frame. Sampling is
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

export interface PrismWaveFitRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Calculate the actual picture rectangle inside an element frame.
 * The backing canvas always stays the full element size; contain merely
 * letterboxes the picture inside that frame instead of shrinking the output.
 */
export function getPrismWaveFitRect(
  frameWidth: number,
  frameHeight: number,
  sourceWidth: number,
  sourceHeight: number,
  fit: "fill" | "contain" = "contain",
): PrismWaveFitRect {
  positive(frameWidth, "frameWidth");
  positive(frameHeight, "frameHeight");
  positive(sourceWidth, "sourceWidth");
  positive(sourceHeight, "sourceHeight");
  if (fit === "fill") return { x: 0, y: 0, width: frameWidth, height: frameHeight };
  const scale = Math.min(frameWidth / sourceWidth, frameHeight / sourceHeight);
  const width = sourceWidth * scale;
  const height = sourceHeight * scale;
  return {
    x: (frameWidth - width) / 2,
    y: (frameHeight - height) / 2,
    width,
    height,
  };
}

const VERTEX_SHADER = [
  "#version 300 es",
  "in vec2 position;",
  "out vec2 uv;",
  "void main() {",
  "  uv = vec2(position.x * 0.5 + 0.5, 0.5 - position.y * 0.5);",
  "  gl_Position = vec4(position, 0.0, 1.0);",
  "}",
].join("\n");

/**
 * Single-image expanding chromatic ripple. Its Gaussian/FBM wavefront,
 * chromatic fringe and glow-dodge treatment are adapted from the MIT-licensed
 * m1ckc3s/ripple project (Copyright 2026 Mick Cesanek); the two-image dissolve,
 * pointer controls and GSAP runtime are not used here.
 */
const FRAGMENT_SHADER = [
  "#version 300 es",
  "precision highp float;",
  "",
  "in vec2 uv;",
  "out vec4 outputColor;",
  "",
  "uniform sampler2D image;",
  "uniform vec4 imageBounds;",
  "uniform float progress;",
  "uniform float intensity;",
  "",
  "float hash21(vec2 p) {",
  "  vec3 p3 = fract(vec3(p.xyx) * 0.1031);",
  "  p3 += dot(p3, p3.yzx + 33.33);",
  "  return fract((p3.x + p3.y) * p3.z);",
  "}",
  "",
  "float valueNoise(vec2 p) {",
  "  vec2 i = floor(p);",
  "  vec2 f = fract(p);",
  "  vec2 u = f * f * (3.0 - 2.0 * f);",
  "  float a = hash21(i);",
  "  float b = hash21(i + vec2(1.0, 0.0));",
  "  float c = hash21(i + vec2(0.0, 1.0));",
  "  float d = hash21(i + vec2(1.0, 1.0));",
  "  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);",
  "}",
  "",
  "float fbm(vec2 p) {",
  "  float value = 0.0;",
  "  float amplitude = 0.5;",
  "  for (int i = 0; i < 4; i++) {",
  "    value += amplitude * valueNoise(p);",
  "    p *= 2.02;",
  "    amplitude *= 0.5;",
  "  }",
  "  return value;",
  "}",
  "",
  "void main() {",
  "  vec4 original = texture(image, uv);",
  "  if (original.a <= 0.0001) {",
  "    outputColor = vec4(0.0);",
  "    return;",
  "  }",
  "",
  "  // The shader works in the image's own UV space. The surrounding element",
  "  // canvas stays full-size; letterbox margins and transparent pixels stay clear.",
  "  vec2 boundsMin = imageBounds.xy;",
  "  vec2 boundsSize = imageBounds.zw;",
  "  vec2 localUv = clamp((uv - boundsMin) / boundsSize, vec2(0.0), vec2(1.0));",
  "  vec2 contentPixels = max(boundsSize * vec2(textureSize(image, 0)), vec2(1.0));",
  "  vec2 halfTexel = 0.5 / contentPixels;",
  "  vec2 safeMin = halfTexel;",
  "  vec2 safeMax = vec2(1.0) - halfTexel;",
  "",
  "  float easedProgress = clamp(progress, 0.0, 1.0);",
  "  float aspect = contentPixels.x / contentPixels.y;",
  "  vec2 p = localUv - 0.5;",
  "  p.x *= aspect;",
  "",
  "  // Layered moving FBM breaks the circular front into irregular, liquid lobes.",
  "  float noiseLarge = fbm(p * 3.8 + vec2(easedProgress * 1.15, easedProgress * 0.55));",
  "  float noiseSmall = fbm(p * 11.5 + vec2(-easedProgress * 2.15, easedProgress * 1.65));",
  "  float edgeGate = smoothstep(0.0, 0.055, easedProgress)",
  "                 * (1.0 - smoothstep(0.93, 1.0, easedProgress));",
  "  float noiseWarp = (noiseLarge - 0.5) * 0.18 + (noiseSmall - 0.5) * 0.055;",
  "  float warpedDistance = length(p) / max(length(vec2(0.5 * aspect, 0.5)), 0.0001)",
  "                       + noiseWarp * smoothstep(0.02, 0.16, easedProgress);",
  "  float waveFront = mix(-0.035, 1.075, easedProgress);",
  "  float delta = warpedDistance - waveFront;",
  "",
  "  // A broad energy band plus two softer companion ridges gives the wave depth.",
  "  float primary = exp(-(delta * delta) / (2.0 * 0.088 * 0.088));",
  "  float innerRidge = exp(-((delta + 0.052) * (delta + 0.052)) / (2.0 * 0.022 * 0.022));",
  "  float outerRidge = exp(-((delta - 0.061) * (delta - 0.061)) / (2.0 * 0.029 * 0.029));",
  "  float ripple = 0.58 + 0.42 * cos(delta * 92.0 + noiseSmall * 8.0);",
  "  float waveBand = (primary * (0.70 + 0.30 * ripple)",
  "                  + innerRidge * 0.19 + outerRidge * 0.13) * edgeGate;",
  "",
  "  // Protect both horizontal sides: the effect fades to the untouched source",
  "  // before it reaches either border, so no edge pixels are pulled inward.",
  "  float horizontalEdgeGuard = smoothstep(0.0, 0.10, localUv.x)",
  "                           * smoothstep(0.0, 0.10, 1.0 - localUv.x);",
  "",
  "  vec2 radial = vec2(p.x / max(aspect, 0.0001), p.y);",
  "  float radialLength = length(radial);",
  "  vec2 direction = radialLength > 0.0001 ? radial / radialLength : vec2(0.0, -1.0);",
  "  vec2 tangent = vec2(-direction.y, direction.x);",
  "  float flow = sin(noiseSmall * 18.0 + delta * 78.0 + easedProgress * 8.0);",
  "  vec2 displacement = (direction * (waveBand * 0.056 * intensity)",
  "                    + tangent * (waveBand * flow * 0.014 * intensity)) * horizontalEdgeGuard;",
  "  vec2 warpedLocal = clamp(localUv - displacement, safeMin, safeMax);",
  "",
  "  // Separate colour channels around the moving crest, while clamping every",
  "  // tap to the source picture so the left/right/top/bottom edges never vanish.",
  "  float chroma = waveBand * 0.018 * intensity * horizontalEdgeGuard;",
  "  vec2 redLocal = clamp(warpedLocal - direction * chroma, safeMin, safeMax);",
  "  vec2 blueLocal = clamp(warpedLocal + direction * chroma, safeMin, safeMax);",
  "  vec2 greenUv = boundsMin + warpedLocal * boundsSize;",
  "  float redChannel = texture(image, boundsMin + redLocal * boundsSize).r;",
  "  float greenChannel = texture(image, greenUv).g;",
  "  float blueChannel = texture(image, boundsMin + blueLocal * boundsSize).b;",
  "  vec3 color = vec3(redChannel, greenChannel, blueChannel);",
  "",
  "  // The crest carries a moving cyan / violet / magenta spectrum and a soft",
  "  // colour-dodge highlight; the source image itself is never dissolved away.",
  "  float hotCrest = exp(-(delta * delta) / (2.0 * 0.024 * 0.024)) * edgeGate;",
  "  float sideCrest = exp(-((delta - 0.048) * (delta - 0.048)) / (2.0 * 0.014 * 0.014)) * edgeGate;",
  "  float palette = 0.5 + 0.5 * sin(localUv.y * 7.5 + noiseLarge * 8.0 + easedProgress * 9.0);",
  "  vec3 cyan = vec3(0.10, 0.88, 1.00);",
  "  vec3 violet = vec3(0.50, 0.22, 1.00);",
  "  vec3 magenta = vec3(1.00, 0.10, 0.70);",
  "  vec3 spectrum = mix(mix(cyan, violet, smoothstep(0.0, 0.55, palette)),",
  "                      magenta, smoothstep(0.48, 1.0, palette));",
  "  float dodge = clamp(waveBand * 0.48 * intensity, 0.0, 0.76);",
  "  color = color / max(1.0 - dodge, 0.18);",
  "  color += spectrum * (hotCrest * 0.34 + sideCrest * 0.20) * intensity;",
  "  color += spectrum * (waveBand * 0.055 * intensity);",
  "",
  "  // Blend back to the exact source near the left/right edges. This also",
  "  // protects RGB/glow changes, not only geometric displacement.",
  "  color = mix(original.rgb, color, horizontalEdgeGuard);",
  "  outputColor = vec4(clamp(color, 0.0, 1.0), original.a);",
  "}",
].join("\n");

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

/** A single reusable WebGL2 pass for preview, playback and final video recording. */
export class PrismWaveRenderer {
  private readonly createCanvas: (width: number, height: number) => PrismWaveCanvas;
  private buffer: PrismWaveCanvas | null = null;
  private target: PrismWaveCanvas | null = null;
  private gl: WebGL2RenderingContext | null = null;
  private program: WebGLProgram | null = null;
  private vao: WebGLVertexArrayObject | null = null;
  private quadBuffer: WebGLBuffer | null = null;
  private texture: WebGLTexture | null = null;
  private uniforms: Record<string, WebGLUniformLocation | null> = {};

  constructor(createCanvas: (width: number, height: number) => PrismWaveCanvas = defaultCanvas) {
    this.createCanvas = createCanvas;
  }

  dispose(): void {
    const gl = this.gl;
    if (gl && !gl.isContextLost()) {
      if (this.texture) gl.deleteTexture(this.texture);
      if (this.quadBuffer) gl.deleteBuffer(this.quadBuffer);
      if (this.vao) gl.deleteVertexArray(this.vao);
      if (this.program) gl.deleteProgram(this.program);
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    }
    this.gl = null;
    this.program = null;
    this.vao = null;
    this.quadBuffer = null;
    this.texture = null;
    this.target = null;
    this.buffer = null;
    this.uniforms = {};
  }

  private init(): boolean {
    if (this.gl && !this.gl.isContextLost()) return true;
    this.target = this.createCanvas(1, 1);
    const gl = this.target.getContext("webgl2", {
      alpha: true,
      premultipliedAlpha: true,
      antialias: false,
      preserveDrawingBuffer: true,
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
    const quadBuffer = gl.createBuffer();
    const texture = gl.createTexture();
    if (!vao || !quadBuffer || !texture) {
      if (vao) gl.deleteVertexArray(vao);
      if (quadBuffer) gl.deleteBuffer(quadBuffer);
      if (texture) gl.deleteTexture(texture);
      gl.deleteProgram(program);
      return false;
    }
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuffer);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
      gl.STATIC_DRAW,
    );
    const position = gl.getAttribLocation(program, "position");
    if (position < 0) {
      gl.deleteTexture(texture);
      gl.deleteBuffer(quadBuffer);
      gl.deleteVertexArray(vao);
      gl.deleteProgram(program);
      return false;
    }
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.uniform1i(gl.getUniformLocation(program, "image"), 0);

    this.program = program;
    this.vao = vao;
    this.quadBuffer = quadBuffer;
    this.texture = texture;
    this.gl = gl;
    this.uniforms = {
      imageBounds: gl.getUniformLocation(program, "imageBounds"),
      progress: gl.getUniformLocation(program, "progress"),
      intensity: gl.getUniformLocation(program, "intensity"),
    };
    if (!this.uniforms.imageBounds || !this.uniforms.progress || !this.uniforms.intensity) {
      this.dispose();
      return false;
    }
    return true;
  }

  private applyEffect(
    width: number,
    height: number,
    sample: PrismWaveSample,
    intensity: number,
    bounds: PrismWaveFitRect,
  ): PrismWaveCanvas | null {
    if (!this.init()) return null;
    const gl = this.gl!;
    const target = this.target!;
    if (target.width !== width) target.width = width;
    if (target.height !== height) target.height = height;

    gl.viewport(0, 0, width, height);
    gl.useProgram(this.program);
    gl.bindVertexArray(this.vao);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    for (let attempt = 0; attempt < 8; attempt++) {
      if (gl.getError() === gl.NO_ERROR) break;
    }
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      this.buffer! as HTMLCanvasElement,
    );
    gl.uniform4f(
      this.uniforms.imageBounds!,
      bounds.x / width,
      bounds.y / height,
      bounds.width / width,
      bounds.height / height,
    );
    gl.uniform1f(this.uniforms.progress!, clamp(sample.progress ?? 1, 0, 1));
    gl.uniform1f(this.uniforms.intensity!, clamp(intensity, 0.1, 2));
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    return gl.isContextLost() || gl.getError() !== gl.NO_ERROR ? null : target;
  }

  render(input: PrismWaveDrawInput): PrismWaveRenderStatus {
    const { ctx, source, element, canvas, sample } = input;
    const ratio = input.pixelRatio ?? 1;
    for (const [value, name] of [
      [element.width, "element.width"],
      [element.height, "element.height"],
      [canvas.width, "canvas.width"],
      [canvas.height, "canvas.height"],
      [input.sourceWidth, "sourceWidth"],
      [input.sourceHeight, "sourceHeight"],
      [ratio, "pixelRatio"],
    ] as Array<[number, string]>) {
      positive(value, name);
    }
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
    if (![ "fill", "contain", undefined ].includes(input.fit)) {
      throw new RangeError("fit must be fill or contain");
    }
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
    ) {
      throw new RangeError("crop must fit inside the source dimensions");
    }

    // Keep the working surface equal to the full element box on every frame.
    // Only the source picture is letterboxed inside it when fit="contain".
    const scale = Math.min(ratio, 4096 / Math.max(element.width, element.height));
    const width = Math.max(1, Math.round(element.width * scale));
    const height = Math.max(1, Math.round(element.height * scale));
    const sourceRect = getPrismWaveFitRect(
      width,
      height,
      crop.width,
      crop.height,
      input.fit ?? "fill",
    );
    const cornerRadius = Math.max(0, element.cornerRadius ?? 0) * scale;

    this.buffer ??= this.createCanvas(width, height);
    if (this.buffer.width !== width) this.buffer.width = width;
    if (this.buffer.height !== height) this.buffer.height = height;
    const bufferContext = this.buffer.getContext("2d") as PrismWaveContext | null;
    if (!bufferContext) throw new Error("2D canvas unavailable");

    bufferContext.clearRect(0, 0, width, height);
    bufferContext.save();
    roundedPath(
      bufferContext,
      sourceRect.x,
      sourceRect.y,
      sourceRect.width,
      sourceRect.height,
      cornerRadius,
    );
    bufferContext.clip();
    bufferContext.imageSmoothingQuality = "high";
    bufferContext.filter = input.filter || "none";
    bufferContext.drawImage(
      source,
      crop.x,
      crop.y,
      crop.width,
      crop.height,
      sourceRect.x,
      sourceRect.y,
      sourceRect.width,
      sourceRect.height,
    );
    bufferContext.filter = "none";
    if (input.tint && input.tint.strength > 0) {
      bufferContext.save();
      bufferContext.globalCompositeOperation = "color";
      bufferContext.globalAlpha = clamp(input.tint.strength, 0, 1);
      bufferContext.fillStyle = input.tint.color;
      bufferContext.fillRect(sourceRect.x, sourceRect.y, sourceRect.width, sourceRect.height);
      bufferContext.restore();
    }
    bufferContext.restore();

    const animated = sample.progress !== null && (sample.phase === "enter" || sample.phase === "exit");
    const effect = animated
      ? this.applyEffect(
          width,
          height,
          sample,
          sample.intensity ?? PRISM_WAVE_DEFAULTS.intensity,
          sourceRect,
        )
      : null;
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
    roundedPath(
      ctx,
      -element.width / 2,
      -element.height / 2,
      element.width,
      element.height,
      element.cornerRadius ?? 0,
    );
    ctx.clip();
    ctx.globalAlpha *= clamp(element.opacity ?? 1, 0, 1);
    // Draw the full element-sized surface, not a smaller picture-sized quad.
    ctx.drawImage(image, -element.width / 2, -element.height / 2, element.width, element.height);
    input.drawOverlay?.(ctx, element);
    ctx.restore();

    return animated ? (effect ? "animated" : "unavailable") : "static";
  }
}
