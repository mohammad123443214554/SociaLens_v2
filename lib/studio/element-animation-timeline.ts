import type { TextAnimationSettings } from './animation-engine.ts'

export type ElementAnimationTrack = {
  id: string
  animationId: string
  /** Start offset in seconds from the visible start of its element layer. */
  startSeconds: number
  /** Total strip length. A long strip repeats its source animation back-to-back. */
  durationSeconds: number
  /** Duration of one authored cycle, before repeating to fill the strip. */
  cycleDurationMs: number
  intensity?: number
  bpm?: number
}

const finite = (value: unknown, fallback: number) =>
  typeof value === 'number' && Number.isFinite(value) ? value : fallback

export function normalizeElementAnimationTracks(
  value: unknown,
  elementDurationSeconds: number,
): ElementAnimationTrack[] {
  if (!Array.isArray(value)) return []
  const limit = Math.max(0.1, finite(elementDurationSeconds, 0.1))
  return value.flatMap((entry, index) => {
    if (!entry || typeof entry !== 'object') return []
    const item = entry as Partial<ElementAnimationTrack>
    if (typeof item.animationId !== 'string' || !item.animationId.trim()) return []
    const cycleDurationMs = Math.min(60000, Math.max(50, finite(item.cycleDurationMs, 900)))
    const startSeconds = Math.min(limit - 0.1, Math.max(0, finite(item.startSeconds, 0)))
    const durationSeconds = Math.min(limit - startSeconds, Math.max(0.1, finite(item.durationSeconds, cycleDurationMs / 1000)))
    return [{
      id: typeof item.id === 'string' && item.id ? item.id : 'element-animation-' + index,
      animationId: item.animationId.trim(),
      startSeconds,
      durationSeconds,
      cycleDurationMs,
      intensity: Math.min(2, Math.max(0, finite(item.intensity, 1))),
      ...(typeof item.bpm === 'number' && Number.isFinite(item.bpm) ? { bpm: Math.min(240, Math.max(60, item.bpm)) } : {}),
    }]
  })
}

export function getActiveElementAnimationTrack(
  tracks: readonly ElementAnimationTrack[],
  elapsedSeconds: number,
): ElementAnimationTrack | null {
  if (!Number.isFinite(elapsedSeconds)) return null
  // Later-starting tracks take precedence if the user deliberately overlaps them.
  let active: ElementAnimationTrack | null = null
  for (const track of tracks) {
    if (elapsedSeconds >= track.startSeconds && elapsedSeconds < track.startSeconds + track.durationSeconds) {
      if (!active || track.startSeconds >= active.startSeconds) active = track
    }
  }
  return active
}

export function getElementAnimationCycle(
  track: ElementAnimationTrack,
  elapsedSeconds: number,
) {
  const cycleSeconds = Math.max(0.05, track.cycleDurationMs / 1000)
  const elapsedInTrack = Math.max(0, elapsedSeconds - track.startSeconds)
  const cycleIndex = Math.floor(elapsedInTrack / cycleSeconds)
  return {
    cycleSeconds,
    cycleIndex,
    cycleStartOffsetSeconds: track.startSeconds + cycleIndex * cycleSeconds,
    cycleTimeSeconds: Number((elapsedInTrack - cycleIndex * cycleSeconds).toFixed(9)),
    isActive: elapsedSeconds >= track.startSeconds && elapsedSeconds < track.startSeconds + track.durationSeconds,
  }
}

export function getElementAnimationTrackSettings(track: ElementAnimationTrack): Partial<TextAnimationSettings> {
  return {
    animationId: track.animationId,
    durationMs: track.cycleDurationMs,
    delayMs: 0,
    repeatCount: 1,
    direction: 'normal',
    easing: 'linear',
    speed: 1,
    intensity: track.intensity ?? 1,
    ...(track.bpm !== undefined ? { bpm: track.bpm } : {}),
    enabled: true,
  }
}
