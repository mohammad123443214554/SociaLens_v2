/**
 * Canva-reference Zoom Swing animation for SociaLens Studio.
 *
 * Measured from the supplied 30 fps Canva preview:
 *   - uniform 2.5x -> 1x scale around the element centre
 *   - damped vertical swing inside a fixed element viewport
 *   - no rotation, horizontal movement, or opacity fade
 *   - fixed clipping to the transformed element box intersected with the canvas
 *   - optional sub-frame motion blur
 *
 * Geometry is expressed in output-canvas pixels. Sampling is deterministic:
 * preview, playback and export all use the same absolute timeline time.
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
  /** Opacity from 0 to 1. */
  opacity?: number;
  /** Crop rectangle in source-image pixels. */
  crop?: Rect;
  /** Rounded-corner radius in output-canvas pixels. */
  cornerRadius?: number;
}

export interface AnimationConfig {
  entranceEnabled: boolean;
  exitEnabled: boolean;
  /** Seconds. The reference entrance lasts 1.0 second. */
  entranceDuration: number;
  /** Seconds. The optional exit is the exact reverse of the entrance. */
  exitDuration: number;
  fps: number;
  motionBlur: boolean;
  /** Exposure time in reference-curve seconds. */
  shutter: number;
  blurSamples: number;
}

export const DEFAULT_CONFIG: Readonly<AnimationConfig> = Object.freeze({
  entranceEnabled: true,
  exitEnabled: false,
  entranceDuration: 1,
  exitDuration: 1,
  fps: 30,
  motionBlur: true,
  shutter: 1 / 120,
  blurSamples: 8,
});

export interface Pose {
  /** Uniform scale around the element centre. */
  scale: number;
  /** Vertical content offset, as a fraction of element height (+ = down). */
  offsetY: number;
  /** Horizontal content offset, as a fraction of element width (+ = right). */
  offsetX?: number;
  /** Local content rotation in degrees around the element centre. */
  rotationDeg?: number;
  /** Additional blur as a fraction of element height. */
  blur?: number;
  /** Radial screen-blended beat flash opacity from 0 to 0.55. */
  flash?: number;
  /** Let zoom extend beyond the layer box while staying inside the output canvas. */
  allowOverflow?: boolean;
}
export interface ElementTiming { start: number; duration: number }
export type Phase = "hidden" | "entrance" | "hold" | "exit";

export interface FrameSample {
  visible: boolean;
  phase: Phase;
  pose: Pose;
  /** Poses to average for motion blur. One pose means no blur. */
  blurPoses: Pose[];
}

export const KEYFRAMES: ReadonlyArray<readonly [number, number, number]> = [
  [0, 2.5, -0.425],
  [2, 2.463, 0.149],
  [3, 2.417, 0.442],
  [4, 2.367, 0.505],
  [5, 2.287, 0.328],
  [6, 2.222, 0.074],
  [7, 2.15, -0.194],
  [8, 2.065, -0.346],
  [9, 1.965, -0.339],
  [10, 1.876, -0.197],
  [11, 1.775, -0.006],
  [12, 1.673, 0.156],
  [14, 1.489, 0.167],
  [15, 1.332, -0.056],
  [16, 1.284, -0.107],
  [17, 1.235, -0.124],
  [18, 1.187, -0.089],
  [19, 1.148, -0.026],
  [20, 1.118, 0.029],
  [21, 1.092, 0.062],
  [22, 1.067, 0.06],
  [23, 1.048, 0.036],
  [24, 1.033, 0.004],
  [25, 1.02, -0.018],
  [26, 1.01, -0.023],
  [27, 1.005, -0.015],
  [28, 1.0, -0.004],
  [30, 1.0, 0.0],
];

const LAST_FRAME = KEYFRAMES[KEYFRAMES.length - 1]![0];
const REFERENCE_SECONDS = LAST_FRAME / 30;
const SETTLED: Readonly<Pose> = Object.freeze({ scale: 1, offsetY: 0 });

function assertFinite(value: number, name: string): void {
  if (!Number.isFinite(value)) throw new RangeError(name + " must be a finite number");
}
function assertPositive(value: number, name: string): void {
  if (!Number.isFinite(value) || value <= 0) throw new RangeError(name + " must be > 0");
}
function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(maximum, Math.max(minimum, value));
}

/** PCHIP monotone cubic Hermite slopes: smooth joins without keyframe overshoot. */
function calculateSlopes(xs: number[], ys: number[]): number[] {
  const count = xs.length;
  const intervals = xs.slice(1).map((x, index) => x - xs[index]!);
  const gradients = intervals.map((width, index) => (ys[index + 1]! - ys[index]!) / width);
  const result = new Array<number>(count).fill(0);

  for (let index = 1; index < count - 1; index++) {
    const before = gradients[index - 1]!;
    const after = gradients[index]!;
    if (before * after > 0) {
      const w1 = 2 * intervals[index]! + intervals[index - 1]!;
      const w2 = intervals[index]! + 2 * intervals[index - 1]!;
      result[index] = (w1 + w2) / (w1 / before + w2 / after);
    }
  }

  const endpoint = (h0: number, h1: number, d0: number, d1: number): number => {
    const slope = ((2 * h0 + h1) * d0 - h0 * d1) / (h0 + h1);
    if (Math.sign(slope) !== Math.sign(d0)) return 0;
    if (Math.sign(d0) !== Math.sign(d1) && Math.abs(slope) > 3 * Math.abs(d0)) return 3 * d0;
    return slope;
  };

  result[0] = endpoint(intervals[0]!, intervals[1]!, gradients[0]!, gradients[1]!);
  result[count - 1] = endpoint(
    intervals[count - 2]!, intervals[count - 3]!,
    gradients[count - 2]!, gradients[count - 3]!,
  );
  return result;
}

const FRAME_X = KEYFRAMES.map(frame => frame[0]);
const FRAME_SCALE = KEYFRAMES.map(frame => frame[1]);
const FRAME_OFFSET = KEYFRAMES.map(frame => frame[2]);
const SCALE_SLOPES = calculateSlopes(FRAME_X, FRAME_SCALE);
const OFFSET_SLOPES = calculateSlopes(FRAME_X, FRAME_OFFSET);

function hermite(index: number, x: number, values: number[], slopes: number[]): number {
  const width = FRAME_X[index + 1]! - FRAME_X[index]!;
  const t = (x - FRAME_X[index]!) / width;
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    (2 * t3 - 3 * t2 + 1) * values[index]! +
    (t3 - 2 * t2 + t) * width * slopes[index]! +
    (-2 * t3 + 3 * t2) * values[index + 1]! +
    (t3 - t2) * width * slopes[index + 1]!
  );
}

/** Pose at seconds into the measured entrance curve, clamped to [0, 1]. */
export function sampleEntrance(seconds: number): Pose {
  assertFinite(seconds, "seconds");
  const frame = clamp(seconds * 30, 0, LAST_FRAME);
  if (frame >= LAST_FRAME - 1e-7) return { ...SETTLED };
  let index = 0;
  while (index < FRAME_X.length - 2 && frame > FRAME_X[index + 1]!) index++;
  return {
    scale: hermite(index, frame, FRAME_SCALE, SCALE_SLOPES),
    offsetY: hermite(index, frame, FRAME_OFFSET, OFFSET_SLOPES),
  };
}

function hiddenSample(): FrameSample {
  return { visible: false, phase: "hidden", pose: { ...SETTLED }, blurPoses: [{ ...SETTLED }] };
}

/**
 * Deterministic absolute-timeline sample.
 * The exit reaches the exact first entrance pose on the last rendered frame,
 * correcting the one-frame-short reverse endpoint in the original draft.
 */
export function sampleAt(
  timelineTime: number,
  timing: ElementTiming,
  overrides: Partial<AnimationConfig> = {},
): FrameSample {
  const config: AnimationConfig = { ...DEFAULT_CONFIG, ...overrides };
  assertFinite(timelineTime, "timelineTime");
  assertFinite(timing.start, "timing.start");
  assertPositive(timing.duration, "timing.duration");
  assertPositive(config.entranceDuration, "entranceDuration");
  assertPositive(config.exitDuration, "exitDuration");
  assertPositive(config.fps, "fps");
  if (!Number.isFinite(config.shutter) || config.shutter < 0) throw new RangeError("shutter must be >= 0");
  if (!Number.isInteger(config.blurSamples) || config.blurSamples < 1 || config.blurSamples > 64) {
    throw new RangeError("blurSamples must be an integer from 1 to 64");
  }

  const local = timelineTime - timing.start;
  if (local < -1e-9 || local >= timing.duration - 1e-9) return hiddenSample();

  const wantedEntrance = config.entranceEnabled ? config.entranceDuration : 0;
  const wantedExit = config.exitEnabled ? config.exitDuration : 0;
  const fit = Math.min(1, timing.duration / Math.max(1e-9, wantedEntrance + wantedExit));
  const entranceDuration = wantedEntrance * fit;
  const exitDuration = wantedExit * fit;
  const lastFrameTime = Math.max(0, timing.duration - 1 / config.fps);
  const exitStart = timing.duration - exitDuration;

  let phase: Phase = "hold";
  let curveTime = REFERENCE_SECONDS;
  let movingDirection: 1 | -1 = 1;

  if (exitDuration > 0 && local >= exitStart - 1e-9) {
    phase = "exit";
    movingDirection = -1;
    const exitFrameSpan = Math.max(1e-9, lastFrameTime - exitStart);
    curveTime = clamp((lastFrameTime - local) / exitFrameSpan, 0, 1) * REFERENCE_SECONDS;
  } else if (entranceDuration > 0 && local < entranceDuration - 1e-9) {
    phase = "entrance";
    curveTime = clamp(local / entranceDuration, 0, 1) * REFERENCE_SECONDS;
  }

  const pose = phase === "hold" ? { ...SETTLED } : sampleEntrance(curveTime);
  let blurPoses = [pose];
  const moving = phase !== "hold" && config.motionBlur && config.shutter > 0 && config.blurSamples > 1;
  if (moving) {
    blurPoses = Array.from({ length: config.blurSamples }, (_, index) => {
      const centered = ((index + 0.5) / config.blurSamples - 0.5) * config.shutter;
      return sampleEntrance(curveTime + centered * movingDirection);
    });
  }

  return { visible: true, phase, pose, blurPoses };
}

/** Canvas 2D affine matrix [a,b,c,d,e,f]. */
export type Matrix = [number, number, number, number, number, number];
export function applyMatrix(matrix: Matrix, point: Point): Point {
  return {
    x: matrix[0] * point.x + matrix[2] * point.y + matrix[4],
    y: matrix[1] * point.x + matrix[3] * point.y + matrix[5],
  };
}

/** Base transform matches Studio's order: translate, rotate, skew, then local content. */
export function baseMatrix(element: ElementGeometry): Matrix {
  const radians = ((element.rotationDeg ?? 0) * Math.PI) / 180;
  const cosine = Math.cos(radians);
  const sine = Math.sin(radians);
  const tangentX = Math.tan((element.skewXDeg ?? 0) * Math.PI / 180);
  const tangentY = Math.tan((element.skewYDeg ?? 0) * Math.PI / 180);
  const a = cosine - sine * tangentY;
  const b = sine + cosine * tangentY;
  const c = cosine * tangentX - sine;
  const d = sine * tangentX + cosine;
  return [a, b, c, d, element.x + element.width / 2, element.y + element.height / 2];
}

/** Maps the original element-local content coordinates to the canvas for one pose. */
export function contentMatrix(element: ElementGeometry, pose: Pose): Matrix {
  const base = baseMatrix(element);
  const dy = pose.offsetY * element.height;
  const flipX = element.flipX ? -1 : 1;
  const flipY = element.flipY ? -1 : 1;
  return [
    base[0] * pose.scale * flipX,
    base[1] * pose.scale * flipX,
    base[2] * pose.scale * flipY,
    base[3] * pose.scale * flipY,
    base[4] + base[2] * dy,
    base[5] + base[3] * dy,
  ];
}

function boxCorners(element: ElementGeometry, matrix: Matrix): Point[] {
  const halfWidth = element.width / 2;
  const halfHeight = element.height / 2;
  return [
    { x: -halfWidth, y: -halfHeight },
    { x: halfWidth, y: -halfHeight },
    { x: halfWidth, y: halfHeight },
    { x: -halfWidth, y: halfHeight },
  ].map(point => applyMatrix(matrix, point));
}

/** Sutherland-Hodgman intersection of a polygon with the output canvas rectangle. */
export function clipToRect(polygon: Point[], rect: Rect): Point[] {
  const edges: Array<["x" | "y", number, 1 | -1]> = [
    ["x", rect.x, 1],
    ["x", rect.x + rect.width, -1],
    ["y", rect.y, 1],
    ["y", rect.y + rect.height, -1],
  ];
  return edges.reduce<Point[]>((input, [axis, limit, sign]) => {
    if (!input.length) return [];
    const output: Point[] = [];
    input.forEach((current, index) => {
      const previous = input[(index + input.length - 1) % input.length]!;
      const currentDistance = (current[axis] - limit) * sign;
      const previousDistance = (previous[axis] - limit) * sign;
      if ((currentDistance >= 0) !== (previousDistance >= 0)) {
        const amount = previousDistance / (previousDistance - currentDistance);
        output.push({
          x: previous.x + amount * (current.x - previous.x),
          y: previous.y + amount * (current.y - previous.y),
        });
      }
      if (currentDistance >= 0) output.push(current);
    });
    return output;
  }, polygon);
}

/** Fixed visible region: transformed element box intersected with the canvas. */
export function clipPolygon(element: ElementGeometry, canvas: CanvasSize): Point[] {
  validateCanvas(canvas);
  validateElement(element, canvas);
  const polygon = boxCorners(element, baseMatrix(element));
  return clipToRect(polygon, { x: 0, y: 0, width: canvas.width, height: canvas.height });
}

export interface Tint { color: string; strength: number }
export interface DrawInput {
  ctx: CanvasRenderingContext2D;
  source: CanvasImageSource;
  sourceWidth: number;
  sourceHeight: number;
  element: ElementGeometry;
  canvas: CanvasSize;
  sample: FrameSample;
  /** Reusable output-canvas-sized scratch surface for sub-frame motion blur. */
  createScratch?: (width: number, height: number) => { surface: HTMLCanvasElement; ctx: CanvasRenderingContext2D };
  /** Device/output pixels per geometry unit. Usually 1 for Studio export. */
  pixelRatio?: number;
  filter?: string;
  tint?: Tint;
  /** Draws stroke/frame overlays in element-local coordinates for every blur sample. */
  drawOverlay?: (ctx: CanvasRenderingContext2D, element: ElementGeometry) => void;
}

function traceRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): void {
  const safeWidth = Math.max(0, width);
  const safeHeight = Math.max(0, height);
  const corner = clamp(radius, 0, Math.min(safeWidth, safeHeight) / 2);
  ctx.beginPath();
  if (!corner) {
    ctx.rect(x, y, safeWidth, safeHeight);
    return;
  }
  ctx.moveTo(x + corner, y);
  ctx.lineTo(x + safeWidth - corner, y);
  ctx.quadraticCurveTo(x + safeWidth, y, x + safeWidth, y + corner);
  ctx.lineTo(x + safeWidth, y + safeHeight - corner);
  ctx.quadraticCurveTo(x + safeWidth, y + safeHeight, x + safeWidth - corner, y + safeHeight);
  ctx.lineTo(x + corner, y + safeHeight);
  ctx.quadraticCurveTo(x, y + safeHeight, x, y + safeHeight - corner);
  ctx.lineTo(x, y + corner);
  ctx.quadraticCurveTo(x, y, x + corner, y);
  ctx.closePath();
}

function drawPose(input: DrawInput, pose: Pose): void {
  const { ctx, element, source, canvas } = input;
  const fixedClip = pose.allowOverflow
    ? [{ x: 0, y: 0 }, { x: canvas.width, y: 0 }, { x: canvas.width, y: canvas.height }, { x: 0, y: canvas.height }]
    : clipPolygon(element, canvas);
  if (fixedClip.length < 3) return;

  ctx.save();
  ctx.beginPath();
  fixedClip.forEach((point, index) => {
    if (index === 0) ctx.moveTo(point.x, point.y);
    else ctx.lineTo(point.x, point.y);
  });
  ctx.closePath();
  ctx.clip();

  // Establish the fixed element window first. The animated content transform
  // happens only after this clip, so no frame can paint beyond the canvas.
  const base = baseMatrix(element);
  ctx.transform(...base);
  if ((element.cornerRadius ?? 0) > 0 && !pose.allowOverflow) {
    traceRoundedRect(ctx, -element.width / 2, -element.height / 2, element.width, element.height, element.cornerRadius ?? 0);
    ctx.clip();
  }

  ctx.translate((pose.offsetX ?? 0) * element.width, pose.offsetY * element.height);
  ctx.rotate(((pose.rotationDeg ?? 0) * Math.PI) / 180);
  ctx.scale(pose.scale, pose.scale);
  ctx.scale(element.flipX ? -1 : 1, element.flipY ? -1 : 1);
  const blurPixels = Math.max(0, pose.blur ?? 0) * element.height;
  const baseFilter = input.filter && input.filter !== "none" ? input.filter : "";
  ctx.filter = blurPixels > 0
    ? (baseFilter ? baseFilter + " " : "") + "blur(" + blurPixels + "px)"
    : (input.filter || "none");

  const crop = element.crop ?? { x: 0, y: 0, width: input.sourceWidth, height: input.sourceHeight };
  ctx.drawImage(
    source,
    crop.x, crop.y, crop.width, crop.height,
    -element.width / 2, -element.height / 2, element.width, element.height,
  );
  ctx.filter = 'none'

  const flash = clamp(pose.flash ?? 0, 0, 0.55)
  if (flash > 0) {
    ctx.save()
    ctx.globalCompositeOperation = 'screen'
    const radius = Math.max(element.width, element.height) * 0.68
    const gradient = ctx.createRadialGradient(0, 0, 0, 0, 0, radius)
    gradient.addColorStop(0, 'rgba(255,255,255,' + flash + ')')
    gradient.addColorStop(0.24, 'rgba(168,85,247,' + (flash * 0.705882) + ')')
    gradient.addColorStop(0.68, 'rgba(168,85,247,0)')
    ctx.fillStyle = gradient
    ctx.fillRect(-element.width / 2, -element.height / 2, element.width, element.height)
    ctx.restore()
  }

  if (input.tint && input.tint.strength > 0) {
    ctx.save();
    ctx.globalCompositeOperation = "color";
    ctx.globalAlpha *= clamp(input.tint.strength, 0, 1);
    ctx.fillStyle = input.tint.color;
    ctx.fillRect(-element.width / 2, -element.height / 2, element.width, element.height);
    ctx.restore();
  }
  input.drawOverlay?.(ctx, element);
  ctx.restore();
}

/** Draws one deterministic frame. Use the same function for video export. */
export function drawAnimatedElement(input: DrawInput): void {
  const { ctx, element, sample, canvas } = input;
  validateElement(element, canvas);
  assertPositive(input.sourceWidth, "sourceWidth");
  assertPositive(input.sourceHeight, "sourceHeight");
  if (element.crop) {
    assertFinite(element.crop.x, "crop.x");
    assertFinite(element.crop.y, "crop.y");
    assertPositive(element.crop.width, "crop.width");
    assertPositive(element.crop.height, "crop.height");
    if (
      element.crop.x < 0 || element.crop.y < 0 ||
      element.crop.x + element.crop.width > input.sourceWidth + 1e-6 ||
      element.crop.y + element.crop.height > input.sourceHeight + 1e-6
    ) throw new RangeError("crop must fit inside the source dimensions");
  }
  if (!sample.visible) return;

  const opacity = clamp(element.opacity ?? 1, 0, 1);
  if (sample.blurPoses.length < 2 || !input.createScratch) {
    ctx.save();
    ctx.globalAlpha *= opacity;
    drawPose(input, sample.pose);
    ctx.restore();
    return;
  }

  const pixelRatio = input.pixelRatio ?? 1;
  assertPositive(pixelRatio, "pixelRatio");
  const scratchWidth = Math.ceil(canvas.width * pixelRatio);
  const scratchHeight = Math.ceil(canvas.height * pixelRatio);
  const scratch = input.createScratch(scratchWidth, scratchHeight);
  const scratchContext = scratch.ctx;

  scratchContext.save();
  scratchContext.setTransform(1, 0, 0, 1, 0, 0);
  scratchContext.clearRect(0, 0, scratchWidth, scratchHeight);
  scratchContext.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  scratchContext.globalCompositeOperation = "lighter";
  scratchContext.globalAlpha = 1 / sample.blurPoses.length;
  sample.blurPoses.forEach(pose => drawPose({ ...input, ctx: scratchContext }, pose));
  scratchContext.restore();

  ctx.save();
  ctx.globalAlpha *= opacity;
  ctx.drawImage(scratch.surface, 0, 0, scratchWidth / pixelRatio, scratchHeight / pixelRatio);
  ctx.restore();
}

export function validateCanvas(canvas: CanvasSize): void {
  assertPositive(canvas.width, "canvas.width");
  assertPositive(canvas.height, "canvas.height");
}
export function validateElement(element: ElementGeometry, canvas: CanvasSize): void {
  assertFinite(element.x, "element.x");
  assertFinite(element.y, "element.y");
  assertPositive(element.width, "element.width");
  assertPositive(element.height, "element.height");
  assertFinite(element.rotationDeg ?? 0, "element.rotationDeg");
  assertFinite(element.skewXDeg ?? 0, "element.skewXDeg");
  assertFinite(element.skewYDeg ?? 0, "element.skewYDeg");
  assertFinite(element.opacity ?? 1, "element.opacity");
  if (element.cornerRadius !== undefined) {
    assertFinite(element.cornerRadius, "element.cornerRadius");
    if (element.cornerRadius < 0) throw new RangeError("cornerRadius must be >= 0");
  }
  validateCanvas(canvas);
}
