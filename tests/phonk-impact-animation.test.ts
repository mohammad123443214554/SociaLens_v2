import test from 'node:test'
import assert from 'node:assert/strict'
import { STUDIO_ELEMENT_PHONK_IMPACT, STUDIO_ELEMENT_PHONK_IMPACT_DEFAULTS, getStudioElementPreviewDurationMs, sampleStudioElementFrame } from '../lib/studio/element-animation.ts'
import { samplePhonkImpactPose } from '../lib/studio/phonk-impact-animation.ts'

test('Phonk Impact registers with its stable id and default duration',()=>{
 assert.equal(STUDIO_ELEMENT_PHONK_IMPACT.id,'phonk-impact')
 assert.equal(STUDIO_ELEMENT_PHONK_IMPACT.name,'Phonk Impact')
 assert.equal(STUDIO_ELEMENT_PHONK_IMPACT_DEFAULTS.durationMs,720)
})

test('preview duration respects saved delay and duration',()=>{
 assert.ok(Math.abs(getStudioElementPreviewDurationMs({...STUDIO_ELEMENT_PHONK_IMPACT_DEFAULTS,durationMs:800,delayMs:150},4)-950)<1e-9)
})

test('impact motion is deterministic and returns to its unchanged pose',()=>{
 const pose=samplePhonkImpactPose(0.12,1,9/16)
 assert.deepEqual(pose,samplePhonkImpactPose(0.12,1,9/16))
 assert.ok(pose.scale<1 && pose.scale>=0.9)
 assert.notEqual(pose.offsetX,0); assert.notEqual(pose.offsetY,0)
 assert.notEqual(pose.rotationDeg,0); assert.ok((pose.blur??0)>0)
 assert.deepEqual(samplePhonkImpactPose(1),{scale:1,offsetY:0,offsetX:0,rotationDeg:0,blur:0})
})

test('all animated corners stay inside portrait, square and landscape frames',()=>{
 for(const aspect of [9/16,1,16/9]) for(const intensity of [0.5,1,2]) for(let i=0;i<=100;i++){
  const pose=samplePhonkImpactPose(i/100,intensity,aspect)
  const angle=Math.abs((pose.rotationDeg??0)*Math.PI/180),c=Math.abs(Math.cos(angle)),s=Math.abs(Math.sin(angle))
  const halfW=pose.scale*(c/2+s/(2*aspect))+Math.abs(pose.offsetX??0)
  const halfH=pose.scale*(c/2+s*aspect/2)+Math.abs(pose.offsetY??0)
  assert.ok(halfW<=0.5+1e-9,'horizontal source edge must remain visible')
  assert.ok(halfH<=0.5+1e-9,'vertical source edge must remain visible')
 }
})

test('timeline supports delay, entrance, settled hold, reversed exit and hidden phase',()=>{
 const settings={...STUDIO_ELEMENT_PHONK_IMPACT_DEFAULTS,durationMs:720,delayMs:200,speed:1,intensity:1,enabled:true}
 const sample=(time:number,animateAtEnd=true)=>sampleStudioElementFrame({settings,animateAtEnd,timelineTimeSeconds:time,layerStartSeconds:1,layerDurationSeconds:5,elementAspect:9/16})
 assert.equal(sample(1.1)?.phase,'hold')
 const enter=sample(1.25); assert.equal(enter?.phase,'entrance'); assert.ok((enter?.pose.scale??1)<1); assert.ok((enter?.blurPoses.length??0)>1)
 assert.equal(sample(2)?.phase,'hold')
 assert.equal(sample(5.65)?.phase,'exit')
 assert.equal(sample(5.65,false)?.phase,'hold')
 assert.equal(sample(6)?.phase,'hidden')
})