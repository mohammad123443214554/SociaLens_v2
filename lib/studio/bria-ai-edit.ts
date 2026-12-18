export const BRIA_AI_EDIT_PATH = '/v2/image/edit'
export const BRIA_AI_EDIT_MAX_PROMPT_LENGTH = 10_000
export const BRIA_AI_EDIT_MAX_IMAGE_BYTES = 10 * 1024 * 1024
export const BRIA_AI_EDIT_MAX_MASK_BYTES = 4 * 1024 * 1024
export const BRIA_AI_EDIT_MAX_PIXELS = 9_437_184
export const BRIA_AI_EDIT_MAX_OUTPUT_BYTES = 25 * 1024 * 1024
export const BRIA_AI_EDIT_STATUS_PATH = '/v2/status'
export const BRIA_AI_EDIT_BASE_URL = 'https://engine.prod.bria-api.com'

export type BriaAiEditFailure = {
  code: 'not_configured' | 'unauthorized' | 'forbidden' | 'quota_exceeded' | 'invalid_request' | 'unsupported_image' | 'provider_unavailable' | 'provider_error'
  message: string
  status: number
  retryable: boolean
}

export function mapBriaAiEditError(status: number): BriaAiEditFailure {
  if (status === 401) return { code: 'unauthorized', message: 'Bria rejected the API token. Check BRIA_API_TOKEN in Vercel.', status: 401, retryable: false }
  if (status === 403) return { code: 'forbidden', message: 'The Bria account does not have access to Image Editing. Check its plan and API access.', status: 403, retryable: false }
  if (status === 402 || status === 429) return { code: 'quota_exceeded', message: 'Bria usage limit or available credits have been reached. Check the Bria console before retrying.', status, retryable: status === 429 }
  if (status === 400 || status === 413 || status === 415 || status === 422) return { code: 'invalid_request', message: 'Bria could not process this image, mask or instruction. Check the image format, mask dimensions and prompt.', status, retryable: false }
  if (status >= 500) return { code: 'provider_unavailable', message: 'Bria is temporarily unavailable. Your original image is unchanged; please try again later.', status: 503, retryable: true }
  return { code: 'provider_error', message: 'Bria could not complete this AI edit.', status: status >= 400 && status < 600 ? status : 502, retryable: false }
}

export function getBriaAiEditRequestId(payload: unknown): string | null {
  if (!payload || typeof payload !== 'object') return null
  const value = (payload as Record<string, unknown>).request_id
  return typeof value === 'string' && /^[a-f0-9-]{16,64}$/i.test(value) ? value : null
}

export function getBriaAiEditStatus(payload: unknown): 'IN_PROGRESS' | 'COMPLETED' | 'ERROR' | 'UNKNOWN' | null {
  if (!payload || typeof payload !== 'object') return null
  const value = (payload as Record<string, unknown>).status
  return value === 'IN_PROGRESS' || value === 'COMPLETED' || value === 'ERROR' || value === 'UNKNOWN' ? value : null
}

export function getBriaAiEditResultUrl(payload: unknown): string | null {
  if (!payload || typeof payload !== 'object') return null
  const result = (payload as Record<string, unknown>).result
  if (!result || typeof result !== 'object') return null
  const value = (result as Record<string, unknown>).image_url
  if (typeof value !== 'string' || value.length > 4096) return null
  try {
    const url = new URL(value)
    if (url.protocol !== 'https:' || url.username || url.password || ['localhost', '127.0.0.1', '::1'].includes(url.hostname.toLowerCase())) return null
    return url.toString()
  } catch { return null }
}

export function getBriaAiEditJobError(payload: unknown): string | null {
  if (!payload || typeof payload !== 'object') return null
  const error = (payload as Record<string, unknown>).error
  if (!error || typeof error !== 'object') return null
  const record = error as Record<string, unknown>
  const value = typeof record.details === 'string' ? record.details : typeof record.message === 'string' ? record.message : null
  return value ? value.replace(/https?:\\/\\/\\S+/g, '[provider URL]').replace(/(?:api[_-]?token|api[_-]?key|authorization)[=: ]+[^&\\s,]+/gi, '[redacted]').slice(0, 400) : null
}

export function readBriaAiEditPngDimensions(bytes: Uint8Array): { width: number; height: number } | null {
  const signature = [137, 80, 78, 71, 13, 10, 26, 10]
  if (bytes.length < 24 || !signature.every((value, index) => bytes[index] === value)) return null
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  if (String.fromCharCode(...bytes.slice(12, 16)) !== 'IHDR') return null
  const width = view.getUint32(16)
  const height = view.getUint32(20)
  return width > 0 && height > 0 ? { width, height } : null
}
