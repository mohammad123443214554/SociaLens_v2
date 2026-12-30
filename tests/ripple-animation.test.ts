import test from 'node:test'
import assert from 'node:assert/strict'
import { STUDIO_ELEMENT_RIPPLE, STUDIO_ELEMENT_RIPPLE_DEFAULTS, getStudioElementPreviewDurationMs, sampleStudioRippleFrame, sampleStudioRipplePreview, shouldUseRippleCanvas } from '../lib/studio/element-animation.ts'
import { RIPPLE_FRAGMENT_SHADER, sampleRippleAt } from '../lib/studio/ripple-animation.ts'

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
