'use client'

import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode, type CSSProperties } from 'react'
import { createStudioAssetUrl, loadStudioProject, saveStudioProject, uploadStudioAsset } from '@/lib/studio/persistence'
import { arrangeStudioClips, moveStudioClipWithoutOverlap, normalizeStudioClipGaps } from '@/lib/studio/timeline'
import { createStudioBlankMainSceneClip, createStudioMainSceneElement } from '@/lib/studio/main-scene'
import { getStudioVideoSourceTime, getStudioVideoTimelineDelta, getStudioVideoTimelineDuration, normalizeStudioVideoPlaybackRate } from '@/lib/studio/video-element-timing'
import { getElementCropInsets, getElementSourceCrop } from '@/lib/studio/element-crop'
import { StudioAnimationPanel } from './StudioAnimationPanel'
import { StudioReplaceAssetBrowser } from './StudioReplaceAssetBrowser'
import { StudioTimelineThumbnail } from './StudioTimelineThumbnail'
import { StudioAIParticleLoader } from './StudioAIParticleLoader'
import { createSketchCustomizedAssetName, isSketchCustomizedAssetName, createDrawingCustomizedAssetName, isDrawingCustomizedAssetName, createThreeDCustomizedAssetName, isThreeDCustomizedAssetName, createAnimeCustomizedAssetName, isAnimeCustomizedAssetName, createPixelArtCustomizedAssetName, isPixelArtCustomizedAssetName, createTextArtCustomizedAssetName, isTextArtCustomizedAssetName, createOneLineCustomizedAssetName, isOneLineCustomizedAssetName, createRealisticCustomizedAssetName, isRealisticCustomizedAssetName } from '@/lib/studio/sketch-customize'
import { normalizeTextAnimationSettings, sampleTextAnimation, type TextAnimationSettings } from '@/lib/studio/animation-engine'
import { STUDIO_ELEMENT_ZOOM, STUDIO_ELEMENT_WHIP, STUDIO_ELEMENT_OLD_TV, STUDIO_ELEMENT_PHONK_IMPACT, STUDIO_ELEMENT_RIPPLE, getStudioElementPreviewDurationMs, shouldUseWhipSlideCanvas, shouldUseOldTvCanvas, shouldUseRippleCanvas, sampleStudioElementFrame, sampleStudioWhipFrame, sampleStudioOldTvFrame, sampleStudioRippleFrame, sampleStudioRipplePreview } from '@/lib/studio/element-animation'
import { drawAnimatedElement } from '@/lib/studio/zoom-swing-animation'
import { drawWhipSlide, getWhipSlidePreviewPixelSize } from '@/lib/studio/whip-slide-animation'
import { OldTvRenderer } from '@/lib/studio/old-tv-animation'
import { MOTION_IDS, motionDefinition } from '@/lib/studio/motion-pack'
import { TilePreview } from '@/components/studio/TilePreview'
import { RippleRenderer } from '@/lib/studio/ripple-animation'
import { ElementAnimationGlyph } from './ElementAnimationGlyph'
import { ElementAnimationTimelineEditor } from './ElementAnimationTimeline'
import type { ElementAnimationTrack } from './ElementAnimationTimeline'
import { getActiveElementAnimationTrack, getElementAnimationCycle, getElementAnimationTrackSettings, normalizeElementAnimationTracks } from '@/lib/studio/element-animation-timeline'
import { BASIC_ENTRANCE_ANIMATIONS } from '@/lib/studio/basic-entrance-animations'
import { EXIT_ANIMATIONS } from '@/lib/studio/exit-animations'
import { BOUNCE_ELASTIC_ANIMATIONS } from '@/lib/studio/bounce-elastic-animations'
import { ROTATION_3D_ANIMATIONS } from '@/lib/studio/rotation-3d-animations'
import { TYPING_CHARACTER_ANIMATIONS } from '@/lib/studio/typing-character-animations'
import { sampleCharacterMotion, splitStudioGraphemes } from '@/lib/studio/character-animation-engine'
import { sampleWordMotion } from '@/lib/studio/word-line-animations'
import { WORD_LINE_ANIMATIONS } from '@/lib/studio/word-line-animations'
import { clipCanvasForMask, sampleMaskReveal } from '@/lib/studio/wipe-mask-reveal-animations'
import { WIPE_MASK_REVEAL_ANIMATIONS } from '@/lib/studio/wipe-mask-reveal-animations'
import { LOOP_CONTINUOUS_ANIMATIONS } from '@/lib/studio/loop-continuous-animations'
import { MOTION_DYNAMIC_ANIMATIONS } from '@/lib/studio/motion-dynamic-animations'
import { CINEMATIC_LIGHT_ANIMATIONS } from '@/lib/studio/cinematic-light-animations'
import { DIGITAL_CREATIVE_ANIMATIONS } from '@/lib/studio/digital-creative-animations'
import { ARTISTIC_ADVANCED_ANIMATIONS } from '@/lib/studio/artistic-advanced-animations'
import { extractStudioImagePalette, createStudioRecoloredCanvas, STUDIO_REPLACEMENT_SWATCHES, type StudioColorReplacement } from '@/lib/studio/color-replacement'
import { getObjectEraserBrushRegionKey } from '@/lib/studio/object-eraser-selection'
import { briaMaskToAlphaPixels } from '@/lib/studio/ai-blur-mask'
import { analyzeFaceRetouchImage, renderFaceRetouchPreview, FACE_RETOUCH_DEFAULTS, type FaceRetouchAnalysis, type FaceRetouchSettings } from '@/lib/studio/face-retouch'
import { STUDIO_FRAME_DURATION_SECONDS, STUDIO_FRAME_RATE, quantizeStudioTime, studioFrameTimeFromElapsedMs, canAdvanceStudioAudio, lastStudioFrameBeforeEnd, keepStudioTimeMonotonic, studioPlaybackTimeFromElapsedMs, studioPlaybackStartTime } from '@/lib/studio/frame-clock'

const STUDIO_TEXT_ANIMATIONS = [...BASIC_ENTRANCE_ANIMATIONS, ...EXIT_ANIMATIONS, ...BOUNCE_ELASTIC_ANIMATIONS, ...ROTATION_3D_ANIMATIONS, ...TYPING_CHARACTER_ANIMATIONS, ...WORD_LINE_ANIMATIONS, ...WIPE_MASK_REVEAL_ANIMATIONS, ...LOOP_CONTINUOUS_ANIMATIONS, ...MOTION_DYNAMIC_ANIMATIONS, ...CINEMATIC_LIGHT_ANIMATIONS, ...DIGITAL_CREATIVE_ANIMATIONS, ...ARTISTIC_ADVANCED_ANIMATIONS]
const STUDIO_TEXT_ANIMATION_BY_ID = new Map(STUDIO_TEXT_ANIMATIONS.map(definition => [definition.id, definition]))
import {
  ArrowLeft, AudioLines, Check, Clapperboard, Undo2, Redo2, Download, SlidersHorizontal, Crop, Blend, Gauge, Scissors, Square, FlipHorizontal, FlipVertical,
  Bold, CaseUpper, ChevronDown, Copy, FolderOpen, ImagePlus, Italic, List, ListOrdered, Music2,
  Eraser, Focus, ImageMinus, ScanSearch, Palette, Pause, Play, Plus, Search, Sparkles, Strikethrough, Trash2, Type, Underline, Video, Move,
  Volume2, VolumeX, WandSparkles, ScanFace, Box, Grid3X3, PenLine, Camera, X
} from 'lucide-react'

function StudioEnhanceIcon({ className = 'h-6 w-6' }: { className?: string }) {
  return <svg viewBox="0 0 48 48" aria-hidden="true" className={className} fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d="M24 4c2.6 12.4 7.6 17.4 20 20-12.4 2.6-17.4 7.6-20 20C21.4 31.6 16.4 26.6 4 24 16.4 21.4 21.4 16.4 24 4Z"/><path d="M8 5v8M4 9h8M40 35v8m-4-4h8"/><path d="m37 5 1.5 4.5L43 11l-4.5 1.5L37 17l-1.5-4.5L31 11l4.5-1.5L37 5Z"/></svg>
}

function StudioCornerRoundingIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return <svg viewBox="0 0 24 24" aria-hidden="true" className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M21 11a8 8 0 0 0-8-8" />
    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
  </svg>
}

const STUDIO_STROKE_OPTIONS: Array<{ value: ElementStrokeStyle; label: string; dash?: string; cap?: 'butt' | 'round' }> = [
  { value: 'none', label: 'None' },
  { value: 'solid', label: 'Solid' },
  { value: 'dashed', label: 'Dashed', dash: '9 5' },
  { value: 'long-dash', label: 'Long dash', dash: '16 6' },
  { value: 'dotted', label: 'Dotted', dash: '0 6', cap: 'round' },
]

function StudioStrokeStyleIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return <svg viewBox="0 0 24 24" aria-hidden="true" className={className} fill="none" stroke="currentColor" strokeLinecap="round">
    <path d="M4 5h16" strokeWidth="1.5" />
    <path d="M4 12h16" strokeWidth="2.5" />
    <path d="M4 19h16" strokeWidth="1.5" strokeDasharray="3 2" />
  </svg>
}

function StudioReplaceIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true" className={className} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M5 16A11 11 0 0 1 24 8" />
      <path d="M22 3.5 26.5 8 22 12.5" />
      <path d="M27 16A11 11 0 0 1 8 24" />
      <path d="M10 28.5 5.5 24 10 19.5" />
    </svg>
  )
}

type ClipKind = 'video' | 'image'
type Clip = {
  id: string
  kind: ClipKind
  name: string
  url: string
  duration: number
  trimStart: number
  trimEnd: number
  timelineStart: number
  lane?: number
  fileSize: number
  storagePath?: string
  isBlankScene?: boolean
}
type AudioTrack = { id: string; name: string; url: string; duration: number; trimStart: number; trimEnd: number; timelineStart: number; fileSize: number; storagePath?: string }
type TextLayer = { id: string; kind: 'heading' | 'subheading' | 'body'; text: string; x: number; y: number; width: number; height?: number; fontSize: number; color: string; opacity?: number; animation?: Partial<TextAnimationSettings>; effect?: TextEffect; effectIntensity?: number; effectBlur?: number; effectDistance?: number; effectAngle?: number; effectColor?: string; effectSecondaryColor?: string; bold: boolean; italic: boolean; underline: boolean; strikethrough?: boolean; uppercase?: boolean; listStyle?: 'none' | 'bullet' | 'number'; align: 'left' | 'center' | 'right'; rotation: number; timelineStart: number; timelineDuration: number; fontFamily?: string }
type ElementStrokeStyle = 'none' | 'solid' | 'dashed' | 'long-dash' | 'dotted'
type ElementAdjustments = { temperature?: number; warm?: number; brightness?: number; contrast?: number; highlights?: number; shadows?: number; darkness?: number; sharpness?: number; clarity?: number; outline?: number; frame?: number; blur?: number }
type ElementLayer = { id: string; kind: ClipKind; name: string; url: string; duration: number; trimStart: number; trimEnd: number; timelineStart: number; playbackRate?: number; x: number; y: number; width: number; height: number; cropLeft?: number; cropRight?: number; cropTop?: number; cropBottom?: number; rotation?: number; flipX?: boolean; flipY?: boolean; skewX?: number; skewY?: number; adjustments?: ElementAdjustments; color?: string; colorStrength?: number; opacity?: number; colorReplacements?: StudioColorReplacement[]; strokeStyle?: ElementStrokeStyle; strokeWeight?: number; strokeColor?: string; cornerRadius?: number; animation?: Partial<TextAnimationSettings>; animationTracks?: ElementAnimationTrack[]; animateAtEnd?: boolean; fileSize: number; storagePath?: string; originalStoragePath?: string; originalName?: string; originalFileSize?: number; backgroundOriginalStoragePath?: string; backgroundOriginalName?: string; backgroundOriginalFileSize?: number; sourceUrl?: string; creator?: string; license?: string; licenseUrl?: string }
type ObjectEraserCachedRemoval = { sourceKey: string; label: string; polygons: number[][][]; selectionKey: string; result: { url: string; storagePath: string; name: string; fileSize: number; originalStoragePath?: string; originalName?: string; originalFileSize?: number } }
type ElementDrag = { id: string; pointerId: number; mode: 'move' | 'resize' | 'resize-nw' | 'resize-ne' | 'resize-sw' | 'crop-left' | 'crop-right' | 'crop-top' | 'crop-bottom'; startX: number; startY: number; x: number; y: number; width: number; height: number; cropLeft: number; cropRight: number; cropTop: number; cropBottom: number }
type TimelineTrack = { key: string; kind: 'text' | 'element' | 'media' | 'audio'; textLayer?: TextLayer; element?: ElementLayer; clip?: Clip; audio?: AudioTrack }
type TimelineDragPreview = { x: number; y: number; width: number; label: string; kind: 'image' | 'video' }
type MainScenePendingDrag = { clip: Clip; pointerId: number; startX: number; startY: number; mode: ElementDrag['mode'] }
type TextDrag = { id: string; pointerId: number; mode: 'move' | 'resize' | 'rotate'; startX: number; startY: number; startAngle: number; originX: number; originY: number; originWidth: number; originFontSize: number; originRotation: number }
type TimelineDrag = { id: string; kind: 'clip' | 'text' | 'audio' | 'element'; mode: 'move' | 'left' | 'right'; pointerId: number; startX: number; startY: number; startLane: number; startAt: number; trimStart: number; trimEnd: number; duration: number }
function getElementAdjustmentFilter(adjustments?: ElementAdjustments) {
  if (!adjustments) return 'none'
  const n=(key:keyof ElementAdjustments)=>Math.max(-100,Math.min(100,adjustments[key]||0))
  const brightness=Math.max(0.05,1+(n('brightness')-n('darkness'))/100+n('shadows')/250+n('highlights')/400)
  const contrast=Math.max(0.05,1+n('contrast')/100)
  const warmth=n('temperature')+n('warm')*0.75
  const sepia=Math.max(0,Math.min(0.65,warmth/200))
  const blur=Math.max(0,Math.min(24,n('blur')*0.24))
  return [`brightness(${brightness})`,`contrast(${contrast})`,`sepia(${sepia})`,`hue-rotate(${Math.max(-24,Math.min(24,warmth/4))}deg)`,...(blur>0?[`blur(${blur}px)`]:[])].join(' ')
}
function traceStudioRoundedRect(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, radius: number) {
  const safeWidth = Math.max(0, width)
  const safeHeight = Math.max(0, height)
  const r = Math.max(0, Math.min(radius, safeWidth / 2, safeHeight / 2))
  ctx.beginPath()
  if (!r) { ctx.rect(x, y, safeWidth, safeHeight); return }
  ctx.moveTo(x + r, y)
  ctx.lineTo(x + safeWidth - r, y)
  ctx.quadraticCurveTo(x + safeWidth, y, x + safeWidth, y + r)
  ctx.lineTo(x + safeWidth, y + safeHeight - r)
  ctx.quadraticCurveTo(x + safeWidth, y + safeHeight, x + safeWidth - r, y + safeHeight)
  ctx.lineTo(x + r, y + safeHeight)
  ctx.quadraticCurveTo(x, y + safeHeight, x, y + safeHeight - r)
  ctx.lineTo(x, y + r)
  ctx.quadraticCurveTo(x, y, x + r, y)
  ctx.closePath()
}

function clipElementCornerRounding(ctx: CanvasRenderingContext2D, element: ElementLayer, x: number, y: number, width: number, height: number) {
  const radius = Math.max(0, Math.min(100, Number(element.cornerRadius) || 0))
  if (!radius || width <= 0 || height <= 0) return
  traceStudioRoundedRect(ctx, x, y, width, height, radius)
  ctx.clip()
}

function drawElementStroke(ctx: CanvasRenderingContext2D, element: ElementLayer, x: number, y: number, width: number, height: number) {
  const style = element.strokeStyle || 'none'
  const weight = Math.max(0, Math.min(50, Number(element.strokeWeight) || 0))
  if (style === 'none' || weight <= 0 || width <= weight || height <= weight) return
  ctx.save()
  ctx.strokeStyle = element.strokeColor && /^#[0-9a-fA-F]{6}$/.test(element.strokeColor) ? element.strokeColor : '#ffffff'
  ctx.lineWidth = weight
  ctx.lineCap = style === 'dotted' ? 'round' : 'butt'
  ctx.setLineDash(
    style === 'dashed' ? [weight * 3, weight * 2] :
    style === 'long-dash' ? [weight * 5, weight * 2.2] :
    style === 'dotted' ? [0, weight * 2.5] : []
  )
  const half = weight / 2
  const radius = Math.max(0, Math.min(100, Number(element.cornerRadius) || 0))
  traceStudioRoundedRect(ctx, x + half, y + half, width - weight, height - weight, Math.max(0, radius - half))
  ctx.stroke()
  ctx.restore()
}

function getElementDetailFilterId(id:string){return 'studio-detail-'+id.replace(/[^a-zA-Z0-9_-]/g,'')}
function getElementDetailFilterStyle(adjustments?:ElementAdjustments):CSSProperties {
  const sharp=Math.max(-100,Math.min(100,adjustments?.sharpness||0))
  const clarity=Math.max(-100,Math.min(100,adjustments?.clarity||0))
  if(!sharp&&!clarity)return {}
  const radius=sharp>=0?0.9:Math.max(0.1,Math.abs(sharp)/42)
  const clarityRadius=clarity>=0?3.2:Math.max(0.2,Math.abs(clarity)/24)
  const amount=sharp>=0?1+sharp/100*2.2:0
  const local=clarity>=0?clarity/100*1.2:0
  const id='studio-detail-filter'
  return {filter:`url(#${id})`, ['--studio-sharp-radius' as string]:radius+'px',['--studio-sharp-amount' as string]:amount,['--studio-clarity-radius' as string]:clarityRadius+'px',['--studio-clarity-amount' as string]:local}
}
function applyElementPixelAdjustments(source:CanvasImageSource,adjustments?:ElementAdjustments):HTMLCanvasElement {
  const width=(source as HTMLImageElement).naturalWidth||(source as HTMLVideoElement).videoWidth||(source as HTMLCanvasElement).width
  const height=(source as HTMLImageElement).naturalHeight||(source as HTMLVideoElement).videoHeight||(source as HTMLCanvasElement).height
  const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height
  const ctx=canvas.getContext('2d',{willReadFrequently:true});if(!ctx||!width||!height)return canvas
  ctx.drawImage(source,0,0,width,height)
  const sharp=Math.max(-100,Math.min(100,adjustments?.sharpness||0))
  const clarity=Math.max(-100,Math.min(100,adjustments?.clarity||0))
  const shadows=Math.max(-100,Math.min(100,adjustments?.shadows||0))
  const outline=Math.max(-100,Math.min(100,adjustments?.outline||0)),frame=Math.max(0,Math.min(100,adjustments?.frame||0))
  if(!sharp&&!clarity&&!shadows&&!outline&&!frame)return canvas
  const image=ctx.getImageData(0,0,width,height),src=image.data
  const blur=(radius:number)=>{const tmp=new Float32Array(src.length),out=new Float32Array(src.length),weights=[1,4,6,4,1];const r=Math.max(1,Math.min(2,Math.round(radius)));for(let y=0;y<height;y++)for(let x=0;x<width;x++)for(let c=0;c<3;c++){let sum=0,w=0;for(let k=-r;k<=r;k++){const xx=Math.max(0,Math.min(width-1,x+k)),wt=weights[k+2];sum+=src[(y*width+xx)*4+c]*wt;w+=wt}tmp[(y*width+x)*4+c]=sum/w}for(let y=0;y<height;y++)for(let x=0;x<width;x++)for(let c=0;c<3;c++){let sum=0,w=0;for(let k=-r;k<=r;k++){const yy=Math.max(0,Math.min(height-1,y+k)),wt=weights[k+2];sum+=tmp[(yy*width+x)*4+c]*wt;w+=wt}out[(y*width+x)*4+c]=sum/w}return out}
  const fine=sharp?blur(1):null, broad=clarity?blur(2):null
  for(let i=0;i<src.length;i+=4){const lum=0.2126*src[i]+0.7152*src[i+1]+0.0722*src[i+2],shadowWeight=Math.max(0,Math.min(1,(150-lum)/150));for(let c=0;c<3;c++){let v=src[i+c];if(fine){const detail=v-fine[i+c];v+=detail*(sharp>=0?sharp/100*2.2:sharp/100*1.0)}if(broad){const detail=v-broad[i+c];v+=detail*(clarity>=0?clarity/100*1.15:clarity/100*1.0)}if(shadows)v+=shadows*0.32*shadowWeight;src[i+c]=Math.max(0,Math.min(255,v))}}
  applyElementSilhouetteEffects(image,width,height,outline,frame);ctx.putImageData(image,0,0);return canvas
}
function getElementAdjustmentFrame(_adjustments?: ElementAdjustments): CSSProperties { return {} }
function applyElementSilhouetteEffects(data:ImageData,width:number,height:number,outline:number,frame:number) {
  const alpha=new Uint8Array(width*height);for(let i=0;i<alpha.length;i++)alpha[i]=data.data[i*4+3]
  const morph=(input:Uint8Array,rad:number,dilate:boolean)=>{const horizontal=new Uint8Array(input.length),output=new Uint8Array(input.length);for(let y=0;y<height;y++)for(let x=0;x<width;x++){let v=dilate?0:255;for(let k=-rad;k<=rad;k++){const xx=x+k;if(xx<0||xx>=width){if(!dilate)v=0;continue}const a=input[y*width+xx];v=dilate?Math.max(v,a):Math.min(v,a)}horizontal[y*width+x]=v}for(let y=0;y<height;y++)for(let x=0;x<width;x++){let v=dilate?0:255;for(let k=-rad;k<=rad;k++){const yy=y+k;if(yy<0||yy>=height){if(!dilate)v=0;continue}const a=horizontal[yy*width+x];v=dilate?Math.max(v,a):Math.min(v,a)}output[y*width+x]=v}return output}
  const outlineRadius=Math.max(1,Math.min(12,Math.ceil(Math.abs(outline)/12))),frameRadius=Math.max(1,Math.min(12,Math.ceil(frame/12)))
  const expanded=outline?morph(alpha,outlineRadius,true):alpha,contracted=frame?morph(alpha,frameRadius,false):alpha
  for(let i=0;i<alpha.length;i++){const p=i*4,a=alpha[i];if(outline){const edge=Math.max(0,expanded[i]-a);if(edge){const mix=edge/255,color=outline>0?0:255;for(let c=0;c<3;c++)data.data[p+c]=Math.round(data.data[p+c]*(1-mix)+color*mix);data.data[p+3]=Math.max(data.data[p+3],edge)}}if(frame&&a>contracted[i]){const edge=Math.min(255,a-contracted[i]),mix=edge/255;for(let c=0;c<3;c++)data.data[p+c]=Math.round(data.data[p+c]*(1-mix)+255*mix)}}
}
const MIN_TIMELINE_SECONDS = 60
const TIMELINE_PX_PER_SECOND = 16

const MAX_VIDEO_BYTES = 250 * 1024 * 1024
const MAX_IMAGE_BYTES = 20 * 1024 * 1024
const MAX_AUDIO_BYTES = 50 * 1024 * 1024
const BLANK_SCENE_PREVIEW_URL = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64"><rect width="64" height="64" fill="#ffffff"/><path fill="#e5e7eb" d="M0 0h32v32H0zM32 32h32v32H32z"/></svg>')
const MAX_CLIPS = 20
const formatTime = (seconds: number) => {
  if (!Number.isFinite(seconds)) return '00:00'
  const safe = Math.max(0, Math.floor(seconds))
  return String(Math.floor(safe / 60)).padStart(2, '0') + ':' + String(safe % 60).padStart(2, '0')
}
const makeId = () => typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : 'clip-' + Date.now() + '-' + Math.random().toString(36).slice(2)

function getCanvasBoundaryClipPath(
  x: number,
  y: number,
  width: number,
  height: number,
  canvasWidth: number,
  canvasHeight: number,
  rotation = 0,
  skewX = 0,
  skewY = 0,
  allowLayerOverflow = false,
): string | undefined {
  if (!canvasWidth || !canvasHeight || !width || !height) return undefined

  // The artwork is transformed around its own centre. Convert the canvas
  // rectangle back into the element's local coordinate space. Normal elements
  // also intersect with their layer bounds; Phonk zoom skips only that layer
  // intersection so the canvas remains the clipping boundary.
  const radians = rotation * Math.PI / 180
  const cosine = Math.cos(radians)
  const sine = Math.sin(radians)
  const tangentX = Math.tan(skewX * Math.PI / 180)
  const tangentY = Math.tan(skewY * Math.PI / 180)
  const a = cosine - sine * tangentY
  const b = sine + cosine * tangentY
  const c = cosine * tangentX - sine
  const d = sine * tangentX + cosine
  const determinant = a * d - b * c
  if (Math.abs(determinant) < 1e-8) return 'polygon(0 0, 0 0, 0 0)'

  const elementWidth = width * canvasWidth / 100
  const elementHeight = height * canvasHeight / 100
  const centerX = x * canvasWidth / 100 + elementWidth / 2
  const centerY = y * canvasHeight / 100 + elementHeight / 2
  const canvasCorners = [
    [0, 0],
    [canvasWidth, 0],
    [canvasWidth, canvasHeight],
    [0, canvasHeight],
  ]
  let polygon = canvasCorners.map(([canvasX, canvasY]) => {
    const dx = canvasX - centerX
    const dy = canvasY - centerY
    return {
      x: (d * dx - c * dy) / determinant + elementWidth / 2,
      y: (-b * dx + a * dy) / determinant + elementHeight / 2,
    }
  })

  const clip = (inside: (point: { x: number; y: number }) => boolean, intersect: (start: { x: number; y: number }, end: { x: number; y: number }) => { x: number; y: number }) => {
    const output: { x: number; y: number }[] = []
    for (let index = 0; index < polygon.length; index++) {
      const start = polygon[index]
      const end = polygon[(index + 1) % polygon.length]
      const startInside = inside(start)
      const endInside = inside(end)
      if (startInside && endInside) output.push(end)
      else if (startInside && !endInside) output.push(intersect(start, end))
      else if (!startInside && endInside) output.push(intersect(start, end), end)
    }
    polygon = output
  }

  if (!allowLayerOverflow) {
    clip(point => point.x >= 0, (start, end) => {
      const t = (0 - start.x) / (end.x - start.x)
      return { x: 0, y: start.y + (end.y - start.y) * t }
    })
    clip(point => point.x <= elementWidth, (start, end) => {
      const t = (elementWidth - start.x) / (end.x - start.x)
      return { x: elementWidth, y: start.y + (end.y - start.y) * t }
    })
    clip(point => point.y >= 0, (start, end) => {
      const t = (0 - start.y) / (end.y - start.y)
      return { x: start.x + (end.x - start.x) * t, y: 0 }
    })
    clip(point => point.y <= elementHeight, (start, end) => {
      const t = (elementHeight - start.y) / (end.y - start.y)
      return { x: start.x + (end.x - start.x) * t, y: elementHeight }
    })
  }

  if (polygon.length < 3) return 'polygon(0 0, 0 0, 0 0)'
  const points = polygon.map(point => {
    const localX = point.x / elementWidth * 100
    const localY = point.y / elementHeight * 100
    const xPercent = allowLayerOverflow ? localX : Math.max(0, Math.min(100, localX))
    const yPercent = allowLayerOverflow ? localY : Math.max(0, Math.min(100, localY))
    return xPercent.toFixed(4) + '% ' + yPercent.toFixed(4) + '%'
  })
  return 'polygon(' + points.join(', ') + ')'
}

type FontOption = { family: string; category: string }
const TEXT_EFFECTS = [
  { category: "Basic & Clean", name: "Simple" },
  {
    "category": "Shadow & Depth",
    "name": "Drop Shadow"
  },
  {
    "category": "Shadow & Depth",
    "name": "Long Shadow"
  },
  {
    "category": "Shadow & Depth",
    "name": "Hard Shadow"
  },
  {
    "category": "Shadow & Depth",
    "name": "3D Extrude"
  },
  {
    "category": "Shadow & Depth",
    "name": "Layered Shadow"
  },
  {
    "category": "Shadow & Depth",
    "name": "Floating Shadow"
  },
  {
    "category": "Shadow & Depth",
    "name": "Ambient Shadow"
  },
  {
    "category": "Shadow & Depth",
    "name": "Perspective Depth"
  },
  {
    "category": "Glow & Light",
    "name": "Neon Glow"
  },
  {
    "category": "Glow & Light",
    "name": "Soft Glow"
  },
  {
    "category": "Glow & Light",
    "name": "Outer Glow"
  },
  {
    "category": "Glow & Light",
    "name": "Inner Glow"
  },
  {
    "category": "Glow & Light",
    "name": "Rainbow Glow"
  },
  {
    "category": "Glow & Light",
    "name": "Electric Glow"
  },
  {
    "category": "Glow & Light",
    "name": "Golden Glow"
  },
  {
    "category": "Glow & Light",
    "name": "Holographic Glow"
  },
  {
    "category": "Outline & Stroke",
    "name": "Outline"
  },
  {
    "category": "Outline & Stroke",
    "name": "Double Outline"
  },
  {
    "category": "Outline & Stroke",
    "name": "Triple Stroke"
  },
  {
    "category": "Outline & Stroke",
    "name": "Neon Outline"
  },
  {
    "category": "Outline & Stroke",
    "name": "Gradient Stroke"
  },
  {
    "category": "Outline & Stroke",
    "name": "Hollow Text"
  },
  {
    "category": "Creative & Distortion",
    "name": "Echo"
  },
  {
    "category": "Creative & Distortion",
    "name": "Glitch"
  },
  {
    "category": "Creative & Distortion",
    "name": "RGB Split"
  },
  {
    "category": "Creative & Distortion",
    "name": "Wave Distortion"
  },
  {
    "category": "Creative & Distortion",
    "name": "Warp"
  },
  {
    "category": "Creative & Distortion",
    "name": "Perspective Tilt"
  },
  {
    "category": "Creative & Distortion",
    "name": "Motion Blur"
  },
  {
    "category": "Creative & Distortion",
    "name": "Ghost"
  },
  {
    "category": "Texture & Material",
    "name": "Metallic"
  },
  {
    "category": "Texture & Material",
    "name": "Emboss"
  },
  {
    "category": "Texture & Material",
    "name": "Engrave"
  },
  {
    "category": "Texture & Material",
    "name": "Glass"
  },
  {
    "category": "Texture & Material",
    "name": "Grunge"
  },
  {
    "category": "Premium Artistic",
    "name": "Pixel"
  },
  {
    "category": "Premium Artistic",
    "name": "Halftone"
  },
  {
    "category": "Premium Artistic",
    "name": "Comic"
  },
  {
    "category": "Premium Artistic",
    "name": "Retro"
  },
  {
    "category": "Premium Artistic",
    "name": "Hologram"
  },
] as const
const EFFECT_CATEGORIES = [...new Set(TEXT_EFFECTS.map(effect => effect.category))]
type TextEffect = typeof TEXT_EFFECTS[number]['name']
function getTextEffectStyle(effect: string | undefined, intensity = 60, color = '#a855f7', secondary = '#22d3ee', blur = 8, distance = 4, angle = 45): Record<string, string | number> {
  const n = Math.max(0, Math.min(100, intensity) / 60)
  if (n === 0) return {}
  const dx = Math.round(Math.cos(angle * Math.PI / 180) * distance * n)
  const dy = Math.round(Math.sin(angle * Math.PI / 180) * distance * n)
  const soft = Math.max(0, Math.round(blur * n))
  const glow = Math.max(0, Math.round(blur * n))
  const styles: Record<string, Record<string, string | number>> = {
    'Simple': { textShadow: `${dx}px ${dy}px ${soft}px rgba(0,0,0,.28)` },
    'Drop Shadow': { textShadow: `${dx}px ${dy}px ${soft}px rgba(0,0,0,.75)` },
    'Long Shadow': { textShadow: Array.from({length:Math.min(12,Math.max(3,Math.round(8*n)))},(_,i)=>`${i+1}px ${i+1}px 0 ${color}`).join(',') },
    'Hard Shadow': { textShadow: `${dx}px ${dy}px 0 ${color}` },
    '3D Extrude': { textShadow: Array.from({length:Math.min(10,Math.max(3,Math.round(6*n)))},(_,i)=>`${i+1}px ${i+1}px 0 ${color}`).join(',') },
    'Layered Shadow': { textShadow: `2px 2px 2px ${color}, 5px 5px 8px rgba(0,0,0,.7), 0 0 14px ${secondary}` },
    'Floating Shadow': { textShadow: `0 ${distance*2}px ${soft}px rgba(0,0,0,.55), ${dx}px ${dy}px 2px ${color}` },
    'Ambient Shadow': { textShadow: `0 0 ${glow*2}px ${color}, 0 0 ${glow*3}px rgba(0,0,0,.55)` },
    'Perspective Depth': { textShadow: `2px 2px 0 ${color}, 4px 4px 0 ${color}, 7px 7px 8px rgba(0,0,0,.55)`, transform: 'perspective(220px) rotateX(12deg)' },
    'Neon Glow': { textShadow: `0 0 3px #fff, 0 0 ${glow}px ${color}, 0 0 ${glow*2}px ${color}, 0 0 ${glow*3}px ${color}` },
    'Soft Glow': { textShadow: `0 0 ${glow*2}px ${color}, 0 0 ${glow*3}px ${color}` },
    'Outer Glow': { textShadow: `0 0 ${glow}px ${color}, 0 0 ${glow*2}px ${color}` },
    'Inner Glow': { textShadow: `0 0 2px #fff, 0 0 ${soft}px ${color}`, filter: 'brightness(1.25)' },
    'Rainbow Glow': { textShadow: `0 0 8px #ff3b7a, 0 0 14px #ffd43b, 0 0 20px #36e5a1, 0 0 26px #6b8cff` },
    'Electric Glow': { textShadow: `0 0 3px #fff, 0 0 ${glow}px #22d3ee, 0 0 ${glow*2}px #6366f1, 0 0 ${glow*3}px ${color}` },
    'Golden Glow': { textShadow: `0 0 4px #fff1a8, 0 0 ${glow}px #f59e0b, 0 0 ${glow*2}px #d97706` },
    'Holographic Glow': { textShadow: `0 0 ${glow}px #f0abfc, 0 0 ${glow*2}px #67e8f9, 0 0 ${glow*3}px #c4b5fd` },
    'Outline': { WebkitTextStroke: `${Math.max(1,Math.round(n*1.5))}px ${color}` },
    'Double Outline': { WebkitTextStroke: `${Math.max(1,Math.round(n*1.5))}px ${color}`, textShadow: `0 0 0 ${secondary}, 0 0 2px ${secondary}` },
    'Triple Stroke': { WebkitTextStroke: `${Math.max(1,Math.round(n*2))}px ${color}`, textShadow: `1px 1px 0 ${secondary}, -1px -1px 0 #fff` },
    'Neon Outline': { WebkitTextStroke: `1px ${color}`, textShadow: `0 0 4px ${color}, 0 0 12px ${color}` },
    'Gradient Stroke': { color: 'transparent', WebkitTextStroke: `${Math.max(1,Math.round(n*1.5))}px ${color}`, textShadow: `0 0 4px ${secondary}` },
    'Hollow Text': { color: 'transparent', WebkitTextStroke: `${Math.max(1,Math.round(n*2))}px ${color}` },
    'Echo': { textShadow: `3px 0 ${color}, 6px 0 ${secondary}, 9px 0 rgba(255,255,255,.25)` },
    'Glitch': { textShadow: `-2px 0 #ff1744, 2px 0 #00e5ff`, filter: 'contrast(1.25)' },
    'RGB Split': { textShadow: `-2px 0 rgba(255,0,0,.9), 2px 0 rgba(0,220,255,.9)` },
    'Wave Distortion': { textShadow: `0 2px 0 ${color}, 0 -2px 0 ${secondary}`, filter: 'url(#studio-wave-filter)' },
    'Warp': { transform: 'skewX(-8deg) scaleX(1.08)', filter: 'contrast(1.15)' },
    'Perspective Tilt': { transform: 'perspective(240px) rotateY(-18deg) skewY(-3deg)' },
    'Motion Blur': { textShadow: `5px 0 5px rgba(255,255,255,.5), 10px 0 12px ${color}`, filter: 'blur(.35px)' },
    'Ghost': { textShadow: `4px 0 0 rgba(180,220,255,.35), 8px 0 0 rgba(180,220,255,.2), -4px 0 0 rgba(180,220,255,.2)`, opacity: .88 },
    'Metallic': { color: 'transparent', background: 'linear-gradient(180deg,#fff 0%,#9ca3af 22%,#f8fafc 38%,#4b5563 52%,#e5e7eb 72%,#6b7280 100%)', WebkitBackgroundClip: 'text', backgroundClip: 'text', filter: 'drop-shadow(1px 2px 1px rgba(0,0,0,.65))' },
    'Emboss': { textShadow: '1px 1px 0 rgba(255,255,255,.8), -1px -1px 1px rgba(0,0,0,.75)' },
    'Engrave': { color: '#9ca3af', textShadow: '1px 1px 1px rgba(255,255,255,.45), -1px -1px 1px rgba(0,0,0,.8)' },
    'Glass': { color: 'rgba(220,245,255,.78)', WebkitTextStroke: '1px rgba(255,255,255,.65)', textShadow: '0 1px 8px rgba(255,255,255,.8), 0 4px 12px rgba(80,180,255,.45)', filter: 'blur(.12px)' },
    'Grunge': { textShadow: `1px 1px 0 ${color}, -1px 0 0 rgba(0,0,0,.6)`, filter: 'contrast(1.55) saturate(.8)' },
    'Pixel': { textShadow: `2px 0 0 ${color}, -2px 2px 0 ${secondary}`, filter: 'contrast(1.5)' },
    'Halftone': { textShadow: `1px 1px 0 ${color}, -1px -1px 0 ${color}`, filter: 'contrast(1.7)' },
    'Comic': { WebkitTextStroke: '1.5px #111827', textShadow: `3px 3px 0 ${color}, 5px 5px 0 #111827`, filter: 'saturate(1.4)' },
    'Retro': { textShadow: `3px 3px 0 ${color}, 6px 6px 0 ${secondary}`, filter: 'sepia(.25) saturate(1.25)' },
    'Hologram': { color: 'transparent', background: 'linear-gradient(100deg,#f0abfc,#67e8f9,#fde68a,#c4b5fd,#f0abfc)', WebkitBackgroundClip: 'text', backgroundClip: 'text', textShadow: '0 0 8px rgba(103,232,249,.55)' },
  }
  const style = styles[effect || 'Simple'] || {}
  const directionalShadow = `${dx}px ${dy}px ${soft}px ${color}66`
  const combinedStyle = { ...style, textShadow: style.textShadow ? `${style.textShadow}, ${directionalShadow}` : directionalShadow }
  // Gradient/material fills must paint through the glyph mask, never the text layer's
  // full-width editing box. WebKit needs text-fill-color explicitly transparent.
  if (style.WebkitBackgroundClip === 'text' || style.backgroundClip === 'text') {
    return {
      ...combinedStyle,
      color: 'transparent',
      backgroundColor: 'transparent',
      backgroundClip: 'text',
      WebkitBackgroundClip: 'text',
      WebkitTextFillColor: 'transparent',
      backgroundRepeat: 'no-repeat',
      boxDecorationBreak: 'clone',
      WebkitBoxDecorationBreak: 'clone',
    }
  }
  return combinedStyle
}

const googleFontLoads = new Map<string, Promise<void>>()
function loadGoogleFont(family: string): Promise<void> {
  if (!family || family === 'Default') return Promise.resolve()
  const cached = googleFontLoads.get(family)
  if (cached) return cached
  const promise = new Promise<void>(resolve => {
    const link = document.createElement('link')
    link.rel = 'stylesheet'
    const params = new URLSearchParams({ family, display: 'swap' })
    link.href = 'https://fonts.googleapis.com/css2?' + params.toString()
    link.onload = () => resolve()
    link.onerror = () => resolve()
    document.head.appendChild(link)
  }).then(async () => {
    try { await document.fonts.load('16px "' + family.replace(/["\\\\]/g, '') + '"') } catch { /* Keep the editor usable if a remote font fails. */ }
  })
  googleFontLoads.set(family, promise)
  return promise
}

function StudioRecoloredImage({ src, replacements, alt, className, style }: { src: string; replacements: StudioColorReplacement[]; alt: string; className: string; style: CSSProperties }) {
  const [renderedSrc, setRenderedSrc] = useState(src)
  useEffect(() => {
    let active = true
    if (!replacements.length) { setRenderedSrc(src); return }
    const image = new Image()
    image.crossOrigin = 'anonymous'
    image.onload = () => {
      try {
        const canvas = createStudioRecoloredCanvas(image, replacements)
        if (active) setRenderedSrc(canvas.toDataURL('image/png'))
      } catch {
        if (active) setRenderedSrc(src)
      }
    }
    image.onerror = () => { if (active) setRenderedSrc(src) }
    image.src = src
    return () => { active = false }
  }, [src, replacements])
  // WebGL requires CORS-enabled pixels; retry normally if storage denies CORS.
  return <img crossOrigin="anonymous" onError={event => { const node = event.currentTarget; if (node.hasAttribute("crossorigin")) { node.removeAttribute("crossorigin"); node.src = renderedSrc } }} src={renderedSrc} alt={alt} draggable={false} className={className} style={style} />
}

async function loadObjectEraserImageElement(src: string): Promise<HTMLImageElement> {
  const image = new Image()
  image.decoding = 'async'
  image.src = src
  await new Promise<void>((resolve, reject) => {
    image.onload = () => resolve()
    image.onerror = () => reject(new Error('Could not prepare the original or generated image for compositing.'))
  })
  if (!image.naturalWidth || !image.naturalHeight) throw new Error('The image returned by the removal service is invalid.')
  return image
}

async function composeStudioAiEditResult(originalBlob: Blob, generatedBlob: Blob): Promise<Blob> {
  const originalUrl = URL.createObjectURL(originalBlob)
  const generatedUrl = URL.createObjectURL(generatedBlob)
  try {
    const [originalImage, generatedImage] = await Promise.all([
      loadObjectEraserImageElement(originalUrl),
      loadObjectEraserImageElement(generatedUrl),
    ])
    const width = originalImage.naturalWidth
    const height = originalImage.naturalHeight
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Could not prepare the AI edit preview.')
    context.drawImage(generatedImage, 0, 0, width, height)
    // Keep the generated image's own alpha channel. Do not clip it with the
    // original element's alpha silhouette: the user may ask Bria to change the
    // subject into a different shape (for example, an S logo into a Z), and
    // reapplying the old silhouette would cut off the new design.
    // A transparent Bria result stays transparent; an opaque result stays
    // opaque rather than being silently reshaped by the source asset.
    const result = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Could not compose the AI edit preview.')), 'image/png')
    })
    if (result.size < 100) throw new Error('The AI edit preview is empty.')
    return result
  } finally {
    URL.revokeObjectURL(originalUrl)
    URL.revokeObjectURL(generatedUrl)
  }
}

async function loadAutoFocusImage(url: string): Promise<HTMLImageElement> {
  const image = new Image()
  image.decoding = 'async'
  image.src = url
  try {
    await image.decode()
  } catch {
    throw new Error('Could not read the selected photo or Auto Focus result.')
  }
  if (!image.naturalWidth || !image.naturalHeight) throw new Error('The selected photo has invalid dimensions.')
  return image
}

/** Scan the decoded alpha channel, including WebP alpha, before any AI request. */
async function hasAutoFocusTransparency(blob: Blob): Promise<boolean> {
  const url = URL.createObjectURL(blob)
  try {
    const image = await loadAutoFocusImage(url)
    const canvas = document.createElement('canvas')
    canvas.width = image.naturalWidth
    canvas.height = image.naturalHeight
    const context = canvas.getContext('2d', { willReadFrequently: true })
    if (!context) throw new Error('Could not inspect the selected photo transparency.')
    context.drawImage(image, 0, 0)
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data
    for (let index = 3; index < pixels.length; index += 4) {
      if (pixels[index] < 255) return true
    }
    return false
  } finally {
    URL.revokeObjectURL(url)
  }
}

/** Normalize generated output to the exact source pixel dimensions. */
async function fitAutoFocusOutputDimensions(blob: Blob, width: number, height: number): Promise<Blob> {
  const url = URL.createObjectURL(blob)
  try {
    const image = await loadAutoFocusImage(url)
    if (image.naturalWidth === width && image.naturalHeight === height) return blob
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Could not match the Auto Focus result to the selected element size.')
    context.imageSmoothingEnabled = true
    context.imageSmoothingQuality = 'high'
    context.drawImage(image, 0, 0, width, height)
    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(result => result
        ? resolve(result)
        : reject(new Error('Could not prepare the Auto Focus result at the original size.')), 'image/png')
    })
  } finally {
    URL.revokeObjectURL(url)
  }
}


function readMediaDuration(file: File, url: string, kind: ClipKind): Promise<number> {
  return new Promise(resolve => {
    const media = document.createElement(kind === 'video' ? 'video' : 'img')
    let settled = false
    const finish = (value: number) => {
      if (settled) return
      settled = true
      resolve(Number.isFinite(value) && value > 0 ? value : (kind === 'image' ? 5 : 0))
    }
    media.onloadedmetadata = () => finish((media as HTMLVideoElement).duration)
    media.onload = () => finish(5)
    media.onerror = () => finish(kind === 'image' ? 5 : 0)
    if (kind === 'video') {
      ;(media as HTMLVideoElement).preload = 'metadata'
      ;(media as HTMLVideoElement).src = url
    } else {
      ;(media as HTMLImageElement).src = url
    }
    window.setTimeout(() => finish(kind === 'image' ? 5 : 0), 12000)
  })
}

export function StudioVideoEditor({ projectName, templateId, projectId }: { projectName: string; templateId: string; projectId: string }) {
  const videoInput = useRef<HTMLInputElement>(null)
  const imageInput = useRef<HTMLInputElement>(null)
  const audioInput = useRef<HTMLInputElement>(null)
  const replaceInput = useRef<HTMLInputElement>(null)
  const previewRef = useRef<HTMLVideoElement>(null)
  const previewVideoElements = useRef(new Map<string, HTMLVideoElement>())
  const previewVideoRefCallbacks = useRef(new Map<string, (element: HTMLVideoElement | null) => void>())
  const getPreviewVideoRef = (clipId: string) => {
    let callback = previewVideoRefCallbacks.current.get(clipId)
    if (!callback) {
      callback = element => {
        if (element) previewVideoElements.current.set(clipId, element)
        else previewVideoElements.current.delete(clipId)
      }
      previewVideoRefCallbacks.current.set(clipId, callback)
    }
    return callback
  }
  const audioRef = useRef<HTMLAudioElement>(null)
  const canvasRef = useRef<HTMLDivElement>(null)
  const textDrag = useRef<TextDrag | null>(null)
  const timelineDrag = useRef<TimelineDrag | null>(null)
  const mainScenePendingDrag = useRef<MainScenePendingDrag | null>(null)
  const mainSceneConvertedPointerId = useRef<number | null>(null)
  const timelineViewportRef = useRef<HTMLDivElement | null>(null)
  const [timelineViewportWidth, setTimelineViewportWidth] = useState(0)
  const [timelineDragPreview, setTimelineDragPreview] = useState<TimelineDragPreview | null>(null)
  const textDrafts = useRef<Map<string, string>>(new Map())
  const objectUrls = useRef<Set<string>>(new Set())
  const [clips, setClips] = useState<Clip[]>([])
  const [elements, setElements] = useState<ElementLayer[]>([])
  const [replaceBusy, setReplaceBusy] = useState(false)
  const [replaceImportingId, setReplaceImportingId] = useState<string | null>(null)
  const [replaceDedicatedView, setReplaceDedicatedView] = useState(false)
    const [selectedElementId, setSelectedElementId] = useState<string | null>(null)
  const [selectedElementAnimationTrackId, setSelectedElementAnimationTrackId] = useState<string | null>(null)
  const [elementGuides, setElementGuides] = useState<{ vertical: number | null; horizontal: number | null }>({ vertical: null, horizontal: null })
  const elementDrag = useRef<ElementDrag | null>(null)
  const [audio, setAudio] = useState<AudioTrack | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [playing, setPlaying] = useState(false)
  const [muted, setMuted] = useState(false)
  const [volume, setVolume] = useState(85)
  const [audioVolume, setAudioVolume] = useState(75)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [playhead, setPlayhead] = useState(0)
  const playbackFrame = useRef<number | null>(null)
  const playbackStartedAt = useRef(0)
  const previewSyncToken = useRef(0)
  const previewIsSeeking = useRef(false)
  const playingRef = useRef(playing)
  playingRef.current = playing
  const lastPlaybackTime = useRef(-1)
  // Background audio must only be hard-synchronized when playback resumes or a clip changes.
  // Re-seeking it on every animation frame causes audible stutter while video buffering stalls.
  const audioNeedsSync = useRef(true)
  const lastAnimationPreviewTime = useRef(-1)
  const [aspect, setAspect] = useState<'9:16' | '16:9' | '1:1'>('9:16')
  const [titleText, setTitleText] = useState('')
  const [subtitleText, setSubtitleText] = useState('')
  const [ctaText, setCtaText] = useState('')
  const [showTitle, setShowTitle] = useState(false)
  const [textLayers, setTextLayers] = useState<TextLayer[]>([])
  const [selectedTextId, setSelectedTextId] = useState<string | null>(null)
  const [editingTextId, setEditingTextId] = useState<string | null>(null)
  const [fontMenuOpen, setFontMenuOpen] = useState(false)
  const [transparencyMenuOpen, setTransparencyMenuOpen] = useState(false)
  const [fontSearch, setFontSearch] = useState('')
  const [fontCatalog, setFontCatalog] = useState<FontOption[]>([])
  const [fontCatalogLoading, setFontCatalogLoading] = useState(false)
  const [fontCatalogError, setFontCatalogError] = useState('')
  const [exportWidth, setExportWidth] = useState(1080)
  const [exportHeight, setExportHeight] = useState(1920)
  const [canvasScale, setCanvasScale] = useState(1)

  // Keep the canvas scale synchronized with its rendered size and export dimensions.
  // This effect must follow the dimension state declarations so TypeScript can resolve them.
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const updateScale = () => {
      const width = canvas.clientWidth
      if (width > 0 && exportWidth > 0) setCanvasScale(width / exportWidth)
    }
    updateScale()
    const observer = new ResizeObserver(updateScale)
    observer.observe(canvas)
    return () => observer.disconnect()
  }, [exportWidth, exportHeight])
  const [exporting, setExporting] = useState(false)
  const exportRenderActiveRef = useRef(false)
  const [exportProgress, setExportProgress] = useState(0)
  const [saveStatus, setSaveStatus] = useState('Loading project…')
  const [activePanel, setActivePanel] = useState<'media' | 'text' | 'audio' | 'effects' | 'animation' | 'position' | 'element-position' | 'element-animation' | 'element-color' | 'stroke-style' | 'corner-rounding' | 'eraser' | 'object-eraser' | 'background-eraser' | 'replace' | 'edit' | 'edit-tools' | 'adjust' | 'crop' | 'speed' | 'trim' | 'ai-edit' | 'customize' | 'customize-sketch' | 'customize-drawing' | 'customize-3d' | 'customize-anime' | 'customize-pixel-art' | 'customize-text-art' | 'customize-one-line' | 'customize-realistic' | 'enhance' | 'blur' | 'ai-blur' | 'auto-focus' | 'face-retouch' | 'background-replace'>('media')
  const [cropReturnPanel, setCropReturnPanel] = useState<'edit' | 'edit-tools'>('edit-tools')
  const trimPreviewVideoRef = useRef<HTMLVideoElement>(null)
  const trimTimelineRef = useRef<HTMLDivElement>(null)
  const trimHandleDragRef = useRef<{ edge: 'left' | 'right'; pointerId: number; startX: number; startTrimStart: number; startTrimEnd: number; startTimelineStart: number; duration: number } | null>(null)
  const [trimPreviewPlaying, setTrimPreviewPlaying] = useState(false)
  const [trimPreviewTime, setTrimPreviewTime] = useState(0)
  const [trimDraftRange, setTrimDraftRange] = useState<{ elementId: string; trimStart: number; trimEnd: number } | null>(null)
  const [backgroundEraserReturnPanel, setBackgroundEraserReturnPanel] = useState<'eraser' | 'edit' | 'edit-tools'>('eraser')
  const [objectEraserReturnPanel, setObjectEraserReturnPanel] = useState<'eraser' | 'edit' | 'edit-tools'>('eraser')
  const [blurReturnPanel, setBlurReturnPanel] = useState<'edit' | 'edit-tools'>('edit')
  const [aiBlurReturnPanel, setAiBlurReturnPanel] = useState<'edit' | 'edit-tools'>('edit')
  const [aiBlurBrushSize, setAiBlurBrushSize] = useState(42)
  const [aiBlurIntensity, setAiBlurIntensity] = useState(55)
  const [faceRetouchReturnPanel, setFaceRetouchReturnPanel] = useState<'edit' | 'edit-tools'>('edit')
  const [faceRetouchSettings, setFaceRetouchSettings] = useState<FaceRetouchSettings>(FACE_RETOUCH_DEFAULTS)
  const [faceRetouchAnalysis, setFaceRetouchAnalysis] = useState<FaceRetouchAnalysis | null>(null)
  const [faceRetouchBusy, setFaceRetouchBusy] = useState(false)
  const [faceRetouchRendering, setFaceRetouchRendering] = useState(false)
  const [faceRetouchApplyBusy, setFaceRetouchApplyBusy] = useState(false)
  const [faceRetouchError, setFaceRetouchError] = useState('')
  const [faceRetouchPreviewUrl, setFaceRetouchPreviewUrl] = useState<string | null>(null)
  const [faceRetouchPreviewBlob, setFaceRetouchPreviewBlob] = useState<Blob | null>(null)
  const faceRetouchPreviewUrlRef = useRef<string | null>(null)
  const faceRetouchSourceBlobRef = useRef<Blob | null>(null)
  const faceRetouchDetectRequestRef = useRef(0)
  const faceRetouchRenderRequestRef = useRef(0)
  const [aiBlurPoints, setAiBlurPoints] = useState<number[][]>([])
  const [aiBlurCursorPoint, setAiBlurCursorPoint] = useState<[number, number] | null>(null)
  const [aiBlurDrawing, setAiBlurDrawing] = useState(false)
  const [autoFocusBusy, setAutoFocusBusy] = useState(false)
  const [autoFocusApplyBusy, setAutoFocusApplyBusy] = useState(false)
  const [autoFocusError, setAutoFocusError] = useState('')
  const [autoFocusPreviewUrl, setAutoFocusPreviewUrl] = useState<string | null>(null)
  const [autoFocusPreviewBlob, setAutoFocusPreviewBlob] = useState<Blob | null>(null)
  const [autoFocusPassThrough, setAutoFocusPassThrough] = useState(false)
  const autoFocusPreviewUrlRef = useRef<string | null>(null)
  const autoFocusPreviewTargetRef = useRef<{ id: string; url: string } | null>(null)
  const autoFocusRequestRef = useRef(0)
  const [autoFocusReturnPanel, setAutoFocusReturnPanel] = useState<'edit' | 'edit-tools'>('edit')
  const [aiBlurBusy, setAiBlurBusy] = useState(false)
  const [aiBlurApplyBusy, setAiBlurApplyBusy] = useState(false)
  const [aiBlurError, setAiBlurError] = useState('')
  const [aiBlurPreviewUrl, setAiBlurPreviewUrl] = useState<string | null>(null)
  const [aiBlurPreviewBlob, setAiBlurPreviewBlob] = useState<Blob | null>(null)
  const aiBlurPreviewUrlRef = useRef<string | null>(null)
  const aiBlurRequestRef = useRef(0)
  const [blurBrushSize, setBlurBrushSize] = useState(42)
  const [blurIntensity, setBlurIntensity] = useState(55)
  const [blurPoints, setBlurPoints] = useState<number[][]>([])
  const [blurCursorPoint, setBlurCursorPoint] = useState<[number, number] | null>(null)
  const [blurDrawing, setBlurDrawing] = useState(false)
  const [blurBusy, setBlurBusy] = useState(false)
  const [blurError, setBlurError] = useState('')
  const blurUndoRef = useRef<ElementLayer[]>([])
  const blurRedoRef = useRef<ElementLayer[]>([])
  const blurBaselineRef = useRef<ElementLayer | null>(null)
  const [enhanceBusy, setEnhanceBusy] = useState(false)
  const [enhanceApplyBusy, setEnhanceApplyBusy] = useState(false)
  const [enhanceError, setEnhanceError] = useState('')
  const [enhancePreviewUrl, setEnhancePreviewUrl] = useState<string | null>(null)
  const [enhancePreviewBlob, setEnhancePreviewBlob] = useState<Blob | null>(null)
  const enhancePreviewUrlRef = useRef<string | null>(null)
  const enhanceRequestRef = useRef(0)
  const [aiEditPrompt, setAiEditPrompt] = useState('')
  const [aiEditBusy, setAiEditBusy] = useState(false)
  const [aiEditApplyBusy, setAiEditApplyBusy] = useState(false)
  const [aiEditError, setAiEditError] = useState('')
  const [aiEditPreviewUrl, setAiEditPreviewUrl] = useState<string | null>(null)
  const [aiEditPreviewBlob, setAiEditPreviewBlob] = useState<Blob | null>(null)
  const aiEditPreviewUrlRef = useRef<string | null>(null)
  const aiEditRequestRef = useRef(0)
  const [sketchBusy, setSketchBusy] = useState(false)
  const [sketchApplyBusy, setSketchApplyBusy] = useState(false)
  const [sketchError, setSketchError] = useState('')
  const [sketchPreviewUrl, setSketchPreviewUrl] = useState<string | null>(null)
  const [sketchPreviewBlob, setSketchPreviewBlob] = useState<Blob | null>(null)
  const sketchPreviewUrlRef = useRef<string | null>(null)
  const sketchRequestRef = useRef(0)
  const [drawingBusy, setDrawingBusy] = useState(false)
  const [drawingApplyBusy, setDrawingApplyBusy] = useState(false)
  const [drawingError, setDrawingError] = useState('')
  const [drawingPreviewUrl, setDrawingPreviewUrl] = useState<string | null>(null)
  const [drawingPreviewBlob, setDrawingPreviewBlob] = useState<Blob | null>(null)
  const drawingPreviewUrlRef = useRef<string | null>(null)
  const drawingRequestRef = useRef(0)
  const [animeBusy, setAnimeBusy] = useState(false)
  const [animeApplyBusy, setAnimeApplyBusy] = useState(false)
  const [animeError, setAnimeError] = useState('')
  const [animePreviewUrl, setAnimePreviewUrl] = useState<string | null>(null)
  const [animePreviewBlob, setAnimePreviewBlob] = useState<Blob | null>(null)
  const animePreviewUrlRef = useRef<string | null>(null)
  const animeRequestRef = useRef(0)
  const [pixelArtBusy, setPixelArtBusy] = useState(false)
  const [pixelArtApplyBusy, setPixelArtApplyBusy] = useState(false)
  const [pixelArtError, setPixelArtError] = useState('')
  const [pixelArtPreviewUrl, setPixelArtPreviewUrl] = useState<string | null>(null)
  const [pixelArtPreviewBlob, setPixelArtPreviewBlob] = useState<Blob | null>(null)
  const pixelArtPreviewUrlRef = useRef<string | null>(null)
  const pixelArtRequestRef = useRef(0)
  const [textArtBusy, setTextArtBusy] = useState(false)
  const [textArtApplyBusy, setTextArtApplyBusy] = useState(false)
  const [textArtError, setTextArtError] = useState('')
  const [textArtPreviewUrl, setTextArtPreviewUrl] = useState<string | null>(null)
  const [textArtPreviewBlob, setTextArtPreviewBlob] = useState<Blob | null>(null)
  const textArtPreviewUrlRef = useRef<string | null>(null)
  const textArtRequestRef = useRef(0)
  const [oneLineBusy, setOneLineBusy] = useState(false)
  const [oneLineApplyBusy, setOneLineApplyBusy] = useState(false)
  const [oneLineError, setOneLineError] = useState('')
  const [oneLinePreviewUrl, setOneLinePreviewUrl] = useState<string | null>(null)
  const [oneLinePreviewBlob, setOneLinePreviewBlob] = useState<Blob | null>(null)
  const oneLinePreviewUrlRef = useRef<string | null>(null)
  const oneLineRequestRef = useRef(0)
  const [realisticBusy, setRealisticBusy] = useState(false)
  const [realisticApplyBusy, setRealisticApplyBusy] = useState(false)
  const [realisticError, setRealisticError] = useState('')
  const [realisticPreviewUrl, setRealisticPreviewUrl] = useState<string | null>(null)
  const [realisticPreviewBlob, setRealisticPreviewBlob] = useState<Blob | null>(null)
  const realisticPreviewUrlRef = useRef<string | null>(null)
  const realisticRequestRef = useRef(0)
  const [threeDBusy, setThreeDBusy] = useState(false)
  const [threeDApplyBusy, setThreeDApplyBusy] = useState(false)
  const [threeDError, setThreeDError] = useState('')
  const [threeDPreviewUrl, setThreeDPreviewUrl] = useState<string | null>(null)
  const [threeDPreviewBlob, setThreeDPreviewBlob] = useState<Blob | null>(null)
  const threeDPreviewUrlRef = useRef<string | null>(null)
  const threeDRequestRef = useRef(0)
  const [backgroundReplaceReturnPanel, setBackgroundReplaceReturnPanel] = useState<'edit' | 'edit-tools'>('edit')
  const [backgroundReplacePrompt, setBackgroundReplacePrompt] = useState('')
  const [backgroundReplaceBusy, setBackgroundReplaceBusy] = useState(false)
  const [backgroundReplaceApplyBusy, setBackgroundReplaceApplyBusy] = useState(false)
  const [backgroundReplaceError, setBackgroundReplaceError] = useState('')
  const [backgroundReplacePreviewUrl, setBackgroundReplacePreviewUrl] = useState<string | null>(null)
  const [backgroundReplacePreviewBlob, setBackgroundReplacePreviewBlob] = useState<Blob | null>(null)
  const backgroundReplacePreviewUrlRef = useRef<string | null>(null)
  const backgroundReplaceRequestRef = useRef(0)
  const [customElementColor, setCustomElementColor] = useState('#ec4899')
  const [elementPalette, setElementPalette] = useState<string[]>([])
  const [selectedSourceColor, setSelectedSourceColor] = useState<string | null>(null)
  const [objectEraserBusy, setObjectEraserBusy] = useState(false)
  const [objectEraserError, setObjectEraserError] = useState('')
  const [objectEraserImageSize, setObjectEraserImageSize] = useState<{width:number;height:number}|null>(null)
  const objectEraserPreviewUrlRef = useRef<string|null>(null)
  const objectEraserSourceFileRef = useRef<File|null>(null)
  const objectEraserLoadSequenceRef = useRef(0)
  const [objectEraserInpaintBusy, setObjectEraserInpaintBusy] = useState(false)
  const [objectEraserResultUrl, setObjectEraserResultUrl] = useState<string|null>(null)
  const [objectEraserApplyBusy, setObjectEraserApplyBusy] = useState(false)
  const [objectEraserManualPoints, setObjectEraserManualPoints] = useState<number[][]>([])
  const [objectEraserManualDrawing, setObjectEraserManualDrawing] = useState(false)
  const [objectEraserBrushSize,setObjectEraserBrushSize] = useState(36)
  const [objectEraserCursor,setObjectEraserCursor] = useState<[number,number]|null>(null)
  // Multi-step per-element Object Eraser history.
  const objectEraserUndoRef = useRef<ElementLayer[]>([])
  const objectEraserRedoRef = useRef<ElementLayer[]>([])
  const backgroundEraserUndoRef = useRef<ElementLayer|null>(null)
  const backgroundEraserRedoRef = useRef<ElementLayer|null>(null)
  const objectEraserResultCacheRef = useRef<Map<string,ObjectEraserCachedRemoval>>(new Map())
  const [backgroundEraserRemoveBusy, setBackgroundEraserRemoveBusy] = useState(false)
  const [backgroundEraserError, setBackgroundEraserError] = useState('')
  const [backgroundEraserDownloadUrl, setBackgroundEraserDownloadUrl] = useState<string | null>(null)
  const [animationSearch, setAnimationSearch] = useState('')
  const [isAnimationPreviewing, setIsAnimationPreviewing] = useState(false)
  const [animationPreviewTime, setAnimationPreviewTime] = useState(0)
  const animationPreviewStart = useRef(0)
  const [isElementAnimationPreviewing, setIsElementAnimationPreviewing] = useState(false)
  const [elementAnimationPreviewTime, setElementAnimationPreviewTime] = useState(0)
  const [previewElementAnimationTrack, setPreviewElementAnimationTrack] = useState<ElementAnimationTrack | null>(null)
  const elementAnimationPreviewStart = useRef(0)
  const elementAnimationPreviewRequest = useRef<number | null>(null)
  const [whipCanvasReadyIds, setWhipCanvasReadyIds] = useState<Set<string>>(() => new Set())
  const [oldTvCanvasReadyIds, setOldTvCanvasReadyIds] = useState<Set<string>>(() => new Set())
  const [rippleCanvasReadyIds, setRippleCanvasReadyIds] = useState<Set<string>>(() => new Set())
  const whipPreviewScratchCanvases = useRef<Map<string, [HTMLCanvasElement, HTMLCanvasElement]>>(new Map())
  const oldTvPreviewRendererRef = useRef<OldTvRenderer | null>(null)
  const ripplePreviewRendererRef = useRef<RippleRenderer | null>(null)
  const [oldTvPreviewError, setOldTvPreviewError] = useState<string | null>(null)
  const [ripplePreviewError, setRipplePreviewError] = useState<string | null>(null)
  const [hydrated, setHydrated] = useState(false)
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const saveSequence = useRef(0)

  useEffect(() => () => { if (objectEraserPreviewUrlRef.current) URL.revokeObjectURL(objectEraserPreviewUrlRef.current) }, [])
  useEffect(() => () => { if (autoFocusPreviewUrlRef.current) URL.revokeObjectURL(autoFocusPreviewUrlRef.current) }, [])
  useEffect(() => {
    autoFocusRequestRef.current += 1
    if (autoFocusPreviewUrlRef.current) URL.revokeObjectURL(autoFocusPreviewUrlRef.current)
    autoFocusPreviewUrlRef.current = null
    setAutoFocusPreviewUrl(null); setAutoFocusPreviewBlob(null); setAutoFocusError('')
    setAutoFocusBusy(false); setAutoFocusApplyBusy(false)
  }, [selectedElementId])
  useEffect(() => {
    if (!backgroundEraserDownloadUrl) return
    return () => URL.revokeObjectURL(backgroundEraserDownloadUrl)
  }, [backgroundEraserDownloadUrl])
  useEffect(() => {
    if (objectEraserPreviewUrlRef.current) URL.revokeObjectURL(objectEraserPreviewUrlRef.current)
    objectEraserPreviewUrlRef.current = null
    objectEraserLoadSequenceRef.current += 1
    objectEraserSourceFileRef.current = null
    objectEraserUndoRef.current = []
    objectEraserRedoRef.current = []
    backgroundEraserUndoRef.current = null
    backgroundEraserRedoRef.current = null
    setObjectEraserBusy(false)
    setObjectEraserImageSize(null)
    setObjectEraserManualPoints([])
    setObjectEraserManualDrawing(false)
    setObjectEraserCursor(null)
    setObjectEraserError('')
    setBackgroundEraserRemoveBusy(false)
    setBackgroundEraserError('')
    setBackgroundEraserDownloadUrl(null)
  }, [selectedElementId])

  const loadObjectEraserImage = useCallback(async (element: ElementLayer) => {
    if (element.kind !== 'image' || objectEraserBusy) return
    const sequence = ++objectEraserLoadSequenceRef.current
    setObjectEraserBusy(true)
    setObjectEraserError('')
    let previewUrl: string | null = null
    try {
      const source = await fetch(element.url, { cache: 'no-store' })
      if (!source.ok) throw new Error('Could not load the selected image. Please try again.')
      const blob = await source.blob()
      if (!blob.type.startsWith('image/')) throw new Error('The selected Studio asset is not a supported image.')
      const file = new File([blob], element.name || 'studio-image', { type: blob.type })
      previewUrl = URL.createObjectURL(blob)
      const image = new Image()
      image.src = previewUrl
      await new Promise<void>((resolve, reject) => {
        image.onload = () => resolve()
        image.onerror = () => reject(new Error('Could not prepare the selected image for Object Eraser.'))
      })
      if (sequence !== objectEraserLoadSequenceRef.current) {
        URL.revokeObjectURL(previewUrl)
        previewUrl = null
        return
      }
      if (!image.naturalWidth || !image.naturalHeight) throw new Error('The selected image has invalid dimensions.')
      if (objectEraserPreviewUrlRef.current) URL.revokeObjectURL(objectEraserPreviewUrlRef.current)
      objectEraserPreviewUrlRef.current = previewUrl
      objectEraserSourceFileRef.current = file
      setObjectEraserImageSize({ width: image.naturalWidth, height: image.naturalHeight })
      previewUrl = null
    } catch (error) {
      if (sequence === objectEraserLoadSequenceRef.current) {
        setObjectEraserError(error instanceof Error ? error.message : 'Could not prepare the selected image.')
      }
    } finally {
      if (previewUrl) URL.revokeObjectURL(previewUrl)
      if (sequence === objectEraserLoadSequenceRef.current) setObjectEraserBusy(false)
    }
  }, [objectEraserBusy, objectEraserLoadSequenceRef])


  // Object and background detection are deferred until the user explicitly starts them.
  // Opening either panel only loads the selected photo locally.
  useEffect(() => {
    if ((activePanel === 'object-eraser' || activePanel === 'background-eraser' || activePanel === 'blur' || activePanel === 'ai-blur' || activePanel === 'face-retouch') && selectedElement?.kind === 'image' && !objectEraserBusy && !objectEraserImageSize && !objectEraserError) {
      void loadObjectEraserImage(selectedElement)
    }
  }, [activePanel, selectedElementId, objectEraserImageSize, objectEraserBusy, objectEraserError, loadObjectEraserImage])

  const removeBackgroundWithBria = async () => {
    if (!selectedElement || selectedElement.kind !== 'image' || !objectEraserImageSize || !objectEraserSourceFileRef.current || backgroundEraserRemoveBusy || objectEraserBusy) return
    const sourceFile = objectEraserSourceFileRef.current
    setBackgroundEraserRemoveBusy(true)
    setBackgroundEraserError('')
    try {
      // Send the complete, unmodified source file. Bria RMBG 3.0 removes the
      // background while preserving foreground alpha; it needs no prompt or mask.
      const form = new FormData()
      form.append('image', sourceFile, sourceFile.name || selectedElement.name || 'original-photo')
      const response = await fetch('/api/studio/background-eraser/remove', {
        method: 'POST',
        body: form,
        credentials: 'same-origin',
        cache: 'no-store',
      })
      if (!response.ok) {
        let payload: any = null
        try { payload = await response.json() } catch { /* use fallback below */ }
        throw new Error(typeof payload?.error === 'string' ? payload.error : 'Bria could not remove the background. Your original photo is unchanged.')
      }
      const blob = await response.blob()
      if (blob.type !== 'image/png' || blob.size < 100) {
        throw new Error('Bria did not return a valid transparent PNG. Your original photo is unchanged.')
      }
      const baseName = selectedElement.name.replace(/\.[^.]+$/, '') || 'studio-image'
      const file = new File([blob], baseName + '-background-removed.png', { type: 'image/png' })
      const storagePath = await uploadStudioAsset(projectId, file)
      const url = await createStudioAssetUrl(storagePath)
      const result = {
        url,
        storagePath,
        name: file.name,
        fileSize: file.size,
        backgroundOriginalStoragePath: selectedElement.backgroundOriginalStoragePath || selectedElement.storagePath,
        backgroundOriginalName: selectedElement.backgroundOriginalName || selectedElement.name,
        backgroundOriginalFileSize: selectedElement.backgroundOriginalFileSize ?? selectedElement.fileSize,
      }
      backgroundEraserUndoRef.current = { ...selectedElement }
      backgroundEraserRedoRef.current = null
      setElements(items => items.map(item => item.id === selectedElement.id ? { ...item, ...result } : item))
      setBackgroundEraserDownloadUrl(URL.createObjectURL(blob))
      setBackgroundEraserError('')
      setNotice('Background removed. The transparent PNG is saved to your Studio image layer and ready to download.')
      if (objectEraserPreviewUrlRef.current) URL.revokeObjectURL(objectEraserPreviewUrlRef.current)
      objectEraserPreviewUrlRef.current = null
      objectEraserSourceFileRef.current = null
      setObjectEraserImageSize(null)
    } catch (error) {
      setBackgroundEraserError(error instanceof Error ? error.message : 'Background removal failed. Your original photo is unchanged.')
    } finally {
      setBackgroundEraserRemoveBusy(false)
    }
  }

  const restoreBackgroundToOriginal = async () => {
    if (!selectedElement || selectedElement.kind !== 'image' || !selectedElement.backgroundOriginalStoragePath || backgroundEraserRemoveBusy || objectEraserBusy) return
    setBackgroundEraserRemoveBusy(true)
    setBackgroundEraserError('')
    try {
      // Restore the exact source asset saved before background removal. This
      // avoids another AI request and preserves the original photo unchanged.
      const originalStoragePath = selectedElement.backgroundOriginalStoragePath
      const originalUrl = await createStudioAssetUrl(originalStoragePath)
      backgroundEraserUndoRef.current = { ...selectedElement }
      backgroundEraserRedoRef.current = null
      setElements(items => items.map(item => item.id === selectedElement.id ? {
        ...item,
        url: originalUrl,
        storagePath: originalStoragePath,
        name: selectedElement.backgroundOriginalName || selectedElement.name.replace(/-background-removed\.png$/i, ''),
        fileSize: selectedElement.backgroundOriginalFileSize ?? selectedElement.fileSize,
        backgroundOriginalStoragePath: undefined,
        backgroundOriginalName: undefined,
        backgroundOriginalFileSize: undefined,
      } : item))
      setBackgroundEraserDownloadUrl(null)
      objectEraserSourceFileRef.current = null
      setObjectEraserImageSize(null)
      void loadObjectEraserImage({
        ...selectedElement,
        url: originalUrl,
        storagePath: originalStoragePath,
        name: selectedElement.backgroundOriginalName || selectedElement.name.replace(/-background-removed\.png$/i, ''),
        fileSize: selectedElement.backgroundOriginalFileSize ?? selectedElement.fileSize,
      })
      setNotice('Original background restored. Your full photo is back in the Studio layer.')
    } catch (error) {
      setBackgroundEraserError(error instanceof Error ? error.message : 'Could not restore the original background. Your edited photo is unchanged.')
    } finally {
      setBackgroundEraserRemoveBusy(false)
    }
  }

  const undoBackgroundEraserStep = () => {
    const snapshot = backgroundEraserUndoRef.current
    if (!snapshot || !selectedElement) return
    backgroundEraserRedoRef.current = { ...selectedElement }
    setElements(items => items.map(item => item.id === snapshot.id ? { ...snapshot } : item))
    backgroundEraserUndoRef.current = null
    setBackgroundEraserDownloadUrl(null)
    setBackgroundEraserError('')
    objectEraserSourceFileRef.current = null
    setObjectEraserImageSize(null)
    setNotice('Undid the last Background Eraser edit. Object Eraser history is unchanged.')
  }
  const redoBackgroundEraserStep = () => {
    const snapshot = backgroundEraserRedoRef.current
    if (!snapshot || !selectedElement) return
    backgroundEraserUndoRef.current = { ...selectedElement }
    setElements(items => items.map(item => item.id === snapshot.id ? { ...snapshot } : item))
    backgroundEraserRedoRef.current = null
    setBackgroundEraserDownloadUrl(null)
    setBackgroundEraserError('')
    objectEraserSourceFileRef.current = null
    setObjectEraserImageSize(null)
    setNotice('Redid the last Background Eraser edit.')
  }

  const clearObjectEraserResult = () => {
    setObjectEraserResultUrl(current => {
      if (current?.startsWith('blob:')) URL.revokeObjectURL(current)
      return null
    })
  }

  const undoObjectEraserStep = () => {
    const history = objectEraserUndoRef.current
    const snapshot = history[history.length - 1]
    if (!snapshot || !selectedElement || snapshot.id !== selectedElement.id) return
    objectEraserRedoRef.current = [...objectEraserRedoRef.current, { ...selectedElement }]
    objectEraserUndoRef.current = history.slice(0, -1)
    setElements(items => items.map(item => item.id === snapshot.id ? { ...snapshot } : item))
    objectEraserSourceFileRef.current = null
    setBackgroundEraserError('')
    setObjectEraserManualPoints([])
    setObjectEraserImageSize(null)
    setObjectEraserError('')
    setNotice('Undid the last Object Eraser edit.')
  }
  const redoObjectEraserStep = () => {
    const history = objectEraserRedoRef.current
    const snapshot = history[history.length - 1]
    if (!snapshot || !selectedElement || snapshot.id !== selectedElement.id) return
    objectEraserUndoRef.current = [...objectEraserUndoRef.current, { ...selectedElement }]
    objectEraserRedoRef.current = history.slice(0, -1)
    setElements(items => items.map(item => item.id === snapshot.id ? { ...snapshot } : item))
    objectEraserSourceFileRef.current = null
    setBackgroundEraserError('')
    setObjectEraserManualPoints([])
    setObjectEraserImageSize(null)
    setObjectEraserError('')
    setNotice('Restored the last Object Eraser edit.')
  }
  const removeSelectedObjectWithAI = async () => {
    const selection = objectEraserManualPoints
    if (!selectedElement || selectedElement.kind !== 'image' || !objectEraserImageSize || !selection.length
      || objectEraserInpaintBusy || objectEraserBusy) return

    const sourceKey = selectedElement.storagePath || selectedElement.id
    const selectionKey = getObjectEraserBrushRegionKey(selection, objectEraserBrushSize, objectEraserImageSize.width, objectEraserImageSize.height)
    const cachedEntry = Array.from(objectEraserResultCacheRef.current.values()).find(entry =>
      entry.sourceKey === sourceKey && entry.selectionKey === selectionKey
    )
    const applyCachedResult = async (entry: ObjectEraserCachedRemoval) => {
      try {
        const freshUrl = await createStudioAssetUrl(entry.result.storagePath)
        const result = { ...entry.result, url: freshUrl }
        objectEraserUndoRef.current = [...objectEraserUndoRef.current, { ...selectedElement }]
        objectEraserRedoRef.current = []
        setElements(items => items.map(item => item.id === selectedElement.id ? { ...item, ...result } : item))
        if (objectEraserPreviewUrlRef.current) URL.revokeObjectURL(objectEraserPreviewUrlRef.current)
        objectEraserPreviewUrlRef.current = null
        objectEraserSourceFileRef.current = null
        setObjectEraserImageSize(null)
        setObjectEraserManualPoints([])
        setObjectEraserManualDrawing(false)
        setObjectEraserCursor(null)
        setObjectEraserError('')
        setNotice('Reused the previous removal result. No additional AI editing credits were used.')
      } catch {
        setObjectEraserError('The saved removal result could not be reopened. Please try the removal again.')
      }
    }
    if (cachedEntry) {
      await applyCachedResult(cachedEntry)
      return
    }
    if (!selectedElement.storagePath) {
      setObjectEraserError('This image is not saved in the Studio project yet. Re-import it and try again.')
      return
    }
    if (!objectEraserSourceFileRef.current) {
      setObjectEraserError('The image is still preparing. Please wait a moment and try again.')
      return
    }

    setObjectEraserInpaintBusy(true)
    setObjectEraserError('')
    clearObjectEraserResult()
    try {
      // The user's brush stroke is the complete selection. No object detector,
      // segmentation model, or secondary AI request is involved.
      const maskCanvas = document.createElement('canvas')
      maskCanvas.width = objectEraserImageSize.width
      maskCanvas.height = objectEraserImageSize.height
      const maskContext = maskCanvas.getContext('2d', { willReadFrequently: true })
      if (!maskContext) throw new Error('Could not prepare the object selection mask.')

      maskContext.fillStyle = '#000000'
      maskContext.fillRect(0, 0, maskCanvas.width, maskCanvas.height)
      maskContext.strokeStyle = '#ffffff'
      maskContext.fillStyle = '#ffffff'
      maskContext.lineCap = 'round'
      maskContext.lineJoin = 'round'
      maskContext.lineWidth = objectEraserBrushSize * 2
      if (selection.length === 1) {
        maskContext.beginPath()
        maskContext.arc(selection[0][0], selection[0][1], objectEraserBrushSize, 0, Math.PI * 2)
        maskContext.fill()
      } else {
        maskContext.beginPath()
        maskContext.moveTo(selection[0][0], selection[0][1])
        for (let index = 1; index < selection.length; index++) {
          maskContext.lineTo(selection[index][0], selection[index][1])
        }
        maskContext.stroke()
      }

      // Bria expects a binary mask: white = remove, black = preserve.
      // Threshold antialiased canvas edges so the API receives only 0/255 pixels.
      const maskImage = maskContext.getImageData(0, 0, maskCanvas.width, maskCanvas.height)
      let selectedPixels = 0
      for (let index = 0; index < maskImage.data.length; index += 4) {
        const selected = maskImage.data[index] > 127
        const value = selected ? 255 : 0
        maskImage.data[index] = value
        maskImage.data[index + 1] = value
        maskImage.data[index + 2] = value
        maskImage.data[index + 3] = 255
        if (selected) selectedPixels++
      }
      maskContext.putImageData(maskImage, 0, 0)
      const maskCoverage = selectedPixels / (maskCanvas.width * maskCanvas.height)
      if (maskCoverage <= 0.00005) throw new Error('The highlighted area is too small. Brush over the object and try again.')
      if (maskCoverage > 0.45) throw new Error('The highlighted area covers too much of the photo. Highlight only the object you want to remove.')

      const maskDataUrl = maskCanvas.toDataURL('image/png')
      const response = await fetch('/api/studio/object-eraser/inpaint', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify({
          projectId,
          storagePath: selectedElement.storagePath,
          imageWidth: objectEraserImageSize.width,
          imageHeight: objectEraserImageSize.height,
          maskDataUrl,
        }),
      })
      if (!response.ok) {
        let payload: any = null
        try { payload = await response.json() } catch { /* keep fallback */ }
        throw new Error(payload?.error || 'Bria AI object removal failed.')
      }
      const blob = await response.blob()
      if (!blob.type.startsWith('image/') || blob.size < 100) throw new Error('Bria returned an invalid or empty edited image.')

      const baseName = selectedElement.name.replace(/\.[^.]+$/, '') || 'studio-image'
      const outputExtension = blob.type === 'image/webp' ? 'webp' : blob.type === 'image/jpeg' ? 'jpg' : 'png'
      const file = new File([blob], baseName + '-object-erased.' + outputExtension, { type: blob.type || 'image/png' })
      const storagePath = await uploadStudioAsset(projectId, file)
      const url = await createStudioAssetUrl(storagePath)
      const result = {
        url,
        storagePath,
        name: file.name,
        fileSize: file.size,
        originalStoragePath: selectedElement.originalStoragePath || selectedElement.storagePath,
        originalName: selectedElement.originalName || selectedElement.name,
        originalFileSize: selectedElement.originalFileSize ?? selectedElement.fileSize,
      }
      objectEraserUndoRef.current = [...objectEraserUndoRef.current, { ...selectedElement }]
      objectEraserRedoRef.current = []
      setElements(items => items.map(item => item.id === selectedElement.id ? { ...item, ...result } : item))
      objectEraserResultCacheRef.current.set(sourceKey + '::' + selectionKey, {
        sourceKey,
        label: 'manual brush selection',
        polygons: [],
        selectionKey,
        result,
      })
      clearObjectEraserResult()
      if (objectEraserPreviewUrlRef.current) URL.revokeObjectURL(objectEraserPreviewUrlRef.current)
      objectEraserPreviewUrlRef.current = null
      objectEraserSourceFileRef.current = null
      setObjectEraserImageSize(null)
      setObjectEraserManualPoints([])
      setObjectEraserManualDrawing(false)
      setObjectEraserCursor(null)
      setObjectEraserError('')
      setNotice('Highlighted object removed with Bria AI. Undo restores the previous image.')
    } catch (error) {
      setObjectEraserError(error instanceof Error ? error.message : 'Object removal failed. Your original image is unchanged.')
    } finally {
      setObjectEraserBusy(false)
      setObjectEraserInpaintBusy(false)
    }
  }

  const applyObjectEraserResult = async () => {
    if (!objectEraserResultUrl || !selectedElement || selectedElement.kind !== 'image' || objectEraserApplyBusy) return
    setObjectEraserApplyBusy(true); setObjectEraserError('')
    try {
      const response = await fetch(objectEraserResultUrl)
      if (!response.ok) throw new Error('Could not download the AI-edited image.')
      const blob = await response.blob()
      if (!blob.type.startsWith('image/')) throw new Error('AI service returned an invalid image file.')
      const baseName = selectedElement.name.replace(/\.[^.]+$/, '') || 'studio-image'
      const file = new File([blob], baseName + '-object-erased.png', { type: blob.type || 'image/png' })
      const storagePath = await uploadStudioAsset(projectId, file)
      const url = await createStudioAssetUrl(storagePath)
      setElements(items => items.map(item => item.id === selectedElement.id ? { ...item, url, storagePath, name: file.name, fileSize: file.size, originalStoragePath: item.originalStoragePath || item.storagePath, originalName: item.originalName || item.name, originalFileSize: item.originalFileSize ?? item.fileSize } : item))
      clearObjectEraserResult()
      setObjectEraserError('')
      setNotice('AI object removal applied to the Studio image. The original upload remains saved.')
    } catch (error) {
      setObjectEraserError(error instanceof Error ? error.message : 'Could not apply the edited image to Studio.')
    } finally { setObjectEraserApplyBusy(false) }
  }

  const applyBlurStroke = async () => {
    const target=selectedElement, sourceFile=objectEraserSourceFileRef.current, size=objectEraserImageSize
    if(!target||target.kind!=='image'||!sourceFile||!size||!blurPoints.length||blurBusy){setBlurError('Brush over the part of the image you want to blur first.');return}
    setBlurBusy(true);setBlurError('')
    try {
      const bitmap=await createImageBitmap(sourceFile), width=bitmap.width, height=bitmap.height
      if(!width||!height||width*height>40000000)throw new Error('This image is too large to blur safely.')
      const base=document.createElement('canvas');base.width=width;base.height=height
      const bc=base.getContext('2d');if(!bc)throw new Error('Could not prepare the image.')
      bc.drawImage(bitmap,0,0);bitmap.close()
      const mask=document.createElement('canvas');mask.width=width;mask.height=height
      const mc=mask.getContext('2d');if(!mc)throw new Error('Could not prepare the brush selection.')
      mc.strokeStyle='#fff';mc.fillStyle='#fff';mc.lineCap='round';mc.lineJoin='round';mc.lineWidth=blurBrushSize
      if(blurPoints.length===1){mc.beginPath();mc.arc(blurPoints[0][0],blurPoints[0][1],blurBrushSize/2,0,Math.PI*2);mc.fill()}
      else{mc.beginPath();mc.moveTo(blurPoints[0][0],blurPoints[0][1]);for(const p of blurPoints.slice(1))mc.lineTo(p[0],p[1]);mc.stroke()}
      const blurred=document.createElement('canvas');blurred.width=width;blurred.height=height
      const blc=blurred.getContext('2d');if(!blc)throw new Error('Could not render blur.')
      blc.filter='blur('+Math.max(1,Math.round(blurIntensity/100*24))+'px)';blc.drawImage(base,0,0);blc.filter='none'
      const alpha=document.createElement('canvas');alpha.width=width;alpha.height=height
      const ac=alpha.getContext('2d');if(!ac)throw new Error('Could not preserve transparency.');ac.drawImage(base,0,0)
      const masked=document.createElement('canvas');masked.width=width;masked.height=height
      const mxc=masked.getContext('2d');if(!mxc)throw new Error('Could not mask blur.')
      mxc.drawImage(blurred,0,0);mxc.globalCompositeOperation='destination-in';mxc.drawImage(mask,0,0);mxc.drawImage(alpha,0,0)
      const result=document.createElement('canvas');result.width=width;result.height=height
      const rc=result.getContext('2d');if(!rc)throw new Error('Could not create the edited image.')
      rc.drawImage(base,0,0);rc.drawImage(masked,0,0)
      const blob=await new Promise<Blob>((resolve,reject)=>result.toBlob(v=>v?resolve(v):reject(new Error('Could not encode blurred image.')),'image/png'))
      const file=new File([blob],(target.name.replace(/\.[^.]+$/,'')||'studio-image')+'-blurred.png',{type:'image/png'})
      const storagePath=await uploadStudioAsset(projectId,file),url=await createStudioAssetUrl(storagePath)
      blurUndoRef.current=[...blurUndoRef.current,{...target}].slice(-30);blurRedoRef.current=[]
      if(!blurBaselineRef.current||blurBaselineRef.current.id!==target.id)blurBaselineRef.current={...target}
      setElements(items=>items.map(item=>item.id===target.id?{...item,url,storagePath,name:file.name,fileSize:file.size}:item))
      objectEraserSourceFileRef.current=new File([blob],file.name,{type:'image/png'})
      setObjectEraserImageSize({width,height})
      if(objectEraserPreviewUrlRef.current)URL.revokeObjectURL(objectEraserPreviewUrlRef.current)
      objectEraserPreviewUrlRef.current=URL.createObjectURL(blob)
      setBlurPoints([]);setNotice('Blur applied only inside the brushed area. Image transparency is preserved.')
    }catch(e){setBlurError(e instanceof Error?e.message:'Could not apply blur.')}
    finally{setBlurBusy(false)}
  }
  const undoBlurStep=()=>{const previous=blurUndoRef.current.pop();if(!previous||!selectedElement)return;blurRedoRef.current=[...blurRedoRef.current,{...selectedElement}];setElements(items=>items.map(item=>item.id===previous.id?{...previous}:item));objectEraserSourceFileRef.current=null;setObjectEraserImageSize(null);setBlurPoints([]);setBlurError('')}
  const redoBlurStep=()=>{const next=blurRedoRef.current.pop();if(!next||!selectedElement)return;blurUndoRef.current=[...blurUndoRef.current,{...selectedElement}];setElements(items=>items.map(item=>item.id===next.id?{...next}:item));objectEraserSourceFileRef.current=null;setObjectEraserImageSize(null);setBlurPoints([]);setBlurError('')}
  const resetBlurEdits=()=>{const baseline=blurBaselineRef.current;if(!baseline||!selectedElement){setBlurPoints([]);setBlurError('');return}setElements(items=>items.map(item=>item.id===baseline.id?{...baseline}:item));blurUndoRef.current=[];blurRedoRef.current=[];blurBaselineRef.current=null;setBlurPoints([]);setBlurError('');objectEraserSourceFileRef.current=null;setObjectEraserImageSize(null);setNotice('Blur changes reset to the image state from when Blur was first opened.')}
  const selectedElement = elements.find(item => item.id === selectedElementId) || null
  const trimDraftForSelectedElement = selectedElement?.kind === 'video' && trimDraftRange?.elementId === selectedElement.id ? trimDraftRange : null
  const trimDraftStart = trimDraftForSelectedElement?.trimStart ?? selectedElement?.trimStart ?? 0
  const trimDraftEnd = trimDraftForSelectedElement?.trimEnd ?? selectedElement?.trimEnd ?? 0
  const getElementTimelineDuration = (element: Pick<ElementLayer, 'kind' | 'trimStart' | 'trimEnd' | 'playbackRate'>) => Math.max(0.1, element.kind === 'video' ? getStudioVideoTimelineDuration(element.trimStart, element.trimEnd, element.playbackRate) : element.trimEnd - element.trimStart)
  const getElementSourceTimeAtTimelineTime = (element: Pick<ElementLayer, 'kind' | 'trimStart' | 'trimEnd' | 'playbackRate' | 'timelineStart'>, timelineTime: number) => element.kind === 'video' ? getStudioVideoSourceTime(element.trimStart, element.trimEnd, element.playbackRate, timelineTime - element.timelineStart) : Math.min(element.trimEnd, element.trimStart + Math.max(0, timelineTime - element.timelineStart))
  const setSelectedVideoPlaybackRate = (value: number) => {
    if (!selectedElement || selectedElement.kind !== 'video') return
    const playbackRate = normalizeStudioVideoPlaybackRate(value)
    setElements(items => items.map(item => item.id === selectedElement.id ? {
      ...item,
      playbackRate,
      animationTracks: normalizeElementAnimationTracks(item.animationTracks, getStudioVideoTimelineDuration(item.trimStart, item.trimEnd, playbackRate)),
    } : item))
  }
  const openVideoTrimPanel = () => {
    if (!selectedElement || selectedElement.kind !== 'video') return
    trimPreviewVideoRef.current?.pause()
    setTrimPreviewPlaying(false)
    setTrimDraftRange({ elementId: selectedElement.id, trimStart: selectedElement.trimStart, trimEnd: selectedElement.trimEnd })
    setTrimPreviewTime(selectedElement.trimStart)
    setActivePanel('trim')
  }
  const cancelVideoTrimDraft = () => {
    trimHandleDragRef.current = null
    trimPreviewVideoRef.current?.pause()
    setTrimPreviewPlaying(false)
    setTrimDraftRange(null)
    setActivePanel('edit')
  }
  const applyVideoTrimDraft = () => {
    if (!selectedElement || selectedElement.kind !== 'video' || !trimDraftForSelectedElement) return
    const trimStart = trimDraftForSelectedElement.trimStart
    const trimEnd = trimDraftForSelectedElement.trimEnd
    const playbackRate = normalizeStudioVideoPlaybackRate(selectedElement.playbackRate)
    trimHandleDragRef.current = null
    trimPreviewVideoRef.current?.pause()
    setTrimPreviewPlaying(false)
    setElements(items => items.map(item => {
      if (item.id !== selectedElement.id) return item
      const timelineShift = getStudioVideoTimelineDelta(trimStart - item.trimStart, playbackRate)
      const timelineDuration = getStudioVideoTimelineDuration(trimStart, trimEnd, playbackRate)
      return { ...item, trimStart, trimEnd, timelineStart: Math.max(0, item.timelineStart + timelineShift), animationTracks: normalizeElementAnimationTracks(item.animationTracks, timelineDuration) }
    }))
    setTrimPreviewTime(trimStart)
    setTrimDraftRange(null)
    setActivePanel('edit')
  }
  const beginVideoTrimHandle = (event: ReactPointerEvent<HTMLButtonElement>, edge: 'left' | 'right') => {
    if (!selectedElement || selectedElement.kind !== 'video' || !trimDraftForSelectedElement) return
    event.preventDefault()
    event.stopPropagation()
    event.currentTarget.setPointerCapture(event.pointerId)
    trimHandleDragRef.current = {
      edge, pointerId: event.pointerId, startX: event.clientX,
      startTrimStart: trimDraftForSelectedElement.trimStart,
      startTrimEnd: trimDraftForSelectedElement.trimEnd,
      startTimelineStart: selectedElement.timelineStart,
      duration: selectedElement.duration,
    }
  }
  const moveVideoTrimHandle = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const drag = trimHandleDragRef.current
    if (!drag || drag.pointerId !== event.pointerId || !selectedElement || selectedElement.kind !== 'video') return
    const bounds = trimTimelineRef.current?.getBoundingClientRect()
    if (!bounds || bounds.width <= 0) return
    const sourceDelta = ((event.clientX - drag.startX) / bounds.width) * drag.duration
    setTrimDraftRange(current => {
      if (!current || current.elementId !== selectedElement.id) return current
      if (drag.edge === 'left') {
        const nextStart = Math.max(0, Math.min(drag.startTrimEnd - 0.1, drag.startTrimStart + sourceDelta))
        return { ...current, trimStart: nextStart }
      }
      const nextEnd = Math.max(drag.startTrimStart + 0.1, Math.min(drag.duration, drag.startTrimEnd + sourceDelta))
      return { ...current, trimEnd: nextEnd }
    })
  }
  const endVideoTrimHandle = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (trimHandleDragRef.current?.pointerId === event.pointerId) trimHandleDragRef.current = null
  }
  const toggleTrimPreviewPlayback = () => {
    const video = trimPreviewVideoRef.current
    if (!video || !selectedElement || selectedElement.kind !== 'video' || !trimDraftForSelectedElement) return
    if (!video.paused) {
      video.pause()
      setTrimPreviewPlaying(false)
      return
    }
    video.playbackRate = normalizeStudioVideoPlaybackRate(selectedElement.playbackRate)
    if (video.currentTime < trimDraftStart || video.currentTime >= trimDraftEnd - 0.04) video.currentTime = trimDraftStart
    void video.play().then(() => setTrimPreviewPlaying(true)).catch(() => setTrimPreviewPlaying(false))
  }
  useEffect(() => {
    const video = trimPreviewVideoRef.current
    if (activePanel !== 'trim' || selectedElement?.kind !== 'video' || !trimDraftForSelectedElement) {
      if (video && !video.paused) video.pause()
      setTrimPreviewPlaying(false)
      if (activePanel !== 'trim' && trimDraftRange) setTrimDraftRange(null)
      return
    }
    if (!video) return
    video.playbackRate = normalizeStudioVideoPlaybackRate(selectedElement.playbackRate)
    if (video.currentTime < trimDraftStart || video.currentTime >= trimDraftEnd) {
      video.pause()
      video.currentTime = trimDraftStart
      setTrimPreviewTime(trimDraftStart)
      setTrimPreviewPlaying(false)
    }
  }, [activePanel, selectedElement?.id, selectedElement?.kind, selectedElement?.playbackRate, trimDraftForSelectedElement?.elementId, trimDraftStart, trimDraftEnd])
  const selectedElementIsSketch = selectedElement?.kind === 'image' && isSketchCustomizedAssetName(selectedElement.name)
  const selectedElementIsDrawing = selectedElement?.kind === 'image' && isDrawingCustomizedAssetName(selectedElement.name)
  const selectedElementIsAnime = selectedElement?.kind === 'image' && isAnimeCustomizedAssetName(selectedElement.name)
  const selectedElementIsPixelArt = selectedElement?.kind === 'image' && isPixelArtCustomizedAssetName(selectedElement.name)
  const selectedElementIsTextArt = selectedElement?.kind === 'image' && isTextArtCustomizedAssetName(selectedElement.name)
  const selectedElementIsOneLine = selectedElement?.kind === 'image' && isOneLineCustomizedAssetName(selectedElement.name)
  const selectedElementIsRealistic = selectedElement?.kind === 'image' && isRealisticCustomizedAssetName(selectedElement.name)
  const selectedElementIs3D = selectedElement?.kind === 'image' && isThreeDCustomizedAssetName(selectedElement.name)

  const clearAiBlurPreview = () => {
    aiBlurRequestRef.current += 1
    if (aiBlurPreviewUrlRef.current) URL.revokeObjectURL(aiBlurPreviewUrlRef.current)
    aiBlurPreviewUrlRef.current = null
    setAiBlurPreviewUrl(null)
    setAiBlurPreviewBlob(null)
    setAiBlurBusy(false)
  }

  const generateAiBlur = async () => {
    const target = selectedElement
    const sourceFile = objectEraserSourceFileRef.current
    const size = objectEraserImageSize
    if (!target || target.kind !== 'image' || !target.storagePath || !sourceFile || !size || !aiBlurPoints.length || aiBlurBusy) {
      setAiBlurError('Brush over the object or area you want to blur first.')
      return
    }
    const requestId = ++aiBlurRequestRef.current
    setAiBlurBusy(true); setAiBlurError('')
    let bitmap: ImageBitmap | null = null
    const segmentBitmaps: ImageBitmap[] = []
    try {
      bitmap = await createImageBitmap(sourceFile)
      const width = bitmap.width, height = bitmap.height
      if (width !== size.width || height !== size.height || width * height > 9_437_184) throw new Error('This image size is not supported by AI Blur.')
      const brushCanvas = document.createElement('canvas')
      brushCanvas.width = width; brushCanvas.height = height
      const brushContext = brushCanvas.getContext('2d', { willReadFrequently: true })
      if (!brushContext) throw new Error('Could not prepare the AI Blur brush mask.')
      brushContext.fillStyle = '#fff'; brushContext.strokeStyle = '#fff'
      brushContext.lineCap = 'round'; brushContext.lineJoin = 'round'; brushContext.lineWidth = aiBlurBrushSize
      if (aiBlurPoints.length === 1) {
        brushContext.beginPath(); brushContext.arc(aiBlurPoints[0][0], aiBlurPoints[0][1], aiBlurBrushSize / 2, 0, Math.PI * 2); brushContext.fill()
      } else {
        brushContext.beginPath(); brushContext.moveTo(aiBlurPoints[0][0], aiBlurPoints[0][1])
        for (const point of aiBlurPoints.slice(1)) brushContext.lineTo(point[0], point[1])
        brushContext.stroke()
      }
      const brushPixels = brushContext.getImageData(0, 0, width, height).data
      let brushPixelCount = 0
      for (let i = 3; i < brushPixels.length; i += 4) if (brushPixels[i] > 127) brushPixelCount++
      if (!brushPixelCount) throw new Error('Brush over the object you want to blur first.')

      const maskBlob = await new Promise<Blob>((resolve, reject) => brushCanvas.toBlob(value => value ? resolve(value) : reject(new Error('Could not encode the brush mask.')), 'image/png'))
      const form = new FormData()
      form.set('projectId', projectId); form.set('storagePath', target.storagePath)
      form.set('imageWidth', String(width)); form.set('imageHeight', String(height))
      form.set('mask', maskBlob, 'ai-blur-mask.png')
      const response = await fetch('/api/studio/ai-blur', { method: 'POST', credentials: 'same-origin', cache: 'no-store', body: form })
      const payload = await response.json() as { ok?: boolean; error?: string; masks?: Array<{ id: number; area: number; confidence: number; pngBase64: string }> }
      if (!response.ok || !payload.ok || !Array.isArray(payload.masks)) throw new Error(payload.error || 'Bria could not identify the selected object.')

      const matchedSegments: Array<{ canvas: HTMLCanvasElement; area: number; overlap: number; brushCoverage: number; segmentPrecision: number; diceScore: number; confidence: number }> = []
      for (const candidate of payload.masks) {
        if (!candidate.pngBase64) continue
        const raw = Uint8Array.from(atob(candidate.pngBase64), char => char.charCodeAt(0))
        const candidateBitmap = await createImageBitmap(new Blob([raw], { type: 'image/png' }))
        segmentBitmaps.push(candidateBitmap)
        if (candidateBitmap.width !== width || candidateBitmap.height !== height) continue
        const candidateCanvas = document.createElement('canvas')
        candidateCanvas.width = width; candidateCanvas.height = height
        const candidateContext = candidateCanvas.getContext('2d', { willReadFrequently: true })
        if (!candidateContext) continue
        candidateContext.drawImage(candidateBitmap, 0, 0)
        const pixels = candidateContext.getImageData(0, 0, width, height).data
        let area = 0, overlap = 0
        for (let i = 0; i < pixels.length; i += 4) {
          // Bria returns binary masks: white (255) is the segment, black (0) is outside.
          const isObject = pixels[i + 3] > 127 && (pixels[i] + pixels[i + 1] + pixels[i + 2]) / 3 > 127
          if (isObject) {
            area++
            if (brushPixels[i + 3] > 127) overlap++
          }
        }
        // A brush can extend beyond a small object. Measure the actual intersection
        // instead of requiring an arbitrary 42% of every brush pixel to be inside it.
        if (overlap < 8 || area <= 0 || area >= width * height * 0.985) continue
        const brushCoverage = overlap / brushPixelCount
        const segmentPrecision = overlap / area
        const diceScore = (2 * overlap) / (brushPixelCount + area)
        matchedSegments.push({
          canvas: candidateCanvas,
          area,
          overlap,
          brushCoverage,
          segmentPrecision,
          diceScore,
          confidence: Number.isFinite(candidate.confidence) ? Math.max(0, Math.min(1, candidate.confidence)) : 0,
        })
      }

      // A brush is often deliberately wider than a small target (glasses, logos,
      // jewelry). Requiring 35% of every brush pixel to land inside one segment
      // rejects valid small-object masks. First prefer a strong intersection;
      // then use a conservative fallback for narrow objects while still requiring
      // meaningful coverage of the segment itself.
      const minimumOverlap = Math.max(12, Math.ceil(brushPixelCount * 0.003))
      const rankSegments = (items: typeof matchedSegments) => items.sort((a, b) =>
        b.diceScore - a.diceScore ||
        b.segmentPrecision - a.segmentPrecision ||
        b.confidence - a.confidence ||
        a.area - b.area
      )
      const preferredSegments = rankSegments(matchedSegments.filter(segment =>
        segment.overlap >= minimumOverlap &&
        segment.brushCoverage >= 0.08 &&
        segment.segmentPrecision >= 0.04
      ))
      const fallbackSegments = rankSegments(matchedSegments.filter(segment =>
        segment.overlap >= Math.max(16, Math.ceil(brushPixelCount * 0.01)) &&
        segment.brushCoverage >= 0.01 &&
        segment.segmentPrecision >= 0.08
      ))
      const selectedSegment = preferredSegments[0] || fallbackSegments[0]
      if (!selectedSegment) {
        throw new Error('Bria could not find a sufficiently precise object under the brush. Brush more directly over the object (not the surrounding person or background) and try again.')
      }
      const selectedMask = selectedSegment.canvas
      const selectedMaskContext = selectedMask.getContext('2d', { willReadFrequently: true })
      if (!selectedMaskContext) throw new Error('Could not read the selected Bria object mask.')

      // Bria returns an RGB black/white mask. Canvas destination-in uses alpha,
      // not RGB luminance; convert white object pixels to opaque and black
      // background pixels to transparent before clipping the blur layer.
      const selectedMaskPixels = selectedMaskContext.getImageData(0, 0, width, height).data
      const alphaMask = document.createElement('canvas')
      alphaMask.width = width
      alphaMask.height = height
      const alphaMaskContext = alphaMask.getContext('2d')
      if (!alphaMaskContext) throw new Error('Could not prepare the selected object alpha mask.')
      const alphaMaskImage = alphaMaskContext.createImageData(width, height)
      alphaMaskImage.data.set(briaMaskToAlphaPixels(selectedMaskPixels))
      alphaMaskContext.putImageData(alphaMaskImage, 0, 0)

      // The final blur is a deterministic pixel operation, not generative image editing.
      // That guarantees the object cannot be erased, replaced, recoloured or redesigned.
      const blurRadius = Math.max(1, Math.round((aiBlurIntensity / 100) * 28))
      const blurredCanvas = document.createElement('canvas')
      blurredCanvas.width = width; blurredCanvas.height = height
      const blurredContext = blurredCanvas.getContext('2d')
      if (!blurredContext) throw new Error('Could not prepare the blur effect.')
      blurredContext.filter = 'blur(' + blurRadius + 'px)'
      blurredContext.drawImage(bitmap, 0, 0)
      blurredContext.filter = 'none'

      const overlay = document.createElement('canvas')
      overlay.width = width; overlay.height = height
      const overlayContext = overlay.getContext('2d')
      if (!overlayContext) throw new Error('Could not compose the selected object blur.')
      overlayContext.drawImage(blurredCanvas, 0, 0)
      overlayContext.globalCompositeOperation = 'destination-in'
      overlayContext.filter = 'blur(1px)'
      overlayContext.drawImage(alphaMask, 0, 0)
      overlayContext.filter = 'none'
      // Keep the original alpha channel exactly, including transparent PNG edges.
      const sourceAlpha = document.createElement('canvas')
      sourceAlpha.width = width; sourceAlpha.height = height
      const sourceAlphaContext = sourceAlpha.getContext('2d')
      if (!sourceAlphaContext) throw new Error('Could not preserve the source transparency.')
      sourceAlphaContext.drawImage(bitmap, 0, 0)
      overlayContext.globalCompositeOperation = 'destination-in'
      overlayContext.drawImage(sourceAlpha, 0, 0)

      const result = document.createElement('canvas')
      result.width = width; result.height = height
      const resultContext = result.getContext('2d')
      if (!resultContext) throw new Error('Could not compose the AI Blur preview.')
      resultContext.drawImage(bitmap, 0, 0)
      resultContext.drawImage(overlay, 0, 0)
      const preview = await new Promise<Blob>((resolve, reject) => result.toBlob(value => value ? resolve(value) : reject(new Error('Could not encode the AI Blur preview.')), 'image/png'))
      const url = URL.createObjectURL(preview)
      if (requestId !== aiBlurRequestRef.current || selectedElementId !== target.id) { URL.revokeObjectURL(url); return }
      if (aiBlurPreviewUrlRef.current) URL.revokeObjectURL(aiBlurPreviewUrlRef.current)
      aiBlurPreviewUrlRef.current = url
      setAiBlurPreviewUrl(url); setAiBlurPreviewBlob(preview); setAiBlurPoints([])
    } catch (error) {
      if (requestId === aiBlurRequestRef.current) setAiBlurError(error instanceof Error ? error.message : 'AI Blur failed. Your original image is unchanged.')
    } finally {
      bitmap?.close()
      for (const item of segmentBitmaps) item.close()
      if (requestId === aiBlurRequestRef.current) setAiBlurBusy(false)
    }
  }

  const applyAiBlurPreview = async () => {
    const target = selectedElement, preview = aiBlurPreviewBlob
    if (!target || target.kind !== 'image' || !preview || aiBlurApplyBusy) return
    setAiBlurApplyBusy(true); setAiBlurError('')
    try {
      const file = new File([preview], target.name.replace(/\.[^.]+$/, '') + '-ai-blurred.png', { type: 'image/png' })
      const storagePath = await uploadStudioAsset(projectId, file)
      const url = await createStudioAssetUrl(storagePath)
      setElements(items => items.map(item => item.id === target.id ? { ...item, url, storagePath, name: file.name, fileSize: file.size } : item))
      clearAiBlurPreview(); setAiBlurError('')
      setNotice('AI Blur applied and saved. Unselected areas and original transparency were preserved.')
      objectEraserSourceFileRef.current = null; setObjectEraserImageSize(null)
    } catch (error) { setAiBlurError(error instanceof Error ? error.message : 'Could not apply AI Blur.') }
    finally { setAiBlurApplyBusy(false) }
  }

  useEffect(() => {
    clearAiBlurPreview(); setAiBlurPoints([]); setAiBlurError(''); setAiBlurCursorPoint(null)
  }, [selectedElement?.id, selectedElement?.url])

  const clearFaceRetouchPreview = () => {
    faceRetouchRenderRequestRef.current += 1
    if (faceRetouchPreviewUrlRef.current) URL.revokeObjectURL(faceRetouchPreviewUrlRef.current)
    faceRetouchPreviewUrlRef.current = null
    setFaceRetouchPreviewUrl(null)
    setFaceRetouchPreviewBlob(null)
    setFaceRetouchRendering(false)
  }

  const openFaceRetouch = (returnPanel: 'edit' | 'edit-tools') => {
    faceRetouchDetectRequestRef.current += 1
    setFaceRetouchBusy(false)
    setFaceRetouchReturnPanel(returnPanel)
    setFaceRetouchSettings(FACE_RETOUCH_DEFAULTS)
    setFaceRetouchAnalysis(null)
    faceRetouchSourceBlobRef.current = null
    setFaceRetouchError('')
    setObjectEraserError('')
    clearFaceRetouchPreview()
    setActivePanel('face-retouch')
  }

  const detectFaceRetouch = async () => {
    const target = selectedElement
    const sourceFile = objectEraserSourceFileRef.current
    if (!target || target.kind !== 'image' || !sourceFile || !objectEraserImageSize || faceRetouchBusy) {
      setFaceRetouchError('Select a photo element and wait for its preview to load first.')
      return
    }
    const requestId = ++faceRetouchDetectRequestRef.current
    setFaceRetouchBusy(true)
    setFaceRetouchError('')
    clearFaceRetouchPreview()
    try {
      const analysis = await analyzeFaceRetouchImage(sourceFile)
      if (requestId !== faceRetouchDetectRequestRef.current || selectedElementId !== target.id) return
      faceRetouchSourceBlobRef.current = sourceFile
      setFaceRetouchSettings(FACE_RETOUCH_DEFAULTS)
      setFaceRetouchAnalysis(analysis)
      setFaceRetouchError('')
    } catch (error) {
      if (requestId === faceRetouchDetectRequestRef.current) {
        setFaceRetouchAnalysis(null)
        faceRetouchSourceBlobRef.current = null
        setFaceRetouchError(error instanceof Error ? error.message : 'Could not detect the face in this photo.')
      }
    } finally {
      if (requestId === faceRetouchDetectRequestRef.current) setFaceRetouchBusy(false)
    }
  }

  const applyFaceRetouchPreview = async () => {
    const target = selectedElement
    const preview = faceRetouchPreviewBlob
    if (!target || target.kind !== 'image' || !preview || faceRetouchApplyBusy) return
    setFaceRetouchApplyBusy(true)
    setFaceRetouchError('')
    try {
      const file = new File([preview], (target.name.replace(/\.[^.]+$/, '') || 'studio-image') + '-face-retouched.png', { type: 'image/png' })
      const storagePath = await uploadStudioAsset(projectId, file)
      const url = await createStudioAssetUrl(storagePath)
      setElements(items => items.map(item => item.id === target.id ? { ...item, url, storagePath, name: file.name, fileSize: file.size } : item))
      setNotice('Face Retouch applied. The edited photo is saved in your Studio project and will be included in video export.')
      faceRetouchDetectRequestRef.current += 1
      faceRetouchSourceBlobRef.current = null
      setFaceRetouchAnalysis(null)
      clearFaceRetouchPreview()
      objectEraserSourceFileRef.current = null
      setObjectEraserImageSize(null)
    } catch (error) {
      setFaceRetouchError(error instanceof Error ? error.message : 'Could not save the Face Retouch result.')
    } finally {
      setFaceRetouchApplyBusy(false)
    }
  }

  useEffect(() => {
    if (!faceRetouchAnalysis || !faceRetouchSourceBlobRef.current) return
    const requestId = ++faceRetouchRenderRequestRef.current
    const timer = window.setTimeout(() => {
      const source = faceRetouchSourceBlobRef.current
      if (!source) return
      setFaceRetouchRendering(true)
      setFaceRetouchPreviewBlob(null)
      void renderFaceRetouchPreview(source, faceRetouchAnalysis, faceRetouchSettings)
        .then(blob => {
          const url = URL.createObjectURL(blob)
          if (requestId !== faceRetouchRenderRequestRef.current) {
            URL.revokeObjectURL(url)
            return
          }
          if (faceRetouchPreviewUrlRef.current) URL.revokeObjectURL(faceRetouchPreviewUrlRef.current)
          faceRetouchPreviewUrlRef.current = url
          setFaceRetouchPreviewUrl(url)
          setFaceRetouchPreviewBlob(blob)
          setFaceRetouchError('')
        })
        .catch(error => {
          if (requestId === faceRetouchRenderRequestRef.current) {
            setFaceRetouchError(error instanceof Error ? error.message : 'Could not render the Face Retouch preview.')
          }
        })
        .finally(() => {
          if (requestId === faceRetouchRenderRequestRef.current) setFaceRetouchRendering(false)
        })
    }, 150)
    return () => window.clearTimeout(timer)
  }, [faceRetouchAnalysis, faceRetouchSettings])

  useEffect(() => {
    faceRetouchDetectRequestRef.current += 1
    faceRetouchSourceBlobRef.current = null
    setFaceRetouchAnalysis(null)
    setFaceRetouchBusy(false)
    setFaceRetouchSettings(FACE_RETOUCH_DEFAULTS)
    setFaceRetouchError('')
    clearFaceRetouchPreview()
  }, [selectedElement?.id, selectedElement?.url])



  useEffect(() => () => { if (aiBlurPreviewUrlRef.current) URL.revokeObjectURL(aiBlurPreviewUrlRef.current) }, [])

  const clearAiEditPreview = () => {
    aiEditRequestRef.current += 1
    if (aiEditPreviewUrlRef.current) URL.revokeObjectURL(aiEditPreviewUrlRef.current)
    aiEditPreviewUrlRef.current = null
    setAiEditPreviewUrl(null)
    setAiEditPreviewBlob(null)
    setAiEditBusy(false)
  }

  const resetAiEdit = () => {
    clearAiEditPreview()
    setAiEditPrompt('')
    setAiEditError('')
  }

  const generateAiEdit = async () => {
    const target = selectedElement
    const prompt = aiEditPrompt.trim()
    if (!target) {
      setAiEditError('Select an image element on the canvas or timeline first.')
      return
    }
    if (target.kind !== 'image') {
      setAiEditError('AI Edit currently supports photo and image elements. Video overlays cannot be edited as still images.')
      return
    }
    if (!target.storagePath) {
      setAiEditError('This image is not saved in the Studio project yet. Re-import it and try again.')
      return
    }
    if (prompt.length < 3) {
      setAiEditError('Describe the edit in at least 3 characters.')
      return
    }
    if (prompt.length > 10000) {
      setAiEditError('Your edit prompt must be 10,000 characters or fewer.')
      return
    }

    const requestId = ++aiEditRequestRef.current
    setAiEditBusy(true)
    setAiEditError('')
    try {
      // Always fetch a fresh signed URL. The URL stored in editor state may expire.
      const sourceUrl = await createStudioAssetUrl(target.storagePath)
      const sourceResponse = await fetch(sourceUrl, { cache: 'no-store', credentials: 'omit' })
      if (!sourceResponse.ok) throw new Error('Could not load the selected image for AI editing.')
      const sourceBlob = await sourceResponse.blob()
      if (!sourceBlob.size || sourceBlob.size > 10 * 1024 * 1024) {
        throw new Error('AI Edit supports image files up to 10 MB. The selected original image is larger.')
      }
      const dimensionUrl = URL.createObjectURL(sourceBlob)
      let imageWidth = 0
      let imageHeight = 0
      try {
        const sourceImage = await loadObjectEraserImageElement(dimensionUrl)
        imageWidth = sourceImage.naturalWidth
        imageHeight = sourceImage.naturalHeight
      } finally {
        URL.revokeObjectURL(dimensionUrl)
      }
      if (imageWidth < 64 || imageHeight < 64 || imageWidth * imageHeight > 9_437_184) {
        throw new Error('This image size is not supported by AI Edit. Use an image with at least 64 pixels per side and no more than 9.4 megapixels.')
      }
      const form = new FormData()
      form.set('projectId', projectId)
      form.set('storagePath', target.storagePath)
      form.set('prompt', prompt)
      form.set('imageWidth', String(imageWidth))
      form.set('imageHeight', String(imageHeight))

      const response = await fetch('/api/studio/ai-edit', {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
        body: form,
      })
      if (!response.ok) {
        let payload: { error?: string } | null = null
        try { payload = await response.json() as { error?: string } } catch { /* keep a useful fallback */ }
        throw new Error(payload?.error || 'Bria AI could not edit this image. Please try again.')
      }
      const generatedBlob = await response.blob()
      if (generatedBlob.type !== 'image/png' || generatedBlob.size < 100) {
        throw new Error('Bria returned an invalid image preview. Your canvas has not been changed.')
      }
      const previewBlob = await composeStudioAiEditResult(sourceBlob, generatedBlob)
      const previewUrl = URL.createObjectURL(previewBlob)
      if (requestId !== aiEditRequestRef.current || selectedElementId !== target.id) {
        URL.revokeObjectURL(previewUrl)
        return
      }
      if (aiEditPreviewUrlRef.current) URL.revokeObjectURL(aiEditPreviewUrlRef.current)
      aiEditPreviewUrlRef.current = previewUrl
      setAiEditPreviewUrl(previewUrl)
      setAiEditPreviewBlob(previewBlob)
      setAiEditError('')
    } catch (cause) {
      if (requestId === aiEditRequestRef.current) {
        setAiEditError(cause instanceof Error ? cause.message : 'AI Edit failed. Your original canvas element is unchanged.')
      }
    } finally {
      if (requestId === aiEditRequestRef.current) setAiEditBusy(false)
    }
  }

  const clearEnhancePreview = () => {
    enhanceRequestRef.current += 1
    if (enhancePreviewUrlRef.current) URL.revokeObjectURL(enhancePreviewUrlRef.current)
    enhancePreviewUrlRef.current = null
    setEnhancePreviewUrl(null)
    setEnhancePreviewBlob(null)
    setEnhanceBusy(false)
  }

  const generateEnhancePreview = async () => {
    const target = selectedElement
    if (!target || target.kind !== 'image' || !target.storagePath || enhanceBusy || enhanceApplyBusy) return
    const requestId = ++enhanceRequestRef.current
    setEnhanceBusy(true)
    setEnhanceError('')
    try {
      const sourceUrl = await createStudioAssetUrl(target.storagePath)
      const sourceResponse = await fetch(sourceUrl, { cache: 'no-store', credentials: 'omit' })
      if (!sourceResponse.ok) throw new Error('Could not load the selected image for Enhance.')
      const sourceBlob = await sourceResponse.blob()
      if (!sourceBlob.size || sourceBlob.size > 10 * 1024 * 1024) throw new Error('Enhance supports image files up to 10 MB.')
      const form = new FormData()
      form.set('projectId', projectId)
      form.set('storagePath', target.storagePath)
      const response = await fetch('/api/studio/enhance', { method: 'POST', credentials: 'same-origin', cache: 'no-store', body: form })
      if (!response.ok) {
        let payload: { error?: string } | null = null
        try { payload = await response.json() as { error?: string } } catch { /* use fallback */ }
        throw new Error(payload?.error || 'Bria could not enhance this image. Please try again.')
      }
      const blob = await response.blob()
      if (blob.type !== 'image/png' || blob.size < 100) throw new Error('Bria returned an invalid Enhance preview.')
      const url = URL.createObjectURL(blob)
      if (requestId !== enhanceRequestRef.current || selectedElementId !== target.id) { URL.revokeObjectURL(url); return }
      if (enhancePreviewUrlRef.current) URL.revokeObjectURL(enhancePreviewUrlRef.current)
      enhancePreviewUrlRef.current = url
      setEnhancePreviewUrl(url)
      setEnhancePreviewBlob(blob)
    } catch (cause) {
      if (requestId === enhanceRequestRef.current) setEnhanceError(cause instanceof Error ? cause.message : 'Enhance failed. Your original image is unchanged.')
    } finally {
      if (requestId === enhanceRequestRef.current) setEnhanceBusy(false)
    }
  }

  const applyEnhancePreview = async () => {
    const target = selectedElement
    const preview = enhancePreviewBlob
    if (!target || target.kind !== 'image' || !preview || enhanceApplyBusy) return
    setEnhanceApplyBusy(true)
    setEnhanceError('')
    try {
      const baseName = target.name.replace(/\.[^.]+$/, '') || 'studio-image'
      const file = new File([preview], baseName + '-enhanced.png', { type: 'image/png' })
      const storagePath = await uploadStudioAsset(projectId, file)
      const url = await createStudioAssetUrl(storagePath)
      setElements(items => items.map(item => item.id === target.id ? { ...item, url, storagePath, name: file.name, fileSize: file.size } : item))
      clearEnhancePreview()
      setEnhanceError('')
      setNotice('Enhanced image applied and saved. The original asset remains unchanged in project storage.')
    } catch (cause) {
      setEnhanceError(cause instanceof Error ? cause.message : 'Could not apply the enhanced image.')
    } finally { setEnhanceApplyBusy(false) }
  }

  useEffect(() => {
    clearEnhancePreview()
    setEnhanceError('')
  }, [selectedElement?.id, selectedElement?.url])

  useEffect(() => () => {
    if (enhancePreviewUrlRef.current) URL.revokeObjectURL(enhancePreviewUrlRef.current)
  }, [])

  const applyAiEditPreview = async () => {
    const target = selectedElement
    const preview = aiEditPreviewBlob
    if (!target || target.kind !== 'image' || !preview || aiEditApplyBusy) return
    setAiEditApplyBusy(true)
    setAiEditError('')
    try {
      const baseName = target.name.replace(/\.[^.]+$/, '') || 'studio-image'
      const file = new File([preview], baseName + '-ai-edited.png', { type: 'image/png' })
      const storagePath = await uploadStudioAsset(projectId, file)
      const url = await createStudioAssetUrl(storagePath)
      setElements(items => items.map(item => item.id === target.id ? {
        ...item,
        url,
        storagePath,
        name: file.name,
        fileSize: file.size,
      } : item))
      clearAiEditPreview()
      setAiEditPrompt('')
      setAiEditError('')
      setNotice('AI edit applied to the selected image and saved in this Studio project. Video preview and export will use the edited image.')
    } catch (cause) {
      setAiEditError(cause instanceof Error ? cause.message : 'Could not apply the AI edit to this Studio project.')
    } finally {
      setAiEditApplyBusy(false)
    }
  }

  useEffect(() => {
    aiEditRequestRef.current += 1
    if (aiEditPreviewUrlRef.current) URL.revokeObjectURL(aiEditPreviewUrlRef.current)
    aiEditPreviewUrlRef.current = null
    setAiEditPreviewUrl(null)
    setAiEditPreviewBlob(null)
    setAiEditPrompt('')
    setAiEditError('')
    setAiEditBusy(false)
  }, [selectedElement?.id, selectedElement?.url])

  useEffect(() => () => {
    if (aiEditPreviewUrlRef.current) URL.revokeObjectURL(aiEditPreviewUrlRef.current)
  }, [])


  const clearSketchCustomizePreview = () => {
    sketchRequestRef.current += 1
    if (sketchPreviewUrlRef.current) URL.revokeObjectURL(sketchPreviewUrlRef.current)
    sketchPreviewUrlRef.current = null
    setSketchPreviewUrl(null)
    setSketchPreviewBlob(null)
    setSketchBusy(false)
  }
  const resetSketchCustomize = () => { clearSketchCustomizePreview(); setSketchError('') }
  const generateSketchCustomize = async () => {
    const target = selectedElement
    if (!target || target.kind !== 'image') { setSketchError('Select an image element on the canvas or timeline first.'); return }
    if (!target.storagePath) { setSketchError('This image is not saved in the Studio project yet. Re-import it and try again.'); return }
    if (isSketchCustomizedAssetName(target.name)) { setSketchError('This element already has its saved Sketch version. Reopen it from the canvas; no new AI request is needed.'); return }
    const requestId = ++sketchRequestRef.current
    setSketchBusy(true); setSketchError('')
    if (sketchPreviewUrlRef.current) URL.revokeObjectURL(sketchPreviewUrlRef.current)
    sketchPreviewUrlRef.current = null; setSketchPreviewUrl(null); setSketchPreviewBlob(null)
    try {
      const sourceUrl = await createStudioAssetUrl(target.storagePath)
      const sourceResponse = await fetch(sourceUrl, { cache: 'no-store', credentials: 'omit' })
      if (!sourceResponse.ok) throw new Error('Could not load the selected element.')
      const sourceBlob = await sourceResponse.blob()
      if (!sourceBlob.size || sourceBlob.size > 10 * 1024 * 1024) throw new Error('Sketch Customize supports images up to 10 MB.')
      const dimensionUrl = URL.createObjectURL(sourceBlob)
      let imageWidth = 0, imageHeight = 0
      try { const sourceImage = await loadObjectEraserImageElement(dimensionUrl); imageWidth = sourceImage.naturalWidth; imageHeight = sourceImage.naturalHeight }
      finally { URL.revokeObjectURL(dimensionUrl) }
      if (imageWidth < 64 || imageHeight < 64 || imageWidth * imageHeight > 9_437_184) throw new Error('This image size is not supported. Use an image with at least 64 pixels per side and no more than 9.4 megapixels.')
      const form = new FormData()
      form.set('projectId', projectId); form.set('storagePath', target.storagePath); form.set('styleId', 'sketch')
      form.set('prompt', ''); form.set('imageWidth', String(imageWidth)); form.set('imageHeight', String(imageHeight))
      const response = await fetch('/api/studio/ai-edit', { method: 'POST', credentials: 'same-origin', cache: 'no-store', body: form })
      if (!response.ok) { let payload: { error?: string } | null = null; try { payload = await response.json() as { error?: string } } catch {}; throw new Error(payload?.error || 'Bria could not create the sketch preview. Your original element is unchanged.') }
      const generatedBlob = await response.blob()
      if (generatedBlob.type !== 'image/png' || generatedBlob.size < 100) throw new Error('Bria returned an invalid sketch preview.')
      const previewBlob = await composeStudioAiEditResult(sourceBlob, generatedBlob)
      const previewUrl = URL.createObjectURL(previewBlob)
      if (requestId !== sketchRequestRef.current || selectedElementId !== target.id) { URL.revokeObjectURL(previewUrl); return }
      if (sketchPreviewUrlRef.current) URL.revokeObjectURL(sketchPreviewUrlRef.current)
      sketchPreviewUrlRef.current = previewUrl; setSketchPreviewUrl(previewUrl); setSketchPreviewBlob(previewBlob)
    } catch (cause) { if (requestId === sketchRequestRef.current) setSketchError(cause instanceof Error ? cause.message : 'Sketch Customize failed. Your original element is unchanged.') }
    finally { if (requestId === sketchRequestRef.current) setSketchBusy(false) }
  }
  const applySketchCustomizePreview = async () => {
    const target = selectedElement, preview = sketchPreviewBlob
    if (!target || target.kind !== 'image' || !preview || sketchApplyBusy) return
    setSketchApplyBusy(true); setSketchError('')
    try {
      const file = new File([preview], createSketchCustomizedAssetName(target.name), { type: 'image/png' })
      const storagePath = await uploadStudioAsset(projectId, file)
      const url = await createStudioAssetUrl(storagePath)
      setElements(items => items.map(item => item.id === target.id ? { ...item, url, storagePath, name: file.name, fileSize: file.size } : item))
      clearSketchCustomizePreview(); setActivePanel('edit')
      setNotice('Sketch style applied. Original dimensions, transparency and timeline placement are preserved.')
    } catch (cause) { setSketchError(cause instanceof Error ? cause.message : 'Could not apply the sketch result.') }
    finally { setSketchApplyBusy(false) }
  }
  useEffect(() => {
    sketchRequestRef.current += 1
    if (sketchPreviewUrlRef.current) URL.revokeObjectURL(sketchPreviewUrlRef.current)
    sketchPreviewUrlRef.current = null; setSketchPreviewUrl(null); setSketchPreviewBlob(null); setSketchError(''); setSketchBusy(false)
  }, [selectedElement?.id, selectedElement?.url])
  useEffect(() => () => { if (sketchPreviewUrlRef.current) URL.revokeObjectURL(sketchPreviewUrlRef.current) }, [])

  const clearDrawingCustomizePreview = () => {
    drawingRequestRef.current += 1
    if (drawingPreviewUrlRef.current) URL.revokeObjectURL(drawingPreviewUrlRef.current)
    drawingPreviewUrlRef.current = null
    setDrawingPreviewUrl(null)
    setDrawingPreviewBlob(null)
    setDrawingBusy(false)
  }
  const resetDrawingCustomize = () => { clearDrawingCustomizePreview(); setDrawingError('') }
  const generateDrawingCustomize = async () => {
    const target = selectedElement
    if (!target || target.kind !== 'image') { setDrawingError('Select an image element on the canvas or timeline first.'); return }
    if (!target.storagePath) { setDrawingError('This image is not saved in the Studio project yet. Re-import it and try again.'); return }
    if (isDrawingCustomizedAssetName(target.name)) { setDrawingError('This element already has its saved Drawing version. Reopen it from the canvas; no new AI request is needed.'); return }
    const requestId = ++drawingRequestRef.current
    setDrawingBusy(true); setDrawingError('')
    if (drawingPreviewUrlRef.current) URL.revokeObjectURL(drawingPreviewUrlRef.current)
    drawingPreviewUrlRef.current = null; setDrawingPreviewUrl(null); setDrawingPreviewBlob(null)
    try {
      const sourceUrl = await createStudioAssetUrl(target.storagePath)
      const sourceResponse = await fetch(sourceUrl, { cache: 'no-store', credentials: 'omit' })
      if (!sourceResponse.ok) throw new Error('Could not load the selected element.')
      const sourceBlob = await sourceResponse.blob()
      if (!sourceBlob.size || sourceBlob.size > 10 * 1024 * 1024) throw new Error('Drawing Customize supports image files up to 10 MB.')
      const dimensionUrl = URL.createObjectURL(sourceBlob)
      let imageWidth = 0, imageHeight = 0
      try { const sourceImage = await loadObjectEraserImageElement(dimensionUrl); imageWidth = sourceImage.naturalWidth; imageHeight = sourceImage.naturalHeight }
      finally { URL.revokeObjectURL(dimensionUrl) }
      if (imageWidth < 64 || imageHeight < 64 || imageWidth * imageHeight > 9_437_184) throw new Error('This image size is not supported. Use an image with at least 64 pixels per side and no more than 9.4 megapixels.')
      const form = new FormData()
      form.set('projectId', projectId); form.set('storagePath', target.storagePath); form.set('styleId', 'drawing')
      form.set('prompt', ''); form.set('imageWidth', String(imageWidth)); form.set('imageHeight', String(imageHeight))
      const response = await fetch('/api/studio/ai-edit', { method: 'POST', credentials: 'same-origin', cache: 'no-store', body: form })
      if (!response.ok) { let payload: { error?: string } | null = null; try { payload = await response.json() as { error?: string } } catch {}; throw new Error(payload?.error || 'Bria could not create the Drawing preview. Your original element is unchanged.') }
      const generatedBlob = await response.blob()
      if (generatedBlob.type !== 'image/png' || generatedBlob.size < 100) throw new Error('Bria returned an invalid Drawing preview.')
      const previewBlob = await composeStudioAiEditResult(sourceBlob, generatedBlob)
      const previewUrl = URL.createObjectURL(previewBlob)
      if (requestId !== drawingRequestRef.current || selectedElementId !== target.id) { URL.revokeObjectURL(previewUrl); return }
      if (drawingPreviewUrlRef.current) URL.revokeObjectURL(drawingPreviewUrlRef.current)
      drawingPreviewUrlRef.current = previewUrl; setDrawingPreviewUrl(previewUrl); setDrawingPreviewBlob(previewBlob)
    } catch (cause) { if (requestId === drawingRequestRef.current) setDrawingError(cause instanceof Error ? cause.message : 'Drawing Customize failed. Your original element is unchanged.') }
    finally { if (requestId === drawingRequestRef.current) setDrawingBusy(false) }
  }
  const applyDrawingCustomizePreview = async () => {
    const target = selectedElement, preview = drawingPreviewBlob
    if (!target || target.kind !== 'image' || !preview || drawingApplyBusy) return
    setDrawingApplyBusy(true); setDrawingError('')
    try {
      const file = new File([preview], createDrawingCustomizedAssetName(target.name), { type: 'image/png' })
      const storagePath = await uploadStudioAsset(projectId, file)
      const url = await createStudioAssetUrl(storagePath)
      setElements(items => items.map(item => item.id === target.id ? { ...item, url, storagePath, name: file.name, fileSize: file.size } : item))
      clearDrawingCustomizePreview(); setActivePanel('edit')
      setNotice('Drawing style applied. Original dimensions, transparency and timeline placement are preserved.')
    } catch (cause) { setDrawingError(cause instanceof Error ? cause.message : 'Could not apply the Drawing result.') }
    finally { setDrawingApplyBusy(false) }
  }
  useEffect(() => {
    drawingRequestRef.current += 1
    if (drawingPreviewUrlRef.current) URL.revokeObjectURL(drawingPreviewUrlRef.current)
    drawingPreviewUrlRef.current = null; setDrawingPreviewUrl(null); setDrawingPreviewBlob(null); setDrawingError(''); setDrawingBusy(false)
  }, [selectedElement?.id, selectedElement?.url])
  useEffect(() => () => { if (drawingPreviewUrlRef.current) URL.revokeObjectURL(drawingPreviewUrlRef.current) }, [])

  const clearThreeDCustomizePreview = () => {
    threeDRequestRef.current += 1
    if (threeDPreviewUrlRef.current) URL.revokeObjectURL(threeDPreviewUrlRef.current)
    threeDPreviewUrlRef.current = null
    setThreeDPreviewUrl(null)
    setThreeDPreviewBlob(null)
    setThreeDBusy(false)
  }
  const resetThreeDCustomize = () => { clearThreeDCustomizePreview(); setThreeDError('') }
  const generateThreeDCustomize = async () => {
    const target = selectedElement
    if (!target || target.kind !== 'image') { setThreeDError('Select an image element on the canvas or timeline first.'); return }
    if (!target.storagePath) { setThreeDError('This image is not saved in the Studio project yet. Re-import it and try again.'); return }
    if (isThreeDCustomizedAssetName(target.name)) { setThreeDError('This element already has its saved 3D version. Reopen it from the canvas; no new AI request is needed.'); return }
    const requestId = ++threeDRequestRef.current
    setThreeDBusy(true); setThreeDError('')
    if (threeDPreviewUrlRef.current) URL.revokeObjectURL(threeDPreviewUrlRef.current)
    threeDPreviewUrlRef.current = null; setThreeDPreviewUrl(null); setThreeDPreviewBlob(null)
    try {
      const sourceUrl = await createStudioAssetUrl(target.storagePath)
      const sourceResponse = await fetch(sourceUrl, { cache: 'no-store', credentials: 'omit' })
      if (!sourceResponse.ok) throw new Error('Could not load the selected element.')
      const sourceBlob = await sourceResponse.blob()
      if (!sourceBlob.size || sourceBlob.size > 10 * 1024 * 1024) throw new Error('3D Customize supports image files up to 10 MB.')
      const dimensionUrl = URL.createObjectURL(sourceBlob)
      let imageWidth = 0, imageHeight = 0
      try { const sourceImage = await loadObjectEraserImageElement(dimensionUrl); imageWidth = sourceImage.naturalWidth; imageHeight = sourceImage.naturalHeight }
      finally { URL.revokeObjectURL(dimensionUrl) }
      if (imageWidth < 64 || imageHeight < 64 || imageWidth * imageHeight > 9_437_184) throw new Error('This image size is not supported. Use an image with at least 64 pixels per side and no more than 9.4 megapixels.')
      const form = new FormData()
      form.set('projectId', projectId); form.set('storagePath', target.storagePath); form.set('styleId', '3d')
      form.set('prompt', ''); form.set('imageWidth', String(imageWidth)); form.set('imageHeight', String(imageHeight))
      const response = await fetch('/api/studio/ai-edit', { method: 'POST', credentials: 'same-origin', cache: 'no-store', body: form })
      if (!response.ok) { let payload: { error?: string } | null = null; try { payload = await response.json() as { error?: string } } catch {}; throw new Error(payload?.error || 'Bria could not create the 3D preview. Your original element is unchanged.') }
      const generatedBlob = await response.blob()
      if (generatedBlob.type !== 'image/png' || generatedBlob.size < 100) throw new Error('Bria returned an invalid 3D preview.')
      const previewBlob = await composeStudioAiEditResult(sourceBlob, generatedBlob)
      const previewUrl = URL.createObjectURL(previewBlob)
      if (requestId !== threeDRequestRef.current || selectedElementId !== target.id) { URL.revokeObjectURL(previewUrl); return }
      if (threeDPreviewUrlRef.current) URL.revokeObjectURL(threeDPreviewUrlRef.current)
      threeDPreviewUrlRef.current = previewUrl; setThreeDPreviewUrl(previewUrl); setThreeDPreviewBlob(previewBlob)
    } catch (cause) { if (requestId === threeDRequestRef.current) setThreeDError(cause instanceof Error ? cause.message : '3D Customize failed. Your original element is unchanged.') }
    finally { if (requestId === threeDRequestRef.current) setThreeDBusy(false) }
  }
  const applyThreeDCustomizePreview = async () => {
    const target = selectedElement, preview = threeDPreviewBlob
    if (!target || target.kind !== 'image' || !preview || threeDApplyBusy) return
    setThreeDApplyBusy(true); setThreeDError('')
    try {
      const file = new File([preview], createThreeDCustomizedAssetName(target.name), { type: 'image/png' })
      const storagePath = await uploadStudioAsset(projectId, file)
      const url = await createStudioAssetUrl(storagePath)
      setElements(items => items.map(item => item.id === target.id ? { ...item, url, storagePath, name: file.name, fileSize: file.size } : item))
      clearThreeDCustomizePreview(); setActivePanel('edit')
      setNotice('3D style applied. Original dimensions, transparency and timeline placement are preserved.')
    } catch (cause) { setThreeDError(cause instanceof Error ? cause.message : 'Could not apply the 3D result.') }
    finally { setThreeDApplyBusy(false) }
  }
  useEffect(() => {
    threeDRequestRef.current += 1
    if (threeDPreviewUrlRef.current) URL.revokeObjectURL(threeDPreviewUrlRef.current)
    threeDPreviewUrlRef.current = null; setThreeDPreviewUrl(null); setThreeDPreviewBlob(null); setThreeDError(''); setThreeDBusy(false)
  }, [selectedElement?.id, selectedElement?.url])
  useEffect(() => () => { if (threeDPreviewUrlRef.current) URL.revokeObjectURL(threeDPreviewUrlRef.current) }, [])

  const clearAnimeCustomizePreview = () => {
    animeRequestRef.current += 1
    if (animePreviewUrlRef.current) URL.revokeObjectURL(animePreviewUrlRef.current)
    animePreviewUrlRef.current = null
    setAnimePreviewUrl(null)
    setAnimePreviewBlob(null)
    setAnimeBusy(false)
  }
  const resetAnimeCustomize = () => { clearAnimeCustomizePreview(); setAnimeError('') }
  const generateAnimeCustomize = async () => {
    const target = selectedElement
    if (!target || target.kind !== 'image') { setAnimeError('Select an image element on the canvas or timeline first.'); return }
    if (!target.storagePath) { setAnimeError('This image is not saved in the Studio project yet. Re-import it and try again.'); return }
    if (isAnimeCustomizedAssetName(target.name)) { setAnimeError('This element already has its saved Anime version. Reopen it from the canvas; no new AI request is needed.'); return }
    const requestId = ++animeRequestRef.current
    setAnimeBusy(true); setAnimeError('')
    if (animePreviewUrlRef.current) URL.revokeObjectURL(animePreviewUrlRef.current)
    animePreviewUrlRef.current = null; setAnimePreviewUrl(null); setAnimePreviewBlob(null)
    try {
      const sourceUrl = await createStudioAssetUrl(target.storagePath)
      const sourceResponse = await fetch(sourceUrl, { cache: 'no-store', credentials: 'omit' })
      if (!sourceResponse.ok) throw new Error('Could not load the selected element.')
      const sourceBlob = await sourceResponse.blob()
      if (!sourceBlob.size || sourceBlob.size > 10 * 1024 * 1024) throw new Error('Anime Customize supports image files up to 10 MB.')
      const dimensionUrl = URL.createObjectURL(sourceBlob)
      let imageWidth = 0, imageHeight = 0
      try { const sourceImage = await loadObjectEraserImageElement(dimensionUrl); imageWidth = sourceImage.naturalWidth; imageHeight = sourceImage.naturalHeight }
      finally { URL.revokeObjectURL(dimensionUrl) }
      if (imageWidth < 64 || imageHeight < 64 || imageWidth * imageHeight > 9_437_184) throw new Error('This image size is not supported. Use an image with at least 64 pixels per side and no more than 9.4 megapixels.')
      const form = new FormData()
      form.set('projectId', projectId); form.set('storagePath', target.storagePath); form.set('styleId', 'anime')
      form.set('prompt', ''); form.set('imageWidth', String(imageWidth)); form.set('imageHeight', String(imageHeight))
      const response = await fetch('/api/studio/ai-edit', { method: 'POST', credentials: 'same-origin', cache: 'no-store', body: form })
      if (!response.ok) { let payload: { error?: string } | null = null; try { payload = await response.json() as { error?: string } } catch {}; throw new Error(payload?.error || 'Bria could not create the Anime preview. Your original element is unchanged.') }
      const generatedBlob = await response.blob()
      if (generatedBlob.type !== 'image/png' || generatedBlob.size < 100) throw new Error('Bria returned an invalid Anime preview.')
      const previewBlob = await composeStudioAiEditResult(sourceBlob, generatedBlob)
      const previewUrl = URL.createObjectURL(previewBlob)
      if (requestId !== animeRequestRef.current || selectedElementId !== target.id) { URL.revokeObjectURL(previewUrl); return }
      if (animePreviewUrlRef.current) URL.revokeObjectURL(animePreviewUrlRef.current)
      animePreviewUrlRef.current = previewUrl; setAnimePreviewUrl(previewUrl); setAnimePreviewBlob(previewBlob)
    } catch (cause) { if (requestId === animeRequestRef.current) setAnimeError(cause instanceof Error ? cause.message : 'Anime Customize failed. Your original element is unchanged.') }
    finally { if (requestId === animeRequestRef.current) setAnimeBusy(false) }
  }
  const applyAnimeCustomizePreview = async () => {
    const target = selectedElement, preview = animePreviewBlob
    if (!target || target.kind !== 'image' || !preview || animeApplyBusy) return
    setAnimeApplyBusy(true); setAnimeError('')
    try {
      const file = new File([preview], createAnimeCustomizedAssetName(target.name), { type: 'image/png' })
      const storagePath = await uploadStudioAsset(projectId, file)
      const url = await createStudioAssetUrl(storagePath)
      setElements(items => items.map(item => item.id === target.id ? { ...item, url, storagePath, name: file.name, fileSize: file.size } : item))
      clearAnimeCustomizePreview(); setActivePanel('edit')
      setNotice('Anime style applied. Original dimensions, transparency and timeline placement are preserved.')
    } catch (cause) { setAnimeError(cause instanceof Error ? cause.message : 'Could not apply the Anime result.') }
    finally { setAnimeApplyBusy(false) }
  }
  useEffect(() => {
    animeRequestRef.current += 1
    if (animePreviewUrlRef.current) URL.revokeObjectURL(animePreviewUrlRef.current)
    animePreviewUrlRef.current = null; setAnimePreviewUrl(null); setAnimePreviewBlob(null); setAnimeError(''); setAnimeBusy(false)
  }, [selectedElement?.id, selectedElement?.url])
  useEffect(() => () => { if (animePreviewUrlRef.current) URL.revokeObjectURL(animePreviewUrlRef.current) }, [])

  const clearPixelArtCustomizePreview = () => {
    pixelArtRequestRef.current += 1
    if (pixelArtPreviewUrlRef.current) URL.revokeObjectURL(pixelArtPreviewUrlRef.current)
    pixelArtPreviewUrlRef.current = null
    setPixelArtPreviewUrl(null)
    setPixelArtPreviewBlob(null)
    setPixelArtBusy(false)
  }
  const resetPixelArtCustomize = () => { clearPixelArtCustomizePreview(); setPixelArtError('') }
  const generatePixelArtCustomize = async () => {
    const target = selectedElement
    if (!target || target.kind !== 'image') { setPixelArtError('Select an image element on the canvas or timeline first.'); return }
    if (!target.storagePath) { setPixelArtError('This image is not saved in the Studio project yet. Re-import it and try again.'); return }
    if (isPixelArtCustomizedAssetName(target.name)) { setPixelArtError('This element already has its saved Pixel Art version. Reopen it from the canvas; no new AI request is needed.'); return }
    const requestId = ++pixelArtRequestRef.current
    setPixelArtBusy(true); setPixelArtError('')
    if (pixelArtPreviewUrlRef.current) URL.revokeObjectURL(pixelArtPreviewUrlRef.current)
    pixelArtPreviewUrlRef.current = null; setPixelArtPreviewUrl(null); setPixelArtPreviewBlob(null)
    try {
      const sourceUrl = await createStudioAssetUrl(target.storagePath)
      const sourceResponse = await fetch(sourceUrl, { cache: 'no-store', credentials: 'omit' })
      if (!sourceResponse.ok) throw new Error('Could not load the selected element.')
      const sourceBlob = await sourceResponse.blob()
      if (!sourceBlob.size || sourceBlob.size > 10 * 1024 * 1024) throw new Error('Pixel Art Customize supports image files up to 10 MB.')
      const dimensionUrl = URL.createObjectURL(sourceBlob)
      let imageWidth = 0, imageHeight = 0
      try { const sourceImage = await loadObjectEraserImageElement(dimensionUrl); imageWidth = sourceImage.naturalWidth; imageHeight = sourceImage.naturalHeight }
      finally { URL.revokeObjectURL(dimensionUrl) }
      if (imageWidth < 64 || imageHeight < 64 || imageWidth * imageHeight > 9_437_184) throw new Error('This image size is not supported. Use an image with at least 64 pixels per side and no more than 9.4 megapixels.')
      const form = new FormData()
      form.set('projectId', projectId); form.set('storagePath', target.storagePath); form.set('styleId', 'pixel-art')
      form.set('prompt', ''); form.set('imageWidth', String(imageWidth)); form.set('imageHeight', String(imageHeight))
      const response = await fetch('/api/studio/ai-edit', { method: 'POST', credentials: 'same-origin', cache: 'no-store', body: form })
      if (!response.ok) { let payload: { error?: string } | null = null; try { payload = await response.json() as { error?: string } } catch {}; throw new Error(payload?.error || 'Bria could not create the Pixel Art preview. Your original element is unchanged.') }
      const generatedBlob = await response.blob()
      if (generatedBlob.type !== 'image/png' || generatedBlob.size < 100) throw new Error('Bria returned an invalid Pixel Art preview.')
      const previewBlob = await composeStudioAiEditResult(sourceBlob, generatedBlob)
      const previewUrl = URL.createObjectURL(previewBlob)
      if (requestId !== pixelArtRequestRef.current || selectedElementId !== target.id) { URL.revokeObjectURL(previewUrl); return }
      if (pixelArtPreviewUrlRef.current) URL.revokeObjectURL(pixelArtPreviewUrlRef.current)
      pixelArtPreviewUrlRef.current = previewUrl; setPixelArtPreviewUrl(previewUrl); setPixelArtPreviewBlob(previewBlob)
    } catch (cause) { if (requestId === pixelArtRequestRef.current) setPixelArtError(cause instanceof Error ? cause.message : 'Pixel Art Customize failed. Your original element is unchanged.') }
    finally { if (requestId === pixelArtRequestRef.current) setPixelArtBusy(false) }
  }
  const applyPixelArtCustomizePreview = async () => {
    const target = selectedElement, preview = pixelArtPreviewBlob
    if (!target || target.kind !== 'image' || !preview || pixelArtApplyBusy) return
    setPixelArtApplyBusy(true); setPixelArtError('')
    try {
      const file = new File([preview], createPixelArtCustomizedAssetName(target.name), { type: 'image/png' })
      const storagePath = await uploadStudioAsset(projectId, file)
      const url = await createStudioAssetUrl(storagePath)
      setElements(items => items.map(item => item.id === target.id ? { ...item, url, storagePath, name: file.name, fileSize: file.size } : item))
      clearPixelArtCustomizePreview(); setActivePanel('edit')
      setNotice('Pixel Art style applied. Original dimensions, transparency and timeline placement are preserved.')
    } catch (cause) { setPixelArtError(cause instanceof Error ? cause.message : 'Could not apply the Pixel Art result.') }
    finally { setPixelArtApplyBusy(false) }
  }
  useEffect(() => {
    pixelArtRequestRef.current += 1
    if (pixelArtPreviewUrlRef.current) URL.revokeObjectURL(pixelArtPreviewUrlRef.current)
    pixelArtPreviewUrlRef.current = null; setPixelArtPreviewUrl(null); setPixelArtPreviewBlob(null); setPixelArtError(''); setPixelArtBusy(false)
  }, [selectedElement?.id, selectedElement?.url])
  useEffect(() => () => { if (pixelArtPreviewUrlRef.current) URL.revokeObjectURL(pixelArtPreviewUrlRef.current) }, [])

  const clearTextArtCustomizePreview = () => {
    textArtRequestRef.current += 1
    if (textArtPreviewUrlRef.current) URL.revokeObjectURL(textArtPreviewUrlRef.current)
    textArtPreviewUrlRef.current = null
    setTextArtPreviewUrl(null)
    setTextArtPreviewBlob(null)
    setTextArtBusy(false)
  }
  const resetTextArtCustomize = () => { clearTextArtCustomizePreview(); setTextArtError('') }
  const generateTextArtCustomize = async () => {
    const target = selectedElement
    if (!target || target.kind !== 'image') { setTextArtError('Select an image element on the canvas or timeline first.'); return }
    if (!target.storagePath) { setTextArtError('This image is not saved in the Studio project yet. Re-import it and try again.'); return }
    if (isTextArtCustomizedAssetName(target.name)) { setTextArtError('This element already has its saved Text Art version. Reopen it from the canvas; no new AI request is needed.'); return }
    const requestId = ++textArtRequestRef.current
    setTextArtBusy(true); setTextArtError('')
    if (textArtPreviewUrlRef.current) URL.revokeObjectURL(textArtPreviewUrlRef.current)
    textArtPreviewUrlRef.current = null; setTextArtPreviewUrl(null); setTextArtPreviewBlob(null)
    try {
      const sourceUrl = await createStudioAssetUrl(target.storagePath)
      const sourceResponse = await fetch(sourceUrl, { cache: 'no-store', credentials: 'omit' })
      if (!sourceResponse.ok) throw new Error('Could not load the selected element.')
      const sourceBlob = await sourceResponse.blob()
      if (!sourceBlob.size || sourceBlob.size > 10 * 1024 * 1024) throw new Error('Text Art Customize supports image files up to 10 MB.')
      const dimensionUrl = URL.createObjectURL(sourceBlob)
      let imageWidth = 0, imageHeight = 0
      try { const sourceImage = await loadObjectEraserImageElement(dimensionUrl); imageWidth = sourceImage.naturalWidth; imageHeight = sourceImage.naturalHeight }
      finally { URL.revokeObjectURL(dimensionUrl) }
      if (imageWidth < 64 || imageHeight < 64 || imageWidth * imageHeight > 9_437_184) throw new Error('This image size is not supported. Use an image with at least 64 pixels per side and no more than 9.4 megapixels.')
      const form = new FormData()
      form.set('projectId', projectId); form.set('storagePath', target.storagePath); form.set('styleId', 'text-art')
      form.set('prompt', ''); form.set('imageWidth', String(imageWidth)); form.set('imageHeight', String(imageHeight))
      const response = await fetch('/api/studio/ai-edit', { method: 'POST', credentials: 'same-origin', cache: 'no-store', body: form })
      if (!response.ok) { let payload: { error?: string } | null = null; try { payload = await response.json() as { error?: string } } catch {}; throw new Error(payload?.error || 'Bria could not create the Text Art preview. Your original element is unchanged.') }
      const generatedBlob = await response.blob()
      if (generatedBlob.type !== 'image/png' || generatedBlob.size < 100) throw new Error('Bria returned an invalid Text Art preview.')
      const previewBlob = await composeStudioAiEditResult(sourceBlob, generatedBlob)
      const previewUrl = URL.createObjectURL(previewBlob)
      if (requestId !== textArtRequestRef.current || selectedElementId !== target.id) { URL.revokeObjectURL(previewUrl); return }
      if (textArtPreviewUrlRef.current) URL.revokeObjectURL(textArtPreviewUrlRef.current)
      textArtPreviewUrlRef.current = previewUrl; setTextArtPreviewUrl(previewUrl); setTextArtPreviewBlob(previewBlob)
    } catch (cause) { if (requestId === textArtRequestRef.current) setTextArtError(cause instanceof Error ? cause.message : 'Text Art Customize failed. Your original element is unchanged.') }
    finally { if (requestId === textArtRequestRef.current) setTextArtBusy(false) }
  }
  const applyTextArtCustomizePreview = async () => {
    const target = selectedElement, preview = textArtPreviewBlob
    if (!target || target.kind !== 'image' || !preview || textArtApplyBusy) return
    setTextArtApplyBusy(true); setTextArtError('')
    try {
      const file = new File([preview], createTextArtCustomizedAssetName(target.name), { type: 'image/png' })
      const storagePath = await uploadStudioAsset(projectId, file)
      const url = await createStudioAssetUrl(storagePath)
      setElements(items => items.map(item => item.id === target.id ? { ...item, url, storagePath, name: file.name, fileSize: file.size } : item))
      clearTextArtCustomizePreview(); setActivePanel('edit')
      setNotice('Text Art style applied. Original dimensions, transparency and timeline placement are preserved.')
    } catch (cause) { setTextArtError(cause instanceof Error ? cause.message : 'Could not apply the Text Art result.') }
    finally { setTextArtApplyBusy(false) }
  }
  useEffect(() => {
    textArtRequestRef.current += 1
    if (textArtPreviewUrlRef.current) URL.revokeObjectURL(textArtPreviewUrlRef.current)
    textArtPreviewUrlRef.current = null; setTextArtPreviewUrl(null); setTextArtPreviewBlob(null); setTextArtError(''); setTextArtBusy(false)
  }, [selectedElement?.id, selectedElement?.url])
  useEffect(() => () => { if (textArtPreviewUrlRef.current) URL.revokeObjectURL(textArtPreviewUrlRef.current) }, [])

  const clearOneLineCustomizePreview = () => {
    oneLineRequestRef.current += 1
    if (oneLinePreviewUrlRef.current) URL.revokeObjectURL(oneLinePreviewUrlRef.current)
    oneLinePreviewUrlRef.current = null
    setOneLinePreviewUrl(null)
    setOneLinePreviewBlob(null)
    setOneLineBusy(false)
  }
  const resetOneLineCustomize = () => { clearOneLineCustomizePreview(); setOneLineError('') }
  const generateOneLineCustomize = async () => {
    const target = selectedElement
    if (!target || target.kind !== 'image') { setOneLineError('Select an image element on the canvas or timeline first.'); return }
    if (!target.storagePath) { setOneLineError('This image is not saved in the Studio project yet. Re-import it and try again.'); return }
    if (isOneLineCustomizedAssetName(target.name)) { setOneLineError('This element already has its saved One Line version. Reopen it from the canvas; no new AI request is needed.'); return }
    const requestId = ++oneLineRequestRef.current
    setOneLineBusy(true); setOneLineError('')
    if (oneLinePreviewUrlRef.current) URL.revokeObjectURL(oneLinePreviewUrlRef.current)
    oneLinePreviewUrlRef.current = null; setOneLinePreviewUrl(null); setOneLinePreviewBlob(null)
    try {
      const sourceUrl = await createStudioAssetUrl(target.storagePath)
      const sourceResponse = await fetch(sourceUrl, { cache: 'no-store', credentials: 'omit' })
      if (!sourceResponse.ok) throw new Error('Could not load the selected element.')
      const sourceBlob = await sourceResponse.blob()
      if (!sourceBlob.size || sourceBlob.size > 10 * 1024 * 1024) throw new Error('One Line Customize supports image files up to 10 MB.')
      const dimensionUrl = URL.createObjectURL(sourceBlob)
      let imageWidth = 0, imageHeight = 0
      try { const sourceImage = await loadObjectEraserImageElement(dimensionUrl); imageWidth = sourceImage.naturalWidth; imageHeight = sourceImage.naturalHeight }
      finally { URL.revokeObjectURL(dimensionUrl) }
      if (imageWidth < 64 || imageHeight < 64 || imageWidth * imageHeight > 9_437_184) throw new Error('This image size is not supported. Use an image with at least 64 pixels per side and no more than 9.4 megapixels.')
      const form = new FormData()
      form.set('projectId', projectId); form.set('storagePath', target.storagePath); form.set('styleId', 'one-line')
      form.set('prompt', ''); form.set('imageWidth', String(imageWidth)); form.set('imageHeight', String(imageHeight))
      const response = await fetch('/api/studio/ai-edit', { method: 'POST', credentials: 'same-origin', cache: 'no-store', body: form })
      if (!response.ok) { let payload: { error?: string } | null = null; try { payload = await response.json() as { error?: string } } catch {}; throw new Error(payload?.error || 'Bria could not create the One Line preview. Your original element is unchanged.') }
      const generatedBlob = await response.blob()
      if (generatedBlob.type !== 'image/png' || generatedBlob.size < 100) throw new Error('Bria returned an invalid One Line preview.')
      const previewBlob = await composeStudioAiEditResult(sourceBlob, generatedBlob)
      const previewUrl = URL.createObjectURL(previewBlob)
      if (requestId !== oneLineRequestRef.current || selectedElementId !== target.id) { URL.revokeObjectURL(previewUrl); return }
      if (oneLinePreviewUrlRef.current) URL.revokeObjectURL(oneLinePreviewUrlRef.current)
      oneLinePreviewUrlRef.current = previewUrl; setOneLinePreviewUrl(previewUrl); setOneLinePreviewBlob(previewBlob)
    } catch (cause) { if (requestId === oneLineRequestRef.current) setOneLineError(cause instanceof Error ? cause.message : 'One Line Customize failed. Your original element is unchanged.') }
    finally { if (requestId === oneLineRequestRef.current) setOneLineBusy(false) }
  }
  const applyOneLineCustomizePreview = async () => {
    const target = selectedElement, preview = oneLinePreviewBlob
    if (!target || target.kind !== 'image' || !preview || oneLineApplyBusy) return
    setOneLineApplyBusy(true); setOneLineError('')
    try {
      const file = new File([preview], createOneLineCustomizedAssetName(target.name), { type: 'image/png' })
      const storagePath = await uploadStudioAsset(projectId, file)
      const url = await createStudioAssetUrl(storagePath)
      setElements(items => items.map(item => item.id === target.id ? { ...item, url, storagePath, name: file.name, fileSize: file.size } : item))
      clearOneLineCustomizePreview(); setActivePanel('edit')
      setNotice('One Line style applied. Original dimensions, transparency and timeline placement are preserved.')
    } catch (cause) { setOneLineError(cause instanceof Error ? cause.message : 'Could not apply the One Line result.') }
    finally { setOneLineApplyBusy(false) }
  }
  useEffect(() => {
    oneLineRequestRef.current += 1
    if (oneLinePreviewUrlRef.current) URL.revokeObjectURL(oneLinePreviewUrlRef.current)
    oneLinePreviewUrlRef.current = null; setOneLinePreviewUrl(null); setOneLinePreviewBlob(null); setOneLineError(''); setOneLineBusy(false)
  }, [selectedElement?.id, selectedElement?.url])
  useEffect(() => () => { if (oneLinePreviewUrlRef.current) URL.revokeObjectURL(oneLinePreviewUrlRef.current) }, [])

  const clearRealisticCustomizePreview = () => {
    realisticRequestRef.current += 1
    if (realisticPreviewUrlRef.current) URL.revokeObjectURL(realisticPreviewUrlRef.current)
    realisticPreviewUrlRef.current = null
    setRealisticPreviewUrl(null)
    setRealisticPreviewBlob(null)
    setRealisticBusy(false)
  }
  const resetRealisticCustomize = () => { clearRealisticCustomizePreview(); setRealisticError('') }
  const generateRealisticCustomize = async () => {
    const target = selectedElement
    if (!target || target.kind !== 'image') { setRealisticError('Select an image element on the canvas or timeline first.'); return }
    if (!target.storagePath) { setRealisticError('This image is not saved in the Studio project yet. Re-import it and try again.'); return }
    if (isRealisticCustomizedAssetName(target.name)) { setRealisticError('This element already has its saved Realistic version. Reopen it from the canvas; no new AI request is needed.'); return }
    const requestId = ++realisticRequestRef.current
    setRealisticBusy(true); setRealisticError('')
    if (realisticPreviewUrlRef.current) URL.revokeObjectURL(realisticPreviewUrlRef.current)
    realisticPreviewUrlRef.current = null; setRealisticPreviewUrl(null); setRealisticPreviewBlob(null)
    try {
      const sourceUrl = await createStudioAssetUrl(target.storagePath)
      const sourceResponse = await fetch(sourceUrl, { cache: 'no-store', credentials: 'omit' })
      if (!sourceResponse.ok) throw new Error('Could not load the selected element.')
      const sourceBlob = await sourceResponse.blob()
      if (!sourceBlob.size || sourceBlob.size > 10 * 1024 * 1024) throw new Error('Realistic Customize supports image files up to 10 MB.')
      const dimensionUrl = URL.createObjectURL(sourceBlob)
      let imageWidth = 0, imageHeight = 0
      try { const sourceImage = await loadObjectEraserImageElement(dimensionUrl); imageWidth = sourceImage.naturalWidth; imageHeight = sourceImage.naturalHeight }
      finally { URL.revokeObjectURL(dimensionUrl) }
      if (imageWidth < 64 || imageHeight < 64 || imageWidth * imageHeight > 9_437_184) throw new Error('This image size is not supported. Use an image with at least 64 pixels per side and no more than 9.4 megapixels.')
      const form = new FormData()
      form.set('projectId', projectId); form.set('storagePath', target.storagePath); form.set('styleId', 'realistic')
      form.set('prompt', ''); form.set('imageWidth', String(imageWidth)); form.set('imageHeight', String(imageHeight))
      const response = await fetch('/api/studio/ai-edit', { method: 'POST', credentials: 'same-origin', cache: 'no-store', body: form })
      if (!response.ok) { let payload: { error?: string } | null = null; try { payload = await response.json() as { error?: string } } catch {}; throw new Error(payload?.error || 'Bria could not create the Realistic preview. Your original element is unchanged.') }
      const generatedBlob = await response.blob()
      if (generatedBlob.type !== 'image/png' || generatedBlob.size < 100) throw new Error('Bria returned an invalid Realistic preview.')
      const previewBlob = await composeStudioAiEditResult(sourceBlob, generatedBlob)
      const previewUrl = URL.createObjectURL(previewBlob)
      if (requestId !== realisticRequestRef.current || selectedElementId !== target.id) { URL.revokeObjectURL(previewUrl); return }
      if (realisticPreviewUrlRef.current) URL.revokeObjectURL(realisticPreviewUrlRef.current)
      realisticPreviewUrlRef.current = previewUrl; setRealisticPreviewUrl(previewUrl); setRealisticPreviewBlob(previewBlob)
    } catch (cause) { if (requestId === realisticRequestRef.current) setRealisticError(cause instanceof Error ? cause.message : 'Realistic Customize failed. Your original element is unchanged.') }
    finally { if (requestId === realisticRequestRef.current) setRealisticBusy(false) }
  }
  const applyRealisticCustomizePreview = async () => {
    const target = selectedElement, preview = realisticPreviewBlob
    if (!target || target.kind !== 'image' || !preview || realisticApplyBusy) return
    setRealisticApplyBusy(true); setRealisticError('')
    try {
      const file = new File([preview], createRealisticCustomizedAssetName(target.name), { type: 'image/png' })
      const storagePath = await uploadStudioAsset(projectId, file)
      const url = await createStudioAssetUrl(storagePath)
      setElements(items => items.map(item => item.id === target.id ? { ...item, url, storagePath, name: file.name, fileSize: file.size } : item))
      clearRealisticCustomizePreview(); setActivePanel('edit')
      setNotice('Realistic style applied. Original dimensions, transparency and timeline placement are preserved.')
    } catch (cause) { setRealisticError(cause instanceof Error ? cause.message : 'Could not apply the Realistic result.') }
    finally { setRealisticApplyBusy(false) }
  }
  useEffect(() => {
    realisticRequestRef.current += 1
    if (realisticPreviewUrlRef.current) URL.revokeObjectURL(realisticPreviewUrlRef.current)
    realisticPreviewUrlRef.current = null; setRealisticPreviewUrl(null); setRealisticPreviewBlob(null); setRealisticError(''); setRealisticBusy(false)
  }, [selectedElement?.id, selectedElement?.url])
  useEffect(() => () => { if (realisticPreviewUrlRef.current) URL.revokeObjectURL(realisticPreviewUrlRef.current) }, [])

  const clearBackgroundReplacePreview = () => {
    backgroundReplaceRequestRef.current += 1
    if (backgroundReplacePreviewUrlRef.current) URL.revokeObjectURL(backgroundReplacePreviewUrlRef.current)
    backgroundReplacePreviewUrlRef.current = null
    setBackgroundReplacePreviewUrl(null)
    setBackgroundReplacePreviewBlob(null)
    setBackgroundReplaceBusy(false)
  }

  const resetBackgroundReplace = () => {
    clearBackgroundReplacePreview()
    setBackgroundReplacePrompt('')
    setBackgroundReplaceError('')
  }

  const openBackgroundReplace = (returnPanel: 'edit' | 'edit-tools') => {
    setBackgroundReplaceReturnPanel(returnPanel)
    resetBackgroundReplace()
    setActivePanel('background-replace')
  }

  const generateBackgroundReplace = async () => {
    const target = selectedElement
    const prompt = backgroundReplacePrompt.trim()
    if (!target || target.kind !== 'image') {
      setBackgroundReplaceError('Select a photo or image element on the canvas or timeline first.')
      return
    }
    if (!target.storagePath) {
      setBackgroundReplaceError('This image is not saved in the Studio project yet. Re-import it and try again.')
      return
    }
    if (prompt.length < 3 || prompt.length > 1200) {
      setBackgroundReplaceError('Describe the new background in 3 to 1,200 characters.')
      return
    }

    const requestId = ++backgroundReplaceRequestRef.current
    setBackgroundReplaceBusy(true)
    setBackgroundReplaceError('')
    if (backgroundReplacePreviewUrlRef.current) URL.revokeObjectURL(backgroundReplacePreviewUrlRef.current)
    backgroundReplacePreviewUrlRef.current = null
    setBackgroundReplacePreviewUrl(null)
    setBackgroundReplacePreviewBlob(null)
    try {
      const sourceUrl = await createStudioAssetUrl(target.storagePath)
      const sourceResponse = await fetch(sourceUrl, { cache: 'no-store', credentials: 'omit' })
      if (!sourceResponse.ok) throw new Error('Could not load the selected image for Background Replace.')
      const sourceBlob = await sourceResponse.blob()
      if (!sourceBlob.size || sourceBlob.size > 10 * 1024 * 1024) {
        throw new Error('Background Replace supports original images up to 10 MB.')
      }
      const dimensionUrl = URL.createObjectURL(sourceBlob)
      let imageWidth = 0
      let imageHeight = 0
      try {
        const sourceImage = await loadObjectEraserImageElement(dimensionUrl)
        imageWidth = sourceImage.naturalWidth
        imageHeight = sourceImage.naturalHeight
      } finally {
        URL.revokeObjectURL(dimensionUrl)
      }
      if (imageWidth < 64 || imageHeight < 64 || imageWidth * imageHeight > 9_437_184 ||
          Math.max(imageWidth / imageHeight, imageHeight / imageWidth) > 2.5) {
        throw new Error('This image size or aspect ratio is not supported. Use an image with at least 64 pixels per side and no more than 9.4 megapixels.')
      }

      const form = new FormData()
      form.set('projectId', projectId)
      form.set('storagePath', target.storagePath)
      form.set('prompt', prompt)
      form.set('imageWidth', String(imageWidth))
      form.set('imageHeight', String(imageHeight))

      const response = await fetch('/api/studio/background-replace', {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
        body: form,
      })
      if (!response.ok) {
        let payload: { error?: string } | null = null
        try { payload = await response.json() as { error?: string } } catch { /* keep a useful fallback */ }
        throw new Error(payload?.error || 'Bria could not replace this background. Please try again.')
      }
      const generatedBlob = await response.blob()
      if (generatedBlob.type !== 'image/png' || generatedBlob.size < 100) {
        throw new Error('Bria returned an invalid background preview. Your canvas has not been changed.')
      }
      const previewBlob = await composeStudioAiEditResult(sourceBlob, generatedBlob)
      const previewUrl = URL.createObjectURL(previewBlob)
      if (requestId !== backgroundReplaceRequestRef.current || selectedElementId !== target.id) {
        URL.revokeObjectURL(previewUrl)
        return
      }
      if (backgroundReplacePreviewUrlRef.current) URL.revokeObjectURL(backgroundReplacePreviewUrlRef.current)
      backgroundReplacePreviewUrlRef.current = previewUrl
      setBackgroundReplacePreviewUrl(previewUrl)
      setBackgroundReplacePreviewBlob(previewBlob)
      setBackgroundReplaceError('')
    } catch (cause) {
      if (requestId === backgroundReplaceRequestRef.current) {
        setBackgroundReplaceError(cause instanceof Error ? cause.message : 'Background Replace failed. Your original canvas element is unchanged.')
      }
    } finally {
      if (requestId === backgroundReplaceRequestRef.current) setBackgroundReplaceBusy(false)
    }
  }

  const applyBackgroundReplacePreview = async () => {
    const target = selectedElement
    const preview = backgroundReplacePreviewBlob
    if (!target || target.kind !== 'image' || !preview || backgroundReplaceApplyBusy) return
    setBackgroundReplaceApplyBusy(true)
    setBackgroundReplaceError('')
    try {
      const baseName = target.name.replace(/\\.[^.]+$/, '') || 'studio-image'
      const file = new File([preview], baseName + '-background-replaced.png', { type: 'image/png' })
      const storagePath = await uploadStudioAsset(projectId, file)
      const url = await createStudioAssetUrl(storagePath)
      setElements(items => items.map(item => item.id === target.id ? {
        ...item,
        url,
        storagePath,
        name: file.name,
        fileSize: file.size,
      } : item))
      resetBackgroundReplace()
      setNotice('New background applied and saved. Your foreground subject is preserved in the edited Studio image and included in video export.')
    } catch (cause) {
      setBackgroundReplaceError(cause instanceof Error ? cause.message : 'Could not apply the new background to this Studio project.')
    } finally {
      setBackgroundReplaceApplyBusy(false)
    }
  }

  useEffect(() => {
    backgroundReplaceRequestRef.current += 1
    if (backgroundReplacePreviewUrlRef.current) URL.revokeObjectURL(backgroundReplacePreviewUrlRef.current)
    backgroundReplacePreviewUrlRef.current = null
    setBackgroundReplacePreviewUrl(null)
    setBackgroundReplacePreviewBlob(null)
    setBackgroundReplacePrompt('')
    setBackgroundReplaceError('')
    setBackgroundReplaceBusy(false)
  }, [selectedElement?.id, selectedElement?.url])

  useEffect(() => () => {
    if (backgroundReplacePreviewUrlRef.current) URL.revokeObjectURL(backgroundReplacePreviewUrlRef.current)
  }, [])

  const clearAutoFocusPreview = () => {
    if (autoFocusPreviewUrlRef.current) URL.revokeObjectURL(autoFocusPreviewUrlRef.current)
    autoFocusPreviewUrlRef.current = null
    autoFocusPreviewTargetRef.current = null
    setAutoFocusPreviewUrl(null)
    setAutoFocusPreviewBlob(null)
    setAutoFocusPassThrough(false)
  }
  const resetAutoFocusPreview = () => { clearAutoFocusPreview(); setAutoFocusError('') }
  const generateAutoFocus = async () => {
    const target = selectedElement
    if (!target || target.kind !== 'image' || autoFocusBusy || autoFocusApplyBusy) return
    const requestId = ++autoFocusRequestRef.current
    setAutoFocusBusy(true)
    setAutoFocusError('')
    clearAutoFocusPreview()
    try {
      // Always fetch the latest selected URL; Replace may update an element
      // without changing its ID, so never reuse another tool's cached File.
      const sourceResponse = await fetch(target.url, { method: 'GET', cache: 'no-store', credentials: 'same-origin' })
      if (!sourceResponse.ok) throw new Error('Could not load the currently selected photo. Please try again.')
      const sourceBlob = await sourceResponse.blob()
      if (requestId !== autoFocusRequestRef.current) return
      const sourceType = (sourceBlob.type || '').split(';')[0].trim().toLowerCase()
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(sourceType) || sourceBlob.size < 100) {
        throw new Error('The selected element is not a supported JPEG, PNG or WebP photo.')
      }
      if (sourceBlob.size > 10 * 1024 * 1024) throw new Error('Auto Focus supports photos up to 10 MB. Please use a smaller image.')

      const sourceUrl = URL.createObjectURL(sourceBlob)
      let imageWidth = 0
      let imageHeight = 0
      try {
        const sourceImage = await loadAutoFocusImage(sourceUrl)
        imageWidth = sourceImage.naturalWidth
        imageHeight = sourceImage.naturalHeight
      } finally {
        URL.revokeObjectURL(sourceUrl)
      }
      if (imageWidth < 64 || imageHeight < 64 || imageWidth * imageHeight > 9_437_184) {
        throw new Error('This photo size is not supported by Auto Focus.')
      }

      // A transparent cutout has no background to blur. Return the original
      // bytes immediately, do not contact the AI endpoint, and keep Apply ready.
      const transparentSource = await hasAutoFocusTransparency(sourceBlob)
      if (requestId !== autoFocusRequestRef.current) return
      if (transparentSource) {
        const previewUrl = URL.createObjectURL(sourceBlob)
        autoFocusPreviewUrlRef.current = previewUrl
        autoFocusPreviewTargetRef.current = { id: target.id, url: target.url }
        setAutoFocusPassThrough(true)
        setAutoFocusPreviewUrl(previewUrl)
        setAutoFocusPreviewBlob(sourceBlob)
        return
      }

      const form = new FormData()
      form.append('imageWidth', String(imageWidth))
      form.append('imageHeight', String(imageHeight))
      form.append('transparentBackground', 'false')
      if (target.storagePath) {
        // Let the authenticated server fetch the saved asset from Supabase.
        // This avoids sending multi-megabyte image bodies through Vercel.
        form.append('projectId', projectId)
        form.append('storagePath', target.storagePath)
      } else {
        // Fallback for temporary, unsaved images only; stay below the Vercel
        // request body limit and ask larger assets to be saved to the project.
        if (sourceBlob.size > 3 * 1024 * 1024) {
          throw new Error('Save this photo to the Studio project before using Auto Focus.')
        }
        const sourceFile = new File([sourceBlob], target.name || 'studio-image', { type: sourceType })
        form.append('image', sourceFile, sourceFile.name)
      }

      const response = await fetch('/api/studio/auto-focus', {
        method: 'POST',
        body: form,
        credentials: 'same-origin',
        cache: 'no-store',
      })
      if (!response.ok) {
        let payload: any = null
        try { payload = await response.json() } catch { /* use fallback below */ }
        throw new Error(typeof payload?.error === 'string'
          ? payload.error
          : 'Auto Focus could not edit this photo. Your original image is unchanged.')
      }

      const returnedBlob = await response.blob()
      if (!returnedBlob.type.startsWith('image/') || returnedBlob.size < 100) {
        throw new Error('The Auto Focus result is not a valid image.')
      }
      if (requestId !== autoFocusRequestRef.current) return

      const transparentPassThrough = response.headers.get('X-Studio-Auto-Focus-Passthrough') === 'transparent'
      const resultBlob = transparentPassThrough
        ? sourceBlob
        : await fitAutoFocusOutputDimensions(returnedBlob, imageWidth, imageHeight)
      if (requestId !== autoFocusRequestRef.current) return

      const previewUrl = URL.createObjectURL(resultBlob)
      autoFocusPreviewUrlRef.current = previewUrl
      autoFocusPreviewTargetRef.current = { id: target.id, url: target.url }
      setAutoFocusPassThrough(transparentPassThrough)
      setAutoFocusPreviewUrl(previewUrl)
      setAutoFocusPreviewBlob(resultBlob)
    } catch (cause) {
      if (requestId === autoFocusRequestRef.current) {
        setAutoFocusError(cause instanceof Error ? cause.message : 'Auto Focus failed. Your original image is unchanged.')
      }
    } finally {
      if (requestId === autoFocusRequestRef.current) setAutoFocusBusy(false)
    }
  }

  const applyAutoFocusPreview = async () => {
    const target = selectedElement, preview = autoFocusPreviewBlob, previewTarget = autoFocusPreviewTargetRef.current
    if (!target || target.kind !== 'image' || !preview || !previewTarget || previewTarget.id !== target.id || previewTarget.url !== target.url || autoFocusApplyBusy) {
      setAutoFocusError('The selected photo changed. Run Auto Focus again on the current photo.')
      return
    }
    setAutoFocusApplyBusy(true); setAutoFocusError('')
    try {
      const ext = preview.type === 'image/webp' ? 'webp' : preview.type === 'image/jpeg' ? 'jpg' : 'png'
      const base = target.name.replace(/\\.[^.]+$/, '') || 'studio-image'
      const file = new File([preview], base + '-auto-focus.' + ext, { type: preview.type || 'image/png' })
      const storagePath = await uploadStudioAsset(projectId, file), url = await createStudioAssetUrl(storagePath)
      objectEraserUndoRef.current = [...objectEraserUndoRef.current, { ...target }]
      objectEraserRedoRef.current = []
      setElements(items => items.map(item => item.id === target.id && item.url === target.url
        ? { ...item, url, storagePath, name: file.name, fileSize: file.size, originalStoragePath: target.originalStoragePath || target.storagePath, originalName: target.originalName || target.name, originalFileSize: target.originalFileSize ?? target.fileSize }
        : item))
      resetAutoFocusPreview()
      if (!autoFocusPassThrough) setNotice('Auto Focus applied. The main subject remains sharp and the background is softly blurred.')
    } catch (cause) {
      setAutoFocusError(cause instanceof Error ? cause.message : 'Could not save the Auto Focus result to this Studio project.')
    } finally { setAutoFocusApplyBusy(false) }
  }
  useEffect(() => { autoFocusRequestRef.current += 1; clearAutoFocusPreview(); setAutoFocusBusy(false); setAutoFocusApplyBusy(false); setAutoFocusError('') }, [selectedElement?.id, selectedElement?.url])

  const selected = clips.find(item => item.id === selectedId) || null
  useEffect(() => {
    let active = true
    setElementPalette([])
    setSelectedSourceColor(null)
    if (!selectedElement || selectedElement.kind !== 'image') return
    const image = new Image()
    image.crossOrigin = 'anonymous'
    image.onload = () => { if (active) setElementPalette(extractStudioImagePalette(image, 20)) }
    image.onerror = () => { if (active) setElementPalette([]) }
    image.src = selectedElement.url
    return () => { active = false }
  }, [selectedElement?.id, selectedElement?.url])
  const selectedText = textLayers.find(item => item.id === selectedTextId) || null
  const selectedAnimation = selectedText?.animation?.animationId ? STUDIO_TEXT_ANIMATION_BY_ID.get(selectedText.animation.animationId) : undefined
  const selectedAnimationId = selectedText?.animation?.animationId || null
  const previewCycleDurationMs = selectedAnimation ? (selectedText?.animation?.durationMs || selectedAnimation.defaultDurationMs) / Math.max(0.1, selectedText?.animation?.speed || 1) : 850
  const previewRepeats = selectedAnimation ? (selectedText?.animation?.repeatCount ?? ((selectedAnimation.mode === 'loop' || selectedAnimation.mode === 'continuous') ? 0 : 1)) : 1
  const previewDurationMs = selectedAnimation ? (selectedAnimation.mode === 'exit' ? 0 : (selectedText?.animation?.delayMs || 0)) + previewCycleDurationMs * (previewRepeats === 0 ? 2 : Math.max(1, previewRepeats)) : 850
  const exitPreviewDurationSeconds = previewCycleDurationMs * (previewRepeats === 0 ? 2 : Math.max(1, previewRepeats)) / 1000
  const animationPreviewStartSeconds = selectedText && selectedAnimation?.mode === 'exit'
    ? Math.max(selectedText.timelineStart, Math.min(selectedText.timelineStart + selectedText.timelineDuration - exitPreviewDurationSeconds, selectedText.timelineStart + (selectedText.animation?.delayMs || 0) / 1000))
    : selectedText?.timelineStart || 0
  const getLayerAnimationSample = (layer: TextLayer, timelineTime: number) => {
    const animationId = layer.animation?.animationId
    const definition = animationId ? STUDIO_TEXT_ANIMATION_BY_ID.get(animationId) : undefined
    if (!definition) return null
    return sampleTextAnimation({ definition, settings: { ...layer.animation, animationId: definition.id, durationMs: layer.animation?.durationMs || definition.defaultDurationMs, enabled: true }, timelineTimeSeconds: timelineTime, layerStartSeconds: layer.timelineStart, layerDurationSeconds: layer.timelineDuration })
  }
  const getElementAnimationTrackContext = (layer: ElementLayer, timelineTime: number) => {
    const temporaryPreviewTrack = !exportRenderActiveRef.current && isElementAnimationPreviewing && selectedElementId === layer.id
      ? previewElementAnimationTrack
      : null
    const tracks: readonly ElementAnimationTrack[] = temporaryPreviewTrack
      ? [temporaryPreviewTrack]
      : layer.animationTracks || []
    if (!tracks.length) return null
    const elapsed = timelineTime - layer.timelineStart
    const track = getActiveElementAnimationTrack(tracks, elapsed)
    if (!track) return null
    const cycle = getElementAnimationCycle(track, elapsed)
    return { track, cycle, settings: getElementAnimationTrackSettings(track), cycleStartSeconds: layer.timelineStart + cycle.cycleStartOffsetSeconds }
  }
  const getElementAnimationSettingsAtTime = (layer: ElementLayer, timelineTime: number) => {
    const hasTemporaryPreview = !exportRenderActiveRef.current && isElementAnimationPreviewing && selectedElementId === layer.id && Boolean(previewElementAnimationTrack)
    if (hasTemporaryPreview || layer.animationTracks?.length) return getElementAnimationTrackContext(layer, timelineTime)?.settings ?? null
    return layer.animation ?? null
  }
  const getElementAnimationSample = (layer: ElementLayer, timelineTime: number, entranceOnly = false) => {
    const { left: cropLeft, right: cropRight, top: cropTop, bottom: cropBottom } = getElementCropInsets(layer)
    const visibleWidth = layer.width * (1 - cropLeft - cropRight) * exportWidth
    const visibleHeight = layer.height * (1 - cropTop - cropBottom) * exportHeight
    const trackContext = getElementAnimationTrackContext(layer, timelineTime)
    const hasTemporaryPreview = !exportRenderActiveRef.current && isElementAnimationPreviewing && selectedElementId === layer.id && Boolean(previewElementAnimationTrack)
    if ((hasTemporaryPreview || layer.animationTracks?.length) && !trackContext) return null
    return sampleStudioElementFrame({
      settings: trackContext?.settings ?? layer.animation,
      animateAtEnd: trackContext ? false : layer.animateAtEnd,
      entranceOnly: trackContext ? true : entranceOnly,
      timelineTimeSeconds: timelineTime,
      layerStartSeconds: trackContext?.cycleStartSeconds ?? layer.timelineStart,
      layerDurationSeconds: trackContext?.cycle.cycleSeconds ?? getElementTimelineDuration(layer),
      elementAspect: visibleWidth / Math.max(1, visibleHeight),
    })
  }
  const getElementWhipSample = (layer: ElementLayer, timelineTime: number, entranceOnly = false) => {
    const trackContext = getElementAnimationTrackContext(layer, timelineTime)
    const hasTracksOrPreview = Boolean(layer.animationTracks?.length || (!exportRenderActiveRef.current && isElementAnimationPreviewing && selectedElementId === layer.id && previewElementAnimationTrack))
    if (hasTracksOrPreview && trackContext?.track.animationId !== STUDIO_ELEMENT_WHIP.id) return null
    if (!hasTracksOrPreview && layer.animation?.animationId !== STUDIO_ELEMENT_WHIP.id) return null
    return sampleStudioWhipFrame({
      settings: trackContext?.settings ?? layer.animation,
      animateAtEnd: trackContext ? false : layer.animateAtEnd,
      entranceOnly: trackContext ? true : entranceOnly,
      timelineTimeSeconds: timelineTime,
      layerStartSeconds: trackContext?.cycleStartSeconds ?? layer.timelineStart,
      layerDurationSeconds: trackContext?.cycle.cycleSeconds ?? getElementTimelineDuration(layer),
    })
  }
  const getElementOldTvSample = (layer: ElementLayer, timelineTime: number) => {
    const trackContext = getElementAnimationTrackContext(layer, timelineTime)
    const hasTracksOrPreview = Boolean(layer.animationTracks?.length || (!exportRenderActiveRef.current && isElementAnimationPreviewing && selectedElementId === layer.id && previewElementAnimationTrack))
    if (hasTracksOrPreview && trackContext?.track.animationId !== STUDIO_ELEMENT_OLD_TV.id) return null
    if (!hasTracksOrPreview && layer.animation?.animationId !== STUDIO_ELEMENT_OLD_TV.id) return null
    return sampleStudioOldTvFrame({
      settings: trackContext?.settings ?? layer.animation,
      animateAtEnd: trackContext ? false : layer.animateAtEnd,
      timelineTimeSeconds: timelineTime,
      layerStartSeconds: trackContext?.cycleStartSeconds ?? layer.timelineStart,
      layerDurationSeconds: trackContext?.cycle.cycleSeconds ?? getElementTimelineDuration(layer),
    })
  }
  const getElementRippleSample = (layer: ElementLayer, timelineTime: number, entranceOnly = false) => {
    const trackContext = getElementAnimationTrackContext(layer, timelineTime)
    const hasTracksOrPreview = Boolean(layer.animationTracks?.length || (!exportRenderActiveRef.current && isElementAnimationPreviewing && selectedElementId === layer.id && previewElementAnimationTrack))
    if (hasTracksOrPreview && trackContext?.track.animationId !== STUDIO_ELEMENT_RIPPLE.id) return null
    if (!hasTracksOrPreview && layer.animation?.animationId !== STUDIO_ELEMENT_RIPPLE.id) return null
    return sampleStudioRippleFrame({
      settings: trackContext?.settings ?? layer.animation,
      animateAtEnd: trackContext ? false : layer.animateAtEnd,
      entranceOnly: trackContext ? true : entranceOnly,
      timelineTimeSeconds: timelineTime,
      layerStartSeconds: trackContext?.cycleStartSeconds ?? layer.timelineStart,
      layerDurationSeconds: trackContext?.cycle.cycleSeconds ?? getElementTimelineDuration(layer),
    })
  }
  const getFormattedText = (layer: TextLayer) => {
    const value = layer.uppercase ? layer.text.toLocaleUpperCase() : layer.text
    if (layer.listStyle === 'bullet') return value.split(/\n/).map(line => line ? '• ' + line : line).join('\n')
    if (layer.listStyle === 'number') return value.split(/\n/).map((line, index) => line ? (index + 1) + '. ' + line : line).join('\n')
    return value
  }
  const getAnimatedGradientFill = (layer: TextLayer, guardLeadingGlyph = false) => layer.effect === 'Metallic' || layer.effect === 'Hologram'
    ? { ...getTextEffectStyle(layer.effect, layer.effectIntensity ?? 60, layer.effectColor || '#a855f7', layer.effectSecondaryColor || '#22d3ee', (layer.effectBlur ?? 8) * canvasScale, (layer.effectDistance ?? 4) * canvasScale, layer.effectAngle ?? 45), display: 'inline-block', backgroundSize: '100% 100%', backgroundPosition: 'center', backgroundRepeat: 'no-repeat', backgroundOrigin: 'border-box', WebkitTextFillColor: 'transparent', overflow: 'visible', ...(guardLeadingGlyph ? { paddingLeft: '0.14em', marginLeft: '-0.14em' } : {}) }
    : {}
  const getAnimatedTextContent = (layer: TextLayer, timelineTime: number) => {
    const definition = STUDIO_TEXT_ANIMATION_BY_ID.get(layer.animation?.animationId || '')
    const formattedText = getFormattedText(layer)
    if (definition?.maskEffect) {
      const animationSample = getLayerAnimationSample(layer, timelineTime)
      if (!animationSample) return formattedText
      const mask = sampleMaskReveal({ effect: definition.maskEffect, progress: animationSample.motionProgress, intensity: layer.animation?.intensity ?? 1 })
      return <span style={{ display: 'block', width: '100%', ...getAnimatedGradientFill(layer), clipPath: mask.maskImage ? undefined : mask.clipPath, maskImage: mask.maskImage, WebkitMaskImage: mask.maskImage, maskSize: '100% 100%', WebkitMaskSize: '100% 100%', willChange: isAnimationPreviewing || playing ? 'clip-path, mask-image' : 'auto' }}>{formattedText}</span>
    }
    if (definition?.wordEffect) {
      const animationSample = getLayerAnimationSample(layer, timelineTime)
      if (!animationSample) return formattedText
      const tokens = formattedText.split(/(\s+)/)
      const words = tokens.filter(token => token && !/^\s+$/.test(token))
      const lineCount = Math.max(1, formattedText.split(/\n/).length)
      let wordIndex = 0
      let lineIndex = 0
      return tokens.map((token, tokenIndex) => {
        if (!token || /^\s+$/.test(token)) {
          lineIndex += (token.match(/\n/g) || []).length
          return token
        }
        const currentWord = wordIndex++
        const motion = sampleWordMotion({ effect: definition.wordEffect!, progress: animationSample.motionProgress, index: currentWord, count: words.length, lineIndex, lineCount, intensity: layer.animation?.intensity ?? 1 })
        return <span key={tokenIndex} style={{ display: 'inline-block', whiteSpace: 'pre', opacity: motion.opacity, transform: 'translate3d(' + motion.x + 'px,' + motion.y + 'px,0) rotate(' + motion.rotate + 'deg) rotateX(' + motion.rotateX + 'deg) scale(' + motion.scale + ')', transformOrigin: 'center bottom', filter: motion.blur ? 'blur(' + motion.blur + 'px)' : undefined, clipPath: motion.clip < 1 ? 'inset(0 ' + ((1-motion.clip)*100) + '% 0 0)' : undefined, letterSpacing: motion.spacing ? motion.spacing + 'px' : undefined, ...getAnimatedGradientFill(layer, tokenIndex === 0), willChange: (isAnimationPreviewing || playing) ? 'transform, opacity' : 'auto' }}>{token}</span>
      })
    }
    if (!definition?.characterEffect) return formattedText
    const sample = getLayerAnimationSample(layer, timelineTime)
    if (!sample) return formattedText
    const glyphs = splitStudioGraphemes(formattedText)
    return glyphs.map((glyph, index) => {
      const motion = sampleCharacterMotion({ effect: definition.characterEffect!, progress: sample.motionProgress, index, count: glyphs.length, intensity: layer.animation?.intensity ?? 1 })
      return <span key={index} style={{ display: 'inline-block', whiteSpace: 'pre', opacity: motion.opacity, transform: 'translate3d(' + motion.translateX + 'px,' + motion.translateY + 'px,0) rotate(' + motion.rotate + 'deg) scale(' + motion.scaleX + ',' + motion.scaleY + ')', transformOrigin: 'left center', filter: motion.blur ? 'blur(' + motion.blur + 'px)' : undefined, clipPath: motion.clipProgress < 1 ? 'inset(0 ' + ((1 - motion.clipProgress) * 100) + '% 0 0)' : undefined, ...getAnimatedGradientFill(layer, index === 0), willChange: (isAnimationPreviewing || playing) ? 'transform, opacity' : 'auto' }}>{glyph}</span>
    })
  }
  const totalDuration = useMemo(() => clips.reduce((sum, item) => sum + Math.max(0.1, item.trimEnd - item.trimStart), 0), [clips])
  const projectEnd = useMemo(() => Math.max(0, ...clips.map(item => item.timelineStart + item.trimEnd - item.trimStart), ...textLayers.map(item => item.timelineStart + item.timelineDuration), ...elements.map(item => item.timelineStart + (item.kind === 'video' ? getStudioVideoTimelineDuration(item.trimStart, item.trimEnd, item.playbackRate) : item.trimEnd - item.trimStart)), audio ? audio.timelineStart + audio.trimEnd - audio.trimStart : 0), [clips, textLayers, elements, audio])
  const timelineSeconds = Math.max(MIN_TIMELINE_SECONDS, Math.ceil(projectEnd / 5) * 5)
  const timelineWidth = Math.max(timelineSeconds * TIMELINE_PX_PER_SECOND, timelineViewportWidth)
  const timelinePixelsPerSecond = timelineWidth / timelineSeconds
  useEffect(() => {
    const viewport = timelineViewportRef.current
    if (!viewport) return
    const measure = () => {
      const width = viewport.clientWidth
      setTimelineViewportWidth(current => current === width ? current : width)
    }
    measure()
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure)
      return () => window.removeEventListener('resize', measure)
    }
    const observer = new ResizeObserver(measure)
    observer.observe(viewport)
    return () => observer.disconnect()
  }, [])
  const activeTimelineClip = useMemo(() => [...clips].filter(item => playhead >= item.timelineStart && playhead < item.timelineStart + item.trimEnd - item.trimStart).sort((a, b) => a.timelineStart - b.timelineStart).at(-1) || null, [clips, playhead])
  const selectedMainScene = activeTimelineClip && !activeTimelineClip.isBlankScene && selectedId === activeTimelineClip.id && !selectedElementId && !selectedTextId ? activeTimelineClip : null
  const upcomingVideoClip = useMemo(() => {
    const activeEnd = activeTimelineClip ? activeTimelineClip.timelineStart + activeTimelineClip.trimEnd - activeTimelineClip.trimStart : playhead
    return clips.filter(item => item.kind === 'video' && item.id !== activeTimelineClip?.id && item.timelineStart >= activeEnd - 0.02).sort((a, b) => a.timelineStart - b.timelineStart)[0] || null
  }, [clips, activeTimelineClip?.id, playhead])
  const currentDuration = selected ? Math.max(0, selected.trimEnd - selected.trimStart) : 0

  useEffect(() => () => {
    objectUrls.current.forEach(url => URL.revokeObjectURL(url))
    objectUrls.current.clear()
  }, [])
  useEffect(() => {
    const families = [...new Set(textLayers.map(layer => layer.fontFamily || 'Default'))].filter(family => family !== 'Default')
    families.forEach(family => { void loadGoogleFont(family) })
  }, [textLayers])

  useEffect(() => {
    let active = true
    const restore = async () => {
      let restoreSucceeded = false
      try {
        const row = await loadStudioProject(projectId, 'video')
        if (!active) return
        if (row?.data) {
          const data = row.data as Record<string, unknown>
          const savedClips = Array.isArray(data.clips) ? data.clips as Array<Record<string, unknown>> : []
          const restored = await Promise.all(savedClips.map(async item => {
            const isBlankScene = item.isBlankScene === true
            return {
              id: String(item.id), kind: item.kind as ClipKind, name: String(item.name),
              url: isBlankScene ? BLANK_SCENE_PREVIEW_URL : await createStudioAssetUrl(String(item.storagePath)), duration: Number(item.duration),
              trimStart: Number(item.trimStart), trimEnd: Number(item.trimEnd), timelineStart: Math.max(0, Number(item.timelineStart) || 0), lane: 0, fileSize: Number(item.fileSize),
              storagePath: isBlankScene ? undefined : String(item.storagePath),
              isBlankScene,
            }
          }))
          if (!active) return
          const arrangedClips = arrangeStudioClips(normalizeStudioClipGaps(restored))
          const closedAccidentalGaps = arrangedClips.some((clip, index) => Math.abs(clip.timelineStart - restored[index].timelineStart) > 0.0001)
          setClips(arrangedClips)
          if (closedAccidentalGaps) setNotice('Closed small accidental gaps between timeline clips.')
          if (Array.isArray(data.elements)) {
            const restoredElements: ElementLayer[] = await Promise.all((data.elements as Array<Record<string, unknown>>).filter(item => typeof item.storagePath === 'string' && (item.kind === 'image' || item.kind === 'video')).map(async item => ({ id: String(item.id || makeId()), kind: item.kind as ClipKind, name: String(item.name || 'Overlay'), url: await createStudioAssetUrl(String(item.storagePath)), duration: Number(item.duration) || 5, trimStart: Math.max(0, Number(item.trimStart) || 0), trimEnd: Math.max(0.1, Number(item.trimEnd) || Number(item.duration) || 5), timelineStart: Math.max(0, Number(item.timelineStart) || 0), playbackRate: item.kind === 'video' ? normalizeStudioVideoPlaybackRate(Number(item.playbackRate)) : undefined, x: Math.min(500, Math.max(-500, Number.isFinite(Number(item.x)) ? Number(item.x) : 25)), y: Math.min(500, Math.max(-500, Number.isFinite(Number(item.y)) ? Number(item.y) : 25)), width: Math.min(100, Math.max(5, Number(item.width) || 50)), height: Math.min(100, Math.max(5, Number(item.height) || 50)), cropLeft: Math.min(0.8, Math.max(0, Number(item.cropLeft) || 0)), cropRight: Math.min(0.8, Math.max(0, Number(item.cropRight) || 0)), cropTop: Math.min(0.8, Math.max(0, Number(item.cropTop) || 0)), cropBottom: Math.min(0.8, Math.max(0, Number(item.cropBottom) || 0)), rotation: Number.isFinite(Number(item.rotation)) ? Number(item.rotation) : 0, flipX: item.flipX === true, flipY: item.flipY === true, skewX: Math.min(45,Math.max(-45,Number(item.skewX)||0)), skewY: Math.min(45,Math.max(-45,Number(item.skewY)||0)), color: typeof item.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(item.color) ? item.color : undefined, colorReplacements: Array.isArray(item.colorReplacements) ? (item.colorReplacements as StudioColorReplacement[]).filter(value => value && /^#[0-9a-fA-F]{6}$/.test(value.source) && /^#[0-9a-fA-F]{6}$/.test(value.target)) : [], colorStrength: typeof item.colorStrength === 'number' ? Math.min(1, Math.max(0, item.colorStrength)) : 0.72, opacity: Number.isFinite(Number(item.opacity)) ? Math.max(0, Math.min(100, Number(item.opacity))) : 100, strokeStyle: item.strokeStyle === 'solid' || item.strokeStyle === 'dashed' || item.strokeStyle === 'long-dash' || item.strokeStyle === 'dotted' ? item.strokeStyle : 'none', strokeWeight: Number.isFinite(Number(item.strokeWeight)) ? Math.max(0, Math.min(50, Number(item.strokeWeight))) : 0, strokeColor: typeof item.strokeColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(item.strokeColor) ? item.strokeColor : '#ffffff', cornerRadius: Number.isFinite(Number(item.cornerRadius)) ? Math.max(0, Math.min(100, Number(item.cornerRadius))) : 0, animation: item.animation && typeof item.animation === 'object' ? normalizeTextAnimationSettings(item.animation as Partial<TextAnimationSettings>) : undefined, animationTracks: (() => {
              const elementDuration = item.kind === 'video' ? getStudioVideoTimelineDuration(Math.max(0, Number(item.trimStart) || 0), Math.max(0.1, Number(item.trimEnd) || Number(item.duration) || 5), normalizeStudioVideoPlaybackRate(Number(item.playbackRate))) : Math.max(0.1, Number(item.trimEnd || item.duration || 5) - Number(item.trimStart || 0))
              const restoredTracks = normalizeElementAnimationTracks(item.animationTracks, elementDuration)
              if (restoredTracks.length) return restoredTracks
              const legacy = item.animation && typeof item.animation === 'object' ? normalizeTextAnimationSettings(item.animation as Partial<TextAnimationSettings>) : null
              if (!legacy?.animationId) return []
              const cycleDurationMs = Math.max(50, (legacy.durationMs || 900) / Math.max(0.1, legacy.speed || 1))
              const startSeconds = Math.min(Math.max(0, legacy.delayMs || 0) / 1000, Math.max(0, elementDuration - 0.1))
              return [{ id: String(item.id || 'element') + '-legacy-animation', animationId: legacy.animationId, startSeconds, durationSeconds: Math.min(cycleDurationMs / 1000, elementDuration - startSeconds), cycleDurationMs, intensity: legacy.intensity ?? 1, ...(legacy.bpm !== undefined ? { bpm: legacy.bpm } : {}) }]
            })(), animateAtEnd: false, fileSize: Number(item.fileSize) || 0, storagePath: String(item.storagePath), originalStoragePath: typeof item.originalStoragePath === 'string' ? item.originalStoragePath : undefined, originalName: typeof item.originalName === 'string' ? item.originalName : undefined, originalFileSize: Number.isFinite(Number(item.originalFileSize)) ? Number(item.originalFileSize) : undefined, backgroundOriginalStoragePath: typeof item.backgroundOriginalStoragePath === 'string' ? item.backgroundOriginalStoragePath : undefined, backgroundOriginalName: typeof item.backgroundOriginalName === 'string' ? item.backgroundOriginalName : undefined, backgroundOriginalFileSize: Number.isFinite(Number(item.backgroundOriginalFileSize)) ? Number(item.backgroundOriginalFileSize) : undefined })))
            if (!active) return
            setElements(restoredElements)
            if (typeof data.selectedElementId === 'string') setSelectedElementId(data.selectedElementId)
          }
          if (typeof data.audioPath === 'string' && data.audioPath) {
            const audioUrl = await createStudioAssetUrl(data.audioPath)
            if (!active) return
            setAudio({ id: String(data.audioId || makeId()), name: String(data.audioName || 'Background music'), url: audioUrl, duration: Number(data.audioDuration || 0), trimStart: Number(data.audioTrimStart) || 0, trimEnd: Number(data.audioTrimEnd) || Number(data.audioDuration || 0), timelineStart: Math.max(0, Number(data.audioTimelineStart) || 0), fileSize: Number(data.audioFileSize || 0), storagePath: data.audioPath })
          }
          if (typeof data.selectedId === 'string') setSelectedId(data.selectedId)
          if (typeof data.muted === 'boolean') setMuted(data.muted)
          if (typeof data.volume === 'number') setVolume(data.volume)
          if (typeof data.audioVolume === 'number') setAudioVolume(data.audioVolume)
          if (data.aspect === '9:16' || data.aspect === '16:9' || data.aspect === '1:1') setAspect(data.aspect)
          if (typeof data.titleText === 'string') setTitleText(data.titleText)
          if (typeof data.subtitleText === 'string') setSubtitleText(data.subtitleText)
          if (typeof data.ctaText === 'string') setCtaText(data.ctaText)
          if (Array.isArray(data.textLayers)) {
            const restoredText: TextLayer[] = (data.textLayers as Array<Record<string, unknown>>).filter(item => typeof item.id === 'string' && typeof item.text === 'string').map((item): TextLayer => ({
              id: String(item.id), kind: (item.kind === 'heading' || item.kind === 'subheading' ? item.kind : 'body') as TextLayer['kind'],
              text: String(item.text), x: Math.min(500, Math.max(-500, Number.isFinite(Number(item.x)) ? Number(item.x) : 0)), y: Math.min(500, Math.max(-500, Number.isFinite(Number(item.y)) ? Number(item.y) : 0)),
              width: Math.min(100, Math.max(12, Number(item.width) || 80)), fontSize: Math.min(160, Math.max(10, Number(item.fontSize) || 24)),
              color: typeof item.color === 'string' ? item.color : '#ffffff', effect: TEXT_EFFECTS.some(effect => effect.name === item.effect) ? item.effect as TextEffect : 'Simple', effectIntensity: Number.isFinite(Number(item.effectIntensity)) ? Math.min(100, Math.max(0, Number(item.effectIntensity))) : 60, effectBlur: Number.isFinite(Number(item.effectBlur)) ? Math.min(40, Math.max(0, Number(item.effectBlur))) : 8, effectDistance: Number.isFinite(Number(item.effectDistance)) ? Math.min(40, Math.max(0, Number(item.effectDistance))) : 4, effectAngle: Number.isFinite(Number(item.effectAngle)) ? Number(item.effectAngle) : 45, effectColor: typeof item.effectColor === 'string' ? item.effectColor : '#a855f7', effectSecondaryColor: typeof item.effectSecondaryColor === 'string' ? item.effectSecondaryColor : '#22d3ee', opacity: Number.isFinite(Number(item.opacity)) ? Math.min(100, Math.max(0, Number(item.opacity))) : 100, bold: item.bold !== false, italic: item.italic === true,
              underline: item.underline === true, fontFamily: typeof item.fontFamily === 'string' ? item.fontFamily : 'Default', align: item.align === 'left' || item.align === 'right' ? item.align : 'center', rotation: typeof item.rotation === 'number' && Number.isFinite(item.rotation) ? item.rotation : 0,
              timelineStart: Math.max(0, Number(item.timelineStart) || 0), timelineDuration: Math.max(0.1, Number(item.timelineDuration) || 5),
              animation: item.animation && typeof item.animation === 'object' ? normalizeTextAnimationSettings(item.animation as Partial<TextAnimationSettings>) : undefined,
            }))
            setTextLayers(restoredText)
            if (typeof data.selectedTextId === 'string') setSelectedTextId(data.selectedTextId)
          } else {
            const legacy: TextLayer[] = []
            if (data.showTitle && typeof data.titleText === 'string' && data.titleText) legacy.push({ id: makeId(), kind: 'heading', text: data.titleText, x: 8, y: 12, width: 84, fontSize: 42, color: '#ffffff', bold: true, italic: false, underline: false, align: 'center', rotation: 0, timelineStart: 0, timelineDuration: 5 })
            if (data.showTitle && typeof data.subtitleText === 'string' && data.subtitleText) legacy.push({ id: makeId(), kind: 'subheading', text: data.subtitleText, x: 8, y: 25, width: 84, fontSize: 25, color: '#ffffff', bold: false, italic: false, underline: false, align: 'center', rotation: 0, timelineStart: 0, timelineDuration: 5 })
            if (data.showTitle && typeof data.ctaText === 'string' && data.ctaText) legacy.push({ id: makeId(), kind: 'body', text: data.ctaText, x: 25, y: 80, width: 50, fontSize: 18, color: '#111827', bold: true, italic: false, underline: false, align: 'center', rotation: 0, timelineStart: 0, timelineDuration: 5 })
            setTextLayers(legacy)
            if (legacy[0]) setSelectedTextId(legacy[0].id)
          }
          if (typeof data.showTitle === 'boolean') setShowTitle(data.showTitle)
          if (typeof data.exportWidth === 'number') setExportWidth(data.exportWidth)
          if (typeof data.exportHeight === 'number') setExportHeight(data.exportHeight)
          setSaveStatus('Draft restored')
        } else {
          if (templateId === 'creator-pro-reel') {
            setAspect('9:16')
            setTitleText('MAKE IT MATTER')
            setSubtitleText('Your story. Your style. Your next big moment.')
            setCtaText('WATCH NOW')
            setShowTitle(true)
            const templateLayers: TextLayer[] = [
              { id: makeId(), kind: 'heading', text: 'MAKE IT MATTER', x: 8, y: 18, width: 84, fontSize: 42, color: '#ffffff', bold: true, italic: false, underline: false, align: 'center', rotation: 0, timelineStart: 0, timelineDuration: 5 },
              { id: makeId(), kind: 'subheading', text: 'Your story. Your style. Your next big moment.', x: 8, y: 31, width: 84, fontSize: 25, color: '#ffffff', bold: false, italic: false, underline: false, align: 'center', rotation: 0, timelineStart: 0, timelineDuration: 5 },
              { id: makeId(), kind: 'body', text: 'WATCH NOW', x: 25, y: 80, width: 50, fontSize: 18, color: '#ffffff', bold: true, italic: false, underline: false, align: 'center', rotation: 0, timelineStart: 0, timelineDuration: 5 },
            ]
            setTextLayers(templateLayers)
            setSelectedTextId(templateLayers[0].id)
          }
          setSaveStatus('New draft')
        }
        restoreSucceeded = true
      } catch (cause) {
        if (active) setSaveStatus(cause instanceof Error ? cause.message : 'Could not load draft')
      } finally {
        // Keep autosave locked if cloud restore failed; otherwise empty defaults
        // could overwrite a previously saved project.
        if (active && restoreSucceeded) setHydrated(true)
      }
    }
    void restore()
    return () => { active = false }
  }, [projectId])

  useEffect(() => {
    if (!hydrated) return
    if (saveTimer.current) clearTimeout(saveTimer.current)
    setSaveStatus('Unsaved changes')
    const sequence = ++saveSequence.current
    const persist = async () => {
      try {
        await saveStudioProject({
          id: projectId, project_type: 'video', name: projectName, template_id: templateId || null,
          data: {
            clips: clips.map(({ id, kind, name, duration, trimStart, trimEnd, timelineStart, lane, fileSize, storagePath, isBlankScene }) => ({ id, kind, name, duration, trimStart, trimEnd, timelineStart, lane: 0, fileSize, storagePath, isBlankScene })),
            elements: elements.map(({ id, kind, name, duration, trimStart, trimEnd, timelineStart, playbackRate, x, y, width, height, cropLeft, cropRight, cropTop, cropBottom, rotation, flipX, flipY, skewX, skewY, adjustments, color, colorStrength, opacity, colorReplacements, strokeStyle, strokeWeight, strokeColor, cornerRadius, animation, animationTracks, animateAtEnd, fileSize, storagePath, originalStoragePath, originalName, originalFileSize }) => ({ id, kind, name, duration, trimStart, trimEnd, timelineStart, playbackRate, x, y, width, height, cropLeft, cropRight, cropTop, cropBottom, rotation, flipX, flipY, skewX, skewY, adjustments, color, colorStrength, opacity, colorReplacements, strokeStyle, strokeWeight, strokeColor, cornerRadius, animation, animationTracks, animateAtEnd, fileSize, storagePath, originalStoragePath, originalName, originalFileSize })), selectedElementId,
            audioPath: audio?.storagePath || null, audioId: audio?.id || null, audioName: audio?.name || null,
            audioDuration: audio?.duration || 0, audioTrimStart: audio?.trimStart || 0, audioTrimEnd: audio?.trimEnd || 0, audioTimelineStart: audio?.timelineStart || 0, audioFileSize: audio?.fileSize || 0, selectedId, muted, volume,
            audioVolume, aspect, titleText, subtitleText, ctaText, showTitle, textLayers, selectedTextId, exportWidth, exportHeight,
          },
        })
        if (sequence === saveSequence.current) setSaveStatus('All changes saved')
      } catch (cause) {
        if (sequence === saveSequence.current) setSaveStatus(cause instanceof Error ? cause.message : 'Save failed')
      }
    }
    const flush = () => {
      if (saveTimer.current) clearTimeout(saveTimer.current)
      void persist()
    }
    saveTimer.current = setTimeout(() => { void persist() }, 250)
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') flush()
    }
    window.addEventListener('pagehide', flush)
    document.addEventListener('visibilitychange', onVisibilityChange)
    return () => {
      if (saveTimer.current) clearTimeout(saveTimer.current)
      window.removeEventListener('pagehide', flush)
      document.removeEventListener('visibilitychange', onVisibilityChange)
    }
  }, [hydrated, projectId, projectName, templateId, clips, elements, selectedElementId, audio, selectedId, muted, volume, audioVolume, aspect, titleText, subtitleText, ctaText, showTitle, textLayers, selectedTextId, exportWidth, exportHeight])


  useEffect(() => {
    if (!editingTextId) return
    const editable = document.querySelector<HTMLElement>('[data-text-layer-id="' + editingTextId + '"] [contenteditable="true"]')
    if (editable) {
      editable.focus()
      const selection = window.getSelection()
      selection?.selectAllChildren(editable)
      selection?.collapseToEnd()
    }
  }, [editingTextId])

  const previewClipId = useRef<string | null>(null)

  useEffect(() => {
    const active = elements.filter(item => item.kind === 'video' && ((playhead >= item.timelineStart && playhead < item.timelineStart + getElementTimelineDuration(item)) || (isElementAnimationPreviewing && selectedElementId === item.id)))
    document.querySelectorAll<HTMLVideoElement>('[data-element-video-id]').forEach(video => { const layer = active.find(item => item.id === video.dataset.elementVideoId); if (!layer) { if (!video.paused) video.pause(); return } const timelineNow = isElementAnimationPreviewing && selectedElementId === layer.id ? layer.timelineStart + elementAnimationPreviewTime / 1000 : playhead; const target = getElementSourceTimeAtTimelineTime(layer, timelineNow); video.playbackRate = normalizeStudioVideoPlaybackRate(layer.playbackRate); if (Math.abs(video.currentTime-target)>0.2) video.currentTime=target; if (playing && !isElementAnimationPreviewing && video.paused) void video.play().catch(()=>undefined); else if ((!playing || isElementAnimationPreviewing) && !video.paused) video.pause() })
  }, [elements, playhead, playing, isElementAnimationPreviewing, elementAnimationPreviewTime, selectedElementId])

  // Keep one mounted media element per clip so scene transitions reuse loaded media.
  useEffect(() => {
    previewRef.current = activeTimelineClip?.kind === 'video'
      ? previewVideoElements.current.get(activeTimelineClip.id) || null
      : null
  }, [activeTimelineClip?.id, activeTimelineClip?.kind])

  useEffect(() => {
    const video = previewRef.current
    // Only the active timeline clip may play; hidden preloaded clips stay paused.
    previewVideoElements.current.forEach((candidate, clipId) => {
      if (clipId !== activeTimelineClip?.id && !candidate.paused) candidate.pause()
    })
    if (!activeTimelineClip || activeTimelineClip.kind !== 'video') {
      previewSyncToken.current += 1
      previewIsSeeking.current = false
      previewClipId.current = null
      if (video && !video.paused) video.pause()
      return
    }
    if (!video) return

    const clipId = activeTimelineClip.id
    const clipChanged = previewClipId.current !== clipId
    const localTime = Math.min(activeTimelineClip.trimEnd, Math.max(activeTimelineClip.trimStart, activeTimelineClip.trimStart + playhead - activeTimelineClip.timelineStart))
    const needsSeek = clipChanged || (!playing && Math.abs(video.currentTime - localTime) > 0.04)

    video.volume = muted ? 0 : volume / 100
    video.muted = muted

    if (needsSeek) {
      const token = ++previewSyncToken.current
      previewClipId.current = clipId
      previewIsSeeking.current = true
      video.pause()

      // Wait for metadata and the requested frame before starting playback.
      // Setting currentTime and calling play() in the same task races the browser's seek.
      const synchronizeFrame = async () => {
        if (video.readyState < HTMLMediaElement.HAVE_METADATA) {
          await new Promise<void>((resolve, reject) => {
            const cleanup = () => { video.removeEventListener('loadedmetadata', onReady); video.removeEventListener('error', onError) }
            const onReady = () => { cleanup(); resolve() }
            const onError = () => { cleanup(); reject(new Error('The selected video could not be loaded.')) }
            video.addEventListener('loadedmetadata', onReady, { once: true })
            video.addEventListener('error', onError, { once: true })
            if (video.readyState >= HTMLMediaElement.HAVE_METADATA) { cleanup(); resolve() }
          })
        }
        if (token !== previewSyncToken.current || previewRef.current !== video) return

        if (Math.abs(video.currentTime - localTime) > 0.04) {
          await new Promise<void>((resolve, reject) => {
            const cleanup = () => { video.removeEventListener('seeked', onSeeked); video.removeEventListener('error', onError) }
            const onSeeked = () => { cleanup(); resolve() }
            const onError = () => { cleanup(); reject(new Error('The selected video frame could not be decoded.')) }
            video.addEventListener('seeked', onSeeked, { once: true })
            video.addEventListener('error', onError, { once: true })
            video.currentTime = localTime
          })
        }
        if (video.readyState < HTMLMediaElement.HAVE_FUTURE_DATA) {
          await new Promise<void>((resolve, reject) => {
            const cleanup = () => { video.removeEventListener('canplay', onReady); video.removeEventListener('error', onError) }
            const onReady = () => { cleanup(); resolve() }
            const onError = () => { cleanup(); reject(new Error('The selected video could not be decoded for playback.')) }
            video.addEventListener('canplay', onReady, { once: true })
            video.addEventListener('error', onError, { once: true })
            if (video.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA) { cleanup(); resolve() }
          })
        }
        if (token !== previewSyncToken.current || previewRef.current !== video) return
        previewIsSeeking.current = false
        if (playingRef.current) await video.play()
      }

      void synchronizeFrame().catch(cause => {
        if (token !== previewSyncToken.current) return
        previewIsSeeking.current = false
        setError(cause instanceof Error ? cause.message : 'The selected video could not be prepared for playback.')
      })
      return
    }

    if (!playing && !video.paused) video.pause()
    if (playing && !previewIsSeeking.current && video.paused && video.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA) {
      void video.play().catch(() => setError('The browser could not play this video clip.'))
    }
  }, [activeTimelineClip?.id, playhead, playing, muted, volume])

  useEffect(() => () => {
    if (playbackFrame.current !== null) cancelAnimationFrame(playbackFrame.current)
  }, [])

  const addMedia = async (files: FileList | null, kind: ClipKind) => {
    if (!files?.length) return
    setError('')
    setNotice('')
    const accepted: File[] = []
    for (const file of Array.from(files)) {
      if (kind === 'video' && !file.type.startsWith('video/')) { setError(file.name + ' is not a supported video file.'); continue }
      if (kind === 'image' && !['image/jpeg', 'image/png', 'image/webp', 'image/avif', 'image/gif'].includes(file.type)) { setError(file.name + ' is not a supported image.'); continue }
      const limit = kind === 'video' ? MAX_VIDEO_BYTES : MAX_IMAGE_BYTES
      if (file.size > limit) { setError(file.name + ' exceeds the ' + (kind === 'video' ? '250 MB' : '20 MB') + ' limit.'); continue }
      accepted.push(file)
    }
    if (clips.filter(item => !item.isBlankScene).length + accepted.length > MAX_CLIPS) {
      setError('A project can contain up to ' + MAX_CLIPS + ' video and image clips.')
      return
    }
    const additions: Clip[] = []
    for (const file of accepted) {
      const url = URL.createObjectURL(file)
      objectUrls.current.add(url)
      let storagePath: string
      try { storagePath = await uploadStudioAsset(projectId, file) }
      catch (cause) { URL.revokeObjectURL(url); objectUrls.current.delete(url); setError(cause instanceof Error ? cause.message : 'Media upload failed.'); continue }
      const duration = kind === 'image' ? 5 : await readMediaDuration(file, url, kind)
      if (kind === 'video' && duration <= 0) {
        URL.revokeObjectURL(url)
        objectUrls.current.delete(url)
        setError('Could not read ' + file.name + '. Try another MP4, WebM or MOV file.')
        continue
      }
      const timelineStart = Math.max(0, [...clips, ...additions].reduce((end, item) => Math.max(end, item.timelineStart + item.trimEnd - item.trimStart), 0))
      additions.push({ id: makeId(), kind, name: file.name, url, duration, trimStart: 0, trimEnd: Math.max(0.1, duration), timelineStart, fileSize: file.size, storagePath })
    }
    if (additions.length) {
      setClips(items => [...items, ...additions])
      setSelectedId(additions[0].id)
      setNotice(additions.length + ' media ' + (additions.length === 1 ? 'clip added' : 'clips added') + ' to your timeline.')
    }
  }

  const replaceSelectedElement = async (file?: File, attribution?: { sourceUrl?: string; creator?: string; license?: string; licenseUrl?: string }): Promise<boolean> => {
    const target = selectedElement
    if (!file || !target) return false
    setError('')
    setNotice('')
    const kind: ClipKind | null = file.type.startsWith('video/')
      ? 'video'
      : ['image/jpeg', 'image/png', 'image/webp', 'image/avif', 'image/gif'].includes(file.type)
        ? 'image'
        : null
    if (!kind) { setError('Choose a supported photo (JPG, PNG, WebP, AVIF or GIF) or video file.'); return false }
    const limit = kind === 'video' ? MAX_VIDEO_BYTES : MAX_IMAGE_BYTES
    if (file.size > limit) { setError(file.name + ' exceeds the ' + (kind === 'video' ? '250 MB' : '20 MB') + ' limit.'); return false }

    setReplaceBusy(true)
    const url = URL.createObjectURL(file)
    objectUrls.current.add(url)
    try {
      const storagePath = await uploadStudioAsset(projectId, file)
      const detectedDuration = await readMediaDuration(file, url, kind)
      if (kind === 'video' && detectedDuration <= 0) throw new Error('This video could not be read. Try another MP4, WebM or MOV file.')
      const previousSegmentDuration = Math.max(0.1, target.trimEnd - target.trimStart)
      const nextDuration = kind === 'image' ? previousSegmentDuration : detectedDuration
      const nextTrimEnd = kind === 'image' ? previousSegmentDuration : Math.min(detectedDuration, previousSegmentDuration)
      setElements(items => items.map(item => item.id !== target.id ? item : {
        ...item,
        kind,
        name: file.name,
        url,
        duration: nextDuration,
        trimStart: 0,
        trimEnd: Math.max(0.1, nextTrimEnd),
        fileSize: file.size,
        storagePath,
        originalStoragePath: undefined,
        originalName: undefined,
        originalFileSize: undefined,
        backgroundOriginalStoragePath: undefined,
        backgroundOriginalName: undefined,
        backgroundOriginalFileSize: undefined,
        cropLeft: undefined,
        cropRight: undefined,
        cropTop: undefined,
        cropBottom: undefined,
        color: undefined,
        colorStrength: undefined,
        colorReplacements: undefined,
        sourceUrl: attribution?.sourceUrl,
        creator: attribution?.creator,
        license: attribution?.license,
        licenseUrl: attribution?.licenseUrl,
      }))
      if (objectUrls.current.has(target.url)) {
        URL.revokeObjectURL(target.url)
        objectUrls.current.delete(target.url)
      }
      setNotice('Element replaced. Its position, size, rotation and timeline placement have been preserved.')
      setActivePanel('media')
      return true
    } catch (cause) {
      URL.revokeObjectURL(url)
      objectUrls.current.delete(url)
      setError(cause instanceof Error ? cause.message : 'Could not replace this element.')
      return false
    } finally {
      setReplaceBusy(false)
    }
  }

  const replaceFromLibrary = async (asset: { id: string; title: string; kind: 'image' | 'video' | 'icon' | 'gif'; assetUrl: string; sourceUrl?: string; creator?: string; license?: string; licenseUrl?: string }) => {
    if (asset.kind === 'gif') {
      throw new Error('GIPHY media must remain streamed directly from GIPHY and cannot be copied into Studio storage. It is shown as a preview only.')
    }
    setReplaceImportingId(asset.id)
    setError('')
    try {
      const response = await fetch(asset.assetUrl, { mode: 'cors', credentials: 'omit', cache: 'force-cache' })
      if (!response.ok) throw new Error('The asset provider could not deliver this file. Try another result or upload it from your device.')
      let blob = await response.blob()
      let fileType = blob.type.split(';')[0].toLowerCase()
      if (asset.kind === 'icon' || fileType === 'image/svg+xml' || asset.assetUrl.toLowerCase().includes('.svg')) {
        const svgText = await blob.text()
        if (svgText.length > 2 * 1024 * 1024) throw new Error('This vector graphic is too large to import.')
        const parser = new DOMParser()
        const documentSvg = parser.parseFromString(svgText, 'image/svg+xml')
        const root = documentSvg.documentElement
        if (root.localName !== 'svg' || documentSvg.querySelector('parsererror')) throw new Error('This vector graphic is invalid.')
        documentSvg.querySelectorAll('script, style, foreignObject, iframe, object, embed').forEach(node => node.remove())
        documentSvg.querySelectorAll('*').forEach(node => {
          for (const attribute of Array.from(node.attributes)) {
            const name = attribute.name.toLowerCase()
            const value = attribute.value.trim()
            if (name.startsWith('on') || name === 'style' || (/url\s*\(/i.test(value) && !/^url\(\s*#[^)]+\s*\)$/i.test(value)) || ((name === 'href' || name.endsWith(':href')) && value && !value.startsWith('#'))) node.removeAttribute(attribute.name)
          }
        })
        root.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
        if (!root.getAttribute('viewBox')) root.setAttribute('viewBox', '0 0 512 512')
        const safeSvg = new Blob([new XMLSerializer().serializeToString(root)], { type: 'image/svg+xml' })
        const svgUrl = URL.createObjectURL(safeSvg)
        try {
          const image = new Image()
          image.src = svgUrl
          await new Promise<void>((resolve, reject) => { image.onload = () => resolve(); image.onerror = () => reject(new Error('Could not render this vector graphic.')) })
          const canvas = document.createElement('canvas')
          canvas.width = 1024
          canvas.height = 1024
          const context = canvas.getContext('2d')
          if (!context) throw new Error('Your browser could not prepare this vector graphic.')
          context.drawImage(image, 0, 0, 1024, 1024)
          blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(value => value ? resolve(value) : reject(new Error('Could not convert this vector graphic.')), 'image/png'))
          fileType = 'image/png'
        } finally { URL.revokeObjectURL(svgUrl) }
      }
      if (!['image/jpeg', 'image/png', 'image/webp', 'image/avif', 'image/gif', 'video/mp4', 'video/webm', 'video/quicktime'].includes(fileType)) {
        throw new Error('This provider returned an unsupported file format. Choose another asset.')
      }
      const isVideo = fileType.startsWith('video/')
      const maxBytes = isVideo ? MAX_VIDEO_BYTES : MAX_IMAGE_BYTES
      if (!blob.size || blob.size > maxBytes) throw new Error('This asset is empty or exceeds the Studio ' + (isVideo ? '250 MB video' : '20 MB image') + ' import limit.')
      const extension = fileType === 'image/jpeg' ? '.jpg' : fileType === 'image/png' ? '.png' : fileType === 'image/webp' ? '.webp' : fileType === 'image/avif' ? '.avif' : fileType === 'image/gif' ? '.gif' : fileType === 'video/webm' ? '.webm' : fileType === 'video/quicktime' ? '.mov' : isVideo ? '.mp4' : '.png'
      const safeTitle = asset.title.replace(/[^a-z0-9-_]+/gi, '-').replace(/^-+|-+$/g, '').slice(0, 70) || 'studio-asset'
      const file = new File([blob], safeTitle + extension, { type: fileType })
      const replaced = await replaceSelectedElement(file, { sourceUrl: asset.sourceUrl, creator: asset.creator, license: asset.license, licenseUrl: asset.licenseUrl })
      if (!replaced) throw new Error('The asset could not be imported. Your current element has not been changed.')
    } finally {
      setReplaceImportingId(null)
    }
  }

  const addAudio = async (file?: File) => {
    if (!file) return
    setError('')
    if (!file.type.startsWith('audio/')) { setError('Choose an MP3, WAV, M4A, AAC or other supported audio file.'); return }
    if (file.size > MAX_AUDIO_BYTES) { setError('Audio file is larger than 50 MB.'); return }
    const url = URL.createObjectURL(file)
    objectUrls.current.add(url)
    let storagePath: string
    try { storagePath = await uploadStudioAsset(projectId, file) }
    catch (cause) { URL.revokeObjectURL(url); objectUrls.current.delete(url); setError(cause instanceof Error ? cause.message : 'Audio upload failed.'); return }
    const duration = await new Promise<number>(resolve => {
      const el = document.createElement('audio')
      el.onloadedmetadata = () => resolve(Number.isFinite(el.duration) ? el.duration : 0)
      el.onerror = () => resolve(0)
      el.src = url
    })
    if (!duration) { URL.revokeObjectURL(url); objectUrls.current.delete(url); setError('Could not read this audio file.'); return }
    setAudio(current => { if (current) { URL.revokeObjectURL(current.url); objectUrls.current.delete(current.url) }; return { id: makeId(), name: file.name, url, duration, trimStart: 0, trimEnd: duration, timelineStart: 0, fileSize: file.size, storagePath } })
    setNotice('Music track added. Adjust its volume in the Audio panel.')
  }

  const updateClip = (id: string, patch: Partial<Clip>) => setClips(items => {
    const current = items.find(item => item.id === id)
    if (!current) return items
    const updated = { ...current, ...patch, lane: 0 }
    return arrangeStudioClips(items.map(item => item.id === id ? updated : item))
  })
  const updateClipOnTimeline = (id: string, patch: Partial<Clip>) => setClips(items => {
    const current = items.find(item => item.id === id)
    if (!current) return items
    const updated = { ...current, ...patch, lane: 0 }
    return moveStudioClipWithoutOverlap(items.map(item => item.id === id ? updated : item), id, updated.timelineStart)
  })
  const addTextLayer = (kind: TextLayer['kind']) => {
    const presets = {
      heading: { text: 'Add a heading', fontSize: 42, bold: true, y: 18 },
      subheading: { text: 'Add a subheading', fontSize: 30, bold: true, y: 32 },
      body: { text: 'Add a little bit of body text', fontSize: 20, bold: false, y: 45 },
    }
    const preset = presets[kind]
    const layer: TextLayer = { id: makeId(), kind, text: preset.text, x: 10, y: preset.y, width: 80, fontSize: preset.fontSize, color: '#ffffff', effect: 'Simple', effectIntensity: 60, effectBlur: 8, effectDistance: 4, effectAngle: 45, effectColor: '#a855f7', effectSecondaryColor: '#22d3ee', bold: preset.bold, italic: false, underline: false, fontFamily: 'Default', align: 'center', rotation: 0, timelineStart: 0, timelineDuration: 5 }
    setTextLayers(items => [...items, layer])
    setSelectedTextId(layer.id)
    setEditingTextId(null)
    setActivePanel('text')
    setNotice('Text added. Edit it directly on the canvas.')
  }
  const updateTextLayer = (id: string, patch: Partial<TextLayer>) => setTextLayers(items => items.map(item => item.id === id ? { ...item, ...patch } : item))
  const duplicateTextLayer = (id: string) => {
    const layer = textLayers.find(item => item.id === id)
    if (!layer) return
    const copy: TextLayer = { ...layer, id: makeId(), x: Math.min(100 - layer.width, layer.x + 4), y: Math.min(96, layer.y + 4) }
    setTextLayers(items => [...items, copy])
    setSelectedTextId(copy.id)
    setEditingTextId(null)
    setNotice('Text duplicated.')
  }
  const beginTimelineDrag = (event: ReactPointerEvent<HTMLElement>, kind: TimelineDrag['kind'], id: string, mode: TimelineDrag['mode']) => {
    event.preventDefault()
    event.stopPropagation()
    event.currentTarget.setPointerCapture(event.pointerId)
    const clip = kind === 'clip' ? clips.find(item => item.id === id) : null
    if (clip?.isBlankScene) return
    const layer = kind === 'text' ? textLayers.find(item => item.id === id) : null
    const track = kind === 'audio' && audio?.id === id ? audio : null
    const element = kind === 'element' ? elements.find(item => item.id === id) : null
    if (clip) {
      timelineDrag.current = { id, kind, mode, pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, startLane: 0, startAt: clip.timelineStart, trimStart: clip.trimStart, trimEnd: clip.trimEnd, duration: clip.duration }
      if (mode === 'move') setTimelineDragPreview({ x: event.clientX, y: event.clientY, width: Math.max(48, Math.min(360, (clip.trimEnd - clip.trimStart) * timelinePixelsPerSecond)), label: clip.name, kind: clip.kind })
    }
    else if (layer) timelineDrag.current = { id, kind, mode, pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, startLane: 0, startAt: layer.timelineStart, trimStart: 0, trimEnd: layer.timelineDuration, duration: Math.max(MIN_TIMELINE_SECONDS, layer.timelineStart + layer.timelineDuration) }
    else if (track) timelineDrag.current = { id, kind, mode, pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, startLane: 0, startAt: track.timelineStart, trimStart: track.trimStart, trimEnd: track.trimEnd, duration: track.duration }
    else if (element) {
      timelineDrag.current = { id, kind, mode, pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, startLane: 0, startAt: element.timelineStart, trimStart: element.trimStart, trimEnd: element.trimEnd, duration: element.duration }
      if (mode === 'move') setTimelineDragPreview({ x: event.clientX, y: event.clientY, width: Math.max(48, Math.min(360, getElementTimelineDuration(element) * timelinePixelsPerSecond)), label: element.name, kind: element.kind })
    }
  }
  const moveTimelineDrag = (event: ReactPointerEvent<HTMLElement>) => {
    const drag = timelineDrag.current
    if (!drag || drag.pointerId !== event.pointerId) return
    const delta = (event.clientX - drag.startX) / timelinePixelsPerSecond
    if ((drag.kind === 'clip' || drag.kind === 'element') && drag.mode === 'move') setTimelineDragPreview(current => current ? { ...current, x: event.clientX, y: event.clientY } : current)
    if (drag.kind === 'text') {
      const layer = textLayers.find(item => item.id === drag.id)
      if (!layer) return
      if (drag.mode === 'move') updateTextLayer(drag.id, { timelineStart: Math.max(0, drag.startAt + delta) })
      else if (drag.mode === 'left') {
        const end = drag.startAt + drag.trimEnd
        const nextStart = Math.max(0, Math.min(end - 0.1, drag.startAt + delta))
        updateTextLayer(drag.id, { timelineStart: nextStart, timelineDuration: Math.max(0.1, end - nextStart) })
      } else updateTextLayer(drag.id, { timelineDuration: Math.max(0.1, drag.trimEnd + delta) })
    } else if (drag.kind === 'clip') {
      const clip = clips.find(item => item.id === drag.id)
      if (!clip) return
      if (drag.mode === 'move') {
        const elementRows = [...document.querySelectorAll<HTMLElement>('[data-element-track-row="true"]')]
        const overElementDrop = elementRows.some(row => { const rect = row.getBoundingClientRect(); return event.clientY >= rect.top && event.clientY <= rect.bottom })
        if (overElementDrop) return
        // Keep the source strip stationary while dragging; only the floating preview follows the pointer.
        // The actual timeline move is committed once on pointer-up.
        void delta
      }
      else if (drag.mode === 'left') {
        const nextStart = Math.max(0, Math.min(drag.trimEnd - 0.1, drag.trimStart + delta))
        // Keep neighbouring media strips stationary while trimming; compact the lane on release.
        setClips(items => items.map(item => item.id === drag.id
          ? { ...item, trimStart: nextStart, timelineStart: Math.max(0, drag.startAt + nextStart - drag.trimStart), lane: 0 }
          : item))
      } else {
        const nextEnd = Math.max(drag.trimStart + 0.1, drag.trimEnd + delta)
        setClips(items => items.map(item => {
          if (item.id !== drag.id) return item
          const boundedEnd = item.kind === 'image' ? nextEnd : Math.min(drag.duration, nextEnd)
          return { ...item, trimEnd: boundedEnd, duration: item.kind === 'image' ? Math.max(item.duration, boundedEnd) : item.duration, lane: 0 }
        }))
      }
    } else if (drag.kind === 'element') {
      const element = elements.find(item => item.id === drag.id)
      if (!element) return
      if (drag.mode === 'move') {
        // Do not move the original Element strip during pointer movement.
        // Its position is committed on pointer-up after resolving the drop target.
      }
      else if (drag.mode === 'left') setElements(items => items.map(item => {
        if (item.id !== drag.id) return item
        const rate = normalizeStudioVideoPlaybackRate(item.playbackRate)
        const sourceDelta = item.kind === 'video' ? delta * rate : delta
        const nextStart = Math.min(drag.trimEnd - 0.1, Math.max(0, drag.trimStart + sourceDelta))
        const timelineShift = item.kind === 'video' ? getStudioVideoTimelineDelta(nextStart - drag.trimStart, rate) : nextStart - drag.trimStart
        const nextDuration = item.kind === 'video' ? getStudioVideoTimelineDuration(nextStart, item.trimEnd, rate) : Math.max(0.1, item.trimEnd - nextStart)
        return { ...item, trimStart: nextStart, timelineStart: Math.max(0, drag.startAt + timelineShift), animationTracks: normalizeElementAnimationTracks(item.animationTracks, nextDuration) }
      }))
      else setElements(items => items.map(item => {
        if (item.id !== drag.id) return item
        const rate = normalizeStudioVideoPlaybackRate(item.playbackRate)
        const sourceDelta = item.kind === 'video' ? delta * rate : delta
        const requestedEnd = Math.max(item.trimStart + 0.1, drag.trimEnd + sourceDelta)
        const nextEnd = item.kind === 'image' ? requestedEnd : Math.min(item.duration, requestedEnd)
        const nextDuration = item.kind === 'video' ? getStudioVideoTimelineDuration(item.trimStart, nextEnd, rate) : Math.max(0.1, nextEnd - item.trimStart)
        return { ...item, trimEnd: nextEnd, duration: item.kind === 'image' ? Math.max(item.duration, nextEnd) : item.duration, animationTracks: normalizeElementAnimationTracks(item.animationTracks, nextDuration) }
      }))
    } else if (audio?.id === drag.id) {
      if (drag.mode === 'move') setAudio({ ...audio, timelineStart: Math.max(0, drag.startAt + delta) })
      else if (drag.mode === 'left') {
        const nextStart = Math.max(0, Math.min(drag.trimEnd - 0.1, drag.trimStart + delta))
        setAudio({ ...audio, trimStart: nextStart, timelineStart: Math.max(0, drag.startAt + nextStart - drag.trimStart) })
      } else setAudio({ ...audio, trimEnd: Math.max(drag.trimStart + 0.1, Math.min(drag.duration, drag.trimEnd + delta)) })
    }
  }
  const endTimelineDrag = (event: ReactPointerEvent<HTMLElement>) => {
    const drag = timelineDrag.current
    if (drag?.pointerId === event.pointerId) {
      if (drag.kind === 'element' && drag.mode === 'move') {
        const mediaRows = [...document.querySelectorAll<HTMLElement>('[data-media-track-row="true"]')]
        const overMediaRow = mediaRows.some(row => { const rect = row.getBoundingClientRect(); return event.clientY >= rect.top && event.clientY <= rect.bottom })
        const timelineRect = document.querySelector<HTMLElement>('[data-timeline-content="true"]')?.getBoundingClientRect()
        const element = elements.find(item => item.id === drag.id)
        if (overMediaRow && timelineRect && element && event.clientX >= timelineRect.left && event.clientX <= timelineRect.right) {
          const dropTime = Math.max(0, (event.clientX - timelineRect.left) / timelinePixelsPerSecond)
          const clip: Clip = { id: element.id, kind: element.kind, name: element.name, url: element.url, duration: element.duration, trimStart: element.trimStart, trimEnd: element.trimEnd, timelineStart: dropTime, lane: 0, fileSize: element.fileSize, storagePath: element.storagePath }
          setClips(items => arrangeStudioClips([...items, clip]))
          setElements(items => items.filter(item => item.id !== element.id))
          setSelectedElementId(null)
          setSelectedId(clip.id)
          setNotice('')
        } else if (element) {
          setElements(items => items.map(item => item.id === element.id ? { ...item, timelineStart: Math.max(0, drag.startAt + (event.clientX - drag.startX) / timelinePixelsPerSecond) } : item))
        }
      }
      if (drag.kind === 'clip' && drag.mode !== 'move') {
        // Close the temporary trim gap and keep the Media lane gap-free after release.
        setClips(items => arrangeStudioClips(items))
      }
      if (drag.kind === 'clip' && drag.mode === 'move') {
        const elementRows = [...document.querySelectorAll<HTMLElement>('[data-element-track-row="true"]')]
        const overElementRow = elementRows.some(row => { const rect = row.getBoundingClientRect(); return event.clientY >= rect.top && event.clientY <= rect.bottom })
        const timelineRect = document.querySelector<HTMLElement>('[data-timeline-content="true"]')?.getBoundingClientRect()
        const clip = clips.find(item => item.id === drag.id)
        if (overElementRow && timelineRect && clip && event.clientX >= timelineRect.left && event.clientX <= timelineRect.right) {
          const dropTime = Math.max(0, (event.clientX - timelineRect.left) / timelinePixelsPerSecond)
          const element: ElementLayer = { id: makeId(), kind: clip.kind, name: clip.name, url: clip.url, duration: clip.duration, trimStart: clip.trimStart, trimEnd: clip.trimEnd, timelineStart: dropTime, x: 25, y: 25, width: 50, height: 50, fileSize: clip.fileSize, storagePath: clip.storagePath }
          setElements(items => [...items, element]); setClips(items => arrangeStudioClips(items.filter(item => item.id !== clip.id))); setSelectedId(null); setSelectedElementId(element.id); setNotice('')
        } else if (clip) {
          const nextStart = Math.max(0, drag.startAt + (event.clientX - drag.startX) / timelinePixelsPerSecond)
          updateClipOnTimeline(drag.id, { timelineStart: nextStart, lane: 0 })
        }
      }
      timelineDrag.current = null
      setTimelineDragPreview(null)
    }
  }
  const removeTextLayer = (id: string) => {
    textDrafts.current.delete(id)
    setTextLayers(items => items.filter(item => item.id !== id))
    if (selectedTextId === id) setSelectedTextId(null)
    if (editingTextId === id) setEditingTextId(null)
  }
  const beginTextDrag = (event: ReactPointerEvent<HTMLElement>, layer: TextLayer, mode: TextDrag['mode']) => {
    event.preventDefault()
    event.stopPropagation()
    event.currentTarget.setPointerCapture(event.pointerId)
    const rect = canvasRef.current?.getBoundingClientRect()
    const centerX = rect ? rect.left + (layer.x + layer.width / 2) / 100 * rect.width : event.clientX
    const centerY = rect ? rect.top + (layer.y + 2) / 100 * rect.height : event.clientY
    const startAngle = Math.atan2(event.clientY - centerY, event.clientX - centerX)
    textDrag.current = { id: layer.id, pointerId: event.pointerId, mode, startX: event.clientX, startY: event.clientY, startAngle, originX: layer.x, originY: layer.y, originWidth: layer.width, originFontSize: layer.fontSize, originRotation: layer.rotation }
    setSelectedTextId(layer.id)
    setEditingTextId(null)
  }
  const moveTextPointer = (event: ReactPointerEvent<HTMLElement>) => {
    const drag = textDrag.current
    const rect = canvasRef.current?.getBoundingClientRect()
    if (!drag || drag.pointerId !== event.pointerId || !rect) return
    const dx = event.clientX - drag.startX
    const dy = event.clientY - drag.startY
    if (drag.mode === 'move') {
      const layer = textLayers.find(item => item.id === drag.id)
      if (!layer) return
      const textNode = Array.from(canvasRef.current?.querySelectorAll<HTMLElement>('[data-text-layer-id]') || [])
        .find(node => node.dataset.textLayerId === drag.id)
      const boxWidth = drag.originWidth
      const boxHeight = Math.max(2, textNode ? textNode.offsetHeight / rect.height * 100 : drag.originFontSize * canvasScale * 1.25 / rect.height * 100)
      const radians = (layer.rotation || 0) * Math.PI / 180
      const rotatedWidth = Math.abs(Math.cos(radians)) * boxWidth + Math.abs(Math.sin(radians)) * boxHeight
      const rotatedHeight = Math.abs(Math.sin(radians)) * boxWidth + Math.abs(Math.cos(radians)) * boxHeight
      const rawCenterX = drag.originX + boxWidth / 2 + dx / rect.width * 100
      const rawCenterY = drag.originY + boxHeight / 2 + dy / rect.height * 100
      const clampCenter = (value: number, size: number) => size >= 100 ? 50 : Math.min(100 - size / 2, Math.max(size / 2, value))
      const centerX = clampCenter(rawCenterX, rotatedWidth)
      const centerY = clampCenter(rawCenterY, rotatedHeight)
      updateTextLayer(drag.id, { x: centerX - boxWidth / 2, y: centerY - boxHeight / 2 })
    }
    else if (drag.mode === 'resize') updateTextLayer(drag.id, { width: Math.min(100, Math.max(12, drag.originWidth + dx / rect.width * 100)), fontSize: Math.min(160, Math.max(10, drag.originFontSize + dy * 0.35)) })
    else {
      const centerX = rect.left + (drag.originX + drag.originWidth / 2) / 100 * rect.width
      const centerY = rect.top + (drag.originY + 2) / 100 * rect.height
      const angle = Math.atan2(event.clientY - centerY, event.clientX - centerX)
      const delta = (angle - drag.startAngle) * 180 / Math.PI
      updateTextLayer(drag.id, { rotation: ((drag.originRotation + delta + 360) % 360) })
    }
  }
  const endTextPointer = (event: ReactPointerEvent<HTMLElement>) => {
    if (textDrag.current?.pointerId === event.pointerId) textDrag.current = null
  }
  const beginElementDrag = (event: ReactPointerEvent<HTMLElement>, element: ElementLayer, mode: ElementDrag['mode']) => {
    event.preventDefault()
    event.stopPropagation()
    event.currentTarget.setPointerCapture(event.pointerId)
    elementDrag.current = { id: element.id, pointerId: event.pointerId, mode, startX: event.clientX, startY: event.clientY, x: element.x, y: element.y, width: element.width, height: element.height, cropLeft: element.cropLeft || 0, cropRight: element.cropRight || 0, cropTop: element.cropTop || 0, cropBottom: element.cropBottom || 0 }
    setSelectedElementId(element.id)
    setSelectedTextId(null)
    setSelectedId(null)
  }
  const moveElementPointer = (event: ReactPointerEvent<HTMLElement>) => {
    const drag = elementDrag.current
    const rect = canvasRef.current?.getBoundingClientRect()
    if (!drag || drag.pointerId !== event.pointerId || !rect) return
    const dx = (event.clientX - drag.startX) / rect.width * 100
    const dy = (event.clientY - drag.startY) / rect.height * 100
    let snappedMove: { x: number; y: number } | null = null
    if (drag.mode === 'move') {
      const rawX = Math.min(500, Math.max(-500, drag.x + dx))
      const rawY = Math.min(500, Math.max(-500, drag.y + dy))
      const peers = elements.filter(other => other.id !== drag.id)
      const xTargets = [
        { value: 0, guide: 0 }, { value: 50 - drag.width / 2, guide: 50 }, { value: 100 - drag.width, guide: 100 },
        ...peers.flatMap(other => [
          { value: other.x, guide: other.x },
          { value: other.x + other.width / 2 - drag.width / 2, guide: other.x + other.width / 2 },
          { value: other.x + other.width - drag.width, guide: other.x + other.width },
        ]),
      ]
      const yTargets = [
        { value: 0, guide: 0 }, { value: 50 - drag.height / 2, guide: 50 }, { value: 100 - drag.height, guide: 100 },
        ...peers.flatMap(other => [
          { value: other.y, guide: other.y },
          { value: other.y + other.height / 2 - drag.height / 2, guide: other.y + other.height / 2 },
          { value: other.y + other.height - drag.height, guide: other.y + other.height },
        ]),
      ]
      const nearestX = xTargets.reduce((best, target) => Math.abs(target.value - rawX) < Math.abs(best.value - rawX) ? target : best)
      const nearestY = yTargets.reduce((best, target) => Math.abs(target.value - rawY) < Math.abs(best.value - rawY) ? target : best)
      const snapX = Math.abs(nearestX.value - rawX) <= 0.9
      const snapY = Math.abs(nearestY.value - rawY) <= 0.9
      setElementGuides({ vertical: snapX ? nearestX.guide : null, horizontal: snapY ? nearestY.guide : null })
      snappedMove = { x: snapX ? nearestX.value : rawX, y: snapY ? nearestY.value : rawY }
    } else {
      setElementGuides({ vertical: null, horizontal: null })
    }
    setElements(items => items.map(item => {
      if (item.id !== drag.id) return item
      if (drag.mode === 'move') return { ...item, x: snappedMove?.x ?? drag.x, y: snappedMove?.y ?? drag.y }
      if (drag.mode === 'resize') return { ...item, width: Math.min(600, Math.max(5, drag.width + dx)), height: Math.min(600, Math.max(5, drag.height + dy)) }
      if (drag.mode === 'resize-nw') {
        const x = Math.min(drag.x + drag.width - 5, Math.max(-500, drag.x + dx))
        const y = Math.min(drag.y + drag.height - 5, Math.max(-500, drag.y + dy))
        return { ...item, x, y, width: drag.x + drag.width - x, height: drag.y + drag.height - y }
      }
      if (drag.mode === 'resize-ne') {
        const y = Math.min(drag.y + drag.height - 5, Math.max(-500, drag.y + dy))
        return { ...item, y, width: Math.min(600, Math.max(5, drag.width + dx)), height: drag.y + drag.height - y }
      }
      if (drag.mode === 'resize-sw') {
        const x = Math.min(drag.x + drag.width - 5, Math.max(-500, drag.x + dx))
        return { ...item, x, width: drag.x + drag.width - x, height: Math.min(600, Math.max(5, drag.height + dy)) }
      }
      const cropDeltaX = dx / Math.max(5, drag.width)
      const cropDeltaY = dy / Math.max(5, drag.height)
      if (drag.mode === 'crop-left') return { ...item, cropLeft: Math.min(0.95 - drag.cropRight, Math.max(0, drag.cropLeft + cropDeltaX)) }
      if (drag.mode === 'crop-right') return { ...item, cropRight: Math.min(0.95 - drag.cropLeft, Math.max(0, drag.cropRight - cropDeltaX)) }
      if (drag.mode === 'crop-top') return { ...item, cropTop: Math.min(0.95 - drag.cropBottom, Math.max(0, drag.cropTop + cropDeltaY)) }
      return { ...item, cropBottom: Math.min(0.95 - drag.cropTop, Math.max(0, drag.cropBottom - cropDeltaY)) }
    }))
  }
  const endElementPointer = (event: ReactPointerEvent<HTMLElement>) => {
    if (elementDrag.current?.pointerId === event.pointerId) {
      elementDrag.current = null
      setElementGuides({ vertical: null, horizontal: null })
    }
  }
  const beginMainSceneHandleDrag = (event: ReactPointerEvent<HTMLElement>, clip: Clip, mode: ElementDrag['mode']) => {
    event.preventDefault()
    event.stopPropagation()
    const canvas = canvasRef.current
    if (!canvas || clip.isBlankScene) return
    try { canvas.setPointerCapture(event.pointerId) } catch { /* Pointer capture can be unavailable in embedded previews. */ }
    mainScenePendingDrag.current = { clip, pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, mode }
    if (playing) {
      if (playbackFrame.current !== null) cancelAnimationFrame(playbackFrame.current)
      playbackFrame.current = null
      previewRef.current?.pause()
      audioRef.current?.pause()
      setPlaying(false)
    }
    setSelectedId(clip.id)
    setSelectedElementId(null)
    setSelectedElementAnimationTrackId(null)
    setSelectedTextId(null)
  }
  const moveMainSceneHandleDrag = (event: ReactPointerEvent<HTMLElement>) => {
    const pending = mainScenePendingDrag.current
    if (!pending || pending.pointerId !== event.pointerId) {
      if (mainSceneConvertedPointerId.current === event.pointerId) moveElementPointer(event)
      return
    }
    if (Math.hypot(event.clientX - pending.startX, event.clientY - pending.startY) < 2) return
    mainScenePendingDrag.current = null
    const element = createStudioMainSceneElement(pending.clip, makeId()) as ElementLayer
    const blankScene = createStudioBlankMainSceneClip(pending.clip, makeId(), BLANK_SCENE_PREVIEW_URL) as Clip
    elementDrag.current = {
      id: element.id,
      pointerId: event.pointerId,
      mode: pending.mode,
      startX: pending.startX,
      startY: pending.startY,
      x: element.x,
      y: element.y,
      width: element.width,
      height: element.height,
      cropLeft: 0,
      cropRight: 0,
      cropTop: 0,
      cropBottom: 0,
    }
    mainSceneConvertedPointerId.current = event.pointerId
    setClips(items => arrangeStudioClips(items.map(item => item.id === pending.clip.id ? blankScene : item)))
    setElements(items => [...items, element])
    setSelectedId(null)
    setSelectedElementId(element.id)
    setSelectedElementAnimationTrackId(null)
    setSelectedTextId(null)
    setPreviewElementAnimationTrack(null)
    setIsElementAnimationPreviewing(false)
    setElementAnimationPreviewTime(0)
    setEditingTextId(null)
    setNotice('Main scene converted to an element. The blank checkerboard scene is now behind it.')
    moveElementPointer(event)
  }
  const finishMainSceneHandleDrag = (event: ReactPointerEvent<HTMLElement>) => {
    if (mainScenePendingDrag.current?.pointerId === event.pointerId) mainScenePendingDrag.current = null
    if (mainSceneConvertedPointerId.current === event.pointerId) {
      mainSceneConvertedPointerId.current = null
      endElementPointer(event)
    }
  }
  const updateElementColorReplacement = (id: string, source: string, target: string) => setElements(items => items.map(item => {
    if (item.id !== id) return item
    const current = item.colorReplacements || []
    const next = current.filter(replacement => replacement.source.toLowerCase() !== source.toLowerCase())
    next.push({ source, target })
    return { ...item, color: undefined, colorStrength: 0.72, colorReplacements: next }
  }))
  const removeElement = (id: string) => {
    setElements(items => items.filter(item => item.id !== id))
    if (selectedElementId === id) {
      setSelectedElementId(null)
      setSelectedElementAnimationTrackId(null)
      setPreviewElementAnimationTrack(null)
      setIsElementAnimationPreviewing(false)
      setElementAnimationPreviewTime(0)
      setElementGuides({ vertical: null, horizontal: null })
      elementDrag.current = null
    }
    setNotice('Element deleted.')
  }
  const duplicateElement = (id: string) => {
    const layer = elements.find(item => item.id === id)
    if (!layer) return

    const copy: ElementLayer = {
      ...layer,
      id: makeId(),
      x: Math.min(100 - layer.width, layer.x + 3),
      y: Math.min(100 - layer.height, layer.y + 3),
      adjustments: layer.adjustments ? { ...layer.adjustments } : undefined,
      colorReplacements: layer.colorReplacements?.map(replacement => ({ ...replacement })),
      animation: layer.animation ? { ...layer.animation } : undefined,
      animationTracks: layer.animationTracks?.map(track => ({ ...track, id: makeId() })),
    }

    // The duplicated layer shares the same source asset; deleting one copy
    // must not revoke the media URL still used by the other copy.
    setElements(items => [...items, copy])
    setSelectedElementId(copy.id)
    setSelectedElementAnimationTrackId(null)
    setSelectedTextId(null)
    setSelectedId(null)
    setPreviewElementAnimationTrack(null)
    setIsElementAnimationPreviewing(false)
    setElementAnimationPreviewTime(0)
    setEditingTextId(null)
    setElementGuides({ vertical: null, horizontal: null })
    setNotice('Element duplicated. The copy is selected.')
  }
  const removeClip = (id: string) => {
    const target = clips.find(item => item.id === id)
    if (!target) return
    if (!target.isBlankScene) {
      URL.revokeObjectURL(target.url)
      objectUrls.current.delete(target.url)
    }
    const next = clips.filter(item => item.id !== id)
    setClips(arrangeStudioClips(next))
    if (selectedId === id) setSelectedId(next[0]?.id || null)
  }
  const moveClip = (id: string, direction: number) => setClips(items => {
    const index = items.findIndex(item => item.id === id)
    const target = index + direction
    if (index < 0 || target < 0 || target >= items.length) return items
    const next = [...items]
    ;[next[index], next[target]] = [next[target], next[index]]
    return arrangeStudioClips(next)
  })
  const togglePlayback = () => {
    if (playing) {
      if (playbackFrame.current !== null) cancelAnimationFrame(playbackFrame.current)
      playbackFrame.current = null
      previewRef.current?.pause()
      audioRef.current?.pause()
      setPlaying(false)
      return
    }
    if (!clips.length || projectEnd <= 0) { setNotice('Add a video or photo to the timeline before playing.'); return }
    const startAt = studioPlaybackStartTime(playhead, projectEnd)
    setPlayhead(startAt)
    lastPlaybackTime.current = startAt
    // Keep the wall-clock origin at the actual start instant. startAt is added
    // exactly once by studioPlaybackTimeFromElapsedMs() inside tick().
    playbackStartedAt.current = performance.now()
    setPlaying(true)
    setError('')
    const tick = (now: number) => {
      const elapsedMs = Math.max(0, now - playbackStartedAt.current)
      let time = Math.min(projectEnd, keepStudioTimeMonotonic(studioPlaybackTimeFromElapsedMs(startAt, elapsedMs), lastPlaybackTime.current))
      let active = [...clips].filter(item => time >= item.timelineStart && time < item.timelineStart + item.trimEnd - item.trimStart).sort((a, b) => a.timelineStart - b.timelineStart).at(-1)
      const video = previewRef.current
      let videoPlaybackReady = active?.kind !== 'video'
      if (active?.kind === 'video') {
        // React may still be replacing the preview element after a clip transition.
        // Never read the previous clip's currentTime as if it belonged to this clip.
        const previewMatchesActiveClip = !!video && video.dataset.previewClipId === active.id
        if (previewMatchesActiveClip) {
          video.volume = muted ? 0 : volume / 100
          video.muted = muted
          // The media element is the playback clock. The preview effect alone owns play().
          const activeClipEnd = active.timelineStart + active.trimEnd - active.trimStart
          const hasFutureFrame = video.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA && !video.paused && !video.seeking && !previewIsSeeking.current
          const reachedTrimBoundary = video.currentTime >= active.trimEnd - STUDIO_FRAME_DURATION_SECONDS / 2
          if (video.ended || (hasFutureFrame && reachedTrimBoundary)) {
            // Cross a trim boundary only after the media has ended or is still advancing.
            // A stalled decoder must never cause the project clock to skip to the next clip.
            time = Math.min(activeClipEnd, projectEnd)
            videoPlaybackReady = true
            playbackStartedAt.current = now - Math.max(0, time - startAt) * 1000
          } else if (hasFutureFrame) {
            time = Math.min(activeClipEnd, projectEnd, keepStudioTimeMonotonic(quantizeStudioTime(active.timelineStart + Math.max(0, video.currentTime - active.trimStart)), lastPlaybackTime.current))
            videoPlaybackReady = true
            playbackStartedAt.current = now - Math.max(0, time - startAt) * 1000
          } else {
            videoPlaybackReady = false
            playbackStartedAt.current = now - Math.max(0, lastPlaybackTime.current - startAt) * 1000
          }
        } else {
          videoPlaybackReady = false
          if (video && !video.paused) video.pause()
          playbackStartedAt.current = now - Math.max(0, lastPlaybackTime.current - startAt) * 1000
        }
        active = [...clips].filter(item => time >= item.timelineStart && time < item.timelineStart + item.trimEnd - item.trimStart).sort((a, b) => a.timelineStart - b.timelineStart).at(-1)
      } else if (video && !video.paused) {
        video.pause()
      }

      // Stop on the final visible frame instead of advancing to the exclusive project end.
      // This keeps the preview on the last clip rather than displaying a false Timeline gap.
      const reachedProjectEnd = time >= projectEnd
      if (reachedProjectEnd) {
        time = lastStudioFrameBeforeEnd(projectEnd)
        active = [...clips].filter(item => time >= item.timelineStart && time < item.timelineStart + item.trimEnd - item.trimStart).sort((a, b) => a.timelineStart - b.timelineStart).at(-1)
      }

      if (time !== lastPlaybackTime.current) {
        lastPlaybackTime.current = time
        setPlayhead(time)
      }
      if (audioRef.current && audio) {
        const elapsed = time - audio.timelineStart
        const audioActive = elapsed >= 0 && elapsed < audio.trimEnd - audio.trimStart
        const audioMayAdvance = canAdvanceStudioAudio(active?.kind === 'video', videoPlaybackReady && !!video && video.dataset.previewClipId === active?.id && !video.paused && !video.seeking)
        if (audioActive && audioMayAdvance) {
          const target = quantizeStudioTime(audio.trimStart + elapsed)
          // Seek once after a pause/buffer/clip hand-off. During normal playback let
          // the audio element run on its own clock instead of resetting it every RAF.
          if (audioNeedsSync.current || Math.abs(audioRef.current.currentTime - target) > 0.35) {
            audioRef.current.currentTime = target
            audioNeedsSync.current = false
          }
          audioRef.current.volume = audioVolume / 100
          if (audioRef.current.paused) void audioRef.current.play().catch(() => setNotice('Browser blocked background audio preview.'))
        } else {
          // Hold music at the frozen project playhead during video buffering; do not
          // seek and restart it again in this same animation-frame tick.
          if (!audioRef.current.paused) audioRef.current.pause()
          audioNeedsSync.current = true
        }
      }
      if (reachedProjectEnd) {
        // Loop the complete Studio composition without dropping the playing state.
        // Invalidate the previous clip sync so the first video is decoded again at its trim-in.
        previewVideoElements.current.forEach(candidate => { if (!candidate.paused) candidate.pause() })
        const firstClip = [...clips].sort((a, b) => a.timelineStart - b.timelineStart)[0]
        const firstVideo = firstClip?.kind === 'video' ? previewVideoElements.current.get(firstClip.id) : null
        if (firstVideo) {
          try { firstVideo.currentTime = firstClip.trimStart } catch { /* the preview effect will retry after metadata */ }
        }
        previewSyncToken.current += 1
        previewIsSeeking.current = false
        previewClipId.current = null
        if (previewRef.current && !previewRef.current.paused) previewRef.current.pause()
        if (audioRef.current && !audioRef.current.paused) audioRef.current.pause()
        audioNeedsSync.current = true
        lastPlaybackTime.current = 0
        playbackStartedAt.current = now
        setPlayhead(0)
        playbackFrame.current = requestAnimationFrame(tick)
        return
      }
      playbackFrame.current = requestAnimationFrame(tick)
    }
    playbackFrame.current = requestAnimationFrame(tick)
  }
  const seekTimeline = (event: ReactPointerEvent<HTMLElement>) => {
    if (playing) {
      if (playbackFrame.current !== null) cancelAnimationFrame(playbackFrame.current)
      playbackFrame.current = null
      previewRef.current?.pause()
      audioRef.current?.pause()
      setPlaying(false)
    }
    const rect = event.currentTarget.getBoundingClientRect()
    const localX = Math.max(0, Math.min(timelineWidth, event.clientX - rect.left))
    setPlayhead(localX / timelinePixelsPerSecond)
  }
  useEffect(() => { if (audioRef.current) audioRef.current.volume = audioVolume / 100 }, [audioVolume, audio?.url])

  useEffect(() => {
    if (!isAnimationPreviewing) return
    let frame = 0
    const tick = (now: number) => {
      const elapsed = Math.max(0, now - animationPreviewStart.current)
      const duration = previewDurationMs
      const nextPreviewTime = elapsed >= duration ? duration : studioFrameTimeFromElapsedMs(elapsed) * 1000
      if (nextPreviewTime !== lastAnimationPreviewTime.current) {
        lastAnimationPreviewTime.current = nextPreviewTime
        setAnimationPreviewTime(nextPreviewTime)
        // Keep the project playhead fixed: only the selected text layer uses this preview clock.
        // The underlying video and audio remain paused on their current frame.
      }
      if (elapsed >= duration) {
        setIsAnimationPreviewing(false)
        return
      }
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [isAnimationPreviewing, selectedAnimation, selectedText?.animation?.durationMs, selectedText?.animation?.delayMs, selectedText?.animation?.speed, selectedText?.animation?.repeatCount, animationPreviewStartSeconds])

  useEffect(() => { setIsAnimationPreviewing(false); setAnimationPreviewTime(0) }, [selectedTextId])

  useEffect(() => {
    if (elementAnimationPreviewRequest.current !== null) {
      cancelAnimationFrame(elementAnimationPreviewRequest.current)
      elementAnimationPreviewRequest.current = null
    }
    setIsElementAnimationPreviewing(false)
    setElementAnimationPreviewTime(0)
  }, [selectedElementId])

  useEffect(() => () => {
    if (elementAnimationPreviewRequest.current !== null) {
      cancelAnimationFrame(elementAnimationPreviewRequest.current)
    }
    oldTvPreviewRendererRef.current?.dispose()
    oldTvPreviewRendererRef.current = null
    ripplePreviewRendererRef.current?.dispose()
    ripplePreviewRendererRef.current = null
    ripplePreviewRendererRef.current?.dispose()
    ripplePreviewRendererRef.current = null
  }, [])

  useEffect(() => {
    if (!isElementAnimationPreviewing || !selectedElement) return
    const hasTemporaryPreview = Boolean(previewElementAnimationTrack && selectedElementId === selectedElement.id)
    const hasTimelineTracks = hasTemporaryPreview || Boolean(selectedElement.animationTracks?.length)
    const hasLegacyAnimation = [STUDIO_ELEMENT_ZOOM.id, STUDIO_ELEMENT_WHIP.id, STUDIO_ELEMENT_OLD_TV.id, STUDIO_ELEMENT_PHONK_IMPACT.id, STUDIO_ELEMENT_RIPPLE.id, ...MOTION_IDS].includes(selectedElement.animation?.animationId || '')
    if (!hasTimelineTracks && !hasLegacyAnimation) return
    let frame = 0
    const previewDuration = hasTemporaryPreview
      ? Math.max(100, previewElementAnimationTrack!.durationSeconds * 1000)
      : hasTimelineTracks
        ? Math.max(100, ...selectedElement.animationTracks!.map(track => (track.startSeconds + track.durationSeconds) * 1000))
        : getStudioElementPreviewDurationMs(selectedElement.animation, getElementTimelineDuration(selectedElement))
    const tick = (now: number) => {
      const elapsed = Math.max(0, now - elementAnimationPreviewStart.current)
      const nextTime = elapsed >= previewDuration ? previewDuration : studioFrameTimeFromElapsedMs(elapsed) * 1000
      setElementAnimationPreviewTime(nextTime)
      if (elapsed >= previewDuration) {
        // Demo preview ends without changing the user's project playhead.
        setIsElementAnimationPreviewing(false)
        return
      }
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [isElementAnimationPreviewing, previewElementAnimationTrack, selectedElementId, selectedElement?.id, selectedElement?.timelineStart, selectedElement?.trimStart, selectedElement?.trimEnd, selectedElement?.animationTracks, selectedElement?.animation?.animationId, selectedElement?.animation?.durationMs, selectedElement?.animation?.delayMs, selectedElement?.animation?.speed, selectedElement?.animation?.repeatCount])

  // Whip Slide preview uses the same deterministic sampler and canvas renderer as export.
  // The source image/video remains mounted and decoded underneath this canvas.
  useEffect(() => {
    const whipElements = elements.filter(item => item.animation?.animationId === STUDIO_ELEMENT_WHIP.id || item.animationTracks?.some(track => track.animationId === STUDIO_ELEMENT_WHIP.id) || (isElementAnimationPreviewing && selectedElementId === item.id && previewElementAnimationTrack?.animationId === STUDIO_ELEMENT_WHIP.id))
    if (!whipElements.length) return
    let frame = 0
    const redraw = () => {
      for (const element of whipElements) {
        const canvas = Array.from(document.querySelectorAll<HTMLCanvasElement>('canvas[data-element-whip-canvas]'))
          .find(node => node.dataset.elementWhipCanvas === element.id)
        if (!canvas) continue
        const previewOnly = isElementAnimationPreviewing && selectedElementId === element.id
        // In the idle editor, keep the original source image visible. The
        // special canvas is needed only for an explicit demo or real playback.
        if (!previewOnly && !playing) {
          canvas.style.display = 'none'
          continue
        }
        const timelineTime = previewOnly
          ? element.timelineStart + elementAnimationPreviewTime / 1000
          : playhead
        const sample = getElementWhipSample(element, timelineTime, previewOnly)
        if (!shouldUseWhipSlideCanvas(sample)) {
          canvas.style.display = 'none'
          continue
        }
        const wrapper = canvas.parentElement
        const source = wrapper?.querySelector('img, video') as HTMLImageElement | HTMLVideoElement | null
        if (!source) {
          canvas.style.display = 'none'
          setWhipCanvasReadyIds(current => {
            if (!current.has(element.id)) return current
            const next = new Set(current)
            next.delete(element.id)
            return next
          })
          continue
        }
        const sourceWidth = source instanceof HTMLImageElement ? source.naturalWidth : source.videoWidth
        const sourceHeight = source instanceof HTMLImageElement ? source.naturalHeight : source.videoHeight
        const sourceReady = source instanceof HTMLImageElement
          ? source.complete && source.naturalWidth > 0
          : source.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && source.videoWidth > 0
        if (!sourceReady || !sourceWidth || !sourceHeight) {
          canvas.style.display = 'none'
          setWhipCanvasReadyIds(current => {
            if (!current.has(element.id)) return current
            const next = new Set(current)
            next.delete(element.id)
            return next
          })
          continue
        }
        // The canvas stays display:none until a frame succeeds. Measure its
        // visible parent viewport, never the hidden canvas (whose rect is 0x0).
        const viewport = canvas.parentElement
        const viewportBounds = viewport?.getBoundingClientRect()
        const layerBounds = canvas.closest('[data-element-layer-id]')?.getBoundingClientRect()
        const previewSize = getWhipSlidePreviewPixelSize(
          viewportBounds?.width || viewport?.clientWidth || layerBounds?.width || 0,
          viewportBounds?.height || viewport?.clientHeight || layerBounds?.height || 0,
          window.devicePixelRatio || 1,
        )
        if (!previewSize) {
          canvas.style.display = 'none'
          setWhipCanvasReadyIds(current => {
            if (!current.has(element.id)) return current
            const next = new Set(current)
            next.delete(element.id)
            return next
          })
          continue
        }
        const { ratio, width, height } = previewSize
        if (canvas.width !== width) canvas.width = width
        if (canvas.height !== height) canvas.height = height
        const context = canvas.getContext('2d')
        if (!context) {
          canvas.style.display = 'none'
          setWhipCanvasReadyIds(current => {
            if (!current.has(element.id)) return current
            const next = new Set(current)
            next.delete(element.id)
            return next
          })
          continue
        }
        context.setTransform(1, 0, 0, 1, 0, 0)
        context.clearRect(0, 0, width, height)
        const { left, right, top, bottom } = getElementCropInsets(element)
        const crop = getElementSourceCrop(sourceWidth, sourceHeight, element)
        let scratchPair = whipPreviewScratchCanvases.current.get(element.id)
        if (!scratchPair) {
          scratchPair = [document.createElement('canvas'), document.createElement('canvas')]
          whipPreviewScratchCanvases.current.set(element.id, scratchPair)
        }
        const createScratch = (scratchWidth: number, scratchHeight: number, slot: 0 | 1) => {
          const surface = scratchPair![slot]
          if (surface.width !== scratchWidth) surface.width = scratchWidth
          if (surface.height !== scratchHeight) surface.height = scratchHeight
          const scratchContext = surface.getContext('2d')
          if (!scratchContext) throw new Error('Could not create Whip Slide preview scratch canvas.')
          return { surface, ctx: scratchContext }
        }
        try {
          drawWhipSlide({
            ctx: context,
            source,
            sourceWidth,
            sourceHeight,
            element: {
              x: 0, y: 0, width, height, crop,
              flipX: element.flipX === true,
              flipY: element.flipY === true,
              cornerRadius: Math.max(0, Number(element.cornerRadius) || 0) * ratio,
              opacity: 1,
            },
            canvas: { width, height },
            sample,
            createScratch,
            pixelRatio: 1,
            filter: getElementAdjustmentFilter(element.adjustments),
            tint: element.kind === 'video' && element.color ? { color: element.color, strength: Math.min(1, Math.max(0, element.colorStrength ?? 0.72)) } : undefined,
          })
          canvas.style.display = 'block'
          setWhipCanvasReadyIds(current => current.has(element.id) ? current : new Set(current).add(element.id))
        } catch {
          context.clearRect(0, 0, width, height)
          canvas.style.display = 'none'
          setWhipCanvasReadyIds(current => {
            if (!current.has(element.id)) return current
            const next = new Set(current)
            next.delete(element.id)
            return next
          })
        }
      }
    }
    frame = window.requestAnimationFrame(redraw)
    return () => window.cancelAnimationFrame(frame)
  }, [elements, playhead, isElementAnimationPreviewing, previewElementAnimationTrack, elementAnimationPreviewTime, selectedElementId, playing])

  // Old TV uses the measured WebGL2 renderer for both the private demo clock
  // and normal project playback. It never changes the project's playhead.
  useEffect(() => {
    const oldTvElements = elements.filter(item => item.animation?.animationId === STUDIO_ELEMENT_OLD_TV.id || item.animationTracks?.some(track => track.animationId === STUDIO_ELEMENT_OLD_TV.id) || (isElementAnimationPreviewing && selectedElementId === item.id && previewElementAnimationTrack?.animationId === STUDIO_ELEMENT_OLD_TV.id))
    if (!oldTvElements.length) return
    let frame = 0
    const redraw = () => {
      for (const element of oldTvElements) {
        const canvas = Array.from(document.querySelectorAll<HTMLCanvasElement>('canvas[data-element-old-tv-canvas]'))
          .find(node => node.dataset.elementOldTvCanvas === element.id)
        if (!canvas) continue
        const previewOnly = isElementAnimationPreviewing && selectedElementId === element.id
        if (!previewOnly && !playing) {
          canvas.style.display = 'none'
          setOldTvCanvasReadyIds(current => {
            if (!current.has(element.id)) return current
            const next = new Set(current)
            next.delete(element.id)
            return next
          })
          continue
        }
        const timelineTime = previewOnly ? element.timelineStart + elementAnimationPreviewTime / 1000 : playhead
        const sample = getElementOldTvSample(element, timelineTime)
        if (!shouldUseOldTvCanvas(sample)) {
          canvas.style.display = 'none'
          setOldTvCanvasReadyIds(current => {
            if (!current.has(element.id)) return current
            const next = new Set(current)
            next.delete(element.id)
            return next
          })
          continue
        }
        const viewport = canvas.parentElement
        const source = viewport?.querySelector('img, video') as HTMLImageElement | HTMLVideoElement | null
        if (!source) {
          canvas.style.display = 'none'
          setOldTvCanvasReadyIds(current => {
            if (!current.has(element.id)) return current
            const next = new Set(current)
            next.delete(element.id)
            return next
          })
          continue
        }
        const sourceWidth = source instanceof HTMLImageElement ? source.naturalWidth : source.videoWidth
        const sourceHeight = source instanceof HTMLImageElement ? source.naturalHeight : source.videoHeight
        const sourceReady = source instanceof HTMLImageElement
          ? source.complete && source.naturalWidth > 0
          : source.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && source.videoWidth > 0
        if (!sourceReady || !sourceWidth || !sourceHeight) {
          canvas.style.display = 'none'
          setOldTvCanvasReadyIds(current => {
            if (!current.has(element.id)) return current
            const next = new Set(current)
            next.delete(element.id)
            return next
          })
          continue
        }

        // Like Whip Slide, measure the visible parent: the overlay canvas is
        // display:none until its first successful frame and would report 0x0.
        // Use untransformed layout dimensions; the bounding rect includes rotation.
        const layoutWidth = viewport?.clientWidth || 0
        const layoutHeight = viewport?.clientHeight || 0
        const previewSize = getWhipSlidePreviewPixelSize(layoutWidth, layoutHeight, window.devicePixelRatio || 1)
        if (!previewSize) {
          canvas.style.display = 'none'
          continue
        }
        const { ratio, width, height } = previewSize
        if (canvas.width !== width) canvas.width = width
        if (canvas.height !== height) canvas.height = height
        const context = canvas.getContext('2d')
        if (!context) {
          canvas.style.display = 'none'
          continue
        }
        context.setTransform(1, 0, 0, 1, 0, 0)
        context.clearRect(0, 0, width, height)

        const { left, right, top, bottom } = getElementCropInsets(element)
        const crop = getElementSourceCrop(sourceWidth, sourceHeight, element)
        const previewScale = layoutWidth / Math.max(1, exportWidth)
        const exportWidthForElement = (element.width * (1 - left - right) / 100) * exportWidth
        const exportHeightForElement = (element.height * (1 - top - bottom) / 100) * exportHeight
        const cornerRadius = Math.min(
          Math.max(0, Number(element.cornerRadius) || 0),
          Math.min(exportWidthForElement, exportHeightForElement) / 2,
        ) * previewScale * ratio

        try {
          const renderer = oldTvPreviewRendererRef.current ??= new OldTvRenderer()
          const status = renderer.render({
            ctx: context,
            source,
            sourceWidth,
            sourceHeight,
            element: {
              x: 0, y: 0, width, height,
              flipX: element.flipX === true,
              flipY: element.flipY === true,
              cornerRadius,
              opacity: 1,
              crop,
            },
            canvas: { width, height },
            sample: sample!,
            pixelRatio: 1,
            fit: 'contain',
            filter: getElementAdjustmentFilter(element.adjustments),
            tint: element.kind === 'video' && element.color
              ? { color: element.color, strength: Math.min(1, Math.max(0, element.colorStrength ?? 0.72)) }
              : undefined,
          })
          if (status === "unavailable") throw new Error("WebGL2 is not available in this browser.")
          setOldTvPreviewError(null)
          canvas.style.display = "block"
          setOldTvCanvasReadyIds(current => current.has(element.id) ? current : new Set(current).add(element.id))
        } catch (cause) {
          console.error("Old TV preview failed", cause)
          setOldTvPreviewError(cause instanceof Error ? cause.message : "Unknown rendering error")
          context.clearRect(0, 0, width, height)
          canvas.style.display = 'none'
          setOldTvCanvasReadyIds(current => {
            if (!current.has(element.id)) return current
            const next = new Set(current)
            next.delete(element.id)
            return next
          })
        }
      }
    }
    frame = window.requestAnimationFrame(redraw)
    return () => window.cancelAnimationFrame(frame)
  }, [elements, playhead, isElementAnimationPreviewing, previewElementAnimationTrack, elementAnimationPreviewTime, selectedElementId, playing])

  // Ripple uses the same WebGL2 renderer in the isolated demo preview and
  // normal project playback. The project playhead is only read during playback.
  useEffect(() => {
    const rippleElements: ElementLayer[] = [] // legacy ripple plays as Liquid Warp
    if (!rippleElements.length) return
    let frame = 0
    const redraw = () => {
      for (const element of rippleElements) {
        const canvas = Array.from(document.querySelectorAll<HTMLCanvasElement>('canvas[data-element-ripple-canvas]'))
          .find(node => node.dataset.elementRippleCanvas === element.id)
        if (!canvas) continue
        const previewOnly = isElementAnimationPreviewing && selectedElementId === element.id
        if (!previewOnly && !playing) {
          canvas.style.display = 'none'
          setRippleCanvasReadyIds(current => {
            if (!current.has(element.id)) return current
            const next = new Set(current); next.delete(element.id); return next
          })
          continue
        }
        const sample = previewOnly
          ? sampleStudioRipplePreview(elementAnimationPreviewTime / 1000, element.animation)
          : getElementRippleSample(element, playhead)
        if (!shouldUseRippleCanvas(sample)) {
          canvas.style.display = 'none'
          setRippleCanvasReadyIds(current => {
            if (!current.has(element.id)) return current
            const next = new Set(current); next.delete(element.id); return next
          })
          continue
        }
        const viewport = canvas.parentElement
        const source = viewport?.querySelector('img, video') as HTMLImageElement | HTMLVideoElement | null
        if (!source) { canvas.style.display = 'none'; continue }
        const sourceWidth = source instanceof HTMLImageElement ? source.naturalWidth : source.videoWidth
        const sourceHeight = source instanceof HTMLImageElement ? source.naturalHeight : source.videoHeight
        const sourceReady = source instanceof HTMLImageElement
          ? source.complete && source.naturalWidth > 0
          : source.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && source.videoWidth > 0
        if (!sourceReady || !sourceWidth || !sourceHeight) { canvas.style.display = 'none'; continue }

        // The overlay canvas is display:none until its first successful frame.
        // Measure the untransformed parent rather than its rotated bounding box.
        const layoutWidth = viewport?.clientWidth || 0
        const layoutHeight = viewport?.clientHeight || 0
        const previewSize = getWhipSlidePreviewPixelSize(layoutWidth, layoutHeight, window.devicePixelRatio || 1)
        if (!previewSize) { canvas.style.display = 'none'; continue }
        const { ratio, width, height } = previewSize
        if (canvas.width !== width) canvas.width = width
        if (canvas.height !== height) canvas.height = height
        const context = canvas.getContext('2d')
        if (!context) { canvas.style.display = 'none'; continue }
        context.setTransform(1,0,0,1,0,0)
        context.clearRect(0,0,width,height)

        const { left, right, top, bottom } = getElementCropInsets(element)
        const crop = getElementSourceCrop(sourceWidth, sourceHeight, element)
        const visibleExportWidth = (element.width*(1-left-right)/100)*exportWidth
        const visibleExportHeight = (element.height*(1-top-bottom)/100)*exportHeight
        const previewScale = layoutWidth/Math.max(1,visibleExportWidth)
        const cornerRadius = Math.min(
          Math.max(0,Number(element.cornerRadius)||0),
          Math.min(visibleExportWidth,visibleExportHeight)/2,
        )*previewScale*ratio

        try {
          const renderer = ripplePreviewRendererRef.current ??= new RippleRenderer()
          const status = renderer.render({
            ctx:context,source,sourceWidth,sourceHeight,
            element:{
              x:0,y:0,width,height,
              flipX:element.flipX===true,flipY:element.flipY===true,
              cornerRadius,opacity:1,crop,
            },
            canvas:{width,height},sample:sample!,
            pixelRatio:1,fit:'contain',
            filter:getElementAdjustmentFilter(element.adjustments),
            tint:element.kind==='video'&&element.color
              ? {color:element.color,strength:Math.min(1,Math.max(0,element.colorStrength??0.72))}
              : undefined,
          })
          if(status==='unavailable') throw new Error('Ripple needs WebGL2, which this browser could not provide.')
          setRipplePreviewError(null)
          canvas.style.display='block'
          setRippleCanvasReadyIds(current=>current.has(element.id)?current:new Set(current).add(element.id))
        } catch(cause) {
          setRipplePreviewError(cause instanceof Error?cause.message:'Ripple preview could not be rendered.')
          context.clearRect(0,0,width,height)
          canvas.style.display='none'
          setRippleCanvasReadyIds(current=>{
            if(!current.has(element.id))return current
            const next=new Set(current);next.delete(element.id);return next
          })
        }
      }
    }
    frame=window.requestAnimationFrame(redraw)
    return ()=>window.cancelAnimationFrame(frame)
  },[elements,playhead,isElementAnimationPreviewing,elementAnimationPreviewTime,selectedElementId,playing,exportWidth,exportHeight])

  const startSelectedElementAnimationPreview = (elementId: string, startOffsetSeconds = 0) => {
    if (elementAnimationPreviewRequest.current !== null) {
      cancelAnimationFrame(elementAnimationPreviewRequest.current)
    }
    // A fresh canvas render is required for every preview; never trust a
    // readiness flag left by an earlier Whip Slide canvas instance.
    setWhipCanvasReadyIds(current => {
      if (!current.has(elementId)) return current
      const next = new Set(current)
      next.delete(elementId)
      return next
    })
    setOldTvCanvasReadyIds(current => {
      if (!current.has(elementId)) return current
      const next = new Set(current)
      next.delete(elementId)
      return next
    })
    setRippleCanvasReadyIds(current => {
      if (!current.has(elementId)) return current
      const next = new Set(current)
      next.delete(elementId)
      return next
    })
    setRipplePreviewError(null)
    // A demo preview has its own clock. Pause project playback, but never seek
    // or advance the visible timeline playhead.
    if (playing) {
      if (playbackFrame.current !== null) cancelAnimationFrame(playbackFrame.current)
      playbackFrame.current = null
      previewRef.current?.pause()
      audioRef.current?.pause()
      setPlaying(false)
    }
    setIsElementAnimationPreviewing(false)
    setElementAnimationPreviewTime(0)
    elementAnimationPreviewRequest.current = window.requestAnimationFrame(() => {
      elementAnimationPreviewRequest.current = null
      const offsetMs = Math.max(0, startOffsetSeconds) * 1000
      elementAnimationPreviewStart.current = performance.now() - offsetMs
      setElementAnimationPreviewTime(offsetMs)
      setIsElementAnimationPreviewing(true)
    })
  }

  const updateElementAnimationTrack = (elementId: string, trackId: string, patch: Partial<Pick<ElementAnimationTrack, 'startSeconds' | 'durationSeconds' | 'cycleDurationMs' | 'intensity' | 'bpm'>>) => {
    setElements(items => items.map(item => {
      if (item.id !== elementId) return item
      const elementDuration = getElementTimelineDuration(item)
      const tracks = normalizeElementAnimationTracks(item.animationTracks, elementDuration).map(track => {
        if (track.id !== trackId) return track
        const startSeconds = Math.min(elementDuration - 0.1, Math.max(0, patch.startSeconds ?? track.startSeconds))
        const durationSeconds = Math.min(elementDuration - startSeconds, Math.max(0.1, patch.durationSeconds ?? track.durationSeconds))
        return { ...track, ...patch, startSeconds, durationSeconds }
      })
      return { ...item, animationTracks: tracks, animation: undefined, animateAtEnd: false }
    }))
  }

  const deleteElementAnimationTrack = (elementId: string, trackId: string) => {
    setElements(items => items.map(item => item.id === elementId ? {
      ...item,
      animationTracks: (item.animationTracks || []).filter(track => track.id !== trackId),
    } : item))
    setSelectedElementAnimationTrackId(current => current === trackId ? null : current)
  }

  const duplicateElementAnimationTrack = (elementId: string, trackId: string) => {
    const element = elements.find(item => item.id === elementId)
    const source = element?.animationTracks?.find(track => track.id === trackId)
    if (!element || !source) return
    const elementDuration = getElementTimelineDuration(element)
    const durationSeconds = Math.min(source.durationSeconds, elementDuration)
    const preferredStart = source.startSeconds + source.durationSeconds
    const startSeconds = preferredStart + durationSeconds <= elementDuration
      ? preferredStart
      : Math.max(0, elementDuration - durationSeconds)
    const duplicate = { ...source, id: makeId(), startSeconds, durationSeconds }
    setElements(items => items.map(item => item.id === elementId ? { ...item, animationTracks: [...(item.animationTracks || []), duplicate] } : item))
    setSelectedElementAnimationTrackId(duplicate.id)
  }

  const previewSelectedElementAnimation = (animationId: string) => {
    if (!selectedElement) return
    const supported = [STUDIO_ELEMENT_ZOOM.id, STUDIO_ELEMENT_WHIP.id, STUDIO_ELEMENT_OLD_TV.id, ...MOTION_IDS.filter(id => id !== 'phonk-impact' && id !== 'ripple')]
    if (!supported.includes(animationId)) return
    const elementDuration = getElementTimelineDuration(selectedElement)
    const cycleDurationMs = animationId === STUDIO_ELEMENT_ZOOM.id
      ? STUDIO_ELEMENT_ZOOM.defaultDurationMs
      : animationId === STUDIO_ELEMENT_WHIP.id
        ? STUDIO_ELEMENT_WHIP.defaultDurationMs
        : animationId === STUDIO_ELEMENT_OLD_TV.id
          ? STUDIO_ELEMENT_OLD_TV.defaultDurationMs
          : motionDefinition(animationId)?.defaultDurationMs ?? 900
    const durationSeconds = Math.min(elementDuration, cycleDurationMs / 1000)
    const previewTrack: ElementAnimationTrack = {
      id: 'preview-' + makeId(),
      animationId,
      startSeconds: 0,
      durationSeconds,
      cycleDurationMs,
      intensity: 1,
    }
    setSelectedElementAnimationTrackId(null)
    setPreviewElementAnimationTrack(previewTrack)
    startSelectedElementAnimationPreview(selectedElement.id)
  }

  const applySelectedElementAnimation = (animationId: string) => {
    setPreviewElementAnimationTrack(null)
    if (!selectedElement || ![STUDIO_ELEMENT_ZOOM.id, STUDIO_ELEMENT_WHIP.id, STUDIO_ELEMENT_OLD_TV.id, ...MOTION_IDS.filter(id => id !== 'phonk-impact' && id !== 'ripple')].includes(animationId)) return
    const elementDuration = getElementTimelineDuration(selectedElement)
    const defaultCycleMs = animationId === STUDIO_ELEMENT_ZOOM.id
      ? STUDIO_ELEMENT_ZOOM.defaultDurationMs
      : animationId === STUDIO_ELEMENT_WHIP.id
        ? STUDIO_ELEMENT_WHIP.defaultDurationMs
        : animationId === STUDIO_ELEMENT_OLD_TV.id
          ? STUDIO_ELEMENT_OLD_TV.defaultDurationMs
          : motionDefinition(animationId)?.defaultDurationMs ?? 900
    const existingTracks = selectedElement.animationTracks?.length
      ? selectedElement.animationTracks
      : selectedElement.animation?.animationId
        ? (() => {
            const legacyDuration = Math.max(50, (selectedElement.animation?.durationMs ?? defaultCycleMs) / Math.max(0.1, selectedElement.animation?.speed ?? 1))
            const legacyStart = Math.min(Math.max(0, (selectedElement.animation?.delayMs ?? 0) / 1000), Math.max(0, elementDuration - 0.1))
            return [{
              id: makeId(),
              animationId: selectedElement.animation!.animationId!,
              startSeconds: legacyStart,
              durationSeconds: Math.min(legacyDuration / 1000, elementDuration - legacyStart),
              cycleDurationMs: legacyDuration,
              intensity: selectedElement.animation?.intensity ?? 1,
              ...(selectedElement.animation?.bpm !== undefined ? { bpm: selectedElement.animation.bpm } : {}),
            }]
          })()
        : []
    const cycleDurationMs = Math.min(defaultCycleMs, elementDuration * 1000)
    const durationSeconds = Math.min(elementDuration, cycleDurationMs / 1000)
    let startSeconds = Math.min(Math.max(0, playhead - selectedElement.timelineStart), Math.max(0, elementDuration - durationSeconds))
    const overlaps = (start: number) => existingTracks.some(track => start < track.startSeconds + track.durationSeconds - 0.001 && start + durationSeconds > track.startSeconds + 0.001)
    if (overlaps(startSeconds)) {
      const afterLastTrack = existingTracks.reduce((end, track) => Math.max(end, track.startSeconds + track.durationSeconds), 0)
      startSeconds = afterLastTrack + durationSeconds <= elementDuration
        ? afterLastTrack
        : Math.max(0, elementDuration - durationSeconds)
    }
    const track: ElementAnimationTrack = {
      id: makeId(), animationId, startSeconds, durationSeconds, cycleDurationMs, intensity: 1,
    }
    setElements(items => items.map(item => item.id === selectedElement.id ? {
      ...item,
      animation: undefined,
      animationTracks: [...existingTracks, track],
      animateAtEnd: false,
    } : item))
    setSelectedElementAnimationTrackId(track.id)
    setPreviewElementAnimationTrack(null)
    setActivePanel('element-animation')
    startSelectedElementAnimationPreview(selectedElement.id, track.startSeconds)
  }

  const resetTextAnimation = () => {
    if (!selectedText) return
    setIsAnimationPreviewing(false)
    setAnimationPreviewTime(0)
    updateTextLayer(selectedText.id, { animation: undefined })
    setNotice('Animation settings reset for the selected text layer.')
  }

  const updateSelectedAnimationSettings = (patch: Partial<TextAnimationSettings>) => {
    if (!selectedText || !selectedAnimation) return
    setIsAnimationPreviewing(false)
    setAnimationPreviewTime(0)
    updateTextLayer(selectedText.id, { animation: normalizeTextAnimationSettings({ ...selectedText.animation, ...patch, animationId: selectedAnimation.id, enabled: true }) })
  }
  const applyTextAnimation = (id: string) => {
    if (!selectedText) return
    const definition = STUDIO_TEXT_ANIMATION_BY_ID.get(id)
    if (!definition) return

    if (playing) {
      if (playbackFrame.current !== null) cancelAnimationFrame(playbackFrame.current)
      playbackFrame.current = null
      previewRef.current?.pause()
      audioRef.current?.pause()
      setPlaying(false)
    }

    const previousSettings = selectedText.animation || {}
    const repeatCount = previousSettings.repeatCount ?? (definition.mode === 'loop' || definition.mode === 'continuous' ? 0 : 1)
    const cycleDurationMs = previousSettings.durationMs ?? definition.defaultDurationMs
    const previewDuration = cycleDurationMs / Math.max(0.1, previousSettings.speed ?? 1) * (repeatCount === 0 ? 2 : Math.max(1, repeatCount))
    const previewStartSeconds = definition.mode === 'exit'
      ? Math.max(selectedText.timelineStart, selectedText.timelineStart + selectedText.timelineDuration - previewDuration / 1000)
      : selectedText.timelineStart

    setIsAnimationPreviewing(false)
    setAnimationPreviewTime(0)
    updateTextLayer(selectedText.id, { animation: normalizeTextAnimationSettings({
      ...previousSettings,
      animationId: id,
      durationMs: cycleDurationMs,
      delayMs: previousSettings.delayMs ?? 0,
      repeatCount,
      direction: previousSettings.direction ?? 'normal',
      easing: previousSettings.easing ?? definition.defaultEasing ?? 'ease',
      speed: previousSettings.speed ?? 1,
      intensity: previousSettings.intensity ?? 1,
      enabled: true,
    }) })
    // Keep the visible timeline playhead at the text clip's leading edge.
    // Exit animations still sample their final-window start through the private
    // animation preview clock, so the playhead never cuts through the clip label.
    setPlayhead(quantizeStudioTime(selectedText.timelineStart))

    // Start after React commits the new layer settings so the preview clock
    // samples the newly selected definition on its very first frame.
    window.requestAnimationFrame(() => {
      animationPreviewStart.current = performance.now()
      lastAnimationPreviewTime.current = 0
      setAnimationPreviewTime(0)
      setIsAnimationPreviewing(true)
    })
  }


  const exportVideo = async () => {
    if (!clips.length) { setError('Add at least one video or photo clip before exporting.'); return }
    if (typeof MediaRecorder === 'undefined') { setError('Video export is not supported by this browser. Try the latest Chrome or Edge.'); return }
    if (!HTMLCanvasElement.prototype.captureStream) { setError('This browser does not support canvas video export. Try the latest Chrome or Edge.'); return }
    exportRenderActiveRef.current = true
    setPreviewElementAnimationTrack(null)
    setIsElementAnimationPreviewing(false)
    setElementAnimationPreviewTime(0)
    setError('')
    setNotice('')
    setExporting(true)
    setExportProgress(0)
    let recorder: MediaRecorder | null = null
    let audioContext: AudioContext | null = null
    let musicElement: HTMLAudioElement | null = null
    let audioDestination: MediaStreamAudioDestinationNode | null = null
    let exportStream: MediaStream | null = null
    const exportVideos = new Map<string, HTMLVideoElement>()
    const exportElementVideos = new Map<string, HTMLVideoElement>()
    const exportElementImages = new Map<string, HTMLImageElement>()
    const exportElementRecoloredCanvases = new Map<string, HTMLCanvasElement>()
      const exportElementAdjustedCanvases = new Map<string, HTMLCanvasElement>()
    const exportOldTvRenderer = new OldTvRenderer()
    const exportRippleRenderer = new RippleRenderer()
    const elementAnimationScratchCanvases = new Map<string, HTMLCanvasElement>()
    const createElementAnimationScratch = (elementId: string, width: number, height: number) => {
      let surface = elementAnimationScratchCanvases.get(elementId)
      if (!surface) { surface = document.createElement('canvas'); elementAnimationScratchCanvases.set(elementId, surface) }
      if (surface.width !== width) surface.width = width
      if (surface.height !== height) surface.height = height
      const scratchContext = surface.getContext('2d')
      if (!scratchContext) throw new Error('Could not prepare motion-blur frames for the selected element.')
      return { surface, ctx: scratchContext }
    }
    // Whip Slide intentionally receives two distinct reusable surfaces per element.
    const elementWhipScratchCanvases = new Map<string, [HTMLCanvasElement, HTMLCanvasElement]>()
    const createElementWhipScratch = (elementId: string, width: number, height: number, slot: 0 | 1) => {
      let pair = elementWhipScratchCanvases.get(elementId)
      if (!pair) {
        pair = [document.createElement('canvas'), document.createElement('canvas')]
        elementWhipScratchCanvases.set(elementId, pair)
      }
      const surface = pair[slot]
      if (surface.width !== width) surface.width = width
      if (surface.height !== height) surface.height = height
      const scratchContext = surface.getContext('2d')
      if (!scratchContext) throw new Error('Could not prepare Whip Slide smear frames for the selected element.')
      return { surface, ctx: scratchContext }
    }
    let animationFrame = 0
    try {
      await Promise.all([...new Set(textLayers.map(layer => layer.fontFamily || 'Default'))].filter(family => family !== 'Default').map(loadGoogleFont))
      const canvas = document.createElement('canvas')
      canvas.width = Math.min(1920, Math.max(240, Math.round(exportWidth)))
      canvas.height = Math.min(1920, Math.max(240, Math.round(exportHeight)))
      const ctx = canvas.getContext('2d')
      if (!ctx) throw new Error('Could not create the video rendering canvas.')
      const stream = canvas.captureStream(STUDIO_FRAME_RATE)
      exportStream = stream
      const AudioContextClass = window.AudioContext
      if (AudioContextClass && (audio || clips.some(item => item.kind === 'video'))) {
        audioContext = new AudioContextClass()
        await audioContext.resume()
        audioDestination = audioContext.createMediaStreamDestination()
        audioDestination.stream.getAudioTracks().forEach(track => stream.addTrack(track))
        if (audio) {
          musicElement = document.createElement('audio')
          musicElement.src = audio.url
          musicElement.loop = true
          const musicSource = audioContext.createMediaElementSource(musicElement)
          musicSource.connect(audioDestination)
          musicElement.volume = audioVolume / 100
        }
        for (const clip of clips.filter(item => item.kind === 'video')) {
          const videoElement = document.createElement('video')
          videoElement.crossOrigin = 'anonymous'
          videoElement.src = clip.url
          videoElement.muted = false
          videoElement.playsInline = true
          videoElement.preload = 'auto'
          await new Promise<void>((resolve, reject) => {
            videoElement.onloadedmetadata = () => resolve()
            videoElement.onerror = () => reject(new Error('Could not prepare audio/video clip: ' + clip.name))
          })
          const videoSource = audioContext.createMediaElementSource(videoElement)
          videoSource.connect(audioDestination)
          exportVideos.set(clip.id, videoElement)
        }
      }
      const mimeTypes = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm', 'video/mp4']
      const mimeType = mimeTypes.find(type => MediaRecorder.isTypeSupported(type))
      if (!mimeType) throw new Error('No supported WebM or MP4 recording format was found in this browser.')
      const chunks: BlobPart[] = []
      recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: /Android|iPhone|iPad/i.test(navigator.userAgent) ? 3_000_000 : canvas.width >= 1080 ? 5_000_000 : 2_500_000 })
      const stopped = new Promise<Blob>((resolve, reject) => {
        recorder!.ondataavailable = event => { if (event.data.size) chunks.push(event.data) }
        recorder!.onstop = () => resolve(new Blob(chunks, { type: recorder!.mimeType || mimeType }))
        recorder!.onerror = () => reject(new Error('The browser stopped recording unexpectedly.'))
      })
      const orderedExportTextLayers = [...textLayers].sort((a, b) => a.timelineStart - b.timelineStart)
      await Promise.all(elements.map(async element => {
        if (element.kind === 'image') { const image = new Image(); image.crossOrigin = 'anonymous'; image.src = element.url; await new Promise<void>((resolve,reject)=>{image.onload=()=>resolve();image.onerror=()=>reject(new Error('Could not load Element photo: '+element.name))}); exportElementImages.set(element.id,image) }
        else { const video=document.createElement('video'); video.crossOrigin='anonymous'; video.src=element.url; video.muted=true; video.playsInline=true; video.preload='auto'; await new Promise<void>((resolve,reject)=>{video.onloadedmetadata=()=>resolve();video.onerror=()=>reject(new Error('Could not load Element video: '+element.name))}); video.playbackRate=normalizeStudioVideoPlaybackRate(element.playbackRate); exportElementVideos.set(element.id,video) }
      }))
      for (const element of elements) {
        const image = element.kind === 'image' ? exportElementImages.get(element.id) : undefined
        if (!image || !element.colorReplacements?.length) continue
        try {
          exportElementRecoloredCanvases.set(element.id, createStudioRecoloredCanvas(image, element.colorReplacements))
        } catch (cause) {
          throw new Error('Could not apply selected image colours to ' + element.name + ': ' + (cause instanceof Error ? cause.message : 'image pixel access failed'))
        }
      }
      for (const element of elements) { if (element.kind !== 'image') continue; const source = exportElementRecoloredCanvases.get(element.id) || exportElementImages.get(element.id); if (source) exportElementAdjustedCanvases.set(element.id, applyElementPixelAdjustments(source, element.adjustments)) }
      const drawElementOverlays = (timelineTime: number) => {
        for (const element of elements) {
          const elapsed = timelineTime - element.timelineStart
          const active = elapsed >= 0 && elapsed < getElementTimelineDuration(element)
          if (!active) {
            if (element.kind === 'video') {
              const inactiveVideo = exportElementVideos.get(element.id)
              if (inactiveVideo && !inactiveVideo.paused) inactiveVideo.pause()
            }
            continue
          }
          const x = canvas.width * element.x / 100
          const y = canvas.height * element.y / 100
          const width = canvas.width * element.width / 100
          const height = canvas.height * element.height / 100
          const whipSample = getElementWhipSample(element, timelineTime)
          if (whipSample) {
            if (!whipSample.visible) continue
            const { left, right, top, bottom } = getElementCropInsets(element)
            const visibleWidth = width * (1 - left - right)
            const visibleHeight = height * (1 - top - bottom)
            const geometry = {
              x: x + width * left,
              y: y + height * top,
              width: visibleWidth,
              height: visibleHeight,
              rotationDeg: element.rotation || 0,
              skewXDeg: element.skewX || 0,
              skewYDeg: element.skewY || 0,
              flipX: element.flipX === true,
              flipY: element.flipY === true,
              opacity: Math.max(0, Math.min(100, Number(element.opacity ?? 100))) / 100,
              cornerRadius: Math.max(0, Math.min(100, Number(element.cornerRadius) || 0)),
            }
            const canvasSize = { width: canvas.width, height: canvas.height }
            const createWhipScratch = (scratchWidth: number, scratchHeight: number, slot: 0 | 1) =>
              createElementWhipScratch(element.id, scratchWidth, scratchHeight, slot)
            const drawWhipOverlay = (overlayContext: CanvasRenderingContext2D) => {
              drawElementStroke(overlayContext, element, -visibleWidth / 2, -visibleHeight / 2, visibleWidth, visibleHeight)
              if (element.kind === 'image') {
                const outline = Math.max(0, Math.min(100, element.adjustments?.outline || 0))
                const frame = Math.max(0, Math.min(100, element.adjustments?.frame || 0))
                if (outline > 0 || frame > 0) {
                  overlayContext.strokeStyle = 'rgba(255,255,255,' + (Math.max(outline, frame) / 100) + ')'
                  overlayContext.lineWidth = Math.max(1, Math.max(outline, frame) / 12)
                  overlayContext.strokeRect(-visibleWidth / 2, -visibleHeight / 2, visibleWidth, visibleHeight)
                }
              }
            }
            if (element.kind === 'image') {
              const source = exportElementAdjustedCanvases.get(element.id) || exportElementRecoloredCanvases.get(element.id) || exportElementImages.get(element.id)
              if (!source) continue
              const sourceWidth = source instanceof HTMLImageElement ? source.naturalWidth : source.width
              const sourceHeight = source instanceof HTMLImageElement ? source.naturalHeight : source.height
              const sourceCrop = {
                x: sourceWidth * left,
                y: sourceHeight * top,
                width: sourceWidth * (1 - left - right),
                height: sourceHeight * (1 - top - bottom),
              }
              drawWhipSlide({
                ctx,
                source,
                sourceWidth,
                sourceHeight,
                element: { ...geometry, crop: sourceCrop },
                canvas: canvasSize,
                sample: whipSample,
                createScratch: createWhipScratch,
                pixelRatio: 1,
                filter: getElementAdjustmentFilter(element.adjustments),
                drawOverlay: drawWhipOverlay,
              })
            } else {
              const video = exportElementVideos.get(element.id)
              if (!video) continue
              const target = getElementSourceTimeAtTimelineTime(element, timelineTime)
              if (Math.abs(video.currentTime - target) > 0.3) video.currentTime = target
              if (video.paused && video.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA) void video.play().catch(() => undefined)
              if (video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA || !video.videoWidth) continue
              drawWhipSlide({
                ctx,
                source: video,
                sourceWidth: video.videoWidth,
                sourceHeight: video.videoHeight,
                element: { ...geometry, crop: getElementSourceCrop(video.videoWidth, video.videoHeight, element) },
                canvas: canvasSize,
                sample: whipSample,
                createScratch: createWhipScratch,
                pixelRatio: 1,
                filter: getElementAdjustmentFilter(element.adjustments),
                tint: element.color ? { color: element.color, strength: Math.min(1, Math.max(0, element.colorStrength ?? 0.72)) } : undefined,
                drawOverlay: drawWhipOverlay,
              })
            }
            continue
          }
          const rippleSample = null as ReturnType<typeof getElementRippleSample>
          if (rippleSample) {
            if (!rippleSample.visible) continue
            const { left, right, top, bottom } = getElementCropInsets(element)
            const visibleWidth = width * (1 - left - right)
            const visibleHeight = height * (1 - top - bottom)
            const geometry = {
              x: x + width * left, y: y + height * top,
              width: visibleWidth, height: visibleHeight,
              rotation: element.rotation || 0,
              skewX: element.skewX || 0, skewY: element.skewY || 0,
              flipX: element.flipX === true, flipY: element.flipY === true,
              opacity: Math.max(0, Math.min(100, Number(element.opacity ?? 100))) / 100,
              cornerRadius: Math.max(0, Math.min(100, Number(element.cornerRadius) || 0)),
            }
            const drawRippleOverlay = (overlayContext: CanvasRenderingContext2D) => {
              drawElementStroke(overlayContext, element, -visibleWidth / 2, -visibleHeight / 2, visibleWidth, visibleHeight)
              if (element.kind === 'image') {
                const outline = Math.max(0, Math.min(100, element.adjustments?.outline || 0))
                const frame = Math.max(0, Math.min(100, element.adjustments?.frame || 0))
                if (outline > 0 || frame > 0) {
                  overlayContext.strokeStyle = 'rgba(255,255,255,' + (Math.max(outline, frame) / 100) + ')'
                  overlayContext.lineWidth = Math.max(1, Math.max(outline, frame) / 12)
                  overlayContext.strokeRect(-visibleWidth / 2, -visibleHeight / 2, visibleWidth, visibleHeight)
                }
              }
            }
            const canvasSize = { width: canvas.width, height: canvas.height }
            if (element.kind === 'image') {
              const source = exportElementAdjustedCanvases.get(element.id) || exportElementRecoloredCanvases.get(element.id) || exportElementImages.get(element.id)
              if (!source) continue
              const sourceWidth = source instanceof HTMLImageElement ? source.naturalWidth : source.width
              const sourceHeight = source instanceof HTMLImageElement ? source.naturalHeight : source.height
              const sourceCrop = {
                x: sourceWidth * left, y: sourceHeight * top,
                width: sourceWidth * (1 - left - right),
                height: sourceHeight * (1 - top - bottom),
              }
              const status = exportRippleRenderer.render({
                ctx, source, sourceWidth, sourceHeight,
                element: { ...geometry, crop: sourceCrop },
                canvas: canvasSize, sample: rippleSample, pixelRatio: 1, fit: 'contain',
                filter: getElementAdjustmentFilter(element.adjustments),
                drawOverlay: drawRippleOverlay,
              })
              if (status === 'unavailable') throw new Error('Ripple needs WebGL2, which this browser could not provide.')
            } else {
              const video = exportElementVideos.get(element.id)
              if (!video) continue
              const target = getElementSourceTimeAtTimelineTime(element, timelineTime)
              if (Math.abs(video.currentTime - target) > 0.3) video.currentTime = target
              if (video.paused && video.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA) void video.play().catch(() => undefined)
              if (video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA || !video.videoWidth) continue
              const status = exportRippleRenderer.render({
                ctx, source: video, sourceWidth: video.videoWidth, sourceHeight: video.videoHeight,
                element: { ...geometry, crop: getElementSourceCrop(video.videoWidth, video.videoHeight, element) }, canvas: canvasSize, sample: rippleSample, pixelRatio: 1, fit: 'contain',
                filter: getElementAdjustmentFilter(element.adjustments),
                tint: element.color ? { color: element.color, strength: Math.min(1, Math.max(0, element.colorStrength ?? 0.72)) } : undefined,
                drawOverlay: overlayContext => drawElementStroke(overlayContext as CanvasRenderingContext2D, element, -visibleWidth / 2, -visibleHeight / 2, visibleWidth, visibleHeight),
              })
              if (status === 'unavailable') throw new Error('Ripple needs WebGL2, which this browser could not provide.')
            }
            continue
          }
          const oldTvSample = getElementOldTvSample(element, timelineTime)
          if (oldTvSample) {
            if (!oldTvSample.visible) continue
            const { left, right, top, bottom } = getElementCropInsets(element)
            const visibleWidth = width * (1 - left - right)
            const visibleHeight = height * (1 - top - bottom)
            const geometry = {
              x: x + width * left,
              y: y + height * top,
              width: visibleWidth,
              height: visibleHeight,
              rotation: element.rotation || 0,
              skewX: element.skewX || 0,
              skewY: element.skewY || 0,
              flipX: element.flipX === true,
              flipY: element.flipY === true,
              opacity: Math.max(0, Math.min(100, Number(element.opacity ?? 100))) / 100,
              cornerRadius: Math.max(0, Math.min(100, Number(element.cornerRadius) || 0)),
            }
            const drawOldTvOverlay = (overlayContext: CanvasRenderingContext2D) => {
              drawElementStroke(overlayContext, element, -visibleWidth / 2, -visibleHeight / 2, visibleWidth, visibleHeight)
              if (element.kind === 'image') {
                const outline = Math.max(0, Math.min(100, element.adjustments?.outline || 0))
                const frame = Math.max(0, Math.min(100, element.adjustments?.frame || 0))
                if (outline > 0 || frame > 0) {
                  overlayContext.strokeStyle = 'rgba(255,255,255,' + (Math.max(outline, frame) / 100) + ')'
                  overlayContext.lineWidth = Math.max(1, Math.max(outline, frame) / 12)
                  overlayContext.strokeRect(-visibleWidth / 2, -visibleHeight / 2, visibleWidth, visibleHeight)
                }
              }
            }
            const canvasSize = { width: canvas.width, height: canvas.height }
            if (element.kind === 'image') {
              const source = exportElementAdjustedCanvases.get(element.id) || exportElementRecoloredCanvases.get(element.id) || exportElementImages.get(element.id)
              if (!source) continue
              const sourceWidth = source instanceof HTMLImageElement ? source.naturalWidth : source.width
              const sourceHeight = source instanceof HTMLImageElement ? source.naturalHeight : source.height
              const sourceCrop = {
                x: sourceWidth * left,
                y: sourceHeight * top,
                width: sourceWidth * (1 - left - right),
                height: sourceHeight * (1 - top - bottom),
              }
              const status = exportOldTvRenderer.render({
                ctx,
                source,
                sourceWidth,
                sourceHeight,
                element: { ...geometry, crop: sourceCrop },
                canvas: canvasSize,
                sample: oldTvSample,
                pixelRatio: 1,
                fit: 'contain',
                filter: getElementAdjustmentFilter(element.adjustments),
                drawOverlay: drawOldTvOverlay,
              })
              if (status === "unavailable") throw new Error("Old TV needs WebGL2, which this browser could not provide.")
            } else {
              const video = exportElementVideos.get(element.id)
              if (!video) continue
              const target = getElementSourceTimeAtTimelineTime(element, timelineTime)
              if (Math.abs(video.currentTime - target) > 0.3) video.currentTime = target
              if (video.paused && video.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA) void video.play().catch(() => undefined)
              if (video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA || !video.videoWidth) continue
              const status = exportOldTvRenderer.render({
                ctx,
                source: video,
                sourceWidth: video.videoWidth,
                sourceHeight: video.videoHeight,
                element: { ...geometry, crop: getElementSourceCrop(video.videoWidth, video.videoHeight, element) },
                canvas: canvasSize,
                sample: oldTvSample,
                pixelRatio: 1,
                fit: 'contain',
                filter: getElementAdjustmentFilter(element.adjustments),
                tint: element.color ? { color: element.color, strength: Math.min(1, Math.max(0, element.colorStrength ?? 0.72)) } : undefined,
                drawOverlay: drawOldTvOverlay,
              })
              if (status === "unavailable") throw new Error("Old TV needs WebGL2, which this browser could not provide.")
            }
            continue
          }
          const baseAnimationSample = getElementAnimationSample(element, timelineTime)
          const animationSample = element.kind === 'video' && (Number(element.cornerRadius) || 0) > 0 && baseAnimationSample?.pose.allowOverflow
            ? { ...baseAnimationSample, pose: { ...baseAnimationSample.pose, allowOverflow: false } }
            : baseAnimationSample
          if (animationSample && !animationSample.visible) continue
          if (animationSample) {
            const { left, right, top, bottom } = getElementCropInsets(element)
            const visibleWidth = width * (1 - left - right)
            const visibleHeight = height * (1 - top - bottom)
            const geometry = {
              x: x + width * left,
              y: y + height * top,
              width: visibleWidth,
              height: visibleHeight,
              rotationDeg: element.rotation || 0,
              skewXDeg: element.skewX || 0,
              skewYDeg: element.skewY || 0,
              flipX: element.flipX === true,
              flipY: element.flipY === true,
              opacity: Math.max(0, Math.min(100, Number(element.opacity ?? 100))) / 100,
              cornerRadius: Math.max(0, Math.min(100, Number(element.cornerRadius) || 0)),
            }
            const scratch = (scratchWidth: number, scratchHeight: number) => createElementAnimationScratch(element.id, scratchWidth, scratchHeight)
            if (element.kind === 'image') {
              const source = exportElementAdjustedCanvases.get(element.id) || exportElementRecoloredCanvases.get(element.id) || exportElementImages.get(element.id)
              if (!source) continue
              const sourceWidth = source instanceof HTMLImageElement ? source.naturalWidth : source.width
              const sourceHeight = source instanceof HTMLImageElement ? source.naturalHeight : source.height
              const sourceCrop = {
                x: sourceWidth * left,
                y: sourceHeight * top,
                width: sourceWidth * (1 - left - right),
                height: sourceHeight * (1 - top - bottom),
              }
              drawAnimatedElement({
                ctx,
                source,
                sourceWidth,
                sourceHeight,
                element: { ...geometry, crop: sourceCrop },
                canvas: { width: canvas.width, height: canvas.height },
                sample: animationSample,
                createScratch: scratch,
                pixelRatio: 1,
                filter: getElementAdjustmentFilter(element.adjustments),
                drawOverlay: overlayContext => {
                  drawElementStroke(overlayContext, element, -visibleWidth / 2, -visibleHeight / 2, visibleWidth, visibleHeight)
                  const outline = Math.max(0, Math.min(100, element.adjustments?.outline || 0))
                  const frame = Math.max(0, Math.min(100, element.adjustments?.frame || 0))
                  if (outline > 0 || frame > 0) {
                    overlayContext.strokeStyle = 'rgba(255,255,255,' + (Math.max(outline, frame) / 100) + ')'
                    overlayContext.lineWidth = Math.max(1, Math.max(outline, frame) / 12)
                    overlayContext.strokeRect(-visibleWidth / 2, -visibleHeight / 2, visibleWidth, visibleHeight)
                  }
                },
              })
            } else {
              const video = exportElementVideos.get(element.id)
              if (!video) continue
              const target = getElementSourceTimeAtTimelineTime(element, timelineTime)
              if (Math.abs(video.currentTime - target) > 0.3) video.currentTime = target
              if (video.paused && video.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA) void video.play().catch(() => undefined)
              if (video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA || !video.videoWidth) continue
              drawAnimatedElement({
                ctx,
                source: video,
                sourceWidth: video.videoWidth,
                sourceHeight: video.videoHeight,
                element: { ...geometry, crop: getElementSourceCrop(video.videoWidth, video.videoHeight, element) },
                canvas: { width: canvas.width, height: canvas.height },
                sample: animationSample,
                createScratch: scratch,
                pixelRatio: 1,
                filter: getElementAdjustmentFilter(element.adjustments),
                tint: element.color ? { color: element.color, strength: Math.min(1, Math.max(0, element.colorStrength ?? 0.72)) } : undefined,
                drawOverlay: overlayContext => drawElementStroke(overlayContext, element, -visibleWidth / 2, -visibleHeight / 2, visibleWidth, visibleHeight),
              })
            }
            continue
          }
          if (element.kind === 'image') {
            const image = exportElementAdjustedCanvases.get(element.id) || exportElementRecoloredCanvases.get(element.id) || exportElementImages.get(element.id)
            if (!image) continue
            const left = Math.min(0.95, Math.max(0, element.cropLeft || 0))
            const right = Math.min(0.95 - left, Math.max(0, element.cropRight || 0))
            const top = Math.min(0.95, Math.max(0, element.cropTop || 0))
            const bottom = Math.min(0.95 - top, Math.max(0, element.cropBottom || 0))
            const imageWidth = image instanceof HTMLImageElement ? image.naturalWidth : image.width
            const imageHeight = image instanceof HTMLImageElement ? image.naturalHeight : image.height
            const sourceX = imageWidth * left
            const sourceY = imageHeight * top
            const sourceWidth = imageWidth * (1 - left - right)
            const sourceHeight = imageHeight * (1 - top - bottom)
            const destWidth = width * (1 - left - right)
            const destHeight = height * (1 - top - bottom)
            const recolored = exportElementRecoloredCanvases.get(element.id)
            ctx.save()
            ctx.globalAlpha *= Math.max(0, Math.min(100, Number(element.opacity ?? 100))) / 100
            ctx.translate(x + width / 2, y + height / 2)
            ctx.rotate((element.rotation || 0) * Math.PI / 180)
            ctx.transform(1,Math.tan((element.skewY||0)*Math.PI/180),Math.tan((element.skewX||0)*Math.PI/180),1,0,0)
            ctx.scale(element.flipX?-1:1,element.flipY?-1:1)
            ctx.filter = getElementAdjustmentFilter(element.adjustments)
            clipElementCornerRounding(ctx, element, -width / 2 + width * left, -height / 2 + height * top, destWidth, destHeight)
            ctx.drawImage(recolored || image, sourceX, sourceY, sourceWidth, sourceHeight, -width / 2 + width * left, -height / 2 + height * top, destWidth, destHeight)
            ctx.filter = 'none'
            drawElementStroke(ctx, element, -width / 2 + width * left, -height / 2 + height * top, destWidth, destHeight)
            const outline=Math.max(0,Math.min(100,element.adjustments?.outline||0));const frame=Math.max(0,Math.min(100,element.adjustments?.frame||0));if(outline>0||frame>0){ctx.strokeStyle='rgba(255,255,255,'+(Math.max(outline,frame)/100)+')';ctx.lineWidth=Math.max(1,Math.max(outline,frame)/12);ctx.strokeRect(-width/2+width*left,-height/2+height*top,destWidth,destHeight)}
            ctx.restore()
          } else {
            const video = exportElementVideos.get(element.id)
            if (!video) continue
            const target = getElementSourceTimeAtTimelineTime(element, timelineTime)
            if (Math.abs(video.currentTime - target) > 0.3) video.currentTime = target
            if (video.paused && video.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA) void video.play().catch(() => undefined)
            if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && video.videoWidth > 0) {
              const { left, right, top, bottom } = getElementCropInsets(element)
              const visibleWidth = width * (1 - left - right)
              const visibleHeight = height * (1 - top - bottom)
              const sourceCrop = getElementSourceCrop(video.videoWidth, video.videoHeight, element)
              const destinationX = -width / 2 + width * left
              const destinationY = -height / 2 + height * top
              ctx.save()
              ctx.globalAlpha *= Math.max(0, Math.min(100, Number(element.opacity ?? 100))) / 100
              ctx.translate(x + width / 2, y + height / 2)
              ctx.rotate((element.rotation || 0) * Math.PI / 180)
              ctx.transform(1, Math.tan((element.skewY || 0) * Math.PI / 180), Math.tan((element.skewX || 0) * Math.PI / 180), 1, 0, 0)
              ctx.scale(element.flipX ? -1 : 1, element.flipY ? -1 : 1)
              clipElementCornerRounding(ctx, element, destinationX, destinationY, visibleWidth, visibleHeight)
              ctx.filter = getElementAdjustmentFilter(element.adjustments)
              ctx.drawImage(video, sourceCrop.x, sourceCrop.y, sourceCrop.width, sourceCrop.height, destinationX, destinationY, visibleWidth, visibleHeight)
              ctx.filter = 'none'
              if (element.color) {
                ctx.save()
                ctx.globalCompositeOperation = 'color'
                ctx.globalAlpha *= Math.min(1, Math.max(0, element.colorStrength ?? 0.72))
                ctx.fillStyle = element.color
                ctx.fillRect(destinationX, destinationY, visibleWidth, visibleHeight)
                ctx.restore()
              }
              drawElementStroke(ctx, element, destinationX, destinationY, visibleWidth, visibleHeight)
              ctx.restore()
            }
          }
        }
      }
      const drawTitle = (timelineTime: number) => {
        ctx.save()
        const scale = canvas.width / 420
        for (const layer of orderedExportTextLayers) {
          if (timelineTime < layer.timelineStart) break
          if (timelineTime >= layer.timelineStart + layer.timelineDuration) continue
          ctx.save()
          const animationSample = getLayerAnimationSample(layer, timelineTime)
          if (animationSample && !animationSample.visible) { ctx.restore(); continue }
          ctx.globalAlpha = Math.min(100, Math.max(0, layer.opacity ?? 100)) / 100 * (animationSample?.opacity ?? 1)
          ctx.fillStyle = layer.color
          ctx.textAlign = layer.align
          ctx.textBaseline = 'top'
          const exportFontFamily = layer.fontFamily && layer.fontFamily !== 'Default' ? '"' + layer.fontFamily.replace(/["\\]/g, '') + '", sans-serif' : 'Arial, Helvetica, sans-serif'
          ctx.font = (layer.italic ? 'italic ' : '') + (layer.bold ? '700 ' : '400 ') + Math.round(layer.fontSize * scale) + 'px ' + exportFontFamily
          const effect = layer.effect || 'Simple'
          const strength = Math.max(0, Math.min(100, layer.effectIntensity ?? 60)) / 60
          const effectColor = layer.effectColor || '#a855f7'
          const secondEffectColor = layer.effectSecondaryColor || '#22d3ee'
          const maxWidth = canvas.width * layer.width / 100
          const boxX = canvas.width * layer.x / 100
          const boxY = canvas.height * layer.y / 100
          ctx.translate(boxX + maxWidth / 2, boxY + Math.round(layer.fontSize * scale) / 2)
          ctx.rotate(layer.rotation * Math.PI / 180)
          // Match the live editor: animation transforms pivot around this text layer's center.
          if (animationSample) {
            ctx.translate(animationSample.translateX * scale, animationSample.translateY * scale)
            const rx = animationSample.rotateX * Math.PI / 180
            const ry = animationSample.rotateY * Math.PI / 180
            ctx.transform(Math.cos(ry), Math.sin(rx) * 0.35, Math.sin(ry) * 0.35, Math.cos(rx), 0, 0)
            ctx.scale(animationSample.scaleX, animationSample.scaleY)
            ctx.rotate(animationSample.rotate * Math.PI / 180)
            ctx.transform(1, Math.tan(animationSample.skewY * Math.PI / 180), Math.tan(animationSample.skewX * Math.PI / 180), 1, 0, 0)
            if (typeof ctx.filter === 'string' && animationSample.blur > 0) ctx.filter = 'blur(' + animationSample.blur * scale + 'px)'
          }
          const x = -maxWidth / 2
          const y = -Math.round(layer.fontSize * scale) / 2
          const lineHeight = Math.round(layer.fontSize * scale * 1.2)
          const formattedText = getFormattedText(layer)
          const animationDefinition = STUDIO_TEXT_ANIMATION_BY_ID.get(layer.animation?.animationId || '')
          if (animationDefinition?.maskEffect && animationSample) {
            const mask = sampleMaskReveal({ effect: animationDefinition.maskEffect, progress: animationSample.progress, intensity: layer.animation?.intensity ?? 1 })
            ctx.translate(x, y)
            clipCanvasForMask(ctx, mask, maxWidth, Math.max(lineHeight, lineHeight * formattedText.split('\\n').length))
            ctx.translate(-x, -y)
          }
          const characterDefinition = STUDIO_TEXT_ANIMATION_BY_ID.get(layer.animation?.animationId || '')
          const wordDefinition = STUDIO_TEXT_ANIMATION_BY_ID.get(layer.animation?.animationId || '')
          const characterList = splitStudioGraphemes(formattedText)
          const wordCount = (formattedText.match(/\S+/g) || []).length
          let wordOffset = 0
          let characterOffset = 0
          formattedText.split(/\n/).forEach((line, index) => {
            const textX = layer.align === 'left' ? x : layer.align === 'right' ? x + maxWidth : x + maxWidth / 2
          ctx.shadowColor = strength > 0 ? effectColor : 'transparent'
          ctx.shadowBlur = (layer.effectBlur ?? 8) * strength * scale
          ctx.shadowOffsetX = Math.cos((layer.effectAngle ?? 45) * Math.PI / 180) * (layer.effectDistance ?? 4) * strength * scale
          ctx.shadowOffsetY = Math.sin((layer.effectAngle ?? 45) * Math.PI / 180) * (layer.effectDistance ?? 4) * strength * scale
          ctx.lineJoin = 'round'
          if (['Drop Shadow','Floating Shadow','Ambient Shadow','Layered Shadow','Hard Shadow','Long Shadow','3D Extrude','Perspective Depth'].includes(effect)) {
            ctx.shadowColor = effectColor; ctx.shadowBlur = effect === 'Hard Shadow' || effect === 'Long Shadow' || effect === '3D Extrude' ? 0 : (layer.effectBlur ?? 8) * strength * scale; ctx.shadowOffsetX = Math.cos((layer.effectAngle ?? 45) * Math.PI / 180) * (layer.effectDistance ?? 4) * strength * scale; ctx.shadowOffsetY = Math.sin((layer.effectAngle ?? 45) * Math.PI / 180) * (layer.effectDistance ?? 4) * strength * scale
          } else if (['Neon Glow','Soft Glow','Outer Glow','Inner Glow','Rainbow Glow','Electric Glow','Golden Glow','Holographic Glow','Neon Outline'].includes(effect)) {
            ctx.shadowColor = effect === 'Golden Glow' ? '#f59e0b' : effect === 'Rainbow Glow' || effect === 'Holographic Glow' ? '#e879f9' : effectColor; ctx.shadowBlur = (layer.effectBlur ?? 8) * strength * scale
          } else if (['Echo','Ghost','Motion Blur','Glitch','RGB Split','Pixel','Retro','Comic'].includes(effect)) {
            ctx.shadowColor = effectColor; ctx.shadowBlur = effect === 'Motion Blur' ? 7 * strength : 2 * strength; ctx.shadowOffsetX = effect === 'Motion Blur' ? 7 * strength : 3 * strength; ctx.shadowOffsetY = effect === 'Retro' || effect === 'Comic' ? 3 * strength : 0
          }
          if (!characterDefinition?.characterEffect && ['Outline','Double Outline','Triple Stroke','Neon Outline','Gradient Stroke','Hollow Text','Comic'].includes(effect)) {
            ctx.lineWidth = Math.max(1, (effect === 'Triple Stroke' ? 3 : 1.8) * strength * scale); ctx.strokeStyle = effectColor
            ctx.strokeText(line, textX, y + index * lineHeight, maxWidth)
            if (effect === 'Double Outline' || effect === 'Triple Stroke') { ctx.lineWidth = Math.max(1, scale); ctx.strokeStyle = secondEffectColor; ctx.strokeText(line, textX, y + index * lineHeight, maxWidth) }
            if (effect === 'Hollow Text') { ctx.shadowBlur = 0; return }
          }
          if (['Metallic','Hologram'].includes(effect)) {
            const gradient = ctx.createLinearGradient(x, y, x + maxWidth, y + lineHeight)
            if (effect === 'Hologram') { gradient.addColorStop(0,'#ff4d6d'); gradient.addColorStop(.22,'#ffb703'); gradient.addColorStop(.45,'#80ed99'); gradient.addColorStop(.68,'#4cc9f0'); gradient.addColorStop(.85,'#9b5de5'); gradient.addColorStop(1,'#ff4d6d') }
            else { gradient.addColorStop(0,effectColor); gradient.addColorStop(.5,secondEffectColor); gradient.addColorStop(1,effectColor) }
            ctx.fillStyle = gradient
          }
          if (effect === 'Emboss') { ctx.shadowColor = 'rgba(255,255,255,.8)'; ctx.shadowOffsetX = -1*scale; ctx.shadowOffsetY = -1*scale; ctx.shadowBlur = 1*scale }
          if (effect === 'Engrave') { ctx.shadowColor = 'rgba(0,0,0,.8)'; ctx.shadowOffsetX = -1*scale; ctx.shadowOffsetY = -1*scale; ctx.shadowBlur = 1*scale }
          if (!characterDefinition?.characterEffect && (effect === 'Glitch' || effect === 'RGB Split')) { ctx.save(); ctx.globalAlpha *= .55; ctx.fillStyle = effect === 'Glitch' ? '#ff1744' : '#ff3030'; ctx.fillText(line, textX - 2*scale, y + index * lineHeight, maxWidth); ctx.fillStyle = '#00d9ff'; ctx.fillText(line, textX + 2*scale, y + index * lineHeight, maxWidth); ctx.restore() }
          if (!characterDefinition?.characterEffect && (effect === 'Echo' || effect === 'Ghost' || effect === 'Long Shadow' || effect === '3D Extrude')) { ctx.save(); ctx.globalAlpha *= .32; ctx.fillStyle = effectColor; for(let step=4;step>=1;step--) ctx.fillText(line,textX+step*scale,y+index*lineHeight+step*scale,maxWidth); ctx.restore() }
            if (wordDefinition?.wordEffect && animationSample) {
              const tokens = line.match(/\S+|\s+/g) || []
              const measuredLine = ctx.measureText(line).width
              let cursor = layer.align === 'left' ? textX : layer.align === 'right' ? textX + maxWidth - measuredLine : textX + (maxWidth - measuredLine) / 2
              let lineIndex = index
              tokens.forEach(token => {
                if (/^\s+$/.test(token)) { cursor += ctx.measureText(token).width; return }
                const wordWidth = ctx.measureText(token).width
                const motion = sampleWordMotion({ effect: wordDefinition.wordEffect!, progress: animationSample.progress, index: wordOffset++, count: Math.max(1, wordCount), lineIndex, lineCount: formattedText.split('\\n').length, intensity: layer.animation?.intensity ?? 1 })
                ctx.save()
                ctx.globalAlpha *= motion.opacity
                ctx.textAlign = 'left'
                ctx.textBaseline = 'top'
                ctx.translate(cursor + wordWidth / 2 + motion.x * scale, y + index * lineHeight + lineHeight / 2 + motion.y * scale)
                ctx.rotate(motion.rotate * Math.PI / 180)
                ctx.transform(1, 0, Math.tan(motion.rotateX * Math.PI / 180), 1, 0, 0)
                ctx.scale(motion.scale, motion.scale)
                if (typeof ctx.filter === 'string' && motion.blur > 0) ctx.filter = 'blur(' + motion.blur * scale + 'px)'
                if (motion.clip < 1) { ctx.beginPath(); ctx.rect(-wordWidth / 2, -lineHeight / 2, wordWidth * motion.clip, lineHeight * 2); ctx.clip() }
                if (motion.opacity > .001) ctx.fillText(token, -wordWidth / 2, lineHeight * .1)
                ctx.restore()
                cursor += wordWidth
              })
              characterOffset += splitStudioGraphemes(line).length + 1
            } else if (characterDefinition?.characterEffect && animationSample) {
              const glyphs=splitStudioGraphemes(line),widths=glyphs.map(g=>ctx.measureText(g).width),natural=widths.reduce((s,w)=>s+w,0)+Math.max(0,glyphs.length-1)*animationSample.letterSpacing*scale,fit=natural>maxWidth&&natural>0?maxWidth/natural:1,lineWidth=natural*fit
              let cursor=layer.align==='left'?textX:layer.align==='right'?textX+maxWidth-lineWidth:textX+(maxWidth-lineWidth)/2
              glyphs.forEach((glyph,glyphIndex)=>{const motion=sampleCharacterMotion({effect:characterDefinition.characterEffect!,progress:animationSample.motionProgress,index:characterOffset+glyphIndex,count:characterList.length,intensity:layer.animation?.intensity??1}),w=widths[glyphIndex]*fit;ctx.save();ctx.globalAlpha*=motion.opacity;ctx.textAlign='left';ctx.textBaseline='top';ctx.translate(cursor+w/2+motion.translateX*scale,y+index*lineHeight+lineHeight/2+motion.translateY*scale);ctx.rotate(motion.rotate*Math.PI/180);ctx.scale(motion.scaleX*fit,motion.scaleY);if(typeof ctx.filter==='string'&&motion.blur>0)ctx.filter='blur('+motion.blur*scale+'px)';if(motion.clipProgress<1){ctx.beginPath();ctx.rect(-widths[glyphIndex]/2,-lineHeight*.5,widths[glyphIndex]*motion.clipProgress,lineHeight*2);ctx.clip()}if(motion.opacity>.001){if(['Outline','Double Outline','Triple Stroke','Neon Outline','Gradient Stroke','Hollow Text','Comic'].includes(effect)){ctx.strokeStyle=effectColor;ctx.lineWidth=Math.max(1,(effect==='Triple Stroke'?3:1.8)*strength*scale);ctx.strokeText(glyph,-widths[glyphIndex]/2,lineHeight*.1)}ctx.fillText(glyph,-widths[glyphIndex]/2,lineHeight*.1)};ctx.restore();cursor+=w+animationSample.letterSpacing*scale*fit});characterOffset+=glyphs.length+1
            } else {ctx.fillText(line,textX,y+index*lineHeight,maxWidth);characterOffset+=splitStudioGraphemes(line).length+1}
            if (layer.underline || layer.strikethrough) {
              const measured = Math.min(maxWidth, ctx.measureText(line).width)
              const startX = layer.align === 'left' ? x : layer.align === 'right' ? x + maxWidth - measured : x + (maxWidth - measured) / 2
              const thickness = Math.max(1, scale)
              if (layer.underline) ctx.fillRect(startX, y + index * lineHeight + lineHeight - thickness, measured, thickness)
              if (layer.strikethrough) ctx.fillRect(startX, y + index * lineHeight + lineHeight * 0.55, measured, thickness)
            }
          })
          ctx.restore()
        }
        ctx.restore()
      }
      const drawVideoFrame = (video: HTMLVideoElement, timelineTime: number) => {
        ctx.fillStyle = '#000000'
        ctx.fillRect(0, 0, canvas.width, canvas.height)
        const scale = Math.min(canvas.width / video.videoWidth, canvas.height / video.videoHeight)
        const width = video.videoWidth * scale
        const height = video.videoHeight * scale
        ctx.drawImage(video, (canvas.width - width) / 2, (canvas.height - height) / 2, width, height)
        drawElementOverlays(timelineTime)
        drawTitle(timelineTime)
      }
      recorder.start(1000)
      let timelineCursor = 0
      const orderedClips = [...clips].sort((a, b) => a.timelineStart - b.timelineStart)
      const syncMusic = (timelineTime: number) => {
        if (!musicElement || !audio) return
        const elapsed = timelineTime - audio.timelineStart
        const active = elapsed >= 0 && elapsed < audio.trimEnd - audio.trimStart
        if (active) {
          const target = audio.trimStart + elapsed
          if (Math.abs(musicElement.currentTime - target) > 0.35) musicElement.currentTime = target
          if (musicElement.paused) void musicElement.play().catch(() => undefined)
        } else if (!musicElement.paused) musicElement.pause()
      }
      for (let index = 0; index < orderedClips.length; index++) {
        const clip = orderedClips[index]
        if (clip.timelineStart > timelineCursor) {
          const gapStart = timelineCursor
          const gapDuration = clip.timelineStart - gapStart
          const gapStartedAt = performance.now()
          await new Promise<void>(resolve => {
            const frame = (now: number) => {
              const elapsed = Math.min(gapDuration, (now - gapStartedAt) / 1000)
              const timelineTime = quantizeStudioTime(gapStart + elapsed)
              ctx.fillStyle = '#000000'
              ctx.fillRect(0, 0, canvas.width, canvas.height)
              drawElementOverlays(timelineTime)
              drawTitle(timelineTime)
              syncMusic(timelineTime)
              setExportProgress(Math.min(99, Math.round((timelineTime / Math.max(1, projectEnd)) * 100)))
              if (elapsed >= gapDuration) resolve()
              else animationFrame = requestAnimationFrame(frame)
            }
            animationFrame = requestAnimationFrame(frame)
          })
          timelineCursor = clip.timelineStart
        }
        if (clip.kind === 'image') {
          const image = new Image()
          image.src = clip.url
          await new Promise<void>((resolve, reject) => { image.onload = () => resolve(); image.onerror = () => reject(new Error('Could not load photo clip: ' + clip.name)) })
          const durationMs = Math.max(100, (clip.trimEnd - clip.trimStart) * 1000)
          const start = performance.now()
          await new Promise<void>(resolve => {
            const frame = (now: number) => {
              ctx.fillStyle = '#000000'
              ctx.fillRect(0, 0, canvas.width, canvas.height)
              const scale = Math.min(canvas.width / image.width, canvas.height / image.height)
              const width = image.width * scale
              const height = image.height * scale
              ctx.drawImage(image, (canvas.width - width) / 2, (canvas.height - height) / 2, width, height)
              const timelineTime = quantizeStudioTime(clip.timelineStart + Math.min(durationMs / 1000, (now - start) / 1000))
              drawElementOverlays(timelineTime)
              drawTitle(timelineTime)
              syncMusic(timelineTime)
              setExportProgress(Math.min(99, Math.round((timelineTime / Math.max(1, projectEnd)) * 100)))
              if (now - start >= durationMs) { timelineCursor = Math.max(timelineCursor, clip.timelineStart + durationMs / 1000); resolve() }
              else animationFrame = requestAnimationFrame(frame)
            }
            animationFrame = requestAnimationFrame(frame)
          })
        } else {
          const video = exportVideos.get(clip.id) || document.createElement('video')
          if (!exportVideos.has(clip.id)) {
            video.crossOrigin = 'anonymous'
            video.src = clip.url
            video.muted = true
            video.playsInline = true
            video.preload = 'auto'
            await new Promise<void>((resolve, reject) => {
              video.onloadedmetadata = () => resolve()
              video.onerror = () => reject(new Error('Could not load video clip: ' + clip.name))
            })
          }
          video.currentTime = clip.trimStart
          await new Promise<void>(resolve => { video.onseeked = () => resolve() })
          await video.play()
          await new Promise<void>((resolve, reject) => {
            const frame = () => {
              const timelineTime = quantizeStudioTime(clip.timelineStart + Math.min(clip.trimEnd - clip.trimStart, video.currentTime - clip.trimStart))
              if (video.readyState >= 2 && video.videoWidth > 0) drawVideoFrame(video, timelineTime)
              syncMusic(timelineTime)
              setExportProgress(Math.min(99, Math.round((timelineTime / Math.max(1, projectEnd)) * 100)))
              if (video.currentTime >= clip.trimEnd || video.ended) { video.pause(); resolve(); return }
              animationFrame = requestAnimationFrame(frame)
            }
            video.onerror = () => reject(new Error('Playback failed while exporting: ' + clip.name))
            animationFrame = requestAnimationFrame(frame)
          })
          video.pause()
          timelineCursor = Math.max(timelineCursor, clip.timelineStart + clip.trimEnd - clip.trimStart)
          video.removeAttribute('src')
          video.load()
        }
      }
      // Text layers and music may extend beyond the final media clip. Render that
      // remaining project interval instead of truncating the export at the last clip.
      if (projectEnd > timelineCursor + 1 / (STUDIO_FRAME_RATE * 2)) {
        const tailStart = timelineCursor
        const tailDuration = projectEnd - tailStart
        const tailStartedAt = performance.now()
        await new Promise<void>(resolve => {
          const frame = (now: number) => {
            const elapsed = Math.min(tailDuration, (now - tailStartedAt) / 1000)
            const timelineTime = elapsed >= tailDuration ? projectEnd : quantizeStudioTime(tailStart + elapsed)
            ctx.fillStyle = '#000000'
            ctx.fillRect(0, 0, canvas.width, canvas.height)
            drawElementOverlays(timelineTime)
            drawTitle(timelineTime)
            syncMusic(timelineTime)
            setExportProgress(Math.min(99, Math.round((timelineTime / Math.max(1, projectEnd)) * 100)))
            if (elapsed >= tailDuration) resolve()
            else animationFrame = requestAnimationFrame(frame)
          }
          animationFrame = requestAnimationFrame(frame)
        })
      }
      if (recorder.state !== 'inactive') recorder.stop()
      const blob = await stopped
      if (!blob.size) throw new Error('The exported video was empty. Please try again.')
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      const extension = blob.type.includes('mp4') ? 'mp4' : 'webm'
      link.download = (projectName || 'socialens-video').replace(/[^a-z0-9-_]+/gi, '-').slice(0, 60) + '.' + extension
      document.body.appendChild(link)
      link.click()
      link.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 60000)
      setExportProgress(100)
      setNotice('Video export complete. Your ' + extension.toUpperCase() + ' file is ready.')
    } catch (cause) {
      if (recorder && recorder.state !== 'inactive') recorder.stop()
      setError(cause instanceof Error ? cause.message : 'Video export failed. Please try again.')
    } finally {
      if (animationFrame) cancelAnimationFrame(animationFrame)
      if (musicElement) { musicElement.pause(); musicElement.removeAttribute('src'); musicElement.load() }
      exportVideos.forEach(video => { video.pause(); video.removeAttribute('src'); video.load() })
      exportElementVideos.forEach(video => { video.pause(); video.removeAttribute('src'); video.load() })
      exportOldTvRenderer.dispose()
      exportRippleRenderer.dispose()
      if (audioContext) await audioContext.close().catch(() => undefined)
      exportStream?.getTracks().forEach(track => track.stop())
      exportStream = null
      exportRenderActiveRef.current = false
      setExporting(false)
    }
  }

  return (
    <main className="fixed inset-0 z-[70] flex min-h-0 flex-col select-none overflow-hidden bg-[#080a13] pt-[env(safe-area-inset-top)] text-white">
      {timelineDragPreview && <div aria-hidden="true" className={'pointer-events-none fixed z-[120] flex h-[36px] items-center overflow-hidden rounded-md border px-2 text-[10px] font-semibold shadow-2xl opacity-95 ' + (timelineDragPreview.kind === 'image' ? 'border-sky-200 bg-sky-600/90 text-white' : 'border-violet-200 bg-violet-600/90 text-white')} style={{ left: timelineDragPreview.x - Math.min(timelineDragPreview.width, 360) / 2, top: timelineDragPreview.y + 2, width: timelineDragPreview.width, maxWidth: 'min(360px, 70vw)', boxShadow: '0 8px 28px rgba(0,0,0,.55)' }}><span className="mr-1 shrink-0">⠿</span><span className="truncate">{timelineDragPreview.kind === 'image' ? 'Photo' : 'Video'} · {timelineDragPreview.label}</span></div>}
      <header className="z-30 flex h-[62px] min-h-[62px] shrink-0 items-center justify-between border-b border-white/[0.09] bg-[#0c0f1d] px-3 sm:px-5">
        <div className="flex min-w-0 items-center gap-3">
          <button type="button" onClick={() => { if (window.history.length > 1) window.history.back(); else window.location.assign('/studio') }} aria-label="Back to Studio" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-400 transition hover:bg-white/[0.06] hover:text-white"><ArrowLeft className="h-4 w-4" /></button>
          <img src="/images/socialens-studio-logo.png" alt="SociaLens Studio" className="h-9 w-9 shrink-0 object-contain" />
          <div className="hidden min-w-0 sm:block"><p className="truncate text-sm font-extrabold tracking-tight"><span className="text-white">SociaLens</span> <span className="bg-gradient-to-r from-fuchsia-400 to-violet-400 bg-clip-text text-transparent">Studio</span></p><p className="text-[9px] text-slate-500">Video editor</p></div>
          <div className="mx-2 hidden h-8 w-px bg-white/10 lg:block" />
          <div className="min-w-0 max-w-[180px] border-l border-white/10 pl-3 sm:max-w-[260px]"><p className="truncate text-xs font-semibold text-slate-200">{projectName || 'Untitled video project'}</p><p className="mt-0.5 flex items-center gap-1.5 text-[9px] text-slate-500"><span className="h-1.5 w-1.5 rounded-full bg-emerald-400" /> {saveStatus}</p></div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <span className="hidden items-center gap-1.5 rounded-full border border-emerald-400/15 bg-emerald-400/[0.06] px-3 py-2 text-[10px] text-emerald-200 md:flex"><Check className="h-3.5 w-3.5" /> {saveStatus === 'All changes saved' ? 'Saved' : saveStatus}</span>
          <button type="button" disabled={exporting || !clips.length} onClick={() => void exportVideo()} className="inline-flex h-9 items-center gap-2 rounded-lg bg-gradient-to-r from-violet-600 to-fuchsia-600 px-4 text-[11px] font-bold shadow-lg shadow-violet-950/30 transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40">{exporting ? 'Exporting ' + exportProgress + '%' : <><DownloadIcon /> Export</>}</button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <nav className="z-20 hidden w-[76px] shrink-0 flex-col items-center gap-2 border-r border-white/[0.08] bg-[#0d1020] py-3 md:flex">
          <button type="button" onClick={() => setActivePanel('media')} className={'flex w-[60px] flex-col items-center gap-1.5 rounded-xl px-1 py-3 text-[9px] font-semibold transition ' + (activePanel === 'media' ? 'bg-gradient-to-b from-violet-600 to-fuchsia-600 text-white shadow-lg shadow-violet-950/40' : 'text-slate-400 hover:bg-white/[0.05] hover:text-white')}><FolderOpen className="h-5 w-5" />Media</button>
          <button type="button" onClick={() => setActivePanel('text')} className={'flex w-[60px] flex-col items-center gap-1.5 rounded-xl px-1 py-3 text-[9px] font-semibold transition ' + (activePanel === 'text' ? 'bg-gradient-to-b from-violet-600 to-fuchsia-600 text-white shadow-lg shadow-violet-950/40' : 'text-slate-400 hover:bg-white/[0.05] hover:text-white')}><Type className="h-5 w-5" />Text</button>
          <button type="button" onClick={() => setActivePanel('audio')} className={'flex w-[60px] flex-col items-center gap-1.5 rounded-xl px-1 py-3 text-[9px] font-semibold transition ' + (activePanel === 'audio' ? 'bg-gradient-to-b from-violet-600 to-fuchsia-600 text-white shadow-lg shadow-violet-950/40' : 'text-slate-400 hover:bg-white/[0.05] hover:text-white')}><Music2 className="h-5 w-5" />Audio</button>
          <div className="mt-auto flex flex-col items-center gap-1 pb-2"><span className="text-[8px] text-slate-600">SOCIALENS</span><span className="h-1 w-1 rounded-full bg-fuchsia-400" /></div>
        </nav>

        <aside className={(activePanel === 'position' || activePanel === 'element-position' || activePanel === 'element-animation' || activePanel === 'element-color' || activePanel === 'stroke-style' || activePanel === 'corner-rounding' || activePanel === 'eraser' || activePanel === 'object-eraser' || activePanel === 'background-eraser' || activePanel === 'replace' || activePanel === 'edit' || activePanel === 'edit-tools' || activePanel === 'adjust' || activePanel === 'crop' || activePanel === 'speed' || activePanel === 'trim' || activePanel === 'ai-edit' || activePanel === 'customize' || activePanel === 'customize-sketch' || activePanel === 'customize-drawing' || activePanel === 'customize-3d' || activePanel === 'customize-anime' || activePanel === 'customize-pixel-art' || activePanel === 'customize-text-art' || activePanel === 'customize-one-line' || activePanel === 'customize-realistic' || activePanel === 'enhance' || activePanel === 'blur' || activePanel === 'ai-blur' || activePanel === 'auto-focus' || activePanel === 'face-retouch' || activePanel === 'background-replace' ? 'fixed inset-x-3 bottom-[calc(12px+env(safe-area-inset-bottom))] top-[calc(58px+env(safe-area-inset-top))] z-[90] flex w-auto overflow-hidden rounded-2xl border border-white/10 shadow-2xl lg:relative lg:inset-auto lg:z-20 lg:w-[260px] lg:rounded-none lg:border-0 lg:shadow-none' : 'hidden w-[260px] lg:flex') + ' shrink-0 flex-col border-r border-white/[0.08] bg-[#0d1020]'}>
          <div className={(activePanel === 'replace' && replaceDedicatedView ? 'hidden ' : '') + 'border-b border-white/[0.07] px-4 py-4'}>
            <div className="flex items-center justify-between"><h2 className="text-[12px] font-bold text-white">{activePanel === 'media' ? 'Project media' : activePanel === 'text' ? 'Text editor' : activePanel === 'audio' ? 'Audio library' : activePanel === 'effects' ? 'Text effects' : activePanel === 'position' ? 'Text position' : activePanel === 'element-position' ? 'Element position' : activePanel === 'element-animation' ? 'Element animations' : activePanel === 'element-color' ? 'Element colour' : activePanel === 'stroke-style' ? 'Stroke Style' : activePanel === 'corner-rounding' ? 'Corner Rounding' : activePanel === 'eraser' ? 'Eraser' : activePanel === 'object-eraser' ? 'Object Eraser' : activePanel === 'background-eraser' ? 'Background Eraser' : activePanel === 'blur' ? 'Blur' : activePanel === 'ai-blur' ? 'AI Blur' : activePanel === 'auto-focus' ? 'Auto Focus' : activePanel === 'face-retouch' ? 'Face Retouch' : activePanel === 'replace' ? 'Replace element' : activePanel === 'edit' ? 'Edit element' : activePanel === 'edit-tools' ? 'Tools' : activePanel === 'adjust' ? 'Adjust' : activePanel === 'crop' ? 'Crop' : activePanel === 'speed' ? 'Video Speed' : activePanel === 'trim' ? 'Trim video' : activePanel === 'ai-edit' ? 'Edit with AI' : activePanel === 'customize' ? 'Customize' : activePanel === 'customize-sketch' ? 'Customize your element in Sketch' : activePanel === 'customize-drawing' ? 'Customize your element in Drawing' : activePanel === 'customize-3d' ? 'Customize your element in 3D' : activePanel === 'customize-anime' ? 'Customize your element in Anime' : activePanel === 'customize-pixel-art' ? 'Customize your element in Pixel Art' : activePanel === 'customize-text-art' ? 'Customize your element in Text Art' : activePanel === 'customize-one-line' ? 'Customize your element in One Line' : activePanel === 'customize-realistic' ? 'Customize your element in Realistic' : activePanel === 'background-replace' ? 'Background Replace' : activePanel === 'enhance' ? 'Enhance' : 'Text animations'}</h2>{activePanel !== 'animation' && activePanel !== 'element-color' && activePanel !== 'stroke-style' && activePanel !== 'corner-rounding' && activePanel !== 'eraser' && activePanel !== 'object-eraser' && activePanel !== 'background-eraser' && activePanel !== 'replace' && activePanel !== 'adjust' && activePanel !== 'crop' && activePanel !== 'speed' && activePanel !== 'trim' && activePanel !== 'ai-edit' && activePanel !== 'enhance' && activePanel !== 'blur' && activePanel !== 'ai-blur' && activePanel !== 'auto-focus' && activePanel !== 'face-retouch' && activePanel !== 'background-replace' && <span className="rounded-md border border-white/10 bg-white/[0.04] px-2 py-1 text-[9px] text-slate-500">{activePanel === 'media' ? clips.length + ' clips' : activePanel === 'audio' ? (audio ? '1 track' : '0 tracks') : activePanel === 'effects' ? '40 effects' : (activePanel === 'position' || activePanel === 'element-position' || activePanel === 'element-animation') ? 'PX controls' : ''}</span>}{(activePanel === 'position' || activePanel === 'element-position' || activePanel === 'element-animation' || activePanel === 'element-color' || activePanel === 'stroke-style' || activePanel === 'corner-rounding' || activePanel === 'eraser' || activePanel === 'object-eraser' || activePanel === 'background-eraser' || activePanel === 'replace' || activePanel === 'edit' || activePanel === 'edit-tools' || activePanel === 'adjust' || activePanel === 'crop' || activePanel === 'speed' || activePanel === 'trim' || activePanel === 'ai-edit' || activePanel === 'customize' || activePanel === 'customize-sketch' || activePanel === 'customize-drawing' || activePanel === 'customize-3d' || activePanel === 'customize-anime' || activePanel === 'customize-pixel-art' || activePanel === 'customize-text-art' || activePanel === 'customize-one-line' || activePanel === 'customize-realistic' || activePanel === 'enhance' || activePanel === 'auto-focus' || activePanel === 'face-retouch' || activePanel === 'background-replace') && <button type="button" onClick={() => setActivePanel('media')} aria-label="Close element panel" className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 lg:hidden"><X className="h-4 w-4" /></button>}</div>
            <p className="mt-1 text-[9px] text-slate-500">{activePanel === 'media' ? 'Import and manage your video and photo clips.' : activePanel === 'text' ? 'Edit the text currently shown on your canvas.' : activePanel === 'audio' ? 'Add a music track and control its volume.' : activePanel === 'animation' ? 'Explore motion families for the selected text layer.' : activePanel === 'position' ? 'Set exact placement and align text to the canvas.' : activePanel === 'element-position' ? 'Set exact placement and align your element to the canvas.' : activePanel === 'element-animation' ? 'Animate the selected image or video with professional motion.' : activePanel === 'element-color' ? 'Choose a colour for the selected canvas element.' : activePanel === 'stroke-style' ? 'Choose an outline style, thickness and colour for the selected element.' : activePanel === 'corner-rounding' ? 'Soften the corners of your selected image or video.' : activePanel === 'eraser' ? 'Choose an erasing tool for your selected image element.' : activePanel === 'object-eraser' ? 'Select objects to remove from your image.' : activePanel === 'background-eraser' ? 'Remove the background from your selected photo.' : activePanel === 'replace' ? 'Replace the selected canvas element with a photo or video from your device.' : activePanel === 'edit' ? 'Explore editing tools for your selected element.' : activePanel === 'edit-tools' ? 'Choose a tool to edit your element.' : activePanel === 'adjust' ? 'Fine-tune the appearance of your selected element.' : activePanel === 'crop' ? 'Crop, flip and rotate your image.' : activePanel === 'speed' ? 'Change the playback speed of the selected video element.' : activePanel === 'trim' ? 'Preview the selected video and trim its source range from either end.' : activePanel === 'ai-edit' ? 'Describe an image edit and preview the result before applying it.' : activePanel === 'customize' ? 'Explore visual styles for your selected element.' : activePanel === 'customize-sketch' ? 'Transform your element into a hand-drawn sketch while preserving its shape.' : activePanel === 'customize-drawing' ? 'Transform your element into a hand-made drawing while preserving its shape.' : activePanel === 'customize-3d' ? 'Transform your element into a dimensional 3D render while preserving its shape.' : activePanel === 'customize-anime' ? 'Transform your element into a polished Anime illustration while preserving its identity.' : activePanel === 'customize-pixel-art' ? 'Transform your element into crisp, grid-based Pixel Art while preserving its identity.' : activePanel === 'customize-text-art' ? 'Transform your element into expressive typographic artwork while preserving its identity.' : activePanel === 'customize-one-line' ? 'Transform your element into a clean continuous-line illustration while preserving its identity.' : activePanel === 'customize-realistic' ? 'Turn any source image into a natural, lifelike human photograph.' : activePanel === 'ai-blur' ? 'Brush an area and let Bria AI blur only that selection.' : activePanel === 'auto-focus' ? 'Keep the main subject sharp and softly blur the background.' : activePanel === 'face-retouch' ? 'Retouch eyes, skin, lips and hair naturally on your selected photo.' : activePanel === 'background-replace' ? 'Describe a new scene and let Bria replace only the background.' : 'Style the appearance of your selected text.'}</p>
          </div>

          {activePanel === 'element-color' && <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden p-4">
            {selectedElement?.kind === 'image' ? <>
              <section>
                <div className="mb-2 flex items-center justify-between"><h3 className="text-[11px] font-bold text-slate-100">Image colours</h3><span className="text-[9px] text-slate-500">{elementPalette.length} detected</span></div>
                <p className="mb-3 truncate text-[9px] text-slate-400">{selectedElement.name}</p>
                {selectedElement.kind === 'image' ? <>
                  <div className="grid grid-cols-5 gap-2">
                    {elementPalette.map(color => { const replacement = (selectedElement.colorReplacements || []).find(item => item.source.toLowerCase() === color.toLowerCase()); const swatchColor = replacement?.target || color; return <button key={color} type="button" aria-label={'Select source colour ' + color} title={replacement ? color + ' replaced with ' + replacement.target : 'Replace ' + color} onClick={() => { setSelectedSourceColor(color); setCustomElementColor(replacement?.target || color) }} className={'relative h-9 rounded-lg border-2 transition hover:scale-105 ' + (selectedSourceColor === color ? 'border-white ring-2 ring-fuchsia-400/60' : 'border-white/15')} style={{ backgroundColor: swatchColor }}><span className="absolute bottom-0.5 right-1 text-[7px] font-bold text-white drop-shadow">{replacement ? '✓' : ''}</span></button> })}
                  </div>
                  {!elementPalette.length && <p className="mt-2 text-[9px] text-amber-300">Could not read this image palette. Make sure the photo asset is accessible.</p>}
                  <p className="mt-3 text-[9px] leading-4 text-slate-400">{selectedSourceColor ? 'Selected source: ' + selectedSourceColor + '. Choose its replacement below.' : 'Select an original image colour to replace only that colour.'}</p>
                </> : <p className="text-[9px] leading-4 text-amber-300">Individual colour replacement is currently supported for photo elements. Video colour sampling is not included in this step.</p>}
              </section>
              {selectedElement.kind === 'image' && <section className="rounded-xl border border-white/[0.08] bg-white/[0.025] p-3">
                <h3 className="mb-3 text-[10px] font-bold text-slate-200">Replace with</h3>
                <div className="flex items-center gap-3">
                  <input aria-label="Choose replacement colour" type="color" value={customElementColor} onChange={event => setCustomElementColor(event.target.value)} className="h-11 w-14 cursor-pointer rounded-lg border border-white/10 bg-transparent p-1" />
                  <label className="min-w-0 flex-1 text-[9px] text-slate-400">HEX
                    <input aria-label="Replacement colour HEX value" type="text" value={customElementColor} maxLength={7} onChange={event => setCustomElementColor(event.target.value)} className="mt-1 h-9 w-full rounded-md border border-white/10 bg-[#080c18] px-2 text-[11px] font-semibold uppercase text-white outline-none focus:border-fuchsia-400/50" />
                  </label>
                </div>
                <button type="button" disabled={!selectedSourceColor || !/^#[0-9a-fA-F]{6}$/.test(customElementColor)} onClick={() => { if (selectedSourceColor) updateElementColorReplacement(selectedElement.id, selectedSourceColor, customElementColor) }} className="mt-3 w-full rounded-lg bg-gradient-to-r from-violet-600 to-fuchsia-600 py-2.5 text-[10px] font-bold text-white disabled:cursor-not-allowed disabled:opacity-40">Apply colour replacement</button>
                <div className="mt-3">
                  <h4 className="mb-2 text-[9px] font-semibold text-slate-300">Quick colours</h4>
                  <div className="grid grid-cols-5 gap-2">
                    {STUDIO_REPLACEMENT_SWATCHES.map(color => <button key={color} type="button" aria-label={'Replace selected colour with ' + color} title={color} disabled={!selectedSourceColor} onClick={() => { if (selectedSourceColor) { setCustomElementColor(color); updateElementColorReplacement(selectedElement.id, selectedSourceColor, color) } }} className="h-8 rounded-lg border border-white/20 shadow-sm transition hover:scale-105 disabled:cursor-not-allowed disabled:opacity-40" style={{ backgroundColor: color }} />)}
                  </div>
                </div>
                <button type="button" onClick={() => { setElements(items => items.map(item => item.id === selectedElement.id ? {...item,color:undefined,colorStrength:0.72,colorReplacements:[]} : item)); setSelectedSourceColor(null) }} className="mt-3 w-full rounded-lg border border-white/10 py-2 text-[9px] font-semibold text-slate-300 transition hover:bg-white/[0.06]">Reset all colour changes</button>
              </section>}
            </> : <div className="rounded-xl border border-dashed border-white/10 p-5 text-center text-[10px] text-slate-400">Select an image or video element on the canvas first.</div>}
          </div>}

          {activePanel === 'edit' && <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden p-4">
            {selectedElement?.kind === 'video' ? <div className="flex min-h-0 w-full flex-col items-stretch gap-2 overflow-visible">
              <button type="button" onClick={() => setActivePanel('adjust')} className="flex w-full items-center gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-3 text-left transition hover:border-fuchsia-400/40 hover:bg-fuchsia-500/[0.06]"><span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-fuchsia-300/30 bg-gradient-to-br from-violet-500/20 to-fuchsia-500/20 text-fuchsia-200"><SlidersHorizontal className="h-5 w-5" /></span><span className="text-[11px] font-semibold text-slate-200">Adjust</span></button>
              <button type="button" onClick={() => { setCropReturnPanel('edit'); setActivePanel('crop') }} className="flex w-full items-center gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-3 text-left transition hover:border-fuchsia-400/40 hover:bg-fuchsia-500/[0.06]"><span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-fuchsia-300/30 bg-gradient-to-br from-violet-500/20 to-fuchsia-500/20 text-fuchsia-200"><Crop className="h-5 w-5" /></span><span className="text-[11px] font-semibold text-slate-200">Crop</span></button>
              <button type="button" onClick={() => { setBlurReturnPanel('edit'); setBlurError(''); setBlurPoints([]); setActivePanel('blur') }} className="flex w-full items-center gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-3 text-left transition hover:border-fuchsia-400/40 hover:bg-fuchsia-500/[0.06]"><span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-fuchsia-300/30 bg-gradient-to-br from-violet-500/20 to-fuchsia-500/20 text-fuchsia-200"><Blend className="h-5 w-5" /></span><span className="text-[11px] font-semibold text-slate-200">Blur</span></button>
              <button type="button" onClick={() => setActivePanel('speed')} className="flex w-full items-center gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-3 text-left transition hover:border-fuchsia-400/40 hover:bg-fuchsia-500/[0.06]"><span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-fuchsia-300/30 bg-gradient-to-br from-violet-500/20 to-fuchsia-500/20 text-fuchsia-200"><Gauge className="h-5 w-5" /></span><span className="flex-1 text-[11px] font-semibold text-slate-200">Speed</span><span className="text-[9px] tabular-nums text-fuchsia-200">{Number(normalizeStudioVideoPlaybackRate(selectedElement.playbackRate).toFixed(2))}×</span></button>
              <button type="button" onClick={openVideoTrimPanel} className="flex w-full items-center gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-3 text-left transition hover:border-fuchsia-400/40 hover:bg-fuchsia-500/[0.06]"><span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-fuchsia-300/30 bg-gradient-to-br from-violet-500/20 to-fuchsia-500/20 text-fuchsia-200"><Scissors className="h-5 w-5" /></span><span className="flex-1 text-[11px] font-semibold text-slate-200">Trim</span><span className="text-[9px] tabular-nums text-slate-500">{formatTime(getElementTimelineDuration(selectedElement))}</span></button>
            </div> : <>
            <section><div className="mb-3 flex items-center justify-between"><h3 className="text-[11px] font-bold text-white">Tool</h3><button type="button" onClick={() => setActivePanel('edit-tools')} className="text-[10px] font-semibold text-fuchsia-300">See more</button></div>
              <div className="flex w-full flex-nowrap items-start gap-2 overflow-x-auto overflow-y-hidden pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                <button type="button" onClick={() => setActivePanel('adjust')} className="flex w-[92px] shrink-0 flex-col items-center gap-2 rounded-xl p-2 text-center transition hover:bg-white/[0.06]"><span className="flex h-14 w-14 items-center justify-center rounded-full border border-fuchsia-300/30 bg-gradient-to-br from-violet-500/20 to-fuchsia-500/20 text-fuchsia-200"><SlidersHorizontal className="h-6 w-6" /></span><span className="text-[10px] font-semibold text-slate-200">Adjust</span></button>
                <button type="button" onClick={() => { setAutoFocusReturnPanel('edit'); setAutoFocusError(''); resetAutoFocusPreview(); setActivePanel('auto-focus') }} className="flex w-[92px] shrink-0 flex-col items-center gap-2 rounded-xl p-2 text-center transition hover:bg-white/[0.06]"><span className="flex h-14 w-14 items-center justify-center rounded-full border border-fuchsia-300/30 bg-gradient-to-br from-violet-500/20 to-fuchsia-500/20 text-fuchsia-200"><Focus className="h-6 w-6"/></span><span className="text-[10px] font-semibold text-slate-200">Auto Focus</span></button>
                 <button type="button" onClick={() => { setObjectEraserReturnPanel('edit'); setObjectEraserError(''); setActivePanel('object-eraser') }} className="flex w-[92px] shrink-0 flex-col items-center gap-2 rounded-xl p-2 text-center transition hover:bg-white/[0.06]"><span className="flex h-14 w-14 items-center justify-center rounded-full border border-fuchsia-300/30 bg-gradient-to-br from-violet-500/20 to-fuchsia-500/20 text-fuchsia-200"><ScanSearch className="h-6 w-6" /></span><span className="text-[10px] font-semibold text-slate-200">Object Eraser</span></button>
                <button type="button" onClick={() => { setBackgroundEraserReturnPanel('edit'); setBackgroundEraserDownloadUrl(null); setBackgroundEraserError(''); setObjectEraserError(''); setActivePanel('background-eraser') }} className="flex w-[92px] shrink-0 flex-col items-center gap-2 rounded-xl p-2 text-center transition hover:bg-white/[0.06]"><span className="flex h-14 w-14 items-center justify-center rounded-full border border-fuchsia-300/30 bg-gradient-to-br from-violet-500/20 to-fuchsia-500/20 text-fuchsia-200"><ImageMinus className="h-6 w-6" /></span><span className="text-[10px] font-semibold text-slate-200">Background Eraser</span></button>
                <button type="button" onClick={() => { setCropReturnPanel('edit'); setActivePanel('crop') }} className="flex w-[92px] shrink-0 flex-col items-center gap-2 rounded-xl p-2 text-center transition hover:bg-white/[0.06]"><span className="flex h-14 w-14 items-center justify-center rounded-full border border-fuchsia-300/30 bg-gradient-to-br from-violet-500/20 to-fuchsia-500/20 text-fuchsia-200"><Crop className="h-6 w-6" /></span><span className="text-[10px] font-semibold text-slate-200">Crop</span></button>
                <button type="button" onClick={() => { setEnhanceError(''); setActivePanel('enhance') }} className="flex w-[92px] shrink-0 flex-col items-center gap-2 rounded-xl p-2 text-center transition hover:bg-white/[0.06]"><span className="flex h-14 w-14 items-center justify-center rounded-full border border-fuchsia-300/30 bg-gradient-to-br from-violet-500/20 to-fuchsia-500/20 text-fuchsia-200"><StudioEnhanceIcon className="h-9 w-9" /></span><span className="text-[10px] font-semibold text-slate-200">Enhance</span></button>
                 <button type="button" onClick={() => { setBlurReturnPanel('edit'); setBlurError(''); setBlurPoints([]); setActivePanel('blur') }} className="flex w-[92px] shrink-0 flex-col items-center gap-2 rounded-xl p-2 text-center transition hover:bg-white/[0.06]"><span className="flex h-14 w-14 items-center justify-center rounded-full border border-fuchsia-300/30 bg-gradient-to-br from-violet-500/20 to-fuchsia-500/20 text-fuchsia-200"><Blend className="h-6 w-6" /></span><span className="text-[10px] font-semibold text-slate-200">Blur</span></button>
                 
                <button type="button" onClick={() => { setAiBlurReturnPanel('edit'); setAiBlurError(''); setAiBlurPoints([]); clearAiBlurPreview(); setActivePanel('ai-blur') }} className="flex w-[92px] shrink-0 flex-col items-center gap-2 rounded-xl p-2 text-center transition hover:bg-white/[0.06]"><span className="flex h-14 w-14 items-center justify-center rounded-full border border-fuchsia-300/30 bg-gradient-to-br from-violet-500/20 to-fuchsia-500/20 text-fuchsia-200"><WandSparkles className="h-6 w-6"/></span><span className="text-[10px] font-semibold text-slate-200">AI Blur</span></button>
                <button type="button" onClick={() => openFaceRetouch('edit')} className="flex w-[92px] shrink-0 flex-col items-center gap-2 rounded-xl p-2 text-center transition hover:bg-white/[0.06]"><span className="flex h-14 w-14 items-center justify-center rounded-full border border-fuchsia-300/30 bg-gradient-to-br from-violet-500/20 to-fuchsia-500/20 text-fuchsia-200"><ScanFace className="h-6 w-6"/></span><span className="text-[10px] font-semibold text-slate-200">Face Retouch</span></button>
                <button type="button" onClick={() => openBackgroundReplace('edit')} className="flex w-[92px] shrink-0 flex-col items-center gap-2 rounded-xl p-2 text-center transition hover:bg-white/[0.06]"><span className="flex h-14 w-14 items-center justify-center rounded-full border border-fuchsia-300/30 bg-gradient-to-br from-violet-500/20 to-fuchsia-500/20 text-fuchsia-200"><ImagePlus className="h-6 w-6" /></span><span className="text-[10px] font-semibold text-slate-200">Background Replace</span></button>
                <button type="button" onClick={() => { resetAiEdit(); setActivePanel('ai-edit') }} className="flex w-[92px] shrink-0 flex-col items-center gap-2 rounded-xl p-2 text-center transition hover:bg-white/[0.06]"><span className="flex h-14 w-14 items-center justify-center rounded-full border border-fuchsia-300/30 bg-gradient-to-br from-violet-500/20 to-fuchsia-500/20 text-fuchsia-200"><img src="/images/aperonix-logo.png" alt="" aria-hidden="true" className="h-9 w-9 object-contain" /></span><span className="text-[10px] font-semibold text-slate-200">Edit with AI</span></button>

              </div>
            </section>

            <section className="shrink-0">
              <div className="mb-3 flex items-center justify-between"><h3 className="text-[11px] font-bold text-white">Customize</h3><button type="button" onClick={() => setActivePanel('customize')} className="text-[10px] font-semibold text-fuchsia-300">See more</button></div>
              <div className="flex w-full flex-nowrap items-start gap-2 overflow-x-auto overflow-y-hidden pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                <button type="button" onClick={() => setActivePanel('customize-sketch')} className="flex w-[92px] shrink-0 flex-col items-center gap-2 rounded-xl p-2 text-center transition hover:bg-white/[0.06]">
                  <span className="flex h-16 w-16 items-center justify-center overflow-hidden rounded-full border border-fuchsia-300/40 bg-[#f8f7f2] shadow-[0_0_18px_rgba(217,70,239,0.12)]"><img src="/studio/customize/sketch/sketch-example.png" alt="Sketch style example" className="h-full w-full rounded-full object-cover" /></span>
                  <span className="text-[10px] font-semibold text-slate-200">Sketch</span>
                </button>
                <button type="button" onClick={() => setActivePanel('customize-drawing')} className="flex w-[92px] shrink-0 flex-col items-center gap-2 rounded-xl p-2 text-center transition hover:bg-white/[0.06]">
                  <span className="relative flex h-16 w-16 items-center justify-center overflow-hidden rounded-full border border-fuchsia-300/40 bg-[#30244e] shadow-[0_0_18px_rgba(217,70,239,0.12)]"><WandSparkles className="absolute h-6 w-6 text-fuchsia-200" /><img src="/studio/customize/drawing/drawing-example.png" alt="Drawing style example" onError={event => { event.currentTarget.style.display = "none" }} className="relative z-10 h-full w-full rounded-full object-cover" /></span>
                  <span className="text-[10px] font-semibold text-slate-200">Drawing</span>
                </button>
                <button type="button" onClick={() => setActivePanel('customize-3d')} className="flex w-[92px] shrink-0 flex-col items-center gap-2 rounded-xl p-2 text-center transition hover:bg-white/[0.06]">
                  <span className="relative flex h-16 w-16 items-center justify-center overflow-hidden rounded-full border border-fuchsia-300/40 bg-[#30244e] shadow-[0_0_18px_rgba(217,70,239,0.12)]"><Box className="absolute h-6 w-6 text-fuchsia-200" /><img src="/studio/customize/3d/3d-example.png" alt="3D style example" onError={event => { event.currentTarget.style.display = "none" }} className="relative z-10 h-full w-full rounded-full object-cover" /></span>
                  <span className="text-[10px] font-semibold text-slate-200">3D</span>
                </button>
                <button type="button" onClick={() => setActivePanel('customize-anime')} className="flex w-[92px] shrink-0 flex-col items-center gap-2 rounded-xl p-2 text-center transition hover:bg-white/[0.06]">
                  <span className="relative flex h-16 w-16 items-center justify-center overflow-hidden rounded-full border border-fuchsia-300/40 bg-[#30244e] shadow-[0_0_18px_rgba(217,70,239,0.12)]"><WandSparkles className="absolute h-6 w-6 text-fuchsia-200" /><img src="/studio/customize/anime/anime-example.png" alt="Anime style example" onError={event => { event.currentTarget.style.display = "none" }} className="relative z-10 h-full w-full rounded-full object-cover" /></span>
                  <span className="text-[10px] font-semibold text-slate-200">Anime</span>
                </button>
                <button type="button" onClick={() => setActivePanel('customize-pixel-art')} className="flex w-[92px] shrink-0 flex-col items-center gap-2 rounded-xl p-2 text-center transition hover:bg-white/[0.06]">
                  <span className="relative flex h-16 w-16 items-center justify-center overflow-hidden rounded-full border border-fuchsia-300/40 bg-[#30244e] shadow-[0_0_18px_rgba(217,70,239,0.12)]"><Grid3X3 className="absolute h-6 w-6 text-fuchsia-200" /><img src="/studio/customize/pixel-art/pixel-art-example.png" alt="Pixel Art style example" onError={event => { event.currentTarget.style.display = "none" }} className="relative z-10 h-full w-full rounded-full object-cover" /></span>
                  <span className="text-[10px] font-semibold text-slate-200">Pixel Art</span>
                </button>
                <button type="button" onClick={() => setActivePanel('customize-text-art')} className="flex w-[92px] shrink-0 flex-col items-center gap-2 rounded-xl p-2 text-center transition hover:bg-white/[0.06]">
                  <span className="flex h-16 w-16 items-center justify-center overflow-hidden rounded-full border border-fuchsia-300/40 bg-[#30244e] shadow-[0_0_18px_rgba(217,70,239,0.12)]"><img src="/studio/customize/text-art/text-art-example.png" alt="Text Art style example" onError={event => { event.currentTarget.style.display = "none" }} className="h-full w-full rounded-full object-cover" /></span>
                  <span className="text-[10px] font-semibold text-slate-200">Text Art</span>
                </button>
                <button type="button" onClick={() => setActivePanel('customize-one-line')} className="flex w-[92px] shrink-0 flex-col items-center gap-2 rounded-xl p-2 text-center transition hover:bg-white/[0.06]">
                  <span className="flex h-16 w-16 items-center justify-center overflow-hidden rounded-full border border-fuchsia-300/40 bg-[#30244e] shadow-[0_0_18px_rgba(217,70,239,0.12)]"><img src="/studio/customize/one-line/one-line-example.webp" alt="One Line style example" onError={event => { event.currentTarget.style.display = "none" }} className="h-full w-full rounded-full object-cover" /></span>
                  <span className="text-[10px] font-semibold text-slate-200">One Line</span>
                </button>
                <button type="button" onClick={() => setActivePanel('customize-realistic')} className="flex w-[92px] shrink-0 flex-col items-center gap-2 rounded-xl p-2 text-center transition hover:bg-white/[0.06]">
                  <span className="relative flex h-16 w-16 items-center justify-center overflow-hidden rounded-full border border-fuchsia-300/40 bg-[#30244e] shadow-[0_0_18px_rgba(217,70,239,0.12)]"><Camera className="absolute h-6 w-6 text-fuchsia-200" /><img src="/studio/customize/realistic/realistic-example.png" alt="Realistic style example" onError={event => { event.currentTarget.style.display = "none" }} className="relative z-10 h-full w-full rounded-full object-cover" /></span>
                  <span className="text-[10px] font-semibold text-slate-200">Realistic</span>
                </button>
              </div>
            </section>
            </>}
          </div>}
          {activePanel === 'edit-tools' && <div className="flex min-h-0 flex-1 flex-col overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden p-4">
            <div className="mb-3 flex items-center gap-2"><button type="button" onClick={() => setActivePanel('edit')} className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10" aria-label="Back to Edit"><ArrowLeft className="h-4 w-4" /></button><h3 className="text-[12px] font-bold text-white">Tools</h3></div>
            <button type="button" onClick={() => setActivePanel('adjust')} className="flex w-full items-center gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-3 text-left transition hover:border-fuchsia-400/40 hover:bg-fuchsia-500/[0.06]"><span className="flex h-11 w-11 items-center justify-center rounded-full border border-fuchsia-300/30 bg-gradient-to-br from-violet-500/20 to-fuchsia-500/20 text-fuchsia-200"><SlidersHorizontal className="h-5 w-5" /></span><span className="text-[11px] font-semibold text-white">Adjust</span></button>
            <button type="button" onClick={() => { setCropReturnPanel('edit-tools'); setActivePanel('crop') }} className="mt-2 flex w-full items-center gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-3 text-left transition hover:border-fuchsia-400/40 hover:bg-fuchsia-500/[0.06]"><span className="flex h-11 w-11 items-center justify-center rounded-full border border-fuchsia-300/30 bg-gradient-to-br from-violet-500/20 to-fuchsia-500/20 text-fuchsia-200"><Crop className="h-5 w-5" /></span><span className="text-[11px] font-semibold text-white">Crop</span></button>
             <button type="button" onClick={() => { setObjectEraserReturnPanel('edit-tools'); setObjectEraserError(''); setActivePanel('object-eraser') }} className="mt-2 flex w-full items-center gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-3 text-left transition hover:border-fuchsia-300/40 hover:bg-fuchsia-500/[0.06]"><span className="flex h-11 w-11 items-center justify-center rounded-full border border-fuchsia-300/30 bg-gradient-to-br from-violet-500/20 to-fuchsia-500/20 text-fuchsia-200"><ScanSearch className="h-5 w-5" /></span><span className="text-[11px] font-semibold text-white">Object Eraser</span></button>
            <button type="button" onClick={() => { setBackgroundEraserReturnPanel('edit-tools'); setBackgroundEraserDownloadUrl(null); setBackgroundEraserError(''); setObjectEraserError(''); setActivePanel('background-eraser') }} className="mt-2 flex w-full items-center gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-3 text-left transition hover:border-fuchsia-300/40 hover:bg-fuchsia-500/[0.06]"><span className="flex h-11 w-11 items-center justify-center rounded-full border border-fuchsia-300/30 bg-gradient-to-br from-violet-500/20 to-fuchsia-500/20 text-fuchsia-200"><ImageMinus className="h-5 w-5" /></span><span className="text-[11px] font-semibold text-white">Background Eraser</span></button>
            <button type="button" onClick={() => { setEnhanceError(''); setActivePanel('enhance') }} className="mt-2 flex w-full items-center gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-3 text-left transition hover:border-fuchsia-400/40 hover:bg-fuchsia-500/[0.06]"><span className="flex h-11 w-11 items-center justify-center rounded-full border border-fuchsia-300/30 bg-gradient-to-br from-violet-500/20 to-fuchsia-500/20 text-fuchsia-200"><StudioEnhanceIcon className="h-7 w-7" /></span><span className="text-[11px] font-semibold text-white">Enhance</span></button>
             <button type="button" onClick={() => { setBlurReturnPanel('edit-tools'); setBlurError(''); setBlurPoints([]); setActivePanel('blur') }} className="mt-2 flex w-full items-center gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-3 text-left transition hover:border-fuchsia-300/40 hover:bg-fuchsia-500/[0.06]"><span className="flex h-11 w-11 items-center justify-center rounded-full border border-fuchsia-300/30 bg-gradient-to-br from-violet-500/20 to-fuchsia-500/20 text-fuchsia-200"><Blend className="h-5 w-5" /></span><span className="text-[11px] font-semibold text-white">Blur</span></button>
            <button type="button" onClick={() => { setAutoFocusReturnPanel('edit-tools'); setAutoFocusError(''); resetAutoFocusPreview(); setActivePanel('auto-focus') }} className="mt-2 flex w-full items-center gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-3 text-left transition hover:border-fuchsia-300/40 hover:bg-fuchsia-500/[0.06]"><span className="flex h-11 w-11 items-center justify-center rounded-full border border-fuchsia-300/30 bg-gradient-to-br from-violet-500/20 to-fuchsia-500/20 text-fuchsia-200"><Focus className="h-5 w-5"/></span><span className="text-[11px] font-semibold text-white">Auto Focus</span></button>
             <button type="button" onClick={() => { setAiBlurReturnPanel('edit-tools'); setAiBlurError(''); setAiBlurPoints([]); clearAiBlurPreview(); setActivePanel('ai-blur') }} className="mt-2 flex w-full items-center gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-3 text-left transition hover:border-fuchsia-300/40 hover:bg-fuchsia-500/[0.06]"><span className="flex h-11 w-11 items-center justify-center rounded-full border border-fuchsia-300/30 bg-gradient-to-br from-violet-500/20 to-fuchsia-500/20 text-fuchsia-200"><WandSparkles className="h-5 w-5"/></span><span className="text-[11px] font-semibold text-white">AI Blur</span></button>
            <button type="button" onClick={() => openFaceRetouch('edit-tools')} className="mt-2 flex w-full items-center gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-3 text-left transition hover:border-fuchsia-300/40 hover:bg-fuchsia-500/[0.06]"><span className="flex h-11 w-11 items-center justify-center rounded-full border border-fuchsia-300/30 bg-gradient-to-br from-violet-500/20 to-fuchsia-500/20 text-fuchsia-200"><ScanFace className="h-5 w-5" /></span><span className="text-[11px] font-semibold text-white">Face Retouch</span></button>
            <button type="button" onClick={() => openBackgroundReplace('edit-tools')} className="mt-2 flex w-full items-center gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-3 text-left transition hover:border-fuchsia-300/40 hover:bg-fuchsia-500/[0.06]"><span className="flex h-11 w-11 items-center justify-center rounded-full border border-fuchsia-300/30 bg-gradient-to-br from-violet-500/20 to-fuchsia-500/20 text-fuchsia-200"><ImagePlus className="h-5 w-5" /></span><span className="text-[11px] font-semibold text-white">Background Replace</span></button>
            <button type="button" onClick={() => { resetAiEdit(); setActivePanel('ai-edit') }} className="mt-2 flex w-full items-center gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-3 text-left transition hover:border-fuchsia-400/40 hover:bg-fuchsia-500/[0.06]"><span className="flex h-11 w-11 items-center justify-center rounded-full border border-fuchsia-300/30 bg-gradient-to-br from-violet-500/20 to-fuchsia-500/20 text-fuchsia-200"><img src="/images/aperonix-logo.png" alt="" aria-hidden="true" className="h-7 w-7 object-contain" /></span><span className="text-[11px] font-semibold text-white">Edit with AI</span></button>
            
          </div>}
          {activePanel === 'customize' && <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden p-3">
            <div className="flex items-center gap-2"><button type="button" onClick={() => setActivePanel('edit')} className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10" aria-label="Back to Edit"><ArrowLeft className="h-4 w-4" /></button><h3 className="text-[12px] font-bold text-white">Customize</h3></div>
            <p className="text-[9px] leading-4 text-slate-500">Choose a visual style for your selected image element. More styles can be added here later.</p>
            {selectedElement?.kind === 'image' ? <div className="flex flex-col gap-2"><button type="button" onClick={() => setActivePanel('customize-sketch')} className="group w-full rounded-xl border border-white/10 bg-white/[0.03] p-3 text-left transition hover:border-fuchsia-300/50 hover:bg-fuchsia-500/[0.06]">
              <div className="flex items-center gap-3">
                <span className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-full border border-fuchsia-300/40 bg-[#f8f7f2]"><img src="/studio/customize/sketch/sketch-example.png" alt="Sketch style example" className="h-full w-full rounded-full object-cover" /></span>
                <span className="min-w-0 flex-1"><span className="block text-[11px] font-bold text-white">Sketch</span><span className="mt-1 block text-[9px] text-slate-500">Hand-drawn pencil illustration</span></span>
                <span className="rounded-full bg-fuchsia-500/15 px-2 py-1 text-[8px] font-semibold text-fuchsia-200">AI style</span>
              </div>
            </button>
            <button type="button" onClick={() => setActivePanel('customize-drawing')} className="group mt-2 w-full rounded-xl border border-white/10 bg-white/[0.03] p-3 text-left transition hover:border-fuchsia-300/50 hover:bg-fuchsia-500/[0.06]">
              <div className="flex items-center gap-3">
                <span className="relative flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-full border border-fuchsia-300/40 bg-[#30244e]"><WandSparkles className="absolute h-7 w-7 text-fuchsia-200" /><img src="/studio/customize/drawing/drawing-example.png" alt="Drawing style example" onError={event => { event.currentTarget.style.display = "none" }} className="relative z-10 h-full w-full rounded-full object-cover" /></span>
                <span className="min-w-0 flex-1"><span className="block text-[11px] font-bold text-white">Drawing</span><span className="mt-1 block text-[9px] text-slate-500">Hand-made drawing illustration</span></span>
                <span className="rounded-full bg-fuchsia-500/15 px-2 py-1 text-[8px] font-semibold text-fuchsia-200">AI style</span>
              </div>
            </button>
            <button type="button" onClick={() => setActivePanel('customize-3d')} className="group mt-2 w-full rounded-xl border border-white/10 bg-white/[0.03] p-3 text-left transition hover:border-fuchsia-300/50 hover:bg-fuchsia-500/[0.06]">
              <div className="flex items-center gap-3">
                <span className="relative flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-full border border-fuchsia-300/40 bg-[#30244e]"><Box className="absolute h-7 w-7 text-fuchsia-200" /><img src="/studio/customize/3d/3d-example.png" alt="3D style example" onError={event => { event.currentTarget.style.display = "none" }} className="relative z-10 h-full w-full rounded-full object-cover" /></span>
                <span className="min-w-0 flex-1"><span className="block text-[11px] font-bold text-white">3D</span><span className="mt-1 block text-[9px] text-slate-500">Dimensional 3D render</span></span>
                <span className="rounded-full bg-fuchsia-500/15 px-2 py-1 text-[8px] font-semibold text-fuchsia-200">AI style</span>
              </div>
            </button>
            <button type="button" onClick={() => setActivePanel('customize-anime')} className="group mt-2 w-full rounded-xl border border-white/10 bg-white/[0.03] p-3 text-left transition hover:border-fuchsia-300/50 hover:bg-fuchsia-500/[0.06]">
              <div className="flex items-center gap-3">
                <span className="relative flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-full border border-fuchsia-300/40 bg-[#30244e]"><WandSparkles className="absolute h-7 w-7 text-fuchsia-200" /><img src="/studio/customize/anime/anime-example.png" alt="Anime style example" onError={event => { event.currentTarget.style.display = "none" }} className="relative z-10 h-full w-full rounded-full object-cover" /></span>
                <span className="min-w-0 flex-1"><span className="block text-[11px] font-bold text-white">Anime</span><span className="mt-1 block text-[9px] text-slate-500">Polished Anime illustration</span></span>
                <span className="rounded-full bg-fuchsia-500/15 px-2 py-1 text-[8px] font-semibold text-fuchsia-200">AI style</span>
              </div>
            </button>
            <button type="button" onClick={() => setActivePanel('customize-pixel-art')} className="group mt-2 w-full rounded-xl border border-white/10 bg-white/[0.03] p-3 text-left transition hover:border-fuchsia-300/50 hover:bg-fuchsia-500/[0.06]">
              <div className="flex items-center gap-3">
                <span className="relative flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-full border border-fuchsia-300/40 bg-[#30244e]"><Grid3X3 className="absolute h-7 w-7 text-fuchsia-200" /><img src="/studio/customize/pixel-art/pixel-art-example.png" alt="Pixel Art style example" onError={event => { event.currentTarget.style.display = "none" }} className="relative z-10 h-full w-full rounded-full object-cover" /></span>
                <span className="min-w-0 flex-1"><span className="block text-[11px] font-bold text-white">Pixel Art</span><span className="mt-1 block text-[9px] text-slate-500">Crisp pixel-grid illustration</span></span>
                <span className="rounded-full bg-fuchsia-500/15 px-2 py-1 text-[8px] font-semibold text-fuchsia-200">AI style</span>
              </div>
            </button>
            <button type="button" onClick={() => setActivePanel('customize-text-art')} className="group mt-2 w-full rounded-xl border border-white/10 bg-white/[0.03] p-3 text-left transition hover:border-fuchsia-300/50 hover:bg-fuchsia-500/[0.06]">
              <div className="flex items-center gap-3">
                <span className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-full border border-fuchsia-300/40 bg-[#30244e] shadow-[0_0_18px_rgba(217,70,239,0.12)]"><img src="/studio/customize/text-art/text-art-example.png" alt="Text Art style example" onError={event => { event.currentTarget.style.display = "none" }} className="h-full w-full rounded-full object-cover" /></span>
                <span className="min-w-0 flex-1"><span className="block text-[11px] font-bold text-white">Text Art</span><span className="mt-1 block text-[9px] text-slate-500">Expressive typographic illustration</span></span>
                <span className="rounded-full bg-fuchsia-500/15 px-2 py-1 text-[8px] font-semibold text-fuchsia-200">AI style</span>
              </div>
            </button>
            <button type="button" onClick={() => setActivePanel('customize-one-line')} className="group mt-2 w-full rounded-xl border border-white/10 bg-white/[0.03] p-3 text-left transition hover:border-fuchsia-300/50 hover:bg-fuchsia-500/[0.06]">
              <div className="flex items-center gap-3">
                <span className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-full border border-fuchsia-300/40 bg-[#30244e] shadow-[0_0_18px_rgba(217,70,239,0.12)]"><img src="/studio/customize/one-line/one-line-example.webp" alt="One Line style example" onError={event => { event.currentTarget.style.display = "none" }} className="h-full w-full rounded-full object-cover" /></span>
                <span className="min-w-0 flex-1"><span className="block text-[11px] font-bold text-white">One Line</span><span className="mt-1 block text-[9px] text-slate-500">Continuous-line illustration</span></span>
                <span className="rounded-full bg-fuchsia-500/15 px-2 py-1 text-[8px] font-semibold text-fuchsia-200">AI style</span>
              </div>
            </button>
            <button type="button" onClick={() => setActivePanel('customize-realistic')} className="group mt-2 w-full rounded-xl border border-white/10 bg-white/[0.03] p-3 text-left transition hover:border-fuchsia-300/50 hover:bg-fuchsia-500/[0.06]">
              <div className="flex items-center gap-3">
                <span className="relative flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-full border border-fuchsia-300/40 bg-[#30244e]"><Camera className="absolute h-7 w-7 text-fuchsia-200" /><img src="/studio/customize/realistic/realistic-example.png" alt="Realistic style example" onError={event => { event.currentTarget.style.display = "none" }} className="relative z-10 h-full w-full rounded-full object-cover" /></span>
                <span className="min-w-0 flex-1"><span className="block text-[11px] font-bold text-white">Realistic</span><span className="mt-1 block text-[9px] text-slate-500">Photorealistic real-human portrait</span></span>
                <span className="rounded-full bg-fuchsia-500/15 px-2 py-1 text-[8px] font-semibold text-fuchsia-200">AI style</span>
              </div>
            </button></div> : <div className="rounded-xl border border-dashed border-white/10 p-4 text-center text-[10px] text-slate-400">Select an image element first. Video elements are not supported for image style customization.</div>}
          </div>}
          {activePanel === 'customize-sketch' && <div className="flex min-h-0 flex-1 flex-col overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden p-3">
            <div className="mb-3 flex shrink-0 items-center gap-2"><button type="button" onClick={() => setActivePanel('customize')} className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10" aria-label="Back to Customize"><ArrowLeft className="h-4 w-4" /></button><h3 className="text-[12px] font-bold text-white">Customize your element in Sketch</h3></div>
            {selectedElement?.kind === 'image' ? <>
              <div className="mb-3 flex shrink-0 flex-col gap-2">
                <span className="text-[10px] font-semibold text-slate-200">{sketchPreviewUrl ? 'Sketch preview' : 'Selected element'}</span>
                <div className="relative flex h-64 items-center justify-center overflow-hidden rounded-xl border border-white/10 bg-[linear-gradient(45deg,#171b2a_25%,transparent_25%),linear-gradient(-45deg,#171b2a_25%,transparent_25%),linear-gradient(45deg,transparent_75%,#171b2a_75%),linear-gradient(-45deg,transparent_75%,#171b2a_75%)] bg-[length:18px_18px] bg-[position:0_0,0_9px,9px_-9px,-9px_0]">
                  <img src={sketchPreviewUrl || selectedElement.url} alt={sketchPreviewUrl ? 'Sketch preview' : 'Selected image'} draggable={false} className="relative z-0 h-full max-h-full w-full max-w-full object-contain" />
                  {sketchBusy && <StudioAIParticleLoader message="Aperonix is sketching your element…" />}
                </div>
                <p className="text-[8px] leading-4 text-slate-500">Your original canvas stays unchanged until you apply the preview.</p>
              </div>
              <div className="mt-auto flex min-h-0 flex-col gap-2">
                {sketchError && <p role="alert" className="rounded-lg border border-rose-300/20 bg-rose-400/[0.06] p-2 text-[9px] leading-4 text-rose-200">{sketchError}</p>}
                {selectedElementIsSketch ? <div className="flex flex-col gap-2 rounded-xl border border-fuchsia-300/20 bg-fuchsia-500/[0.06] p-3">
                  <p className="text-[10px] font-semibold text-fuchsia-100">Sketch style already applied</p>
                  <p className="text-[9px] leading-4 text-slate-400">This saved element is already the Sketch version. It is being reused—Bria will not be called again.</p>
                  <button type="button" onClick={() => setActivePanel('edit')} className="h-10 rounded-lg bg-gradient-to-r from-violet-600 to-fuchsia-600 text-[10px] font-bold text-white">Done</button>
                </div> : sketchPreviewBlob ? <div className="grid grid-cols-2 gap-2">
                  <button type="button" onClick={() => void applySketchCustomizePreview()} disabled={sketchApplyBusy || sketchBusy} className="flex h-10 items-center justify-center gap-1.5 rounded-lg bg-gradient-to-r from-violet-600 to-fuchsia-600 px-2 text-[9px] font-bold text-white disabled:opacity-50">{sketchApplyBusy ? 'Applying…' : <><Check className="h-3.5 w-3.5" /> Apply</>}</button>
                  <button type="button" onClick={resetSketchCustomize} disabled={sketchBusy || sketchApplyBusy} className="h-10 rounded-lg border border-white/10 px-2 text-[9px] font-semibold text-slate-300 hover:bg-white/[0.06] disabled:opacity-50">Reset</button>
                </div> : <div className="grid grid-cols-2 gap-2">
                  <button type="button" onClick={() => void generateSketchCustomize()} disabled={sketchBusy || sketchApplyBusy} className="flex h-10 items-center justify-center gap-1.5 rounded-lg bg-gradient-to-r from-violet-600 to-fuchsia-600 px-2 text-[9px] font-bold text-white disabled:opacity-50">{sketchBusy ? 'Aperonix is sketching…' : <><WandSparkles className="h-3.5 w-3.5" /> Customize</>}</button>
                  <button type="button" onClick={resetSketchCustomize} disabled={sketchBusy || sketchApplyBusy} className="h-10 rounded-lg border border-white/10 px-2 text-[9px] font-semibold text-slate-300 hover:bg-white/[0.06] disabled:opacity-50">Reset</button>
                </div>}
              </div>
            </> : <div className="rounded-xl border border-dashed border-white/10 p-4 text-center text-[10px] text-slate-400">Select an image element first.</div>}
          </div>}
          {activePanel === 'customize-drawing' && <div className="flex min-h-0 flex-1 flex-col overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden p-3">
            <div className="mb-3 flex shrink-0 items-center gap-2"><button type="button" onClick={() => setActivePanel('customize')} className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10" aria-label="Back to Customize"><ArrowLeft className="h-4 w-4" /></button><h3 className="whitespace-nowrap text-[10px] font-bold tracking-tight text-white">Customize your element in Drawing</h3></div>
            {selectedElement?.kind === 'image' ? <>
              <div className="mb-3 flex shrink-0 flex-col gap-2">
                <span className="text-[10px] font-semibold text-slate-200">{drawingPreviewUrl ? 'Drawing preview' : 'Selected element'}</span>
                <div className="relative flex h-64 items-center justify-center overflow-hidden rounded-xl border border-white/10 bg-[linear-gradient(45deg,#171b2a_25%,transparent_25%),linear-gradient(-45deg,#171b2a_25%,transparent_25%),linear-gradient(45deg,transparent_75%,#171b2a_75%),linear-gradient(-45deg,transparent_75%,#171b2a_75%)] bg-[length:18px_18px] bg-[position:0_0,0_9px,9px_-9px,-9px_0]">
                  <img src={drawingPreviewUrl || selectedElement.url} alt={drawingPreviewUrl ? 'Drawing preview' : 'Selected image'} draggable={false} className="relative z-0 h-full max-h-full w-full max-w-full object-contain" />
                  {drawingBusy && <StudioAIParticleLoader message="Aperonix is drawing your element…" />}
                </div>
                <p className="text-[8px] leading-4 text-slate-500">Your original canvas stays unchanged until you apply the preview.</p>
              </div>
              <div className="mt-auto flex min-h-0 flex-col gap-2">
                {drawingError && <p role="alert" className="rounded-lg border border-rose-300/20 bg-rose-400/[0.06] p-2 text-[9px] leading-4 text-rose-200">{drawingError}</p>}
                {selectedElementIsDrawing ? <div className="flex flex-col gap-2 rounded-xl border border-fuchsia-300/20 bg-fuchsia-500/[0.06] p-3">
                  <p className="text-[10px] font-semibold text-fuchsia-100">Drawing style already applied</p>
                  <p className="text-[9px] leading-4 text-slate-400">This saved element is already the Drawing version. It is being reused—Bria will not be called again.</p>
                  <button type="button" onClick={() => setActivePanel('edit')} className="h-10 rounded-lg bg-gradient-to-r from-violet-600 to-fuchsia-600 text-[10px] font-bold text-white">Done</button>
                </div> : drawingPreviewBlob ? <div className="grid grid-cols-2 gap-2">
                  <button type="button" onClick={() => void applyDrawingCustomizePreview()} disabled={drawingApplyBusy || drawingBusy} className="flex h-10 items-center justify-center gap-1.5 rounded-lg bg-gradient-to-r from-violet-600 to-fuchsia-600 px-2 text-[9px] font-bold text-white disabled:opacity-50">{drawingApplyBusy ? 'Applying…' : <><Check className="h-3.5 w-3.5" /> Apply</>}</button>
                  <button type="button" onClick={resetDrawingCustomize} disabled={drawingBusy || drawingApplyBusy} className="h-10 rounded-lg border border-white/10 px-2 text-[9px] font-semibold text-slate-300 hover:bg-white/[0.06] disabled:opacity-50">Reset</button>
                </div> : <div className="grid grid-cols-2 gap-2">
                  <button type="button" onClick={() => void generateDrawingCustomize()} disabled={drawingBusy || drawingApplyBusy} className="flex h-10 items-center justify-center gap-1.5 rounded-lg bg-gradient-to-r from-violet-600 to-fuchsia-600 px-2 text-[9px] font-bold text-white disabled:opacity-50">{drawingBusy ? 'Aperonix is drawing…' : <><WandSparkles className="h-3.5 w-3.5" /> Customize</>}</button>
                  <button type="button" onClick={resetDrawingCustomize} disabled={drawingBusy || drawingApplyBusy} className="h-10 rounded-lg border border-white/10 px-2 text-[9px] font-semibold text-slate-300 hover:bg-white/[0.06] disabled:opacity-50">Reset</button>
                </div>}
              </div>
            </> : <div className="rounded-xl border border-dashed border-white/10 p-4 text-center text-[10px] text-slate-400">Select an image element first.</div>}
          </div>}
          {activePanel === 'customize-anime' && <div className="flex min-h-0 flex-1 flex-col overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden p-3">
            <div className="mb-3 flex shrink-0 items-center gap-2"><button type="button" onClick={() => setActivePanel('customize')} className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10" aria-label="Back to Customize"><ArrowLeft className="h-4 w-4" /></button><h3 className="whitespace-nowrap text-[10px] font-bold tracking-tight text-white">Customize your element in Anime</h3></div>
            {selectedElement?.kind === 'image' ? <>
              <div className="mb-3 flex shrink-0 flex-col gap-2">
                <span className="text-[10px] font-semibold text-slate-200">{animePreviewUrl ? 'Anime preview' : 'Selected element'}</span>
                <div className="relative flex h-64 items-center justify-center overflow-hidden rounded-xl border border-white/10 bg-[linear-gradient(45deg,#171b2a_25%,transparent_25%),linear-gradient(-45deg,#171b2a_25%,transparent_25%),linear-gradient(45deg,transparent_75%,#171b2a_75%),linear-gradient(-45deg,transparent_75%,#171b2a_75%)] bg-[length:18px_18px] bg-[position:0_0,0_9px,9px_-9px,-9px_0]">
                  <img src={animePreviewUrl || selectedElement.url} alt={animePreviewUrl ? 'Anime preview' : 'Selected image'} draggable={false} className="relative z-0 h-full max-h-full w-full max-w-full object-contain" />
                  {animeBusy && <StudioAIParticleLoader message="Aperonix is creating your Anime element…" />}
                </div>
                <p className="text-[8px] leading-4 text-slate-500">Your original canvas stays unchanged until you apply the preview.</p>
              </div>
              <div className="mt-auto flex min-h-0 flex-col gap-2">
                {animeError && <p role="alert" className="rounded-lg border border-rose-300/20 bg-rose-400/[0.06] p-2 text-[9px] leading-4 text-rose-200">{animeError}</p>}
                {selectedElementIsAnime ? <div className="flex flex-col gap-2 rounded-xl border border-fuchsia-300/20 bg-fuchsia-500/[0.06] p-3">
                  <p className="text-[10px] font-semibold text-fuchsia-100">Anime style already applied</p>
                  <p className="text-[9px] leading-4 text-slate-400">This saved element is already the Anime version. It is being reused—Bria will not be called again.</p>
                  <button type="button" onClick={() => setActivePanel('edit')} className="h-10 rounded-lg bg-gradient-to-r from-violet-600 to-fuchsia-600 text-[10px] font-bold text-white">Done</button>
                </div> : animePreviewBlob ? <div className="grid grid-cols-2 gap-2">
                  <button type="button" onClick={() => void applyAnimeCustomizePreview()} disabled={animeApplyBusy || animeBusy} className="flex h-10 items-center justify-center gap-1.5 rounded-lg bg-gradient-to-r from-violet-600 to-fuchsia-600 px-2 text-[9px] font-bold text-white disabled:opacity-50">{animeApplyBusy ? 'Applying…' : <><Check className="h-3.5 w-3.5" /> Apply</>}</button>
                  <button type="button" onClick={resetAnimeCustomize} disabled={animeBusy || animeApplyBusy} className="h-10 rounded-lg border border-white/10 px-2 text-[9px] font-semibold text-slate-300 hover:bg-white/[0.06] disabled:opacity-50">Reset</button>
                </div> : <div className="grid grid-cols-2 gap-2">
                  <button type="button" onClick={() => void generateAnimeCustomize()} disabled={animeBusy || animeApplyBusy} className="flex h-10 items-center justify-center gap-1.5 rounded-lg bg-gradient-to-r from-violet-600 to-fuchsia-600 px-2 text-[9px] font-bold text-white disabled:opacity-50">{animeBusy ? 'Aperonix is creating Anime…' : <><WandSparkles className="h-3.5 w-3.5" /> Customize</>}</button>
                  <button type="button" onClick={resetAnimeCustomize} disabled={animeBusy || animeApplyBusy} className="h-10 rounded-lg border border-white/10 px-2 text-[9px] font-semibold text-slate-300 hover:bg-white/[0.06] disabled:opacity-50">Reset</button>
                </div>}
              </div>
            </> : <div className="rounded-xl border border-dashed border-white/10 p-4 text-center text-[10px] text-slate-400">Select an image element first.</div>}
          </div>}
          {activePanel === 'customize-3d' && <div className="flex min-h-0 flex-1 flex-col overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden p-3">
            <div className="mb-3 flex shrink-0 items-center gap-2"><button type="button" onClick={() => setActivePanel('customize')} className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10" aria-label="Back to Customize"><ArrowLeft className="h-4 w-4" /></button><h3 className="whitespace-nowrap text-[10px] font-bold tracking-tight text-white">Customize your element in 3D</h3></div>
            {selectedElement?.kind === 'image' ? <>
              <div className="mb-3 flex shrink-0 flex-col gap-2">
                <span className="text-[10px] font-semibold text-slate-200">{threeDPreviewUrl ? '3D preview' : 'Selected element'}</span>
                <div className="relative flex h-64 items-center justify-center overflow-hidden rounded-xl border border-white/10 bg-[linear-gradient(45deg,#171b2a_25%,transparent_25%),linear-gradient(-45deg,#171b2a_25%,transparent_25%),linear-gradient(45deg,transparent_75%,#171b2a_75%),linear-gradient(-45deg,transparent_75%,#171b2a_75%)] bg-[length:18px_18px] bg-[position:0_0,0_9px,9px_-9px,-9px_0]">
                  <img src={threeDPreviewUrl || selectedElement.url} alt={threeDPreviewUrl ? '3D preview' : 'Selected image'} draggable={false} className="relative z-0 h-full max-h-full w-full max-w-full object-contain" />
                  {threeDBusy && <StudioAIParticleLoader message="Aperonix is creating your 3D element…" />}
                </div>
                <p className="text-[8px] leading-4 text-slate-500">Your original canvas stays unchanged until you apply the preview.</p>
              </div>
              <div className="mt-auto flex min-h-0 flex-col gap-2">
                {threeDError && <p role="alert" className="rounded-lg border border-rose-300/20 bg-rose-400/[0.06] p-2 text-[9px] leading-4 text-rose-200">{threeDError}</p>}
                {selectedElementIs3D ? <div className="flex flex-col gap-2 rounded-xl border border-fuchsia-300/20 bg-fuchsia-500/[0.06] p-3">
                  <p className="text-[10px] font-semibold text-fuchsia-100">3D style already applied</p>
                  <p className="text-[9px] leading-4 text-slate-400">This saved element is already the 3D version. It is being reused—Bria will not be called again.</p>
                  <button type="button" onClick={() => setActivePanel('edit')} className="h-10 rounded-lg bg-gradient-to-r from-violet-600 to-fuchsia-600 text-[10px] font-bold text-white">Done</button>
                </div> : threeDPreviewBlob ? <div className="grid grid-cols-2 gap-2">
                  <button type="button" onClick={() => void applyThreeDCustomizePreview()} disabled={threeDApplyBusy || threeDBusy} className="flex h-10 items-center justify-center gap-1.5 rounded-lg bg-gradient-to-r from-violet-600 to-fuchsia-600 px-2 text-[9px] font-bold text-white disabled:opacity-50">{threeDApplyBusy ? 'Applying…' : <><Check className="h-3.5 w-3.5" /> Apply</>}</button>
                  <button type="button" onClick={resetThreeDCustomize} disabled={threeDBusy || threeDApplyBusy} className="h-10 rounded-lg border border-white/10 px-2 text-[9px] font-semibold text-slate-300 hover:bg-white/[0.06] disabled:opacity-50">Reset</button>
                </div> : <div className="grid grid-cols-2 gap-2">
                  <button type="button" onClick={() => void generateThreeDCustomize()} disabled={threeDBusy || threeDApplyBusy} className="flex h-10 items-center justify-center gap-1.5 rounded-lg bg-gradient-to-r from-violet-600 to-fuchsia-600 px-2 text-[9px] font-bold text-white disabled:opacity-50">{threeDBusy ? 'Aperonix is creating 3D…' : <><WandSparkles className="h-3.5 w-3.5" /> Customize</>}</button>
                  <button type="button" onClick={resetThreeDCustomize} disabled={threeDBusy || threeDApplyBusy} className="h-10 rounded-lg border border-white/10 px-2 text-[9px] font-semibold text-slate-300 hover:bg-white/[0.06] disabled:opacity-50">Reset</button>
                </div>}
              </div>
            </> : <div className="rounded-xl border border-dashed border-white/10 p-4 text-center text-[10px] text-slate-400">Select an image element first.</div>}
          </div>}
          {activePanel === 'customize-pixel-art' && <div className="flex min-h-0 flex-1 flex-col overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden p-3">
            <div className="mb-3 flex shrink-0 items-center gap-2"><button type="button" onClick={() => setActivePanel('customize')} className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10" aria-label="Back to Customize"><ArrowLeft className="h-4 w-4" /></button><h3 className="whitespace-nowrap text-[10px] font-bold tracking-tight text-white">Customize your element in Pixel Art</h3></div>
            {selectedElement?.kind === 'image' ? <>
              <div className="mb-3 flex shrink-0 flex-col gap-2">
                <span className="text-[10px] font-semibold text-slate-200">{pixelArtPreviewUrl ? 'Pixel Art preview' : 'Selected element'}</span>
                <div className="relative flex h-64 items-center justify-center overflow-hidden rounded-xl border border-white/10 bg-[linear-gradient(45deg,#171b2a_25%,transparent_25%),linear-gradient(-45deg,#171b2a_25%,transparent_25%),linear-gradient(45deg,transparent_75%,#171b2a_75%),linear-gradient(-45deg,transparent_75%,#171b2a_75%)] bg-[length:18px_18px] bg-[position:0_0,0_9px,9px_-9px,-9px_0]">
                  <img src={pixelArtPreviewUrl || selectedElement.url} alt={pixelArtPreviewUrl ? 'Pixel Art preview' : 'Selected image'} draggable={false} className="relative z-0 h-full max-h-full w-full max-w-full object-contain" />
                  {pixelArtBusy && <StudioAIParticleLoader message="Aperonix is creating your Pixel Art element…" />}
                </div>
                <p className="text-[8px] leading-4 text-slate-500">Your original canvas stays unchanged until you apply the preview.</p>
              </div>
              <div className="mt-auto flex min-h-0 flex-col gap-2">
                {pixelArtError && <p role="alert" className="rounded-lg border border-rose-300/20 bg-rose-400/[0.06] p-2 text-[9px] leading-4 text-rose-200">{pixelArtError}</p>}
                {selectedElementIsPixelArt ? <div className="flex flex-col gap-2 rounded-xl border border-fuchsia-300/20 bg-fuchsia-500/[0.06] p-3">
                  <p className="text-[10px] font-semibold text-fuchsia-100">Pixel Art style already applied</p>
                  <p className="text-[9px] leading-4 text-slate-400">This saved element is already the Pixel Art version. It is being reused—Bria will not be called again.</p>
                  <button type="button" onClick={() => setActivePanel('edit')} className="h-10 rounded-lg bg-gradient-to-r from-violet-600 to-fuchsia-600 text-[10px] font-bold text-white">Done</button>
                </div> : pixelArtPreviewBlob ? <div className="grid grid-cols-2 gap-2">
                  <button type="button" onClick={() => void applyPixelArtCustomizePreview()} disabled={pixelArtApplyBusy || pixelArtBusy} className="flex h-10 items-center justify-center gap-1.5 rounded-lg bg-gradient-to-r from-violet-600 to-fuchsia-600 px-2 text-[9px] font-bold text-white disabled:opacity-50">{pixelArtApplyBusy ? 'Applying…' : <><Check className="h-3.5 w-3.5" /> Apply</>}</button>
                  <button type="button" onClick={resetPixelArtCustomize} disabled={pixelArtBusy || pixelArtApplyBusy} className="h-10 rounded-lg border border-white/10 px-2 text-[9px] font-semibold text-slate-300 hover:bg-white/[0.06] disabled:opacity-50">Reset</button>
                </div> : <div className="grid grid-cols-2 gap-2">
                  <button type="button" onClick={() => void generatePixelArtCustomize()} disabled={pixelArtBusy || pixelArtApplyBusy} className="flex h-10 items-center justify-center gap-1.5 rounded-lg bg-gradient-to-r from-violet-600 to-fuchsia-600 px-2 text-[9px] font-bold text-white disabled:opacity-50">{pixelArtBusy ? 'Aperonix is creating Pixel Art…' : <><WandSparkles className="h-3.5 w-3.5" /> Customize</>}</button>
                  <button type="button" onClick={resetPixelArtCustomize} disabled={pixelArtBusy || pixelArtApplyBusy} className="h-10 rounded-lg border border-white/10 px-2 text-[9px] font-semibold text-slate-300 hover:bg-white/[0.06] disabled:opacity-50">Reset</button>
                </div>}
              </div>
            </> : <div className="rounded-xl border border-dashed border-white/10 p-4 text-center text-[10px] text-slate-400">Select an image element first.</div>}
          </div>}
          {activePanel === 'customize-3d' && <div className="flex min-h-0 flex-1 flex-col overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden p-3">
            <div className="mb-3 flex shrink-0 items-center gap-2"><button type="button" onClick={() => setActivePanel('customize')} className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10" aria-label="Back to Customize"><ArrowLeft className="h-4 w-4" /></button><h3 className="whitespace-nowrap text-[10px] font-bold tracking-tight text-white">Customize your element in 3D</h3></div>
            {selectedElement?.kind === 'image' ? <>
              <div className="mb-3 flex shrink-0 flex-col gap-2">
                <span className="text-[10px] font-semibold text-slate-200">{threeDPreviewUrl ? '3D preview' : 'Selected element'}</span>
                <div className="relative flex h-64 items-center justify-center overflow-hidden rounded-xl border border-white/10 bg-[linear-gradient(45deg,#171b2a_25%,transparent_25%),linear-gradient(-45deg,#171b2a_25%,transparent_25%),linear-gradient(45deg,transparent_75%,#171b2a_75%),linear-gradient(-45deg,transparent_75%,#171b2a_75%)] bg-[length:18px_18px] bg-[position:0_0,0_9px,9px_-9px,-9px_0]">
                  <img src={threeDPreviewUrl || selectedElement.url} alt={threeDPreviewUrl ? '3D preview' : 'Selected image'} draggable={false} className="relative z-0 h-full max-h-full w-full max-w-full object-contain" />
                  {threeDBusy && <StudioAIParticleLoader message="Aperonix is creating your 3D element…" />}
                </div>
                <p className="text-[8px] leading-4 text-slate-500">Your original canvas stays unchanged until you apply the preview.</p>
              </div>
              <div className="mt-auto flex min-h-0 flex-col gap-2">
                {threeDError && <p role="alert" className="rounded-lg border border-rose-300/20 bg-rose-400/[0.06] p-2 text-[9px] leading-4 text-rose-200">{threeDError}</p>}
                {selectedElementIs3D ? <div className="flex flex-col gap-2 rounded-xl border border-fuchsia-300/20 bg-fuchsia-500/[0.06] p-3">
                  <p className="text-[10px] font-semibold text-fuchsia-100">3D style already applied</p>
                  <p className="text-[9px] leading-4 text-slate-400">This saved element is already the 3D version. It is being reused—Bria will not be called again.</p>
                  <button type="button" onClick={() => setActivePanel('edit')} className="h-10 rounded-lg bg-gradient-to-r from-violet-600 to-fuchsia-600 text-[10px] font-bold text-white">Done</button>
                </div> : threeDPreviewBlob ? <div className="grid grid-cols-2 gap-2">
                  <button type="button" onClick={() => void applyThreeDCustomizePreview()} disabled={threeDApplyBusy || threeDBusy} className="flex h-10 items-center justify-center gap-1.5 rounded-lg bg-gradient-to-r from-violet-600 to-fuchsia-600 px-2 text-[9px] font-bold text-white disabled:opacity-50">{threeDApplyBusy ? 'Applying…' : <><Check className="h-3.5 w-3.5" /> Apply</>}</button>
                  <button type="button" onClick={resetThreeDCustomize} disabled={threeDBusy || threeDApplyBusy} className="h-10 rounded-lg border border-white/10 px-2 text-[9px] font-semibold text-slate-300 hover:bg-white/[0.06] disabled:opacity-50">Reset</button>
                </div> : <div className="grid grid-cols-2 gap-2">
                  <button type="button" onClick={() => void generateThreeDCustomize()} disabled={threeDBusy || threeDApplyBusy} className="flex h-10 items-center justify-center gap-1.5 rounded-lg bg-gradient-to-r from-violet-600 to-fuchsia-600 px-2 text-[9px] font-bold text-white disabled:opacity-50">{threeDBusy ? 'Aperonix is creating 3D…' : <><WandSparkles className="h-3.5 w-3.5" /> Customize</>}</button>
                  <button type="button" onClick={resetThreeDCustomize} disabled={threeDBusy || threeDApplyBusy} className="h-10 rounded-lg border border-white/10 px-2 text-[9px] font-semibold text-slate-300 hover:bg-white/[0.06] disabled:opacity-50">Reset</button>
                </div>}
              </div>
            </> : <div className="rounded-xl border border-dashed border-white/10 p-4 text-center text-[10px] text-slate-400">Select an image element first.</div>}
          </div>}
          {activePanel === 'customize-text-art' && <div className="flex min-h-0 flex-1 flex-col overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden p-3">
            <div className="mb-3 flex shrink-0 items-center gap-2"><button type="button" onClick={() => setActivePanel('customize')} className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10" aria-label="Back to Customize"><ArrowLeft className="h-4 w-4" /></button><h3 className="whitespace-nowrap text-[10px] font-bold tracking-tight text-white">Customize your element in Text Art</h3></div>
            {selectedElement?.kind === 'image' ? <>
              <div className="mb-3 flex shrink-0 flex-col gap-2">
                <span className="text-[10px] font-semibold text-slate-200">{textArtPreviewUrl ? 'Text Art preview' : 'Selected element'}</span>
                <div className="relative flex h-64 items-center justify-center overflow-hidden rounded-xl border border-white/10 bg-[linear-gradient(45deg,#171b2a_25%,transparent_25%),linear-gradient(-45deg,#171b2a_25%,transparent_25%),linear-gradient(45deg,transparent_75%,#171b2a_75%),linear-gradient(-45deg,transparent_75%,#171b2a_75%)] bg-[length:18px_18px] bg-[position:0_0,0_9px,9px_-9px,-9px_0]">
                  <img src={textArtPreviewUrl || selectedElement.url} alt={textArtPreviewUrl ? 'Text Art preview' : 'Selected image'} draggable={false} className="relative z-0 h-full max-h-full w-full max-w-full object-contain" />
                  {textArtBusy && <StudioAIParticleLoader message="Aperonix is creating your Text Art element…" />}
                </div>
                <p className="text-[8px] leading-4 text-slate-500">Your original canvas stays unchanged until you apply the preview.</p>
              </div>
              <div className="mt-auto flex min-h-0 flex-col gap-2">
                {textArtError && <p role="alert" className="rounded-lg border border-rose-300/20 bg-rose-400/[0.06] p-2 text-[9px] leading-4 text-rose-200">{textArtError}</p>}
                {selectedElementIsTextArt ? <div className="flex flex-col gap-2 rounded-xl border border-fuchsia-300/20 bg-fuchsia-500/[0.06] p-3">
                  <p className="text-[10px] font-semibold text-fuchsia-100">Text Art style already applied</p>
                  <p className="text-[9px] leading-4 text-slate-400">This saved element is already the Text Art version. It is being reused—Bria will not be called again.</p>
                  <button type="button" onClick={() => setActivePanel('edit')} className="h-10 rounded-lg bg-gradient-to-r from-violet-600 to-fuchsia-600 text-[10px] font-bold text-white">Done</button>
                </div> : textArtPreviewBlob ? <div className="grid grid-cols-2 gap-2">
                  <button type="button" onClick={() => void applyTextArtCustomizePreview()} disabled={textArtApplyBusy || textArtBusy} className="flex h-10 items-center justify-center gap-1.5 rounded-lg bg-gradient-to-r from-violet-600 to-fuchsia-600 px-2 text-[9px] font-bold text-white disabled:opacity-50">{textArtApplyBusy ? 'Applying…' : <><Check className="h-3.5 w-3.5" /> Apply</>}</button>
                  <button type="button" onClick={resetTextArtCustomize} disabled={textArtBusy || textArtApplyBusy} className="h-10 rounded-lg border border-white/10 px-2 text-[9px] font-semibold text-slate-300 hover:bg-white/[0.06] disabled:opacity-50">Reset</button>
                </div> : <div className="grid grid-cols-2 gap-2">
                  <button type="button" onClick={() => void generateTextArtCustomize()} disabled={textArtBusy || textArtApplyBusy} className="flex h-10 items-center justify-center gap-1.5 rounded-lg bg-gradient-to-r from-violet-600 to-fuchsia-600 px-2 text-[9px] font-bold text-white disabled:opacity-50">{textArtBusy ? 'Aperonix is creating Text Art…' : <><WandSparkles className="h-3.5 w-3.5" /> Customize</>}</button>
                  <button type="button" onClick={resetTextArtCustomize} disabled={textArtBusy || textArtApplyBusy} className="h-10 rounded-lg border border-white/10 px-2 text-[9px] font-semibold text-slate-300 hover:bg-white/[0.06] disabled:opacity-50">Reset</button>
                </div>}
              </div>
            </> : <div className="rounded-xl border border-dashed border-white/10 p-4 text-center text-[10px] text-slate-400">Select an image element first.</div>}
          </div>}
          {activePanel === 'customize-3d' && <div className="flex min-h-0 flex-1 flex-col overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden p-3">
            <div className="mb-3 flex shrink-0 items-center gap-2"><button type="button" onClick={() => setActivePanel('customize')} className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10" aria-label="Back to Customize"><ArrowLeft className="h-4 w-4" /></button><h3 className="whitespace-nowrap text-[10px] font-bold tracking-tight text-white">Customize your element in 3D</h3></div>
            {selectedElement?.kind === 'image' ? <>
              <div className="mb-3 flex shrink-0 flex-col gap-2">
                <span className="text-[10px] font-semibold text-slate-200">{threeDPreviewUrl ? '3D preview' : 'Selected element'}</span>
                <div className="relative flex h-64 items-center justify-center overflow-hidden rounded-xl border border-white/10 bg-[linear-gradient(45deg,#171b2a_25%,transparent_25%),linear-gradient(-45deg,#171b2a_25%,transparent_25%),linear-gradient(45deg,transparent_75%,#171b2a_75%),linear-gradient(-45deg,transparent_75%,#171b2a_75%)] bg-[length:18px_18px] bg-[position:0_0,0_9px,9px_-9px,-9px_0]">
                  <img src={threeDPreviewUrl || selectedElement.url} alt={threeDPreviewUrl ? '3D preview' : 'Selected image'} draggable={false} className="relative z-0 h-full max-h-full w-full max-w-full object-contain" />
                  {threeDBusy && <StudioAIParticleLoader message="Aperonix is creating your 3D element…" />}
                </div>
                <p className="text-[8px] leading-4 text-slate-500">Your original canvas stays unchanged until you apply the preview.</p>
              </div>
              <div className="mt-auto flex min-h-0 flex-col gap-2">
                {threeDError && <p role="alert" className="rounded-lg border border-rose-300/20 bg-rose-400/[0.06] p-2 text-[9px] leading-4 text-rose-200">{threeDError}</p>}
                {selectedElementIs3D ? <div className="flex flex-col gap-2 rounded-xl border border-fuchsia-300/20 bg-fuchsia-500/[0.06] p-3">
                  <p className="text-[10px] font-semibold text-fuchsia-100">3D style already applied</p>
                  <p className="text-[9px] leading-4 text-slate-400">This saved element is already the 3D version. It is being reused—Bria will not be called again.</p>
                  <button type="button" onClick={() => setActivePanel('edit')} className="h-10 rounded-lg bg-gradient-to-r from-violet-600 to-fuchsia-600 text-[10px] font-bold text-white">Done</button>
                </div> : threeDPreviewBlob ? <div className="grid grid-cols-2 gap-2">
                  <button type="button" onClick={() => void applyThreeDCustomizePreview()} disabled={threeDApplyBusy || threeDBusy} className="flex h-10 items-center justify-center gap-1.5 rounded-lg bg-gradient-to-r from-violet-600 to-fuchsia-600 px-2 text-[9px] font-bold text-white disabled:opacity-50">{threeDApplyBusy ? 'Applying…' : <><Check className="h-3.5 w-3.5" /> Apply</>}</button>
                  <button type="button" onClick={resetThreeDCustomize} disabled={threeDBusy || threeDApplyBusy} className="h-10 rounded-lg border border-white/10 px-2 text-[9px] font-semibold text-slate-300 hover:bg-white/[0.06] disabled:opacity-50">Reset</button>
                </div> : <div className="grid grid-cols-2 gap-2">
                  <button type="button" onClick={() => void generateThreeDCustomize()} disabled={threeDBusy || threeDApplyBusy} className="flex h-10 items-center justify-center gap-1.5 rounded-lg bg-gradient-to-r from-violet-600 to-fuchsia-600 px-2 text-[9px] font-bold text-white disabled:opacity-50">{threeDBusy ? 'Aperonix is creating 3D…' : <><WandSparkles className="h-3.5 w-3.5" /> Customize</>}</button>
                  <button type="button" onClick={resetThreeDCustomize} disabled={threeDBusy || threeDApplyBusy} className="h-10 rounded-lg border border-white/10 px-2 text-[9px] font-semibold text-slate-300 hover:bg-white/[0.06] disabled:opacity-50">Reset</button>
                </div>}
              </div>
            </> : <div className="rounded-xl border border-dashed border-white/10 p-4 text-center text-[10px] text-slate-400">Select an image element first.</div>}
          </div>}
          {activePanel === 'customize-one-line' && <div className="flex min-h-0 flex-1 flex-col overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden p-3">
            <div className="mb-3 flex shrink-0 items-center gap-2"><button type="button" onClick={() => setActivePanel('customize')} className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10" aria-label="Back to Customize"><ArrowLeft className="h-4 w-4" /></button><h3 className="whitespace-nowrap text-[10px] font-bold tracking-tight text-white">Customize your element in One Line</h3></div>
            {selectedElement?.kind === 'image' ? <>
              <div className="mb-3 flex shrink-0 flex-col gap-2">
                <span className="text-[10px] font-semibold text-slate-200">{oneLinePreviewUrl ? 'One Line preview' : 'Selected element'}</span>
                <div className="relative flex h-64 items-center justify-center overflow-hidden rounded-xl border border-white/10 bg-[linear-gradient(45deg,#171b2a_25%,transparent_25%),linear-gradient(-45deg,#171b2a_25%,transparent_25%),linear-gradient(45deg,transparent_75%,#171b2a_75%),linear-gradient(-45deg,transparent_75%,#171b2a_75%)] bg-[length:18px_18px] bg-[position:0_0,0_9px,9px_-9px,-9px_0]">
                  <img src={oneLinePreviewUrl || selectedElement.url} alt={oneLinePreviewUrl ? 'One Line preview' : 'Selected image'} draggable={false} className="relative z-0 h-full max-h-full w-full max-w-full object-contain" />
                  {oneLineBusy && <StudioAIParticleLoader message="Aperonix is creating your One Line element…" />}
                </div>
                <p className="text-[8px] leading-4 text-slate-500">Your original canvas stays unchanged until you apply the preview.</p>
              </div>
              <div className="mt-auto flex min-h-0 flex-col gap-2">
                {oneLineError && <p role="alert" className="rounded-lg border border-rose-300/20 bg-rose-400/[0.06] p-2 text-[9px] leading-4 text-rose-200">{oneLineError}</p>}
                {selectedElementIsOneLine ? <div className="flex flex-col gap-2 rounded-xl border border-fuchsia-300/20 bg-fuchsia-500/[0.06] p-3">
                  <p className="text-[10px] font-semibold text-fuchsia-100">One Line style already applied</p>
                  <p className="text-[9px] leading-4 text-slate-400">This saved element is already the One Line version. It is being reused—Bria will not be called again.</p>
                  <button type="button" onClick={() => setActivePanel('edit')} className="h-10 rounded-lg bg-gradient-to-r from-violet-600 to-fuchsia-600 text-[10px] font-bold text-white">Done</button>
                </div> : oneLinePreviewBlob ? <div className="grid grid-cols-2 gap-2">
                  <button type="button" onClick={() => void applyOneLineCustomizePreview()} disabled={oneLineApplyBusy || oneLineBusy} className="flex h-10 items-center justify-center gap-1.5 rounded-lg bg-gradient-to-r from-violet-600 to-fuchsia-600 px-2 text-[9px] font-bold text-white disabled:opacity-50">{oneLineApplyBusy ? 'Applying…' : <><Check className="h-3.5 w-3.5" /> Apply</>}</button>
                  <button type="button" onClick={resetOneLineCustomize} disabled={oneLineBusy || oneLineApplyBusy} className="h-10 rounded-lg border border-white/10 px-2 text-[9px] font-semibold text-slate-300 hover:bg-white/[0.06] disabled:opacity-50">Reset</button>
                </div> : <div className="grid grid-cols-2 gap-2">
                  <button type="button" onClick={() => void generateOneLineCustomize()} disabled={oneLineBusy || oneLineApplyBusy} className="flex h-10 items-center justify-center gap-1.5 rounded-lg bg-gradient-to-r from-violet-600 to-fuchsia-600 px-2 text-[9px] font-bold text-white disabled:opacity-50">{oneLineBusy ? 'Aperonix is creating One Line…' : <><WandSparkles className="h-3.5 w-3.5" /> Customize</>}</button>
                  <button type="button" onClick={resetOneLineCustomize} disabled={oneLineBusy || oneLineApplyBusy} className="h-10 rounded-lg border border-white/10 px-2 text-[9px] font-semibold text-slate-300 hover:bg-white/[0.06] disabled:opacity-50">Reset</button>
                </div>}
              </div>
            </> : <div className="rounded-xl border border-dashed border-white/10 p-4 text-center text-[10px] text-slate-400">Select an image element first.</div>}
          </div>}
          {activePanel === 'customize-realistic' && <div className="flex min-h-0 flex-1 flex-col overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden p-3">
            <div className="mb-3 flex shrink-0 items-center gap-2"><button type="button" onClick={() => setActivePanel('customize')} className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10" aria-label="Back to Customize"><ArrowLeft className="h-4 w-4" /></button><h3 className="whitespace-nowrap text-[10px] font-bold tracking-tight text-white">Customize your element in Realistic</h3></div>
            {selectedElement?.kind === 'image' ? <>
              <div className="mb-3 flex shrink-0 flex-col gap-2">
                <span className="text-[10px] font-semibold text-slate-200">{realisticPreviewUrl ? 'Realistic preview' : 'Selected element'}</span>
                <div className="relative flex h-64 items-center justify-center overflow-hidden rounded-xl border border-white/10 bg-[linear-gradient(45deg,#171b2a_25%,transparent_25%),linear-gradient(-45deg,#171b2a_25%,transparent_25%),linear-gradient(45deg,transparent_75%,#171b2a_75%),linear-gradient(-45deg,transparent_75%,#171b2a_75%)] bg-[length:18px_18px] bg-[position:0_0,0_9px,9px_-9px,-9px_0]">
                  <img src={realisticPreviewUrl || selectedElement.url} alt={realisticPreviewUrl ? 'Realistic preview' : 'Selected image'} draggable={false} className="relative z-0 h-full max-h-full w-full max-w-full object-contain" />
                  {realisticBusy && <StudioAIParticleLoader message="Aperonix is creating your Realistic element…" />}
                </div>
                <p className="text-[8px] leading-4 text-slate-500">Your original canvas stays unchanged until you apply the preview.</p>
              </div>
              <div className="mt-auto flex min-h-0 flex-col gap-2">
                {realisticError && <p role="alert" className="rounded-lg border border-rose-300/20 bg-rose-400/[0.06] p-2 text-[9px] leading-4 text-rose-200">{realisticError}</p>}
                {selectedElementIsRealistic ? <div className="flex flex-col gap-2 rounded-xl border border-fuchsia-300/20 bg-fuchsia-500/[0.06] p-3">
                  <p className="text-[10px] font-semibold text-fuchsia-100">Realistic style already applied</p>
                  <p className="text-[9px] leading-4 text-slate-400">This saved element is already the Realistic version. It is being reused—Bria will not be called again.</p>
                  <button type="button" onClick={() => setActivePanel('edit')} className="h-10 rounded-lg bg-gradient-to-r from-violet-600 to-fuchsia-600 text-[10px] font-bold text-white">Done</button>
                </div> : realisticPreviewBlob ? <div className="grid grid-cols-2 gap-2">
                  <button type="button" onClick={() => void applyRealisticCustomizePreview()} disabled={realisticApplyBusy || realisticBusy} className="flex h-10 items-center justify-center gap-1.5 rounded-lg bg-gradient-to-r from-violet-600 to-fuchsia-600 px-2 text-[9px] font-bold text-white disabled:opacity-50">{realisticApplyBusy ? 'Applying…' : <><Check className="h-3.5 w-3.5" /> Apply</>}</button>
                  <button type="button" onClick={resetRealisticCustomize} disabled={realisticBusy || realisticApplyBusy} className="h-10 rounded-lg border border-white/10 px-2 text-[9px] font-semibold text-slate-300 hover:bg-white/[0.06] disabled:opacity-50">Reset</button>
                </div> : <div className="grid grid-cols-2 gap-2">
                  <button type="button" onClick={() => void generateRealisticCustomize()} disabled={realisticBusy || realisticApplyBusy} className="flex h-10 items-center justify-center gap-1.5 rounded-lg bg-gradient-to-r from-violet-600 to-fuchsia-600 px-2 text-[9px] font-bold text-white disabled:opacity-50">{realisticBusy ? 'Aperonix is creating Realistic…' : <><WandSparkles className="h-3.5 w-3.5" /> Customize</>}</button>
                  <button type="button" onClick={resetRealisticCustomize} disabled={realisticBusy || realisticApplyBusy} className="h-10 rounded-lg border border-white/10 px-2 text-[9px] font-semibold text-slate-300 hover:bg-white/[0.06] disabled:opacity-50">Reset</button>
                </div>}
              </div>
            </> : <div className="rounded-xl border border-dashed border-white/10 p-4 text-center text-[10px] text-slate-400">Select an image element first.</div>}
          </div>}
          {activePanel === 'customize-3d' && <div className="flex min-h-0 flex-1 flex-col overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden p-3">
            <div className="mb-3 flex shrink-0 items-center gap-2"><button type="button" onClick={() => setActivePanel('customize')} className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10" aria-label="Back to Customize"><ArrowLeft className="h-4 w-4" /></button><h3 className="whitespace-nowrap text-[10px] font-bold tracking-tight text-white">Customize your element in 3D</h3></div>
            {selectedElement?.kind === 'image' ? <>
              <div className="mb-3 flex shrink-0 flex-col gap-2">
                <span className="text-[10px] font-semibold text-slate-200">{threeDPreviewUrl ? '3D preview' : 'Selected element'}</span>
                <div className="relative flex h-64 items-center justify-center overflow-hidden rounded-xl border border-white/10 bg-[linear-gradient(45deg,#171b2a_25%,transparent_25%),linear-gradient(-45deg,#171b2a_25%,transparent_25%),linear-gradient(45deg,transparent_75%,#171b2a_75%),linear-gradient(-45deg,transparent_75%,#171b2a_75%)] bg-[length:18px_18px] bg-[position:0_0,0_9px,9px_-9px,-9px_0]">
                  <img src={threeDPreviewUrl || selectedElement.url} alt={threeDPreviewUrl ? '3D preview' : 'Selected image'} draggable={false} className="relative z-0 h-full max-h-full w-full max-w-full object-contain" />
                  {threeDBusy && <StudioAIParticleLoader message="Aperonix is creating your 3D element…" />}
                </div>
                <p className="text-[8px] leading-4 text-slate-500">Your original canvas stays unchanged until you apply the preview.</p>
              </div>
              <div className="mt-auto flex min-h-0 flex-col gap-2">
                {threeDError && <p role="alert" className="rounded-lg border border-rose-300/20 bg-rose-400/[0.06] p-2 text-[9px] leading-4 text-rose-200">{threeDError}</p>}
                {selectedElementIs3D ? <div className="flex flex-col gap-2 rounded-xl border border-fuchsia-300/20 bg-fuchsia-500/[0.06] p-3">
                  <p className="text-[10px] font-semibold text-fuchsia-100">3D style already applied</p>
                  <p className="text-[9px] leading-4 text-slate-400">This saved element is already the 3D version. It is being reused—Bria will not be called again.</p>
                  <button type="button" onClick={() => setActivePanel('edit')} className="h-10 rounded-lg bg-gradient-to-r from-violet-600 to-fuchsia-600 text-[10px] font-bold text-white">Done</button>
                </div> : threeDPreviewBlob ? <div className="grid grid-cols-2 gap-2">
                  <button type="button" onClick={() => void applyThreeDCustomizePreview()} disabled={threeDApplyBusy || threeDBusy} className="flex h-10 items-center justify-center gap-1.5 rounded-lg bg-gradient-to-r from-violet-600 to-fuchsia-600 px-2 text-[9px] font-bold text-white disabled:opacity-50">{threeDApplyBusy ? 'Applying…' : <><Check className="h-3.5 w-3.5" /> Apply</>}</button>
                  <button type="button" onClick={resetThreeDCustomize} disabled={threeDBusy || threeDApplyBusy} className="h-10 rounded-lg border border-white/10 px-2 text-[9px] font-semibold text-slate-300 hover:bg-white/[0.06] disabled:opacity-50">Reset</button>
                </div> : <div className="grid grid-cols-2 gap-2">
                  <button type="button" onClick={() => void generateThreeDCustomize()} disabled={threeDBusy || threeDApplyBusy} className="flex h-10 items-center justify-center gap-1.5 rounded-lg bg-gradient-to-r from-violet-600 to-fuchsia-600 px-2 text-[9px] font-bold text-white disabled:opacity-50">{threeDBusy ? 'Aperonix is creating 3D…' : <><WandSparkles className="h-3.5 w-3.5" /> Customize</>}</button>
                  <button type="button" onClick={resetThreeDCustomize} disabled={threeDBusy || threeDApplyBusy} className="h-10 rounded-lg border border-white/10 px-2 text-[9px] font-semibold text-slate-300 hover:bg-white/[0.06] disabled:opacity-50">Reset</button>
                </div>}
              </div>
            </> : <div className="rounded-xl border border-dashed border-white/10 p-4 text-center text-[10px] text-slate-400">Select an image element first.</div>}
          </div>}
          {activePanel === 'adjust' && <div className="flex min-h-0 flex-1 flex-col overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden p-4">
            <div className="mb-3 flex items-center gap-2"><button type="button" onClick={() => setActivePanel(selectedElement?.kind === 'video' ? 'edit' : 'edit-tools')} className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10" aria-label={selectedElement?.kind === 'video' ? 'Back to Edit' : 'Back to Tools'}><ArrowLeft className="h-4 w-4" /></button><h3 className="text-[12px] font-bold text-white">Adjust</h3></div>
            {selectedElement ? <>
              {(selectedElement.kind === 'video' ? ([
                ['temperature','Temperature'],['warm','Warm'],['brightness','Brightness'],['contrast','Contrast'],['highlights','Highlights'],['shadows','Shadows'],['darkness','Darkness']
              ] as const) : ([
                ['temperature','Temperature'],['warm','Warm'],['brightness','Brightness'],['contrast','Contrast'],['highlights','Highlights'],['shadows','Shadows'],['darkness','Darkness'],['sharpness','Sharpness'],['clarity','Clarity'],['outline','Outline'],['frame','Frame']
              ] as const)).map(([key,label]) => { const value=selectedElement.adjustments?.[key] ?? 0; return <div key={key} className="border-b border-white/[0.06] py-3"><div className="mb-2 flex items-center justify-between"><label htmlFor={'studio-adjust-'+key} className="text-[10px] font-medium text-slate-200">{label}</label><span className="min-w-[42px] rounded-md border border-white/10 bg-[#080c18] px-2 py-1 text-right text-[10px] font-semibold tabular-nums text-white">{value}%</span></div><input id={'studio-adjust-'+key} aria-label={label} type="range" min="-100" max="100" step="1" value={value} onChange={event=>{const next=Number(event.target.value);setElements(items=>items.map(item=>item.id===selectedElement.id?{...item,adjustments:{...(item.adjustments||{}),[key]:next}}:item))}} className="h-2 w-full cursor-pointer accent-fuchsia-500" /></div> })}
              {selectedElement.kind === 'video' && <p className="mt-3 rounded-lg border border-sky-300/10 bg-sky-400/[0.04] p-2 text-[8px] leading-4 text-slate-400">Video adjustments are rendered in the live preview and final video export.</p>}
              <button type="button" onClick={()=>setElements(items=>items.map(item=>item.id===selectedElement.id?{...item,adjustments:{}}:item))} className="mt-4 w-full rounded-lg border border-white/10 py-2.5 text-[10px] font-semibold text-slate-300 transition hover:bg-white/[0.06]">Reset adjustments</button>
            </> : <p className="rounded-xl border border-dashed border-white/10 p-4 text-center text-[10px] text-slate-400">Select an image or video element first.</p>}
          </div>}
          {activePanel === 'speed' && <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden p-4">
            <button type="button" onClick={() => setActivePanel('edit')} className="inline-flex w-fit items-center gap-1.5 rounded-lg px-2 py-1.5 text-[9px] font-semibold text-slate-300 hover:bg-white/[0.06]"><ArrowLeft className="h-3.5 w-3.5"/>Back to Edit</button>
            {selectedElement?.kind === 'video' ? <>
              <section className="rounded-xl border border-white/10 bg-black/20 p-3">
                <div className="mb-3 flex items-center justify-between"><div><h3 className="text-[11px] font-bold text-white">Video Speed</h3><p className="mt-1 text-[8px] text-slate-500">Control how fast this video overlay plays.</p></div><Gauge className="h-5 w-5 text-fuchsia-200"/></div>
                <div className="mb-3 flex items-center justify-between rounded-lg border border-white/[0.08] bg-[#080b16] px-3 py-3"><span className="text-[9px] font-medium text-slate-400">Playback speed</span><span className="text-[22px] font-bold tabular-nums text-white">{Number(normalizeStudioVideoPlaybackRate(selectedElement.playbackRate).toFixed(2))}<span className="ml-1 text-[12px] text-fuchsia-200">×</span></span></div>
                <input aria-label="Video playback speed" type="range" min="0.25" max="2" step="0.05" value={normalizeStudioVideoPlaybackRate(selectedElement.playbackRate)} onChange={event=>setSelectedVideoPlaybackRate(Number(event.target.value))} className="w-full accent-fuchsia-500"/>
                <div className="mt-1 flex justify-between text-[8px] tabular-nums text-slate-500"><span>0.25×</span><span>1×</span><span>2×</span></div>
                <div className="mt-4 grid grid-cols-5 gap-1.5">{[0.25,0.5,1,1.5,2].map(rate=><button key={rate} type="button" aria-pressed={Math.abs(normalizeStudioVideoPlaybackRate(selectedElement.playbackRate)-rate)<0.001} onClick={()=>setSelectedVideoPlaybackRate(rate)} className={'rounded-lg border px-1 py-2 text-[9px] font-semibold tabular-nums transition '+(Math.abs(normalizeStudioVideoPlaybackRate(selectedElement.playbackRate)-rate)<0.001?'border-fuchsia-300/50 bg-fuchsia-500/10 text-fuchsia-100':'border-white/10 bg-white/[0.025] text-slate-300 hover:bg-white/[0.06]')}>{rate}×</button>)}</div>
                <p className="mt-3 text-[8px] leading-4 text-slate-500">Speed is saved with this video element, reflected in the timeline duration, live playback and final exported video. Other elements and photo overlays are unchanged.</p>
              </section>
            </> : <p className="rounded-xl border border-dashed border-white/10 p-4 text-center text-[10px] text-slate-400">Select a video element on the canvas or timeline.</p>}
          </div>}
          {activePanel === 'trim' && <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden p-4">
            <button type="button" onClick={cancelVideoTrimDraft} className="inline-flex w-fit items-center gap-1.5 rounded-lg px-2 py-1.5 text-[9px] font-semibold text-slate-300 hover:bg-white/[0.06]"><ArrowLeft className="h-3.5 w-3.5"/>Back to Edit</button>
            {selectedElement?.kind === 'video' ? <>
              <section className="rounded-xl border border-white/10 bg-black/20 p-3">
                <div className="mb-2 flex items-center justify-between gap-2"><div><h3 className="text-[11px] font-bold text-white">Video preview</h3><p className="mt-1 max-w-[170px] truncate text-[8px] text-slate-500">{selectedElement.name}</p></div><span className="rounded-md border border-white/10 bg-[#080b16] px-2 py-1 text-[9px] font-semibold tabular-nums text-fuchsia-200">{Number(normalizeStudioVideoPlaybackRate(selectedElement.playbackRate).toFixed(2))}×</span></div>
                <div className="relative flex h-40 items-center justify-center overflow-hidden rounded-lg border border-white/10 bg-[#070912]">
                  <video key={selectedElement.id} ref={trimPreviewVideoRef} src={selectedElement.url} muted playsInline preload="metadata" className="h-full max-h-full w-full object-contain" onLoadedMetadata={event=>{const video=event.currentTarget;video.playbackRate=normalizeStudioVideoPlaybackRate(selectedElement.playbackRate);video.currentTime=trimDraftStart;setTrimPreviewTime(trimDraftStart)}} onTimeUpdate={event=>{const video=event.currentTarget;setTrimPreviewTime(video.currentTime);if(video.currentTime>=trimDraftEnd-0.04){video.pause();video.currentTime=trimDraftStart;setTrimPreviewTime(trimDraftStart);setTrimPreviewPlaying(false)}}} onPlay={()=>setTrimPreviewPlaying(true)} onPause={()=>setTrimPreviewPlaying(false)} />
                  {!trimPreviewPlaying && <button type="button" onClick={toggleTrimPreviewPlayback} aria-label="Play trimmed video preview" className="absolute flex h-11 w-11 items-center justify-center rounded-full border border-white/20 bg-black/65 text-white shadow-lg"><Play className="ml-0.5 h-5 w-5"/></button>}
                </div>
                <div className="mt-2 flex items-center justify-between gap-2"><span className="text-[8px] tabular-nums text-slate-400">{formatTime(trimPreviewTime)}</span><div className="flex items-center gap-1.5"><button type="button" onClick={()=>{const video=trimPreviewVideoRef.current;video?.pause();if(video)video.currentTime=trimDraftStart;setTrimPreviewTime(trimDraftStart);setTrimPreviewPlaying(false)}} aria-label="Stop trim preview" className="flex h-8 items-center justify-center gap-1 rounded-lg border border-white/10 px-2 text-[8px] font-semibold text-slate-300"><Square className="h-3 w-3 fill-current"/>Stop</button><button type="button" onClick={toggleTrimPreviewPlayback} className="flex h-8 min-w-20 items-center justify-center gap-1.5 rounded-lg bg-gradient-to-r from-violet-600 to-fuchsia-600 px-3 text-[9px] font-bold text-white">{trimPreviewPlaying?<><Pause className="h-3.5 w-3.5"/>Pause</>:<><Play className="h-3.5 w-3.5"/>Play</>}</button></div><span className="text-[8px] tabular-nums text-slate-400">{formatTime(trimDraftEnd)}</span></div>
              </section>
              <section className="rounded-xl border border-white/10 bg-black/20 p-3">
                <div className="mb-2 flex items-center justify-between"><h3 className="text-[11px] font-bold text-white">Trim video</h3><span className="text-[8px] text-slate-500">Drag either end</span></div>
                <div ref={trimTimelineRef} className="relative h-[76px] w-full touch-none select-none overflow-hidden rounded-lg border border-white/10 bg-[#080b16]">
                  <StudioTimelineThumbnail src={selectedElement.url} kind="video" trimStart={0} trimEnd={selectedElement.duration} count={8} className="absolute inset-0 opacity-90"/>
                  <div className="pointer-events-none absolute inset-y-0 left-0 bg-black/65" style={{width:Math.min(100,Math.max(0,trimDraftStart/Math.max(0.1,selectedElement.duration)*100))+'%'}}/>
                  <div className="pointer-events-none absolute inset-y-0 right-0 bg-black/65" style={{width:Math.min(100,Math.max(0,(selectedElement.duration-trimDraftEnd)/Math.max(0.1,selectedElement.duration)*100))+'%'}}/>
                  <div className="pointer-events-none absolute inset-y-0 border-y-2 border-fuchsia-300/90 bg-fuchsia-400/10" style={{left:(trimDraftStart/Math.max(0.1,selectedElement.duration)*100)+'%',width:((trimDraftEnd-trimDraftStart)/Math.max(0.1,selectedElement.duration)*100)+'%'}}/>
                  <button type="button" aria-label="Trim video start" title="Drag to trim video start" onPointerDown={event=>beginVideoTrimHandle(event,'left')} onPointerMove={moveVideoTrimHandle} onPointerUp={endVideoTrimHandle} onPointerCancel={endVideoTrimHandle} className="absolute inset-y-0 z-20 w-4 -translate-x-1/2 cursor-ew-resize touch-none rounded-l-md border-y border-l-2 border-white bg-fuchsia-500 shadow-[0_0_10px_rgba(217,70,239,.5)]" style={{left:(trimDraftStart/Math.max(0.1,selectedElement.duration)*100)+'%'}}><span className="mx-auto block h-7 w-0.5 rounded-full bg-white/90"/></button>
                  <button type="button" aria-label="Trim video end" title="Drag to trim video end" onPointerDown={event=>beginVideoTrimHandle(event,'right')} onPointerMove={moveVideoTrimHandle} onPointerUp={endVideoTrimHandle} onPointerCancel={endVideoTrimHandle} className="absolute inset-y-0 z-20 w-4 -translate-x-1/2 cursor-ew-resize touch-none rounded-r-md border-y border-r-2 border-white bg-fuchsia-500 shadow-[0_0_10px_rgba(217,70,239,.5)]" style={{left:(trimDraftEnd/Math.max(0.1,selectedElement.duration)*100)+'%'}}><span className="mx-auto block h-7 w-0.5 rounded-full bg-white/90"/></button>
                </div>
                <div className="mt-2 grid grid-cols-2 gap-2"><div className="rounded-lg border border-white/[0.08] bg-[#080b16] p-2"><span className="block text-[8px] text-slate-500">Start</span><span className="mt-1 block text-[11px] font-semibold tabular-nums text-white">{formatTime(trimDraftStart)}</span></div><div className="rounded-lg border border-white/[0.08] bg-[#080b16] p-2"><span className="block text-[8px] text-slate-500">End</span><span className="mt-1 block text-[11px] font-semibold tabular-nums text-white">{formatTime(trimDraftEnd)}</span></div></div>
                <div className="mt-2 flex items-center justify-between"><div><span className="text-[8px] text-slate-500">Timeline duration</span><p className="mt-0.5 text-[11px] font-bold tabular-nums text-fuchsia-200">{formatTime(getStudioVideoTimelineDuration(trimDraftStart, trimDraftEnd, selectedElement.playbackRate))}</p></div><button type="button" onClick={()=>{trimPreviewVideoRef.current?.pause();setTrimPreviewPlaying(false);setTrimDraftRange({elementId:selectedElement.id,trimStart:0,trimEnd:selectedElement.duration});setTrimPreviewTime(0)}} className="rounded-lg border border-white/10 px-3 py-2 text-[9px] font-semibold text-slate-300 hover:bg-white/[0.06]">Reset trim</button></div>
                <p className="mt-3 text-[8px] leading-4 text-slate-500">Trim changes are preview-only. The timeline and export update only after you click Done.</p>
              </section>
              <div className="grid grid-cols-2 gap-2 pb-1">
                <button type="button" onClick={cancelVideoTrimDraft} className="h-10 rounded-lg border border-white/10 bg-white/[0.03] text-[10px] font-semibold text-slate-300 transition hover:bg-white/[0.07]">Cancel</button>
                <button type="button" onClick={applyVideoTrimDraft} disabled={!trimDraftForSelectedElement || trimDraftEnd - trimDraftStart < 0.1} className="h-10 rounded-lg bg-gradient-to-r from-violet-600 to-fuchsia-600 text-[10px] font-bold text-white shadow-md transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40">Done</button>
              </div>
            </> : <p className="rounded-xl border border-dashed border-white/10 p-4 text-center text-[10px] text-slate-400">Select a video element on the canvas or timeline to trim it.</p>}
          </div>}
{activePanel === 'crop' && <div className="flex min-h-0 flex-1 flex-col overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden p-4">
            <div className="mb-3 flex items-center gap-2"><button type="button" onClick={() => setActivePanel(cropReturnPanel)} className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10" aria-label={cropReturnPanel === 'edit' ? 'Back to Edit' : 'Back to Tools'} title={cropReturnPanel === 'edit' ? 'Back to Edit' : 'Back to Tools'}><ArrowLeft className="h-4 w-4" /></button><h3 className="text-[12px] font-bold text-white">Crop</h3><button type="button" onClick={() => selectedElement && setElements(items=>items.map(item=>item.id===selectedElement.id?{...item,cropLeft:0,cropRight:0,cropTop:0,cropBottom:0,rotation:0,flipX:false,flipY:false,skewX:0,skewY:0}:item))} className="ml-auto text-[9px] font-semibold text-fuchsia-300">Reset</button></div>
            {selectedElement ? <>
              <div className="mb-4 flex h-48 items-center justify-center overflow-hidden rounded-xl border border-white/10 bg-[linear-gradient(45deg,#171b2a_25%,transparent_25%),linear-gradient(-45deg,#171b2a_25%,transparent_25%),linear-gradient(45deg,transparent_75%,#171b2a_75%),linear-gradient(-45deg,transparent_75%,#171b2a_75%)] bg-[length:20px_20px] bg-[position:0_0,0_10px,10px_-10px,-10px_0]">
                {selectedElement.kind==='image' ? <img src={selectedElement.url} alt={selectedElement.name} className="max-h-full max-w-full object-contain" style={{clipPath:'inset('+(selectedElement.cropTop||0)*100+'% '+(selectedElement.cropRight||0)*100+'% '+(selectedElement.cropBottom||0)*100+'% '+(selectedElement.cropLeft||0)*100+'%)',transform:'perspective(900px) rotate('+(selectedElement.rotation||0)+'deg) skew('+(selectedElement.skewX||0)+'deg,'+(selectedElement.skewY||0)+'deg) scale('+(selectedElement.flipX?-1:1)+','+(selectedElement.flipY?-1:1)+')'}} /> : <video src={selectedElement.url} muted autoPlay loop playsInline className="max-h-full max-w-full object-contain" style={{clipPath:'inset('+(selectedElement.cropTop||0)*100+'% '+(selectedElement.cropRight||0)*100+'% '+(selectedElement.cropBottom||0)*100+'% '+(selectedElement.cropLeft||0)*100+'%)',transform:'perspective(900px) rotate('+(selectedElement.rotation||0)+'deg) skew('+(selectedElement.skewX||0)+'deg,'+(selectedElement.skewY||0)+'deg) scale('+(selectedElement.flipX?-1:1)+','+(selectedElement.flipY?-1:1)+')'}} />}
              </div>
                <h4 className="mb-2 text-[10px] font-bold text-slate-200">Crop measurements</h4>
                {([['cropLeft','Left'],['cropRight','Right'],['cropTop','Top'],['cropBottom','Bottom']] as const).map(([key,label])=>{const value=selectedElement[key]||0;return <div key={key} className="border-b border-white/[0.06] py-2"><div className="mb-1 flex justify-between text-[9px] text-slate-300"><label>{label}</label><span className="tabular-nums">{Math.round(value*100)}%</span></div><input aria-label={'Crop '+label} type="range" min="0" max="80" step="1" value={Math.round(value*100)} onChange={event=>{const next=Number(event.target.value)/100;setElements(items=>items.map(item=>item.id===selectedElement.id?{...item,[key]:Math.min(next,0.8-(item[key==='cropLeft'?'cropRight':key==='cropRight'?'cropLeft':key==='cropTop'?'cropBottom':'cropTop']||0))}:item))}} className="w-full accent-fuchsia-500" /></div>})}              <h4 className="mb-2 mt-4 text-[10px] font-bold text-slate-200">Transform</h4>
              <div className="grid grid-cols-2 gap-2"><button type="button" onClick={()=>setElements(items=>items.map(item=>item.id===selectedElement.id?{...item,flipX:!item.flipX}:item))} className="flex items-center justify-center gap-2 rounded-lg border border-white/10 py-2 text-[9px] text-slate-200"><FlipHorizontal className="h-4 w-4"/>Flip horizontal</button><button type="button" onClick={()=>setElements(items=>items.map(item=>item.id===selectedElement.id?{...item,flipY:!item.flipY}:item))} className="flex items-center justify-center gap-2 rounded-lg border border-white/10 py-2 text-[9px] text-slate-200"><FlipVertical className="h-4 w-4"/>Flip vertical</button></div>
              {([['rotation','Rotate',-180,180],['skewX','Tilt left / right',-45,45],['skewY','Tilt up / down',-45,45]] as const).map(([key,label,min,max])=>{const value=selectedElement[key]||0;return <div key={key} className="border-b border-white/[0.06] py-3"><div className="mb-2 flex justify-between text-[9px] text-slate-200"><label>{label}</label><span className="tabular-nums">{value}°</span></div><input aria-label={label} type="range" min={min} max={max} step="1" value={value} onChange={event=>{const next=Number(event.target.value);setElements(items=>items.map(item=>item.id===selectedElement.id?{...item,[key]:next}:item))}} className="w-full accent-fuchsia-500"/></div>})}
            </> : <p className="rounded-xl border border-dashed border-white/10 p-4 text-center text-[10px] text-slate-400">Select an image or video element first.</p>}
          </div>}
          {activePanel === 'background-replace' && <div className="flex min-h-0 flex-1 flex-col overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden p-3">
            <div className="mb-3 flex shrink-0 items-center gap-2">
              <button type="button" onClick={() => setActivePanel(backgroundReplaceReturnPanel)} className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10" aria-label={backgroundReplaceReturnPanel === 'edit' ? 'Back to Edit' : 'Back to Tools'}><ArrowLeft className="h-4 w-4" /></button>
              <div className="min-w-0"><h3 className="text-[12px] font-bold text-white">Background Replace</h3><p className="text-[9px] text-slate-500">New scene · original subject preserved</p></div>
              <ImagePlus className="ml-auto h-7 w-7 shrink-0 text-fuchsia-200" />
            </div>
            {selectedElement?.kind === 'image' ? <>
              <div className="mb-3 shrink-0">
                <div className="mb-2 flex items-center justify-between gap-2"><span className="text-[10px] font-semibold text-slate-200">{backgroundReplacePreviewUrl ? 'New background preview' : 'Selected photo'}</span><span className="max-w-[112px] truncate text-[8px] text-slate-500">{selectedElement.name}</span></div>
                <div className="relative flex h-44 items-center justify-center overflow-hidden rounded-xl border border-white/10 bg-[linear-gradient(45deg,#171b2a_25%,transparent_25%),linear-gradient(-45deg,#171b2a_25%,transparent_25%),linear-gradient(45deg,transparent_75%,#171b2a_75%),linear-gradient(-45deg,transparent_75%,#171b2a_75%)] bg-[length:18px_18px] bg-[position:0_0,0_9px,9px_-9px,-9px_0]">
                  <img src={backgroundReplacePreviewUrl || selectedElement.url} alt={backgroundReplacePreviewUrl ? 'Background replacement preview' : 'Selected image for background replacement'} draggable={false} className="relative z-0 max-h-full max-w-full object-contain" />
                  {backgroundReplaceBusy && <StudioAIParticleLoader message="Aperonix is creating your new background…" detail="Your original photo remains untouched until you apply the preview." />}
                </div>
                <p className="mt-2 text-[8px] leading-4 text-slate-500">Preview only. Your original canvas stays unchanged until you apply the result.</p>
              </div>
              <div className="mt-auto flex min-h-0 flex-col gap-2">
                <label htmlFor="studio-background-replace-prompt" className="text-[10px] font-semibold text-slate-200">Describe the new background</label>
                <textarea id="studio-background-replace-prompt" value={backgroundReplacePrompt} onChange={event => {
                  setBackgroundReplacePrompt(event.target.value)
                  if (backgroundReplacePreviewUrlRef.current) {
                    URL.revokeObjectURL(backgroundReplacePreviewUrlRef.current)
                    backgroundReplacePreviewUrlRef.current = null
                    setBackgroundReplacePreviewUrl(null)
                    setBackgroundReplacePreviewBlob(null)
                  }
                }} maxLength={1200} rows={3} disabled={backgroundReplaceBusy || backgroundReplaceApplyBusy} placeholder="Example: A beautiful beach at golden hour, soft waves, warm sunlight and a natural cinematic look…" className="min-h-[88px] w-full resize-y rounded-xl border border-white/10 bg-[#080b16] p-3 text-[10px] leading-5 text-white outline-none transition placeholder:text-slate-600 focus:border-fuchsia-300/50 disabled:opacity-60" />
                <p className="text-[8px] leading-4 text-slate-500">Describe the place, lighting and mood. Bria currently works best with English background prompts.</p>
                <div className="flex flex-wrap gap-1.5">
                  {([
                    ['Studio', 'A premium photography studio with a clean warm beige backdrop, soft diffused light and subtle natural shadows.'],
                    ['Office', 'A modern luxury office with large glass windows, warm daylight, tasteful furniture and a softly blurred city view.'],
                    ['Beach', 'A peaceful tropical beach at golden hour with gentle waves, warm sunset light and a natural cinematic atmosphere.'],
                    ['Nature', 'A lush green garden with soft morning sunlight, distant trees and a beautifully blurred natural background.'],
                  ] as const).map(([label,prompt]) => <button key={label} type="button" disabled={backgroundReplaceBusy || backgroundReplaceApplyBusy} onClick={() => {
                    setBackgroundReplacePrompt(prompt)
                    if (backgroundReplacePreviewUrlRef.current) {
                      URL.revokeObjectURL(backgroundReplacePreviewUrlRef.current)
                      backgroundReplacePreviewUrlRef.current = null
                      setBackgroundReplacePreviewUrl(null)
                      setBackgroundReplacePreviewBlob(null)
                    }
                    setBackgroundReplaceError('')
                  }} className="rounded-full border border-white/10 bg-white/[0.03] px-2.5 py-1.5 text-[8px] font-semibold text-slate-300 transition hover:border-fuchsia-300/40 hover:bg-fuchsia-500/[0.07] disabled:opacity-40">{label}</button>)}
                </div>
                {backgroundReplaceError && <p role="alert" className="rounded-lg border border-rose-300/20 bg-rose-400/[0.06] p-2 text-[9px] leading-4 text-rose-200">{backgroundReplaceError}</p>}
                {backgroundReplacePreviewBlob ? <div className="grid grid-cols-2 gap-2">
                  <button type="button" onClick={() => void applyBackgroundReplacePreview()} disabled={backgroundReplaceApplyBusy || backgroundReplaceBusy} className="flex h-10 items-center justify-center gap-1.5 rounded-lg bg-gradient-to-r from-violet-600 to-fuchsia-600 px-2 text-[9px] font-bold text-white transition hover:brightness-110 disabled:opacity-50">{backgroundReplaceApplyBusy ? <><span className="h-3 w-3 animate-spin rounded-full border-2 border-white/30 border-t-white"/> Applying…</> : <><Check className="h-3.5 w-3.5"/> Apply background</>}</button>
                  <button type="button" onClick={resetBackgroundReplace} disabled={backgroundReplaceBusy || backgroundReplaceApplyBusy} className="h-10 rounded-lg border border-white/10 px-2 text-[9px] font-semibold text-slate-300 transition hover:bg-white/[0.06] disabled:opacity-50">Start over</button>
                </div> : <button type="button" onClick={() => void generateBackgroundReplace()} disabled={backgroundReplaceBusy || backgroundReplaceApplyBusy || backgroundReplacePrompt.trim().length < 3} className="flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-violet-600 to-fuchsia-600 text-[10px] font-bold text-white shadow-lg shadow-fuchsia-950/30 transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50">{backgroundReplaceBusy ? <><span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/30 border-t-white"/> Creating background…</> : <><ImagePlus className="h-4 w-4"/> Replace background</>}</button>}
              </div>
            </> : selectedElement?.kind === 'video' ? <div className="rounded-xl border border-dashed border-white/10 p-4 text-center"><Video className="mx-auto h-6 w-6 text-slate-500"/><p className="mt-2 text-[10px] font-semibold text-slate-200">Image element required</p><p className="mt-1 text-[9px] leading-4 text-slate-500">Background Replace works with still photos and image overlays. Select an image element to create a new background.</p></div> : <div className="rounded-xl border border-dashed border-white/10 p-4 text-center"><ImagePlus className="mx-auto h-6 w-6 text-slate-500"/><p className="mt-2 text-[10px] font-semibold text-slate-200">Select an image element</p><p className="mt-1 text-[9px] leading-4 text-slate-500">Choose a photo or transparent PNG on the canvas or timeline first.</p></div>}
          </div>}

          {activePanel === 'ai-edit' && <div className="flex min-h-0 flex-1 flex-col overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden p-3">
            <div className="mb-3 flex shrink-0 items-center gap-2">
              <button type="button" onClick={() => setActivePanel('edit-tools')} className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10" aria-label="Back to Tools"><ArrowLeft className="h-4 w-4" /></button>
              <div className="min-w-0"><h3 className="text-[12px] font-bold text-white">Edit with AI</h3><p className="text-[9px] text-slate-500">AI image editing · preview first</p></div>
              <img src="/images/aperonix-logo.png" alt="" aria-hidden="true" className="ml-auto h-7 w-7 shrink-0 object-contain" />
            </div>
            {selectedElement?.kind === 'image' ? <>
              <div className="mb-3 shrink-0">
                <div className="mb-2 flex items-center justify-between gap-2"><span className="text-[10px] font-semibold text-slate-200">{aiEditPreviewUrl ? 'AI edit preview' : 'Selected element'}</span><span className="max-w-[112px] truncate text-[8px] text-slate-500">{selectedElement.name}</span></div>
                <div className="relative flex h-44 items-center justify-center overflow-hidden rounded-xl border border-white/10 bg-[linear-gradient(45deg,#171b2a_25%,transparent_25%),linear-gradient(-45deg,#171b2a_25%,transparent_25%),linear-gradient(45deg,transparent_75%,#171b2a_75%),linear-gradient(-45deg,transparent_75%,#171b2a_75%)] bg-[length:18px_18px] bg-[position:0_0,0_9px,9px_-9px,-9px_0]">
                  <img src={aiEditPreviewUrl || selectedElement.url} alt={aiEditPreviewUrl ? 'AI edited image preview' : 'Selected image element'} draggable={false} className="relative z-0 max-h-full max-w-full object-contain" />
                  {aiEditBusy && <StudioAIParticleLoader message="Aperonix is editing your image…" detail="Your original canvas stays unchanged until you apply the preview." />}
                </div>
                <p className="mt-2 text-[8px] leading-4 text-slate-500">Your canvas stays unchanged until you apply this preview.</p>
              </div>
              <div className="mt-auto flex min-h-0 flex-col gap-2">
                <label htmlFor="studio-ai-edit-prompt" className="text-[10px] font-semibold text-slate-200">Describe what you want to change</label>
                <textarea id="studio-ai-edit-prompt" value={aiEditPrompt} onChange={event => {
                  setAiEditPrompt(event.target.value)
                  if (aiEditPreviewUrlRef.current) {
                    URL.revokeObjectURL(aiEditPreviewUrlRef.current)
                    aiEditPreviewUrlRef.current = null
                    setAiEditPreviewUrl(null)
                    setAiEditPreviewBlob(null)
                  }
                }} maxLength={10000} rows={3} disabled={aiEditBusy || aiEditApplyBusy} placeholder="Example: Change the jacket to a premium black leather jacket while keeping the person and pose the same…" className="min-h-[88px] w-full resize-y rounded-xl border border-white/10 bg-[#080b16] p-3 text-[10px] leading-5 text-white outline-none transition placeholder:text-slate-600 focus:border-fuchsia-400/50 disabled:opacity-60" />
                {aiEditError && <p role="alert" className="rounded-lg border border-rose-300/20 bg-rose-400/[0.06] p-2 text-[9px] leading-4 text-rose-200">{aiEditError}</p>}
                {aiEditPreviewBlob ? <div className="grid grid-cols-2 gap-2">
                  <button type="button" onClick={() => void applyAiEditPreview()} disabled={aiEditApplyBusy || aiEditBusy} className="flex h-10 items-center justify-center gap-1.5 rounded-lg bg-gradient-to-r from-violet-600 to-fuchsia-600 px-2 text-[9px] font-bold text-white transition hover:brightness-110 disabled:opacity-50">{aiEditApplyBusy ? <><span className="h-3 w-3 animate-spin rounded-full border-2 border-white/30 border-t-white" /> Applying…</> : <><Check className="h-3.5 w-3.5" /> Apply your edit</>}</button>
                  <button type="button" onClick={resetAiEdit} disabled={aiEditBusy || aiEditApplyBusy} className="h-10 rounded-lg border border-white/10 px-2 text-[9px] font-semibold text-slate-300 transition hover:bg-white/[0.06] disabled:opacity-50">Reset preview</button>
                </div> : <button type="button" onClick={() => void generateAiEdit()} disabled={aiEditBusy || aiEditApplyBusy || aiEditPrompt.trim().length < 3} className="flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-violet-600 to-fuchsia-600 text-[10px] font-bold text-white shadow-lg shadow-violet-950/30 transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50">{aiEditBusy ? <><span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/30 border-t-white" /> Aperonix is editing…</> : <><img src="/images/aperonix-logo.png" alt="" aria-hidden="true" className="h-6 w-6 object-contain" /> Edit</>}</button>}
              </div>
            </> : selectedElement?.kind === 'video' ? <div className="rounded-xl border border-dashed border-white/10 p-4 text-center"><Video className="mx-auto h-6 w-6 text-slate-500" /><p className="mt-2 text-[10px] font-semibold text-slate-200">Image element required</p><p className="mt-1 text-[9px] leading-4 text-slate-500">Bria AI editing works with still images. Select a photo or transparent PNG element to use Edit with AI.</p></div> : <div className="rounded-xl border border-dashed border-white/10 p-4 text-center"><ImagePlus className="mx-auto h-6 w-6 text-slate-500" /><p className="mt-2 text-[10px] font-semibold text-slate-200">Select an image element</p><p className="mt-1 text-[9px] leading-4 text-slate-500">Choose a photo or transparent PNG on the canvas or timeline first.</p></div>}
          </div>}
          {activePanel === 'enhance' && <div className="flex min-h-0 flex-1 flex-col overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden p-3">
            <div className="mb-3 flex shrink-0 items-center gap-2">
              <button type="button" onClick={() => setActivePanel('edit-tools')} className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10" aria-label="Back to Tools"><ArrowLeft className="h-4 w-4" /></button>
              <div className="min-w-0"><h3 className="text-[12px] font-bold text-white">Enhance</h3><p className="text-[9px] text-slate-500">Faithful AI image upscaling</p></div>
              <StudioEnhanceIcon className="ml-auto h-8 w-8 shrink-0 text-fuchsia-200" />
            </div>
            {selectedElement?.kind === 'image' ? <>
              <div className="mb-3 shrink-0">
                <div className="mb-2 flex items-center justify-between gap-2"><span className="text-[10px] font-semibold text-slate-200">{enhancePreviewUrl ? 'Enhanced preview' : 'Selected element'}</span><span className="max-w-[112px] truncate text-[8px] text-slate-500">{selectedElement.name}</span></div>
                <div className="relative flex h-48 items-center justify-center overflow-hidden rounded-xl border border-white/10 bg-[linear-gradient(45deg,#171b2a_25%,transparent_25%),linear-gradient(-45deg,#171b2a_25%,transparent_25%),linear-gradient(45deg,transparent_75%,#171b2a_75%),linear-gradient(-45deg,transparent_75%,#171b2a_75%)] bg-[length:18px_18px] bg-[position:0_0,0_9px,9px_-9px,-9px_0]">
                  <img src={enhancePreviewUrl || selectedElement.url} alt={enhancePreviewUrl ? 'Enhanced image preview' : 'Selected image element'} draggable={false} className="relative z-0 max-h-full max-w-full object-contain" />
                  {enhanceBusy && <StudioAIParticleLoader message="Aperonix is enhancing your image…" detail="Upscaling while preserving the original design." />}
                </div>
                <p className="mt-2 text-[8px] leading-4 text-slate-500">Enhance upscales image detail while preserving original content, colours and transparent PNG alpha. Canvas placement and display size stay unchanged.</p>
              </div>
              {enhanceError && <p role="alert" className="mb-2 rounded-lg border border-rose-300/20 bg-rose-400/[0.06] p-2 text-[9px] leading-4 text-rose-200">{enhanceError}</p>}
              {enhancePreviewBlob ? <div className="mt-auto grid grid-cols-2 gap-2"><button type="button" onClick={() => void applyEnhancePreview()} disabled={enhanceApplyBusy || enhanceBusy} className="flex h-10 items-center justify-center gap-1.5 rounded-lg bg-gradient-to-r from-violet-600 to-fuchsia-600 px-2 text-[9px] font-bold text-white disabled:opacity-50">{enhanceApplyBusy ? 'Applying…' : <><Check className="h-3.5 w-3.5" /> Apply Enhance</>}</button><button type="button" onClick={() => { clearEnhancePreview(); setEnhanceError('') }} disabled={enhanceApplyBusy || enhanceBusy} className="h-10 rounded-lg border border-white/10 px-2 text-[9px] font-semibold text-slate-300">Reset preview</button></div> : <button type="button" onClick={() => void generateEnhancePreview()} disabled={enhanceBusy || enhanceApplyBusy || !selectedElement.storagePath} className="mt-auto flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-violet-600 to-fuchsia-600 text-[10px] font-bold text-white shadow-lg shadow-violet-950/30 transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50">{enhanceBusy ? 'Enhancing…' : <><StudioEnhanceIcon className="h-5 w-5" /> Enhance</>}</button>}
            </> : <div className="rounded-xl border border-dashed border-white/10 p-4 text-center"><ImagePlus className="mx-auto h-6 w-6 text-slate-500" /><p className="mt-2 text-[10px] font-semibold text-slate-200">Select an image element</p><p className="mt-1 text-[9px] leading-4 text-slate-500">Enhance works with photo and transparent PNG elements.</p></div>}
          </div>}
          {activePanel === 'replace' && <div className={'flex min-h-0 flex-1 flex-col overflow-hidden ' + (replaceDedicatedView ? 'p-0' : 'gap-3 p-4')}>
            {selectedElement ? <>
              {!replaceDedicatedView && <section className="shrink-0 rounded-xl border border-white/10 bg-black/20 p-3">
                <div className="mb-3 flex items-center gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-fuchsia-300/20 bg-fuchsia-400/10"><StudioReplaceIcon className="h-6 w-6" /></div>
                  <div className="min-w-0"><h3 className="text-[11px] font-bold text-white">Replace selected element</h3></div>
                </div>
                <p className="text-[9px] leading-4 text-slate-400">Choose a new asset or upload your own. The replacement keeps this element’s canvas position, size, rotation and timeline start.</p>
                <button type="button" onClick={() => replaceInput.current?.click()} disabled={replaceBusy} className="mt-3 flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-violet-600 to-fuchsia-600 text-[10px] font-bold text-white transition hover:brightness-110 disabled:cursor-wait disabled:opacity-60">
                  {replaceBusy ? <><span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/30 border-t-white" /> Uploading and replacing…</> : <><ImagePlus className="h-4 w-4" /> Upload from device</>}
                </button>
              </section>}

              <div className="flex min-h-0 flex-1 flex-col">
                <StudioReplaceAssetBrowser onSelectAsset={replaceFromLibrary} importingId={replaceImportingId} onDedicatedViewChange={setReplaceDedicatedView} />
              </div>
            </> : <div className="rounded-xl border border-dashed border-white/10 p-5 text-center text-[10px] text-slate-400">Select an image or video element on the canvas first.</div>}
          </div>}

          {activePanel === 'eraser' && <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden p-4">
            {selectedElement?.kind === 'image' ? <>
              <button type="button" onClick={() => setActivePanel('object-eraser')} className="group flex w-full items-start gap-3 rounded-xl border border-fuchsia-400/25 bg-gradient-to-br from-violet-500/[0.12] to-fuchsia-500/[0.08] p-3 text-left transition hover:border-fuchsia-300/55 hover:from-violet-500/[0.18] hover:to-fuchsia-500/[0.14] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-fuchsia-400">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-fuchsia-300/20 bg-fuchsia-400/10 text-fuchsia-200"><ScanSearch className="h-5 w-5" /></span>
                <span className="min-w-0 flex-1"><span className="block text-[11px] font-bold text-white">Object Eraser</span><span className="mt-1 block text-[9px] leading-4 text-slate-400">Detect and remove selected objects while preserving the rest of your image.</span><span className="mt-2 inline-flex items-center gap-1 text-[9px] font-semibold text-fuchsia-200">Open object eraser <span aria-hidden="true">→</span></span></span>
              </button>
              <button type="button" onClick={() => { setBackgroundEraserReturnPanel('eraser'); setBackgroundEraserDownloadUrl(null); setBackgroundEraserError(''); setObjectEraserError(''); setActivePanel('background-eraser') }} className="group flex w-full items-start gap-3 rounded-xl border border-fuchsia-400/25 bg-gradient-to-br from-violet-500/[0.12] to-fuchsia-500/[0.08] p-3 text-left transition hover:border-fuchsia-300/55 hover:from-violet-500/[0.18] hover:to-fuchsia-500/[0.14] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-fuchsia-400">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-fuchsia-300/20 bg-fuchsia-400/10 text-fuchsia-200"><ImageMinus className="h-5 w-5" /></span>
                <span className="min-w-0 flex-1"><span className="block text-[11px] font-bold text-white">Background Eraser</span><span className="mt-1 block text-[9px] leading-4 text-slate-400">Detect the foreground subject and remove the background.</span><span className="mt-2 inline-flex items-center gap-1 text-[9px] font-semibold text-pink-200">Open background eraser <span aria-hidden="true">→</span></span></span>
              </button>
            </> : <div className="flex flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-white/10 p-5 text-center"><Eraser className="mb-3 h-7 w-7 text-slate-500" /><p className="text-[11px] font-semibold text-slate-200">Select a photo element</p><p className="mt-1 text-[9px] leading-4 text-slate-500">Eraser tools are available for image elements. Select a photo overlay on the canvas or timeline to continue.</p></div>}
          </div>}

           {activePanel === 'background-eraser' && <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden p-4">
            <button type="button" onClick={() => setActivePanel(backgroundEraserReturnPanel)} className="inline-flex w-fit items-center gap-1.5 rounded-lg px-2 py-1.5 text-[9px] font-semibold text-slate-300 transition hover:bg-white/[0.06] hover:text-white"><ArrowLeft className="h-3.5 w-3.5" /> {backgroundEraserReturnPanel === 'eraser' ? 'Back to Eraser' : backgroundEraserReturnPanel === 'edit' ? 'Back to Edit' : 'Back to Tools'}</button>
            {selectedElement?.kind === 'image' ? <>
              <section className="rounded-xl border border-white/10 bg-black/20 p-3">
                <div className="mb-3 flex items-center justify-between">
                  <div><h4 className="text-[10px] font-bold text-slate-100">Background Eraser</h4><p className="mt-1 text-[8px] text-slate-500">Remove only the background and keep the original foreground subject.</p></div>
                  <div className="flex items-center gap-1">
                    <button type="button" onClick={undoBackgroundEraserStep} disabled={!backgroundEraserUndoRef.current || backgroundEraserRemoveBusy} title="Undo background removal" className="rounded-md border border-white/10 p-2 text-slate-300 disabled:opacity-30"><Undo2 className="h-3.5 w-3.5"/></button>
                    <button type="button" onClick={redoBackgroundEraserStep} disabled={!backgroundEraserRedoRef.current || backgroundEraserRemoveBusy} title="Redo background removal" className="rounded-md border border-white/10 p-2 text-slate-300 disabled:opacity-30"><Redo2 className="h-3.5 w-3.5"/></button>
                  </div>
                </div>
                {objectEraserImageSize ? <div className="relative mx-auto w-full overflow-hidden rounded-lg bg-[#080b16]" style={{aspectRatio: objectEraserImageSize.width + '/' + objectEraserImageSize.height}}>
                  <img src={objectEraserPreviewUrlRef.current || selectedElement.url} alt="Original photo for background removal" draggable={false} className="absolute inset-0 h-full w-full select-none object-fill"/>
                  {backgroundEraserRemoveBusy && <StudioAIParticleLoader message="Aperonix is removing the background…" detail="Preserving the original foreground subject." />}
                </div> : <div className="flex aspect-[4/3] items-center justify-center rounded-lg border border-dashed border-white/10 bg-white/[0.02] text-center text-[9px] text-slate-500">{objectEraserBusy ? 'Preparing original photo…' : 'Preparing photo preview…'}</div>}
                <div className="mt-3 flex items-center justify-between gap-2"><span className="text-[8px] text-slate-500">{objectEraserImageSize ? objectEraserImageSize.width + ' × ' + objectEraserImageSize.height : objectEraserBusy ? 'Loading original image…' : 'Photo loading'}</span></div>
                {backgroundEraserError && <p role="status" className="mt-2 rounded-lg border border-amber-300/15 bg-amber-300/[0.06] p-2 text-[9px] leading-4 text-amber-100">{backgroundEraserError}</p>}
                {selectedElement?.kind === 'image' && selectedElement.backgroundOriginalStoragePath ? (
                  <button type="button" onClick={() => void restoreBackgroundToOriginal()} disabled={objectEraserBusy || backgroundEraserRemoveBusy} className="mt-3 w-full rounded-lg bg-gradient-to-r from-violet-600 to-fuchsia-600 px-3 py-2.5 text-[10px] font-bold text-white disabled:opacity-60">{backgroundEraserRemoveBusy ? 'Restoring background…' : 'Restore background'}</button>
                ) : (
                  <button type="button" onClick={() => void removeBackgroundWithBria()} disabled={!objectEraserImageSize || objectEraserBusy || backgroundEraserRemoveBusy} className="mt-3 w-full rounded-lg bg-gradient-to-r from-violet-600 to-fuchsia-600 px-3 py-2.5 text-[10px] font-bold text-white disabled:opacity-60">{backgroundEraserRemoveBusy ? 'Removing background…' : 'Remove background'}</button>
                )}
                {backgroundEraserDownloadUrl && <a href={backgroundEraserDownloadUrl} download={selectedElement.name || 'background-removed.png'} className="mt-2 flex w-full items-center justify-center gap-2 rounded-lg border border-fuchsia-300/25 bg-fuchsia-400/[0.08] px-3 py-2.5 text-[10px] font-bold text-fuchsia-100 transition hover:bg-fuchsia-400/[0.14]"><Download className="h-3.5 w-3.5"/>Download transparent PNG</a>}
              </section>
            </> : <div className="rounded-xl border border-dashed border-white/10 p-5 text-center text-[10px] text-slate-400">Select a photo element to use Background Eraser.</div>}
          </div>}

          {activePanel === 'object-eraser' && <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden p-4">
            <button type="button" onClick={() => setActivePanel(objectEraserReturnPanel)} className="inline-flex w-fit items-center gap-1.5 rounded-lg px-2 py-1.5 text-[9px] font-semibold text-slate-300 transition hover:bg-white/[0.06] hover:text-white"><ArrowLeft className="h-3.5 w-3.5" /> {objectEraserReturnPanel === 'eraser' ? 'Back to Eraser' : objectEraserReturnPanel === 'edit' ? 'Back to Edit' : 'Back to Tools'}</button>
            {selectedElement?.kind === 'image' ? <>
              <section className="rounded-xl border border-white/10 bg-black/20 p-3">
                <div className="mb-3 flex items-center justify-between">
                  <div><h4 className="text-[10px] font-bold text-slate-100">Object Eraser</h4><p className="mt-1 text-[8px] text-slate-500">Brush directly over the object you want to remove.</p></div>
                  <div className="flex items-center gap-1">
                    <button type="button" onClick={undoObjectEraserStep} disabled={!objectEraserUndoRef.current.length || objectEraserInpaintBusy || objectEraserBusy} title="Undo one edit" className="rounded-md border border-white/10 p-2 text-slate-300 disabled:opacity-30"><Undo2 className="h-3.5 w-3.5"/></button>
                    <button type="button" onClick={redoObjectEraserStep} disabled={!objectEraserRedoRef.current.length || objectEraserInpaintBusy || objectEraserBusy} title="Redo one edit" className="rounded-md border border-white/10 p-2 text-slate-300 disabled:opacity-30"><Redo2 className="h-3.5 w-3.5"/></button>
                  </div>
                </div>
                {objectEraserImageSize && <div className="relative mx-auto w-full overflow-hidden rounded-lg bg-[#080b16]" style={{aspectRatio: objectEraserImageSize.width + '/' + objectEraserImageSize.height}}>
                  <img src={objectEraserPreviewUrlRef.current || selectedElement.url} alt="Image for object removal" draggable={false} className="absolute inset-0 h-full w-full select-none object-fill"/>
                  <svg viewBox={`0 0 ${objectEraserImageSize.width} ${objectEraserImageSize.height}`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full touch-none cursor-none"
                    onPointerDown={event => {
                      const rect = event.currentTarget.getBoundingClientRect()
                      const x = Math.max(0, Math.min(objectEraserImageSize.width, (event.clientX - rect.left) / rect.width * objectEraserImageSize.width))
                      const y = Math.max(0, Math.min(objectEraserImageSize.height, (event.clientY - rect.top) / rect.height * objectEraserImageSize.height))
                      event.currentTarget.setPointerCapture(event.pointerId)
                      setObjectEraserManualPoints([[x, y]])
                      setObjectEraserManualDrawing(true)
                      setObjectEraserCursor([x, y])
                      setObjectEraserError('')
                    }}
                    onPointerMove={event => {
                      const rect = event.currentTarget.getBoundingClientRect()
                      const x = Math.max(0, Math.min(objectEraserImageSize.width, (event.clientX - rect.left) / rect.width * objectEraserImageSize.width))
                      const y = Math.max(0, Math.min(objectEraserImageSize.height, (event.clientY - rect.top) / rect.height * objectEraserImageSize.height))
                      setObjectEraserCursor([x, y])
                      if (!objectEraserManualDrawing) return
                      setObjectEraserManualPoints(points => {
                        const last = points[points.length - 1]
                        if (last && Math.hypot(last[0] - x, last[1] - y) < Math.max(2, objectEraserImageSize.width / 500)) return points
                        return [...points, [x, y]]
                      })
                    }}
                    onPointerUp={() => setObjectEraserManualDrawing(false)}
                    onPointerCancel={() => setObjectEraserManualDrawing(false)}
                    onPointerLeave={() => { if (!objectEraserManualDrawing) setObjectEraserCursor(null) }}>
                    {objectEraserManualPoints.length > 0 && <polyline
                      points={objectEraserManualPoints.map(point => point.join(',')).join(' ')}
                      fill="none"
                      stroke="#d946ef"
                      strokeWidth={objectEraserBrushSize * 2}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      opacity=".34"
                      pointerEvents="none"
                    />}
                    {objectEraserManualPoints.length === 1 && <circle
                      cx={objectEraserManualPoints[0][0]}
                      cy={objectEraserManualPoints[0][1]}
                      r={objectEraserBrushSize}
                      fill="rgba(217,70,239,.22)"
                      stroke="#d946ef"
                      strokeWidth={Math.max(1, objectEraserImageSize.width / 1200)}
                      pointerEvents="none"
                    />}
                    {objectEraserCursor && !objectEraserInpaintBusy && <circle
                      cx={objectEraserCursor[0]}
                      cy={objectEraserCursor[1]}
                      r={objectEraserBrushSize}
                      fill="rgba(217,70,239,.04)"
                      stroke="rgba(217,70,239,.95)"
                      strokeWidth={Math.max(1.5, objectEraserImageSize.width / 700)}
                      pointerEvents="none"
                    />}
                  </svg>
                  {objectEraserInpaintBusy && <StudioAIParticleLoader message="Aperonix is removing the selected object…" />}
                </div>}
                <div className="mt-3 flex items-center justify-between gap-2"><label className="text-[8px] text-slate-400">Brush size</label><span className="text-[8px] text-slate-400">{objectEraserBrushSize}px</span></div>
                <input aria-label="Brush size" type="range" min="8" max="64" value={objectEraserBrushSize} onChange={event => setObjectEraserBrushSize(Number(event.target.value))} className="mt-1 w-full accent-fuchsia-500"/>
                <div className="mt-2 flex items-center justify-between gap-2"><span className="text-[8px] text-slate-500">{objectEraserImageSize ? objectEraserImageSize.width + ' × ' + objectEraserImageSize.height : objectEraserBusy ? 'Preparing image…' : 'Image not ready'}</span><button type="button" onClick={() => { setObjectEraserManualPoints([]); setObjectEraserManualDrawing(false); setObjectEraserCursor(null); setObjectEraserError('') }} disabled={objectEraserInpaintBusy || objectEraserBusy} className="rounded-md border border-white/10 px-2 py-1 text-[8px] font-semibold text-slate-300 disabled:opacity-40">Reset selection</button></div>
                {objectEraserError && <p role="status" className="mt-2 rounded-lg border border-amber-300/15 bg-amber-300/[0.06] p-2 text-[9px] leading-4 text-amber-100">{objectEraserError}</p>}
                {objectEraserManualPoints.length > 0 && <button type="button" onClick={removeSelectedObjectWithAI} disabled={objectEraserInpaintBusy || objectEraserApplyBusy || objectEraserBusy || !objectEraserImageSize} className="mt-3 w-full rounded-lg bg-gradient-to-r from-violet-600 to-fuchsia-600 px-3 py-2.5 text-[10px] font-bold text-white disabled:opacity-60">{objectEraserInpaintBusy ? 'Removing object…' : objectEraserBusy ? 'Checking selection…' : 'Remove object'}</button>}
              </section>
            </> : <div className="rounded-xl border border-dashed border-white/10 p-5 text-center text-[10px] text-slate-400">Select a photo element to use Object Eraser.</div>}
          </div>}

          {activePanel === 'blur' && <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden p-4">
            <button type="button" onClick={()=>{setBlurPoints([]);setActivePanel(blurReturnPanel)}} className="inline-flex w-fit items-center gap-1.5 rounded-lg px-2 py-1.5 text-[9px] font-semibold text-slate-300"><ArrowLeft className="h-3.5 w-3.5"/>{blurReturnPanel==='edit'?'Back to Edit':'Back to Tools'}</button>
            {selectedElement?.kind==='image'?<section className="rounded-xl border border-white/10 bg-black/20 p-3">
              <div className="mb-3 flex items-center justify-between"><div><h4 className="text-[10px] font-bold text-slate-100">Blur</h4><p className="mt-1 text-[8px] text-slate-500">Brush only the area you want to blur.</p></div><div className="flex gap-1"><button type="button" onClick={undoBlurStep} disabled={!blurUndoRef.current.length||blurBusy} title="Undo one step" className="rounded-md border border-white/10 p-2 disabled:opacity-30"><Undo2 className="h-3.5 w-3.5"/></button><button type="button" onClick={redoBlurStep} disabled={!blurRedoRef.current.length||blurBusy} title="Redo one step" className="rounded-md border border-white/10 p-2 disabled:opacity-30"><Redo2 className="h-3.5 w-3.5"/></button></div></div>
              {objectEraserImageSize?<div className="relative mx-auto w-full overflow-hidden rounded-lg bg-[#080b16]" style={{aspectRatio:objectEraserImageSize.width+'/'+objectEraserImageSize.height}}>
                <img src={objectEraserPreviewUrlRef.current||selectedElement.url} alt="Selected image for blur" draggable={false} className="absolute inset-0 h-full w-full select-none object-fill"/>
                <svg viewBox={`0 0 ${objectEraserImageSize.width} ${objectEraserImageSize.height}`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full touch-none cursor-none"
                  onPointerDown={e=>{const r=e.currentTarget.getBoundingClientRect(),x=Math.max(0,Math.min(objectEraserImageSize.width,(e.clientX-r.left)/r.width*objectEraserImageSize.width)),y=Math.max(0,Math.min(objectEraserImageSize.height,(e.clientY-r.top)/r.height*objectEraserImageSize.height));e.currentTarget.setPointerCapture(e.pointerId);setBlurCursorPoint([x,y]);setBlurPoints([[x,y]]);setBlurDrawing(true);setBlurError('')}}
                  onPointerMove={e=>{const r=e.currentTarget.getBoundingClientRect(),x=Math.max(0,Math.min(objectEraserImageSize.width,(e.clientX-r.left)/r.width*objectEraserImageSize.width)),y=Math.max(0,Math.min(objectEraserImageSize.height,(e.clientY-r.top)/r.height*objectEraserImageSize.height));setBlurCursorPoint([x,y]);if(!blurDrawing)return;setBlurPoints(p=>{const last=p[p.length-1];return last&&Math.hypot(last[0]-x,last[1]-y)<Math.max(2,objectEraserImageSize.width/500)?p:[...p,[x,y]]})}}
                  onPointerUp={()=>setBlurDrawing(false)} onPointerCancel={()=>setBlurDrawing(false)}>
                  {blurPoints.length>0&&<polyline points={blurPoints.map(p=>p.join(',')).join(' ')} fill="none" stroke="#a78bfa" strokeWidth={blurBrushSize} strokeLinecap="round" strokeLinejoin="round" opacity=".48" pointerEvents="none"/>}
                  {blurPoints.length===1&&<circle cx={blurPoints[0][0]} cy={blurPoints[0][1]} r={blurBrushSize/2} fill="rgba(167,139,250,.28)" pointerEvents="none"/>}
                  {blurCursorPoint&&<circle cx={blurCursorPoint[0]} cy={blurCursorPoint[1]} r={blurBrushSize/2} fill="rgba(196,181,253,.08)" stroke="#e9d5ff" strokeWidth={Math.max(2,objectEraserImageSize.width/700)} vectorEffect="non-scaling-stroke" pointerEvents="none"/>}
                  {blurBusy&&<rect x="0" y="0" width={objectEraserImageSize.width} height="3" fill="#c4b5fd"><animate attributeName="y" values={`-3;${objectEraserImageSize.height};-3`} dur="1.5s" repeatCount="indefinite"/></rect>}
                </svg></div>:<div className="flex aspect-[4/3] items-center justify-center text-[9px] text-slate-500">{objectEraserBusy?'Preparing selected image…':'Image preview loading…'}</div>}
              <label className="mt-3 block text-[8px] text-slate-400">Brush size · {blurBrushSize}px<input aria-label="Blur brush size" type="range" min="8" max="120" value={blurBrushSize} onChange={e=>setBlurBrushSize(Number(e.target.value))} className="mt-2 w-full accent-violet-400"/></label>
              <label className="mt-3 block text-[8px] text-slate-400">Blur intensity · {blurIntensity}%<input aria-label="Blur intensity" type="range" min="5" max="100" value={blurIntensity} onChange={e=>setBlurIntensity(Number(e.target.value))} className="mt-2 w-full accent-fuchsia-500"/></label>
              {blurError&&<p role="alert" className="mt-2 rounded-lg border border-amber-300/15 bg-amber-300/[0.06] p-2 text-[9px] text-amber-100">{blurError}</p>}
              <button type="button" onClick={()=>void applyBlurStroke()} disabled={!blurPoints.length||blurBusy||objectEraserBusy} className="mt-3 w-full rounded-lg bg-gradient-to-r from-violet-600 to-fuchsia-600 px-3 py-2.5 text-[10px] font-bold text-white disabled:opacity-40">{blurBusy?'Applying blur…':'Blur selected area'}</button>
              <button type="button" onClick={resetBlurEdits} disabled={blurBusy} className="mt-2 w-full rounded-lg border border-white/10 px-3 py-2 text-[9px] font-semibold text-slate-300">Reset blur edits</button>
              <button type="button" onClick={()=>{setBlurPoints([]);setBlurDrawing(false);setBlurCursorPoint(null);setBlurError('')}} disabled={blurBusy} className="mt-2 w-full rounded-lg border border-white/10 px-3 py-2 text-[9px] text-slate-400">Clear brush selection</button>
            </section> : selectedElement?.kind === 'video' ? <section className="rounded-xl border border-white/10 bg-black/20 p-3">
              <div className="mb-3 flex items-center gap-2"><Blend className="h-5 w-5 text-fuchsia-200"/><div><h4 className="text-[10px] font-bold text-slate-100">Video Blur</h4><p className="mt-1 text-[8px] text-slate-500">Apply a smooth blur to the selected video element.</p></div></div>
              <div className="relative mb-3 flex h-36 items-center justify-center overflow-hidden rounded-lg border border-white/10 bg-[#080b16]">
                <video key={selectedElement.id} src={selectedElement.url} muted autoPlay loop playsInline className="h-full w-full object-contain" style={{filter:getElementAdjustmentFilter(selectedElement.adjustments)}}/>
              </div>
              <label className="block text-[9px] text-slate-300">Blur intensity · {Math.round(Math.max(0,Math.min(100,selectedElement.adjustments?.blur||0)))}%<input aria-label="Video blur intensity" type="range" min="0" max="100" step="1" value={Math.max(0,Math.min(100,selectedElement.adjustments?.blur||0))} onChange={event=>{const next=Number(event.target.value);setElements(items=>items.map(item=>item.id===selectedElement.id?{...item,adjustments:{...(item.adjustments||{}),blur:next}}:item))}} className="mt-2 w-full accent-fuchsia-500"/></label>
              <p className="mt-2 text-[8px] leading-4 text-slate-500">Blur is applied to the entire selected video. It is saved with the project and included in video export.</p>
              <button type="button" onClick={()=>setElements(items=>items.map(item=>item.id===selectedElement.id?{...item,adjustments:{...(item.adjustments||{}),blur:0}}:item))} className="mt-3 w-full rounded-lg border border-white/10 px-3 py-2 text-[9px] font-semibold text-slate-300">Reset video blur</button>
            </section> : <div className="rounded-xl border border-dashed border-white/10 p-5 text-center text-[10px] text-slate-400">Select a photo or video element to use Blur.</div>}
          </div>}

          {activePanel === 'auto-focus' && <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4">
            <button type="button" onClick={() => { setAutoFocusError(''); setActivePanel(autoFocusReturnPanel) }} className="inline-flex w-fit items-center gap-1.5 rounded-lg px-2 py-1.5 text-[9px] font-semibold text-slate-300"><ArrowLeft className="h-3.5 w-3.5"/>{autoFocusReturnPanel === 'edit' ? 'Back to Edit' : 'Back to Tools'}</button>
            {selectedElement?.kind === 'image' ? <section className="rounded-xl border border-white/10 bg-black/20 p-3">
              <div className="mb-3 flex items-center justify-between"><div><h4 className="text-[10px] font-bold text-slate-100">Auto Focus</h4><p className="mt-1 text-[8px] text-slate-500">Automatically detects the main subject.</p></div><Focus className="h-5 w-5 text-fuchsia-300"/></div>
              <div className="mb-3 rounded-lg border border-white/10 bg-[#080b16] p-2"><p className="mb-2 text-[8px] font-semibold text-slate-400">{autoFocusPreviewUrl && !autoFocusPassThrough ? 'Auto Focus preview' : 'Selected element'}</p><div className="relative flex min-h-36 max-h-56 items-center justify-center overflow-hidden rounded-md"><img src={autoFocusPreviewUrl || selectedElement.url} alt="Selected image or Auto Focus preview" draggable={false} className="max-h-56 max-w-full object-contain"/>{autoFocusBusy && <StudioAIParticleLoader message="Finding the main subject…" detail="Keeping the foreground sharp and softly blurring the background."/>}</div></div>
              {!autoFocusPassThrough && <p className="text-[8px] leading-4 text-slate-500">The main subject is identified automatically. The main subject stays sharp while the background receives natural depth-of-field blur. Your canvas stays unchanged until you apply the preview.</p>}
              {autoFocusError && <p role="alert" className="mt-2 rounded-lg border border-amber-300/15 bg-amber-300/[0.06] p-2 text-[9px] leading-4 text-amber-100">{autoFocusError}</p>}
              {autoFocusPreviewBlob ? <div className="mt-3 grid grid-cols-2 gap-2"><button type="button" onClick={() => void applyAutoFocusPreview()} disabled={autoFocusApplyBusy || autoFocusBusy} className="flex h-10 items-center justify-center gap-1.5 rounded-lg bg-gradient-to-r from-violet-600 to-fuchsia-600 px-2 text-[9px] font-bold text-white disabled:opacity-50">{autoFocusApplyBusy ? 'Applying…' : <><span>Apply</span><Check className="h-3.5 w-3.5"/></>}</button><button type="button" onClick={resetAutoFocusPreview} disabled={autoFocusBusy || autoFocusApplyBusy} className="h-10 rounded-lg border border-white/10 px-2 text-[9px] font-semibold text-slate-300">Try again</button></div> : <button type="button" onClick={() => void generateAutoFocus()} disabled={autoFocusBusy || autoFocusApplyBusy} className="mt-3 flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-violet-600 to-fuchsia-600 text-[10px] font-bold text-white shadow-lg disabled:cursor-not-allowed disabled:opacity-50">{autoFocusBusy ? <><span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/30 border-t-white"/>Finding subject & blurring…</> : <><Focus className="h-4 w-4"/>Auto Focus</>}</button>}
            </section> : selectedElement?.kind === 'video' ? <div className="rounded-xl border border-dashed border-white/10 p-4 text-center"><Video className="mx-auto h-6 w-6 text-slate-500"/><p className="mt-2 text-[10px] font-semibold text-slate-200">Image element required</p><p className="mt-1 text-[9px] leading-4 text-slate-500">Auto Focus currently supports photo and image overlay elements.</p></div> : <div className="rounded-xl border border-dashed border-white/10 p-5 text-center text-[10px] text-slate-400">Select a photo element to use Auto Focus.</div>}
          </div>}

          {activePanel === 'ai-blur' && <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4">
            <button type="button" onClick={() => { setAiBlurPoints([]); setAiBlurCursorPoint(null); setActivePanel(aiBlurReturnPanel) }} className="inline-flex w-fit items-center gap-1.5 rounded-lg px-2 py-1.5 text-[9px] font-semibold text-slate-300"><ArrowLeft className="h-3.5 w-3.5"/>{aiBlurReturnPanel === 'edit' ? 'Back to Edit' : 'Back to Tools'}</button>
            {selectedElement?.kind === 'image' ? <section className="rounded-xl border border-white/10 bg-black/20 p-3">
              <div className="mb-3 flex items-center justify-between"><div><h4 className="text-[10px] font-bold text-slate-100">AI Blur</h4><p className="mt-1 text-[8px] text-slate-500">Brush the exact area Bria should blur.</p></div><WandSparkles className="h-5 w-5 text-fuchsia-300"/></div>
              <div className="relative mx-auto w-full overflow-hidden rounded-lg border border-white/10 bg-[#080b16]" style={objectEraserImageSize ? {aspectRatio:objectEraserImageSize.width+'/'+objectEraserImageSize.height} : {aspectRatio:'4/3'}}>
                {aiBlurPreviewUrl ? <img src={aiBlurPreviewUrl} alt="AI Blur preview" className="absolute inset-0 h-full w-full object-fill"/> : objectEraserImageSize ? <div className="absolute inset-0 h-full w-full">
                  <img src={objectEraserPreviewUrlRef.current || selectedElement.url} alt="Selected image for AI Blur" draggable={false} className="absolute inset-0 h-full w-full select-none object-fill"/>
                  <svg viewBox={'0 0 '+objectEraserImageSize.width+' '+objectEraserImageSize.height} preserveAspectRatio="none" className="absolute inset-0 h-full w-full touch-none cursor-none" onPointerDown={e=>{const r=e.currentTarget.getBoundingClientRect(),x=Math.max(0,Math.min(objectEraserImageSize.width,(e.clientX-r.left)/r.width*objectEraserImageSize.width)),y=Math.max(0,Math.min(objectEraserImageSize.height,(e.clientY-r.top)/r.height*objectEraserImageSize.height));e.currentTarget.setPointerCapture(e.pointerId);setAiBlurCursorPoint([x,y]);setAiBlurPoints([[x,y]]);setAiBlurDrawing(true);setAiBlurError('')}} onPointerMove={e=>{const r=e.currentTarget.getBoundingClientRect(),x=Math.max(0,Math.min(objectEraserImageSize.width,(e.clientX-r.left)/r.width*objectEraserImageSize.width)),y=Math.max(0,Math.min(objectEraserImageSize.height,(e.clientY-r.top)/r.height*objectEraserImageSize.height));setAiBlurCursorPoint([x,y]);if(!aiBlurDrawing)return;setAiBlurPoints(p=>{const last=p[p.length-1];return last&&Math.hypot(last[0]-x,last[1]-y)<Math.max(2,objectEraserImageSize.width/500)?p:[...p,[x,y]]})}} onPointerUp={()=>setAiBlurDrawing(false)} onPointerCancel={()=>setAiBlurDrawing(false)} onPointerLeave={()=>{if(!aiBlurDrawing)setAiBlurCursorPoint(null)}}>
                    {aiBlurPoints.length>0&&<polyline points={aiBlurPoints.map(p=>p.join(',')).join(' ')} fill="none" stroke="#e879f9" strokeWidth={aiBlurBrushSize} strokeLinecap="round" strokeLinejoin="round" opacity=".48" pointerEvents="none"/>}
                    {aiBlurPoints.length===1&&<circle cx={aiBlurPoints[0][0]} cy={aiBlurPoints[0][1]} r={aiBlurBrushSize/2} fill="rgba(232,121,249,.28)" pointerEvents="none"/>}
                    {aiBlurCursorPoint&&<circle cx={aiBlurCursorPoint[0]} cy={aiBlurCursorPoint[1]} r={aiBlurBrushSize/2} fill="rgba(232,121,249,.08)" stroke="#f5d0fe" strokeWidth={2} vectorEffect="non-scaling-stroke" pointerEvents="none"/>}
                  </svg></div> : <div className="text-[9px] text-slate-500">Preparing selected image…</div>}
                {aiBlurBusy && <StudioAIParticleLoader message="Aperonix is blurring the selected area…" />}
              </div>
              <p className="mt-2 text-[8px] leading-4 text-slate-500">{aiBlurPreviewUrl ? 'Preview only. Your canvas stays unchanged until you apply it.' : 'Paint over an object, person, text, or any background area.'}</p>
              {!aiBlurPreviewUrl && <>
                <label className="mt-3 block text-[8px] text-slate-400">Brush size · {aiBlurBrushSize}px<input aria-label="AI Blur brush size" type="range" min="8" max="120" value={aiBlurBrushSize} onChange={e=>setAiBlurBrushSize(Number(e.target.value))} className="mt-2 w-full accent-violet-400"/></label>
                <label className="mt-3 block text-[8px] text-slate-400">Blur intensity · {aiBlurIntensity}%<input aria-label="AI Blur intensity" type="range" min="5" max="100" step="1" value={aiBlurIntensity} onChange={e=>setAiBlurIntensity(Number(e.target.value))} className="mt-2 w-full accent-fuchsia-500"/></label>
              </>}
              {aiBlurError&&<p role="alert" className="mt-2 rounded-lg border border-amber-300/15 bg-amber-300/[0.06] p-2 text-[9px] text-amber-100">{aiBlurError}</p>}
              {aiBlurPreviewBlob ? <div className="grid grid-cols-2 gap-2"><button type="button" onClick={()=>void applyAiBlurPreview()} disabled={aiBlurApplyBusy||aiBlurBusy} className="flex h-10 items-center justify-center rounded-lg bg-gradient-to-r from-violet-600 to-fuchsia-600 px-2 text-[9px] font-bold text-white disabled:opacity-50">{aiBlurApplyBusy?'Applying…':'Apply AI Blur'}</button><button type="button" onClick={()=>{clearAiBlurPreview();setAiBlurPoints([])}} disabled={aiBlurApplyBusy} className="h-10 rounded-lg border border-white/10 px-2 text-[9px] font-semibold text-slate-300">Reset preview</button></div> : <button type="button" onClick={()=>void generateAiBlur()} disabled={!aiBlurPoints.length||aiBlurBusy||objectEraserBusy} className="mt-3 flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-violet-600 to-fuchsia-600 text-[10px] font-bold text-white disabled:opacity-40">{aiBlurBusy?'Aperonix is blurring…':'Blur selected area'}</button>}
              {!aiBlurPreviewUrl&&<button type="button" onClick={()=>{setAiBlurPoints([]);setAiBlurCursorPoint(null);setAiBlurError('')}} disabled={aiBlurBusy} className="mt-2 w-full rounded-lg border border-white/10 px-3 py-2 text-[9px] text-slate-400">Clear brush selection</button>}
            </section> : <div className="rounded-xl border border-dashed border-white/10 p-5 text-center text-[10px] text-slate-400">Select a photo element to use AI Blur.</div>}
          </div>}


          {activePanel === 'face-retouch' && selectedElement?.kind === 'image' && <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden p-4">
            <button type="button" onClick={() => setActivePanel(faceRetouchReturnPanel)} className="inline-flex w-fit items-center gap-1.5 rounded-lg px-2 py-1.5 text-[9px] font-semibold text-slate-300"><ArrowLeft className="h-3.5 w-3.5"/>{faceRetouchReturnPanel === 'edit' ? 'Back to Edit' : 'Back to Tools'}</button>
            <section className="rounded-xl border border-white/10 bg-black/20 p-3">
              <div className="mb-3 flex items-center justify-between"><div><h4 className="text-[11px] font-bold text-slate-100">Face Retouch</h4><p className="mt-1 text-[8px] leading-4 text-slate-500">Natural, local retouching. Original facial details are preserved.</p></div><ScanFace className="h-5 w-5 text-fuchsia-200"/></div>
              <div className="relative mx-auto w-full overflow-hidden rounded-lg border border-white/10 bg-[#080b16]" style={objectEraserImageSize ? {aspectRatio:objectEraserImageSize.width+'/'+objectEraserImageSize.height} : {aspectRatio:'4/3'}}>
                {faceRetouchPreviewUrl ? <img src={faceRetouchPreviewUrl} alt="Face Retouch preview" className="absolute inset-0 h-full w-full object-fill"/> : objectEraserImageSize ? <img src={objectEraserPreviewUrlRef.current || selectedElement.url} alt="Selected photo for Face Retouch" draggable={false} className="absolute inset-0 h-full w-full select-none object-fill"/> : <div className="flex aspect-[4/3] items-center justify-center text-[9px] text-slate-500">Preparing selected photo…</div>}
                {(objectEraserBusy || faceRetouchBusy || faceRetouchRendering) && <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-[#080b16]/65 backdrop-blur-[1px]"><div className="h-10 w-10 animate-spin rounded-full border-2 border-transparent border-t-rose-300 border-r-fuchsia-400"/><span className="text-[9px] font-semibold text-white">{faceRetouchBusy ? 'Detecting facial features…' : faceRetouchRendering ? 'Updating natural preview…' : 'Preparing photo…'}</span></div>}
              </div>
              {!faceRetouchAnalysis ? <>
                <p className="mt-2 text-[8px] leading-4 text-slate-500">Detect faces once. Eye, lip, skin and hair selections are then reused while you adjust the sliders.</p>
                <button type="button" onClick={() => void detectFaceRetouch()} disabled={!objectEraserImageSize || objectEraserBusy || faceRetouchBusy} className="mt-3 flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-violet-600 to-fuchsia-600 text-[10px] font-bold text-white disabled:opacity-40">{faceRetouchBusy ? 'Detecting face…' : 'Detect face and start retouching'}</button>
              </> : <>
                <div className="mt-2 flex items-center justify-between"><span className="text-[8px] text-emerald-300">{faceRetouchAnalysis.faceCount} face{faceRetouchAnalysis.faceCount === 1 ? '' : 's'} detected</span><button type="button" onClick={() => void detectFaceRetouch()} disabled={faceRetouchBusy || faceRetouchRendering} className="text-[8px] font-semibold text-fuchsia-300 disabled:opacity-40">Redetect</button></div>
                <section className="mt-3 rounded-lg border border-white/[0.07] bg-white/[0.025] p-3">
                  <h5 className="mb-2 text-[10px] font-bold text-slate-100">Eye colour</h5>
                  <div className="grid grid-cols-4 gap-2">
                    {([{label:'Brown',color:'#70462a'},{label:'Blue',color:'#4b91c6'},{label:'Green',color:'#477b55'},{label:'Hazel',color:'#9a7948'}]).map(item => <button key={item.label} type="button" onClick={() => setFaceRetouchSettings(value => ({...value,eyeColor:item.color}))} className={'flex flex-col items-center gap-1 rounded-md border px-1 py-2 text-[8px] '+(faceRetouchSettings.eyeColor.toLowerCase()===item.color?'border-fuchsia-300/60 bg-fuchsia-500/10 text-white':'border-white/10 text-slate-300')}><span className="h-4 w-4 rounded-full border border-white/20" style={{backgroundColor:item.color}}/>{item.label}</button>)}
                  </div>
                  <label className="mt-3 flex items-center justify-between text-[9px] text-slate-300">Custom colour<input aria-label="Custom eye colour" type="color" value={faceRetouchSettings.eyeColor} onChange={event=>setFaceRetouchSettings(value=>({...value,eyeColor:event.target.value}))} className="h-8 w-12 cursor-pointer rounded border border-white/10 bg-transparent p-0.5"/></label>
                  <label className="mt-3 block text-[9px] text-slate-400">Eye colour intensity · {faceRetouchSettings.eyeIntensity}%<input aria-label="Eye colour intensity" type="range" min="0" max="100" value={faceRetouchSettings.eyeIntensity} onChange={event=>setFaceRetouchSettings(value=>({...value,eyeIntensity:Number(event.target.value)}))} className="mt-2 w-full accent-fuchsia-500"/></label>
                </section>
                <section className="mt-2 rounded-lg border border-white/[0.07] bg-white/[0.025] p-3">
                  <h5 className="mb-3 text-[10px] font-bold text-slate-100">Skin</h5>
                  <label className="block text-[9px] text-slate-400">Skin smooth · {faceRetouchSettings.skinSmooth}%<input aria-label="Skin smooth" type="range" min="0" max="100" value={faceRetouchSettings.skinSmooth} onChange={event=>setFaceRetouchSettings(value=>({...value,skinSmooth:Number(event.target.value)}))} className="mt-2 w-full accent-fuchsia-500"/></label>
                  <label className="mt-3 block text-[9px] text-slate-400">Skin brightening · {faceRetouchSettings.skinBrighten}%<input aria-label="Skin brightening" type="range" min="0" max="100" value={faceRetouchSettings.skinBrighten} onChange={event=>setFaceRetouchSettings(value=>({...value,skinBrighten:Number(event.target.value)}))} className="mt-2 w-full accent-fuchsia-500"/></label>
                  <p className="mt-2 text-[8px] leading-4 text-slate-600">Both effects stay inside the detected face-skin area and avoid the eyes and lips.</p>
                </section>
                <section className="mt-2 rounded-lg border border-white/[0.07] bg-white/[0.025] p-3">
                  <h5 className="mb-2 text-[10px] font-bold text-slate-100">Lip colour</h5>
                  <div className="grid grid-cols-3 gap-2">
                    {([{label:'Red',color:'#c8324b'},{label:'Pink',color:'#d66b86'},{label:'Rose',color:'#b84c6c'}]).map(item => <button key={item.label} type="button" onClick={() => setFaceRetouchSettings(value => ({...value,lipColor:item.color}))} className={'flex items-center justify-center gap-1.5 rounded-md border px-1.5 py-2 text-[8px] '+(faceRetouchSettings.lipColor.toLowerCase()===item.color?'border-fuchsia-300/60 bg-fuchsia-500/10 text-white':'border-white/10 text-slate-300')}><span className="h-3 w-3 rounded-full border border-white/20" style={{backgroundColor:item.color}}/>{item.label}</button>)}
                  </div>
                  <label className="mt-3 flex items-center justify-between text-[9px] text-slate-300">Custom colour<input aria-label="Custom lip colour" type="color" value={faceRetouchSettings.lipColor} onChange={event=>setFaceRetouchSettings(value=>({...value,lipColor:event.target.value}))} className="h-8 w-12 cursor-pointer rounded border border-white/10 bg-transparent p-0.5"/></label>
                  <label className="mt-3 block text-[9px] text-slate-400">Lip colour intensity · {faceRetouchSettings.lipIntensity}%<input aria-label="Lip colour intensity" type="range" min="0" max="100" value={faceRetouchSettings.lipIntensity} onChange={event=>setFaceRetouchSettings(value=>({...value,lipIntensity:Number(event.target.value)}))} className="mt-2 w-full accent-fuchsia-500"/></label>
                </section>
                <section className="mt-2 rounded-lg border border-white/[0.07] bg-white/[0.025] p-3">
                  <h5 className="mb-2 text-[10px] font-bold text-slate-100">Hair colour</h5>
                  <div className="grid grid-cols-4 gap-2">
                    {([{label:'Black',color:'#201b19'},{label:'White',color:'#e6e0d6'},{label:'Red',color:'#a33b2a'},{label:'Brown',color:'#754b32'}]).map(item => <button key={item.label} type="button" onClick={() => setFaceRetouchSettings(value => ({...value,hairColor:item.color}))} className={'flex flex-col items-center gap-1 rounded-md border px-1 py-2 text-[8px] '+(faceRetouchSettings.hairColor.toLowerCase()===item.color?'border-fuchsia-300/60 bg-fuchsia-500/10 text-white':'border-white/10 text-slate-300')}><span className="h-4 w-4 rounded-full border border-white/20" style={{backgroundColor:item.color}}/>{item.label}</button>)}
                  </div>
                  <label className="mt-3 flex items-center justify-between text-[9px] text-slate-300">Custom colour<input aria-label="Custom hair colour" type="color" value={faceRetouchSettings.hairColor} onChange={event=>setFaceRetouchSettings(value=>({...value,hairColor:event.target.value}))} className="h-8 w-12 cursor-pointer rounded border border-white/10 bg-transparent p-0.5"/></label>
                  <label className="mt-3 block text-[9px] text-slate-400">Hair colour intensity · {faceRetouchSettings.hairIntensity}%<input aria-label="Hair colour intensity" type="range" min="0" max="100" value={faceRetouchSettings.hairIntensity} onChange={event=>setFaceRetouchSettings(value=>({...value,hairIntensity:Number(event.target.value)}))} className="mt-2 w-full accent-fuchsia-500"/></label>
                </section>
                {faceRetouchError&&<p role="alert" className="mt-3 rounded-lg border border-amber-300/15 bg-amber-300/[0.06] p-2 text-[9px] leading-4 text-amber-100">{faceRetouchError}</p>}
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <button type="button" onClick={()=>void applyFaceRetouchPreview()} disabled={!faceRetouchPreviewBlob||faceRetouchRendering||faceRetouchApplyBusy} className="flex h-10 items-center justify-center rounded-lg bg-gradient-to-r from-violet-600 to-fuchsia-600 px-2 text-[9px] font-bold text-white disabled:opacity-40">{faceRetouchApplyBusy?'Saving…':'Apply Face Retouch'}</button>
                  <button type="button" onClick={()=>{setFaceRetouchSettings(FACE_RETOUCH_DEFAULTS);setFaceRetouchError('')}} disabled={faceRetouchRendering||faceRetouchApplyBusy} className="h-10 rounded-lg border border-white/10 px-2 text-[9px] font-semibold text-slate-300 disabled:opacity-40">Reset preview</button>
                </div>
              </>}
              {faceRetouchError && !faceRetouchAnalysis && <p role="alert" className="mt-2 rounded-lg border border-amber-300/15 bg-amber-300/[0.06] p-2 text-[9px] leading-4 text-amber-100">{faceRetouchError}</p>}
              <p className="mt-3 text-[8px] leading-4 text-slate-600">Preview first, then apply. Applied retouching is saved into this photo element and included when you export the video.</p>
            </section>
          </div>}

          {activePanel === 'stroke-style' && <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden p-4">
            <button type="button" onClick={() => setActivePanel('edit')} className="inline-flex w-fit items-center gap-1.5 rounded-lg px-2 py-1.5 text-[9px] font-semibold text-slate-300 transition hover:bg-white/[0.06]"><ArrowLeft className="h-3.5 w-3.5" />Back to Edit</button>
            {selectedElement ? <>
              <section className="rounded-xl border border-white/[0.08] bg-white/[0.025] p-3">
                <div className="mb-3 flex items-center justify-between"><div><h3 className="text-[11px] font-bold text-white">Stroke style</h3><p className="mt-1 text-[8px] text-slate-500">Choose how the element outline looks.</p></div><StudioStrokeStyleIcon className="h-5 w-5 text-fuchsia-300" /></div>
                <div className="grid grid-cols-5 gap-1.5">
                  {STUDIO_STROKE_OPTIONS.map(option => {
                    const active = (selectedElement.strokeStyle || 'none') === option.value
                    return <button key={option.value} type="button" aria-label={option.label + ' stroke style'} aria-pressed={active}
                      onClick={() => setElements(items => items.map(item => item.id === selectedElement.id ? {
                        ...item,
                        strokeStyle: option.value,
                        strokeWeight: option.value === 'none' ? (item.strokeWeight ?? 0) : Math.max(1, Math.min(50, Number(item.strokeWeight) || 4)),
                        strokeColor: item.strokeColor || '#ffffff',
                      } : item))}
                      className={'flex min-w-0 flex-col items-center gap-1.5 rounded-lg border px-1 py-2 transition ' + (active ? 'border-fuchsia-400/60 bg-fuchsia-500/10 text-fuchsia-100' : 'border-white/10 bg-[#080c18] text-slate-400 hover:border-white/20 hover:text-white')}>
                      <svg viewBox="0 0 40 24" aria-hidden="true" className="h-6 w-full" fill="none">
                        {option.value === 'none'
                          ? <><rect x="5" y="3" width="30" height="18" rx="2" stroke="currentColor" strokeOpacity=".45" strokeWidth="1.5" /><path d="M9 18 31 6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></>
                          : <rect x="5" y="3" width="30" height="18" rx="2" stroke="currentColor" strokeWidth="2" strokeDasharray={option.dash} strokeLinecap={option.cap || 'butt'} />}
                      </svg>
                      <span className="text-[8px] font-semibold leading-none">{option.label}</span>
                    </button>
                  })}
                </div>
              </section>

              <section className="rounded-xl border border-white/[0.08] bg-white/[0.025] p-3">
                <div className="mb-2 flex items-center justify-between"><h3 className="text-[11px] font-bold text-white">Stroke weight</h3><span className="text-[10px] font-semibold tabular-nums text-fuchsia-200">{Math.round(selectedElement.strokeWeight ?? 0)} px</span></div>
                <input type="range" min="0" max="50" step="1" value={Math.max(0, Math.min(50, Number(selectedElement.strokeWeight) || 0))}
                  onChange={event => {
                    const value = Number(event.target.value)
                    setElements(items => items.map(item => item.id === selectedElement.id ? {
                      ...item,
                      strokeWeight: value,
                      strokeStyle: value > 0 && (!item.strokeStyle || item.strokeStyle === 'none') ? 'solid' : item.strokeStyle || 'none',
                      strokeColor: item.strokeColor || '#ffffff',
                    } : item))
                  }}
                  aria-label="Stroke weight" className="mt-1 w-full accent-fuchsia-500" />
                <div className="mt-1 flex justify-between text-[8px] text-slate-600"><span>0 px</span><span>25 px</span><span>50 px</span></div>
              </section>

              <section className="rounded-xl border border-white/[0.08] bg-white/[0.025] p-3">
                <div className="mb-3 flex items-center justify-between"><h3 className="text-[11px] font-bold text-white">Stroke colour</h3><label className="flex h-8 w-10 cursor-pointer items-center justify-center overflow-hidden rounded-lg border border-white/15 bg-[#080c18]" title="Choose stroke colour"><input type="color" aria-label="Choose stroke colour" value={/^#[0-9a-fA-F]{6}$/.test(selectedElement.strokeColor || '') ? selectedElement.strokeColor! : '#ffffff'} onChange={event => setElements(items => items.map(item => item.id === selectedElement.id ? { ...item, strokeColor: event.target.value } : item))} className="h-10 w-12 cursor-pointer border-0 bg-transparent p-0" /></label></div>
                <div className="grid grid-cols-8 gap-1.5">
                  {['#ffffff','#111827','#000000','#f43f5e','#ec4899','#a855f7','#3b82f6','#facc15'].map(color => <button key={color} type="button" aria-label={'Set stroke colour ' + color} aria-pressed={(selectedElement.strokeColor || '#ffffff').toLowerCase() === color}
                    onClick={() => setElements(items => items.map(item => item.id === selectedElement.id ? { ...item, strokeColor: color } : item))}
                    className={'h-6 rounded-md border transition ' + ((selectedElement.strokeColor || '#ffffff').toLowerCase() === color ? 'border-fuchsia-300 ring-1 ring-fuchsia-300/60' : 'border-white/15')}
                    style={{ backgroundColor: color }} />
                  )}
                </div>
              </section>
              <p className="text-[8px] leading-4 text-slate-500">The outline is applied to this image or video element and is included in the exported video. Choose None or set the weight to 0 to hide it.</p>
            </> : <div className="rounded-xl border border-dashed border-white/10 p-5 text-center text-[10px] text-slate-400">Select an image or video overlay to edit its stroke.</div>}
          </div>}

          {activePanel === 'corner-rounding' && <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden p-4">
            <button type="button" onClick={() => setActivePanel('edit')} className="inline-flex w-fit items-center gap-1.5 rounded-lg px-2 py-1.5 text-[9px] font-semibold text-slate-300 transition hover:bg-white/[0.06]"><ArrowLeft className="h-3.5 w-3.5" />Back to Edit</button>
            {selectedElement ? <>
              <section className="rounded-xl border border-white/[0.08] bg-white/[0.025] p-3">
                <div className="mb-4 flex items-center justify-between"><div><h3 className="text-[11px] font-bold text-white">Corner rounding</h3><p className="mt-1 text-[8px] text-slate-500">Adjust the curve on all four corners.</p></div><StudioCornerRoundingIcon className="h-5 w-5 text-fuchsia-300" /></div>
                <div className="flex items-center gap-3">
                  <input type="range" min="0" max="100" step="1" value={Math.round(selectedElement.cornerRadius ?? 0)}
                    onChange={event => { const value = Math.max(0, Math.min(100, Number(event.target.value))); setElements(items => items.map(item => item.id === selectedElement.id ? { ...item, cornerRadius: value } : item)) }}
                    aria-label="Corner rounding" className="min-w-0 flex-1 accent-fuchsia-500" />
                  <label className="flex h-10 w-[62px] shrink-0 items-center rounded-lg border border-white/10 bg-[#080c18] px-2">
                    <input type="number" min="0" max="100" step="1" value={Math.round(selectedElement.cornerRadius ?? 0)}
                      onChange={event => { const value = event.target.value === '' ? 0 : Math.max(0, Math.min(100, Number(event.target.value))); if (Number.isFinite(value)) setElements(items => items.map(item => item.id === selectedElement.id ? { ...item, cornerRadius: value } : item)) }}
                      aria-label="Corner rounding value" className="w-full min-w-0 bg-transparent text-center text-[11px] font-semibold tabular-nums text-white outline-none" />
                  </label>
                </div>
                <div className="mt-2 flex justify-between text-[8px] text-slate-600"><span>0</span><span>50</span><span>100</span></div>
                <button type="button" onClick={() => setElements(items => items.map(item => item.id === selectedElement.id ? { ...item, cornerRadius: 0 } : item))}
                  disabled={!(selectedElement.cornerRadius ?? 0)} className="mt-4 w-full rounded-lg border border-white/10 py-2 text-[9px] font-semibold text-slate-300 transition hover:bg-white/[0.06] disabled:cursor-not-allowed disabled:opacity-40">Reset corners</button>
              </section>
              <p className="text-[8px] leading-4 text-slate-500">Rounded corners stay with this image or video when moved, resized or cropped, and are included in the downloaded video.</p>
            </> : <div className="rounded-xl border border-dashed border-white/10 p-5 text-center text-[10px] text-slate-400">Select an image or video overlay to round its corners.</div>}
          </div>}

          {activePanel === 'media' && <div className="flex min-h-0 flex-1 flex-col overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden p-3">
            <div className="mb-3 grid grid-cols-2 gap-2">
              <button type="button" onClick={() => videoInput.current?.click()} className="flex h-10 items-center justify-center gap-1.5 rounded-lg bg-gradient-to-r from-violet-600 to-fuchsia-600 text-[10px] font-bold"><Video className="h-3.5 w-3.5" /> Import video</button>
              <button type="button" onClick={() => imageInput.current?.click()} className="flex h-10 items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] text-[10px] font-semibold text-slate-200 hover:bg-white/[0.08]"><ImagePlus className="h-3.5 w-3.5" /> Add photo</button>
            </div>
            <div className="mb-2 flex items-center justify-between px-1"><span className="text-[9px] font-semibold uppercase tracking-[0.14em] text-slate-500">Imported clips</span><span className="text-[9px] text-slate-600">{clips.filter(item => !item.isBlankScene).length}/20</span></div>
            {clips.some(item => !item.isBlankScene) ? <div className="space-y-1.5">{clips.filter(item => !item.isBlankScene).map((item,index) => <button key={item.id} type="button" onClick={() => { setSelectedId(item.id); setSelectedElementId(null); setSelectedElementAnimationTrackId(null); setSelectedTextId(null); setEditingTextId(null) }} className={'flex w-full items-center gap-2 rounded-lg border p-2 text-left transition ' + (selected?.id === item.id ? 'border-fuchsia-400/40 bg-fuchsia-500/[0.09]' : 'border-transparent bg-white/[0.025] hover:border-white/10 hover:bg-white/[0.05]')}><span className="flex h-9 w-10 shrink-0 items-center justify-center overflow-hidden rounded-md bg-[#171b2d]">{item.kind === 'image' ? <img src={item.url} alt="" className="h-full w-full object-cover" /> : <Video className="h-4 w-4 text-violet-300" />}</span><span className="min-w-0 flex-1"><span className="block truncate text-[10px] font-semibold text-slate-200">{item.name}</span><span className="mt-0.5 block text-[9px] text-slate-500">{item.kind === 'image' ? 'Photo' : 'Video'} · {formatTime(item.trimEnd-item.trimStart)}</span></span><span className="text-[9px] text-slate-600">{index+1}</span></button>)}</div> : <div className="flex flex-1 flex-col items-center justify-center px-4 py-10 text-center"><div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.035]"><FolderOpen className="h-5 w-5 text-slate-500" /></div><p className="text-[11px] font-semibold text-slate-300">No media imported</p><p className="mt-1 text-[9px] leading-4 text-slate-500">Your imported videos and photos will appear here.</p></div>}
            <div className="mt-auto border-t border-white/[0.07] pt-3"><p className="text-[9px] leading-4 text-slate-600">Video limit: 250 MB · Photo limit: 20 MB · Up to 20 clips</p></div>
          </div>}

          {activePanel === 'text' && <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden p-4">
            <p className="text-[10px] leading-4 text-slate-500">Choose a text style. It will be added directly to your canvas, where you can edit, move and resize it.</p>
            <button type="button" onClick={() => addTextLayer('heading')} className="rounded-xl border border-white/10 bg-white/[0.035] p-3 text-left transition hover:border-fuchsia-400/40 hover:bg-fuchsia-500/[0.07]"><span className="block text-[19px] font-extrabold text-white">Add a heading</span><span className="mt-1 block text-[9px] text-slate-500">Large title text</span></button>
            <button type="button" onClick={() => addTextLayer('subheading')} className="rounded-xl border border-white/10 bg-white/[0.035] p-3 text-left transition hover:border-fuchsia-400/40 hover:bg-fuchsia-500/[0.07]"><span className="block text-[15px] font-bold text-white">Add a subheading</span><span className="mt-1 block text-[9px] text-slate-500">Medium supporting text</span></button>
            <button type="button" onClick={() => addTextLayer('body')} className="rounded-xl border border-white/10 bg-white/[0.035] p-3 text-left transition hover:border-fuchsia-400/40 hover:bg-fuchsia-500/[0.07]"><span className="block text-[11px] font-medium text-white">Add a little bit of body text</span><span className="mt-1 block text-[9px] text-slate-500">Small body text</span></button>
          </div>}
          {activePanel === 'position' && <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden p-3">
            {!selectedText ? <div className="rounded-xl border border-dashed border-white/10 p-5 text-center text-[10px] text-slate-400">Select a text layer on the canvas to adjust its position.</div> : <>
              <section className="rounded-xl border border-white/[0.08] bg-white/[0.025] p-3">
                <div className="mb-3 flex items-center justify-between"><h3 className="text-[10px] font-bold uppercase tracking-[.12em] text-slate-300">Advanced</h3><span className="text-[8px] text-slate-500">Pixels · canvas</span></div>
                {(() => {
                  const rect = canvasRef.current?.getBoundingClientRect()
                  const canvasWidth = Math.max(1, exportWidth)
                  const canvasHeight = Math.max(1, exportHeight)
                  const previewHeight = Math.max(1, rect?.height || canvasHeight)
                  const layerElement = Array.from(canvasRef.current?.children || []).find(node => (node as HTMLElement).dataset.textLayerId === selectedText.id) as HTMLElement | undefined
                  const measuredHeight = Math.round((layerElement?.offsetHeight || (selectedText.height ? selectedText.height * previewHeight / canvasHeight : selectedText.fontSize * 1.4)) * canvasHeight / previewHeight)
                  const fields = [
                    { label: 'X', value: Math.round(selectedText.x / 100 * canvasWidth), min: -Math.round(canvasWidth * 5), max: Math.round(canvasWidth * 5), change: (value: number) => updateTextLayer(selectedText.id, { x: Math.max(-500, Math.min(500, value / canvasWidth * 100)) }) },
                    { label: 'Y', value: Math.round(selectedText.y / 100 * canvasHeight), min: -Math.round(canvasHeight * 5), max: Math.round(canvasHeight * 5), change: (value: number) => updateTextLayer(selectedText.id, { y: Math.max(-500, Math.min(500, value / canvasHeight * 100)) }) },
                    { label: 'Width', value: Math.round(selectedText.width / 100 * canvasWidth), min: 12, max: Math.round(canvasWidth), change: (value: number) => updateTextLayer(selectedText.id, { width: Math.max(1, Math.min(100, value / canvasWidth * 100)) }) },
                    { label: 'Height', value: Math.round(measuredHeight), min: 1, max: Math.round(canvasHeight), change: (value: number) => updateTextLayer(selectedText.id, { height: Math.max(1, value) }) },
                  ]
                  return <div className="grid grid-cols-2 gap-3">{fields.map(field => <label key={field.label} className="text-[9px] font-medium text-slate-400">{field.label}<div className="mt-1 flex items-center rounded-md border border-white/10 bg-[#080c18] px-2"><input key={selectedText.id + '-' + field.label + '-' + field.value} aria-label={'Text ' + field.label + ' in pixels'} type="number" min={field.min} max={field.max} step="1" defaultValue={field.value} onBlur={event => { const value = Number(event.currentTarget.value); if (event.currentTarget.value.trim() && Number.isFinite(value)) field.change(Math.max(field.min, Math.min(field.max, value))) }} onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur() }} className="h-9 min-w-0 w-full bg-transparent text-[11px] font-semibold tabular-nums text-white outline-none" /><span className="text-[8px] text-slate-500">px</span></div></label>)}</div>
                })()}
                <label className="mt-3 block text-[9px] font-medium text-slate-400">Font size · {selectedText.fontSize}px<input key={selectedText.id + '-font-size-' + selectedText.fontSize} aria-label="Text font size in pixels" type="number" min="10" max="160" step="1" defaultValue={selectedText.fontSize} onBlur={event => { const value = Number(event.currentTarget.value); if (event.currentTarget.value.trim() && Number.isFinite(value)) updateTextLayer(selectedText.id, { fontSize: Math.max(10, Math.min(160, value)) }) }} onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur() }} className="mt-1 h-9 w-full rounded-md border border-white/10 bg-[#080c18] px-2 text-[11px] font-semibold text-white outline-none focus:border-fuchsia-400/50" /></label>
              </section>
              <section className="rounded-xl border border-white/[0.08] bg-white/[0.025] p-3">
                <h3 className="mb-3 text-[10px] font-bold uppercase tracking-[.12em] text-slate-300">Align to canvas</h3>
                <div className="grid grid-cols-3 gap-2">
                  {(['Top','Left','Middle','Center','Bottom','Right'] as const).map(alignment => <button key={alignment} type="button" onClick={() => {
                    const rect = canvasRef.current?.getBoundingClientRect()
                    if (!rect) return
                    const node = Array.from(canvasRef.current?.children || []).find(item => (item as HTMLElement).dataset.textLayerId === selectedText.id) as HTMLElement | undefined
                    const widthPercent = selectedText.width
                    const heightPercent = (node?.offsetHeight || (selectedText.height ? selectedText.height * rect.height / exportHeight : selectedText.fontSize * 1.4)) / rect.height * 100
                    const patch: Partial<TextLayer> = {}
                    if (alignment === 'Top') patch.y = 0
                    if (alignment === 'Middle') patch.y = Math.max(0, (100 - heightPercent) / 2)
                    if (alignment === 'Bottom') patch.y = Math.max(0, 100 - heightPercent)
                    if (alignment === 'Left') patch.x = 0
                    if (alignment === 'Center') patch.x = Math.max(0, (100 - widthPercent) / 2)
                    if (alignment === 'Right') patch.x = Math.max(0, 100 - widthPercent)
                    updateTextLayer(selectedText.id, patch)
                  }} className="flex h-10 items-center justify-center rounded-lg border border-white/10 bg-[#101525] text-[9px] font-semibold text-slate-200 transition hover:border-fuchsia-400/50 hover:bg-fuchsia-500/10">{alignment}</button>)}
                </div>
                <p className="mt-2 text-[8px] leading-4 text-slate-500">Each alignment button positions the selected text relative to the canvas edges or centre.</p>
              </section>
            </>}
          </div>}
          {activePanel === 'element-position' && <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden p-3">
            {!selectedElement ? <div className="rounded-xl border border-dashed border-white/10 p-5 text-center text-[10px] text-slate-400">Select an image or video element on the canvas to adjust its position.</div> : <>
              <section className="rounded-xl border border-white/[0.08] bg-white/[0.025] p-3">
                <div className="mb-3 flex items-center justify-between"><h3 className="text-[10px] font-bold uppercase tracking-[.12em] text-slate-300">Advanced</h3><span className="text-[8px] text-slate-500">Pixels · canvas</span></div>
                {(() => {
                  const canvasWidth = Math.max(1, exportWidth)
                  const canvasHeight = Math.max(1, exportHeight)
                  const fields = [
                    { label: 'X', value: Math.round(selectedElement.x / 100 * canvasWidth), min: -Math.round(canvasWidth * 5), max: Math.round(canvasWidth * 5), change: (value: number) => setElements(items => items.map(item => item.id === selectedElement.id ? { ...item, x: value / canvasWidth * 100 } : item)) },
                    { label: 'Y', value: Math.round(selectedElement.y / 100 * canvasHeight), min: -Math.round(canvasHeight * 5), max: Math.round(canvasHeight * 5), change: (value: number) => setElements(items => items.map(item => item.id === selectedElement.id ? { ...item, y: value / canvasHeight * 100 } : item)) },
                    { label: 'Width', value: Math.round(selectedElement.width / 100 * canvasWidth), min: 1, max: Math.round(canvasWidth * 6), change: (value: number) => setElements(items => items.map(item => item.id === selectedElement.id ? { ...item, width: value / canvasWidth * 100 } : item)) },
                    { label: 'Height', value: Math.round(selectedElement.height / 100 * canvasHeight), min: 1, max: Math.round(canvasHeight * 6), change: (value: number) => setElements(items => items.map(item => item.id === selectedElement.id ? { ...item, height: value / canvasHeight * 100 } : item)) },
                  ]
                  return <div className="grid grid-cols-2 gap-3">{fields.map(field => <label key={field.label} className="text-[9px] font-medium text-slate-400">{field.label}<div className="mt-1 flex items-center rounded-md border border-white/10 bg-[#080c18] px-2"><input key={selectedElement.id + '-' + field.label + '-' + field.value} aria-label={'Element ' + field.label + ' in pixels'} type="number" min={field.min} max={field.max} step="1" defaultValue={field.value} onBlur={event => { const raw = event.currentTarget.value.trim(); const value = Number(raw); if (raw && Number.isFinite(value)) field.change(Math.max(field.min, Math.min(field.max, value))) }} onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur() }} className="h-9 min-w-0 w-full bg-transparent text-[11px] font-semibold tabular-nums text-white outline-none" /><span className="text-[8px] text-slate-500">px</span></div></label>)}</div>
                })()}
              </section>
              <section className="rounded-xl border border-white/[0.08] bg-white/[0.025] p-3">
                <h3 className="mb-3 text-[10px] font-bold uppercase tracking-[.12em] text-slate-300">Align to canvas</h3>
                {(() => {
                  const canvasWidth = Math.max(1, exportWidth)
                  const canvasHeight = Math.max(1, exportHeight)
                  const cropLeft = Math.min(0.95, Math.max(0, selectedElement.cropLeft || 0))
                  const cropRight = Math.min(0.95 - cropLeft, Math.max(0, selectedElement.cropRight || 0))
                  const cropTop = Math.min(0.95, Math.max(0, selectedElement.cropTop || 0))
                  const cropBottom = Math.min(0.95 - cropTop, Math.max(0, selectedElement.cropBottom || 0))
                  const visibleWidth = selectedElement.width / 100 * canvasWidth * (1 - cropLeft - cropRight)
                  const visibleHeight = selectedElement.height / 100 * canvasHeight * (1 - cropTop - cropBottom)
                  const radians = (selectedElement.rotation || 0) * Math.PI / 180
                  const tangentX = Math.tan((selectedElement.skewX || 0) * Math.PI / 180)
                  const tangentY = Math.tan((selectedElement.skewY || 0) * Math.PI / 180)
                  const a = Math.cos(radians) - Math.sin(radians) * tangentY
                  const b = Math.sin(radians) + Math.cos(radians) * tangentY
                  const c = Math.cos(radians) * tangentX - Math.sin(radians)
                  const d = Math.sin(radians) * tangentX + Math.cos(radians)
                  const halfWidth = (Math.abs(a) * visibleWidth + Math.abs(c) * visibleHeight) / 2
                  const halfHeight = (Math.abs(b) * visibleWidth + Math.abs(d) * visibleHeight) / 2
                  const setAlignedPosition = (alignment: 'Top' | 'Left' | 'Middle' | 'Center' | 'Bottom' | 'Right') => {
                    const patch: Partial<ElementLayer> = {}
                    if (alignment === 'Left' || alignment === 'Center' || alignment === 'Right') {
                      const centerX = alignment === 'Left' ? halfWidth : alignment === 'Center' ? canvasWidth / 2 : canvasWidth - halfWidth
                      const visibleLeft = centerX - visibleWidth / 2
                      patch.x = visibleLeft / canvasWidth * 100 - selectedElement.width * cropLeft
                    } else {
                      const centerY = alignment === 'Top' ? halfHeight : alignment === 'Middle' ? canvasHeight / 2 : canvasHeight - halfHeight
                      const visibleTop = centerY - visibleHeight / 2
                      patch.y = visibleTop / canvasHeight * 100 - selectedElement.height * cropTop
                    }
                    setElements(items => items.map(item => item.id === selectedElement.id ? { ...item, ...patch } : item))
                  }
                  return <div className="grid grid-cols-3 gap-2">{(['Top','Left','Middle','Center','Bottom','Right'] as const).map(alignment => <button key={alignment} type="button" onClick={() => setAlignedPosition(alignment)} className="flex h-10 items-center justify-center rounded-lg border border-white/10 bg-[#101525] text-[9px] font-semibold text-slate-200 transition hover:border-fuchsia-400/50 hover:bg-fuchsia-500/10">{alignment}</button>)}</div>
                })()}
                <p className="mt-2 text-[8px] leading-4 text-slate-500">Each alignment button positions the selected element relative to the canvas edges or centre, accounting for its crop, rotation and tilt.</p>
              </section>
            </>}
          </div>}
          {activePanel === 'element-animation' && <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden p-3">
            {!selectedElement ? <div className="rounded-xl border border-dashed border-white/10 p-5 text-center text-[10px] text-slate-400">Select an image or video element on the canvas to add an animation.</div> : <>
              {(() => {
                const elementDuration = getElementTimelineDuration(selectedElement)
                const timelineTracks = selectedElement.animationTracks || []
                return <section className="rounded-xl border border-fuchsia-400/20 bg-gradient-to-br from-violet-500/[0.10] to-fuchsia-500/[0.07] p-3">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <div><div className="flex items-center gap-2"><AudioLines className="h-4 w-4 text-fuchsia-300" /><h3 className="text-[11px] font-bold text-white">Element timeline</h3></div><p className="mt-1 text-[8px] text-slate-500">Element length · {elementDuration.toFixed(2)}s</p></div>
                    <span className="rounded-md border border-white/10 px-2 py-1 text-[8px] tabular-nums text-fuchsia-100">{timelineTracks.length} animations</span>
                  </div>
                  <div className="overflow-x-auto overflow-y-visible rounded-lg border border-white/[0.07] bg-[#0a0e1a] p-2">
                    <ElementAnimationTimelineEditor
                      elementId={selectedElement.id}
                      elementName={selectedElement.name}
                      elementUrl={selectedElement.url}
                      elementKind={selectedElement.kind}
                      trimStart={selectedElement.trimStart}
                      trimEnd={selectedElement.trimEnd}
                      tracks={timelineTracks}
                      elementDurationSeconds={elementDuration}
                      baseStartSeconds={0}
                      pixelsPerSecond={220 / elementDuration}
                      width="220px"
                      selectedElement
                      selectedTrackId={selectedElementAnimationTrackId}
                      mini
                      onSelectElement={() => setSelectedElementId(selectedElement.id)}
                      onSelectTrack={setSelectedElementAnimationTrackId}
                      onUpdateTrack={(trackId, patch) => updateElementAnimationTrack(selectedElement.id, trackId, patch)}
                      onDeleteTrack={trackId => deleteElementAnimationTrack(selectedElement.id, trackId)}
                      onDuplicateTrack={trackId => duplicateElementAnimationTrack(selectedElement.id, trackId)}
                    />
                  </div>
                  <p className="mt-2 text-[8px] leading-4 text-slate-500">Drag an animation strip to set its timing. Drag either edge to change its length; longer strips repeat the animation continuously.</p>
                </section>
              })()}
              <section>
                <div className="mb-2 flex items-center justify-between"><h3 className="text-[10px] font-bold text-slate-200">Choose animation</h3><span className="text-[8px] text-slate-500">Tap to add another strip</span></div>
                <div className="grid grid-cols-3 gap-2">
                  {[STUDIO_ELEMENT_ZOOM.id, STUDIO_ELEMENT_WHIP.id, STUDIO_ELEMENT_OLD_TV.id, ...MOTION_IDS.filter(id => id !== 'phonk-impact' && id !== 'ripple')].map(id => {
                    const label = id === STUDIO_ELEMENT_ZOOM.id ? 'Zoom Swing'
                      : id === STUDIO_ELEMENT_WHIP.id ? 'Whip Slide'
                      : id === STUDIO_ELEMENT_OLD_TV.id ? 'Old TV'
                      : motionDefinition(id)?.name || id.replaceAll('-', ' ')
                    const added = selectedElement.animationTracks?.some(track => track.animationId === id) || selectedElement.animation?.animationId === id
                    const previewSelected = previewElementAnimationTrack?.animationId === id && isElementAnimationPreviewing
                    return <div key={id} className="flex min-w-0 flex-col gap-1 rounded-xl">
                      <button type="button" title={'Preview ' + label} aria-label={'Preview ' + label + ' animation'} aria-pressed={Boolean(previewSelected)} onClick={() => previewSelectedElementAnimation(id)} className={'group flex min-w-0 flex-col overflow-hidden rounded-xl border p-1.5 transition ' + (previewSelected ? 'border-fuchsia-400/70 bg-fuchsia-500/10 ring-1 ring-fuchsia-400/30' : added ? 'border-fuchsia-400/35 bg-fuchsia-500/[0.05]' : 'border-white/10 bg-white/[0.025] hover:border-fuchsia-400/40 hover:bg-fuchsia-500/[0.06]')}>
                        <span className="flex h-[62px] w-full items-center justify-center overflow-hidden rounded-lg border border-fuchsia-400/15 bg-[#111629] transition group-hover:bg-[#171d35]"><ElementAnimationGlyph animationId={id} className="h-full w-full p-2" /></span>
                        <span className="mt-1.5 block w-full min-h-[25px] px-0.5 text-center text-[8px] font-semibold leading-3 text-slate-200">{label}</span>
                        <span className="mt-0.5 text-center text-[7px] font-medium text-slate-500">{previewSelected ? 'Previewing' : added ? 'On timeline' : 'Preview'}</span>
                      </button>
                      <button type="button" aria-label={'Add ' + label + ' to timeline'} title={'Add ' + label + ' to timeline'} onClick={() => applySelectedElementAnimation(id)} className="flex h-6 items-center justify-center gap-1 rounded-md border border-fuchsia-400/25 bg-fuchsia-500/10 text-[8px] font-bold text-fuchsia-100 transition hover:border-fuchsia-300/60 hover:bg-fuchsia-500/20">
                        <Plus className="h-3 w-3" />Add
                      </button>
                    </div>
                  })}
                </div>
              </section>
              {oldTvPreviewError && <p role="status" className="text-[8px] leading-4 text-rose-300">Old TV renderer: {oldTvPreviewError}</p>}
              {ripplePreviewError && <p role="status" className="text-[8px] leading-4 text-rose-300">Ripple renderer: {ripplePreviewError}</p>}
            </>}
          </div>}
{activePanel === 'effects' && <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden p-3">
            {!selectedText ? <div className="rounded-xl border border-dashed border-white/10 p-5 text-center text-[10px] text-slate-400">Select a text layer on the canvas to apply effects.</div> : <>
              {EFFECT_CATEGORIES.map(category => <section key={category}><h3 className="mb-2 text-[9px] font-bold uppercase tracking-[.12em] text-slate-500">{category}</h3><div className="grid grid-cols-2 gap-2">{TEXT_EFFECTS.filter(effect=>effect.category===category).map(effect=><button key={effect.name} type="button" onClick={()=>updateTextLayer(selectedText.id,{effect:effect.name,effectIntensity:selectedText.effectIntensity??60})} aria-pressed={selectedText.effect===effect.name} className={'group flex min-w-0 flex-col overflow-hidden rounded-xl border p-1.5 text-left transition '+(selectedText.effect===effect.name?'border-fuchsia-400/60 bg-fuchsia-500/10 ring-1 ring-fuchsia-400/20':'border-white/10 bg-white/[0.025] hover:border-fuchsia-300/30 hover:bg-white/[0.06]')}><span className="flex h-[54px] w-full items-center justify-center overflow-hidden rounded-lg border border-white/[0.07] bg-[#101525] px-1"><span aria-hidden="true" className="inline-block max-w-full whitespace-nowrap text-center text-[23px] leading-none tracking-tight" style={{display:'inline-block',width:'fit-content',maxWidth:'100%',fontFamily:selectedText.fontFamily&&selectedText.fontFamily!=='Default' ? '"'+selectedText.fontFamily+'", sans-serif' : 'Arial, Helvetica, sans-serif',fontWeight:selectedText.bold?900:400,fontStyle:selectedText.italic?'italic':'normal',color:selectedText.color,...getTextEffectStyle(effect.name,selectedText.effectIntensity??60,selectedText.effectColor||'#a855f7',selectedText.effectSecondaryColor||'#22d3ee',selectedText.effectBlur??8,selectedText.effectDistance??4,selectedText.effectAngle??45)}}>Aa</span></span><span className="mt-1.5 block w-full truncate px-0.5 text-center text-[9px] font-semibold leading-4 text-slate-200">{effect.name}</span></button>)}</div></section>)}
              <div className="h-px bg-white/10" />
              <label className="block text-[9px] font-semibold text-slate-300">Effect intensity · {selectedText.effectIntensity ?? 60}%<input type="range" min="0" max="100" value={selectedText.effectIntensity ?? 60} onChange={event=>updateTextLayer(selectedText.id,{effectIntensity:Number(event.target.value)})} className="mt-2 w-full accent-fuchsia-500" /></label>
              <label className="block text-[9px] font-semibold text-slate-300">Blur / softness · {selectedText.effectBlur ?? 8}<input type="range" min="0" max="40" value={selectedText.effectBlur ?? 8} onChange={event=>updateTextLayer(selectedText.id,{effectBlur:Number(event.target.value)})} className="mt-2 w-full accent-fuchsia-500" /></label>
              <label className="block text-[9px] font-semibold text-slate-300">Shadow distance · {selectedText.effectDistance ?? 4}<input type="range" min="0" max="40" value={selectedText.effectDistance ?? 4} onChange={event=>updateTextLayer(selectedText.id,{effectDistance:Number(event.target.value)})} className="mt-2 w-full accent-fuchsia-500" /></label>
              <label className="block text-[9px] font-semibold text-slate-300">Direction / angle · {selectedText.effectAngle ?? 45}°<input type="range" min="0" max="360" value={selectedText.effectAngle ?? 45} onChange={event=>updateTextLayer(selectedText.id,{effectAngle:Number(event.target.value)})} className="mt-2 w-full accent-fuchsia-500" /></label>
              <div className="grid grid-cols-2 gap-2"><label className="text-[9px] text-slate-400">Effect colour<input aria-label="Effect colour" type="color" value={selectedText.effectColor || '#a855f7'} onChange={event=>updateTextLayer(selectedText.id,{effectColor:event.target.value})} className="mt-1 h-9 w-full cursor-pointer rounded-md border border-white/10 bg-[#080b16] p-1" /></label><label className="text-[9px] text-slate-400">Second colour<input aria-label="Second effect colour" type="color" value={selectedText.effectSecondaryColor || '#22d3ee'} onChange={event=>updateTextLayer(selectedText.id,{effectSecondaryColor:event.target.value})} className="mt-1 h-9 w-full cursor-pointer rounded-md border border-white/10 bg-[#080b16] p-1" /></label></div>
              <button type="button" onClick={()=>updateTextLayer(selectedText.id,{effect:'Simple',effectIntensity:60,effectBlur:8,effectDistance:4,effectAngle:45,effectColor:'#a855f7',effectSecondaryColor:'#22d3ee'})} className="rounded-lg border border-white/10 py-2 text-[9px] font-semibold text-slate-400 hover:bg-white/[0.05]">Reset effect settings</button>
            </>}
          </div>}
          {activePanel === 'animation' && <StudioAnimationPanel search={animationSearch} onSearchChange={setAnimationSearch} selectedText={selectedText} animationSettings={selectedText?.animation || {}} animationMode={selectedAnimation?.mode || 'entrance'} onUpdateAnimationSettings={updateSelectedAnimationSettings} selectedAnimationId={selectedAnimationId} onSelectAnimation={applyTextAnimation} />}
          {activePanel === 'audio' && <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden p-4">
            <button type="button" onClick={() => audioInput.current?.click()} className="flex h-10 items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-violet-600 to-fuchsia-600 text-[10px] font-bold"><Music2 className="h-4 w-4" /> {audio ? 'Replace audio track' : 'Import audio'}</button>
            {audio ? <div className="rounded-xl border border-cyan-400/15 bg-cyan-400/[0.04] p-3"><div className="flex items-center gap-2"><Music2 className="h-4 w-4 shrink-0 text-cyan-300" /><div className="min-w-0"><p className="truncate text-[10px] font-semibold text-cyan-100">{audio.name}</p><p className="text-[9px] text-cyan-100/50">{formatTime(audio.duration)} duration</p></div></div><label className="mt-4 block text-[9px] text-slate-400">Track volume · {audioVolume}%<input type="range" min="0" max="100" value={audioVolume} onChange={event => setAudioVolume(Number(event.target.value))} className="mt-2 w-full accent-cyan-400" /></label><button type="button" onClick={() => { URL.revokeObjectURL(audio.url); objectUrls.current.delete(audio.url); setAudio(null) }} className="mt-3 w-full rounded-lg border border-red-400/20 py-2 text-[9px] font-semibold text-red-300 hover:bg-red-400/[0.06]">Remove audio track</button></div> : <div className="rounded-xl border border-dashed border-white/10 px-4 py-8 text-center"><Music2 className="mx-auto h-7 w-7 text-slate-600" /><p className="mt-2 text-[10px] font-semibold text-slate-300">No audio track</p><p className="mt-1 text-[9px] text-slate-500">Import a music or audio file to add it to your project.</p></div>}
            <p className="text-[9px] leading-4 text-slate-600">Supported audio files up to 50 MB.</p>
          </div>}
        </aside>

        <section onPointerDown={event => { const target = event.target as HTMLElement; if (!target.closest("[data-text-layer-id], [data-element-layer-id], [data-text-toolbar]")) { setSelectedTextId(null); setSelectedElementId(null); setEditingTextId(null) } }} className="flex min-w-0 flex-1 flex-col overflow-hidden bg-[radial-gradient(ellipse_at_50%_30%,rgba(88,54,160,0.15),transparent_55%),#080a13]">
          <div className="flex h-10 min-h-10 shrink-0 items-center gap-2 overflow-x-auto border-b border-white/[0.07] bg-[#0c0f1c] px-3 md:hidden">
            <button type="button" onClick={() => videoInput.current?.click()} className="shrink-0 rounded-md bg-gradient-to-r from-violet-600 to-fuchsia-600 px-3 py-2 text-[9px] font-bold">Import video</button>
            <button type="button" onClick={() => imageInput.current?.click()} className="shrink-0 rounded-md border border-white/10 px-3 py-2 text-[9px] font-semibold text-slate-200">Add photo</button>
            <button type="button" onClick={() => audioInput.current?.click()} className="shrink-0 rounded-md border border-white/10 px-3 py-2 text-[9px] font-semibold text-slate-200">Add audio</button>
            <button type="button" onClick={() => setActivePanel('text')} className="shrink-0 rounded-md border border-white/10 px-3 py-2 text-[9px] font-semibold text-slate-200">Text</button>
            <button type="button" onClick={() => setActivePanel('audio')} className="shrink-0 rounded-md border border-white/10 px-3 py-2 text-[9px] font-semibold text-slate-200">Audio settings</button>
            <button type="button" onClick={() => setActivePanel('animation')} className={'shrink-0 rounded-md border px-3 py-2 text-[9px] font-semibold '+(activePanel==='animation'?'border-fuchsia-400/40 bg-fuchsia-500/10 text-fuchsia-100':'border-white/10 text-slate-200')}>Animation</button>
          </div>
          {activePanel === 'text' && <div className="grid shrink-0 grid-cols-3 gap-2 border-b border-white/[0.07] bg-[#101426] p-3 md:hidden">
            <button type="button" onClick={() => addTextLayer('heading')} className="rounded-lg border border-white/10 bg-white/[0.04] px-2 py-3 text-[10px] font-extrabold text-white">Heading</button>
            <button type="button" onClick={() => addTextLayer('subheading')} className="rounded-lg border border-white/10 bg-white/[0.04] px-2 py-3 text-[10px] font-bold text-white">Subheading</button>
            <button type="button" onClick={() => addTextLayer('body')} className="rounded-lg border border-white/10 bg-white/[0.04] px-2 py-3 text-[9px] font-medium text-white">Body text</button>
          </div>}
          {activePanel === 'audio' && <div className="flex shrink-0 flex-wrap items-center gap-3 border-b border-white/[0.07] bg-[#101426] px-3 py-2 md:hidden">
            {audio ? <><span className="max-w-[140px] truncate text-[9px] text-cyan-100">{audio.name}</span><label className="flex min-w-[120px] flex-1 items-center gap-2 text-[9px] text-slate-400">Volume<input type="range" min="0" max="100" value={audioVolume} onChange={event => setAudioVolume(Number(event.target.value))} className="w-full accent-cyan-400" /></label><button type="button" onClick={() => { URL.revokeObjectURL(audio.url); objectUrls.current.delete(audio.url); setAudio(null) }} className="text-[9px] text-red-300">Remove</button></> : <span className="text-[9px] text-slate-500">No audio track added yet.</span>}
          </div>}
          <div data-text-toolbar="true" className={'sticky top-0 z-50 flex min-h-[48px] shrink-0 flex-wrap items-center justify-center gap-1.5 overflow-visible border-b border-fuchsia-400/20 bg-[#111629] px-3 py-2 shadow-xl sm:px-5 ' + (selectedElement && !selectedText ? 'justify-center' : '')} role="toolbar" aria-label="Selected object formatting">
            {selectedElement && !selectedText && <>
              {selectedElement.kind === 'image' && <>
                <button type="button" onClick={() => { setActivePanel('element-color'); setFontMenuOpen(false); setTransparencyMenuOpen(false) }} aria-label="Element colour" title="Colour" className={'flex h-8 items-center gap-2 rounded-lg border px-3 text-[10px] font-semibold transition ' + (activePanel === 'element-color' ? 'border-fuchsia-400/50 bg-fuchsia-500/15 text-fuchsia-100' : 'border-white/10 bg-white/[0.04] text-slate-200 hover:bg-white/10')}><Palette className="h-4 w-4" /> Colour</button><button type="button" disabled={selectedElement.kind !== 'image'} onClick={() => { if (selectedElement?.kind !== 'image') { const fallbackImage = elements.find(item => item.kind === 'image'); if (fallbackImage) setSelectedElementId(fallbackImage.id) } setActivePanel('eraser'); setFontMenuOpen(false); setTransparencyMenuOpen(false) }} aria-label="Eraser tools" title={selectedElement.kind === 'image' ? 'Open eraser tools' : 'Eraser is available for photo elements'} className={'flex h-8 items-center gap-2 rounded-lg border px-3 text-[10px] font-semibold transition ' + (activePanel === 'eraser' || activePanel === 'object-eraser' ? 'border-fuchsia-400/50 bg-fuchsia-500/15 text-fuchsia-100' : 'border-white/10 bg-white/[0.04] text-slate-200 hover:bg-white/10') + ' disabled:cursor-not-allowed disabled:opacity-40'}><Eraser className="h-4 w-4" /> Eraser</button>
              </>}
              <button type="button" onClick={() => { setActivePanel('replace'); setFontMenuOpen(false); setTransparencyMenuOpen(false) }} aria-label="Replace selected element" title="Replace this photo or video" className={'flex h-8 items-center gap-2 rounded-lg border px-3 text-[10px] font-semibold transition ' + (activePanel === 'replace' ? 'border-fuchsia-400/50 bg-fuchsia-500/15 text-fuchsia-100' : 'border-white/10 bg-white/[0.04] text-slate-200 hover:bg-white/10')}><StudioReplaceIcon className="h-4 w-4" /> Replace</button>
            <div className="relative shrink-0">
              <button type="button" onClick={() => { setTransparencyMenuOpen(value => !value); setFontMenuOpen(false) }} aria-label="Element transparency" aria-expanded={transparencyMenuOpen} title="Transparency" className={'flex h-8 w-8 items-center justify-center rounded-lg transition ' + (transparencyMenuOpen ? 'bg-fuchsia-500/20 text-fuchsia-200 ring-1 ring-fuchsia-400/30' : 'text-slate-200 hover:bg-white/10')}>
                <svg viewBox="0 0 20 20" aria-hidden="true" className="h-[17px] w-[17px]" fill="currentColor"><path d="M2 2h4v4H2zM10 2h4v4h-4zM6 6h4v4H6zM14 6h4v4h-4zM2 10h4v4H2zM10 10h4v4h-4zM6 14h4v4H6zM14 14h4v4h-4z" opacity=".9"/><path d="M6 2h4v4H6zM14 2h4v4h-4zM2 6h4v4H2zM10 6h4v4h-4zM6 10h4v4H6zM14 10h4v4h-4zM2 14h4v4H2zM10 14h4v4H10z" opacity=".35"/></svg>
              </button>
              {transparencyMenuOpen && <div className="absolute left-0 top-10 z-[85] w-[220px] rounded-xl border border-white/15 bg-[#111629] p-3 shadow-2xl">
                <div className="mb-3 flex items-center justify-between"><span className="text-[11px] font-semibold text-slate-100">Transparency</span><span className="rounded-md bg-white/[0.07] px-2 py-1 text-[10px] font-semibold tabular-nums text-fuchsia-200">{Math.round(selectedElement.opacity ?? 100)}%</span></div>
                <input aria-label="Element transparency" type="range" min="0" max="100" step="1" value={selectedElement.opacity ?? 100} onChange={event => { const opacity = Number(event.target.value); setElements(items => items.map(item => item.id === selectedElement.id ? { ...item, opacity } : item)) }} className="w-full cursor-pointer accent-fuchsia-500" />
                <div className="mt-1 flex justify-between text-[9px] text-slate-500"><span>0%</span><span>100%</span></div>
              </div>}
            </div>
            <span aria-hidden="true" className="mx-1 h-6 w-px shrink-0 bg-white/10" />
            <button type="button" onClick={() => { setActivePanel('edit'); setFontMenuOpen(false); setTransparencyMenuOpen(false) }} aria-label="Edit selected element" title="Edit this element" className={'flex h-8 items-center gap-2 rounded-lg border px-3 text-[10px] font-semibold transition ' + (activePanel === 'edit' || activePanel === 'edit-tools' || activePanel === 'adjust' ? 'border-fuchsia-400/50 bg-fuchsia-500/15 text-fuchsia-100' : 'border-white/10 bg-white/[0.04] text-slate-200 hover:bg-white/10')}><SlidersHorizontal className="h-4 w-4" /> Edit</button><button type="button" onClick={() => { setActivePanel('element-position'); setFontMenuOpen(false); setTransparencyMenuOpen(false) }} aria-label="Element position" title="Position" aria-pressed={activePanel === 'element-position'} className={'flex h-8 items-center gap-1.5 rounded-lg border px-2 text-[10px] font-semibold transition ' + (activePanel === 'element-position' ? 'border-fuchsia-400/50 bg-fuchsia-500/15 text-fuchsia-100' : 'border-white/10 bg-white/[0.04] text-slate-200 hover:bg-white/10')}><Move className="h-3.5 w-3.5" /> Position</button><button type="button" onClick={() => { setActivePanel('element-animation'); setFontMenuOpen(false); setTransparencyMenuOpen(false); setIsElementAnimationPreviewing(false); setElementAnimationPreviewTime(0) }} aria-label="Element animation" title="Animation" aria-pressed={activePanel === 'element-animation'} className={'flex h-8 items-center gap-1.5 rounded-lg border px-2 text-[10px] font-semibold transition ' + (activePanel === 'element-animation' ? 'border-fuchsia-400/50 bg-fuchsia-500/15 text-fuchsia-100' : 'border-white/10 bg-white/[0.04] text-slate-200 hover:bg-white/10')}><Sparkles className="h-3.5 w-3.5" /> Animation</button><button type="button" onClick={() => { setActivePanel('stroke-style'); setFontMenuOpen(false); setTransparencyMenuOpen(false) }} aria-label="Stroke style" title="Stroke style" aria-pressed={activePanel === 'stroke-style'} className={'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border transition ' + (activePanel === 'stroke-style' ? 'border-fuchsia-400/50 bg-fuchsia-500/15 text-fuchsia-100' : 'border-white/10 bg-white/[0.04] text-slate-200 hover:bg-white/10')}><StudioStrokeStyleIcon className="h-4 w-4" /></button><button type="button" onClick={() => { setActivePanel('corner-rounding'); setFontMenuOpen(false); setTransparencyMenuOpen(false) }} aria-label="Corner rounding" title="Corner rounding" aria-pressed={activePanel === 'corner-rounding'} className={'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border transition ' + (activePanel === 'corner-rounding' ? 'border-fuchsia-400/50 bg-fuchsia-500/15 text-fuchsia-100' : 'border-white/10 bg-white/[0.04] text-slate-200 hover:bg-white/10')}><StudioCornerRoundingIcon className="h-4 w-4" /></button><button type="button" onClick={() => { setCropReturnPanel('edit'); setActivePanel('crop'); setFontMenuOpen(false); setTransparencyMenuOpen(false) }} aria-label="Crop selected element" title="Crop" aria-pressed={activePanel === 'crop'} className={'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border transition ' + (activePanel === 'crop' ? 'border-fuchsia-400/50 bg-fuchsia-500/15 text-fuchsia-100' : 'border-white/10 bg-white/[0.04] text-slate-200 hover:bg-white/10')}><Crop className="h-4 w-4" /></button>
            <span aria-hidden="true" className="mx-1 h-6 w-px shrink-0 bg-white/15" />
            {selectedElement.kind === 'video' && <>
              <button type="button" onClick={() => { setActivePanel('speed'); setFontMenuOpen(false); setTransparencyMenuOpen(false) }} aria-label="Video speed" title="Speed" aria-pressed={activePanel === 'speed'} className={'flex h-8 shrink-0 items-center gap-1.5 rounded-lg border px-2 text-[10px] font-semibold transition ' + (activePanel === 'speed' ? 'border-fuchsia-400/50 bg-fuchsia-500/15 text-fuchsia-100' : 'border-white/10 bg-white/[0.04] text-slate-200 hover:bg-white/10')}><Gauge className="h-3.5 w-3.5" /><span>Speed</span></button>
              <button type="button" onClick={() => { openVideoTrimPanel(); setFontMenuOpen(false); setTransparencyMenuOpen(false) }} aria-label="Trim video" title="Trim" aria-pressed={activePanel === 'trim'} className={'flex h-8 shrink-0 items-center gap-1.5 rounded-lg border px-2 text-[10px] font-semibold transition ' + (activePanel === 'trim' ? 'border-fuchsia-400/50 bg-fuchsia-500/15 text-fuchsia-100' : 'border-white/10 bg-white/[0.04] text-slate-200 hover:bg-white/10')}><Scissors className="h-3.5 w-3.5" /><span>Trim</span></button>
            </>}
            <span aria-hidden="true" className="mx-1 h-6 w-px shrink-0 bg-white/15" />
            <button type="button" onClick={() => duplicateElement(selectedElement.id)} aria-label="Duplicate selected element" title="Duplicate element" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-slate-200 transition hover:border-fuchsia-400/40 hover:bg-fuchsia-500/10 hover:text-fuchsia-100"><Copy className="h-4 w-4" /></button>
            <button type="button" onClick={() => removeElement(selectedElement.id)} aria-label="Delete selected element" title="Delete element" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-red-400/20 bg-red-400/[0.04] text-red-300 transition hover:border-red-400/50 hover:bg-red-400/15 hover:text-red-200"><Trash2 className="h-4 w-4" /></button></>}
            {selectedText && <>
            <button type="button" onClick={() => removeTextLayer(selectedText.id)} title="Delete text" aria-label="Delete text" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-red-300 transition hover:bg-red-400/10"><Trash2 className="h-4 w-4" /></button>
            <button type="button" onClick={() => duplicateTextLayer(selectedText.id)} title="Duplicate text" aria-label="Duplicate text" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-200 transition hover:bg-white/10"><Copy className="h-4 w-4" /></button>
            <div className="relative shrink-0">
              <button type="button" onClick={async () => {
                const opening = !fontMenuOpen
                setFontMenuOpen(opening)
                if (opening && fontCatalog.length === 0 && !fontCatalogLoading) {
                  setFontCatalogLoading(true)
                  setFontCatalogError('')
                  try {
                    const response = await fetch('/api/studio/fonts')
                    const data = await response.json() as { fonts?: FontOption[]; error?: string }
                    if (!response.ok || !Array.isArray(data.fonts) || data.fonts.length < 1000) throw new Error(data.error || 'The font catalogue could not be loaded.')
                    setFontCatalog(data.fonts)
                  } catch (cause) {
                    setFontCatalogError(cause instanceof Error ? cause.message : 'The font catalogue could not be loaded.')
                  } finally { setFontCatalogLoading(false) }
                }
              }} title="Choose font" aria-label="Choose font" aria-expanded={fontMenuOpen} className="flex h-8 max-w-[150px] items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2 text-[10px] font-semibold text-slate-100 transition hover:bg-white/10">
                <Type className="h-3.5 w-3.5 shrink-0 text-fuchsia-300" /><span className="max-w-[105px] truncate">{selectedText.fontFamily || 'Default'}</span><ChevronDown className="h-3 w-3 shrink-0" />
              </button>
              {fontMenuOpen && <div className="absolute left-0 top-10 z-[80] flex w-[min(300px,80vw)] max-h-[min(420px,65vh)] flex-col overflow-hidden rounded-xl border border-white/15 bg-[#111629] p-2 shadow-2xl">
                <div className="mb-2 flex items-center gap-2 rounded-lg border border-white/10 bg-[#080c18] px-2">
                  <Search className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                  <input value={fontSearch} onChange={event => setFontSearch(event.target.value)} placeholder="Search fonts" aria-label="Search fonts" className="h-9 min-w-0 flex-1 bg-transparent text-[11px] text-white outline-none placeholder:text-slate-500" />
                </div>
                <div className="min-h-0 flex-1 overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden overscroll-contain">
                  <button type="button" onClick={() => { updateTextLayer(selectedText.id, { fontFamily: 'Default' }); setFontMenuOpen(false); setFontSearch('') }} className={'mb-1 flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-[11px] transition hover:bg-white/10 ' + ((!selectedText.fontFamily || selectedText.fontFamily === 'Default') ? 'bg-fuchsia-500/15 text-fuchsia-100' : 'text-slate-200')}>
                    <span>Default</span><span className="text-[9px] text-slate-500">Simple</span>
                  </button>
                  {fontCatalogLoading && <p className="px-3 py-5 text-center text-[10px] text-slate-400">Loading Google Fonts…</p>}
                  {fontCatalogError && <p className="px-3 py-4 text-center text-[10px] text-rose-300">{fontCatalogError}</p>}
                  {!fontCatalogLoading && fontCatalog.filter(font => font.family.toLowerCase().includes(fontSearch.trim().toLowerCase())).map(font => <button key={font.family} type="button" onMouseEnter={() => { void loadGoogleFont(font.family) }} onFocus={() => { void loadGoogleFont(font.family) }} onClick={async () => { await loadGoogleFont(font.family); updateTextLayer(selectedText.id, { fontFamily: font.family }); setFontMenuOpen(false); setFontSearch('') }} style={{ fontFamily: '"' + font.family.replace(/["\\\\]/g, '') + '", sans-serif' }} className={'flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-[11px] transition hover:bg-white/10 ' + (selectedText.fontFamily === font.family ? 'bg-fuchsia-500/15 text-fuchsia-100' : 'text-slate-200')}>
                    <span className="truncate">{font.family}</span><span className="shrink-0 font-sans text-[8px] capitalize text-slate-500">{font.category}</span>
                  </button>)}
                  {!fontCatalogLoading && !fontCatalogError && fontCatalog.length > 0 && fontCatalog.filter(font => font.family.toLowerCase().includes(fontSearch.trim().toLowerCase())).length === 0 && <p className="px-3 py-5 text-center text-[10px] text-slate-500">No fonts found.</p>}
                </div>
              </div>}
            </div>
            <span className="mx-1 h-6 w-px shrink-0 bg-white/10" />
            <div className="relative shrink-0">
              <button type="button" onClick={() => setTransparencyMenuOpen(value => !value)} aria-label="Transparency" aria-expanded={transparencyMenuOpen} title="Transparency" className={'flex h-8 w-8 items-center justify-center rounded-lg transition ' + (transparencyMenuOpen ? 'bg-fuchsia-500/20 text-fuchsia-200 ring-1 ring-fuchsia-400/30' : 'text-slate-200 hover:bg-white/10')}>
                <svg viewBox="0 0 20 20" aria-hidden="true" className="h-[17px] w-[17px]" fill="currentColor"><path d="M2 2h4v4H2zM10 2h4v4h-4zM6 6h4v4H6zM14 6h4v4h-4zM2 10h4v4H2zM10 10h4v4h-4zM6 14h4v4H6zM14 14h4v4h-4z" opacity=".9"/><path d="M6 2h4v4H6zM14 2h4v4h-4zM2 6h4v4H2zM10 6h4v4h-4zM6 10h4v4H6zM14 10h4v4h-4zM2 14h4v4H2zM10 14h4v4h-4z" opacity=".35"/></svg>
              </button>
              {transparencyMenuOpen && <div className="absolute left-0 top-10 z-[85] w-[220px] rounded-xl border border-white/15 bg-[#111629] p-3 shadow-2xl">
                <div className="mb-3 flex items-center justify-between"><span className="text-[11px] font-semibold text-slate-100">Transparency</span><span className="rounded-md bg-white/[0.07] px-2 py-1 text-[10px] font-semibold tabular-nums text-fuchsia-200">{Math.round(selectedText.opacity ?? 100)}%</span></div>
                <input aria-label="Text transparency" type="range" min="0" max="100" step="1" value={selectedText.opacity ?? 100} onChange={event => updateTextLayer(selectedText.id, { opacity: Number(event.target.value) })} className="w-full cursor-pointer accent-fuchsia-500" />
                <div className="mt-1 flex justify-between text-[9px] text-slate-500"><span>0%</span><span>100%</span></div>
              </div>}
            </div>
            <label title="Text color" className="relative flex h-8 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg text-slate-100 transition hover:bg-white/10"><Palette className="h-4 w-4" /><span className="absolute bottom-1 left-2 right-2 h-1 rounded-full" style={{ backgroundColor: selectedText.color }} /><input aria-label="Text color" type="color" value={selectedText.color} onChange={event => updateTextLayer(selectedText.id,{color:event.target.value})} className="absolute inset-0 h-full w-full cursor-pointer opacity-0" /></label>
            <button type="button" onClick={() => { setActivePanel('position'); setFontMenuOpen(false); setTransparencyMenuOpen(false) }} aria-label="Text position" title="Position" className={'flex h-8 items-center gap-1.5 rounded-lg border px-2 text-[10px] font-semibold transition '+(activePanel==='position'?'border-fuchsia-400/50 bg-fuchsia-500/15 text-fuchsia-100':'border-white/10 bg-white/[0.04] text-slate-200 hover:bg-white/10')}><Move className="h-3.5 w-3.5" /> Position</button>
             <button type="button" onClick={() => { setActivePanel('effects'); setFontMenuOpen(false); setTransparencyMenuOpen(false) }} aria-label="Text effects" title="Text effects" className={'flex h-8 items-center gap-1.5 rounded-lg border px-2 text-[10px] font-semibold transition '+(activePanel==='effects'?'border-fuchsia-400/50 bg-fuchsia-500/15 text-fuchsia-100':'border-white/10 bg-white/[0.04] text-slate-200 hover:bg-white/10')}><span className="text-sm">✧</span> Effects</button>
            <button type="button" onClick={() => { setActivePanel('animation'); setFontMenuOpen(false); setTransparencyMenuOpen(false) }} aria-label="Text animations" title="Text animations" className={'flex h-8 items-center gap-1.5 rounded-lg border px-2 text-[10px] font-semibold transition '+(activePanel==='animation'?'border-fuchsia-400/50 bg-fuchsia-500/15 text-fuchsia-100':'border-white/10 bg-white/[0.04] text-slate-200 hover:bg-white/10')}><Sparkles className="h-3.5 w-3.5" /> Animation</button>
            <span className="mx-1 h-6 w-px shrink-0 bg-white/10" />
            <span className="mx-1 h-6 w-px shrink-0 bg-white/10" />
            <button type="button" onClick={() => updateTextLayer(selectedText.id,{bold:!selectedText.bold})} aria-label="Bold" aria-pressed={selectedText.bold} title="Bold" className={'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition ' + (selectedText.bold ? 'bg-fuchsia-500/20 text-fuchsia-200 ring-1 ring-fuchsia-400/30' : 'text-slate-200 hover:bg-white/10')}><Bold className="h-4 w-4" /></button>
            <button type="button" onClick={() => updateTextLayer(selectedText.id,{italic:!selectedText.italic})} aria-label="Italic" aria-pressed={selectedText.italic} title="Italic" className={'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition ' + (selectedText.italic ? 'bg-fuchsia-500/20 text-fuchsia-200 ring-1 ring-fuchsia-400/30' : 'text-slate-200 hover:bg-white/10')}><Italic className="h-4 w-4" /></button>
            <button type="button" onClick={() => updateTextLayer(selectedText.id,{underline:!selectedText.underline})} aria-label="Underline" aria-pressed={selectedText.underline} title="Underline" className={'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition ' + (selectedText.underline ? 'bg-fuchsia-500/20 text-fuchsia-200 ring-1 ring-fuchsia-400/30' : 'text-slate-200 hover:bg-white/10')}><Underline className="h-4 w-4" /></button>
            <button type="button" onClick={() => updateTextLayer(selectedText.id,{strikethrough:!selectedText.strikethrough})} aria-label="Strikethrough" aria-pressed={!!selectedText.strikethrough} title="Strikethrough" className={'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition ' + (selectedText.strikethrough ? 'bg-fuchsia-500/20 text-fuchsia-200 ring-1 ring-fuchsia-400/30' : 'text-slate-200 hover:bg-white/10')}><Strikethrough className="h-4 w-4" /></button>
            <button type="button" onClick={() => updateTextLayer(selectedText.id,{uppercase:!selectedText.uppercase})} aria-label="Uppercase" aria-pressed={!!selectedText.uppercase} title="Uppercase" className={'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition ' + (selectedText.uppercase ? 'bg-fuchsia-500/20 text-fuchsia-200 ring-1 ring-fuchsia-400/30' : 'text-slate-200 hover:bg-white/10')}><CaseUpper className="h-4 w-4" /></button>
            <span className="mx-1 h-6 w-px shrink-0 bg-white/10" />
            <button type="button" onClick={() => updateTextLayer(selectedText.id,{listStyle:selectedText.listStyle === 'bullet' ? 'none' : 'bullet'})} aria-label="Bullet list" aria-pressed={selectedText.listStyle === 'bullet'} title="Bullet list" className={'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition ' + (selectedText.listStyle === 'bullet' ? 'bg-fuchsia-500/20 text-fuchsia-200 ring-1 ring-fuchsia-400/30' : 'text-slate-200 hover:bg-white/10')}><List className="h-4 w-4" /></button>
            <button type="button" onClick={() => updateTextLayer(selectedText.id,{listStyle:selectedText.listStyle === 'number' ? 'none' : 'number'})} aria-label="Numbered list" aria-pressed={selectedText.listStyle === 'number'} title="Numbered list" className={'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition ' + (selectedText.listStyle === 'number' ? 'bg-fuchsia-500/20 text-fuchsia-200 ring-1 ring-fuchsia-400/30' : 'text-slate-200 hover:bg-white/10')}><ListOrdered className="h-4 w-4" /></button>
            </>}
          </div>

          <div className="flex min-h-0 flex-1 items-center justify-center overflow-visible p-7 sm:p-10">
            <div className="flex h-full w-full items-center justify-center overflow-visible rounded-xl border border-white/[0.07] bg-[#05060d] shadow-[0_20px_70px_rgba(0,0,0,0.42)]">
              <div ref={canvasRef} onPointerDown={event => {
                const target = event.target as HTMLElement
                if (target.closest('[data-main-scene-control]')) return
                if (!target.closest('[data-text-layer-id], [data-element-layer-id], [data-text-toolbar]')) {
                  setSelectedTextId(null)
                  setEditingTextId(null)
                  if (activeTimelineClip && !activeTimelineClip.isBlankScene) {
                    setSelectedId(activeTimelineClip.id)
                    setSelectedElementId(null)
                    setSelectedElementAnimationTrackId(null)
                  } else {
                    setSelectedId(null)
                  }
                }
              }} onPointerMove={moveMainSceneHandleDrag} onPointerUp={finishMainSceneHandleDrag} onPointerCancel={finishMainSceneHandleDrag} className={'relative flex max-h-full max-w-full items-center justify-center overflow-visible rounded-md bg-black ring-1 ring-violet-400/20 ' + (aspect === '9:16' ? 'h-full aspect-[9/16]' : aspect === '16:9' ? 'w-full max-w-5xl aspect-video' : 'h-full aspect-square')} style={{ maxHeight: 'min(72dvh, 720px)' }}>
                <div className="absolute inset-0 z-0 overflow-hidden rounded-md bg-black">
                {clips.filter(clip => clip.kind === 'video').map(clip => {
                  const isActiveVideo = activeTimelineClip?.kind === 'video' && activeTimelineClip.id === clip.id
                  const shouldPreload = isActiveVideo || upcomingVideoClip?.id === clip.id
                  return <video key={clip.id} ref={getPreviewVideoRef(clip.id)} data-preview-clip-id={clip.id} src={clip.url} playsInline preload={shouldPreload ? 'auto' : 'metadata'} className="absolute inset-0 h-full w-full object-contain" style={{ display: isActiveVideo ? 'block' : 'none' }} />
                })}
                {activeTimelineClip?.kind === 'image' ? <img src={activeTimelineClip.url} alt={activeTimelineClip.name} className="absolute inset-0 h-full w-full object-contain" /> : !activeTimelineClip ? <div className="flex h-full w-full flex-col items-center justify-center gap-3 p-6 text-center"><Clapperboard className="h-10 w-10 text-violet-400/60" /><p className="text-sm font-semibold text-slate-300">{clips.length ? 'Timeline gap' : 'Your video canvas'}</p><p className="max-w-xs text-[10px] leading-4 text-slate-500">{clips.length ? 'No media clip is placed at this point in the timeline.' : 'Import a video or photo to start editing your project.'}</p>{!clips.length && <button type="button" onClick={() => videoInput.current?.click()} className="rounded-lg bg-gradient-to-r from-violet-600 to-fuchsia-600 px-4 py-2 text-[10px] font-bold"><Plus className="mr-1 inline h-3 w-3" /> Import video</button>}</div> : null}
                </div>
                {elements.filter(element => (playhead >= element.timelineStart && playhead < element.timelineStart + getElementTimelineDuration(element)) || (isElementAnimationPreviewing && selectedElementId === element.id)).map(element => {
                  const { left: cropLeft, right: cropRight, top: cropTop, bottom: cropBottom } = getElementCropInsets(element)
                  const cropWidth = 1 - cropLeft - cropRight
                  const cropHeight = 1 - cropTop - cropBottom
                  const selected = selectedElementId === element.id
                  const activeElementAnimation = getElementAnimationSettingsAtTime(element, isElementAnimationPreviewing && selectedElementId === element.id ? element.timelineStart + elementAnimationPreviewTime / 1000 : playhead)
                  const isWhipSlide = activeElementAnimation?.animationId === STUDIO_ELEMENT_WHIP.id
                  const isOldTv = activeElementAnimation?.animationId === STUDIO_ELEMENT_OLD_TV.id
                  const isPhonkImpact = activeElementAnimation?.animationId === STUDIO_ELEMENT_PHONK_IMPACT.id
                  const isRipple = false
                                    const elementLeft = element.x + element.width * cropLeft
                  const elementTop = element.y + element.height * cropTop
                  const elementWidth = element.width * cropWidth
                  const elementHeight = element.height * cropHeight
                  const elementClipPath = getCanvasBoundaryClipPath(elementLeft, elementTop, elementWidth, elementHeight, canvasRef.current?.clientWidth || 0, canvasRef.current?.clientHeight || 0, element.rotation || 0, element.skewX || 0, element.skewY || 0, isPhonkImpact)
                  const previewCanvasWidth = canvasRef.current?.clientWidth || 0
                  const previewScale = previewCanvasWidth / Math.max(1, exportWidth)
                  const exportElementWidth = elementWidth / 100 * exportWidth
                  const exportElementHeight = elementHeight / 100 * exportHeight
                  const cornerRadiusPreview = Math.min(Math.max(0, Number(element.cornerRadius) || 0), Math.min(exportElementWidth, exportElementHeight) / 2) * previewScale
                  const elementPreviewOnly = isElementAnimationPreviewing && selectedElementId === element.id
                  const elementTimelineTime = elementPreviewOnly ? element.timelineStart + elementAnimationPreviewTime / 1000 : playhead
                  const baseElementAnimationSample = getElementAnimationSample(element, elementTimelineTime, elementPreviewOnly)
                  const elementAnimationSample = element.kind === 'video' && (Number(element.cornerRadius) || 0) > 0 && baseElementAnimationSample?.pose.allowOverflow
                    ? { ...baseElementAnimationSample, pose: { ...baseElementAnimationSample.pose, allowOverflow: false } }
                    : baseElementAnimationSample
                  const elementWhipSample = isWhipSlide && (elementPreviewOnly || playing)
                    ? getElementWhipSample(element, elementTimelineTime, elementPreviewOnly)
                    : null
                  const showWhipSlideCanvas = isWhipSlide && shouldUseWhipSlideCanvas(elementWhipSample) && whipCanvasReadyIds.has(element.id)
                  const hideWhipSlideSource = isWhipSlide && playing && !elementPreviewOnly && !elementWhipSample?.visible
                  const elementOldTvSample = isOldTv && (elementPreviewOnly || playing) ? getElementOldTvSample(element, elementTimelineTime) : null
                  const showOldTvCanvas = isOldTv && shouldUseOldTvCanvas(elementOldTvSample) && oldTvCanvasReadyIds.has(element.id)
                  const elementRippleSample = isRipple && (elementPreviewOnly || playing) ? getElementRippleSample(element, elementTimelineTime, elementPreviewOnly) : null
                  const showRippleCanvas = isRipple && shouldUseRippleCanvas(elementRippleSample) && rippleCanvasReadyIds.has(element.id)
                   const showElementSource = !showWhipSlideCanvas && !hideWhipSlideSource && !showOldTvCanvas && !showRippleCanvas
                  const elementAnimationBlur = Math.max(0, elementAnimationSample?.pose.blur ?? 0) * exportElementHeight * previewScale
                  const elementAnimationFlash = Math.max(0, Math.min(0.55, elementAnimationSample?.pose.flash ?? 0))
                   const elementAnimationTransform = elementAnimationSample?.visible
                     ? 'translate3d(' + ((elementAnimationSample.pose.offsetX ?? 0) * exportElementWidth * previewScale) + 'px,' + (elementAnimationSample.pose.offsetY * exportElementHeight * previewScale) + 'px,0) rotate(' + (elementAnimationSample.pose.rotationDeg ?? 0) + 'deg) scale(' + elementAnimationSample.pose.scale + ')'
                     : undefined
                  const resizeHandle = 'absolute z-30 h-3 w-3 rounded-full border-2 border-white bg-sky-400 shadow-md touch-none'
                  const cropHandle = 'absolute z-20 rounded-full border border-white bg-fuchsia-500 shadow-lg touch-none'
                  return <div key={element.id} data-element-layer-id={element.id} onPointerDown={event => beginElementDrag(event, element, 'move')} onPointerMove={moveElementPointer} onPointerUp={endElementPointer} onPointerCancel={endElementPointer} onClick={event => { event.stopPropagation(); setSelectedElementId(element.id); setSelectedTextId(null); setSelectedId(null) }} className={'absolute z-10 cursor-move touch-none ' + (selected ? 'border border-sky-300 shadow-[0_0_0_1px_rgba(56,189,248,.35)]' : 'hover:outline hover:outline-1 hover:outline-white/40')} style={{ ...getElementAdjustmentFrame(element.adjustments), left: elementLeft + '%', top: elementTop + '%', width: elementWidth + '%', height: elementHeight + '%', transform: 'perspective(900px) rotate('+(element.rotation||0)+'deg) skew('+(element.skewX||0)+'deg,'+(element.skewY||0)+'deg)', transformOrigin: 'center center' }}>
                    {element.kind === 'image' ? <div className={'pointer-events-none absolute inset-0 ' + (isPhonkImpact ? 'overflow-visible' : 'overflow-hidden')} style={{ clipPath: elementClipPath }}><svg aria-hidden="true" className="absolute h-0 w-0 overflow-hidden"><defs><filter id={getElementDetailFilterId(element.id)} colorInterpolationFilters="sRGB" x="-10%" y="-10%" width="120%" height="120%">
                        {Math.abs(element.adjustments?.sharpness || 0) > 0 && (element.adjustments?.sharpness || 0) < 0 ? <feGaussianBlur in="SourceGraphic" stdDeviation={Math.abs(element.adjustments?.sharpness || 0) / 42} result="sharpResult" /> : <><feGaussianBlur in="SourceGraphic" stdDeviation="0.9" result="fineBlur" /><feComposite in="SourceGraphic" in2="fineBlur" operator="arithmetic" k2={1 + Math.max(0, element.adjustments?.sharpness || 0) / 100 * 2.2} k3={-Math.max(0, element.adjustments?.sharpness || 0) / 100 * 2.2} result="sharpResult" /></>}
                        {Math.abs(element.adjustments?.clarity || 0) > 0 && (element.adjustments?.clarity || 0) < 0 ? <feGaussianBlur in="sharpResult" stdDeviation={Math.abs(element.adjustments?.clarity || 0) / 35} result="detailResult" /> : <><feGaussianBlur in="sharpResult" stdDeviation="2.4" result="clarityBlur" /><feComposite in="sharpResult" in2="clarityBlur" operator="arithmetic" k2={1 + Math.max(0, element.adjustments?.clarity || 0) / 100 * 1.15} k3={-Math.max(0, element.adjustments?.clarity || 0) / 100 * 1.15} result="detailResult" /></>}
                        {(element.adjustments?.outline || 0)!==0 && <><feMorphology in="SourceAlpha" operator="dilate" radius={Math.max(1,Math.abs(element.adjustments?.outline||0)/12)} result="expandedAlpha" /><feComposite in="expandedAlpha" in2="SourceAlpha" operator="out" result="outlineMask" /><feFlood floodColor={(element.adjustments?.outline||0)>0?'#000000':'#ffffff'} result="outlineColor" /><feComposite in="outlineColor" in2="outlineMask" operator="in" result="outlinePaint" /></>}
                        {(element.adjustments?.frame || 0)>0 && <><feMorphology in="SourceAlpha" operator="erode" radius={Math.max(1,(element.adjustments?.frame||0)/12)} result="innerAlpha" /><feComposite in="SourceAlpha" in2="innerAlpha" operator="out" result="frameMask" /><feFlood floodColor="#ffffff" result="frameColor" /><feComposite in="frameColor" in2="frameMask" operator="in" result="framePaint" /></>}
                        <feMerge><feMergeNode in="detailResult" />{(element.adjustments?.outline||0)!==0 && <feMergeNode in="outlinePaint" />}{(element.adjustments?.frame||0)>0 && <feMergeNode in="framePaint" />}</feMerge></filter></defs></svg><div className={'absolute inset-0 ' + (isPhonkImpact ? 'overflow-visible' : 'overflow-hidden')} style={{ borderRadius: cornerRadiusPreview + 'px', opacity: Math.max(0, Math.min(100, Number(element.opacity ?? 100))) / 100 }}><div className="absolute inset-0" style={{ transform: elementAnimationTransform, opacity: elementAnimationSample?.pose.opacity ?? 1, clipPath: elementAnimationSample?.pose.reveal !== undefined ? 'inset(0 ' + (1 - elementAnimationSample.pose.reveal) * 100 + '% 0 0)' : elementAnimationSample?.pose.iris !== undefined ? 'circle(' + elementAnimationSample.pose.iris * 70.71 + '% at 50% 50%)' : elementAnimationSample?.pose.polygon ? 'polygon(' + elementAnimationSample.pose.polygon.map(([x, y]) => x * 100 + '% ' + y * 100 + '%').join(',') + ')' : undefined, transformOrigin: 'center center', willChange: elementAnimationSample ? 'transform' : 'auto' }}>{elementAnimationSample?.pose.canvasPreview && <TilePreview pose={elementAnimationSample.pose} />}<StudioRecoloredImage src={element.url} replacements={element.colorReplacements || []} alt={element.name} className="absolute max-w-none" style={{ left: (-cropLeft / cropWidth * 100) + '%', top: (-cropTop / cropHeight * 100) + '%', width: (100 / cropWidth) + '%', height: (100 / cropHeight) + '%', objectFit: 'contain', opacity: showElementSource ? 1 : 0, transform:'scale('+(element.flipX?-1:1)+','+(element.flipY?-1:1)+')', filter: getElementAdjustmentFilter(element.adjustments) + ' url(#' + getElementDetailFilterId(element.id) + ')' + (elementAnimationBlur > 0 ? ' blur(' + elementAnimationBlur + 'px)' : '') }} />{isPhonkImpact && elementAnimationFlash > 0 && <div aria-hidden="true" className="pointer-events-none absolute inset-0" style={{ background: 'radial-gradient(circle at 50% 50%, rgba(255,255,255,' + elementAnimationFlash + '), rgba(168,85,247,' + (elementAnimationFlash * 0.705882) + ') 24%, transparent 68%)', mixBlendMode: 'screen' }} />}{isWhipSlide && <canvas data-element-whip-canvas={element.id} aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full" style={{ display: showWhipSlideCanvas ? 'block' : 'none' }} />}{isOldTv && <canvas data-element-old-tv-canvas={element.id} aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full" style={{ display: showOldTvCanvas ? 'block' : 'none' }} />}{isRipple && <canvas data-element-ripple-canvas={element.id} aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full" style={{ display: showRippleCanvas ? 'block' : 'none' }} />}</div></div></div> : <div className={'pointer-events-none absolute inset-0 ' + (isPhonkImpact && !(element.kind === 'video' && (Number(element.cornerRadius) || 0) > 0) ? 'overflow-visible' : 'overflow-hidden')} style={{ clipPath: elementClipPath }}><div className={'absolute inset-0 ' + (isPhonkImpact && !(element.kind === 'video' && (Number(element.cornerRadius) || 0) > 0) ? 'overflow-visible' : 'overflow-hidden')} style={{ borderRadius: cornerRadiusPreview + 'px', opacity: Math.max(0, Math.min(100, Number(element.opacity ?? 100))) / 100 }}><div className="absolute inset-0" style={{ transform: elementAnimationTransform, opacity: elementAnimationSample?.pose.opacity ?? 1, clipPath: elementAnimationSample?.pose.reveal !== undefined ? 'inset(0 ' + (1 - elementAnimationSample.pose.reveal) * 100 + '% 0 0)' : elementAnimationSample?.pose.iris !== undefined ? 'circle(' + elementAnimationSample.pose.iris * 70.71 + '% at 50% 50%)' : elementAnimationSample?.pose.polygon ? 'polygon(' + elementAnimationSample.pose.polygon.map(([x, y]) => x * 100 + '% ' + y * 100 + '%').join(',') + ')' : undefined, transformOrigin: 'center center', willChange: elementAnimationSample ? 'transform' : 'auto' }}>{elementAnimationSample?.pose.canvasPreview && <TilePreview pose={elementAnimationSample.pose} />}{elementAnimationSample?.pose.overlay && <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-[1]" style={{ mixBlendMode: elementAnimationSample.pose.overlay.blend === 'screen' ? 'screen' : 'normal', background: (elementAnimationSample.pose.overlay.shape === 'radial' ? 'radial-gradient(circle farthest-corner at 50% 50%,' : 'linear-gradient(' + (elementAnimationSample.pose.overlay.shape === 'x' ? '90deg,' : '180deg,')) + elementAnimationSample.pose.overlay.stops.map(([at, color]) => color + ' ' + at * 100 + '%').join(',') + ')' }} />}<video crossOrigin="anonymous" onError={event => { const node = event.currentTarget; if (node.hasAttribute("crossorigin")) { node.removeAttribute("crossorigin"); node.load() } }} src={element.url} data-element-video-id={element.id} playsInline muted className="absolute max-w-none object-contain" style={{left:(-cropLeft/cropWidth*100)+'%',top:(-cropTop/cropHeight*100)+'%',width:(100/cropWidth)+'%',height:(100/cropHeight)+'%',filter:getElementAdjustmentFilter(element.adjustments)+(elementAnimationBlur>0?' blur('+elementAnimationBlur+'px)':''),opacity:showElementSource?1:0,transform:'scale('+(element.flipX?-1:1)+','+(element.flipY?-1:1)+')'}} />{element.color && <div aria-hidden="true" className="absolute inset-0 mix-blend-color" style={{ display:showElementSource?undefined:'none',backgroundColor: element.color, opacity: element.colorStrength ?? 0.72 }} />}{isPhonkImpact && elementAnimationFlash > 0 && <div aria-hidden="true" className="pointer-events-none absolute inset-0" style={{ background: 'radial-gradient(circle at 50% 50%, rgba(255,255,255,' + elementAnimationFlash + '), rgba(168,85,247,' + (elementAnimationFlash * 0.705882) + ') 24%, transparent 68%)', mixBlendMode: 'screen' }} />}{isWhipSlide && <canvas data-element-whip-canvas={element.id} aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full" style={{ display: showWhipSlideCanvas ? 'block' : 'none' }} />}{isOldTv && <canvas data-element-old-tv-canvas={element.id} aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full" style={{ display: showOldTvCanvas ? 'block' : 'none' }} />}{isRipple && <canvas data-element-ripple-canvas={element.id} aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full" style={{ display: showRippleCanvas ? 'block' : 'none' }} />}</div></div></div>}
                    {element.strokeStyle && element.strokeStyle !== 'none' && (element.strokeWeight ?? 0) > 0 && (() => {
                      const previewCanvasWidth = canvasRef.current?.clientWidth || 0
                      const previewCanvasHeight = canvasRef.current?.clientHeight || 0
                      const previewStrokeScale = previewCanvasWidth / Math.max(1, exportWidth)
                      const previewStrokeWidth = Math.max(0.5, element.strokeWeight! * previewStrokeScale)
                      const previewElementWidth = Math.max(1, elementWidth / 100 * previewCanvasWidth)
                      const previewElementHeight = Math.max(1, elementHeight / 100 * previewCanvasHeight)
                      const inset = previewStrokeWidth / 2
                      const dash = element.strokeStyle === 'dashed' ? previewStrokeWidth * 3 + ' ' + previewStrokeWidth * 2
                        : element.strokeStyle === 'long-dash' ? previewStrokeWidth * 5 + ' ' + previewStrokeWidth * 2.2
                        : element.strokeStyle === 'dotted' ? '0 ' + previewStrokeWidth * 2.5 : undefined
                      return <div className="pointer-events-none absolute inset-0 z-20 overflow-hidden" style={{ clipPath: elementClipPath, borderRadius: cornerRadiusPreview + 'px' }}>
                        <svg aria-hidden="true" viewBox={'0 0 ' + previewElementWidth + ' ' + previewElementHeight} preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible" style={{ opacity: (Math.max(0, Math.min(100, Number(element.opacity ?? 100))) / 100) * (elementAnimationSample?.pose.opacity ?? 1), transform: elementAnimationTransform, clipPath: elementAnimationSample?.pose.reveal !== undefined ? 'inset(0 ' + (1 - elementAnimationSample.pose.reveal) * 100 + '% 0 0)' : elementAnimationSample?.pose.iris !== undefined ? 'circle(' + elementAnimationSample.pose.iris * 70.71 + '% at 50% 50%)' : elementAnimationSample?.pose.polygon ? 'polygon(' + elementAnimationSample.pose.polygon.map(([x, y]) => x * 100 + '% ' + y * 100 + '%').join(',') + ')' : undefined, transformOrigin: 'center center' }}>
                          <rect x={inset} y={inset} width={Math.max(0, previewElementWidth - previewStrokeWidth)} height={Math.max(0, previewElementHeight - previewStrokeWidth)} rx={Math.max(0, cornerRadiusPreview - inset)} ry={Math.max(0, cornerRadiusPreview - inset)} fill="none" stroke={element.strokeColor || '#ffffff'} strokeWidth={previewStrokeWidth} strokeDasharray={dash} strokeLinecap={element.strokeStyle === 'dotted' ? 'round' : 'butt'} vectorEffect="non-scaling-stroke" />
                        </svg>
                      </div>
                    })()}
                    {selected && <>
                      <button type="button" aria-label="Resize element top left" title="Resize" onPointerDown={event => beginElementDrag(event, element, 'resize-nw')} onPointerMove={moveElementPointer} onPointerUp={endElementPointer} onPointerCancel={endElementPointer} className={resizeHandle + ' -left-1.5 -top-1.5 cursor-nwse-resize'} />
                      <button type="button" aria-label="Resize element top right" title="Resize" onPointerDown={event => beginElementDrag(event, element, 'resize-ne')} onPointerMove={moveElementPointer} onPointerUp={endElementPointer} onPointerCancel={endElementPointer} className={resizeHandle + ' -right-1.5 -top-1.5 cursor-nesw-resize'} />
                      <button type="button" aria-label="Resize element bottom left" title="Resize" onPointerDown={event => beginElementDrag(event, element, 'resize-sw')} onPointerMove={moveElementPointer} onPointerUp={endElementPointer} onPointerCancel={endElementPointer} className={resizeHandle + ' -bottom-1.5 -left-1.5 cursor-nesw-resize'} />
                      <button type="button" aria-label="Resize element bottom right" title="Resize" onPointerDown={event => beginElementDrag(event, element, 'resize')} onPointerMove={moveElementPointer} onPointerUp={endElementPointer} onPointerCancel={endElementPointer} className={resizeHandle + ' -bottom-1.5 -right-1.5 cursor-nwse-resize'} />
                      {<>
                        <button type="button" aria-label="Crop left" title="Drag to crop left edge without zooming" onPointerDown={event => beginElementDrag(event, element, 'crop-left')} onPointerMove={moveElementPointer} onPointerUp={endElementPointer} onPointerCancel={endElementPointer} className={cropHandle + ' -left-1.5 top-1/2 h-5 w-2.5 -translate-y-1/2 cursor-ew-resize'} />
                        <button type="button" aria-label="Crop right" title="Drag to crop right edge without zooming" onPointerDown={event => beginElementDrag(event, element, 'crop-right')} onPointerMove={moveElementPointer} onPointerUp={endElementPointer} onPointerCancel={endElementPointer} className={cropHandle + ' -right-1.5 top-1/2 h-5 w-2.5 -translate-y-1/2 cursor-ew-resize'} />
                        <button type="button" aria-label="Crop top" title="Drag to crop top edge without zooming" onPointerDown={event => beginElementDrag(event, element, 'crop-top')} onPointerMove={moveElementPointer} onPointerUp={endElementPointer} onPointerCancel={endElementPointer} className={cropHandle + ' -top-1.5 left-1/2 h-2.5 w-5 -translate-x-1/2 cursor-ns-resize'} />
                        <button type="button" aria-label="Crop bottom" title="Drag to crop bottom edge without zooming" onPointerDown={event => beginElementDrag(event, element, 'crop-bottom')} onPointerMove={moveElementPointer} onPointerUp={endElementPointer} onPointerCancel={endElementPointer} className={cropHandle + ' -bottom-1.5 left-1/2 h-2.5 w-5 -translate-x-1/2 cursor-ns-resize'} />
                      </>}
                    </>}
                  </div>
                })}
                 {(elementGuides.vertical !== null || elementGuides.horizontal !== null) && <div className="pointer-events-none absolute inset-0 z-40"><div className="absolute bg-fuchsia-400 shadow-[0_0_6px_rgba(232,121,249,.9)]" style={{ display: elementGuides.vertical === null ? 'none' : 'block', left: (elementGuides.vertical || 0) + '%', top: 0, bottom: 0, width: '1px' }} /><div className="absolute bg-fuchsia-400 shadow-[0_0_6px_rgba(232,121,249,.9)]" style={{ display: elementGuides.horizontal === null ? 'none' : 'block', top: (elementGuides.horizontal || 0) + '%', left: 0, right: 0, height: '1px' }} /></div>}
                 {audio && <audio ref={audioRef} src={audio.url} preload="metadata" />}
                {textLayers.filter(layer => (playhead >= layer.timelineStart && playhead < layer.timelineStart + layer.timelineDuration) || (isAnimationPreviewing && selectedTextId === layer.id)).map(layer => { const layerTimelineTime = isAnimationPreviewing && selectedTextId === layer.id ? animationPreviewStartSeconds + animationPreviewTime / 1000 : playhead; return <div key={layer.id} data-text-layer-id={layer.id} onPointerDown={event => { if (event.target === event.currentTarget) beginTextDrag(event,layer,'move') }} onPointerMove={moveTextPointer} onPointerUp={endTextPointer} onPointerCancel={endTextPointer} onClick={event => { event.stopPropagation(); setSelectedTextId(layer.id) }} className={'absolute z-20 min-h-[28px] box-border rounded-sm px-1 py-0.5 outline-none ' + (selectedTextId === layer.id ? 'border border-dashed border-fuchsia-400 shadow-[0_0_0_1px_rgba(217,70,239,.15)]' : 'border border-transparent hover:border-white/40')} style={{ left: layer.x + '%', top: layer.y + '%', width: layer.width + '%', overflow: 'visible', height: layer.height ? layer.height * (canvasRef.current?.clientHeight || exportHeight) / exportHeight + 'px' : undefined, color: layer.color, fontSize: (layer.fontSize * canvasScale) + 'px', fontFamily: layer.fontFamily && layer.fontFamily !== 'Default' ? '"' + layer.fontFamily + '", sans-serif' : 'Arial, Helvetica, sans-serif', fontWeight: layer.bold ? 700 : 400, fontStyle: layer.italic ? 'italic' : 'normal', textDecoration: 'none', textAlign: layer.align, lineHeight: 1.15, cursor: editingTextId === layer.id ? 'text' : 'move', overflowWrap: 'anywhere', transform: (() => { const sample = getLayerAnimationSample(layer, layerTimelineTime); return sample ? (sample.perspective > 0 ? 'perspective(' + sample.perspective + 'px) ' : '') + 'rotateX(' + sample.rotateX + 'deg) rotateY(' + sample.rotateY + 'deg) translate(' + (sample.translateX * canvasScale) + 'px, ' + (sample.translateY * canvasScale) + 'px) scale(' + sample.scaleX + ', ' + sample.scaleY + ') rotate(' + (layer.rotation + sample.rotate) + 'deg) skew(' + sample.skewX + 'deg, ' + sample.skewY + 'deg)' : 'rotate(' + layer.rotation + 'deg)' })(), filter: (() => { const sample = getLayerAnimationSample(layer, layerTimelineTime); return sample?.blur ? 'blur(' + (sample.blur * canvasScale) + 'px)' : undefined })(), transformOrigin: 'center center', transformStyle: 'preserve-3d', backfaceVisibility: 'hidden', opacity: (() => { const sample = getLayerAnimationSample(layer, layerTimelineTime); return sample ? sample.opacity : 1 })() }}>
                  <div dir="auto" contentEditable={editingTextId === layer.id} suppressContentEditableWarning onClick={event => { event.stopPropagation(); setSelectedTextId(layer.id); if (editingTextId !== layer.id) { const node = event.currentTarget; setEditingTextId(layer.id); window.requestAnimationFrame(() => { node.focus(); const selection = window.getSelection(); const range = document.createRange(); range.selectNodeContents(node); range.collapse(false); selection?.removeAllRanges(); selection?.addRange(range) }) } }} onInput={event => { textDrafts.current.set(layer.id, event.currentTarget.innerText.split(/\n/).map(line => layer.listStyle === 'bullet' ? line.replace(/^•\s?/, '') : layer.listStyle === 'number' ? line.replace(/^\d+\\.\s?/, '') : line).join('\n')) }} onBlur={event => { const value = textDrafts.current.get(layer.id); if (value !== undefined) { updateTextLayer(layer.id,{text:value}); textDrafts.current.delete(layer.id) } setEditingTextId(current => current === layer.id ? null : current) }} onKeyDown={event => { if (event.key === 'Escape') { event.currentTarget.blur() } }} className="inline-block min-h-[24px] w-full max-w-full select-text whitespace-pre-wrap break-words outline-none" style={{ userSelect:'text', WebkitUserSelect:'text', display:'block', position:'relative', width:'100%', maxWidth:'100%', caretColor: '#f0abfc', opacity: (layer.opacity ?? 100) / 100, color: layer.effect === 'Metallic' || layer.effect === 'Hologram' ? '#cbd5e1' : layer.effectColor || layer.color, textShadow: 'none' }}><span style={{ display:'inline-block', boxSizing:'border-box', maxWidth:'100%', minWidth: editingTextId === layer.id ? '1px' : undefined, minHeight: editingTextId === layer.id ? '1em' : undefined, whiteSpace:'pre-wrap', verticalAlign:'top', backgroundSize:'100% 100%', backgroundPosition:'center', color: layer.color, overflow:'visible', ...getTextEffectStyle(layer.effect, layer.effectIntensity ?? 60, layer.effectColor || '#a855f7', layer.effectSecondaryColor || '#22d3ee', layer.effectBlur ?? 8, layer.effectDistance ?? 4, layer.effectAngle ?? 45) }}>{editingTextId === layer.id ? getFormattedText(layer) : getAnimatedTextContent(layer, layerTimelineTime)}</span>{(layer.underline || layer.strikethrough) && <span aria-hidden="true" className="pointer-events-none absolute left-0 top-0 z-10 inline-block" style={{ whiteSpace:'pre-wrap', overflowWrap:'anywhere', lineHeight:1.15, fontFamily:'inherit', fontSize:'inherit', fontWeight:'inherit', fontStyle:'inherit', letterSpacing:'inherit', textAlign:'inherit', color:'transparent', WebkitTextFillColor:'transparent', textShadow:'none', userSelect:'none', WebkitUserSelect:'none', textDecorationLine: layer.underline && layer.strikethrough ? 'underline line-through' : layer.underline ? 'underline' : 'line-through', textDecorationColor: layer.effect === 'Metallic' || layer.effect === 'Hologram' ? '#cbd5e1' : layer.effectColor || layer.color, textDecorationThickness:'from-font', textDecorationSkipInk:'none', textUnderlineOffset:'0.12em' }}>{getFormattedText(layer)}</span>}</div>
                  {selectedTextId === layer.id && <>
                    <button type="button" aria-label="Move text" title="Drag to move" onPointerDown={event => beginTextDrag(event,layer,'move')} onPointerMove={moveTextPointer} onPointerUp={endTextPointer} onPointerCancel={endTextPointer} className="absolute -top-7 left-1/2 flex h-5 w-5 -translate-x-1/2 items-center justify-center rounded-full border border-white bg-slate-900 text-[11px] text-white shadow-md cursor-move touch-none">✥</button>
                    <button type="button" aria-label="Rotate text" title="Drag to rotate" onPointerDown={event => beginTextDrag(event,layer,'rotate')} onPointerMove={moveTextPointer} onPointerUp={endTextPointer} onPointerCancel={endTextPointer} className="absolute -bottom-7 left-1/2 flex h-5 w-5 -translate-x-1/2 items-center justify-center rounded-full border border-white bg-slate-900 text-[12px] text-white shadow-md cursor-grab touch-none">↻</button>
                    <button type="button" aria-label="Resize text" title="Drag to resize" onPointerDown={event => beginTextDrag(event,layer,'resize')} onPointerMove={moveTextPointer} onPointerUp={endTextPointer} onPointerCancel={endTextPointer} className="absolute -bottom-2 -right-2 h-4 w-4 rounded-full border-2 border-white bg-fuchsia-500 shadow-md cursor-nwse-resize touch-none" />
                  </>}
                </div>})}
                {selectedMainScene && <div data-main-scene-control className="pointer-events-none absolute inset-0 z-40">
                  <div className="absolute inset-0 border-2 border-sky-300 shadow-[0_0_0_1px_rgba(56,189,248,.35)]" />
                  <button type="button" aria-label="Resize main scene top left" title="Drag to resize main scene" onPointerDown={event => beginMainSceneHandleDrag(event, selectedMainScene, 'resize-nw')} className="pointer-events-auto absolute -left-1.5 -top-1.5 z-30 h-3 w-3 touch-none cursor-nwse-resize rounded-full border-2 border-white bg-sky-400 shadow-md" />
                  <button type="button" aria-label="Resize main scene top right" title="Drag to resize main scene" onPointerDown={event => beginMainSceneHandleDrag(event, selectedMainScene, 'resize-ne')} className="pointer-events-auto absolute -right-1.5 -top-1.5 z-30 h-3 w-3 touch-none cursor-nesw-resize rounded-full border-2 border-white bg-sky-400 shadow-md" />
                  <button type="button" aria-label="Resize main scene bottom left" title="Drag to resize main scene" onPointerDown={event => beginMainSceneHandleDrag(event, selectedMainScene, 'resize-sw')} className="pointer-events-auto absolute -bottom-1.5 -left-1.5 z-30 h-3 w-3 touch-none cursor-nesw-resize rounded-full border-2 border-white bg-sky-400 shadow-md" />
                  <button type="button" aria-label="Resize main scene bottom right" title="Drag to resize main scene" onPointerDown={event => beginMainSceneHandleDrag(event, selectedMainScene, 'resize')} className="pointer-events-auto absolute -bottom-1.5 -right-1.5 z-30 h-3 w-3 touch-none cursor-nwse-resize rounded-full border-2 border-white bg-sky-400 shadow-md" />
                  <button type="button" aria-label="Crop main scene left" title="Drag to crop main scene left edge" onPointerDown={event => beginMainSceneHandleDrag(event, selectedMainScene, 'crop-left')} className="pointer-events-auto absolute -left-1.5 top-1/2 z-30 h-5 w-2.5 -translate-y-1/2 touch-none cursor-ew-resize rounded-full border border-white bg-fuchsia-500 shadow-lg" />
                  <button type="button" aria-label="Crop main scene right" title="Drag to crop main scene right edge" onPointerDown={event => beginMainSceneHandleDrag(event, selectedMainScene, 'crop-right')} className="pointer-events-auto absolute -right-1.5 top-1/2 z-30 h-5 w-2.5 -translate-y-1/2 touch-none cursor-ew-resize rounded-full border border-white bg-fuchsia-500 shadow-lg" />
                  <button type="button" aria-label="Crop main scene top" title="Drag to crop main scene top edge" onPointerDown={event => beginMainSceneHandleDrag(event, selectedMainScene, 'crop-top')} className="pointer-events-auto absolute -top-1.5 left-1/2 z-30 h-2.5 w-5 -translate-x-1/2 touch-none cursor-ns-resize rounded-full border border-white bg-fuchsia-500 shadow-lg" />
                  <button type="button" aria-label="Crop main scene bottom" title="Drag to crop main scene bottom edge" onPointerDown={event => beginMainSceneHandleDrag(event, selectedMainScene, 'crop-bottom')} className="pointer-events-auto absolute -bottom-1.5 left-1/2 z-30 h-2.5 w-5 -translate-x-1/2 touch-none cursor-ns-resize rounded-full border border-white bg-fuchsia-500 shadow-lg" />
                </div>}
                <div className="absolute bottom-2 left-2 rounded-md bg-black/60 px-2 py-1 text-[9px] tabular-nums text-white">{formatTime(playhead)} / {formatTime(projectEnd)}</div>
              </div>
            </div>
          </div>

          <div className="relative flex h-[42px] min-h-[42px] shrink-0 items-center justify-between border-t border-white/[0.07] bg-[#0c0f1c]/90 px-3 sm:px-5">
             <div className="flex items-center gap-2 text-[9px] text-slate-400"><Volume2 className="h-3.5 w-3.5" /><span className="hidden sm:inline">Preview volume</span><input aria-label="Preview volume" type="range" min="0" max="100" value={volume} onChange={event => setVolume(Number(event.target.value))} className="w-16 accent-fuchsia-500 sm:w-24" /><button type="button" onClick={() => setMuted(value => !value)} aria-label={muted ? 'Unmute preview' : 'Mute preview'} className="rounded p-1 text-slate-400 hover:bg-white/10">{muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}</button></div>
             <button type="button" onClick={() => void togglePlayback()} disabled={!clips.length} aria-label={playing ? 'Pause preview' : 'Play preview'} className="absolute left-1/2 flex h-8 w-8 -translate-x-1/2 items-center justify-center rounded-full bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white shadow-md shadow-violet-950/40 transition hover:brightness-110 disabled:opacity-30">{playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="ml-0.5 h-3.5 w-3.5" />}</button>
             <div className="flex items-center gap-3 text-[9px] tabular-nums text-slate-500"><span>{clips.length} clips</span><span>{formatTime(totalDuration)}</span></div>
           </div>

          <section className="z-10 max-h-[42dvh] shrink-0 overflow-hidden border-t border-white/[0.09] bg-[#0b0e1a] px-2 pb-[calc(8px+env(safe-area-inset-bottom))] pt-2 sm:px-4">
            <div className="mb-2 flex items-center justify-between gap-2"><div className="flex items-center gap-2"><AudioLines className="h-3.5 w-3.5 text-fuchsia-300" /><h2 className="text-[10px] font-bold text-slate-200">Timeline</h2><span className="hidden text-[9px] text-slate-600 sm:inline">Full-length editing range · drag strips to move, drag edges to trim</span></div><div className="flex items-center gap-3"><span className="text-[9px] tabular-nums text-slate-500">{formatTime(playhead)} / {formatTime(projectEnd)}</span></div></div>
            <div ref={timelineViewportRef} className="max-h-[calc(42dvh-58px)] w-full min-w-0 overflow-auto overscroll-contain rounded-md">
              <div className="relative" style={{ width: timelineWidth }}>
                <div className="flex h-6 min-w-full items-end border-b border-white/10">
                  <div className="relative h-full w-full cursor-crosshair" onPointerDown={seekTimeline}>
                    {Array.from({ length: Math.floor(timelineSeconds / 5) + 1 }, (_, index) => <div key={index} className="pointer-events-none absolute bottom-0 h-3 border-l border-white/20 pl-1 text-[8px] tabular-nums text-slate-500" style={{ left: index * 5 * timelinePixelsPerSecond }}>{formatTime(index * 5)}</div>)}
                  </div>
                </div>
                {([
                  ...(textLayers.length
                    ? textLayers.map(textLayer => ({ key: 'text-' + textLayer.id, kind: 'text' as const, textLayer }))
                    : [{ key: 'text-empty', kind: 'text' as const }]),
                  ...(elements.length
                    ? elements.map(element => ({ key: 'element-' + element.id, kind: 'element' as const, element }))
                    : [{ key: 'element-empty', kind: 'element' as const }]),
                  ...([...clips].sort((a, b) => a.timelineStart - b.timelineStart).length
                    ? [...clips].sort((a, b) => a.timelineStart - b.timelineStart).map(clip => ({ key: 'media-' + clip.id, kind: 'media' as const, clip }))
                    : [{ key: 'media-empty', kind: 'media' as const }]),
                  ...(audio
                    ? [{ key: 'audio-' + audio.id, kind: 'audio' as const, audio }]
                    : [{ key: 'audio-empty', kind: 'audio' as const }]),
                ] as TimelineTrack[]).map(track => {
                  const rowHeight = track.kind === 'element' ? 42 : track.kind === 'media' ? 46 : 36
                  return <div
                    key={track.key}
                    data-element-track-row={track.kind === 'element' ? 'true' : undefined}
                    data-media-track-row={track.kind === 'media' ? 'true' : undefined}
                    className={'relative w-full border-b border-white/[0.08] ' + (track.kind === 'text' ? 'bg-[#111426]' : track.kind === 'element' ? 'bg-[#101526]' : track.kind === 'media' ? 'bg-[#121625]' : 'bg-[#0f1720]')}
                  >
                    <div
                      data-timeline-content="true"
                      className="relative min-h-[36px] w-full cursor-crosshair"
                      style={{ width: timelineWidth, minHeight: rowHeight }}
                      onPointerDown={seekTimeline}
                    >
                      {track.textLayer && (() => {
                        const layer = track.textLayer
                        return <div
                          key={layer.id}
                          onPointerDown={event => beginTimelineDrag(event, 'text', layer.id, 'move')}
                          onPointerMove={moveTimelineDrag}
                          onPointerUp={endTimelineDrag}
                          onPointerCancel={endTimelineDrag}
                          onClick={() => { setSelectedTextId(layer.id); setActivePanel('text') }}
                          title={layer.text + (layer.animation?.animationId ? ' · ' + (STUDIO_TEXT_ANIMATION_BY_ID.get(layer.animation.animationId)?.name || 'Animation') : '')}
                          data-animation-id={layer.animation?.animationId || undefined}
                          className={'absolute left-0 top-1/2 flex h-[24px] min-w-[12px] -translate-y-1/2 items-center overflow-visible rounded bg-gradient-to-r from-violet-600 to-fuchsia-600 text-[8px] font-semibold text-white shadow-sm cursor-grab touch-none ' + (selectedTextId === layer.id ? 'ring-1 ring-fuchsia-200' : '')}
                          style={{ left: layer.timelineStart * timelinePixelsPerSecond, width: Math.max(12, layer.timelineDuration * timelinePixelsPerSecond) }}
                        >
                          <span onPointerDown={event => beginTimelineDrag(event, 'text', layer.id, 'left')} onPointerMove={moveTimelineDrag} onPointerUp={endTimelineDrag} onPointerCancel={endTimelineDrag} className="absolute -left-0.5 top-0 z-10 h-full w-2 cursor-ew-resize rounded-l bg-white/30" />
                          <span className="min-w-0 flex-1 truncate px-2 text-left">{layer.text || 'Untitled text'}</span>
                          {layer.animation?.animationId && <span aria-hidden="true" className="mr-1 h-1.5 w-1.5 shrink-0 rounded-full bg-white/80 shadow-[0_0_5px_rgba(255,255,255,.65)]" title={STUDIO_TEXT_ANIMATION_BY_ID.get(layer.animation.animationId)?.name || 'Text animation'} />}
                          <span onPointerDown={event => beginTimelineDrag(event, 'text', layer.id, 'right')} onPointerMove={moveTimelineDrag} onPointerUp={endTimelineDrag} onPointerCancel={endTimelineDrag} className="absolute -right-0.5 top-0 z-10 h-full w-2 cursor-ew-resize rounded-r bg-white/30" />
                        </div>
                      })()}
                      {track.kind === 'element' && <div data-element-dropzone="true" className="absolute inset-0 z-0 rounded" />}
                      {track.element && <ElementAnimationTimelineEditor
                        elementId={track.element.id}
                        elementName={track.element.name}
                        elementUrl={track.element.url}
                        elementKind={track.element.kind}
                        trimStart={track.element.trimStart}
                        trimEnd={track.element.trimEnd}
                        tracks={[]}
                        elementDurationSeconds={getElementTimelineDuration(track.element)}
                        baseStartSeconds={track.element.timelineStart}
                        pixelsPerSecond={timelinePixelsPerSecond}
                        width={timelineWidth}
                        selectedElement={selectedElementId === track.element.id}
                        selectedTrackId={selectedElementAnimationTrackId}
                        onSelectElement={() => { setSelectedElementId(track.element!.id); setSelectedTextId(null); setSelectedId(null) }}
                        onElementPointerDown={(event, mode) => beginTimelineDrag(event, 'element', track.element!.id, mode === 'move' ? 'move' : mode)}
                        onElementPointerMove={moveTimelineDrag}
                        onElementPointerUp={endTimelineDrag}
                        onSelectTrack={id => { setSelectedElementId(track.element!.id); setSelectedElementAnimationTrackId(id) }}
                        onUpdateTrack={(id, patch) => updateElementAnimationTrack(track.element!.id, id, patch)}
                        onDeleteTrack={id => deleteElementAnimationTrack(track.element!.id, id)}
                        onDuplicateTrack={id => duplicateElementAnimationTrack(track.element!.id, id)}
                      />}
                      {track.clip && (() => {
                        const clip = track.clip
                        return <div
                          key={clip.id}
                          onPointerDown={event => beginTimelineDrag(event, 'clip', clip.id, 'move')}
                          onPointerMove={moveTimelineDrag}
                          onPointerUp={endTimelineDrag}
                          onPointerCancel={endTimelineDrag}
                          onClick={() => { setSelectedId(clip.id); setSelectedElementId(null); setSelectedElementAnimationTrackId(null); setSelectedTextId(null); setEditingTextId(null) }}
                          title={(clip.kind === 'image' ? 'Photo · ' : 'Video · ') + clip.name}
                          className={'absolute left-0 top-1/2 flex h-[36px] min-w-[14px] -translate-y-1/2 items-center overflow-hidden rounded text-[8px] font-semibold cursor-grab touch-none ' + (clip.kind === 'image' ? 'bg-sky-500/35 text-sky-100' : 'bg-violet-500/40 text-violet-100') + (selected?.id === clip.id ? ' ring-1 ring-white/70' : '')}
                          style={{ left: clip.timelineStart * timelinePixelsPerSecond, width: Math.max(14, (clip.trimEnd - clip.trimStart) * timelinePixelsPerSecond) }}
                        >
                          <span className="pointer-events-none absolute inset-0"><StudioTimelineThumbnail src={clip.url} kind={clip.kind} trimStart={clip.trimStart} trimEnd={clip.trimEnd} count={10} /></span>
                          <span className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#160d32]/65 via-[#160d32]/35 to-[#160d32]/55" />
                          <span className="pointer-events-none relative z-[1] min-w-0 flex-1 truncate px-2 drop-shadow">{clip.isBlankScene ? 'Blank canvas' : (clip.kind === 'image' ? 'Photo' : 'Video') + ' · ' + clip.name}</span>
                          <span onPointerDown={event => beginTimelineDrag(event, 'clip', clip.id, 'left')} onPointerMove={moveTimelineDrag} onPointerUp={endTimelineDrag} onPointerCancel={endTimelineDrag} className="absolute -left-0.5 top-0 z-10 h-full w-2 cursor-ew-resize rounded-l bg-white/35" />
                          <span onPointerDown={event => beginTimelineDrag(event, 'clip', clip.id, 'right')} onPointerMove={moveTimelineDrag} onPointerUp={endTimelineDrag} onPointerCancel={endTimelineDrag} className="absolute -right-0.5 top-0 z-10 h-full w-2 cursor-ew-resize rounded-r bg-white/35" />
                        </div>
                      })()}
                      {track.audio && (() => {
                        const audioTrack = track.audio
                        return <div
                          onPointerDown={event => beginTimelineDrag(event, 'audio', audioTrack.id, 'move')}
                          onPointerMove={moveTimelineDrag}
                          onPointerUp={endTimelineDrag}
                          onPointerCancel={endTimelineDrag}
                          title={audioTrack.name}
                          className="absolute left-0 top-1/2 flex h-[24px] min-w-[14px] -translate-y-1/2 items-center overflow-visible rounded bg-emerald-500/30 text-[8px] font-semibold text-emerald-100 cursor-grab touch-none"
                          style={{ left: audioTrack.timelineStart * timelinePixelsPerSecond, width: Math.max(14, (audioTrack.trimEnd - audioTrack.trimStart) * timelinePixelsPerSecond) }}
                        >
                          <span onPointerDown={event => beginTimelineDrag(event, 'audio', audioTrack.id, 'left')} onPointerMove={moveTimelineDrag} onPointerUp={endTimelineDrag} onPointerCancel={endTimelineDrag} className="absolute -left-0.5 top-0 z-10 h-full w-2 cursor-ew-resize rounded-l bg-white/35" />
                          <span className="min-w-0 flex-1 truncate px-2">{audioTrack.name}</span>
                          <span onPointerDown={event => beginTimelineDrag(event, 'audio', audioTrack.id, 'right')} onPointerMove={moveTimelineDrag} onPointerUp={endTimelineDrag} onPointerCancel={endTimelineDrag} className="absolute -right-0.5 top-0 z-10 h-full w-2 cursor-ew-resize rounded-r bg-white/35" />
                        </div>
                      })()}
                    </div>
                  </div>
                })}
                <div className="pointer-events-none absolute bottom-0 top-6 z-30 border-l-2 border-rose-400 shadow-[0_0_8px_rgba(251,113,133,.65)]" style={{ left: playhead * timelinePixelsPerSecond }}>
                  <div className="-ml-[5px] -mt-1 h-2.5 w-2.5 rounded-full bg-rose-400 shadow" />
                </div>
              </div>
            </div>
          </section>
        </section>

      </div>

      {activePanel === 'animation' && <div className="fixed inset-x-3 bottom-[calc(12px+env(safe-area-inset-bottom))] top-[calc(58px+env(safe-area-inset-top))] z-[90] flex flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#0d1020] shadow-2xl lg:hidden"><div className="flex h-11 shrink-0 items-center justify-between border-b border-white/[0.07] px-3"><span className="text-[11px] font-bold text-white">Text animations</span><button type="button" onClick={() => setActivePanel('text')} aria-label="Close animation panel" className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10"><X className="h-4 w-4" /></button></div><StudioAnimationPanel search={animationSearch} onSearchChange={setAnimationSearch} selectedText={selectedText} animationSettings={selectedText?.animation || {}} animationMode={selectedAnimation?.mode || 'entrance'} onUpdateAnimationSettings={updateSelectedAnimationSettings} selectedAnimationId={selectedAnimationId} onSelectAnimation={(id) => { applyTextAnimation(id); setActivePanel('text') }} /></div>}

      <input ref={videoInput} type="file" accept="video/*" multiple className="hidden" onChange={event => { void addMedia(event.target.files,'video'); event.currentTarget.value = '' }} />
      <input ref={imageInput} type="file" accept="image/jpeg,image/png,image/webp,image/avif,image/gif" multiple className="hidden" onChange={event => { void addMedia(event.target.files,'image'); event.currentTarget.value = '' }} />
      <input ref={audioInput} type="file" accept="audio/*" className="hidden" onChange={event => { void addAudio(event.target.files?.[0]); event.currentTarget.value = '' }} />
      <input ref={replaceInput} type="file" accept="image/jpeg,image/png,image/webp,image/avif,image/gif,video/*" className="hidden" onChange={event => { void replaceSelectedElement(event.target.files?.[0]); event.currentTarget.value = '' }} />

      {exporting && <div className="fixed bottom-[calc(0.75rem+env(safe-area-inset-bottom))] left-1/2 z-[100] w-[min(92vw,520px)] -translate-x-1/2 rounded-xl border border-violet-300/20 bg-[#171b2d] p-3 shadow-2xl"><div className="mb-2 flex justify-between text-[10px] text-slate-300"><span>Rendering your video</span><span>{exportProgress}%</span></div><div className="h-1.5 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-gradient-to-r from-violet-500 to-pink-500 transition-[width]" style={{ width: exportProgress + '%' }} /></div><p className="mt-2 text-[9px] text-slate-500">Keep this tab open until the export finishes.</p></div>}
      {error && <div className="fixed bottom-[calc(1rem+env(safe-area-inset-bottom))] left-1/2 z-[100] w-[min(92vw,520px)] -translate-x-1/2 rounded-xl border border-red-400/20 bg-[#171b2d] px-4 py-3 text-xs shadow-2xl" role="alert"><div className="flex items-start gap-2"><span className="text-red-300">{error}</span><button type="button" onClick={() => setError('')} className="ml-auto text-slate-400" aria-label="Dismiss error"><X className="h-4 w-4" /></button></div></div>}
    </main>
  )
}

function DownloadIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true" className="h-3.5 w-3.5 fill-none stroke-current stroke-[2]"><path d="M12 3v12m0 0 4-4m-4 4-4-4M4 17v3h16v-3" strokeLinecap="round" strokeLinejoin="round" /></svg>
}
