export type ElementCropSettings = {
  cropLeft?: number
  cropRight?: number
  cropTop?: number
  cropBottom?: number
}

export type ElementCropInsets = {
  left: number
  right: number
  top: number
  bottom: number
}

const finiteCrop = (value: unknown) =>
  typeof value === 'number' && Number.isFinite(value) ? value : 0

/** Keep opposing crop edges balanced and always leave visible source pixels. */
export function getElementCropInsets(settings: ElementCropSettings | null | undefined): ElementCropInsets {
  const left = Math.min(0.95, Math.max(0, finiteCrop(settings?.cropLeft)))
  const right = Math.min(0.95 - left, Math.max(0, finiteCrop(settings?.cropRight)))
  const top = Math.min(0.95, Math.max(0, finiteCrop(settings?.cropTop)))
  const bottom = Math.min(0.95 - top, Math.max(0, finiteCrop(settings?.cropBottom)))
  return { left, right, top, bottom }
}

/** Convert normalized crop insets to a source-pixel rectangle for Canvas/WebGL renderers. */
export function getElementSourceCrop(
  sourceWidth: number,
  sourceHeight: number,
  settings: ElementCropSettings | null | undefined,
) {
  const { left, right, top, bottom } = getElementCropInsets(settings)
  const width = Math.max(1, Number.isFinite(sourceWidth) ? sourceWidth : 1)
  const height = Math.max(1, Number.isFinite(sourceHeight) ? sourceHeight : 1)
  return {
    x: width * left,
    y: height * top,
    width: Math.max(1, width * (1 - left - right)),
    height: Math.max(1, height * (1 - top - bottom)),
  }
}

/** Return the visible element bounds after applying source crop, in canvas units. */
export function getElementCropBounds(
  bounds: { x: number; y: number; width: number; height: number },
  settings: ElementCropSettings | null | undefined,
) {
  const { left, right, top, bottom } = getElementCropInsets(settings)
  return {
    x: bounds.x + bounds.width * left,
    y: bounds.y + bounds.height * top,
    width: bounds.width * (1 - left - right),
    height: bounds.height * (1 - top - bottom),
  }
}
