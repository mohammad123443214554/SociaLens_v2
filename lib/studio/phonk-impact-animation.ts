/**
 * Phonk Impact — deterministic punch, bass shake and motion blur.
 * Adapted from MIT-licensed Punch Zoom / Impact Shake concepts in vjeux/video-editor.
 * Source bounds are solved per frame so all four element corners remain visible.
 */
import type { FrameSample, Pose } from './zoom-swing-animation.ts'

export interface PhonkImpactOptions {
  duration:number; delay?:number; speed?:number; intensity?:number;
  animateAtEnd?:boolean; entranceOnly?:boolean; elementAspect?:number; motionBlur?:boolean;
}
export interface PhonkImpactTiming { start:number; duration:number }
const clamp=(v:number,a:number,b:number)=>Math.min(b,Math.max(a,v))
const fract=(v:number)=>v-Math.floor(v)
const finite=(v:number,n:string)=>{if(!Number.isFinite(v))throw new RangeError(n+' must be finite')}
const positive=(v:number,n:string)=>{if(!Number.isFinite(v)||v<=0)throw new RangeError(n+' must be > 0')}
function hash11(value:number):number{let p=fract(value*0.1031);p*=p+33.33;p*=p+p;return fract(p)}
function noise1(value:number):number{const base=Math.floor(value),part=fract(value),smooth=part*part*(3-2*part);return (hash11(base)*(1-smooth)+hash11(base+1)*smooth)*2-1}

export function samplePhonkImpactPose(progress:number,intensity=1,elementAspect=1):Pose{
  finite(progress,'progress');finite(intensity,'intensity');finite(elementAspect,'elementAspect')
  const p=clamp(progress,0,1),power=clamp(intensity,0,2),aspect=clamp(elementAspect,0.05,20)
  if(p>=1)return {scale:1,offsetY:0,offsetX:0,rotationDeg:0,blur:0}
  const time=p*0.72,envelope=Math.exp(-5.8*time)
  const spring=1-Math.exp(-8.5*time)*Math.cos(2*Math.PI*3.2*time)
  const rawScale=0.93+0.07*clamp(spring,0,1)
  const t=time*22
  const offsetX=(noise1(t)+0.5*noise1(t*2.3+11))*0.0045*power*envelope
  const offsetY=(noise1(t+37.1)+0.5*noise1(t*2.3+53))*0.0055*power*envelope
  const rotationDeg=noise1(t+71.3)*0.35*power*envelope
  const angle=Math.abs(rotationDeg)*Math.PI/180
  const c=Math.abs(Math.cos(angle)),s=Math.abs(Math.sin(angle))
  const safeX=(1-2*Math.abs(offsetX))/Math.max(c+s/aspect,1e-6)
  const safeY=(1-2*Math.abs(offsetY))/Math.max(c+s*aspect,1e-6)
  return {scale:clamp(Math.min(rawScale,safeX,safeY,1),0.1,1),offsetX,offsetY,rotationDeg,blur:0.0038*power*envelope}
}
function neutral(phase:FrameSample['phase']):FrameSample{const pose:Pose={scale:1,offsetY:0,offsetX:0,rotationDeg:0,blur:0};return {visible:phase!=='hidden',phase,pose,blurPoses:[pose]}}
function moving(progress:number,phase:'entrance'|'exit',intensity:number,aspect:number,blur:boolean):FrameSample{
 const pose=samplePhonkImpactPose(progress,intensity,aspect)
 const blurPoses=blur?Array.from({length:7},(_,i)=>samplePhonkImpactPose(clamp(progress+(i-3)*0.012*(phase==='exit'?-1:1),0,1),intensity,aspect)):[pose]
 return {visible:true,phase,pose,blurPoses}
}
export function samplePhonkImpactAt(time:number,timing:PhonkImpactTiming,options:PhonkImpactOptions):FrameSample{
 finite(time,'time');finite(timing.start,'timing.start');positive(timing.duration,'timing.duration');positive(options.duration,'duration')
 const speed=clamp(options.speed??1,0.1,4),delay=Math.max(0,options.delay??0)
 const intensity=clamp(options.intensity??1,0,2),aspect=clamp(options.elementAspect??1,0.05,20)
 const local=time-timing.start
 if(local< -1e-9||local>=timing.duration-1e-9)return neutral('hidden')
 const safeDelay=Math.min(delay,Math.max(0,timing.duration-0.05))
 if(local<safeDelay-1e-9)return neutral('hold')
 const pass=Math.max(0.05,options.duration/speed)
 const exit=options.animateAtEnd===true&&options.entranceOnly!==true
 const fit=Math.min(1,Math.max(0,timing.duration-safeDelay)/Math.max(1e-9,pass*(exit?2:1)))
 const enterDuration=pass*fit,exitDuration=exit?pass*fit:0
 const blur=options.motionBlur!==false
 if(enterDuration>0&&local-safeDelay<enterDuration-1e-9)return moving(clamp((local-safeDelay)/enterDuration,0,1),'entrance',intensity,aspect,blur)
 const exitStart=timing.duration-exitDuration
 if(exitDuration>0&&local>=exitStart-1e-9)return moving(1-clamp((local-exitStart)/exitDuration,0,1),'exit',intensity,aspect,blur)
 return neutral('hold')
}
