import test from 'node:test'
import assert from 'node:assert/strict'
import { getActiveElementAnimationTrack, getElementAnimationCycle, getElementAnimationTrackSettings, normalizeElementAnimationTracks } from '../lib/studio/element-animation-timeline.ts'

test('normalizes persisted tracks and clamps them to the element duration', () => {
  const tracks = normalizeElementAnimationTracks([
    { id: 'a', animationId: 'beat-impact', startSeconds: -1, durationSeconds: 4, cycleDurationMs: 900, intensity: 4 },
    { id: 'bad', animationId: '', startSeconds: 0, durationSeconds: 1, cycleDurationMs: 900 },
  ], 3)
  assert.equal(tracks.length, 1)
  assert.equal(tracks[0].startSeconds, 0)
  assert.equal(tracks[0].durationSeconds, 3)
  assert.equal(tracks[0].intensity, 2)
})

test('selects the active animation strip at its exact timeline position', () => {
  const tracks = normalizeElementAnimationTracks([
    { id: 'first', animationId: 'beat-impact', startSeconds: 0.5, durationSeconds: 1, cycleDurationMs: 500 },
    { id: 'second', animationId: 'pop-spring', startSeconds: 1.5, durationSeconds: 1, cycleDurationMs: 500 },
  ], 4)
  assert.equal(getActiveElementAnimationTrack(tracks, 0.49), null)
  assert.equal(getActiveElementAnimationTrack(tracks, 0.5)?.id, 'first')
  assert.equal(getActiveElementAnimationTrack(tracks, 1.5)?.id, 'second')
  assert.equal(getActiveElementAnimationTrack(tracks, 2.5), null)
})

test('long animation strips repeat the source cycle back-to-back', () => {
  const track = normalizeElementAnimationTracks([
    { id: 'loop', animationId: 'beat-impact', startSeconds: 1, durationSeconds: 3.2, cycleDurationMs: 800 },
  ], 5)[0]
  const first = getElementAnimationCycle(track, 1.3)
  const second = getElementAnimationCycle(track, 2.1)
  const lastPartial = getElementAnimationCycle(track, 4.15)
  assert.equal(first.cycleIndex, 0)
  assert.equal(second.cycleIndex, 1)
  assert.ok(Math.abs(second.cycleTimeSeconds - 0.3) < 1e-9)
  assert.equal(lastPartial.cycleIndex, 3)
  assert.equal(lastPartial.isActive, true)
  assert.equal(getElementAnimationCycle(track, 4.2).isActive, false)
})

test('cycle settings preserve each strip identity and cycle duration', () => {
  const track = normalizeElementAnimationTracks([
    { id: 'tempo', animationId: 'beat-impact', startSeconds: 0, durationSeconds: 2, cycleDurationMs: 700, intensity: 1.5, bpm: 140 },
  ], 2)[0]
  assert.deepEqual(getElementAnimationTrackSettings(track), {
    animationId: 'beat-impact', durationMs: 700, delayMs: 0, repeatCount: 1, direction: 'normal',
    easing: 'linear', speed: 1, intensity: 1.5, bpm: 140, enabled: true,
  })
})
