export const BRIA_BACKGROUND_REMOVE_PATH = '/v2/image/edit/remove_background'
export const BRIA_STATUS_PATH = '/v2/status'
export const BRIA_BACKGROUND_MODEL = 'RMBG3'
export const BRIA_IMAGE_API_BASE_URL = 'https://engine.prod.bria-api.com'

export type BriaBackgroundError = {
  code: 'not_configured' | 'unauthorized' | 'forbidden' | 'quota_exceeded' | 'invalid_request' | 'unsupported_image' | 'provider_unavailable' | 'provider_error' | 'job_failed' | 'job_unknown' | 'timeout'
  message: string
  status: number
  retryable: boolean
}

export function mapBriaBackgroundError(status: number): BriaBackgroundError {
  if (status === 401) return { code: 'unauthorized', message: 'Bria rejected the API token. Check BRIA_API_TOKEN in Vercel.', status: 401, retryable: false }
  if (status === 403) return { code: 'forbidden', message: 'The Bria account does not have access to RMBG 3.0. Check the plan and API access.', status: 403, retryable: false }
  if (status === 402 || status === 429) return { code: 'quota_exceeded', message: 'Bria usage limit or available credits have been reached. Check the Bria console before retrying.', status, retryable: status === 429 }
  if (status === 415) return { code: 'unsupported_image', message: 'Bria accepts JPEG, PNG and WebP images in a supported color mode.', status, retryable: false }
  if (status === 400 || status === 406 || status === 413 || status === 422 || status === 460) return { code: 'invalid_request', message: 'Bria could not process this photo. Check its format, color mode and dimensions.', status, retryable: false }
  if (status >= 500) return { code: 'provider_unavailable', message: 'Bria is temporarily unavailable. Your original photo is unchanged; please try again later.', status: 503, retryable: true }
  return { code: 'provider_error', message: 'Bria could not remove this background.', status: status >= 400 && status < 600 ? status : 502, retryable: false }
}

export function getBriaRequestId(payload: unknown): string | null {
  if (!payload || typeof payload !== 'object') return null
  const value = (payload as Record<string, unknown>).request_id
  return typeof value === 'string' && /^[a-f0-9-]{16,64}$/i.test(value) ? value : null
}

export function getBriaJobStatus(payload: unknown): 'IN_PROGRESS' | 'COMPLETED' | 'ERROR' | 'UNKNOWN' | null {
  if (!payload || typeof payload !== 'object') return null
  const value = (payload as Record<string, unknown>).status
  return value === 'IN_PROGRESS' || value === 'COMPLETED' || value === 'ERROR' || value === 'UNKNOWN' ? value : null
}

export function getBriaBackgroundResultUrl(payload: unknown): string | null {
  if (!payload || typeof payload !== 'object') return null
  const result = (payload as Record<string, unknown>).result
  if (!result || typeof result !== 'object') return null
  const value = (result as Record<string, unknown>).image_url
  if (typeof value !== 'string' || value.length > 4096) return null
  try {
    const url = new URL(value)
    if (url.protocol !== 'https:' || url.username || url.password) return null
    if (['localhost', '127.0.0.1', '::1'].includes(url.hostname.toLowerCase())) return null
    return url.toString()
  } catch {
    return null
  }
}

export function getBriaJobError(payload: unknown): string | null {
  if (!payload || typeof payload !== 'object') return null
  const error = (payload as Record<string, unknown>).error
  if (!error || typeof error !== 'object') return null
  const record = error as Record<string, unknown>
  const value = typeof record.details === 'string' ? record.details : typeof record.message === 'string' ? record.message : null
  return value ? value.replace(/https?:\/\/\S+/g, '[provider URL]').replace(/(?:api[_-]?token|api[_-]?key|authorization)[=: ]+[^&\s,]+/gi, '[redacted]').slice(0, 400) : null
}
