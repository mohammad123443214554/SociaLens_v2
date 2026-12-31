'use client'

import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { MoreHorizontal, Copy, Trash2 } from 'lucide-react'
import { StudioTimelineThumbnail } from './StudioTimelineThumbnail'
import { ElementAnimationGlyph } from './ElementAnimationGlyph'

export type ElementAnimationTrack = {
  id: string
  animationId: string
  startSeconds: number
  durationSeconds: number
  cycleDurationMs: number
  intensity?: number
  bpm?: number
}

type TrackPatch = Partial<Pick<ElementAnimationTrack, 'startSeconds' | 'durationSeconds' | 'cycleDurationMs' | 'intensity' | 'bpm'>>

type Props = {
  elementId: string
  elementName: string
  elementUrl: string
  elementKind: 'image' | 'video'
  trimStart: number
  trimEnd: number
  tracks: ElementAnimationTrack[]
  elementDurationSeconds: number
  baseStartSeconds: number
  pixelsPerSecond: number
  width: number | string
  selectedElement?: boolean
  selectedTrackId?: string | null
  mini?: boolean
  onSelectElement: () => void
  onElementPointerDown?: (event: ReactPointerEvent<HTMLElement>, mode: 'move' | 'left' | 'right') => void
  onElementPointerMove?: (event: ReactPointerEvent<HTMLElement>) => void
  onElementPointerUp?: (event: ReactPointerEvent<HTMLElement>) => void
  onSelectTrack: (id: string) => void
  onUpdateTrack: (id: string, patch: TrackPatch) => void
  onDeleteTrack: (id: string) => void
  onDuplicateTrack: (id: string) => void
}

/** Editable element strip plus the child animation strips aligned to project time. */
export function ElementAnimationTimelineEditor({
  elementId, elementName, elementUrl, elementKind, trimStart, trimEnd, tracks, elementDurationSeconds,
  baseStartSeconds, pixelsPerSecond, width, selectedElement = false, selectedTrackId = null, mini = false,
  onSelectElement, onElementPointerDown, onElementPointerMove, onElementPointerUp, onSelectTrack, onUpdateTrack, onDeleteTrack, onDuplicateTrack,
}: Props) {
  const dragRef = useRef<{ id: string; pointerId: number; mode: 'move' | 'left' | 'right'; startX: number; startAt: number; duration: number } | null>(null)
  const [menuId, setMenuId] = useState<string | null>(null)
  const height = 29 + tracks.length * 22
  const safeDuration = Math.max(0.1, elementDurationSeconds)
  const baseWidth = Math.max(14, safeDuration * pixelsPerSecond)

  const beginTrackDrag = (event: ReactPointerEvent<HTMLElement>, track: ElementAnimationTrack, mode: 'move' | 'left' | 'right') => {
    event.preventDefault()
    event.stopPropagation()
    event.currentTarget.setPointerCapture(event.pointerId)
    dragRef.current = { id: track.id, pointerId: event.pointerId, mode, startX: event.clientX, startAt: track.startSeconds, duration: track.durationSeconds }
    onSelectTrack(track.id)
  }
  const moveTrackDrag = (event: ReactPointerEvent<HTMLElement>) => {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return
    event.preventDefault()
    event.stopPropagation()
    const delta = (event.clientX - drag.startX) / Math.max(1, pixelsPerSecond)
    if (drag.mode === 'move') {
      const startSeconds = Math.min(Math.max(0, safeDuration - drag.duration), Math.max(0, drag.startAt + delta))
      onUpdateTrack(drag.id, { startSeconds })
    } else if (drag.mode === 'left') {
      const end = drag.startAt + drag.duration
      const startSeconds = Math.min(end - 0.1, Math.max(0, drag.startAt + delta))
      onUpdateTrack(drag.id, { startSeconds, durationSeconds: Math.max(0.1, end - startSeconds) })
    } else {
      const durationSeconds = Math.min(safeDuration - drag.startAt, Math.max(0.1, drag.duration + delta))
      onUpdateTrack(drag.id, { durationSeconds })
    }
  }
  const endTrackDrag = (event: ReactPointerEvent<HTMLElement>) => {
    if (dragRef.current?.pointerId === event.pointerId) {
      event.preventDefault()
      event.stopPropagation()
      dragRef.current = null
    }
  }

  return (
    <div className="relative shrink-0" style={{ width, height }}>
      <div
        role="button"
        tabIndex={0}
        onPointerDown={event => onElementPointerDown?.(event, 'move')}
        onPointerMove={event => onElementPointerMove?.(event)}
        onPointerUp={event => onElementPointerUp?.(event)}
        onPointerCancel={event => onElementPointerUp?.(event)}
        onClick={onSelectElement}
        onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') onSelectElement() }}
        title={'Element · ' + elementName}
        className={'absolute top-[3px] flex h-[22px] min-w-[14px] items-center overflow-hidden rounded bg-sky-500/35 text-[8px] font-semibold text-sky-100 ' + (selectedElement ? 'ring-1 ring-sky-200' : '')}
        style={{ left: baseStartSeconds * pixelsPerSecond, width: baseWidth }}
      >
        <span className="pointer-events-none absolute inset-0"><StudioTimelineThumbnail src={elementUrl} kind={elementKind} trimStart={trimStart} trimEnd={trimEnd} count={8} /></span>
        <span className="pointer-events-none absolute inset-0 bg-gradient-to-r from-sky-950/65 via-sky-950/35 to-sky-950/65" />
        <span onPointerDown={event => { event.stopPropagation(); onElementPointerDown?.(event, 'left') }} onPointerMove={event => { event.stopPropagation(); onElementPointerMove?.(event) }} onPointerUp={event => { event.stopPropagation(); onElementPointerUp?.(event) }} onPointerCancel={event => { event.stopPropagation(); onElementPointerUp?.(event) }} className="absolute -left-0.5 top-0 z-20 h-full w-2 cursor-ew-resize rounded-l bg-white/45" />
        <span className="pointer-events-none relative z-[1] min-w-0 flex-1 truncate px-2 drop-shadow">{elementKind === 'image' ? 'Photo' : 'Video'} · {elementName}</span>
        <span onPointerDown={event => { event.stopPropagation(); onElementPointerDown?.(event, 'right') }} onPointerMove={event => { event.stopPropagation(); onElementPointerMove?.(event) }} onPointerUp={event => { event.stopPropagation(); onElementPointerUp?.(event) }} onPointerCancel={event => { event.stopPropagation(); onElementPointerUp?.(event) }} className="absolute -right-0.5 top-0 z-20 h-full w-2 cursor-ew-resize rounded-r bg-white/45" />
      </div>

      {tracks.map((track, index) => {
        const left = (baseStartSeconds + track.startSeconds) * pixelsPerSecond
        const trackWidth = Math.max(12, Math.min(safeDuration - track.startSeconds, track.durationSeconds) * pixelsPerSecond)
        const selected = selectedTrackId === track.id
        return (
          <div
            key={track.id}
            onPointerDown={event => beginTrackDrag(event, track, 'move')}
            onPointerMove={moveTrackDrag}
            onPointerUp={endTrackDrag}
            onPointerCancel={endTrackDrag}
            onClick={event => { event.stopPropagation(); onSelectTrack(track.id) }}
            title={track.animationId}
            className={'absolute flex h-[18px] min-w-[12px] items-center overflow-visible rounded bg-gradient-to-r from-violet-700 to-fuchsia-500 text-[8px] font-semibold text-white shadow-sm cursor-grab touch-none ' + (selected ? 'ring-1 ring-fuchsia-100' : 'ring-1 ring-fuchsia-300/20')}
            style={{ top: 28 + index * 22, left, width: trackWidth }}
          >
            <span className="pointer-events-none absolute inset-0 overflow-hidden rounded bg-white/[0.04]" />
            <span onPointerDown={event => beginTrackDrag(event, track, 'left')} onPointerMove={moveTrackDrag} onPointerUp={endTrackDrag} onPointerCancel={endTrackDrag} className="absolute -left-0.5 top-0 z-20 h-full w-2 cursor-ew-resize rounded-l bg-white/40" />
            <span className="relative z-10 ml-2 flex h-4 w-4 shrink-0 items-center justify-center rounded bg-black/15"><ElementAnimationGlyph animationId={track.animationId} className="h-4 w-4" /></span>
            <span className="relative z-10 min-w-0 flex-1 truncate px-1">{track.animationId.replaceAll('-', ' ')}</span>
            <span onPointerDown={event => beginTrackDrag(event, track, 'right')} onPointerMove={moveTrackDrag} onPointerUp={endTrackDrag} onPointerCancel={endTrackDrag} className="absolute -right-0.5 top-0 z-20 h-full w-2 cursor-ew-resize rounded-r bg-white/40" />
            <div
              className="absolute -right-1 top-[-17px] z-40"
              onPointerDownCapture={event => event.stopPropagation()}
              onPointerUpCapture={event => event.stopPropagation()}
              onClickCapture={event => event.stopPropagation()}
            >
              <button
                type="button"
                aria-label="Animation strip options"
                aria-expanded={menuId === track.id}
                title="Animation options"
                onPointerDown={event => event.stopPropagation()}
                onPointerUp={event => event.stopPropagation()}
                onClick={event => {
                  event.preventDefault()
                  event.stopPropagation()
                  setMenuId(current => current === track.id ? null : track.id)
                }}
                className="flex h-5 w-6 items-center justify-center rounded bg-[#17152a] text-fuchsia-100 shadow hover:bg-fuchsia-600 focus:outline-none focus:ring-1 focus:ring-fuchsia-300"
              >
                <MoreHorizontal className="h-3.5 w-3.5" />
              </button>
              {menuId === track.id && <div
                role="menu"
                aria-label="Animation strip actions"
                onPointerDownCapture={event => event.stopPropagation()}
                onPointerUpCapture={event => event.stopPropagation()}
                onClickCapture={event => event.stopPropagation()}
                className="absolute right-0 top-5 z-[100] w-32 overflow-hidden rounded-lg border border-white/15 bg-[#111629] p-1 shadow-2xl"
              >
                <button
                  type="button"
                  role="menuitem"
                  onPointerDown={event => event.stopPropagation()}
                  onPointerUp={event => event.stopPropagation()}
                  onClick={event => {
                    event.preventDefault()
                    event.stopPropagation()
                    onDuplicateTrack(track.id)
                    setMenuId(null)
                  }}
                  className="flex h-8 w-full items-center gap-2 rounded px-2 text-left text-[9px] text-slate-200 hover:bg-white/10 focus:bg-white/10 focus:outline-none"
                ><Copy className="h-3 w-3" />Duplicate</button>
                <button
                  type="button"
                  role="menuitem"
                  onPointerDown={event => event.stopPropagation()}
                  onPointerUp={event => event.stopPropagation()}
                  onClick={event => {
                    event.preventDefault()
                    event.stopPropagation()
                    onDeleteTrack(track.id)
                    setMenuId(null)
                  }}
                  className="flex h-8 w-full items-center gap-2 rounded px-2 text-left text-[9px] text-rose-300 hover:bg-rose-400/10 focus:bg-rose-400/10 focus:outline-none"
                ><Trash2 className="h-3 w-3" />Delete</button>
              </div>}
            </div>
          </div>
        )
      })}
      {mini && <div className="pointer-events-none absolute bottom-0 left-0 right-0 h-px bg-white/[0.06]" />}
    </div>
  )
}
