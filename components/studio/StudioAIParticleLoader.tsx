'use client'

import { useState } from 'react'

const STUDIO_AI_LOADING_VIDEO_SRC = '/studio/ai-loading/aperonix-ai-loading.webm'

type StudioAIParticleLoaderProps = {
  message: string
  detail?: string
}

/**
 * One shared AI-processing overlay for every Studio AI tool.
 * The transparent Aperonix WebM is intentionally supplied by the project owner
 * later at STUDIO_AI_LOADING_VIDEO_SRC; until then the familiar logo fallback
 * keeps the loader graceful instead of showing a broken video element.
 */
export function StudioAIParticleLoader({ message, detail }: StudioAIParticleLoaderProps) {
  const [videoUnavailable, setVideoUnavailable] = useState(false)

  return (
    <div
      className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-[#080b16]/70 px-3 text-center backdrop-blur-[2px]"
      role="status"
      aria-live="polite"
      aria-label={message}
    >
      <div className="flex h-28 w-28 shrink-0 items-center justify-center">
        {videoUnavailable ? (
          <div className="relative flex h-24 w-24 items-center justify-center">
            <span className="absolute inset-1 animate-spin rounded-full border-2 border-fuchsia-300/20 border-t-fuchsia-300 border-r-violet-300/80" />
            <span className="absolute inset-4 rounded-full border border-violet-300/30 shadow-[0_0_22px_rgba(168,85,247,.22)]" />
            <img src="/images/aperonix-logo.png" alt="" aria-hidden="true" className="h-12 w-12 object-contain" />
          </div>
        ) : (
          <video
            src={STUDIO_AI_LOADING_VIDEO_SRC}
            autoPlay
            loop
            muted
            playsInline
            preload="auto"
            onError={() => setVideoUnavailable(true)}
            aria-hidden="true"
            className="h-full w-full bg-transparent object-contain"
          />
        )}
      </div>
      <span className="max-w-[220px] text-[10px] font-semibold leading-4 text-white">{message}</span>
      {detail && <span className="max-w-[230px] text-[8px] leading-4 text-slate-300/80">{detail}</span>}
    </div>
  )
}

export const STUDIO_AI_LOADING_VIDEO_PATH = STUDIO_AI_LOADING_VIDEO_SRC
