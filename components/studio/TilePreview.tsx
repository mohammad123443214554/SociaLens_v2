'use client'
import { useLayoutEffect, useRef } from 'react'
import { drawAnimatedElement, type Pose } from '@/lib/studio/zoom-swing-animation'

/** Preview of tile effects, drawn by the same function the export uses. */
export function TilePreview({ pose }: { pose: Pose }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useLayoutEffect(() => {
    const canvas = ref.current
    const source = canvas?.parentElement?.querySelector<HTMLImageElement | HTMLVideoElement | HTMLCanvasElement>('img, video, canvas:not([data-tiles])')
    const ctx = canvas?.getContext('2d')
    if (!canvas || !source || !ctx) return
    const sourceWidth = source instanceof HTMLImageElement ? source.naturalWidth : source instanceof HTMLVideoElement ? source.videoWidth : source.width
    const sourceHeight = source instanceof HTMLImageElement ? source.naturalHeight : source instanceof HTMLVideoElement ? source.videoHeight : source.height
    const width = canvas.clientWidth
    const height = canvas.clientHeight
    if (!sourceWidth || !sourceHeight || !width || !height) return
    canvas.width = width
    canvas.height = height
    canvas.style.filter = getComputedStyle(source).filter
    drawAnimatedElement({ ctx, source, sourceWidth, sourceHeight, element: { x: 0, y: 0, width, height }, canvas: { width, height }, sample: { visible: true, phase: 'entrance', pose, blurPoses: [pose] } })
    source.style.visibility = 'hidden'
    return () => { source.style.visibility = '' }
  })
  return <canvas ref={ref} data-tiles aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full" />
}
