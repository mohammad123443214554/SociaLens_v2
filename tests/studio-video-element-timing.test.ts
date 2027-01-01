import test from 'node:test'
import assert from 'node:assert/strict'
import {
  getStudioVideoSourceTime,
  getStudioVideoTimelineDelta,
  getStudioVideoTimelineDuration,
  normalizeStudioVideoPlaybackRate,
} from '../lib/studio/video-element-timing.ts'

test('defaults missing and invalid speed values to normal playback', () => {
  assert.equal(normalizeStudioVideoPlaybackRate(undefined), 1)
  assert.equal(normalizeStudioVideoPlaybackRate(Number.NaN), 1)
  assert.equal(normalizeStudioVideoPlaybackRate(Number.POSITIVE_INFINITY), 1)
})

test('clamps supported playback speed and keeps hundredth precision', () => {
  assert.equal(normalizeStudioVideoPlaybackRate(0.1), 0.25)
  assert.equal(normalizeStudioVideoPlaybackRate(3), 2)
  assert.equal(normalizeStudioVideoPlaybackRate(1.257), 1.26)
})

test('calculates timeline duration from the trimmed source duration and speed', () => {
  assert.equal(getStudioVideoTimelineDuration(2, 10, 2), 4)
  assert.equal(getStudioVideoTimelineDuration(2, 10, 0.5), 16)
  assert.equal(getStudioVideoTimelineDuration(2, 10), 8)
})

test('maps timeline elapsed time to source time at the selected playback rate', () => {
  assert.equal(getStudioVideoSourceTime(3, 9, 2, 1.5), 6)
  assert.equal(getStudioVideoSourceTime(3, 9, 0.5, 4), 5)
  assert.equal(getStudioVideoSourceTime(3, 9, 2, 99), 9)
})

test('never maps before trim-in or beyond trim-out', () => {
  assert.equal(getStudioVideoSourceTime(3, 9, 1.5, -3), 3)
  assert.equal(getStudioVideoSourceTime(3, 9, 1.5, 99), 9)
})

test('converts source trim changes to project-time shifts consistently', () => {
  assert.equal(getStudioVideoTimelineDelta(2, 2), 1)
  assert.equal(getStudioVideoTimelineDelta(2, 0.5), 4)
})
