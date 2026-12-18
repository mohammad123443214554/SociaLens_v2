export const OBJECT_ERASER_MAX_IMAGE_BYTES = 4 * 1024 * 1024

export type ObjectEraserImageType = 'image/jpeg' | 'image/png' | 'image/webp'

const SIGNATURES: Array<{ mimeType: ObjectEraserImageType; matches: (bytes: Uint8Array) => boolean }> = [
  { mimeType: 'image/jpeg', matches: bytes => bytes.length >= 3 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255 },
  { mimeType: 'image/png', matches: bytes => bytes.length >= 8 && bytes[0] === 137 && bytes[1] === 80 && bytes[2] === 78 && bytes[3] === 71 && bytes[4] === 13 && bytes[5] === 10 && bytes[6] === 26 && bytes[7] === 10 },
  { mimeType: 'image/webp', matches: bytes => bytes.length >= 12 && String.fromCharCode(...bytes.slice(0, 4)) === 'RIFF' && String.fromCharCode(...bytes.slice(8, 12)) === 'WEBP' },
]

/** Detect the real image format from its file signature, not its filename or MIME header. */
export function detectObjectEraserImageType(bytes: Uint8Array): ObjectEraserImageType | null {
  return SIGNATURES.find(signature => signature.matches(bytes))?.mimeType ?? null
}
