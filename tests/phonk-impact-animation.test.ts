import test from 'node:test'
import assert from 'node:assert/strict'
import { STUDIO_ELEMENT_PHONK_IMPACT, STUDIO_ELEMENT_PHONK_IMPACT_DEFAULTS, getStudioElementPreviewDurationMs, sampleStudioElementFrame } from '../lib/studio/element-animation.ts'
import { barPulse, beatIndexAtTime, beatProgress, beatPulse, samplePhonkImpactPose, shakeFromBeat } from '../lib/studio/phonk-impact-animation.ts'

const assertPoseClose = (actual: ReturnType<typeof samplePhonkImpactPose> | undefined, expected: ReturnType<typeof samplePhonkImpactPose>) => {
  assert.ok(actual)
  for (const key of ['scale','offsetX','offsetY','rotationDeg','blur','flash'] as const) {
    assert.ok(Math.abs((actual[key] ?? 0) - (expected[key] ?? 0)) < 1e-12, key + ' should match source pose')
  }
  assert.equal(actual.allowOverflow, expected.allowOverflow)
}

test('Phonk Beat is registered with the source kit BPM default',()=>{
  assert.equal(STUDIO_ELEMENT_PHONK_IMPACT.id,'phonk-impact')
  assert.equal(STUDIO_ELEMENT_PHONK_IMPACT.name,'Phonk Beat')
  assert.equal(STUDIO_ELEMENT_PHONK_IMPACT_DEFAULTS.durationMs,1500)
  assert.equal(STUDIO_ELEMENT_PHONK_IMPACT_DEFAULTS.bpm,160)
})
test('beat timing matches the Remotion source formulas',()=>{
  assert.equal(beatIndexAtTime(0.75,160),2)
  assert.ok(Math.abs(beatProgress(0.1875,160)-0.5)<1e-12)
  assert.equal(beatPulse(0,160),1)
  assert.equal(barPulse(0,160),1)
  const pulse=beatPulse(0.2,160)
  assert.deepEqual(shakeFromBeat(0.2,160,18),{
    x:Math.sin(0.2*79)*18*pulse,
    y:Math.cos(0.2*63)*18*pulse,
    rotate:Math.sin(0.2*41)*18*0.06*pulse,
  })
})
test('beat pose uses source scale, shake, rotation and flash values',()=>{
  const pose=samplePhonkImpactPose(0,160,1)
  assert.ok(Math.abs(pose.scale-1.13)<1e-12)
  assert.equal(pose.offsetX,0)
  assert.equal(pose.offsetY,18/760)
  assert.equal(pose.rotationDeg,0)
  assert.equal(pose.flash,0.55)
  assert.equal(pose.allowOverflow,true)
  assert.notEqual(samplePhonkImpactPose(0.2,160,1).rotationDeg,0)
})
test('BPM and speed change actual beat pulse timing',()=>{
  assert.equal(beatPulse(60/160,160),1)
  assert.equal(beatPulse((60/160)*2,160),1)
  assert.notEqual(samplePhonkImpactPose(0.12,160,1).scale,samplePhonkImpactPose(0.12,110,1).scale)
  assert.notEqual(samplePhonkImpactPose(0.12,160,1,2).scale,samplePhonkImpactPose(0.12,160,1,1).scale)
})
test('preview duration respects saved delay and duration',()=>{
  assert.ok(Math.abs(getStudioElementPreviewDurationMs({...STUDIO_ELEMENT_PHONK_IMPACT_DEFAULTS,durationMs:800,delayMs:150},4)-950)<1e-9)
})
test('legacy phonk-impact projects play Beat Impact',()=>{
  const at=(animationId:string)=>sampleStudioElementFrame({settings:{...STUDIO_ELEMENT_PHONK_IMPACT_DEFAULTS,animationId},timelineTimeSeconds:1.2,layerStartSeconds:1,layerDurationSeconds:5})
  assert.deepEqual(at('phonk-impact'),at('beat-impact'))
})
