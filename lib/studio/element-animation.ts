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
  description: 'Starts with a close-up and smoothly zooms out to the full element.',
  category: 'Popular',
  mode: 'loop',
  defaultDurationMs: 1200,
  defaultEasing: 'ease-in-out',
  compositing: 'replace',
  keyframes: [
    { at: 0, scaleX: 1.62, scaleY: 1.62 },
    { at: 0.16, scaleX: 1.62, scaleY: 1.62 },
    { at: 0.42, scaleX: 1.39, scaleY: 1.39 },
    { at: 0.72, scaleX: 1.13, scaleY: 1.13 },
    { at: 1, scaleX: 1, scaleY: 1 },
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
