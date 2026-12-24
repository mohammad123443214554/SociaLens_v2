import {
  normalizeTextAnimationSettings,
  sampleTextAnimation,
  type TextAnimationDefinition,
  type TextAnimationSample,
  type TextAnimationSettings,
} from './animation-engine.ts'

// The first Canva-inspired element preset: a centered close-up that smoothly
// zooms out to the element's original bounds. The legacy id is retained so
// projects that already selected the earlier experimental preset migrate safely.
export const STUDIO_ELEMENT_ZOOM: TextAnimationDefinition = {
  id: 'shake-zoom',
  name: 'Zoom',
  description: 'Sweeps upward from a close-up while zooming out to the full element.',
  category: 'Popular',
  mode: 'loop',
  defaultDurationMs: 1000,
  defaultEasing: 'linear',
  compositing: 'replace',
  keyframes: [
    { at: 0, scaleX: 2.56, scaleY: 2.56, translateY: -420 },
    { at: 0.1, scaleX: 2.40, scaleY: 2.40, translateY: -300 },
    { at: 0.2, scaleX: 2.16, scaleY: 2.16, translateY: -180 },
    { at: 0.3, scaleX: 1.72, scaleY: 1.72, translateY: 110 },
    { at: 0.4, scaleX: 1.54, scaleY: 1.54, translateY: 210 },
    { at: 0.5, scaleX: 1.30, scaleY: 1.30, translateY: 140 },
    { at: 0.6, scaleX: 1.16, scaleY: 1.16, translateY: 20 },
    { at: 0.7, scaleX: 1.09, scaleY: 1.09, translateY: 8 },
    { at: 0.85, scaleX: 1.03, scaleY: 1.03, translateY: 0 },
    { at: 1, scaleX: 1, scaleY: 1, translateY: 0 },
  ],
}

export const STUDIO_ELEMENT_ZOOM_DEFAULTS = normalizeTextAnimationSettings({
  animationId: STUDIO_ELEMENT_ZOOM.id,
  durationMs: STUDIO_ELEMENT_ZOOM.defaultDurationMs,
  delayMs: 0,
  repeatCount: 1,
  direction: 'normal',
  easing: STUDIO_ELEMENT_ZOOM.defaultEasing,
  speed: 1,
  intensity: 1,
  enabled: true,
})

function reverseDirection(direction: TextAnimationSettings['direction']): TextAnimationSettings['direction'] {
  switch (direction) {
    case 'reverse': return 'normal'
    case 'alternate': return 'alternate-reverse'
    case 'alternate-reverse': return 'alternate'
    default: return 'reverse'
  }
}

export function sampleStudioElementAnimation(input: {
  settings?: Partial<TextAnimationSettings> | null
  animateAtEnd?: boolean
  /** Previewing the entrance explicitly must not accidentally sample the exit. */
  entranceOnly?: boolean
  timelineTimeSeconds: number
  layerStartSeconds: number
  layerDurationSeconds: number
}): TextAnimationSample | null {
  const normalized = normalizeTextAnimationSettings(input.settings)
  if (!normalized.enabled || normalized.animationId !== STUDIO_ELEMENT_ZOOM.id) return null

  const layerStart = Math.max(0, Number.isFinite(input.layerStartSeconds) ? input.layerStartSeconds : 0)
  const layerDuration = Math.max(0, Number.isFinite(input.layerDurationSeconds) ? input.layerDurationSeconds : 0)
  const repeatCount = normalized.repeatCount === 0 ? 1 : Math.max(1, normalized.repeatCount || 1)

  // When both edges are animated, reserve half the element's timeline for each
  // edge. Short elements therefore finish both motions instead of cutting the
  // entrance and exit off halfway through.
  const maxCycleSeconds = input.animateAtEnd && layerDuration > 0
    ? layerDuration / (2 * repeatCount)
    : Number.POSITIVE_INFINITY
  const durationMs = input.animateAtEnd
    ? Math.max(50, Math.min(normalized.durationMs || STUDIO_ELEMENT_ZOOM.defaultDurationMs, maxCycleSeconds * 1000 * (normalized.speed || 1)))
    : normalized.durationMs || STUDIO_ELEMENT_ZOOM.defaultDurationMs
  const settings = { ...normalized, durationMs, animationId: STUDIO_ELEMENT_ZOOM.id, enabled: true }

  if (input.animateAtEnd && !input.entranceOnly && layerDuration > 0) {
    const cycleSeconds = durationMs / 1000 / Math.max(0.1, normalized.speed || 1)
    const exitDuration = cycleSeconds * repeatCount
    const layerEnd = layerStart + layerDuration
    const exitWindowStart = Math.max(layerStart, layerEnd - exitDuration)

    if (input.timelineTimeSeconds >= exitWindowStart) {
      return sampleTextAnimation({
        definition: { ...STUDIO_ELEMENT_ZOOM, mode: 'exit' },
        settings: {
          ...settings,
          // End motion is the exact reverse of the entrance and must settle on
          // the element's final timeline frame, so its exit delay is always zero.
          direction: reverseDirection(normalized.direction),
          delayMs: 0,
          repeatCount,
        },
        timelineTimeSeconds: input.timelineTimeSeconds,
        layerStartSeconds: layerStart,
        layerDurationSeconds: layerDuration,
      })
    }
  }

  return sampleTextAnimation({
    definition: STUDIO_ELEMENT_ZOOM,
    settings,
    timelineTimeSeconds: input.timelineTimeSeconds,
    layerStartSeconds: layerStart,
    layerDurationSeconds: layerDuration,
  })
}
