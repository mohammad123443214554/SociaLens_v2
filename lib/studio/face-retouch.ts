export type FaceRetouchSettings = {
  eyeColor: string
  eyeIntensity: number
  lipColor: string
  lipIntensity: number
  hairColor: string
  hairIntensity: number
  skinSmooth: number
  skinBrighten: number
}

export type FaceRetouchAnalysis = {
  width: number
  height: number
  faceCount: number
  skinMask: Uint8Array
  hairMask: Uint8Array
  eyeMask: Uint8Array
  lipMask: Uint8Array
}

type Point = { x: number; y: number; z?: number }
type Connection = { start: number; end: number }

export const FACE_RETOUCH_DEFAULTS: FaceRetouchSettings = {
  eyeColor: '#70462a',
  eyeIntensity: 0,
  lipColor: '#c8324b',
  lipIntensity: 0,
  hairColor: '#754b32',
  hairIntensity: 0,
  skinSmooth: 0,
  skinBrighten: 0,
}

const VISION_WASM_URL = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.35/wasm'
const FACE_LANDMARKER_MODEL = 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task'
const SELFIE_MULTICLASS_MODEL = 'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_multiclass_256x256/float32/1/selfie_multiclass_256x256.tflite'
const MAX_FACE_RETOUCH_PIXELS = 9_437_184

type MediaPipeModule = typeof import('@mediapipe/tasks-vision')
type FaceRetouchRuntime = {
  mediapipe: MediaPipeModule
  landmarker: import('@mediapipe/tasks-vision').FaceLandmarker
  segmenter: import('@mediapipe/tasks-vision').ImageSegmenter
}
let faceRetouchRuntimePromise: Promise<FaceRetouchRuntime> | null = null

async function createFaceRetouchRuntime(): Promise<FaceRetouchRuntime> {
  const mediapipe = await import('@mediapipe/tasks-vision')
  const vision = await mediapipe.FilesetResolver.forVisionTasks(VISION_WASM_URL)
  let landmarker: FaceRetouchRuntime['landmarker'] | null = null
  let segmenter: FaceRetouchRuntime['segmenter'] | null = null

  const createTasks = async (delegate: 'GPU' | 'CPU') => {
    landmarker = await mediapipe.FaceLandmarker.createFromOptions(vision, {
      baseOptions: { modelAssetPath: FACE_LANDMARKER_MODEL, delegate },
      runningMode: 'IMAGE',
      numFaces: 8,
      minFaceDetectionConfidence: 0.45,
      minFacePresenceConfidence: 0.45,
    })
    segmenter = await mediapipe.ImageSegmenter.createFromOptions(vision, {
      baseOptions: { modelAssetPath: SELFIE_MULTICLASS_MODEL, delegate },
      runningMode: 'IMAGE',
      outputCategoryMask: true,
      outputConfidenceMasks: false,
    })
  }

  try {
    try {
      await createTasks('GPU')
    } catch {
      landmarker?.close()
      segmenter?.close()
      landmarker = null
      segmenter = null
      await createTasks('CPU')
    }
    if (!landmarker || !segmenter) throw new Error('The local face-retouch models could not be initialized.')
    return { mediapipe, landmarker, segmenter }
  } catch (error) {
    landmarker?.close()
    segmenter?.close()
    throw error
  }
}

async function getFaceRetouchRuntime(): Promise<FaceRetouchRuntime> {
  if (!faceRetouchRuntimePromise) {
    faceRetouchRuntimePromise = createFaceRetouchRuntime().catch(error => {
      faceRetouchRuntimePromise = null
      throw error
    })
  }
  return faceRetouchRuntimePromise
}

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value))
}

function parseHexColor(hex: string): [number, number, number] | null {
  const match = /^#?([0-9a-f]{6})$/i.exec(hex)
  if (!match) return null
  return [
    Number.parseInt(match[1].slice(0, 2), 16),
    Number.parseInt(match[1].slice(2, 4), 16),
    Number.parseInt(match[1].slice(4, 6), 16),
  ]
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  r /= 255; g /= 255; b /= 255
  const max = Math.max(r, g, b), min = Math.min(r, g, b)
  const delta = max - min
  let hue = 0
  const lightness = (max + min) / 2
  let saturation = 0
  if (delta > 0) {
    saturation = delta / (1 - Math.abs(2 * lightness - 1))
    if (max === r) hue = ((g - b) / delta) % 6
    else if (max === g) hue = (b - r) / delta + 2
    else hue = (r - g) / delta + 4
    hue /= 6
    if (hue < 0) hue += 1
  }
  return [hue, saturation, lightness]
}

function hslToRgb(hue: number, saturation: number, lightness: number): [number, number, number] {
  const h = ((hue % 1) + 1) % 1
  const s = clamp(saturation, 0, 1)
  const l = clamp(lightness, 0, 1)
  const chroma = (1 - Math.abs(2 * l - 1)) * s
  const section = h * 6
  const x = chroma * (1 - Math.abs(section % 2 - 1))
  let r = 0, g = 0, b = 0
  if (section < 1) [r, g, b] = [chroma, x, 0]
  else if (section < 2) [r, g, b] = [x, chroma, 0]
  else if (section < 3) [r, g, b] = [0, chroma, x]
  else if (section < 4) [r, g, b] = [0, x, chroma]
  else if (section < 5) [r, g, b] = [x, 0, chroma]
  else [r, g, b] = [chroma, 0, x]
  const match = l - chroma / 2
  return [
    Math.round(clamp((r + match) * 255, 0, 255)),
    Math.round(clamp((g + match) * 255, 0, 255)),
    Math.round(clamp((b + match) * 255, 0, 255)),
  ]
}

function mixHue(from: number, to: number, amount: number) {
  const difference = ((to - from + 1.5) % 1) - 0.5
  return (from + difference * amount + 1) % 1
}

/** Pixel-level colour blend used by eye, lip and hair retouching.
 * It changes hue/chroma while retaining source luminance and texture. */
export function applyFaceRetouchColor(
  pixels: Uint8ClampedArray,
  mask: Uint8Array,
  hexColor: string,
  intensity: number,
  mode: 'natural' | 'hair' = 'natural',
): void {
  const target = parseHexColor(hexColor)
  if (!target || intensity <= 0 || pixels.length !== mask.length * 4) return
  const [targetHue, targetSaturation, targetLightness] = rgbToHsl(target[0], target[1], target[2])
  const strength = clamp(intensity, 0, 100) / 100

  for (let pixel = 0; pixel < mask.length; pixel++) {
    const alpha = (mask[pixel] / 255) * strength
    if (alpha < 0.003) continue
    const offset = pixel * 4
    const [sourceHue, sourceSaturation, sourceLightness] = rgbToHsl(
      pixels[offset], pixels[offset + 1], pixels[offset + 2],
    )
    const hue = mixHue(sourceHue, targetHue, alpha)
    const desiredSaturation = mode === 'hair'
      ? Math.max(targetSaturation * 0.82, Math.min(0.9, targetSaturation + 0.08))
      : Math.max(0.34, Math.min(0.82, targetSaturation * 0.92 + 0.12))
    const saturation = sourceSaturation * (1 - alpha) + desiredSaturation * alpha
    let lightness = sourceLightness
    if (mode === 'hair') {
      const extremeTarget = targetLightness < 0.2 || targetLightness > 0.86
      if (extremeTarget) {
        // Extreme shades need a stronger but still texture-preserving tonal
        // remap: near-black keeps highlights, while platinum lifts dark strands
        // without replacing the hair mask with a flat white fill.
        const tonalBlend = alpha * 0.92
        const adjustedTarget = targetLightness < 0.2
          ? sourceLightness * 0.34 + 0.02
          : 0.72 + sourceLightness * 0.22
        lightness = sourceLightness * (1 - tonalBlend) + adjustedTarget * tonalBlend
      }
    }
    const [r, g, b] = hslToRgb(hue, saturation, lightness)
    pixels[offset] = r
    pixels[offset + 1] = g
    pixels[offset + 2] = b
  }
}

/** Brightens face skin by lifting lightness instead of painting an opaque
 * white layer; this keeps natural skin hue and tonal variation. */
export function applyFaceRetouchSkinBrightening(
  pixels: Uint8ClampedArray,
  mask: Uint8Array,
  intensity: number,
): void {
  if (intensity <= 0 || pixels.length !== mask.length * 4) return
  const strength = clamp(intensity, 0, 100) / 100
  for (let pixel = 0; pixel < mask.length; pixel++) {
    const alpha = (mask[pixel] / 255) * strength
    if (alpha < 0.003) continue
    const offset = pixel * 4
    const [hue, saturation, lightness] = rgbToHsl(
      pixels[offset], pixels[offset + 1], pixels[offset + 2],
    )
    const lifted = Math.min(0.97, lightness + (1 - lightness) * 0.13 * alpha)
    const softenedSaturation = saturation * (1 - alpha * 0.035)
    const [r, g, b] = hslToRgb(hue, softenedSaturation, lifted)
    pixels[offset] = r
    pixels[offset + 1] = g
    pixels[offset + 2] = b
  }
}

function traceLandmarkLoops(connections: readonly Connection[]): number[][] {
  const adjacency = new Map<number, number[]>()
  for (const edge of connections) {
    const from = adjacency.get(edge.start) || []
    from.push(edge.end)
    adjacency.set(edge.start, from)
    const to = adjacency.get(edge.end) || []
    to.push(edge.start)
    adjacency.set(edge.end, to)
  }
  const edgeKey = (a: number, b: number) => String(Math.min(a, b)) + ':' + String(Math.max(a, b))
  const visited = new Set<string>()
  const loops: number[][] = []

  for (const edge of connections) {
    if (visited.has(edgeKey(edge.start, edge.end))) continue
    const start = edge.start
    let previous = start
    let current = edge.end
    const loop = [start]
    visited.add(edgeKey(start, current))

    while (current !== start && loop.length <= connections.length + 1) {
      loop.push(current)
      const next = (adjacency.get(current) || [])
        .find(candidate => candidate !== previous && !visited.has(edgeKey(current, candidate)))
      if (next === undefined) break
      visited.add(edgeKey(current, next))
      previous = current
      current = next
    }
    if (current === start && loop.length >= 3) loops.push(loop)
  }
  return loops
}

function createPolygonMask(
  width: number,
  height: number,
  faces: Point[][],
  loops: number[][],
  featherRadius: number,
  scale = 1,
): Uint8Array {
  const canvas = document.createElement('canvas')
  canvas.width = width; canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Could not create a face selection mask.')
  context.fillStyle = '#fff'

  for (const face of faces) {
    context.beginPath()
    let hasPath = false
    for (const loop of loops) {
      const points = loop.map(index => face[index]).filter((point): point is Point => !!point)
      if (points.length < 3) continue
      const centerX = points.reduce((sum, point) => sum + point.x, 0) / points.length
      const centerY = points.reduce((sum, point) => sum + point.y, 0) / points.length
      points.forEach((point, index) => {
        const x = (centerX + (point.x - centerX) * scale) * width
        const y = (centerY + (point.y - centerY) * scale) * height
        if (index === 0) context.moveTo(x, y)
        else context.lineTo(x, y)
      })
      context.closePath()
      hasPath = true
    }
    if (hasPath) context.fill('evenodd')
  }

  if (featherRadius > 0) {
    const softened = document.createElement('canvas')
    softened.width = width; softened.height = height
    const softContext = softened.getContext('2d', { willReadFrequently: true })
    if (!softContext) throw new Error('Could not soften a face selection mask.')
    softContext.filter = 'blur(' + featherRadius + 'px)'
    softContext.drawImage(canvas, 0, 0)
    softContext.filter = 'none'
    const pixels = softContext.getImageData(0, 0, width, height).data
    const result = new Uint8Array(width * height)
    for (let i = 0; i < result.length; i++) result[i] = pixels[i * 4 + 3]
    return result
  }

  const pixels = context.getImageData(0, 0, width, height).data
  const result = new Uint8Array(width * height)
  for (let i = 0; i < result.length; i++) result[i] = pixels[i * 4 + 3]
  return result
}

function createCategoryMask(
  width: number,
  height: number,
  sourceWidth: number,
  sourceHeight: number,
  categories: Uint8Array,
  categoryIndex: number,
): Uint8Array {
  const output = new Uint8Array(width * height)
  for (let y = 0; y < height; y++) {
    const sourceY = Math.min(sourceHeight - 1, Math.floor((y / height) * sourceHeight))
    for (let x = 0; x < width; x++) {
      const sourceX = Math.min(sourceWidth - 1, Math.floor((x / width) * sourceWidth))
      output[y * width + x] = categories[sourceY * sourceWidth + sourceX] === categoryIndex ? 255 : 0
    }
  }
  return output
}

function featherBinaryMask(mask: Uint8Array, width: number, height: number, radius: number): Uint8Array {
  const canvas = document.createElement('canvas')
  canvas.width = width; canvas.height = height
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) return mask
  const image = context.createImageData(width, height)
  for (let i = 0; i < mask.length; i++) {
    const offset = i * 4
    image.data[offset] = 255
    image.data[offset + 1] = 255
    image.data[offset + 2] = 255
    image.data[offset + 3] = mask[i]
  }
  context.putImageData(image, 0, 0)
  const softened = document.createElement('canvas')
  softened.width = width; softened.height = height
  const softContext = softened.getContext('2d', { willReadFrequently: true })
  if (!softContext) return mask
  softContext.filter = 'blur(' + radius + 'px)'
  softContext.drawImage(canvas, 0, 0)
  softContext.filter = 'none'
  const pixels = softContext.getImageData(0, 0, width, height).data
  const output = new Uint8Array(mask.length)
  for (let i = 0; i < output.length; i++) output[i] = pixels[i * 4 + 3]
  return output
}

function excludeMask(target: Uint8Array, excluded: Uint8Array) {
  for (let i = 0; i < target.length; i++) {
    target[i] = Math.round(target[i] * (1 - excluded[i] / 255))
  }
}

export async function analyzeFaceRetouchImage(source: Blob): Promise<FaceRetouchAnalysis> {
  if (!source.type.startsWith('image/')) throw new Error('Face Retouch supports photo and image elements only.')
  if (source.size > 20 * 1024 * 1024) throw new Error('Face Retouch supports images up to 20 MB.')
  const bitmap = await createImageBitmap(source)
  try {
    const width = bitmap.width, height = bitmap.height
    if (width < 96 || height < 96 || width * height > MAX_FACE_RETOUCH_PIXELS) {
      throw new Error('Use a photo with at least 96 pixels per side and no more than 9.4 megapixels.')
    }

    const runtime = await getFaceRetouchRuntime()
    const faceResult = runtime.landmarker.detect(bitmap)
    const faces = (faceResult.faceLandmarks || []) as Point[][]
    if (!faces.length) throw new Error('No clear human face was detected. Use a front-facing photo with the face clearly visible.')

    const segmentation = runtime.segmenter.segment(bitmap)
    const categoryMask = segmentation.categoryMask
    if (!categoryMask) throw new Error('Could not identify hair and face-skin regions in this photo.')
    const categories = new Uint8Array(categoryMask.getAsUint8Array())
    const categoryWidth = categoryMask.width
    const categoryHeight = categoryMask.height
    const labels = runtime.segmenter.getLabels().map(label => label.toLowerCase().replace(/[_\s]/g, '-'))
    const hairIndex = labels.findIndex(label => label.includes('hair'))
    const skinIndex = labels.findIndex(label => label.includes('face-skin'))
    if (hairIndex < 0 || skinIndex < 0) {
      categoryMask.close()
      throw new Error('The face-part model did not return hair and face-skin labels. Please reload and try again.')
    }

    const irisLoops = [
      ...traceLandmarkLoops(runtime.mediapipe.FaceLandmarker.FACE_LANDMARKS_LEFT_IRIS),
      ...traceLandmarkLoops(runtime.mediapipe.FaceLandmarker.FACE_LANDMARKS_RIGHT_IRIS),
    ]
    const lipLoops = traceLandmarkLoops(runtime.mediapipe.FaceLandmarker.FACE_LANDMARKS_LIPS)
    const eyesRaw = createPolygonMask(width, height, faces, irisLoops, 0, 1.08)
    const pupilsRaw = createPolygonMask(width, height, faces, irisLoops, 0, 0.3)
    excludeMask(eyesRaw, pupilsRaw)
    const lipsRaw = createPolygonMask(width, height, faces, lipLoops, 0, 1)
    const eyeMask = featherBinaryMask(eyesRaw, width, height, Math.max(0.7, Math.min(2, width / 1200)))
    const lipMask = featherBinaryMask(lipsRaw, width, height, Math.max(0.8, Math.min(2, width / 1000)))

    const skinMask = createCategoryMask(width, height, categoryWidth, categoryHeight, categories, skinIndex)
    excludeMask(skinMask, eyeMask)
    excludeMask(skinMask, lipMask)
    const hairMask = createCategoryMask(width, height, categoryWidth, categoryHeight, categories, hairIndex)

    categoryMask.close()
    return {
      width,
      height,
      faceCount: faces.length,
      skinMask: featherBinaryMask(skinMask, width, height, Math.max(1, Math.min(3, width / 900))),
      hairMask: featherBinaryMask(hairMask, width, height, Math.max(1, Math.min(2.5, width / 1100))),
      eyeMask,
      lipMask,
    }
  } finally {
    bitmap.close()
  }
}
export async function renderFaceRetouchPreview(
  source: Blob,
  analysis: FaceRetouchAnalysis,
  settings: FaceRetouchSettings,
): Promise<Blob> {
  const bitmap = await createImageBitmap(source)
  try {
    const { width, height } = analysis
    if (bitmap.width !== width || bitmap.height !== height) throw new Error('The selected image changed. Please detect the face again.')
    const canvas = document.createElement('canvas')
    canvas.width = width; canvas.height = height
    const context = canvas.getContext('2d', { willReadFrequently: true })
    if (!context) throw new Error('Could not prepare the Face Retouch preview.')
    context.drawImage(bitmap, 0, 0)
    const image = context.getImageData(0, 0, width, height)
    const pixels = image.data

    applyFaceRetouchColor(pixels, analysis.eyeMask, settings.eyeColor, settings.eyeIntensity, 'natural')
    applyFaceRetouchColor(pixels, analysis.lipMask, settings.lipColor, settings.lipIntensity, 'natural')
    applyFaceRetouchColor(pixels, analysis.hairMask, settings.hairColor, settings.hairIntensity, 'hair')
    applyFaceRetouchSkinBrightening(pixels, analysis.skinMask, settings.skinBrighten)
    context.putImageData(image, 0, 0)

    if (settings.skinSmooth > 0) {
      const blurred = document.createElement('canvas')
      blurred.width = width; blurred.height = height
      const blurredContext = blurred.getContext('2d', { willReadFrequently: true })
      if (!blurredContext) throw new Error('Could not prepare the natural skin-smoothing layer.')
      blurredContext.filter = 'blur(' + Math.max(0.8, Math.min(4, width / 900)) + 'px)'
      blurredContext.drawImage(canvas, 0, 0)
      blurredContext.filter = 'none'
      const softened = blurredContext.getImageData(0, 0, width, height).data
      const smoothing = clamp(settings.skinSmooth, 0, 100) / 100 * 0.34
      for (let pixel = 0; pixel < analysis.skinMask.length; pixel++) {
        const alpha = (analysis.skinMask[pixel] / 255) * smoothing
        if (alpha < 0.002) continue
        const offset = pixel * 4
        pixels[offset] = Math.round(pixels[offset] * (1 - alpha) + softened[offset] * alpha)
        pixels[offset + 1] = Math.round(pixels[offset + 1] * (1 - alpha) + softened[offset + 1] * alpha)
        pixels[offset + 2] = Math.round(pixels[offset + 2] * (1 - alpha) + softened[offset + 2] * alpha)
      }
      context.putImageData(image, 0, 0)
    }

    const result = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(value => value ? resolve(value) : reject(new Error('Could not encode the Face Retouch preview.')), 'image/png')
    })
    if (!result.size) throw new Error('The Face Retouch preview was empty.')
    return result
  } finally {
    bitmap.close()
  }
}
