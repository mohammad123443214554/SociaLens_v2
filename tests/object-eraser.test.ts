import test from 'node:test'
import { deflateSync } from 'node:zlib'
import { pngHasTransparentPixels } from '../lib/studio/png-alpha.ts'
import { getObjectEraserBrushRegionKey, getObjectEraserTargetCacheKey, brushStrokeIntersectsDetectionBox, brushStrokeIntersectsPolygons, scoreBrushStrokeAgainstPolygons, scoreBrushStrokeAgainstDetectionBox, getObjectEraserTargetsUnderBrush } from '../lib/studio/object-eraser-selection.ts'
import assert from 'node:assert/strict'
import {
  detectObjectEraserImageType,
} from '../lib/studio/object-eraser.ts'
import { BRIA_ERASE_PATH, BRIA_IMAGE_API_BASE_URL, getBriaImageUrl, mapBriaEraseError } from '../lib/studio/bria-erase.ts'
import { BRIA_BACKGROUND_MODEL, BRIA_BACKGROUND_REMOVE_PATH, BRIA_STATUS_PATH, getBriaBackgroundResultUrl, getBriaJobError, getBriaJobStatus, getBriaRequestId, mapBriaBackgroundError } from '../lib/studio/bria-background-eraser.ts'
import { BRIA_AI_EDIT_BASE_URL, BRIA_AI_EDIT_PATH, BRIA_AI_EDIT_STATUS_PATH, getBriaAiEditJobError, getBriaAiEditRequestId, getBriaAiEditResultUrl, getBriaAiEditStatus, mapBriaAiEditError, readBriaAiEditPngDimensions } from '../lib/studio/bria-ai-edit.ts'
import { BRIA_UPSCALE_EXACT_PATH, BRIA_UPSCALE_FACTOR, BRIA_UPSCALE_INPUT_SHARPNESS, BRIA_UPSCALE_MAX_OUTPUT_PIXELS } from '../lib/studio/bria-upscale-exact.ts'
import { briaMaskToAlphaPixels } from '../lib/studio/ai-blur-mask.ts'
import { applyFaceRetouchColor, applyFaceRetouchSkinBrightening } from '../lib/studio/face-retouch.ts'
import { BRIA_BACKGROUND_REPLACE_MAX_PROMPT_LENGTH, BRIA_BACKGROUND_REPLACE_MODE, BRIA_BACKGROUND_REPLACE_PATH, buildBriaBackgroundReplacePrompt } from '../lib/studio/bria-background-replace.ts'
import { createSketchCustomizedAssetName, isSketchCustomizedAssetName, createDrawingCustomizedAssetName, isDrawingCustomizedAssetName } from '../lib/studio/sketch-customize.ts'
import { buildBriaDrawingCustomizeInstruction } from '../lib/studio/drawing-customize.ts'
import { buildBriaAnimeCustomizeInstruction } from '../lib/studio/anime-customize.ts'
import { buildBriaPixelArtCustomizeInstruction } from '../lib/studio/pixel-art-customize.ts'
import { buildBriaTextArtCustomizeInstruction } from '../lib/studio/text-art-customize.ts'
import { buildBriaOneLineCustomizeInstruction } from '../lib/studio/one-line-customize.ts'
import { buildBriaRealisticCustomizeInstruction } from '../lib/studio/realistic-customize.ts'
import { buildBriaThreeDCustomizeInstruction } from '../lib/studio/three-d-customize.ts'
import { createThreeDCustomizedAssetName, isThreeDCustomizedAssetName } from '../lib/studio/sketch-customize.ts'
import { createAnimeCustomizedAssetName, isAnimeCustomizedAssetName } from '../lib/studio/sketch-customize.ts'
import { createPixelArtCustomizedAssetName, isPixelArtCustomizedAssetName } from '../lib/studio/sketch-customize.ts'
import { createTextArtCustomizedAssetName, isTextArtCustomizedAssetName } from '../lib/studio/sketch-customize.ts'
import { createOneLineCustomizedAssetName, isOneLineCustomizedAssetName } from '../lib/studio/sketch-customize.ts'
import { createRealisticCustomizedAssetName, isRealisticCustomizedAssetName } from '../lib/studio/sketch-customize.ts'



function makeRgbaPng(alpha: number) {
  const signature = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10])
  const chunk = (type: string, data: Uint8Array) => {
    const bytes = new Uint8Array(12 + data.length)
    const view = new DataView(bytes.buffer)
    view.setUint32(0, data.length)
    bytes.set([...type].map(char => char.charCodeAt(0)), 4)
    bytes.set(data, 8)
    return bytes
  }
  const ihdr = new Uint8Array(13)
  const ihdrView = new DataView(ihdr.buffer)
  ihdrView.setUint32(0, 1)
  ihdrView.setUint32(4, 1)
  ihdr[8] = 8
  ihdr[9] = 6
  const idat = new Uint8Array(deflateSync(Uint8Array.from([0, 255, 0, 0, alpha])))
  const chunks = [chunk('IHDR', ihdr), chunk('IDAT', idat), chunk('IEND', new Uint8Array())]
  const result = new Uint8Array(signature.length + chunks.reduce((sum, item) => sum + item.length, 0))
  let offset = 0
  result.set(signature, offset); offset += signature.length
  for (const item of chunks) { result.set(item, offset); offset += item.length }
  return result
}

test('detects actual PNG transparency instead of relying only on the alpha-channel flag', () => {
  assert.equal(pngHasTransparentPixels(makeRgbaPng(0)), true)
  assert.equal(pngHasTransparentPixels(makeRgbaPng(128)), true)
  assert.equal(pngHasTransparentPixels(makeRgbaPng(255)), false)
  assert.equal(pngHasTransparentPixels(new Uint8Array([1, 2, 3])), null)
})

test('detects supported image signatures instead of trusting the filename', () => {
  assert.equal(detectObjectEraserImageType(new Uint8Array([255, 216, 255, 0])), 'image/jpeg')
  assert.equal(detectObjectEraserImageType(new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])), 'image/png')
  assert.equal(detectObjectEraserImageType(new Uint8Array([82, 73, 70, 70, 0, 0, 0, 0, 87, 69, 66, 80])), 'image/webp')
  assert.equal(detectObjectEraserImageType(new Uint8Array([1, 2, 3, 4])), null)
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


test('Studio Enhance uses Bria Upscale Exact with conservative detail recovery and alpha preservation', () => {
  assert.equal(BRIA_UPSCALE_EXACT_PATH, '/v2/image/upscale/exact')
  assert.equal(BRIA_UPSCALE_FACTOR, 2)
  assert.equal(BRIA_UPSCALE_INPUT_SHARPNESS, 0.65)
  assert.equal(BRIA_UPSCALE_MAX_OUTPUT_PIXELS, 70_000_000)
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

test('Bria black/white RGB mask becomes a real transparency mask before blur compositing', () => {
  const result = briaMaskToAlphaPixels(Uint8ClampedArray.from([
    0, 0, 0, 255,       // black outside the selected object
    255, 255, 255, 255, // white selected object
  ]))
  assert.deepEqual(Array.from(result), [
    255, 255, 255, 0,
    255, 255, 255, 255,
  ])
})

test('Bria mask conversion preserves antialiased edges and source transparency', () => {
  const result = briaMaskToAlphaPixels(Uint8ClampedArray.from([
    128, 128, 128, 255,
    255, 255, 255, 128,
  ]))
  assert.equal(result[3], 128)
  assert.equal(result[7], 128)
})

test('Bria mask conversion rejects incomplete RGBA pixel data', () => {
  assert.throws(() => briaMaskToAlphaPixels(Uint8ClampedArray.from([0, 0, 0])), RangeError)
})

test('Face Retouch leaves pixels untouched when the feature is disabled or outside its mask', () => {
  const original = Uint8ClampedArray.from([120, 90, 70, 255, 80, 80, 80, 255])
  const pixels = new Uint8ClampedArray(original)
  applyFaceRetouchColor(pixels, Uint8Array.from([0, 255]), '#3f8bd6', 0, 'natural')
  applyFaceRetouchSkinBrightening(pixels, Uint8Array.from([0, 0]), 100)
  assert.deepEqual(Array.from(pixels), Array.from(original))
})

test('Face Retouch eye and lip colour changes hue while preserving alpha and natural luminance', () => {
  const pixels = Uint8ClampedArray.from([120, 120, 120, 255])
  applyFaceRetouchColor(pixels, Uint8Array.from([255]), '#3f8bd6', 100, 'natural')
  assert.ok(pixels[2] > pixels[0], 'blue iris tint should shift the blue channel above red')
  assert.equal(pixels[3], 255, 'the original alpha channel must remain unchanged')
  assert.ok(Math.abs(pixels[0] + pixels[1] + pixels[2] - 360) < 110, 'source lightness should remain recognizable')
})

test('Face Retouch black and white hair colours retain tonal detail without flattening the mask', () => {
  const darkHair = Uint8ClampedArray.from([170, 120, 80, 255])
  const lightHair = Uint8ClampedArray.from([70, 70, 70, 255])
  applyFaceRetouchColor(darkHair, Uint8Array.from([255]), '#201b19', 100, 'hair')
  applyFaceRetouchColor(lightHair, Uint8Array.from([255]), '#e6e0d6', 100, 'hair')
  assert.ok(darkHair[0] < 170 && darkHair[1] < 120 && darkHair[2] < 80)
  assert.ok(lightHair[0] > 70 && lightHair[1] > 70 && lightHair[2] > 70)
  assert.equal(darkHair[3], 255)
  assert.equal(lightHair[3], 255)
})

test('Face Retouch skin brightening lifts luminance gently and preserves transparency', () => {
  const pixels = Uint8ClampedArray.from([120, 86, 74, 128])
  const before = (pixels[0] + pixels[1] + pixels[2]) / 3
  applyFaceRetouchSkinBrightening(pixels, Uint8Array.from([255]), 100)
  const after = (pixels[0] + pixels[1] + pixels[2]) / 3
  assert.ok(after > before)
  assert.equal(pixels[3], 128)
})

test('Bria Background Replace uses the dedicated v2 endpoint and subject-preserving Fibo2 mode', () => {
  assert.equal(BRIA_BACKGROUND_REPLACE_PATH, '/v2/image/edit/replace_background')
  assert.equal(BRIA_BACKGROUND_REPLACE_MODE, 'fibo2')
})

test('Background Replace art direction keeps foreground identity, pose, clothing and original framing', () => {
  const prompt = buildBriaBackgroundReplacePrompt('A quiet beach at golden hour with gentle waves')
  assert.match(prompt, /Replace only the background/)
  assert.match(prompt, /face, facial features/)
  assert.match(prompt, /pose, hands, clothing/)
  assert.match(prompt, /Do not regenerate, retouch, move, resize, crop or alter the subject/)
  assert.match(prompt, /original composition, framing, aspect ratio and dimensions/)
  assert.match(prompt, /A quiet beach at golden hour with gentle waves/)
})

test('Background Replace normalizes prompt whitespace and enforces safe prompt length', () => {
  const prompt = buildBriaBackgroundReplacePrompt('  Modern   office  with   warm daylight  ')
  assert.match(prompt, /Modern office with warm daylight/)
  assert.throws(() => buildBriaBackgroundReplacePrompt('  '), RangeError)
  assert.throws(() => buildBriaBackgroundReplacePrompt('x'.repeat(BRIA_BACKGROUND_REPLACE_MAX_PROMPT_LENGTH + 1)), RangeError)
})

test('Sketch Customize recognizes an already-applied result and does not add repeated suffixes', () => {
  assert.equal(isSketchCustomizedAssetName('Ray-Ban Portrait-sketch.png'), true)
  assert.equal(isSketchCustomizedAssetName('Ray-Ban Portrait-SKETCH.PNG'), true)
  assert.equal(isSketchCustomizedAssetName('Ray-Ban Portrait.png'), false)
  assert.equal(isSketchCustomizedAssetName('Ray-Ban Portrait-sketch-copy.png'), false)
  assert.equal(createSketchCustomizedAssetName('Ray-Ban Portrait.png'), 'Ray-Ban Portrait-sketch.png')
  assert.equal(createSketchCustomizedAssetName('Ray-Ban Portrait-sketch.png'), 'Ray-Ban Portrait-sketch.png')
})

test('Drawing Customize recognizes an already-applied result and keeps its own style suffix', () => {
  assert.equal(isDrawingCustomizedAssetName('Ray-Ban Portrait-drawing.png'), true)
  assert.equal(isDrawingCustomizedAssetName('Ray-Ban Portrait-DRAWING.PNG'), true)
  assert.equal(isDrawingCustomizedAssetName('Ray-Ban Portrait-sketch.png'), false)
  assert.equal(isDrawingCustomizedAssetName('Ray-Ban Portrait.png'), false)
  assert.equal(createDrawingCustomizedAssetName('Ray-Ban Portrait.png'), 'Ray-Ban Portrait-drawing.png')
  assert.equal(createDrawingCustomizedAssetName('Ray-Ban Portrait-drawing.png'), 'Ray-Ban Portrait-drawing.png')
  assert.equal(createSketchCustomizedAssetName('Ray-Ban Portrait.png'), 'Ray-Ban Portrait-sketch.png')
})

test('Bria Drawing Customize treats the uploaded image as a style-only reference and preserves transparent output', () => {
  const instruction = buildBriaDrawingCustomizeInstruction(true)
  assert.match(instruction, /image 1/i)
  assert.match(instruction, /image 2 strictly as the visual Drawing style reference/i)
  assert.match(instruction, /Never replace the subject/i)
  assert.match(instruction, /colour palette/i)
  assert.match(instruction, /genuine alpha transparency/i)
  assert.match(instruction, /Do not add paper, white, black, checkerboard/i)
  assert.match(instruction, /same width, height, framing and aspect ratio/i)
  assert.doesNotMatch(instruction, /hand-drawn pencil sketch version/i)
})

test('Bria Drawing Customize keeps a non-transparent source background without inventing a new scene', () => {
  const instruction = buildBriaDrawingCustomizeInstruction(false)
  assert.match(instruction, /Preserve the original background content and composition/i)
  assert.doesNotMatch(instruction, /genuine alpha transparency/i)
})

test('3D Customize has its own saved-result marker and does not collide with Sketch or Drawing', () => {
  assert.equal(isThreeDCustomizedAssetName('Ray-Ban Portrait-3d.png'), true)
  assert.equal(isThreeDCustomizedAssetName('Ray-Ban Portrait-3D.PNG'), true)
  assert.equal(isThreeDCustomizedAssetName('Ray-Ban Portrait-sketch.png'), false)
  assert.equal(isThreeDCustomizedAssetName('Ray-Ban Portrait-drawing.png'), false)
  assert.equal(isThreeDCustomizedAssetName('Ray-Ban Portrait.png'), false)
  assert.equal(createThreeDCustomizedAssetName('Ray-Ban Portrait.png'), 'Ray-Ban Portrait-3d.png')
  assert.equal(createThreeDCustomizedAssetName('Ray-Ban Portrait-3d.png'), 'Ray-Ban Portrait-3d.png')
})

test('Bria 3D Customize uses image 2 only as a 3D style reference and preserves transparent output', () => {
  const instruction = buildBriaThreeDCustomizeInstruction(true)
  assert.match(instruction, /image 1/i)
  assert.match(instruction, /image 2 strictly as the visual 3D style reference/i)
  assert.match(instruction, /Never replace the subject/i)
  assert.match(instruction, /believable volume, depth/i)
  assert.match(instruction, /same width, height, framing and aspect ratio/i)
  assert.match(instruction, /genuine alpha transparency/i)
  assert.match(instruction, /Do not add a floor, pedestal, environment/i)
  assert.match(instruction, /Do not add text, captions, watermark/i)
})

test('Bria 3D Customize preserves a source background when alpha transparency is not present', () => {
  const instruction = buildBriaThreeDCustomizeInstruction(false)
  assert.match(instruction, /Preserve the original background content and composition/i)
  assert.doesNotMatch(instruction, /genuine alpha transparency/i)
})

test('Anime Customize has an independent saved-result marker and does not collide with other styles', () => {
  assert.equal(isAnimeCustomizedAssetName('Portrait-anime.png'), true)
  assert.equal(isAnimeCustomizedAssetName('Portrait-ANIME.PNG'), true)
  assert.equal(isAnimeCustomizedAssetName('Portrait-sketch.png'), false)
  assert.equal(isAnimeCustomizedAssetName('Portrait-drawing.png'), false)
  assert.equal(isAnimeCustomizedAssetName('Portrait-3d.png'), false)
  assert.equal(isAnimeCustomizedAssetName('Portrait.png'), false)
  assert.equal(createAnimeCustomizedAssetName('Portrait.png'), 'Portrait-anime.png')
  assert.equal(createAnimeCustomizedAssetName('Portrait-anime.png'), 'Portrait-anime.png')
})

test('Bria Anime Customize uses image 2 as a style-only Anime reference and preserves transparency', () => {
  const instruction = buildBriaAnimeCustomizeInstruction(true)
  assert.match(instruction, /image 1/i)
  assert.match(instruction, /image 2 strictly as the visual Anime style reference/i)
  assert.match(instruction, /Never replace the subject/i)
  assert.match(instruction, /clean confident line art/i)
  assert.match(instruction, /controlled cel shading/i)
  assert.match(instruction, /same width, height, framing and aspect ratio/i)
  assert.match(instruction, /genuine alpha transparency/i)
  assert.match(instruction, /Do not add paper, white, black, checkerboard/i)
  assert.match(instruction, /Do not add text, captions, watermark/i)
})

test('Bria Anime Customize preserves a source background when alpha transparency is not present', () => {
  const instruction = buildBriaAnimeCustomizeInstruction(false)
  assert.match(instruction, /Preserve the original background content and composition/i)
  assert.doesNotMatch(instruction, /genuine alpha transparency/i)
})

test('Pixel Art Customize has an independent saved-result marker and does not collide with other styles', () => {
  assert.equal(isPixelArtCustomizedAssetName('Portrait-pixel-art.png'), true)
  assert.equal(isPixelArtCustomizedAssetName('Portrait-PIXEL-ART.PNG'), true)
  assert.equal(isPixelArtCustomizedAssetName('Portrait-anime.png'), false)
  assert.equal(isPixelArtCustomizedAssetName('Portrait-3d.png'), false)
  assert.equal(isPixelArtCustomizedAssetName('Portrait-drawing.png'), false)
  assert.equal(isPixelArtCustomizedAssetName('Portrait-sketch.png'), false)
  assert.equal(isPixelArtCustomizedAssetName('Portrait.png'), false)
  assert.equal(createPixelArtCustomizedAssetName('Portrait.png'), 'Portrait-pixel-art.png')
  assert.equal(createPixelArtCustomizedAssetName('Portrait-pixel-art.png'), 'Portrait-pixel-art.png')
})

test('Bria Pixel Art Customize uses image 2 as a style-only pixel-art reference and preserves transparency', () => {
  const instruction = buildBriaPixelArtCustomizeInstruction(true)
  assert.match(instruction, /image 1/i)
  assert.match(instruction, /image 2 strictly as the visual Pixel Art style reference/i)
  assert.match(instruction, /Never replace the subject/i)
  assert.match(instruction, /square pixel clusters/i)
  assert.match(instruction, /hard-edged block construction/i)
  assert.match(instruction, /Avoid anti-aliased or smoothed edges/i)
  assert.match(instruction, /same width, height, framing and aspect ratio/i)
  assert.match(instruction, /genuine alpha transparency/i)
  assert.match(instruction, /Do not add a solid background/i)
  assert.match(instruction, /Do not add text, captions, watermark/i)
})

test('Bria Pixel Art Customize preserves a source background when alpha transparency is not present', () => {
  const instruction = buildBriaPixelArtCustomizeInstruction(false)
  assert.match(instruction, /Preserve the original background content and composition/i)
  assert.doesNotMatch(instruction, /genuine alpha transparency/i)
})

test('Text Art Customize has an independent saved-result marker and does not collide with other styles', () => {
  assert.equal(isTextArtCustomizedAssetName('Portrait-text-art.png'), true)
  assert.equal(isTextArtCustomizedAssetName('Portrait-TEXT-ART.PNG'), true)
  assert.equal(isTextArtCustomizedAssetName('Portrait-pixel-art.png'), false)
  assert.equal(isTextArtCustomizedAssetName('Portrait-anime.png'), false)
  assert.equal(isTextArtCustomizedAssetName('Portrait-3d.png'), false)
  assert.equal(isTextArtCustomizedAssetName('Portrait-drawing.png'), false)
  assert.equal(isTextArtCustomizedAssetName('Portrait-sketch.png'), false)
  assert.equal(isTextArtCustomizedAssetName('Portrait.png'), false)
  assert.equal(createTextArtCustomizedAssetName('Portrait.png'), 'Portrait-text-art.png')
  assert.equal(createTextArtCustomizedAssetName('Portrait-text-art.png'), 'Portrait-text-art.png')
})

test('Bria Text Art Customize uses image 2 as a typography-only style reference and preserves transparency', () => {
  const instruction = buildBriaTextArtCustomizeInstruction(true)
  assert.match(instruction, /image 1/i)
  assert.match(instruction, /image 2 strictly as the visual Text Art style reference/i)
  assert.match(instruction, /typographic illustration/i)
  assert.match(instruction, /letterforms, words/i)
  assert.match(instruction, /not a caption placed over a photograph/i)
  assert.match(instruction, /same width, height, framing and aspect ratio/i)
  assert.match(instruction, /genuine alpha transparency/i)
  assert.match(instruction, /Do not add a solid background/i)
  assert.match(instruction, /Do not add text outside the artwork/i)
})

test('Bria Text Art Customize preserves a source background when alpha transparency is not present', () => {
  const instruction = buildBriaTextArtCustomizeInstruction(false)
  assert.match(instruction, /Preserve the original background content and composition/i)
  assert.doesNotMatch(instruction, /genuine alpha transparency/i)
})

test('One Line Customize has its own saved-result marker and does not collide with other styles', () => {
  assert.equal(isOneLineCustomizedAssetName('Portrait-one-line.png'), true)
  assert.equal(isOneLineCustomizedAssetName('Portrait-ONE-LINE.PNG'), true)
  assert.equal(isOneLineCustomizedAssetName('Portrait-text-art.png'), false)
  assert.equal(isOneLineCustomizedAssetName('Portrait-pixel-art.png'), false)
  assert.equal(isOneLineCustomizedAssetName('Portrait-anime.png'), false)
  assert.equal(isOneLineCustomizedAssetName('Portrait-3d.png'), false)
  assert.equal(isOneLineCustomizedAssetName('Portrait-drawing.png'), false)
  assert.equal(isOneLineCustomizedAssetName('Portrait-sketch.png'), false)
  assert.equal(isOneLineCustomizedAssetName('Portrait.png'), false)
  assert.equal(createOneLineCustomizedAssetName('Portrait.png'), 'Portrait-one-line.png')
  assert.equal(createOneLineCustomizedAssetName('Portrait-one-line.png'), 'Portrait-one-line.png')
})

test('Bria One Line Customize uses image 2 as a style-only continuous-line reference and preserves transparency', () => {
  const instruction = buildBriaOneLineCustomizeInstruction(true)
  assert.match(instruction, /image 1/i)
  assert.match(instruction, /image 2 strictly as the visual One Line style reference/i)
  assert.match(instruction, /continuous flowing line/i)
  assert.match(instruction, /one unbroken path/i)
  assert.match(instruction, /small number of intentional connected strokes/i)
  assert.match(instruction, /Do not copy the reference subject/i)
  assert.match(instruction, /same width, height, framing and aspect ratio/i)
  assert.match(instruction, /genuine alpha transparency/i)
  assert.match(instruction, /Do not add a black or white background/i)
})

test('Bria One Line Customize preserves a source background when alpha transparency is not present', () => {
  const instruction = buildBriaOneLineCustomizeInstruction(false)
  assert.match(instruction, /Preserve the original background content and composition/i)
  assert.doesNotMatch(instruction, /genuine alpha transparency/i)
})

test('Realistic Customize has its own saved-result marker and does not collide with other styles', () => {
  assert.equal(isRealisticCustomizedAssetName('Portrait-realistic.png'), true)
  assert.equal(isRealisticCustomizedAssetName('Portrait-REALISTIC.PNG'), true)
  assert.equal(isRealisticCustomizedAssetName('Portrait-one-line.png'), false)
  assert.equal(isRealisticCustomizedAssetName('Portrait-text-art.png'), false)
  assert.equal(isRealisticCustomizedAssetName('Portrait-pixel-art.png'), false)
  assert.equal(isRealisticCustomizedAssetName('Portrait-anime.png'), false)
  assert.equal(isRealisticCustomizedAssetName('Portrait-3d.png'), false)
  assert.equal(isRealisticCustomizedAssetName('Portrait-drawing.png'), false)
  assert.equal(isRealisticCustomizedAssetName('Portrait-sketch.png'), false)
  assert.equal(isRealisticCustomizedAssetName('Portrait.png'), false)
  assert.equal(createRealisticCustomizedAssetName('Portrait.png'), 'Portrait-realistic.png')
  assert.equal(createRealisticCustomizedAssetName('Portrait-realistic.png'), 'Portrait-realistic.png')
})

test('Bria Realistic Customize converts arbitrary source styles into a real-human photograph using image 2 only as a photo reference', () => {
  const instruction = buildBriaRealisticCustomizeInstruction(true)
  assert.match(instruction, /real-human photograph inspired by image 1/i)
  assert.match(instruction, /cartoon, anime drawing, sketch, painting, 3D render/i)
  assert.match(instruction, /final main subject must be a real human person/i)
  assert.match(instruction, /image 2 is strictly a photographic realism and finish reference/i)
  assert.match(instruction, /natural pores, fine texture/i)
  assert.match(instruction, /not an AI beauty filter/i)
  assert.match(instruction, /same width, height, aspect ratio, crop and framing/i)
  assert.match(instruction, /genuine alpha transparency/i)
  assert.match(instruction, /Do not add a studio backdrop/i)
})

test('Bria Realistic Customize preserves an existing background when the source is opaque', () => {
  const instruction = buildBriaRealisticCustomizeInstruction(false)
  assert.match(instruction, /Image 1 has an opaque background/i)
  assert.match(instruction, /Preserve its overall scene layout and composition/i)
  assert.doesNotMatch(instruction, /genuine alpha transparency/i)
})
