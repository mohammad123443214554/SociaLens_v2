import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { detectObjectEraserImageType } from '@/lib/studio/object-eraser'
import {
  BRIA_AI_EDIT_BASE_URL,
  BRIA_AI_EDIT_MAX_IMAGE_BYTES,
  BRIA_AI_EDIT_MAX_PIXELS,
  BRIA_AI_EDIT_STATUS_PATH,
  getBriaAiEditRequestId,
  getBriaAiEditStatus,
  readBriaAiEditPngDimensions,
} from '@/lib/studio/bria-ai-edit'

export const runtime = 'nodejs'
export const maxDuration = 60

const NO_STORE = { 'Cache-Control': 'no-store, max-age=0' }
const MAX_MASKS = 32
const MAX_TOTAL_MASK_BYTES = 2_500 * 1024
const MAX_SINGLE_MASK_BYTES = 2 * 1024 * 1024

const fail = (message: string, status: number, code: string, retryable = false) =>
  NextResponse.json({ ok: false, error: message, code, retryable }, { status, headers: NO_STORE })

async function readJson(response: Response): Promise<any> {
  try { return await response.json() } catch { return null }
}
const toBase64 = (bytes: Uint8Array) =>
  Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('base64')

function safeDetail(payload: unknown) {
  if (!payload || typeof payload !== 'object') return ''
  const record = payload as Record<string, unknown>
  const error = record.error && typeof record.error === 'object' ? record.error as Record<string, unknown> : null
  const value = typeof error?.details === 'string' ? error.details :
    typeof error?.message === 'string' ? error.message :
    typeof record.message === 'string' ? record.message : ''
  return value
    .replace(/https?:\/\/\S+/g, '[provider URL]')
    .replace(/(?:api[_-]?token|api[_-]?key|authorization)[=: ]+[^&\s,]+/gi, '[redacted]')
    .replace(/\bBria\b/gi, 'image service')
    .slice(0, 320)
}

function getMasks(payload: unknown): Array<{ id: number; image_url: string; area: number; confidence: number }> {
  if (!payload || typeof payload !== 'object') return []
  const record = payload as Record<string, any>
  const result = record.result && typeof record.result === 'object' ? record.result : null
  const masks = Array.isArray(result?.masks) ? result.masks : Array.isArray(record.masks) ? record.masks : []
  return masks.slice(0, MAX_MASKS).map((item: any, index: number) => ({
    id: Number(item?.id) || index + 1,
    image_url: typeof item?.image_url === 'string' ? item.image_url : '',
    area: Number(item?.area) || 0,
    confidence: Number(item?.confidence) || 0,
  }))
}

function isTrustedMaskUrl(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 4096) return false
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && !url.username && !url.password &&
      (url.hostname === 'bria.ai' || url.hostname.endsWith('.bria.ai'))
  } catch { return false }
}

export async function POST(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user }, error: authError } = await supabase.auth.getUser()
  if (authError || !user) return fail('Please sign in to use Auto Focus.', 401, 'unauthorized')

  const token = process.env.BRIA_API_TOKEN?.trim()
  if (!token) return fail('Auto Focus is not configured yet. Please check the server image-service settings.', 503, 'not_configured')

  if (Number(request.headers.get('content-length') || 0) > BRIA_AI_EDIT_MAX_IMAGE_BYTES + 256 * 1024) {
    return fail('The selected image is too large for Auto Focus.', 413, 'image_too_large')
  }

  let form: FormData
  try { form = await request.formData() } catch { return fail('Could not read the selected image.', 400, 'invalid_upload') }
  const image = form.get('image')
  const imageWidth = Number(form.get('imageWidth'))
  const imageHeight = Number(form.get('imageHeight'))
  if (!Number.isSafeInteger(imageWidth) || !Number.isSafeInteger(imageHeight) ||
    imageWidth < 64 || imageHeight < 64 || imageWidth * imageHeight > BRIA_AI_EDIT_MAX_PIXELS) {
    return fail('This photo size is not supported by Auto Focus.', 400, 'invalid_dimensions')
  }
  if (!(image instanceof File) || !image.size) return fail('Select an image element before using Auto Focus.', 400, 'missing_image')
  if (image.size > BRIA_AI_EDIT_MAX_IMAGE_BYTES) return fail('Auto Focus supports photos up to 10 MB.', 413, 'image_too_large')

  const sourceBytes = new Uint8Array(await image.arrayBuffer())
  const mime = detectObjectEraserImageType(sourceBytes)
  if (!mime || (image.type && image.type !== mime)) return fail('Auto Focus accepts valid JPEG, PNG or WebP images.', 415, 'invalid_image')

  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 55_000)
  try {
    // Ask the segmentation model to identify every object/region. The editor
    // will select the primary foreground mask and composite the blur locally.
    const submitResponse = await fetch(BRIA_AI_EDIT_BASE_URL + '/v2/image/segment/all_masks', {
      method: 'POST',
      headers: { api_token: token, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ image: toBase64(sourceBytes), sync: false }),
      cache: 'no-store',
      signal: controller.signal,
    })
    const submission = await readJson(submitResponse)
    if (!submitResponse.ok) {
      const detail = safeDetail(submission)
      const status = submitResponse.status === 401 ? 401 :
        submitResponse.status === 403 ? 403 :
        submitResponse.status === 429 ? 429 :
        submitResponse.status >= 500 ? 503 : 422
      return fail(detail ? 'Auto Focus could not analyse this photo: ' + detail : 'Auto Focus could not analyse this photo. Please try again.', status, 'segmentation_submit_failed', submitResponse.status === 429 || submitResponse.status >= 500)
    }

    const requestId = getBriaAiEditRequestId(submission)
    if (submitResponse.status !== 202 || !requestId) {
      return fail('The image service returned an invalid Auto Focus job response. Your original image is unchanged.', 502, 'invalid_provider_response', true)
    }

    let completedPayload: unknown = null
    const deadline = Date.now() + 45_000
    while (Date.now() < deadline) {
      await new Promise(resolve => setTimeout(resolve, 1_500))
      const statusResponse = await fetch(BRIA_AI_EDIT_BASE_URL + BRIA_AI_EDIT_STATUS_PATH + '/' + encodeURIComponent(requestId), {
        method: 'GET',
        headers: { api_token: token, Accept: 'application/json' },
        cache: 'no-store',
        signal: controller.signal,
      })
      const statusPayload = await readJson(statusResponse)
      if (!statusResponse.ok) {
        const detail = safeDetail(statusPayload)
        const status = statusResponse.status === 401 ? 401 : statusResponse.status === 429 ? 429 : 502
        return fail(detail ? 'Could not check Auto Focus progress: ' + detail : 'Could not check Auto Focus progress. Please try again.', status, 'segmentation_status_failed', statusResponse.status === 429 || statusResponse.status >= 500)
      }
      const status = getBriaAiEditStatus(statusPayload)
      if (status === 'COMPLETED') { completedPayload = statusPayload; break }
      if (status === 'ERROR') {
        const detail = safeDetail(statusPayload)
        return fail(detail ? 'Auto Focus could not identify the main subject: ' + detail : 'Auto Focus could not identify a clear main subject in this photo.', 422, 'segmentation_failed')
      }
      if (status === 'UNKNOWN' || !status) {
        return fail('The Auto Focus analysis job could not be found. Please try again.', 502, 'job_unknown', true)
      }
    }

    if (!completedPayload) return fail('Auto Focus is still analysing this photo. Please try again in a moment.', 504, 'request_timeout', true)

    const totalPixels = imageWidth * imageHeight
    const masks = getMasks(completedPayload)
      .filter(mask => {
        const ratio = mask.area / totalPixels
        return Number.isFinite(ratio) && ratio >= 0.012 && ratio <= 0.94
      })
      .sort((a, b) => {
        const score = (mask: typeof a) => {
          const ratio = mask.area / totalPixels
          const sizeFit = Math.max(0, 1 - Math.abs(Math.log(ratio / 0.28)) / 2.2)
          return sizeFit * 0.82 + Math.max(0, Math.min(1, mask.confidence)) * 0.18
        }
        return score(b) - score(a)
      })
      .slice(0, MAX_MASKS)
    if (!masks.length) return fail('No clear subject was detected. Try a photo with a more visible main subject.', 422, 'no_subject')

    const downloaded: Array<{ id: number; area: number; confidence: number; pngBase64: string }> = []
    let totalBytes = 0
    let nextIndex = 0
    const workers = Array.from({ length: Math.min(6, masks.length) }, async () => {
      while (nextIndex < masks.length && !controller.signal.aborted) {
        const index = nextIndex++
        const item = masks[index]
        if (!isTrustedMaskUrl(item.image_url)) continue
        try {
          const maskResponse = await fetch(item.image_url, { cache: 'no-store', redirect: 'error', signal: controller.signal })
          if (!maskResponse.ok) continue
          const bytes = new Uint8Array(await maskResponse.arrayBuffer())
          if (!bytes.length || bytes.length > MAX_SINGLE_MASK_BYTES) continue
          const dimensions = readBriaAiEditPngDimensions(bytes)
          if (!dimensions || dimensions.width !== imageWidth || dimensions.height !== imageHeight || dimensions.width * dimensions.height > BRIA_AI_EDIT_MAX_PIXELS) continue
          totalBytes += bytes.length
          if (totalBytes > MAX_TOTAL_MASK_BYTES) { totalBytes -= bytes.length; continue }
          downloaded.push({
            id: item.id,
            area: item.area,
            confidence: Math.max(0, Math.min(1, item.confidence)),
            pngBase64: toBase64(bytes),
          })
        } catch {
          // One expired mask should not invalidate the rest of the segmentation results.
        }
      }
    })
    await Promise.all(workers)

    if (!downloaded.length) return fail('The subject masks could not be downloaded. Please try again.', 502, 'mask_download_failed', true)
    downloaded.sort((a, b) => a.id - b.id)

    return NextResponse.json({
      ok: true,
      width: imageWidth,
      height: imageHeight,
      masks: downloaded,
      maskCount: downloaded.length,
    }, { status: 200, headers: { ...NO_STORE, 'Content-Type': 'application/json' } })
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      return fail('Auto Focus took too long to analyse this photo. Please try again.', 504, 'request_timeout', true)
    }
    return fail('Could not prepare the Auto Focus analysis. Your original image is unchanged.', 500, 'processing_failed')
  } finally {
    clearTimeout(timeout)
  }
}
