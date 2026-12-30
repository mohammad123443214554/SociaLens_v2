import test from 'node:test'
import assert from 'node:assert/strict'
import { STUDIO_ELEMENT_RIPPLE, STUDIO_ELEMENT_RIPPLE_DEFAULTS, getStudioElementPreviewDurationMs, sampleStudioRippleFrame, sampleStudioRipplePreview, shouldUseRippleCanvas } from '../lib/studio/element-animation.ts'
import { RIPPLE_FRAGMENT_SHADER, RippleRenderer, sampleRippleAt } from '../lib/studio/ripple-animation.ts'

test('Ripple is registered as an independent element animation',()=>{
 assert.equal(STUDIO_ELEMENT_RIPPLE.id,'ripple')
 assert.equal(STUDIO_ELEMENT_RIPPLE.name,'Ripple')
 assert.equal(STUDIO_ELEMENT_RIPPLE_DEFAULTS.durationMs,1200)
 assert.equal(STUDIO_ELEMENT_RIPPLE_DEFAULTS.intensity,1)
})
test('MIT shader retains radial wave and settle equations',()=>{
 assert.match(RIPPLE_FRAGMENT_SHADER,/sin\(progress \* dist \* amplitude - progress \* speed\)/)
 assert.match(RIPPLE_FRAGMENT_SHADER,/\/ 30\.0 \* progress/)
 assert.match(RIPPLE_FRAGMENT_SHADER,/smoothstep\(0\.2, 1\.0, progress\)/)
 assert.match(RIPPLE_FRAGMENT_SHADER,/texture\(image, warpedUv\)/)
 assert.match(RIPPLE_FRAGMENT_SHADER,/texture\(image, uv\)/)
})
test('timeline sampler respects delay, enter, hold, reverse exit and hidden frames',()=>{
 const settings={...STUDIO_ELEMENT_RIPPLE_DEFAULTS,durationMs:1200,delayMs:200,speed:1,intensity:1,enabled:true}
 const sample=(time:number,animateAtEnd=true)=>sampleStudioRippleFrame({settings,animateAtEnd,timelineTimeSeconds:time,layerStartSeconds:1,layerDurationSeconds:3})
 const delay=sample(1.1);assert.equal(delay?.phase,'delay');assert.equal(shouldUseRippleCanvas(delay),false)
 const enter=sample(1.8);assert.equal(enter?.phase,'enter');assert.ok(Math.abs((enter?.pose.progress??0)-0.5)<1e-12);assert.equal(shouldUseRippleCanvas(enter),true)
 const hold=sample(2.5);assert.equal(hold?.phase,'hold');assert.equal(hold?.pose.progress,1);assert.equal(shouldUseRippleCanvas(hold),false)
 const exit=sample(2.9);assert.equal(exit?.phase,'exit');assert.ok((exit?.pose.progress??1)<1);assert.equal(shouldUseRippleCanvas(exit),true)
 assert.equal(sample(4)?.phase,'hidden');assert.equal(sample(2.5,false)?.phase,'hold')
})
test('preview duration respects delay and short clip limits',()=>{
 assert.ok(Math.abs(getStudioElementPreviewDurationMs({...STUDIO_ELEMENT_RIPPLE_DEFAULTS,durationMs:900,delayMs:150},4)-1050)<1e-9)
 assert.ok(getStudioElementPreviewDurationMs({...STUDIO_ELEMENT_RIPPLE_DEFAULTS,durationMs:1200,delayMs:500},0.55)<=550)
})
test('private preview uses the same progress curve and applies speed exactly once',()=>{
 assert.equal(sampleStudioRipplePreview(0.1,STUDIO_ELEMENT_RIPPLE_DEFAULTS).phase,'enter')
 assert.ok(Math.abs(sampleStudioRipplePreview(0.6,STUDIO_ELEMENT_RIPPLE_DEFAULTS).pose.progress-0.5)<1e-12)
 assert.equal(sampleStudioRipplePreview(1.2,STUDIO_ELEMENT_RIPPLE_DEFAULTS).phase,'hidden')
 const fast=sampleStudioRipplePreview(0.3,{...STUDIO_ELEMENT_RIPPLE_DEFAULTS,durationMs:1200,speed:2})
 assert.equal(fast.phase,'enter')
 assert.ok(Math.abs(fast.pose.progress-0.5)<1e-12)
 assert.equal(sampleStudioRipplePreview(0.6,{...STUDIO_ELEMENT_RIPPLE_DEFAULTS,durationMs:1200,speed:2}).phase,'hidden')
})
test('speed and intensity are clamped and short clips fit both passes',()=>{
 const sample=sampleRippleAt(0.05,{start:0,duration:0.2},{duration:1.2,delay:0,speed:4,intensity:3,animateAtEnd:true})
 assert.equal(sample.phase,'enter');assert.ok(sample.pose.intensity<=2);assert.ok(sample.pose.progress>=0&&sample.pose.progress<=1)
})


// Chromium/SwiftShader verification is enabled by the GitHub quality workflow.
// It compiles the actual WebGL2 shader and checks rendered pixels, not just strings.
if (process.env.RUN_RIPPLE_PIXEL_TESTS === '1') {
  const { readFileSync } = await import('node:fs')
  const { createRequire, stripTypeScriptTypes } = await import('node:module')
  const require = createRequire(import.meta.url)
  const chromium = require('playwright').chromium
  const source = readFileSync(new URL('../lib/studio/ripple-animation.ts', import.meta.url), 'utf8')
  const browserCode = stripTypeScriptTypes(source).replace(/^export /gm, '')
  const browser = await chromium.launch({
    headless: true,
    args: [
      '--no-sandbox',
      '--enable-webgl',
      '--ignore-gpu-blocklist',
      '--use-gl=angle',
      '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader',
    ],
  })
  try {
    const page = await browser.newPage()
    await page.setContent('<!doctype html><html><body></body></html>')
    await page.addScriptTag({ content: browserCode })
    const result = await page.evaluate(() => {
      const probe = document.createElement('canvas')
      const gl = probe.getContext('webgl2')
      if (!gl) return { webgl2: false }

      const source = document.createElement('canvas')
      source.width = 128
      source.height = 128
      const sourceContext = source.getContext('2d')
      if (!sourceContext) throw new Error('2D source canvas unavailable')
      for (let y = 0; y < 128; y += 8) {
        for (let x = 0; x < 128; x += 8) {
          sourceContext.fillStyle = ((x / 8 + y / 8) % 2) ? '#f21e70' : '#16c9e8'
          sourceContext.fillRect(x, y, 8, 8)
        }
      }

      const renderer = new RippleRenderer()
      const draw = (sample) => {
        const canvas = document.createElement('canvas')
        canvas.width = canvas.height = 128
        const ctx = canvas.getContext('2d', { willReadFrequently: true })
        if (!ctx) throw new Error('2D output canvas unavailable')
        const status = renderer.render({
          ctx,
          source,
          sourceWidth: 128,
          sourceHeight: 128,
          element: { x: 0, y: 0, width: 128, height: 128 },
          canvas: { width: 128, height: 128 },
          sample,
          pixelRatio: 1,
        })
        return { status, pixels: Array.from(ctx.getImageData(0, 0, 128, 128).data) }
      }
      const staticFrame = draw({ visible: true, phase: 'hold', pose: { progress: 1, intensity: 1 } })
      const startFrame = draw({ visible: true, phase: 'enter', pose: { progress: 0, intensity: 1 } })
      const middleFrame = draw({ visible: true, phase: 'enter', pose: { progress: 0.5, intensity: 1 } })
      const endFrame = draw({ visible: true, phase: 'enter', pose: { progress: 1, intensity: 1 } })
      const zeroIntensity = draw({ visible: true, phase: 'enter', pose: { progress: 0.5, intensity: 0 } })
      const changedPixels = (a, b) => {
        let changed = 0
        for (let i = 0; i < a.length; i += 4) {
          if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 12) changed++
        }
        return changed
      }
      renderer.dispose()
      const rebuilt = new RippleRenderer()
      const afterDispose = (() => {
        const canvas = document.createElement('canvas')
        canvas.width = canvas.height = 128
        const ctx = canvas.getContext('2d')
        const status = rebuilt.render({
          ctx, source, sourceWidth: 128, sourceHeight: 128,
          element: { x: 0, y: 0, width: 128, height: 128 },
          canvas: { width: 128, height: 128 },
          sample: { visible: true, phase: 'enter', pose: { progress: 0.5, intensity: 1 } },
          pixelRatio: 1,
        })
        return { status, pixels: Array.from(ctx.getImageData(0, 0, 128, 128).data) }
      })()
      rebuilt.dispose()
      return {
        webgl2: true,
        startStatus: startFrame.status,
        middleStatus: middleFrame.status,
        endStatus: endFrame.status,
        zeroStatus: zeroIntensity.status,
        afterDisposeStatus: afterDispose.status,
        startDifference: changedPixels(startFrame.pixels, staticFrame.pixels),
        middleDifference: changedPixels(middleFrame.pixels, staticFrame.pixels),
        endDifference: changedPixels(endFrame.pixels, staticFrame.pixels),
        zeroDifference: changedPixels(zeroIntensity.pixels, staticFrame.pixels),
        rebuildDifference: changedPixels(afterDispose.pixels, staticFrame.pixels),
      }
    })

    assert.equal(result.webgl2, true, 'Chromium must provide WebGL2')
    assert.equal(result.startStatus, 'animated')
    assert.equal(result.middleStatus, 'animated')
    assert.equal(result.endStatus, 'animated')
    assert.equal(result.zeroStatus, 'static')
    assert.equal(result.afterDisposeStatus, 'animated')
    assert.ok(result.startDifference <= 2, 'Ripple starts on the original image')
    assert.ok(result.middleDifference > 100, 'Middle frame visibly distorts source pixels')
    assert.ok(result.endDifference <= 2, 'Ripple settles back to the original image')
    assert.equal(result.zeroDifference, 0, 'Zero intensity bypasses distortion')
    assert.ok(result.rebuildDifference > 100, 'Renderer works again after disposal and rebuild')
    console.log('Ripple WebGL2 pixel checks passed:', JSON.stringify(result))
  } finally {
    await browser.close()
  }
}
