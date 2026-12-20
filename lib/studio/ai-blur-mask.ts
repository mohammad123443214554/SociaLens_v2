/**
 * Bria /v2/image/segment/all_masks returns binary RGB PNGs:
 * selected region = white, everything outside = black.
 *
 * Canvas destination-in compositing reads SOURCE ALPHA, not RGB brightness.
 * A black pixel in an ordinary RGB PNG is still fully opaque, so drawing the
 * mask directly as destination-in incorrectly keeps the whole blur layer.
 * Convert its luminance into alpha before using it as a compositing mask.
 */
export function briaMaskToAlphaPixels(maskPixels: ArrayLike<number>): Uint8ClampedArray {
  if (maskPixels.length % 4 !== 0) {
    throw new RangeError('Bria mask pixel data must contain complete RGBA pixels.')
  }

  const alphaPixels = new Uint8ClampedArray(maskPixels.length)
  for (let index = 0; index < maskPixels.length; index += 4) {
    const sourceAlpha = Number(maskPixels[index + 3]) / 255
    const luminance = (
      Number(maskPixels[index]) +
      Number(maskPixels[index + 1]) +
      Number(maskPixels[index + 2])
    ) / 3
    const alpha = Math.round(Math.max(0, Math.min(255, luminance)) * sourceAlpha)

    // Keep RGB white so the mask is valid as a conventional alpha image.
    alphaPixels[index] = 255
    alphaPixels[index + 1] = 255
    alphaPixels[index + 2] = 255
    alphaPixels[index + 3] = alpha
  }

  return alphaPixels
}
