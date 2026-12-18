import test from 'node:test'
import { getObjectEraserBrushRegionKey, getObjectEraserTargetCacheKey, brushStrokeIntersectsDetectionBox, brushStrokeIntersectsPolygons, scoreBrushStrokeAgainstPolygons, scaleObjectEraserPolygons, scoreBrushStrokeAgainstDetectionBox, getObjectEraserTargetsUnderBrush, getObjectEraserMaskPadding } from '../lib/studio/object-eraser-selection.ts'
import assert from 'node:assert/strict'
import {
  detectObjectEraserImageType,
  OBJECT_ERASER_DEFAULT_PROMPTS,
  normalizeRoboflowDetections,
  normalizeRoboflowSegmentations,
  getRoboflowRequestError,
  RoboflowRequestError,
  prepareObjectEraserImage,
} from '../lib/studio/object-eraser.ts'
import { BRIA_ERASE_PATH, BRIA_IMAGE_API_BASE_URL, getBriaImageUrl, mapBriaEraseError } from '../lib/studio/bria-erase.ts'
import { BRIA_BACKGROUND_MODEL, BRIA_BACKGROUND_REMOVE_PATH, BRIA_STATUS_PATH, getBriaBackgroundResultUrl, getBriaJobError, getBriaJobStatus, getBriaRequestId, mapBriaBackgroundError } from '../lib/studio/bria-background-eraser.ts'
import { BRIA_AI_EDIT_BASE_URL, BRIA_AI_EDIT_PATH, BRIA_AI_EDIT_STATUS_PATH, getBriaAiEditJobError, getBriaAiEditRequestId, getBriaAiEditResultUrl, getBriaAiEditStatus, mapBriaAiEditError, readBriaAiEditPngDimensions } from '../lib/studio/bria-ai-edit.ts'


test('scales normalized SAM2 masks into the original image pixel space', () => {
  const result = scaleObjectEraserPolygons(
    [[[0.1, 0.2], [0.9, 0.2], [0.9, 0.8], [0.1, 0.8]]],
    4000,
    3000,
    1000,
    750,
  )
  assert.deepEqual(result[0], [[400, 600], [3600, 600], [3600, 2400], [400, 2400]])
})

test('rescales SAM2 pixel masks when inference dimensions differ from the editor image', () => {
  const result = scaleObjectEraserPolygons(
    [[[100, 80], [900, 80], [900, 670], [100, 670]]],
    4000,
    3000,
    1000,
    750,
  )
  assert.deepEqual(result[0], [[400, 320], [3600, 320], [3600, 2680], [400, 2680]])
})

test('includes common plant containers in Object Eraser detection prompts', () => {
  assert.ok(OBJECT_ERASER_DEFAULT_PROMPTS.includes('pot'))
  assert.ok(OBJECT_ERASER_DEFAULT_PROMPTS.includes('flower pot'))
  assert.ok(OBJECT_ERASER_DEFAULT_PROMPTS.includes('planter'))
})


test('adds a bounded object-relative margin to erase masks', () => {
  assert.equal(getObjectEraserMaskPadding([[[10, 10], [60, 10], [60, 70], [10, 70]]]), 4)
  assert.equal(getObjectEraserMaskPadding([[[10, 10], [300, 10], [300, 310], [10, 310]]]), 16)
  assert.equal(getObjectEraserMaskPadding([[[10, 10], [12, 10]]]), 0)
})

test('detects supported image signatures instead of trusting the filename', () => {
  assert.equal(detectObjectEraserImageType(new Uint8Array([255, 216, 255, 0])), 'image/jpeg')
  assert.equal(detectObjectEraserImageType(new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])), 'image/png')
  assert.equal(detectObjectEraserImageType(new Uint8Array([82, 73, 70, 70, 0, 0, 0, 0, 87, 69, 66, 80])), 'image/webp')
  assert.equal(detectObjectEraserImageType(new Uint8Array([1, 2, 3, 4])), null)
})

test('normalizes Grounding DINO center boxes into bounded top-left rectangles', () => {
  const detections = normalizeRoboflowDetections({
    predictions: [
      { x: 50, y: 40, width: 40, height: 20, confidence: 0.9, class: 'cup' },
      { x: 0, y: 10, width: 20, height: 20, confidence: 0.8, class: 'pen' },
      { x: 10, y: 10, width: 0, height: 20, confidence: 0.7, class: 'invalid' },
    ],
  }, 100, 80)
  assert.equal(detections.length, 2)
  assert.deepEqual(detections[0], { id: '1', label: 'cup', confidence: 0.9, x: 30, y: 30, width: 40, height: 20 })
  assert.deepEqual(detections[1], { id: '2', label: 'pen', confidence: 0.8, x: 0, y: 0, width: 10, height: 20 })
})

test('normalizes one polygon mask for each matching detection', () => {
  const detections = [{ id: '1', label: 'cup', confidence: 0.95, x: 10, y: 10, width: 20, height: 20 }]
  const result = normalizeRoboflowSegmentations({
    predictions: [{ confidence: 0.91, masks: [[[11, 12], [28, 12], [28, 29], [11, 29]]] }],
  }, detections)
  assert.equal(result.length, 1)
  assert.equal(result[0].id, '1')
  assert.equal(result[0].confidence, 0.91)
  assert.deepEqual(result[0].polygons[0], [[11, 12], [28, 12], [28, 29], [11, 29]])
})

test('normalizes wrapped SAM2 polygon points returned as coordinate objects', () => {
  const detections = [
    { id: '1', label: 'cup', confidence: 0.95, x: 10, y: 10, width: 20, height: 20 },
    { id: '2', label: 'pen', confidence: 0.9, x: 40, y: 10, width: 20, height: 20 },
  ]
  const result = normalizeRoboflowSegmentations({
    predictions: [{
      masks: [
        { polygons: [[{ x: 11, y: 12 }, { x: 28, y: 12 }, { x: 28, y: 29 }]] },
        { mask: [[[41, 12], [58, 12], [58, 29]]] },
      ],
    }],
  }, detections)
  assert.equal(result.length, 2)
  assert.deepEqual(result[0].polygons[0], [[11, 12], [28, 12], [28, 29]])
  assert.deepEqual(result[1].polygons[0], [[41, 12], [58, 12], [58, 29]])
})

test('does not misread binary raster mask rows as polygon vertices', () => {
  const detections = [{ id: '1', label: 'mug', confidence: 0.9, x: 10, y: 10, width: 20, height: 20 }]
  assert.throws(() => normalizeRoboflowSegmentations({
    predictions: [{ masks: [[0, 0, 0, 1, 1], [0, 1, 1, 1, 0], [0, 0, 1, 0, 0]] }],
  }, detections), /unsupported format|polygon/i)
})

test('rejects missing or mismatched SAM2 masks instead of fabricating cutouts', () => {
  const detections = [{ id: '1', label: 'cup', confidence: 0.95, x: 10, y: 10, width: 20, height: 20 }]
  assert.throws(
    () => normalizeRoboflowSegmentations({ predictions: [] }, detections),
    (error: unknown) => error instanceof RoboflowRequestError && /no masks for the detected objects/.test(error.message),
  )
})

test('maps provider quota and authentication failures to stable error codes', () => {
  assert.equal(getRoboflowRequestError(429).code, 'quota_exceeded')
  assert.equal(getRoboflowRequestError(401).code, 'unauthorized')
  assert.equal(getRoboflowRequestError(503).retryable, true)
})

test('prepares a valid PNG file and rejects mismatched MIME types', async () => {
  const bytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0])
  const file = new File([bytes], 'test.png', { type: 'image/png' })
  const prepared = await prepareObjectEraserImage(file)
  assert.equal(prepared.mimeType, 'image/png')
  assert.equal(prepared.size, bytes.length)
  assert.equal(prepared.base64, 'iVBORw0KGgoA')
  const mismatched = new File([bytes], 'test.jpg', { type: 'image/jpeg' })
  await assert.rejects(() => prepareObjectEraserImage(mismatched), /does not match/)
})


test('Object Eraser is configured for Bria mask-guided erase, not Stability or Comfy', () => {
  assert.equal(BRIA_IMAGE_API_BASE_URL, 'https://engine.prod.bria-api.com')
  assert.equal(BRIA_ERASE_PATH, '/v2/image/edit/erase')
})

test('Bria erase errors map authentication, quota, invalid masks and retryable failures', () => {
  assert.equal(mapBriaEraseError(401).code, 'unauthorized')
  assert.equal(mapBriaEraseError(402).code, 'quota_exceeded')
  assert.equal(mapBriaEraseError(429).retryable, true)
  assert.equal(mapBriaEraseError(422).code, 'invalid_request')
  assert.equal(mapBriaEraseError(503).retryable, true)
})

test('accepts only secure Bria result image URLs from the API response', () => {
  assert.equal(getBriaImageUrl({ result: { image_url: 'https://cdn.example.com/result.png' } }), 'https://cdn.example.com/result.png')
  assert.equal(getBriaImageUrl({ result: { image_url: 'http://cdn.example.com/result.png' } }), null)
  assert.equal(getBriaImageUrl({ result: { image_url: 'https://user:pass@cdn.example.com/result.png' } }), null)
  assert.equal(getBriaImageUrl({ result: { image_url: 'https://localhost/result.png' } }), null)
  assert.equal(getBriaImageUrl({ result: {} }), null)
})

test('Edit with AI uses Bria Fibo 2 and the documented asynchronous edit endpoint', () => {
  assert.equal(BRIA_AI_EDIT_BASE_URL, 'https://engine.prod.bria-api.com')
  assert.equal(BRIA_AI_EDIT_PATH, '/v2/image/edit')
  assert.equal(BRIA_AI_EDIT_STATUS_PATH, '/v2/status')
})

test('maps Bria AI Edit authentication, quota, invalid input and retry failures', () => {
  assert.equal(mapBriaAiEditError(401).code, 'unauthorized')
  assert.equal(mapBriaAiEditError(403).code, 'forbidden')
  assert.equal(mapBriaAiEditError(402).code, 'quota_exceeded')
  assert.equal(mapBriaAiEditError(429).retryable, true)
  assert.equal(mapBriaAiEditError(422).code, 'invalid_request')
  assert.equal(mapBriaAiEditError(503).retryable, true)
})

test('parses Bria AI Edit asynchronous job responses and rejects unsafe result URLs', () => {
  assert.equal(getBriaAiEditRequestId({ request_id: '9d4a1a2f5c7e4b6f8a0c2d3e4f5a6b7c' }), '9d4a1a2f5c7e4b6f8a0c2d3e4f5a6b7c')
  assert.equal(getBriaAiEditRequestId({ request_id: 'not valid!' }), null)
  assert.equal(getBriaAiEditStatus({ status: 'IN_PROGRESS' }), 'IN_PROGRESS')
  assert.equal(getBriaAiEditStatus({ status: 'COMPLETED' }), 'COMPLETED')
  assert.equal(getBriaAiEditStatus({ status: 'ERROR' }), 'ERROR')
  assert.equal(getBriaAiEditStatus({ status: 'UNKNOWN' }), 'UNKNOWN')
  assert.equal(getBriaAiEditStatus({ status: 'pending' }), null)
  assert.equal(getBriaAiEditResultUrl({ result: { image_url: 'https://cdn.example.com/edited.png' } }), 'https://cdn.example.com/edited.png')
  assert.equal(getBriaAiEditResultUrl({ result: { image_url: 'http://cdn.example.com/edited.png' } }), null)
  assert.equal(getBriaAiEditResultUrl({ result: { image_url: 'https://user:pass@cdn.example.com/edited.png' } }), null)
  assert.equal(getBriaAiEditResultUrl({ result: { image_url: 'https://localhost/edited.png' } }), null)
  assert.equal(getBriaAiEditJobError({ error: { details: 'Image failed processing' } }), 'Image failed processing')
  assert.equal(getBriaAiEditJobError({ error: {} }), null)
})

test('reads PNG dimensions only from a valid PNG IHDR header', () => {
  const png = new Uint8Array(24)
  png.set([137, 80, 78, 71, 13, 10, 26, 10], 0)
  png.set([73, 72, 68, 82], 12)
  new DataView(png.buffer).setUint32(16, 1920)
  new DataView(png.buffer).setUint32(20, 1080)
  assert.deepEqual(readBriaAiEditPngDimensions(png), { width: 1920, height: 1080 })
  assert.equal(readBriaAiEditPngDimensions(new Uint8Array([1, 2, 3])), null)
})

test('Background Eraser uses Bria RMBG 3.0 and the documented asynchronous status endpoint', () => {
  assert.equal(BRIA_BACKGROUND_REMOVE_PATH, '/v2/image/edit/remove_background')
  assert.equal(BRIA_BACKGROUND_MODEL, 'RMBG3')
  assert.equal(BRIA_STATUS_PATH, '/v2/status')
})

test('maps Bria Background Eraser authentication, quota and image errors', () => {
  assert.equal(mapBriaBackgroundError(401).code, 'unauthorized')
  assert.equal(mapBriaBackgroundError(403).code, 'forbidden')
  assert.equal(mapBriaBackgroundError(402).code, 'quota_exceeded')
  assert.equal(mapBriaBackgroundError(429).retryable, true)
  assert.equal(mapBriaBackgroundError(415).code, 'unsupported_image')
  assert.equal(mapBriaBackgroundError(422).code, 'invalid_request')
  assert.equal(mapBriaBackgroundError(503).retryable, true)
})

test('parses Bria asynchronous job responses safely', () => {
  assert.equal(getBriaRequestId({ request_id: '9d4a1a2f5c7e4b6f8a0c2d3e4f5a6b7c' }), '9d4a1a2f5c7e4b6f8a0c2d3e4f5a6b7c')
  assert.equal(getBriaRequestId({ request_id: 'not valid!' }), null)
  assert.equal(getBriaJobStatus({ status: 'IN_PROGRESS' }), 'IN_PROGRESS')
  assert.equal(getBriaJobStatus({ status: 'COMPLETED' }), 'COMPLETED')
  assert.equal(getBriaJobStatus({ status: 'ERROR' }), 'ERROR')
  assert.equal(getBriaJobStatus({ status: 'UNKNOWN' }), 'UNKNOWN')
  assert.equal(getBriaJobStatus({ status: 'pending' }), null)
  assert.equal(getBriaBackgroundResultUrl({ result: { image_url: 'https://cdn.example.com/cutout.png' } }), 'https://cdn.example.com/cutout.png')
  assert.equal(getBriaBackgroundResultUrl({ result: { image_url: 'http://cdn.example.com/cutout.png' } }), null)
  assert.equal(getBriaJobError({ error: { details: 'Image failed processing' } }), 'Image failed processing')
  assert.equal(getBriaJobError({ error: {} }), null)
})


test('object eraser detects a brush segment crossing an object when endpoints are outside', () => {
  const object = [[[40, 40], [60, 40], [60, 60], [40, 60]]]
  assert.equal(brushStrokeIntersectsPolygons([[0, 50], [100, 50]], object, 0), true)
})

test('object eraser rejects a brush stroke over empty background', () => {
  const object = [[[40, 40], [60, 40], [60, 60], [40, 60]]]
  assert.equal(brushStrokeIntersectsPolygons([[0, 0], [20, 20]], object, 3), false)
  assert.equal(brushStrokeIntersectsDetectionBox([[0, 0], [20, 20]], { x: 40, y: 40, width: 20, height: 20 }, 3), false)
})

test('object eraser accounts for the circular brush radius near an object edge', () => {
  const object = [[[40, 40], [60, 40], [60, 60], [40, 60]]]
  assert.equal(brushStrokeIntersectsPolygons([[0, 37], [100, 37]], object, 4), true)
})



test('object eraser keeps every object covered by one highlighted brush area', () => {
  const flower = { id: 'flower', polygons: [[[30, 20], [55, 20], [55, 45], [30, 45]]] }
  const pot = { id: 'pot', polygons: [[[25, 42], [65, 42], [65, 85], [25, 85]]] }
  const nearby = { id: 'nearby', polygons: [[[110, 20], [140, 20], [140, 60], [110, 60]]] }
  const selected = getObjectEraserTargetsUnderBrush(
    [[35, 30], [50, 55]],
    [flower, pot, nearby],
    4,
  )
  assert.deepEqual(selected.map(item => item.id), ['flower', 'pot'])
  assert.equal(selected.flatMap(item => item.polygons).length, 2)
})

test('object eraser prioritizes the detection box directly covered by the brush', () => {
  const stroke = [[25, 40], [35, 40]]
  const selected = { x: 20, y: 20, width: 30, height: 40 }
  const nearby = { x: 60, y: 20, width: 30, height: 40 }
  assert.ok(scoreBrushStrokeAgainstDetectionBox(stroke, selected, 3) > 0.9)
  assert.equal(scoreBrushStrokeAgainstDetectionBox(stroke, nearby, 3), 0)
})

test('object eraser chooses the segmented object most directly covered by the brush', () => {
  const paintedObject = [[[20, 20], [42, 20], [42, 48], [20, 48]]]
  const nearbyObject = [[[58, 20], [82, 20], [82, 48], [58, 48]]]
  const brush = [[24, 32], [38, 32]]
  assert.ok(scoreBrushStrokeAgainstPolygons(brush, paintedObject, 3) > 0.9)
  assert.equal(scoreBrushStrokeAgainstPolygons(brush, nearbyObject, 3), 0)
  assert.ok(scoreBrushStrokeAgainstPolygons([[21, 21]], paintedObject, 2) > 0)
})

test('object eraser cache key is stable for small segmentation boundary changes', () => {
  const first = getObjectEraserTargetCacheKey('project/image.png', 'Cup', [[[20, 20], [80, 20], [80, 80], [20, 80]]], 100, 100)
  const second = getObjectEraserTargetCacheKey('project/image.png', 'cup', [[[20.2, 20.1], [80.2, 20.1], [80.2, 80.2], [20.2, 80.2]]], 100, 100)
  const differentObject = getObjectEraserTargetCacheKey('project/image.png', 'cup', [[[50, 20], [90, 20], [90, 60], [50, 60]]], 100, 100)
  assert.equal(first, second)
  assert.notEqual(first, differentObject)
})


test('object eraser cache separates different brush regions on the same object', () => {
  const object = [[[20, 20], [80, 20], [80, 80], [20, 80]]]
  const firstStroke = [[35, 35], [45, 45]]
  const sameAreaStroke = [[35.2, 35.1], [45.1, 45.2]]
  const differentAreaStroke = [[65, 65], [75, 75]]
  const first = getObjectEraserTargetCacheKey('project/image.png', 'cup', object, 100, 100, firstStroke, 8)
  const same = getObjectEraserTargetCacheKey('project/image.png', 'cup', object, 100, 100, sameAreaStroke, 8)
  const different = getObjectEraserTargetCacheKey('project/image.png', 'cup', object, 100, 100, differentAreaStroke, 8)
  assert.equal(first, same)
  assert.notEqual(first, different)
  assert.notEqual(getObjectEraserBrushRegionKey(firstStroke, 8, 100, 100), getObjectEraserBrushRegionKey(differentAreaStroke, 8, 100, 100))
})
