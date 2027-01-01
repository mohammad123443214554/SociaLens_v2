export const STUDIO_VIDEO_SPEED_MIN = 0.25
export const STUDIO_VIDEO_SPEED_MAX = 2

/** Keeps persisted video speeds finite and inside the editor's supported range. */
export function normalizeStudioVideoPlaybackRate(value: number | undefined): number {
  if (value === undefined || !Number.isFinite(value)) return 1
  return Math.round(Math.max(STUDIO_VIDEO_SPEED_MIN, Math.min(STUDIO_VIDEO_SPEED_MAX, value)) * 100) / 100
}

/** Timeline duration differs from source duration when a video is sped up or slowed down. */
export function getStudioVideoTimelineDuration(
  trimStart: number,
  trimEnd: number,
  playbackRate = 1,
): number {
  const start = Number.isFinite(trimStart) ? Math.max(0, trimStart) : 0
  const end = Number.isFinite(trimEnd) ? Math.max(start, trimEnd) : start
  return (end - start) / normalizeStudioVideoPlaybackRate(playbackRate)
}

/** Maps project-timeline elapsed seconds back to a source-video time. */
export function getStudioVideoSourceTime(
  trimStart: number,
  trimEnd: number,
  playbackRate: number | undefined,
  timelineElapsedSeconds: number,
): number {
  const start = Number.isFinite(trimStart) ? Math.max(0, trimStart) : 0
  const end = Number.isFinite(trimEnd) ? Math.max(start, trimEnd) : start
  const elapsed = Number.isFinite(timelineElapsedSeconds) ? Math.max(0, timelineElapsedSeconds) : 0
  return Math.min(end, start + elapsed * normalizeStudioVideoPlaybackRate(playbackRate))
}

/** Converts a source-range change into the corresponding project-timeline shift. */
export function getStudioVideoTimelineDelta(
  sourceSeconds: number,
  playbackRate: number | undefined,
): number {
  const delta = Number.isFinite(sourceSeconds) ? sourceSeconds : 0
  return delta / normalizeStudioVideoPlaybackRate(playbackRate)
}
