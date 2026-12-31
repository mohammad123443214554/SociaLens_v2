import type { FrameSample, Pose } from './zoom-swing-animation.ts'

const cl = (v: number) => Math.min(1, Math.max(0, v))
const band = (p: number, rgb: string, half: number, strength: number): [number, string][] => {
  const c = -0.3 + 1.6 * p, a = cl(strength * Math.sin(Math.PI * p)), clear = `rgba(${rgb},0)`
  return [[0, clear], [cl(c - half), clear], [cl(c), `rgba(${rgb},${a})`], [cl(c + half), clear], [1, clear]]
}
const grid = (cols: number, rows: number, cell: (col: number, row: number) => [number, number, number]): Pose => ({ scale: 1, offsetY: 0, allowOverflow: false, canvasPreview: true, tiles: { cols, rows, cells: Array.from({ length: cols * rows }, (_, k) => cell(k % cols, Math.floor(k / cols))) } })
const noise = (a: number, b: number) => Math.sin(a * 127.1 + b * 311.7)
const d = (p: number, k = 5) => (1 - p) * Math.exp(-k * p)
const curves: Record<string, (p: number, i: number) => Pose> = {
  'beat-impact': (p, i) => ({ scale: 1 + 0.18 * i * d(p, 3) * Math.abs(Math.cos(p * Math.PI * 6)), offsetY: 0.025 * i * d(p, 3) * Math.sin(p * 50) }),
  'pop-spring': (p, i) => ({ scale: 1 - 0.45 * i * d(p) * Math.cos(p * 14), offsetY: 0 }),
  'rise-settle': (p, i) => ({ scale: 1, offsetY: 0.35 * i * d(p, 3) * Math.cos(p * 7) }),
  'snap-zoom': (p, i) => ({ scale: 1 + 0.55 * i * Math.pow(1 - p, 5), offsetY: 0 }),
  'dolly-zoom-in': (p, i) => ({ scale: 1 - 0.3 * i * Math.pow(1 - p, 2), offsetY: 0 }),
  'dolly-zoom-out': (p, i) => ({ scale: 1 + 0.4 * i * (1 + Math.cos(Math.PI * p)) / 2, offsetY: 0 }),
  'scale-pulse': (p, i) => ({ scale: 1 + 0.16 * i * (1 - p) * Math.sin(p * Math.PI * 4), offsetY: 0 }),
  'elastic-overshoot': (p, i) => ({ scale: 1 - 0.7 * i * Math.pow(2, -9 * p) * Math.cos(p * 18), offsetY: 0 }),
  'bounce-shake': (p, i) => ({ scale: 1, offsetY: -0.3 * i * (1 - p) ** 2 * Math.abs(Math.cos(p * Math.PI * 4)) }),
  'velocity-ramp': (p, i) => ({ scale: 1 + 0.35 * i * (1 - p * p * p * (p * (p * 6 - 15) + 10)), offsetY: 0.12 * i * (1 - p) ** 4 }),
  'whip-pan-left': (p, i) => ({ scale: 1, offsetY: 0, offsetX: 1.1 * i * (1 - p) ** 4, blur: 0.05 * i * (1 - p) ** 2 }),
  'whip-pan-right': (p, i) => ({ scale: 1, offsetY: 0, offsetX: -1.1 * i * (1 - p) ** 4, blur: 0.05 * i * (1 - p) ** 2 }),
  'orbit-sweep': (p, i) => { const r = i * (1 - p) ** 3, a = p * Math.PI * 1.5; return { scale: 1 - 0.25 * r, offsetX: 0.45 * r * Math.cos(a), offsetY: 0.25 * r * Math.sin(a), rotationDeg: -14 * r } },
  'handheld-camera': (p, i) => { const r = i * (1 - p); return { scale: 1 + 0.06 * r, offsetX: r * (0.018 * Math.sin(p * 23) + 0.009 * Math.sin(p * 41)), offsetY: r * (0.015 * Math.cos(p * 19) + 0.008 * Math.sin(p * 37)), rotationDeg: 1.4 * r * Math.sin(p * 17) } },
  'shutter-flash': (p, i) => { const f = Math.max(d(p, 9), p > 0.35 ? d((p - 0.35) / 0.65, 9) : 0); return { scale: 1 + 0.08 * i * f, offsetY: 0, flash: Math.min(0.55, 0.55 * i * f) } },
  'fade-soft': p => ({ scale: 0.96 + 0.04 * p, offsetY: 0, opacity: p * p * (3 - 2 * p), allowOverflow: false }),
  'slide-reveal': p => ({ scale: 1, offsetY: 0, reveal: 1 - (1 - p) ** 3, allowOverflow: false }),
  'lens-iris-open': p => ({ scale: 1 + 0.12 * (1 - p) ** 2, offsetY: 0, iris: p * p * (3 - 2 * p), allowOverflow: false }),
  'drift-in': (p, i) => ({ scale: 1, offsetX: -0.18 * i * (1 - p) ** 2, offsetY: 0.08 * i * (1 - p) ** 2, opacity: Math.min(1, p * 2) }),
  'film-gate-roll': (p, i) => ({ scale: 1, offsetY: -i * (1 - p) ** 3 + 0.02 * i * (1 - p) * Math.sin(p * 45), rotationDeg: 0.8 * i * (1 - p) * Math.sin(p * 31) }),
  'paint-wipe': p => ({ scale: 1, offsetY: 0, allowOverflow: false, polygon: [[0, 0], ...Array.from({ length: 25 }, (_, k): [number, number] => [Math.max(0, p * 1.3 - 0.15 + 0.07 * Math.sin(k * 1.9) + 0.04 * Math.sin(k * 4.7)), k / 24]), [0, 1]] }),
  'ink-spread-reveal': p => ({ scale: 1, offsetY: 0, allowOverflow: false, polygon: Array.from({ length: 48 }, (_, k): [number, number] => { const a = k / 48 * Math.PI * 2, r = p * 1.05 * (1 + 0.18 * Math.sin(a * 5) + 0.1 * Math.sin(a * 11)); return [0.5 + r * Math.cos(a), 0.5 + r * Math.sin(a)] }) }),
  'tilt-reveal': (p, i) => { const r = i * (1 - p) ** 3; return { scale: 1, offsetX: -0.2 * r, offsetY: 0.3 * r, rotationDeg: -22 * r, opacity: Math.min(1, p * 2.5) } },
  'signal-breakup': (p, i) => { const step = Math.floor(p * 18), n = Math.sin(step * 91.7); return { scale: 1, offsetY: 0, offsetX: 0.16 * i * n * (1 - p), opacity: n < -0.6 ? 0.25 : 1, blur: 0.012 * i * Math.abs(n) * (1 - p) } },
  'hologram-flicker': (p, i) => { const n = Math.sin(Math.floor(p * 24) * 53.3); return { scale: 1 + 0.02 * i * n * (1 - p), offsetY: 0.012 * i * n * (1 - p), opacity: Math.min(1, p + (n > 0 ? 0.55 : 0.1)), flash: Math.max(0, 0.35 * i * n * (1 - p)) } },
  'anamorphic-light-sweep': (p, i) => ({ scale: 1, offsetY: 0, allowOverflow: false, canvasPreview: true, overlay: { shape: 'x', blend: 'screen', stops: band(p, '150,200,255', 0.14, i) } }),
  'light-leak-reveal': (p, i) => ({ scale: 1 + 0.05 * (1 - p), offsetY: 0, allowOverflow: false, opacity: cl(p * 1.8), canvasPreview: true, overlay: { shape: 'x', blend: 'screen', stops: band(p, '255,140,60', 0.45, 0.8 * i) } }),
  'film-burn': (p, i) => { const a = cl(i * (1 - p)), r = p * 0.8; return { scale: 1, offsetY: 0.008 * Math.sin(p * 60) * (1 - p), allowOverflow: false, canvasPreview: true, overlay: { shape: 'radial', blend: 'screen', stops: [[0, `rgba(255,240,200,${a})`], [cl(r), `rgba(255,120,20,${a * 0.9})`], [cl(r + 0.2), `rgba(160,20,0,${a * 0.5})`], [1, 'rgba(160,20,0,0)']] } } },
  'scanline-crt': (p, i) => { const a = cl(0.55 * i * (1 - p)); return { scale: 1, offsetY: 0, allowOverflow: false, canvasPreview: true, overlay: { shape: 'y', blend: 'source-over', stops: Array.from({ length: 81 }, (_, k): [number, string] => [k / 80, `rgba(0,0,0,${(k + Math.floor(p * 40)) % 2 ? a : 0})`]) } } },
  'spotlight-reveal': p => { const r = p * p * 1.1, a = cl((1 - p) * 4); return { scale: 1, offsetY: 0, allowOverflow: false, canvasPreview: true, overlay: { shape: 'radial', blend: 'source-over', stops: [[0, 'rgba(0,0,0,0)'], [cl(r), 'rgba(0,0,0,0)'], [cl(r + 0.2), `rgba(0,0,0,${a})`], [1, `rgba(0,0,0,${a})`]] } } },
  'liquid-warp': (p, i) => grid(1, 64, (_, y) => [0.09 * i * (1 - p) ** 2 * Math.sin(y * 0.28 + p * 14), 0, 1]),
  'heat-haze': (p, i) => grid(1, 90, (_, y) => [0.018 * i * (1 - p) * (Math.sin(y * 0.9 - p * 45) + 0.6 * Math.sin(y * 2.1 - p * 70)), 0, 1]),
  'glass-refraction': (p, i) => grid(18, 1, x => [0, 0.08 * i * (1 - p) ** 2 * (x % 2 ? 1 : -1) * (0.6 + 0.4 * noise(x, 1)), 1]),
  'shatter-assemble': (p, i) => grid(6, 8, (x, y) => { const r = i * (1 - p) ** 3; return [r * 0.6 * noise(x, y), r * 0.6 * noise(y + 3, x + 5), Math.min(1, p * 2)] }),
  'datamosh-glitch': (p, i) => { const s = Math.floor(p * 14); return grid(6, 16, (x, y) => { const on = noise(y + s, 2) > 0.45; return [on ? 0.22 * i * (1 - p) * noise(y, s) : 0, noise(x + s, y) > 0.8 ? 0.06 * i * (1 - p) : 0, 1] }) },
  'echo-clone': (p, i) => { const r = 0.3 * i * (1 - p) ** 2; return { scale: 1, offsetY: 0, allowOverflow: false, canvasPreview: true, opacity: Math.min(1, 0.4 + p), ghosts: [[-r, 0, 0.35], [r, 0, 0.35], [0, -r, 0.25], [0, r, 0.25]] } },
  'motion-trail': (p, i) => { const x = -0.6 * i * (1 - p) ** 3; return { scale: 1, offsetY: 0, offsetX: x, canvasPreview: true, ghosts: [5, 4, 3, 2, 1].map((k): [number, number, number] => [x * k * 0.22, 0, 0.42 - k * 0.06]) } },
  'particle-burst': (p, i) => grid(24, 24, (x, y) => { const r = i * (1 - p) ** 3 * (0.4 + Math.abs(noise(x, y))), a = noise(y, x) * 3.14; return [r * Math.cos(a), r * Math.sin(a), Math.min(1, p * 1.8)] }),
  'polygon-shatter': (p, i) => { const r = i * (1 - p) ** 3; return { scale: 1, offsetY: 0, allowOverflow: false, canvasPreview: true, shards: { cols: 5, rows: 6, cells: Array.from({ length: 60 }, (_, k): [number, number, number] => [0.5 * r * noise(k, 4), 0.5 * r * noise(7, k), Math.min(1, p * 2.2)]) } } },
  'kaleidoscope-sweep': (p, i) => ({ scale: 1, offsetY: 0, allowOverflow: false, canvasPreview: true, kaleido: { turn: (1 - p) * 2.4 * i, alpha: Math.min(1, (1 - p) * 1.6) } }),
  'parallax-depth-push': (p, i) => ({ scale: 1 - 0.22 * i * (1 - p) ** 2, offsetY: 0, allowOverflow: false, canvasPreview: true, backdrop: { scale: 1 + 0.3 * i * (1 - p), alpha: Math.min(1, (1 - p) * 2) } }),
  'rgb-split': (p, i) => { const r = 0.07 * i * (1 - p) ** 2 * (1 + 0.5 * Math.sin(p * 30)); return { scale: 1, offsetY: 0, allowOverflow: false, canvasPreview: true, channels: [[-r, 0, 1], [0, 0, 1], [r, 0, 1]] } },
  'chromatic-prism': (p, i) => { const r = 0.14 * i * (1 - p) ** 2; return { scale: 1, offsetY: 0, allowOverflow: false, canvasPreview: true, channels: [[0, -r / 3, 1 + r], [0, 0, 1], [0, r / 3, 1 - r]] } },
  'pixel-sort': p => ({ scale: 1, offsetY: 0, allowOverflow: false, canvasPreview: true, sort: Math.min(1, (1 - p) * 1.5) }),
  'smoke-reveal': p => ({ scale: 1 + 0.06 * (1 - p), offsetY: 0, allowOverflow: false, canvasPreview: true, puffs: Array.from({ length: 30 }, (_, k): [number, number, number] => [(k % 5) / 4 + 0.12 * noise(k, 1), Math.floor(k / 5) / 5 + 0.1 * noise(1, k) - 0.12 * (1 - p), p * (0.3 + 0.12 * Math.abs(noise(k, k)))]) }),
}
const names: Record<string, string> = { 'beat-impact': 'Beat Impact', 'pop-spring': 'Pop Spring', 'rise-settle': 'Rise & Settle', 'snap-zoom': 'Snap Zoom', 'dolly-zoom-in': 'Dolly Zoom In', 'dolly-zoom-out': 'Dolly Zoom Out', 'scale-pulse': 'Scale Pulse', 'elastic-overshoot': 'Elastic Overshoot', 'bounce-shake': 'Bounce & Shake', 'velocity-ramp': 'Velocity Ramp', 'whip-pan-left': 'Whip Pan Left', 'whip-pan-right': 'Whip Pan Right', 'orbit-sweep': 'Orbit Sweep', 'handheld-camera': 'Handheld Camera', 'shutter-flash': 'Shutter Flash', 'fade-soft': 'Fade Soft', 'slide-reveal': 'Slide Reveal', 'lens-iris-open': 'Lens Iris Open', 'drift-in': 'Drift In', 'film-gate-roll': 'Film Gate Roll', 'paint-wipe': 'Paint Wipe', 'ink-spread-reveal': 'Ink Spread Reveal', 'tilt-reveal': 'Tilt Reveal', 'signal-breakup': 'Signal Breakup', 'hologram-flicker': 'Hologram Flicker', 'anamorphic-light-sweep': 'Anamorphic Light Sweep', 'light-leak-reveal': 'Light Leak Reveal', 'film-burn': 'Film Burn', 'scanline-crt': 'Scanline CRT', 'spotlight-reveal': 'Spotlight Reveal', 'liquid-warp': 'Liquid Warp', 'heat-haze': 'Heat Haze', 'glass-refraction': 'Glass Refraction', 'shatter-assemble': 'Shatter Assemble', 'datamosh-glitch': 'Datamosh Glitch', 'echo-clone': 'Echo Clone', 'motion-trail': 'Motion Trail', 'particle-burst': 'Particle Burst', 'polygon-shatter': 'Polygon Shatter', 'kaleidoscope-sweep': 'Kaleidoscope Sweep', 'parallax-depth-push': 'Parallax Depth Push', 'rgb-split': 'RGB Split', 'chromatic-prism': 'Chromatic Prism', 'pixel-sort': 'Pixel Sort', 'smoke-reveal': 'Smoke Reveal' }
export const MOTION_IDS = [...Object.keys(curves), 'phonk-impact', 'ripple']
export const resolveMotionId = (id?: string | null) => (id === 'phonk-impact' ? 'beat-impact' : id === 'ripple' ? 'liquid-warp' : id ?? '')
export function motionDefinition(id?: string | null) {
  const key = resolveMotionId(id)
  if (!curves[key]) return null
  return { id: key, name: names[key], description: names[key], category: 'Popular' as const, mode: 'loop' as const, defaultDurationMs: 900, defaultEasing: 'linear' as const, compositing: 'replace' as const, keyframes: [{ at: 0 }, { at: 1 }] }
}
export const motionDefaults = (id?: string | null) => motionDefinition(id)
  ? { animationId: resolveMotionId(id), durationMs: 900, delayMs: 0, repeatCount: 1, direction: 'normal' as const, easing: 'linear' as const, speed: 1, intensity: 1, enabled: true }
  : null

export function sampleMotion(id: string, time: number, o: { start: number; length: number; duration: number; delay: number; intensity: number; exit: boolean }): FrameSample {
  const curve = curves[resolveMotionId(id)]
  const local = time - o.start
  const duration = Math.max(0.05, Math.min(o.duration, o.length))
  const delay = Math.min(o.delay, Math.max(0, o.length - duration))
  let p = Math.min(1, Math.max(0, (local - delay) / duration))
  let phase: FrameSample['phase'] = p < 1 ? 'entrance' : 'hold'
  if (o.exit && local > Math.max(delay + duration, o.length - duration)) {
    p = Math.max(0, (o.length - local) / duration)
    phase = 'exit'
  }
  const pose = local < delay || p >= 1 ? { scale: 1, offsetY: 0 } : { allowOverflow: true, ...curve(p, o.intensity) }
  return { visible: local >= 0 && local <= o.length, phase, pose, blurPoses: [pose] }
}
