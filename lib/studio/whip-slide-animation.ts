/**
 * Canva-reference Whip Slide animation for SociaLens Studio.
 *
 * Measured from the supplied 30 fps recording:
 *   - 0.5 second entrance, horizontal slide from right to left
 *   - horizontal stretch from 100x to 1x, anchored at the element centre
 *   - alternating mirrored image slices fill the viewport while stretched
 *   - horizontal smear only; no vertical motion, rotation or fade
 *   - fixed element viewport clipped to the canvas
 *
 * Sampling is deterministic and driven by absolute timeline time.
 * The renderer is shared by editor preview, playback and final video export.
 */

export interface Rect { x: number; y: number; width: number; height: number }
export interface Point { x: number; y: number }
export interface CanvasSize { width: number; height: number }

export interface ElementGeometry extends Rect {
  rotationDeg?: number;
  skewXDeg?: number;
  skewYDeg?: number;
  flipX?: boolean;
  flipY?: boolean;
  opacity?: number;
  /** Crop in source-image pixels. */
  crop?: Rect;
  /** Rounded-corner radius in element-local output pixels. */
  cornerRadius?: number;
}

export interface WhipConfig {
  entranceEnabled: boolean;
  exitEnabled: boolean;
  entranceDuration: number;
  exitDuration: number;
  fps: number;
  motionBlur: boolean;
  blurSamples: number;
}

export const WHIP_DEFAULTS: Readonly<WhipConfig> = Object.freeze({
  entranceEnabled: true,
  exitEnabled: false,
  entranceDuration: 0.5,
  exitDuration: 0.5,
  fps: 30,
  motionBlur: true,
  blurSamples: 16,
});

/**
 * Calculate the backing-store size from the visible element viewport.
 * The animation canvas itself may be display:none until its first frame has
 * rendered, so its own getBoundingClientRect() must not be used for sizing.
 */
export function getWhipSlidePreviewPixelSize(
  viewportWidth: number,
  viewportHeight: number,
  devicePixelRatio = 1,
): { width: number; height: number; ratio: number } | null {
  if (
    !Number.isFinite(viewportWidth) || !Number.isFinite(viewportHeight) ||
    viewportWidth <= 0 || viewportHeight <= 0
  ) return null;
  const ratio = clamp(Number.isFinite(devicePixelRatio) ? devicePixelRatio : 1, 1, 2);
  return {
    width: Math.max(1, Math.round(viewportWidth * ratio)),
    height: Math.max(1, Math.round(viewportHeight * ratio)),
    ratio,
  };
}

export interface WhipPose {
  /** Content displacement as a multiple of element width, before stretching. + = right. */
  offsetX: number;
  /** Horizontal stretch around the element centre. Vertical scale is always 1. */
  scaleX: number;
  /** Horizontal smear width as a fraction of element width. */
  blur: number;
}

export interface ElementTiming { start: number; duration: number }
export type WhipPhase = "hidden" | "entrance" | "hold" | "exit";
export interface WhipSample { visible: boolean; phase: WhipPhase; pose: WhipPose }

/** [frame at 30 fps, horizontal offset, inverse horizontal scale, blur]. */
export const WHIP_KEYFRAMES: ReadonlyArray<readonly [number, number, number, number]> = [
  [0, 0.99, 0.01, 0.163],
  [1, 0.979, 0.01, 0.138],
  [2, 0.969, 0.01, 0.124],
  [3, 0.949, 0.01, 0.089],
  [5, 0.934, 0.01, 0.078],
  [6, 0.915, 0.01, 0.077],
  [7, 0.889, 0.01, 0.068],
  [8, 0.844, 0.036, 0.061],
  [9, 0.742, 0.167, 0.055],
  [10, 0.636, 0.3, 0.046],
  [11, 0.525, 0.425, 0.038],
  [12, 0.407, 0.559, 0.029],
  [13, 0.294, 0.689, 0.021],
  [14, 0.16, 0.838, 0.011],
  [15, 0, 1, 0],
];

const LAST_FRAME = 15;
const REFERENCE_SECONDS = LAST_FRAME / 30;
const SETTLED: Readonly<WhipPose> = Object.freeze({ offsetX: 0, scaleX: 1, blur: 0 });

function finite(value: number, name: string): void {
  if (!Number.isFinite(value)) throw new RangeError(name + " must be a finite number");
}
function positive(value: number, name: string): void {
  if (!Number.isFinite(value) || value <= 0) throw new RangeError(name + " must be > 0");
}
function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(maximum, Math.max(minimum, value));
}

/** Monotone cubic (Fritsch-Carlson) interpolation; no keyframe overshoot. */
function monotone(xs: number[], ys: number[]): (x: number) => number {
  const count = xs.length;
  const h = xs.slice(1).map((x, index) => x - xs[index]!);
  const d = h.map((width, index) => (ys[index + 1]! - ys[index]!) / width);
  const slopes = ys.map((_, index) => {
    if (index === 0) return d[0]!;
    if (index === count - 1) return d[count - 2]!;
    const before = d[index - 1]!;
    const after = d[index]!;
    if (before * after <= 0) return 0;
    const w1 = 2 * h[index]! + h[index - 1]!;
    const w2 = h[index]! + 2 * h[index - 1]!;
    return (w1 + w2) / (w1 / before + w2 / after);
  });
  return (value: number) => {
    let index = 0;
    while (index < count - 2 && value > xs[index + 1]!) index++;
    const width = h[index]!;
    const t = (value - xs[index]!) / width;
    const t2 = t * t;
    const t3 = t2 * t;
    return (
      (2 * t3 - 3 * t2 + 1) * ys[index]! +
      (t3 - 2 * t2 + t) * width * slopes[index]! +
      (-2 * t3 + 3 * t2) * ys[index + 1]! +
      (t3 - t2) * width * slopes[index + 1]!
    );
  };
}

const KEYFRAME_TIMES = WHIP_KEYFRAMES.map(frame => frame[0]);
const offsetAt = monotone(KEYFRAME_TIMES, WHIP_KEYFRAMES.map(frame => frame[1]));
const inverseScaleAt = monotone(KEYFRAME_TIMES, WHIP_KEYFRAMES.map(frame => frame[2]));
const blurAt = monotone(KEYFRAME_TIMES, WHIP_KEYFRAMES.map(frame => frame[3]));

/** Pose at seconds into the measured 0.5-second entrance, clamped at both ends. */
export function sampleWhipEntrance(seconds: number): WhipPose {
  finite(seconds, "seconds");
  const frame = clamp(seconds * 30, 0, LAST_FRAME);
  if (frame >= LAST_FRAME - 1e-7) return { ...SETTLED };
  return {
    offsetX: offsetAt(frame),
    scaleX: 1 / inverseScaleAt(frame),
    blur: Math.max(0, blurAt(frame)),
  };
}

/** Deterministic sample at an absolute timeline time. */
export function sampleWhipSlide(
  timelineTime: number,
  timing: ElementTiming,
  overrides: Partial<WhipConfig> = {},
): WhipSample {
  const config: WhipConfig = { ...WHIP_DEFAULTS, ...overrides };
  finite(timelineTime, "timelineTime");
  finite(timing.start, "timing.start");
  positive(timing.duration, "timing.duration");
  positive(config.entranceDuration, "entranceDuration");
  positive(config.exitDuration, "exitDuration");
  positive(config.fps, "fps");
  if (!Number.isInteger(config.blurSamples) || config.blurSamples < 1 || config.blurSamples > 64) {
    throw new RangeError("blurSamples must be an integer from 1 to 64");
  }

  const local = timelineTime - timing.start;
  if (local < -1e-9 || local >= timing.duration - 1e-9) {
    return { visible: false, phase: "hidden", pose: { ...SETTLED } };
  }

  const wantedIn = config.entranceEnabled ? config.entranceDuration : 0;
  const wantedOut = config.exitEnabled ? config.exitDuration : 0;
  const fit = Math.min(1, timing.duration / Math.max(1e-9, wantedIn + wantedOut));
  const inDuration = wantedIn * fit;
  const outDuration = wantedOut * fit;
  const lastFrameTime = Math.max(0, timing.duration - 1 / config.fps);

  let phase: WhipPhase = "hold";
  let referenceTime = REFERENCE_SECONDS;
  if (outDuration > 0 && local >= timing.duration - outDuration - 1e-9) {
    phase = "exit";
    referenceTime = clamp((lastFrameTime - local) / outDuration, 0, 1) * REFERENCE_SECONDS;
  } else if (inDuration > 0 && local < inDuration - 1e-9) {
    phase = "entrance";
    referenceTime = clamp(local / inDuration, 0, 1) * REFERENCE_SECONDS;
  }

  const pose = phase === "hold" ? { ...SETTLED } : sampleWhipEntrance(referenceTime);
  if (!config.motionBlur) pose.blur = 0;
  return { visible: true, phase, pose };
}

/** One visible portion of an original or mirrored source-image tile. */
export interface Slice {
  x0: number;
  x1: number;
  u0: number;
  u1: number;
  mirrored: boolean;
}

/** Partition the fixed viewport into mirrored source-image slices. */
export function whipSlices(width: number, pose: WhipPose, blurShift = 0): Slice[] {
  positive(width, "width");
  positive(pose.scaleX, "scaleX");
  finite(pose.offsetX, "offsetX");
  finite(pose.blur, "blur");
  finite(blurShift, "blurShift");
  if (pose.scaleX > 1000) throw new RangeError("scaleX is outside the supported range");

  const half = width / 2;
  const shift = (pose.offsetX + blurShift) * width;
  const low = -half / pose.scaleX - shift;
  const high = half / pose.scaleX - shift;
  const first = Math.floor((low + half) / width);
  const last = Math.ceil((high + half) / width);
  const output: Slice[] = [];

  for (let tile = first; tile < last; tile++) {
    const a = Math.max(low, tile * width - half);
    const b = Math.min(high, tile * width + half);
    if (b - a <= width * 1e-9) continue;
    const mirrored = Math.abs(tile % 2) === 1;
    const ta = a - tile * width;
    const tb = b - tile * width;
    output.push({
      x0: pose.scaleX * (a + shift),
      x1: pose.scaleX * (b + shift),
      u0: clamp(((mirrored ? -tb : ta) + half) / width, 0, 1),
      u1: clamp(((mirrored ? -ta : tb) + half) / width, 0, 1),
      mirrored,
    });
  }
  return output;
}

/** Element box transformed by rotation/skew, then intersected with the canvas. */
export function whipClipPolygon(element: ElementGeometry, canvas: CanvasSize): Point[] {
  positive(canvas.width, "canvas.width");
  positive(canvas.height, "canvas.height");
  finite(element.x, "element.x");
  finite(element.y, "element.y");
  positive(element.width, "element.width");
  positive(element.height, "element.height");
  const radians = ((element.rotationDeg ?? 0) * Math.PI) / 180;
  const cosine = Math.cos(radians);
  const sine = Math.sin(radians);
  const tanX = Math.tan(((element.skewXDeg ?? 0) * Math.PI) / 180);
  const tanY = Math.tan(((element.skewYDeg ?? 0) * Math.PI) / 180);
  const a = cosine - sine * tanY;
  const b = sine + cosine * tanY;
  const c = cosine * tanX - sine;
  const d = sine * tanX + cosine;
  const centerX = element.x + element.width / 2;
  const centerY = element.y + element.height / 2;
  let polygon: Point[] = [
    { x: -element.width / 2, y: -element.height / 2 },
    { x: element.width / 2, y: -element.height / 2 },
    { x: element.width / 2, y: element.height / 2 },
    { x: -element.width / 2, y: element.height / 2 },
  ].map(point => ({
    x: centerX + a * point.x + c * point.y,
    y: centerY + b * point.x + d * point.y,
  }));

  const edges: Array<["x" | "y", number, 1 | -1]> = [
    ["x", 0, 1], ["x", canvas.width, -1], ["y", 0, 1], ["y", canvas.height, -1],
  ];
  for (const [axis, limit, sign] of edges) {
    const next: Point[] = [];
    polygon.forEach((current, index) => {
      const previous = polygon[(index + polygon.length - 1) % polygon.length]!;
      const dc = (current[axis] - limit) * sign;
      const dp = (previous[axis] - limit) * sign;
      if ((dc >= 0) !== (dp >= 0)) {
        const amount = dp / (dp - dc);
        next.push({
          x: previous.x + amount * (current.x - previous.x),
          y: previous.y + amount * (current.y - previous.y),
        });
      }
      if (dc >= 0) next.push(current);
    });
    polygon = next;
  }
  return polygon;
}

export interface Ctx2D<S> {
  globalAlpha: number;
  globalCompositeOperation: string;
  filter: string;
  fillStyle: string | CanvasGradient | CanvasPattern;
  save(): void;
  restore(): void;
  beginPath(): void;
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  closePath(): void;
  clip(): void;
  rect(x: number, y: number, width: number, height: number): void;
  quadraticCurveTo(cpx: number, cpy: number, x: number, y: number): void;
  translate(x: number, y: number): void;
  rotate(angle: number): void;
  transform(a: number, b: number, c: number, d: number, e: number, f: number): void;
  scale(x: number, y: number): void;
  setTransform(a: number, b: number, c: number, d: number, e: number, f: number): void;
  clearRect(x: number, y: number, width: number, height: number): void;
  fillRect(x: number, y: number, width: number, height: number): void;
  drawImage(image: S, dx: number, dy: number, dw: number, dh: number): void;
  drawImage(image: S, sx: number, sy: number, sw: number, sh: number, dx: number, dy: number, dw: number, dh: number): void;
}

export interface Scratch<S> { surface: S; ctx: Ctx2D<S> }

export interface WhipDrawInput<S> {
  ctx: Ctx2D<S>;
  source: S;
  sourceWidth: number;
  sourceHeight: number;
  element: ElementGeometry;
  canvas: CanvasSize;
  sample: WhipSample;
  blurSamples?: number;
  /** Must return distinct reusable surfaces for slots 0 and 1. */
  createScratch?: (width: number, height: number, slot: 0 | 1) => Scratch<S>;
  pixelRatio?: number;
  filter?: string;
  tint?: { color: string; strength: number };
  drawOverlay?: (ctx: Ctx2D<S>, element: ElementGeometry) => void;
}

function clipTo<S>(ctx: Ctx2D<S>, polygon: Point[]): void {
  ctx.beginPath();
  polygon.forEach((point, index) => {
    if (index === 0) ctx.moveTo(point.x, point.y);
    else ctx.lineTo(point.x, point.y);
  });
  ctx.closePath();
  ctx.clip();
}

function roundedClip<S>(ctx: Ctx2D<S>, width: number, height: number, radius: number): void {
  const corner = clamp(radius, 0, Math.min(width, height) / 2);
  const left = -width / 2;
  const top = -height / 2;
  ctx.beginPath();
  if (!corner) {
    ctx.rect(left, top, width, height);
  } else {
    ctx.moveTo(left + corner, top);
    ctx.lineTo(left + width - corner, top);
    ctx.quadraticCurveTo(left + width, top, left + width, top + corner);
    ctx.lineTo(left + width, top + height - corner);
    ctx.quadraticCurveTo(left + width, top + height, left + width - corner, top + height);
    ctx.lineTo(left + corner, top + height);
    ctx.quadraticCurveTo(left, top + height, left, top + height - corner);
    ctx.lineTo(left, top + corner);
    ctx.quadraticCurveTo(left, top, left + corner, top);
  }
  ctx.closePath();
  ctx.clip();
}

function drawCopies<S>(ctx: Ctx2D<S>, input: WhipDrawInput<S>, blurShift: number): void {
  const { element, source, sample } = input;
  const crop = element.crop ?? { x: 0, y: 0, width: input.sourceWidth, height: input.sourceHeight };
  const tanX = Math.tan(((element.skewXDeg ?? 0) * Math.PI) / 180);
  const tanY = Math.tan(((element.skewYDeg ?? 0) * Math.PI) / 180);

  ctx.save();
  ctx.translate(element.x + element.width / 2, element.y + element.height / 2);
  ctx.rotate(((element.rotationDeg ?? 0) * Math.PI) / 180);
  ctx.transform(1, tanY, tanX, 1, 0, 0);
  ctx.scale(element.flipX ? -1 : 1, element.flipY ? -1 : 1);
  if ((element.cornerRadius ?? 0) > 0) {
    roundedClip(ctx, element.width, element.height, element.cornerRadius ?? 0);
  }
  ctx.filter = input.filter || "none";

  for (const slice of whipSlices(element.width, sample.pose, blurShift)) {
    ctx.save();
    if (slice.mirrored) ctx.scale(-1, 1);
    ctx.drawImage(
      source,
      crop.x + slice.u0 * crop.width,
      crop.y,
      (slice.u1 - slice.u0) * crop.width,
      crop.height,
      slice.mirrored ? -slice.x1 : slice.x0,
      -element.height / 2,
      slice.x1 - slice.x0,
      element.height,
    );
    ctx.restore();
  }
  ctx.filter = "none";
  if (input.tint && input.tint.strength > 0) {
    ctx.save();
    ctx.globalCompositeOperation = "color";
    ctx.globalAlpha *= clamp(input.tint.strength, 0, 1);
    ctx.fillStyle = input.tint.color;
    ctx.fillRect(-element.width / 2, -element.height / 2, element.width, element.height);
    ctx.restore();
  }
  ctx.restore();
}

function validateInput<S>(input: WhipDrawInput<S>): void {
  const { element, canvas } = input;
  positive(canvas.width, "canvas.width");
  positive(canvas.height, "canvas.height");
  finite(element.x, "element.x");
  finite(element.y, "element.y");
  positive(element.width, "element.width");
  positive(element.height, "element.height");
  finite(element.rotationDeg ?? 0, "element.rotationDeg");
  finite(element.skewXDeg ?? 0, "element.skewXDeg");
  finite(element.skewYDeg ?? 0, "element.skewYDeg");
  finite(element.opacity ?? 1, "element.opacity");
  positive(input.sourceWidth, "sourceWidth");
  positive(input.sourceHeight, "sourceHeight");
  positive(input.pixelRatio ?? 1, "pixelRatio");
  if (element.cornerRadius !== undefined && (!Number.isFinite(element.cornerRadius) || element.cornerRadius < 0)) {
    throw new RangeError("cornerRadius must be >= 0");
  }
  if (element.crop) {
    finite(element.crop.x, "crop.x");
    finite(element.crop.y, "crop.y");
    positive(element.crop.width, "crop.width");
    positive(element.crop.height, "crop.height");
    if (
      element.crop.x < 0 || element.crop.y < 0 ||
      element.crop.x + element.crop.width > input.sourceWidth + 1e-6 ||
      element.crop.y + element.crop.height > input.sourceHeight + 1e-6
    ) throw new RangeError("crop must fit inside the source dimensions");
  }
  const sample = input.sample.pose;
  finite(sample.offsetX, "pose.offsetX");
  finite(sample.blur, "pose.blur");
  positive(sample.scaleX, "pose.scaleX");
  if (sample.blur < 0) throw new RangeError("pose.blur must be >= 0");
  const count = input.blurSamples ?? WHIP_DEFAULTS.blurSamples;
  if (!Number.isInteger(count) || count < 1 || count > 64) {
    throw new RangeError("blurSamples must be an integer from 1 to 64");
  }
}

/** Draw a single Whip Slide frame; use the same renderer in preview and export. */
export function drawWhipSlide<S>(input: WhipDrawInput<S>): void {
  validateInput(input);
  if (!input.sample.visible) return;

  const { ctx, element, canvas, sample } = input;
  const polygon = whipClipPolygon(element, canvas);
  if (polygon.length < 3) return;
  const opacity = clamp(element.opacity ?? 1, 0, 1);
  const hasScratch = Boolean(input.createScratch);
  const count = sample.pose.blur > 0 && hasScratch
    ? (input.blurSamples ?? WHIP_DEFAULTS.blurSamples)
    : 1;

  ctx.save();
  clipTo(ctx, polygon);

  if (count === 1) {
    ctx.save();
    ctx.globalAlpha *= opacity;
    drawCopies(ctx, input, 0);
    ctx.restore();
  } else {
    const ratio = input.pixelRatio ?? 1;
    const width = Math.ceil(canvas.width * ratio);
    const height = Math.ceil(canvas.height * ratio);
    const group = input.createScratch!(width, height, 0);
    const total = input.createScratch!(width, height, 1);
    if (group.surface === total.surface) throw new Error("Whip Slide scratch slots must be different canvases.");

    const reset = (scratch: Scratch<S>) => {
      scratch.ctx.save();
      scratch.ctx.setTransform(1, 0, 0, 1, 0, 0);
      scratch.ctx.clearRect(0, 0, width, height);
      scratch.ctx.globalAlpha = 1;
      scratch.ctx.globalCompositeOperation = "lighter";
      scratch.ctx.filter = "none";
    };

    reset(total);
    const groupSize = Math.ceil(Math.sqrt(count));
    for (let first = 0; first < count; first += groupSize) {
      const batchCount = Math.min(groupSize, count - first);
      reset(group);
      group.ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      clipTo(group.ctx, polygon);
      group.ctx.globalAlpha = 1 / batchCount;
      for (let index = first; index < first + batchCount; index++) {
        const shift = ((index + 0.5) / count - 0.5) * sample.pose.blur;
        drawCopies(group.ctx, input, shift);
      }
      group.ctx.restore();
      total.ctx.globalAlpha = batchCount / count;
      total.ctx.drawImage(group.surface, 0, 0, width, height);
    }
    total.ctx.restore();

    ctx.save();
    ctx.globalAlpha *= opacity;
    ctx.drawImage(total.surface, 0, 0, width / ratio, height / ratio);
    ctx.restore();
  }

  if (input.drawOverlay) {
    const tanX = Math.tan(((element.skewXDeg ?? 0) * Math.PI) / 180);
    const tanY = Math.tan(((element.skewYDeg ?? 0) * Math.PI) / 180);
    ctx.save();
    ctx.globalAlpha *= opacity;
    ctx.translate(element.x + element.width / 2, element.y + element.height / 2);
    ctx.rotate(((element.rotationDeg ?? 0) * Math.PI) / 180);
    ctx.transform(1, tanY, tanX, 1, 0, 0);
    ctx.scale(element.flipX ? -1 : 1, element.flipY ? -1 : 1);
    if ((element.cornerRadius ?? 0) > 0) roundedClip(ctx, element.width, element.height, element.cornerRadius ?? 0);
    input.drawOverlay(ctx, element);
    ctx.restore();
  }
  ctx.restore();
}
