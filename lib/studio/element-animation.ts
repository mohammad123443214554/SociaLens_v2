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
} from './zoom-swing-animation.ts'
import { WHIP_DEFAULTS, sampleWhipSlide, type WhipSample } from './whip-slide-animation.ts'

import { lastStudioFrameBeforeEnd, quantizeStudioTime } from './frame-clock.ts'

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

/** A separate element animation; the legacy Zoom Swing id is preserved. */
export const STUDIO_ELEMENT_WHIP: TextAnimationDefinition = {
  id: 'whip-slide',
  name: 'Whip Slide',
  description: 'A fast horizontal whip with mirrored image slices and directional smear.',
  category: 'Popular',
  mode: 'loop',
  defaultDurationMs: 500,
  defaultEasing: 'linear',
  compositing: 'replace',
  keyframes: [{ at: 0 }, { at: 1 }],
}

export const STUDIO_ELEMENT_WHIP_DEFAULTS = normalizeTextAnimationSettings({
  animationId: STUDIO_ELEMENT_WHIP.id,
  durationMs: STUDIO_ELEMENT_WHIP.defaultDurationMs,
  delayMs: 0,
  repeatCount: 1,
  direction: 'normal',
  easing: 'linear',
  speed: 1,
  intensity: 1,
  enabled: true,
})

/**
 * The element animation preview is isolated from the project playback clock.
 * When it finishes, park the project playhead on the first visible settled
 * frame instead of leaving it on Whip Slide's almost-zero-width first frame.
 */
export function getStudioElementPreviewWindow(
  settings: Partial<TextAnimationSettings> | null | undefined,
  layerStartSeconds: number,
  layerDurationSeconds: number,
): { durationMs: number; settleAtSeconds: number } {
  const normalized = normalizeTextAnimationSettings(settings)
  const layerStart = Number.isFinite(layerStartSeconds) ? Math.max(0, layerStartSeconds) : 0
  const layerDuration = Number.isFinite(layerDurationSeconds) ? Math.max(0, layerDurationSeconds) : 0
  const delaySeconds = Math.min(
    Math.max(0, (normalized.delayMs || 0) / 1000),
    Math.max(0, layerDuration - 0.05),
  )
  const remainingDuration = Math.max(0.05, layerDuration - delaySeconds)
  const speed = Math.max(0.1, normalized.speed || 1)
  const requestedCycle = Math.max(
    0.05,
    (normalized.durationMs || STUDIO_ELEMENT_WHIP.defaultDurationMs) / 1000 / speed,
  )
  const cycleDuration = Math.min(requestedCycle, remainingDuration)
  const durationMs = (delaySeconds + cycleDuration) * 1000
  const layerEnd = layerStart + layerDuration
  const previewEnd = layerStart + durationMs / 1000
  const lastVisibleFrame = lastStudioFrameBeforeEnd(layerEnd)
  const settleAtSeconds = quantizeStudioTime(
    Math.max(layerStart, Math.min(previewEnd, lastVisibleFrame)),
  )

  return { durationMs, settleAtSeconds }
}

export function sampleStudioWhipFrame(input: {
  settings?: Partial<TextAnimationSettings> | null
  animateAtEnd?: boolean
  entranceOnly?: boolean
  timelineTimeSeconds: number
  layerStartSeconds: number
  layerDurationSeconds: number
  motionBlur?: boolean
}): WhipSample | null {
  const normalized = normalizeTextAnimationSettings(input.settings)
  if (!normalized.enabled || normalized.animationId !== STUDIO_ELEMENT_WHIP.id) return null

  const layerStart = Math.max(0, Number.isFinite(input.layerStartSeconds) ? input.layerStartSeconds : 0)
  const layerDuration = Math.max(0, Number.isFinite(input.layerDurationSeconds) ? input.layerDurationSeconds : 0)
  const delay = Math.max(0, (normalized.delayMs || 0) / 1000)
  const animationStart = layerStart + Math.min(delay, Math.max(0, layerDuration - 0.05))
  const remainingDuration = Math.max(0.05, layerStart + layerDuration - animationStart)

  if (input.timelineTimeSeconds < animationStart) {
    return { visible: true, phase: 'hold', pose: { offsetX: 0, scaleX: 1, blur: 0 } }
  }

  const speed = Math.max(0.1, normalized.speed || 1)
  const duration = Math.max(0.05, (normalized.durationMs || STUDIO_ELEMENT_WHIP.defaultDurationMs) / 1000 / speed)
  return sampleWhipSlide(
    input.timelineTimeSeconds,
    { start: animationStart, duration: remainingDuration },
    {
      entranceEnabled: true,
      exitEnabled: input.animateAtEnd === true && input.entranceOnly !== true,
      entranceDuration: duration,
      exitDuration: duration,
      fps: WHIP_DEFAULTS.fps,
      motionBlur: input.motionBlur !== false,
      blurSamples: WHIP_DEFAULTS.blurSamples,
    },
  )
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
