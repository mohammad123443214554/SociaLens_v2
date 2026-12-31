import {
  normalizeTextAnimationSettings,
  type TextAnimationDefinition,
  type TextAnimationSample,
  type TextAnimationSettings,
} from './animation-engine.ts'
import {
  KEYFRAMES,
  sampleAt,
  type FrameSample,
} from './zoom-swing-animation.ts'
import { WHIP_DEFAULTS, sampleWhipSlide, type WhipSample } from './whip-slide-animation.ts'
import { MOTION_IDS, sampleMotion } from './motion-pack.ts'
import { samplePhonkImpactAt } from './phonk-impact-animation.ts'
import { sampleRippleAt, sampleRipplePreview, type RippleSample } from './ripple-animation.ts'
import {
  fromStudioSettings,
  sampleOldTv,
  sampleOldTvPreview,
  type OldTvSample,
  type OldTvSettings,
} from './old-tv-animation.ts'


/** The legacy animation id is retained so previously saved Studio projects migrate safely. */
export const STUDIO_ELEMENT_ZOOM: TextAnimationDefinition = {
  id: 'shake-zoom',
  name: 'Zoom Swing',
  description: 'A measured close-up zoom with a damped vertical swing, clipped to the canvas.',
  category: 'Popular',
  mode: 'loop',
  defaultDurationMs: 1000,
  defaultEasing: 'linear',
  compositing: 'replace',
  keyframes: KEYFRAMES.map(([frame, scale, offsetY]) => ({
    at: frame / 30,
    scaleX: scale,
    scaleY: scale,
    translateY: offsetY * 100,
  })),
}

/** A separate element animation; the legacy Zoom Swing id is preserved. */
export const STUDIO_ELEMENT_WHIP: TextAnimationDefinition = {
  id: 'whip-slide',
  name: 'Whip Slide',
  description: 'A fast horizontal whip with mirrored image slices and directional smear.',
  category: 'Popular',
  mode: 'loop',
  defaultDurationMs: 500,
  defaultEasing: 'linear',
  compositing: 'replace',
  keyframes: [{ at: 0 }, { at: 1 }],
}

/** Phonk-style punch, controlled bass shake and motion blur. */
export const STUDIO_ELEMENT_PHONK_IMPACT: TextAnimationDefinition = {
  id:'phonk-impact', name:'Phonk Beat',
  description:'Beat-synchronised bounce zoom, impact shake, rotation and flash from the Montagem Remotion Kit.',
  category:'Popular', mode:'loop', defaultDurationMs:1500, defaultEasing:'linear',
  compositing:'replace', keyframes:[{at:0},{at:1}],
}
export const STUDIO_ELEMENT_PHONK_IMPACT_DEFAULTS = normalizeTextAnimationSettings({
  animationId:STUDIO_ELEMENT_PHONK_IMPACT.id, durationMs:STUDIO_ELEMENT_PHONK_IMPACT.defaultDurationMs,
  delayMs:0, repeatCount:1, direction:'normal', easing:'linear', speed:1, intensity:1, bpm:160, enabled:true,
})

/** Concentric water-like ripple distortion adapted from the MIT GL Transitions Ripple shader. */
export const STUDIO_ELEMENT_RIPPLE: TextAnimationDefinition = {
  id: 'ripple', name: 'Ripple',
  description: 'Concentric image ripples spread from the centre, distort the picture, and settle back to the original.',
  category: 'Popular', mode: 'loop', defaultDurationMs: 1200,
  defaultEasing: 'linear', compositing: 'replace', keyframes: [{ at: 0 }, { at: 1 }],
}
export const STUDIO_ELEMENT_RIPPLE_DEFAULTS = normalizeTextAnimationSettings({
  animationId: STUDIO_ELEMENT_RIPPLE.id, durationMs: STUDIO_ELEMENT_RIPPLE.defaultDurationMs,
  delayMs: 0, repeatCount: 1, direction: 'normal', easing: 'linear', speed: 1, intensity: 1, enabled: true,
})

/** Canva Old TV CRT switch-on, measured from the supplied 30 fps recording. */
export const STUDIO_ELEMENT_OLD_TV: TextAnimationDefinition = {
  id: 'old-tv',
  name: 'Old TV',
  description: 'A CRT power-on effect: a tiny dot expands into a curved, colour-fringed picture and settles.',
  category: 'Popular',
  mode: 'loop',
  defaultDurationMs: 1000,
  defaultEasing: 'linear',
  compositing: 'replace',
  keyframes: [{ at: 0 }, { at: 1 }],
}

export const STUDIO_ELEMENT_OLD_TV_DEFAULTS = normalizeTextAnimationSettings({
  animationId: STUDIO_ELEMENT_OLD_TV.id,
  durationMs: STUDIO_ELEMENT_OLD_TV.defaultDurationMs,
  delayMs: 0,
  repeatCount: 1,
  direction: 'normal',
  easing: 'linear',
  speed: 1,
  intensity: 1,
  enabled: true,
})

export const STUDIO_ELEMENT_WHIP_DEFAULTS = normalizeTextAnimationSettings({
  animationId: STUDIO_ELEMENT_WHIP.id,
  durationMs: STUDIO_ELEMENT_WHIP.defaultDurationMs,
  delayMs: 0,
  repeatCount: 1,
  direction: 'normal',
  easing: 'linear',
  speed: 1,
  intensity: 1,
  enabled: true,
})

/**
 * Return the isolated demo-preview duration without changing the project clock.
 * The requested animation is clamped to the element's remaining timeline length.
 */
export function getStudioElementPreviewDurationMs(
  settings: Partial<TextAnimationSettings> | null | undefined,
  layerDurationSeconds: number,
): number {
  const normalized = normalizeTextAnimationSettings(settings)
  const defaultDurationMs = normalized.animationId === STUDIO_ELEMENT_RIPPLE.id
    ? STUDIO_ELEMENT_RIPPLE.defaultDurationMs
    : normalized.animationId === STUDIO_ELEMENT_PHONK_IMPACT.id
      ? STUDIO_ELEMENT_PHONK_IMPACT.defaultDurationMs
    : normalized.animationId === STUDIO_ELEMENT_OLD_TV.id
      ? STUDIO_ELEMENT_OLD_TV.defaultDurationMs
      : normalized.animationId === STUDIO_ELEMENT_ZOOM.id
        ? STUDIO_ELEMENT_ZOOM.defaultDurationMs
        : STUDIO_ELEMENT_WHIP.defaultDurationMs
  const baseDurationMs = MOTION_IDS.includes(normalized.animationId || '') ? 900 : defaultDurationMs
  const layerDuration = Number.isFinite(layerDurationSeconds) ? Math.max(0, layerDurationSeconds) : 0
  const delaySeconds = Math.min(
    Math.max(0, (normalized.delayMs || 0) / 1000),
    Math.max(0, layerDuration - 0.05),
  )
  const remainingDuration = Math.max(0.05, layerDuration - delaySeconds)
  const speed = Math.max(0.1, normalized.speed || 1)
  const requestedCycle = Math.max(
    0.05,
    (normalized.durationMs || baseDurationMs) / 1000 / speed,
  )
  return (delaySeconds + Math.min(requestedCycle, remainingDuration)) * 1000
}

/** Special renderer is used only while a ripple wave is travelling through the image. */
export function shouldUseRippleCanvas(sample: RippleSample | null | undefined): boolean {
  return Boolean(sample?.visible && (sample.phase === 'enter' || sample.phase === 'exit'))
}
export function sampleStudioRippleFrame(input: {
  settings?: Partial<TextAnimationSettings> | null
  animateAtEnd?: boolean
  entranceOnly?: boolean
  timelineTimeSeconds: number
  layerStartSeconds: number
  layerDurationSeconds: number
}): RippleSample | null {
  const normalized = normalizeTextAnimationSettings(input.settings)
  if (!normalized.enabled || normalized.animationId !== STUDIO_ELEMENT_RIPPLE.id) return null
  return sampleRippleAt(input.timelineTimeSeconds, {
    start: Math.max(0, Number.isFinite(input.layerStartSeconds) ? input.layerStartSeconds : 0),
    duration: Math.max(0.001, Number.isFinite(input.layerDurationSeconds) ? input.layerDurationSeconds : 0),
  }, {
    duration: Math.max(0.05, (normalized.durationMs || STUDIO_ELEMENT_RIPPLE.defaultDurationMs) / 1000),
    delay: Math.max(0, (normalized.delayMs || 0) / 1000),
    speed: Math.max(0.1, normalized.speed || 1),
    intensity: normalized.intensity ?? 1,
    animateAtEnd: input.animateAtEnd,
    entranceOnly: input.entranceOnly,
  })
}
/** Private-clock demo preview; the editor's project playhead is not changed. */
export function sampleStudioRipplePreview(elapsedSeconds:number,settings?:Partial<TextAnimationSettings>|null):RippleSample {
  const normalized=normalizeTextAnimationSettings({...settings,animationId:STUDIO_ELEMENT_RIPPLE.id,durationMs:settings?.durationMs??STUDIO_ELEMENT_RIPPLE.defaultDurationMs,enabled:true})
  const delay=Math.max(0,(normalized.delayMs||0)/1000)
  const speed=Math.max(0.1,normalized.speed||1)
  const duration=Math.max(0.05,(normalized.durationMs||STUDIO_ELEMENT_RIPPLE.defaultDurationMs)/1000)
  return sampleRipplePreview(elapsedSeconds,{duration,delay,speed,intensity:normalized.intensity??1})
}

/** Use the special canvas only while Whip Slide is actually moving. */
export function shouldUseWhipSlideCanvas(sample: WhipSample | null | undefined): boolean {
  return Boolean(sample?.visible && (sample.phase === 'entrance' || sample.phase === 'exit'))
}

export function sampleStudioWhipFrame(input: {
  settings?: Partial<TextAnimationSettings> | null
  animateAtEnd?: boolean
  entranceOnly?: boolean
  timelineTimeSeconds: number
  layerStartSeconds: number
  layerDurationSeconds: number
  motionBlur?: boolean
}): WhipSample | null {
  const normalized = normalizeTextAnimationSettings(input.settings)
  if (!normalized.enabled || normalized.animationId !== STUDIO_ELEMENT_WHIP.id) return null

  const layerStart = Math.max(0, Number.isFinite(input.layerStartSeconds) ? input.layerStartSeconds : 0)
  const layerDuration = Math.max(0, Number.isFinite(input.layerDurationSeconds) ? input.layerDurationSeconds : 0)
  const delay = Math.max(0, (normalized.delayMs || 0) / 1000)
  const animationStart = layerStart + Math.min(delay, Math.max(0, layerDuration - 0.05))
  const remainingDuration = Math.max(0.05, layerStart + layerDuration - animationStart)

  if (input.timelineTimeSeconds < animationStart) {
    return { visible: true, phase: 'hold', pose: { offsetX: 0, scaleX: 1, blur: 0 } }
  }

  const speed = Math.max(0.1, normalized.speed || 1)
  const duration = Math.max(0.05, (normalized.durationMs || STUDIO_ELEMENT_WHIP.defaultDurationMs) / 1000 / speed)
  return sampleWhipSlide(
    input.timelineTimeSeconds,
    { start: animationStart, duration: remainingDuration },
    {
      entranceEnabled: true,
      exitEnabled: input.animateAtEnd === true && input.entranceOnly !== true,
      entranceDuration: duration,
      exitDuration: duration,
      fps: WHIP_DEFAULTS.fps,
      motionBlur: input.motionBlur !== false,
      blurSamples: WHIP_DEFAULTS.blurSamples,
    },
  )
}

/**
 * Map SociaLens' persisted element settings to Claude's measured Old TV
 * settings. The project format remains TextAnimationSettings; no migration
 * or per-layer data rewrite is required.
 */
export function getStudioOldTvSettings(
  settings?: Partial<TextAnimationSettings> | null,
  animateAtEnd = false,
  entranceOnly = false,
): OldTvSettings {
  const normalized = normalizeTextAnimationSettings({
    ...settings,
    animationId: STUDIO_ELEMENT_OLD_TV.id,
    durationMs: settings?.durationMs ?? STUDIO_ELEMENT_OLD_TV.defaultDurationMs,
    delayMs: settings?.delayMs ?? 0,
    speed: settings?.speed ?? 1,
    enabled: settings?.enabled ?? true,
  })
  return fromStudioSettings({
    type: 'old-tv',
    mode: animateAtEnd && !entranceOnly ? 'both' : 'enter',
    durationMs: normalized.durationMs ?? STUDIO_ELEMENT_OLD_TV.defaultDurationMs,
    delayMs: normalized.delayMs ?? 0,
    speed: normalized.speed ?? 1,
  })!
}

/** Timeline sampler used by both the editor playback and MP4 export. */
export function sampleStudioOldTvFrame(input: {
  settings?: Partial<TextAnimationSettings> | null
  animateAtEnd?: boolean
  timelineTimeSeconds: number
  layerStartSeconds: number
  layerDurationSeconds: number
}): OldTvSample | null {
  const normalized = normalizeTextAnimationSettings(input.settings)
  if (!normalized.enabled || normalized.animationId !== STUDIO_ELEMENT_OLD_TV.id) return null
  const layerStart = Math.max(0, Number.isFinite(input.layerStartSeconds) ? input.layerStartSeconds : 0)
  const layerDuration = Math.max(0, Number.isFinite(input.layerDurationSeconds) ? input.layerDurationSeconds : 0)
  if (layerDuration <= 0) return { visible: false, phase: 'hidden', pose: null }
  return sampleOldTv(
    input.timelineTimeSeconds,
    { start: layerStart, duration: layerDuration },
    getStudioOldTvSettings(input.settings, input.animateAtEnd),
  )
}

/** Private-clock demo preview; the project's visible playhead is not involved. */
export function sampleStudioOldTvPreview(
  elapsedSeconds: number,
  settings?: Partial<TextAnimationSettings> | null,
): OldTvSample {
  return sampleOldTvPreview(elapsedSeconds, getStudioOldTvSettings(settings, false, true))
}

/** The CRT overlay replaces the source only while a measured pose is active. */
export function shouldUseOldTvCanvas(sample: OldTvSample | null | undefined): boolean {
  return Boolean(sample?.visible && sample.pose && (sample.phase === 'enter' || sample.phase === 'exit'))
}

export const STUDIO_ELEMENT_ZOOM_DEFAULTS = normalizeTextAnimationSettings({
  animationId: STUDIO_ELEMENT_ZOOM.id,
  durationMs: STUDIO_ELEMENT_ZOOM.defaultDurationMs,
  delayMs: 0,
  repeatCount: 1,
  direction: 'normal',
  easing: 'linear',
  speed: 1,
  intensity: 1,
  enabled: true,
})

export function sampleStudioElementFrame(input: {
  settings?: Partial<TextAnimationSettings> | null
  animateAtEnd?: boolean
  /** Isolated preview plays only the entrance even when exit is enabled. */
  entranceOnly?: boolean
  timelineTimeSeconds: number
  layerStartSeconds: number
  layerDurationSeconds: number
  motionBlur?: boolean
  elementAspect?: number
}): FrameSample | null {
  const normalized = normalizeTextAnimationSettings(input.settings)
  if (!normalized.enabled) return null
  if (MOTION_IDS.includes(normalized.animationId || '')) {
    return sampleMotion(normalized.animationId!, input.timelineTimeSeconds, {
      start: input.layerStartSeconds, length: input.layerDurationSeconds,
      duration: normalized.durationMs! / 1000 / (normalized.speed || 1), delay: normalized.delayMs! / 1000,
      intensity: normalized.intensity ?? 1, exit: input.animateAtEnd === true && !input.entranceOnly,
    })
  }
  if (normalized.animationId === STUDIO_ELEMENT_PHONK_IMPACT.id) {
    return samplePhonkImpactAt(input.timelineTimeSeconds,
      { start: Math.max(0, input.layerStartSeconds), duration: Math.max(0, input.layerDurationSeconds) },
      { duration:(normalized.durationMs || STUDIO_ELEMENT_PHONK_IMPACT.defaultDurationMs)/1000,
        delay:(normalized.delayMs || 0)/1000, speed:normalized.speed || 1,
        intensity:normalized.intensity ?? 1, bpm:normalized.bpm ?? 160, animateAtEnd:input.animateAtEnd,
        entranceOnly:input.entranceOnly, elementAspect:input.elementAspect ?? 1,
        motionBlur:input.motionBlur !== false })
  }
  if (normalized.animationId !== STUDIO_ELEMENT_ZOOM.id) return null

  const layerStart = Math.max(0, Number.isFinite(input.layerStartSeconds) ? input.layerStartSeconds : 0)
  const layerDuration = Math.max(0, Number.isFinite(input.layerDurationSeconds) ? input.layerDurationSeconds : 0)
  const delay = Math.max(0, (normalized.delayMs || 0) / 1000)
  const animationStart = layerStart + Math.min(delay, Math.max(0, layerDuration - 0.05))
  const remainingDuration = Math.max(0.05, layerStart + layerDuration - animationStart)

  // Delay leaves the element in its normal, fully visible pose; it never hides
  // the element while waiting for its animation to begin.
  if (input.timelineTimeSeconds < animationStart) {
    return {
      visible: true,
      phase: 'hold',
      pose: { scale: 1, offsetY: 0 },
      blurPoses: [{ scale: 1, offsetY: 0 }],
    }
  }

  const speed = Math.max(0.1, normalized.speed || 1)
  const duration = Math.max(0.05, (normalized.durationMs || STUDIO_ELEMENT_ZOOM.defaultDurationMs) / 1000 / speed)
  return sampleAt(
    input.timelineTimeSeconds,
    { start: animationStart, duration: remainingDuration },
    {
      entranceEnabled: true,
      exitEnabled: input.animateAtEnd === true && input.entranceOnly !== true,
      entranceDuration: duration,
      exitDuration: duration,
      fps: 30,
      motionBlur: input.motionBlur !== false,
      shutter: 1 / 120,
      blurSamples: 8,
    },
  )
}

/** Compatibility adapter for older editor controls/tests; rendering uses FrameSample directly. */
export function sampleStudioElementAnimation(input: {
  settings?: Partial<TextAnimationSettings> | null
  animateAtEnd?: boolean
  entranceOnly?: boolean
  timelineTimeSeconds: number
  layerStartSeconds: number
  layerDurationSeconds: number
}): TextAnimationSample | null {
  const frame = sampleStudioElementFrame(input)
  if (!frame) return null
  return {
    visible: frame.visible,
    opacity: 1,
    translateX: 0,
    translateY: frame.pose.offsetY * 100,
    scaleX: frame.pose.scale,
    scaleY: frame.pose.scale,
    rotate: 0,
    rotateX: 0,
    rotateY: 0,
    perspective: 0,
    skewX: 0,
    skewY: 0,
    blur: 0,
    letterSpacing: 0,
    progress: frame.phase === 'hold' ? 1 : frame.phase === 'hidden' ? 0 : 0.5,
    motionProgress: frame.phase === 'hold' ? 1 : frame.phase === 'hidden' ? 0 : 0.5,
    phase: frame.phase === 'hidden' ? 'before' : frame.phase === 'hold' ? 'after' : 'running',
  }
}
