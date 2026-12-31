'use client'

type Props = { animationId: string; className?: string }

function iconVariant(id: string) {
  if (id === 'shake-zoom' || id.includes('zoom') || id.includes('scale') || id.includes('push')) return 'zoom'
  if (id === 'whip-slide' || id.includes('whip') || id.includes('slide') || id.includes('velocity')) return 'whip'
  if (id === 'old-tv' || id.includes('crt') || id.includes('film-gate')) return 'screen'
  if (id.includes('light') || id.includes('flash') || id.includes('burn') || id.includes('spotlight') || id.includes('prism')) return 'light'
  if (id.includes('glitch') || id.includes('pixel') || id.includes('signal') || id.includes('rgb') || id.includes('data')) return 'glitch'
  if (id.includes('ripple') || id.includes('warp') || id.includes('haze') || id.includes('refraction')) return 'ripple'
  if (id.includes('burst') || id.includes('shatter') || id.includes('particle') || id.includes('smoke')) return 'burst'
  if (id.includes('fade') || id.includes('reveal') || id.includes('iris') || id.includes('wipe') || id.includes('ink')) return 'reveal'
  if (id.includes('orbit') || id.includes('drift') || id.includes('parallax') || id.includes('camera')) return 'orbit'
  return 'motion'
}

/** Icon-only motion artwork used in every element-animation thumbnail. */
export function ElementAnimationGlyph({ animationId, className = 'h-12 w-full' }: Props) {
  const variant = iconVariant(animationId)
  return (
    <svg viewBox="0 0 76 66" aria-hidden="true" focusable="false" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      {variant === 'zoom' && <>
        <rect x="20" y="5" width="36" height="56" rx="5" className="fill-violet-500/10 stroke-violet-300" />
        <rect x="27" y="14" width="22" height="38" rx="3" className="fill-fuchsia-400/15 stroke-fuchsia-300" />
        <path d="M31 23h14M31 30h14M31 37h14" className="stroke-violet-100" opacity=".85" />
        <path d="m13 20 5-5m-5 5h7m43 26-5 5m5-5h-7" className="stroke-fuchsia-200" />
      </>}
      {variant === 'whip' && <>
        <path d="M8 20h27m-27 7h43M8 34h35M8 41h26" className="stroke-violet-300" opacity=".75" />
        <path d="m48 13 13 16-13 16m-5-16H18" className="stroke-fuchsia-200" strokeWidth="2.8" />
        <path d="M15 13h18M15 48h18" className="stroke-violet-200" opacity=".45" />
      </>}
      {variant === 'screen' && <>
        <rect x="10" y="8" width="56" height="43" rx="8" className="fill-violet-500/10 stroke-violet-300" />
        <rect x="17" y="14" width="42" height="30" rx="5" className="stroke-fuchsia-300" />
        <path d="M29 56h18m-9-5v5M22 28h32" className="stroke-violet-200" />
        <circle cx="54" cy="20" r="1.5" className="fill-fuchsia-200 stroke-none" />
      </>}
      {variant === 'light' && <>
        <path d="M38 5 43 25 64 31 43 37 38 59 32 37 11 31 32 25Z" className="fill-fuchsia-400/15 stroke-fuchsia-200" />
        <path d="m55 7 2 7 7 2-7 2-2 7-2-7-7-2 7-2Z" className="stroke-violet-200" />
        <path d="M8 49h16m28 0h16" className="stroke-violet-300" opacity=".7" />
      </>}
      {variant === 'glitch' && <>
        <path d="M13 15h22l-8 9h27M13 31h16l-7 9h40M13 49h18l-8 7h22" className="stroke-fuchsia-200" />
        <path d="M22 9v48M48 9v48" className="stroke-violet-300" opacity=".4" strokeDasharray="3 4" />
        <path d="m43 14 8 0m-20 34 8 0" className="stroke-cyan-200" strokeWidth="3" />
      </>}
      {variant === 'ripple' && <>
        <circle cx="38" cy="33" r="8" className="stroke-fuchsia-200" />
        <circle cx="38" cy="33" r="17" className="stroke-violet-300" opacity=".85" />
        <circle cx="38" cy="33" r="27" className="stroke-fuchsia-300" opacity=".55" />
        <path d="M38 3v8m0 44v8M8 33h8m44 0h8" className="stroke-violet-200" />
      </>}
      {variant === 'burst' && <>
        <circle cx="38" cy="33" r="7" className="fill-fuchsia-400/20 stroke-fuchsia-200" />
        {Array.from({ length: 12 }, (_, index) => {
          const angle = index * Math.PI / 6
          const x1 = 38 + Math.cos(angle) * 15
          const y1 = 33 + Math.sin(angle) * 15
          const x2 = 38 + Math.cos(angle) * 28
          const y2 = 33 + Math.sin(angle) * 28
          return <path key={index} d={'M' + x1 + ' ' + y1 + 'L' + x2 + ' ' + y2} className="stroke-violet-200" />
        })}
      </>}
      {variant === 'reveal' && <>
        <rect x="11" y="9" width="54" height="48" rx="7" className="stroke-violet-300" />
        <path d="M18 49 58 17M18 39 48 9M28 57 65 20" className="stroke-fuchsia-200" opacity=".8" />
        <path d="M11 33h54" className="stroke-violet-200" strokeDasharray="3 4" />
      </>}
      {variant === 'orbit' && <>
        <ellipse cx="38" cy="33" rx="28" ry="12" className="stroke-violet-300" />
        <ellipse cx="38" cy="33" rx="12" ry="28" className="stroke-fuchsia-300" transform="rotate(35 38 33)" />
        <circle cx="62" cy="27" r="4" className="fill-fuchsia-300 stroke-fuchsia-100" />
        <circle cx="38" cy="33" r="5" className="fill-violet-300/30 stroke-violet-100" />
      </>}
      {variant === 'motion' && <>
        <rect x="18" y="12" width="40" height="42" rx="7" className="stroke-violet-300" />
        <path d="M27 24h22M27 33h15M27 42h19" className="stroke-fuchsia-200" />
        <path d="m10 18 6-5m-6 5h8m42 30 6-5m-6 5h-8" className="stroke-violet-200" />
      </>}
    </svg>
  )
}
