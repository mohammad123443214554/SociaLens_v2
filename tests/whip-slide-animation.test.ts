import test from 'node:test'
import assert from 'node:assert/strict'
import {
  WHIP_DEFAULTS,
  WHIP_KEYFRAMES,
  drawWhipSlide,
  getWhipSlidePreviewPixelSize,
  sampleWhipEntrance,
  sampleWhipSlide,
  whipClipPolygon,
  whipSlices,
  type Ctx2D,
  type ElementGeometry,
} from '../lib/studio/whip-slide-animation.ts'
import { STUDIO_ELEMENT_WHIP, STUDIO_ELEMENT_WHIP_DEFAULTS, getStudioElementPreviewDurationMs, shouldUseWhipSlideCanvas, sampleStudioWhipFrame } from '../lib/studio/element-animation.ts'

test('Whip Slide reproduces every measured keyframe without interpolation drift', () => {
  for (const [frame, offset, inverseScale, blur] of WHIP_KEYFRAMES) {
    const sample = sampleWhipEntrance(frame / 30)
    assert.ok(Math.abs(sample.offsetX - offset) < 1e-6)
    assert.ok(Math.abs(1 / sample.scaleX - inverseScale) < 1e-6)
    assert.ok(Math.abs(sample.blur - blur) < 1e-6)
  }
})

test('Whip Slide interpolation stays bounded and settles at exactly 0.5 seconds', () => {
  let previous = sampleWhipEntrance(0)
  for (let index = 1; index <= 500; index++) {
    const current = sampleWhipEntrance(index / 1000)
    assert.ok(current.offsetX >= 0 && current.offsetX <= previous.offsetX + 1e-9)
    assert.ok(current.scaleX >= 1 - 1e-9 && current.scaleX <= previous.scaleX + 1e-9)
    assert.ok(current.blur >= 0 && current.blur <= previous.blur + 1e-9)
    previous = current
  }
  assert.deepEqual(sampleWhipEntrance(0.5), { offsetX: 0, scaleX: 1, blur: 0 })
})

test('Whip Slide timeline sampler has entrance, settled hold, and hidden phases', () => {
  const timing = { start: 2, duration: 4 }
  assert.equal(sampleWhipSlide(1.99, timing).phase, 'hidden')
  assert.equal(sampleWhipSlide(2, timing).phase, 'entrance')
  const hold = sampleWhipSlide(2.5, timing)
  assert.equal(hold.phase, 'hold')
  assert.deepEqual(hold.pose, { offsetX: 0, scaleX: 1, blur: 0 })
  assert.equal(sampleWhipSlide(6, timing).visible, false)
  assert.equal(sampleWhipSlide(2.2, timing, { motionBlur: false }).pose.blur, 0)
})

test('Studio Whip Slide demo duration is independent of the project timeline', () => {
  const settings = { ...STUDIO_ELEMENT_WHIP_DEFAULTS, durationMs: 500, delayMs: 0 }
  assert.equal(getStudioElementPreviewDurationMs(settings, 3), 500)

  const entrance = sampleStudioWhipFrame({
    settings,
    timelineTimeSeconds: 4,
    layerStartSeconds: 4,
    layerDurationSeconds: 3,
  })
  const settled = sampleStudioWhipFrame({
    settings,
    timelineTimeSeconds: 4.5,
    layerStartSeconds: 4,
    layerDurationSeconds: 3,
  })
  assert.equal(entrance?.phase, 'entrance')
  assert.equal(shouldUseWhipSlideCanvas(entrance), true)
  assert.equal(settled?.phase, 'hold')
  assert.equal(shouldUseWhipSlideCanvas(settled), false)
  assert.deepEqual(settled?.pose, { offsetX: 0, scaleX: 1, blur: 0 })
})

test('Studio Whip Slide returns to the original image for hold and out-of-track frames', () => {
  const settings = { ...STUDIO_ELEMENT_WHIP_DEFAULTS, durationMs: 500, delayMs: 0 }
  const hold = sampleStudioWhipFrame({
    settings,
    timelineTimeSeconds: 2.5,
    layerStartSeconds: 2,
    layerDurationSeconds: 3,
  })
  const outside = sampleStudioWhipFrame({
    settings,
    timelineTimeSeconds: 5,
    layerStartSeconds: 2,
    layerDurationSeconds: 3,
  })
  assert.equal(hold?.phase, 'hold')
  assert.equal(shouldUseWhipSlideCanvas(hold), false)
  assert.equal(outside?.visible, false)
  assert.equal(shouldUseWhipSlideCanvas(outside), false)
  assert.equal(shouldUseWhipSlideCanvas(null), false)
})

test('Studio Whip Slide demo duration honours delay and clamps to a short element clip', () => {
  const delayedSettings = {
    ...STUDIO_ELEMENT_WHIP_DEFAULTS,
    durationMs: 500,
    delayMs: 500,
  }
  assert.equal(getStudioElementPreviewDurationMs(delayedSettings, 3), 1000)
  const delayedSample = sampleStudioWhipFrame({
    settings: delayedSettings,
    timelineTimeSeconds: 2.2,
    layerStartSeconds: 2,
    layerDurationSeconds: 3,
  })
  assert.equal(delayedSample?.visible, true)
  assert.equal(delayedSample?.phase, 'hold')

  const shortSettings = {
    ...STUDIO_ELEMENT_WHIP_DEFAULTS,
    durationMs: 500,
    delayMs: 0,
  }
  assert.equal(getStudioElementPreviewDurationMs(shortSettings, 0.5), 500)
  const shortSample = sampleStudioWhipFrame({
    settings: shortSettings,
    timelineTimeSeconds: 0.49,
    layerStartSeconds: 0,
    layerDurationSeconds: 0.5,
  })
  assert.equal(shortSample?.visible, true)
})

test('Whip Slide reverse exit reaches its starting pose on the last output frame', () => {
  const timing = { start: 2, duration: 4 }
  const options = { exitEnabled: true }
  assert.equal(sampleWhipSlide(5.4, timing, options).phase, 'hold')
  assert.equal(sampleWhipSlide(6 - 1 / 30, timing, options).phase, 'exit')
  assert.ok(Math.abs(sampleWhipSlide(6 - 1 / 30, timing, options).pose.offsetX - 0.99) < 1e-6)
  assert.ok(Math.abs(
    sampleWhipSlide(6 - 1 / 30 - 0.2, timing, options).pose.offsetX -
    sampleWhipEntrance(0.2).offsetX,
  ) < 1e-6)
})

test('Whip Slide slices tile the viewport without gaps or sampling outside the source', () => {
  for (let frame = 0; frame <= 15; frame += 0.25) {
    for (const blurShift of [-0.08, 0, 0.08]) {
      const slices = whipSlices(300, sampleWhipEntrance(frame / 30), blurShift)
      assert.ok(Math.abs(slices[0]!.x0 + 150) < 1e-4)
      assert.ok(Math.abs(slices.at(-1)!.x1 - 150) < 1e-4)
      slices.forEach((slice, index) => {
        assert.ok(slice.u0 >= 0 && slice.u1 <= 1 && slice.u1 > slice.u0)
        if (index > 0) assert.ok(Math.abs(slice.x0 - slices[index - 1]!.x1) < 1e-4)
      })
    }
  }
  const settled = whipSlices(300, sampleWhipEntrance(0.5))
  assert.equal(settled.length, 1)
  assert.deepEqual(settled[0], { x0: -150, x1: 150, u0: 0, u1: 1, mirrored: false })
})

test('Whip Slide clipping stays inside portrait, landscape, and square canvases', () => {
  const canvases = [
    { width: 1080, height: 1920 },
    { width: 1920, height: 1080 },
    { width: 1080, height: 1080 },
  ]
  for (const canvas of canvases) {
    for (const rotationDeg of [0, 37, 90]) {
      const points = whipClipPolygon({
        x: -100, y: 120, width: 500, height: 700, rotationDeg, skewXDeg: 8, skewYDeg: -4,
      }, canvas)
      for (const point of points) {
        assert.ok(point.x >= -1e-6 && point.x <= canvas.width + 1e-6)
        assert.ok(point.y >= -1e-6 && point.y <= canvas.height + 1e-6)
      }
    }
  }
  assert.deepEqual(whipClipPolygon({ x: -50, y: -50, width: 10, height: 10 }, { width: 100, height: 100 }), [])
})

test('Studio Whip Slide adapter honours saved settings, delay, and end animation toggle', () => {
  assert.equal(STUDIO_ELEMENT_WHIP.id, 'whip-slide')
  assert.equal(STUDIO_ELEMENT_WHIP_DEFAULTS.animationId, STUDIO_ELEMENT_WHIP.id)
  const timing = {
    settings: { ...STUDIO_ELEMENT_WHIP_DEFAULTS, durationMs: 500 },
    timelineTimeSeconds: 4,
    layerStartSeconds: 4,
    layerDurationSeconds: 3,
  }
  assert.equal(sampleStudioWhipFrame(timing)?.phase, 'entrance')
  assert.equal(sampleStudioWhipFrame({ ...timing, timelineTimeSeconds: 4.5 })?.phase, 'hold')
  assert.equal(sampleStudioWhipFrame({ ...timing, timelineTimeSeconds: 4.2, settings: { ...timing.settings, delayMs: 500 } })?.phase, 'hold')
  assert.equal(sampleStudioWhipFrame({ ...timing, timelineTimeSeconds: 6.99 })?.phase, 'hold')
  assert.equal(sampleStudioWhipFrame({ ...timing, timelineTimeSeconds: 6.99, animateAtEnd: true })?.phase, 'exit')
  assert.equal(sampleStudioWhipFrame({ ...timing, timelineTimeSeconds: 6.99, animateAtEnd: true, entranceOnly: true })?.phase, 'hold')
})

function mockContext(name: string, log: string[]): Ctx2D<string> {
  const values: Record<string, unknown> = {
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    filter: 'none',
    fillStyle: '#000000',
  }
  return new Proxy(values, {
    get(target, key: string) {
      if (key in target) return target[key]
      return (...args: unknown[]) => log.push(name + ':' + key + ':' + String(args[0] ?? ''))
    },
    set(target, key: string, value: unknown) {
      target[key] = value
      return true
    },
  }) as unknown as Ctx2D<string>
}

test('Whip Slide renderer uses two distinct scratch surfaces and 16 horizontal smear samples', () => {
  const log: string[] = []
  const scratchSurfaces = ['slot-0', 'slot-1']
  const element: ElementGeometry = Object.freeze({
    x: 0, y: 0, width: 320, height: 180, opacity: 1, cornerRadius: 8,
  })
  const sample = sampleWhipSlide(0, { start: 0, duration: 2 })
  const scratches = new Map<0 | 1, { surface: string; ctx: Ctx2D<string> }>()
  drawWhipSlide({
    ctx: mockContext('main', log),
    source: 'image',
    sourceWidth: 640,
    sourceHeight: 360,
    element,
    canvas: { width: 320, height: 180 },
    sample,
    createScratch: (width, height, slot) => {
      assert.equal(width, 320)
      assert.equal(height, 180)
      const existing = scratches.get(slot)
      if (existing) return existing
      const scratch = { surface: scratchSurfaces[slot], ctx: mockContext('scratch-' + slot, log) }
      scratches.set(slot, scratch)
      return scratch
    },
  })
  assert.notEqual(scratches.get(0)?.surface, scratches.get(1)?.surface)
  const sourceDraws = log.filter(entry => entry.startsWith('scratch-0:drawImage:image'))
  assert.equal(sourceDraws.length, WHIP_DEFAULTS.blurSamples)
  assert.ok(log.some(entry => entry.startsWith('scratch-1:drawImage:slot-0')))
  assert.ok(log.some(entry => entry.startsWith('main:drawImage:slot-1')))
})

test('Whip Slide validates bad timing, invalid geometry, and aliased scratch surfaces', () => {
  assert.throws(() => sampleWhipSlide(Number.NaN, { start: 0, duration: 1 }))
  assert.throws(() => whipSlices(0, sampleWhipEntrance(0)))
  assert.throws(() => whipSlices(300, { offsetX: 0, scaleX: 0, blur: 0 }))
  const aliased = { surface: 'same', ctx: mockContext('same', []) }
  assert.throws(() => drawWhipSlide({
    ctx: mockContext('main', []),
    source: 'image',
    sourceWidth: 10,
    sourceHeight: 10,
    element: { x: 0, y: 0, width: 20, height: 20 },
    canvas: { width: 20, height: 20 },
    sample: sampleWhipSlide(0, { start: 0, duration: 1 }),
    createScratch: () => aliased,
  }))
})

test('Whip Slide defaults keep motion blur enabled with 16 samples', () => {
  assert.equal(WHIP_DEFAULTS.motionBlur, true)
  assert.equal(WHIP_DEFAULTS.blurSamples, 16)
})

test('Whip Slide preview sizes its hidden canvas from the visible element viewport', () => {
  // The canvas is display:none until the first rendered frame, but its parent
  // still has a measurable box. Sizing must use that parent viewport.
  assert.deepEqual(getWhipSlidePreviewPixelSize(320, 180, 1), {
    width: 320,
    height: 180,
    ratio: 1,
  })
  assert.deepEqual(getWhipSlidePreviewPixelSize(320, 180, 3), {
    width: 640,
    height: 360,
    ratio: 2,
  })
  assert.equal(getWhipSlidePreviewPixelSize(0, 180, 1), null)
  assert.equal(getWhipSlidePreviewPixelSize(320, Number.NaN, 1), null)
})
