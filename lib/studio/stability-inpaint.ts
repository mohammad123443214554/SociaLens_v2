export const STABILITY_ERASE_PATH = '/v2beta/stable-image/edit/erase'
export const STABILITY_INPAINT_PATH = '/v2beta/stable-image/edit/inpaint'
export const STABILITY_REMOVE_BACKGROUND_PATH = '/v2beta/stable-image/edit/remove-background'
export const STABILITY_ERASE_CREDITS = 5

// Stability's Image Services now run through Comfy's compatibility API.
// Keep the familiar Stability paths and multipart payloads, but use Comfy's
// host and Comfy API key (stored in STABILITY_API_KEY) for every image edit.
const ALLOWED_API_HOSTS = new Set(['stability.comfy.org'])
const DEFAULT_IMAGE_API_BASE_URL = 'https://stability.comfy.org'

export function getStabilityImageApiBaseUrl(value = process.env.STABILITY_API_BASE_URL): string {
  const raw = value?.trim() || DEFAULT_IMAGE_API_BASE_URL
  let parsed: URL
  try { parsed = new URL(raw) } catch { throw new Error('STABILITY_API_BASE_URL must be a valid HTTPS URL.') }
  if (parsed.protocol !== 'https:' || !ALLOWED_API_HOSTS.has(parsed.hostname) || parsed.username || parsed.password || parsed.pathname !== '/' || parsed.search || parsed.hash) {
    throw new Error('STABILITY_API_BASE_URL must be https://stability.comfy.org and must use an HTTPS URL.')
  }
  return parsed.origin
}

export type StabilityFailureCode = 'not_configured' | 'unauthorized' | 'endpoint_retired' | 'insufficient_credits' | 'content_filtered' | 'image_too_large' | 'rate_limited' | 'invalid_request' | 'provider_unavailable' | 'provider_error'

const COMFY_KEY_MESSAGE = 'Comfy rejected the API key. Replace STABILITY_API_KEY in Vercel with a Comfy API key; the old Stability API key cannot authenticate with Comfy.'
const MIGRATION_MESSAGE = 'This legacy Stability image endpoint has been retired. Use https://stability.comfy.org with a Comfy API key in STABILITY_API_KEY.'

export function mapStabilityApiError(status: number): { code: StabilityFailureCode; message: string; retryable: boolean; httpStatus: number } {
  if (status === 401) return { code: 'unauthorized', message: COMFY_KEY_MESSAGE, retryable: false, httpStatus: 401 }
  if (status === 410) return { code: 'endpoint_retired', message: MIGRATION_MESSAGE, retryable: false, httpStatus: 410 }
  if (status === 402) return { code: 'insufficient_credits', message: 'The Comfy workspace has insufficient credits. Add credits to the workspace that owns your Comfy API key.', retryable: false, httpStatus: 402 }
  if (status === 403) return { code: 'content_filtered', message: 'The image edit was blocked by the provider safety filter. Your original image is unchanged.', retryable: false, httpStatus: 403 }
  if (status === 413) return { code: 'image_too_large', message: 'The image or mask is too large for the image editing service.', retryable: false, httpStatus: 413 }
  if (status === 422 || status === 400) return { code: 'invalid_request', message: 'Comfy could not process this image or mask. Check the image dimensions and try again.', retryable: false, httpStatus: status }
  if (status === 429) return { code: 'rate_limited', message: 'The image service is rate limiting requests. Please try again shortly.', retryable: true, httpStatus: 429 }
  if (status >= 500) return { code: 'provider_unavailable', message: 'The image service is temporarily unavailable. Your original image is unchanged; please try again later.', retryable: true, httpStatus: 503 }
  return { code: 'provider_error', message: 'The image service could not complete this edit.', retryable: false, httpStatus: status >= 400 && status < 600 ? status : 502 }
}

export function mapStabilityBackgroundError(status: number): { code: StabilityFailureCode; message: string; retryable: boolean; httpStatus: number } {
  if (status === 401) return { code: 'unauthorized', message: COMFY_KEY_MESSAGE, retryable: false, httpStatus: 401 }
  if (status === 410) return { code: 'endpoint_retired', message: MIGRATION_MESSAGE, retryable: false, httpStatus: 410 }
  if (status === 402) return { code: 'insufficient_credits', message: 'The Comfy workspace has insufficient credits. Add credits to the workspace that owns your Comfy API key.', retryable: false, httpStatus: 402 }
  if (status === 403) return { code: 'content_filtered', message: 'The image service could not process this photo. Your original image is unchanged.', retryable: false, httpStatus: 403 }
  if (status === 413) return { code: 'image_too_large', message: 'This photo is too large for the image editing service.', retryable: false, httpStatus: 413 }
  if (status === 422 || status === 400) return { code: 'invalid_request', message: 'The image service could not process this photo. Use a clear JPEG, PNG or WebP image and try again.', retryable: false, httpStatus: status }
  if (status === 429) return { code: 'rate_limited', message: 'The image service is rate limiting requests. Please try again shortly.', retryable: true, httpStatus: 429 }
  if (status >= 500) return { code: 'provider_unavailable', message: 'The image service is temporarily unavailable. Your original image is unchanged; please try again later.', retryable: true, httpStatus: 503 }
  return { code: 'provider_error', message: 'The image service could not remove this background.', retryable: false, httpStatus: status >= 400 && status < 600 ? status : 502 }
}
