import test from 'node:test'
import assert from 'node:assert/strict'
import { getElementCropBounds, getElementCropInsets, getElementSourceCrop } from '../lib/studio/element-crop.ts'

test('normalizes crop insets and preserves at least five percent of each axis', () => {
  const crop = getElementCropInsets({ cropLeft: 0.7, cropRight: 0.7, cropTop: -0.1, cropBottom: 0.35 })
  assert.equal(crop.left, 0.7)
  assert.ok(Math.abs(crop.right - 0.25) < 1e-9)
  assert.equal(crop.top, 0)
  assert.equal(crop.bottom, 0.35)
})

test('maps crop insets to source pixels for image or video sources', () => {
  const crop = getElementSourceCrop(1920, 1080, {
    cropLeft: 0.1, cropRight: 0.2, cropTop: 0.05, cropBottom: 0.15,
  })
  assert.ok(Math.abs(crop.x - 192) < 1e-9)
  assert.ok(Math.abs(crop.y - 54) < 1e-9)
  assert.ok(Math.abs(crop.width - 1344) < 1e-9)
  assert.ok(Math.abs(crop.height - 864) < 1e-9)
})

test('computes the visible element bounds in canvas units', () => {
  assert.deepEqual(getElementCropBounds(
    { x: 100, y: 50, width: 400, height: 200 },
    { cropLeft: 0.1, cropRight: 0.2, cropTop: 0.25, cropBottom: 0.05 },
  ), { x: 140, y: 100, width: 280, height: 140 })
})
