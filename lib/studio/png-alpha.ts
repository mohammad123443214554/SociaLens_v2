import { inflateSync } from 'node:zlib'

type PngInfo = {
  width: number
  height: number
  bitDepth: number
  colorType: number
  interlace: number
  palette: Uint8Array | null
  transparency: Uint8Array | null
  compressed: Uint8Array[]
}

function readPngInfo(bytes: Uint8Array): PngInfo | null {
  const signature = [137, 80, 78, 71, 13, 10, 26, 10]
  if (bytes.length < 33 || !signature.every((value, index) => bytes[index] === value)) return null
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  if (String.fromCharCode(...bytes.slice(12, 16)) !== 'IHDR') return null
  const width = view.getUint32(16)
  const height = view.getUint32(20)
  const bitDepth = bytes[24]
  const colorType = bytes[25]
  const interlace = bytes[28]
  if (!width || !height || width * height > 20_000_000 || interlace !== 0) return null
  const compressed: Uint8Array[] = []
  let palette: Uint8Array | null = null
  let transparency: Uint8Array | null = null
  let offset = 8
  while (offset + 12 <= bytes.length) {
    const length = view.getUint32(offset)
    if (length > bytes.length - offset - 12) return null
    const type = String.fromCharCode(...bytes.slice(offset + 4, offset + 8))
    const data = bytes.slice(offset + 8, offset + 8 + length)
    if (type === 'IDAT') compressed.push(data)
    else if (type === 'PLTE') palette = data
    else if (type === 'tRNS') transparency = data
    offset += length + 12
    if (type === 'IEND') break
  }
  return { width, height, bitDepth, colorType, interlace, palette, transparency, compressed }
}

function paeth(a: number, b: number, c: number) {
  const p = a + b - c
  const pa = Math.abs(p - a)
  const pb = Math.abs(p - b)
  const pc = Math.abs(p - c)
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c
}

/** Returns true only when a PNG contains at least one pixel with alpha below 255.
 * Supports the 8-bit, non-interlaced PNGs emitted by browser canvas and Bria.
 * Unknown PNG encodings return null so callers can fail safely rather than guess.
 */
export function pngHasTransparentPixels(bytes: Uint8Array): boolean | null {
  const info = readPngInfo(bytes)
  if (!info || info.bitDepth !== 8 || ![0, 2, 3, 4, 6].includes(info.colorType) || !info.compressed.length) return null
  const channels = ({ 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 } as Record<number, number>)[info.colorType]
  const stride = info.width * channels
  const expected = (stride + 1) * info.height
  let raw: Uint8Array
  try { raw = new Uint8Array(inflateSync(Buffer.concat(info.compressed.map(part => Buffer.from(part))))) } catch { return null }
  if (raw.length !== expected) return null
  const pixels = new Uint8Array(stride * info.height)
  for (let y = 0; y < info.height; y++) {
    const sourceOffset = y * (stride + 1)
    const filter = raw[sourceOffset]
    const rowOffset = y * stride
    if (filter > 4) return null
    for (let x = 0; x < stride; x++) {
      const value = raw[sourceOffset + 1 + x]
      const left = x >= channels ? pixels[rowOffset + x - channels] : 0
      const up = y > 0 ? pixels[rowOffset - stride + x] : 0
      const upperLeft = y > 0 && x >= channels ? pixels[rowOffset - stride + x - channels] : 0
      const predictor = filter === 1 ? left : filter === 2 ? up : filter === 3 ? Math.floor((left + up) / 2) : filter === 4 ? paeth(left, up, upperLeft) : 0
      pixels[rowOffset + x] = (value + predictor) & 255
    }
  }
  if (info.colorType === 6) {
    for (let i = 3; i < pixels.length; i += 4) if (pixels[i] < 255) return true
    return false
  }
  if (info.colorType === 4) {
    for (let i = 1; i < pixels.length; i += 2) if (pixels[i] < 255) return true
    return false
  }
  if (info.colorType === 3 && info.transparency) {
    for (const index of pixels) if ((info.transparency[index] ?? 255) < 255) return true
    return false
  }
  if (info.transparency) {
    if (info.colorType === 0 && info.transparency.length >= 2) {
      const transparentGray = (info.transparency[0] << 8) | info.transparency[1]
      for (const gray of pixels) if (gray === transparentGray) return true
    } else if (info.colorType === 2 && info.transparency.length >= 6) {
      const r = (info.transparency[0] << 8) | info.transparency[1]
      const g = (info.transparency[2] << 8) | info.transparency[3]
      const b = (info.transparency[4] << 8) | info.transparency[5]
      for (let i = 0; i < pixels.length; i += 3) if (pixels[i] === r && pixels[i + 1] === g && pixels[i + 2] === b) return true
    }
  }
  return false
}
