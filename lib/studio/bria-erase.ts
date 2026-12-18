export const BRIA_ERASE_PATH = '/v2/image/edit/erase'
export const BRIA_IMAGE_API_BASE_URL = 'https://engine.prod.bria-api.com'

export type BriaFailure = {
  code: 'not_configured' | 'unauthorized' | 'forbidden' | 'quota_exceeded' | 'invalid_request' | 'provider_unavailable' | 'provider_error'
  message: string
  status: number
  retryable: boolean
}

export function mapBriaEraseError(status: number): BriaFailure {
  if (status === 401) return { code: 'unauthorized', message: 'Bria rejected the API token. Check BRIA_API_TOKEN in Vercel.', status: 401, retryable: false }
  if (status === 403) return { code: 'forbidden', message: 'The Bria account does not have access to this image-editing endpoint. Check its plan and API access.', status: 403, retryable: false }
  if (status === 402 || status === 429) return { code: 'quota_exceeded', message: 'Bria usage limit or available credits have been reached. Check the Bria console before retrying.', status, retryable: status === 429 }
  if (status === 400 || status === 415 || status === 422) return { code: 'invalid_request', message: 'Bria could not process this image or mask. Check the image format, mask dimensions and mask polarity.', status, retryable: false }
  if (status >= 500) return { code: 'provider_unavailable', message: 'Bria is temporarily unavailable. Your original image is unchanged; please try again later.', status: 503, retryable: true }
  return { code: 'provider_error', message: 'Bria could not complete this object removal.', status: status >= 400 && status < 600 ? status : 502, retryable: false }
}

export function getBriaImageUrl(payload: unknown): string | null {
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
