/**
 * Phonk Beat — port of the original beat-driven motion from
 * fu-nk-labo/montagem-remotion-kit (MIT). Source:
 * src/lib/beat.ts, src/compositions/MontagemVisualizer.tsx,
 * src/components/BeatImage.tsx and src/components/Flash.tsx.
 *
 * The beat pulse, bar pulse, shake, scale, rotation and flash equations below
 * are kept source-faithful. Pixel offsets are normalised to the selected
 * element's 760px reference width so the same motion scales with Studio layers.
 */
import type { FrameSample, Pose } from './zoom-swing-animation.ts'

export interface PhonkImpactOptions {
  duration: number; delay?: number; speed?: number; intensity?: number; bpm?: number
  animateAtEnd?: boolean; entranceOnly?: boolean; elementAspect?: number; motionBlur?: boolean
}
export interface PhonkImpactTiming { start: number; duration: number }
const clamp=(value:number,min:number,max:number)=>Math.min(max,Math.max(min,value))
const finite=(value:number,name:string)=>{if(!Number.isFinite(value))throw new RangeError(name+' must be finite')}
const positive=(value:number,name:string)=>{if(!Number.isFinite(value)||value<=0)throw new RangeError(name+' must be > 0')}

// Original Remotion source: src/lib/beat.ts.
export const secondsPerBeat=(bpm:number)=>60/bpm
export const beatIndexAtTime=(timeSeconds:number,bpm:number)=>Math.floor(timeSeconds/secondsPerBeat(bpm))
export const beatProgress=(timeSeconds:number,bpm:number)=>{
  const beat=secondsPerBeat(bpm)
  return (timeSeconds%beat)/beat
}
export const beatPulse=(timeSeconds:number,bpm:number,sharpness=3)=>{
  const progress=beatProgress(timeSeconds,bpm)
  const attack=Math.exp(-progress*sharpness*5)
  const secondKick=Math.exp(-Math.max(0,progress-0.5)*sharpness*8)*0.22
  return Math.min(1,attack+secondKick)
}
export const barPulse=(timeSeconds:number,bpm:number,beatsPerBar=4)=>{
  const beat=secondsPerBeat(bpm)
  const barProgress=(timeSeconds%(beat*beatsPerBar))/(beat*beatsPerBar)
  return Math.exp(-barProgress*16)
}
export const shakeFromBeat=(timeSeconds:number,bpm:number,amount:number)=>{
  const pulse=beatPulse(timeSeconds,bpm)
  return {
    x:Math.sin(timeSeconds*79)*amount*pulse,
    y:Math.cos(timeSeconds*63)*amount*pulse,
    rotate:Math.sin(timeSeconds*41)*amount*0.06*pulse,
  }
}
const SOURCE_MOTION=Object.freeze({baseScale:1,beatScale:0.09,shakePx:18,flashOpacity:0.55,referenceImageWidth:760})

/** Source-kit BeatImage transform plus the Flash component's radial intensity. */
export function samplePhonkImpactPose(timeSeconds:number,bpm=160,intensity=1,speed=1):Pose{
  finite(timeSeconds,'timeSeconds');positive(bpm,'bpm');finite(intensity,'intensity');positive(speed,'speed')
  const sourceTime=Math.max(0,timeSeconds)*speed
  const strength=Math.max(0,intensity)
  const beat=beatPulse(sourceTime,bpm)
  const bar=barPulse(sourceTime,bpm)
  const shake=shakeFromBeat(sourceTime,bpm,SOURCE_MOTION.shakePx*strength)
  const flash=Math.min(SOURCE_MOTION.flashOpacity,beat*strength*SOURCE_MOTION.flashOpacity)
  return {
    scale:SOURCE_MOTION.baseScale+beat*SOURCE_MOTION.beatScale*strength+bar*0.04,
    offsetX:shake.x/SOURCE_MOTION.referenceImageWidth,
    offsetY:shake.y/SOURCE_MOTION.referenceImageWidth,
    rotationDeg:shake.rotate,blur:0,flash,allowOverflow:true,
  }
}
function neutral(phase:FrameSample['phase']):FrameSample{
  const pose:Pose={scale:1,offsetY:0,offsetX:0,rotationDeg:0,blur:0,flash:0}
  return {visible:phase!=='hidden',phase,pose,blurPoses:[pose]}
}
function moving(timeSeconds:number,beatAnchor:number,phase:'entrance'|'exit',options:PhonkImpactOptions):FrameSample{
  const speed=clamp(options.speed??1,0.1,4)
  // Remotion's composition feeds absolute video time into beatPulse. Keep that
  // beat phase in Studio; speed only scales time after the entrance begins.
  const sourceTime=beatAnchor+Math.max(0,timeSeconds-beatAnchor)*speed
  const pose=samplePhonkImpactPose(sourceTime,options.bpm??160,options.intensity??1)
  return {visible:true,phase,pose,blurPoses:[pose]}
}
/** Samples the source beat animation on absolute Studio timeline time. */
export function samplePhonkImpactAt(time:number,timing:PhonkImpactTiming,options:PhonkImpactOptions):FrameSample{
  finite(time,'time');finite(timing.start,'timing.start');positive(timing.duration,'timing.duration');positive(options.duration,'duration')
  const speed=clamp(options.speed??1,0.1,4)
  const delay=Math.max(0,options.delay??0)
  const local=time-timing.start
  if(local< -1e-9||local>=timing.duration-1e-9)return neutral('hidden')
  const safeDelay=Math.min(delay,Math.max(0,timing.duration-0.05))
  if(local<safeDelay-1e-9)return neutral('hold')
  const requestedPass=Math.max(0.05,options.duration/speed)
  const hasExit=options.animateAtEnd===true&&options.entranceOnly!==true
  const available=Math.max(0.05,timing.duration-safeDelay)
  const fit=Math.min(1,available/(requestedPass*(hasExit?2:1)))
  const passDuration=requestedPass*fit
  const entranceStart=safeDelay
  const beatAnchor=timing.start+safeDelay
  const exitDuration=hasExit?passDuration:0
  const exitStart=timing.duration-exitDuration
  if(local>=entranceStart-1e-9&&local<entranceStart+passDuration-1e-9)
    return moving(time,beatAnchor,'entrance',options)
  if(hasExit&&local>=exitStart-1e-9)
    return moving(time,beatAnchor,'exit',options)
  return neutral('hold')
}
