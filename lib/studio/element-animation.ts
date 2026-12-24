import {
  normalizeTextAnimationSettings,
  type TextAnimationDefinition,
  type TextAnimationSample,
  type TextAnimationSettings,
} from './animation-engine.ts'
import {
  KEYFRAMES,
  sampleAt,
  type FrameSample,
} from './zoom-swing-animation.ts'\nimport { WHIP_DEFAULTS, sampleWhipSlide, type WhipSample } from './whip-slide-animation.ts'

/** The legacy animation id is retained so previously saved Studio projects migrate safely. */
export const STUDIO_ELEMENT_ZOOM: TextAnimationDefinition = {
  id: 'shake-zoom',
  name: 'Zoom Swing',
  description: 'A measured close-up zoom with a damped vertical swing, clipped to the canvas.',
  category: 'Popular',
  mode: 'loop',
  defaultDurationMs: 1000,
  defaultEasing: 'linear',
  compositing: 'replace',
  keyframes: KEYFRAMES.map(([frame, scale, offsetY]) => ({
    at: frame / 30,
    scaleX: scale,
    scaleY: scale,
    translateY: offsetY * 100,
  })),
}

export const STUDIO_ELEMENT_ZOOM_DEFAULTS = normalizeTextAnimationSettings({
  animationId: STUDIO_ELEMENT_ZOOM.id,
  durationMs: STUDIO_ELEMENT_ZOOM.defaultDurationMs,
  delayMs: 0,
  repeatCount: 1,
  direction: 'normal',
  easing: 'linear',
  speed: 1,
  intensity: 1,
  enabled: true,
})

export function sampleStudioElementFrame(input: {
  settings?: Partial<TextAnimationSettings> | null
  animateAtEnd?: boolean
  /** Isolated preview plays only the entrance even when exit is enabled. */
  entranceOnly?: boolean
  timelineTimeSeconds: number
  layerStartSeconds: number
  layerDurationSeconds: number
  motionBlur?: boolean
}): FrameSample | null {
  const normalized = normalizeTextAnimationSettings(input.settings)
  if (!normalized.enabled || normalized.animationId !== STUDIO_ELEMENT_ZOOM.id) return null

  const layerStart = Math.max(0, Number.isFinite(input.layerStartSeconds) ? input.layerStartSeconds : 0)
  const layerDuration = Math.max(0, Number.isFinite(input.layerDurationSeconds) ? input.layerDurationSeconds : 0)
  const delay = Math.max(0, (normalized.delayMs || 0) / 1000)
  const animationStart = layerStart + Math.min(delay, Math.max(0, layerDuration - 0.05))
  const remainingDuration = Math.max(0.05, layerStart + layerDuration - animationStart)

  // Delay leaves the element in its normal, fully visible pose; it never hides
  // the element while waiting for its animation to begin.
  if (input.timelineTimeSeconds < animationStart) {
    return {
      visible: true,
      phase: 'hold',
      pose: { scale: 1, offsetY: 0 },
      blurPoses: [{ scale: 1, offsetY: 0 }],
    }
  }

  const speed = Math.max(0.1, normalized.speed || 1)
  const duration = Math.max(0.05, (normalized.durationMs || STUDIO_ELEMENT_ZOOM.defaultDurationMs) / 1000 / speed)
  return sampleAt(
    input.timelineTimeSeconds,
    { start: animationStart, duration: remainingDuration },
    {
      entranceEnabled: true,
      exitEnabled: input.animateAtEnd === true && input.entranceOnly !== true,
      entranceDuration: duration,
      exitDuration: duration,
      fps: 30,
      motionBlur: input.motionBlur !== false,
      shutter: 1 / 120,
      blurSamples: 8,
    },
  )
}

/** Compatibility adapter for older editor controls/tests; rendering uses FrameSample directly. */
export function sampleStudioElementAnimation(input: {
  settings?: Partial<TextAnimationSettings> | null
  animateAtEnd?: boolean
  entranceOnly?: boolean
  timelineTimeSeconds: number
  layerStartSeconds: number
  layerDurationSeconds: number
}): TextAnimationSample | null {
  const frame = sampleStudioElementFrame(input)
  if (!frame) return null
  return {
    visible: frame.visible,
    opacity: 1,
    translateX: 0,
    translateY: frame.pose.offsetY * 100,
    scaleX: frame.pose.scale,
    scaleY: frame.pose.scale,
    rotate: 0,
    rotateX: 0,
    rotateY: 0,
    perspective: 0,
    skewX: 0,
    skewY: 0,
    blur: 0,
    letterSpacing: 0,
    progress: frame.phase === 'hold' ? 1 : frame.phase === 'hidden' ? 0 : 0.5,
    motionProgress: frame.phase === 'hold' ? 1 : frame.phase === 'hidden' ? 0 : 0.5,
    phase: frame.phase === 'hidden' ? 'before' : frame.phase === 'hold' ? 'after' : 'running',
  }
}
