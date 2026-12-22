import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { detectObjectEraserImageType, OBJECT_ERASER_MAX_IMAGE_BYTES } from '@/lib/studio/object-eraser'
import {
  BRIA_IMAGE_API_BASE_URL,
  BRIA_STATUS_PATH,
  getBriaBackgroundResultUrl,
  getBriaJobError,
  getBriaJobStatus,
  getBriaRequestId,
  mapBriaBackgroundError,
} from '@/lib/studio/bria-background-eraser'

export const runtime = 'nodejs'
export const maxDuration = 60
const NO_STORE = { 'Cache-Control': 'no-store, max-age=0' }
const BLUR_PATH = '/v2/image/edit/blur_background'
const fail = (message: string, status: number, code: string, retryable = false) =>
  NextResponse.json({ ok: false, error: message, code, retryable }, { status, headers: NO_STORE })

async function readJson(response: Response): Promise<unknown> {
  try { return await response.json() } catch { return null }
}
function toBase64(bytes: Uint8Array) {
  return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('base64')
}
function safeMessage(payload: unknown, fallback: string) {
  if (!payload || typeof payload !== 'object') return fallback
  const record = payload as Record<string, unknown>
  const err = record.error && typeof record.error === 'object' ? record.error as Record<string, unknown> : null
  const value = typeof err?.details === 'string' ? err.details :
    typeof err?.message === 'string' ? err.message :
    typeof record.message === 'string' ? record.message : fallback
  return value.replace(/https?:\/\/\S+/g, '[provider URL]')
    .replace(/(?:api[_-]?token|api[_-]?key|authorization)[=: ]+[^&\s,]+/gi, '[redacted]')
    .replace(/\bBria\b/gi, 'image service').slice(0, 400)
}

export async function POST(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user }, error: authError } = await supabase.auth.getUser()
  if (authError || !user) return fail('Please sign in to use Auto Focus.', 401, 'unauthorized')

  const token = process.env.BRIA_API_TOKEN?.trim()
  if (!token) return fail('Auto Focus is not configured yet. Please check the server image-service settings.', 503, 'not_configured')

  if (Number(request.headers.get('content-length') || 0) > OBJECT_ERASER_MAX_IMAGE_BYTES + 256 * 1024) {
    return fail('The selected image is too large for Auto Focus.', 413, 'image_too_large')
  }

  let form: FormData
  try { form = await request.formData() } catch { return fail('Could not read the selected image.', 400, 'invalid_upload') }
  const image = form.get('image')
  if (!(image instanceof File) || !image.size) return fail('Select an image element before using Auto Focus.', 400, 'missing_image')
  if (image.size > OBJECT_ERASER_MAX_IMAGE_BYTES) return fail('Auto Focus supports images up to 4 MB.', 413, 'image_too_large')

  const bytes = new Uint8Array(await image.arrayBuffer())
  const mime = detectObjectEraserImageType(bytes)
  if (!mime || (image.type && image.type !== mime)) return fail('Auto Focus accepts valid JPEG, PNG or WebP images.', 415, 'invalid_image')

  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 55_000)
  try {
    // The dedicated background-blur model identifies the foreground subject
    // and applies depth-of-field blur only to the background.
    const upstream = await fetch(BRIA_IMAGE_API_BASE_URL + BLUR_PATH, {
      method: 'POST',
      headers: { api_token: token, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ image: toBase64(bytes), scale: 3, preserve_alpha: true, sync: false }),
      cache: 'no-store',
      signal: controller.signal,
    })
    const submission = await readJson(upstream)
    if (!upstream.ok) {
      const mapped = mapBriaBackgroundError(upstream.status)
      return fail('Auto Focus failed: ' + safeMessage(submission, mapped.message), mapped.status, mapped.code, mapped.retryable)
    }
    const requestId = getBriaRequestId(submission)
    if (upstream.status !== 202 || !requestId) {
      return fail('The image service returned an invalid Auto Focus job response. Your original image is unchanged.', 502, 'invalid_provider_response', true)
    }

    let resultUrl: string | null = null
    let jobError = ''
    const deadline = Date.now() + 48_000
    while (Date.now() < deadline) {
      await new Promise(resolve => setTimeout(resolve, 1500))
      const statusResponse = await fetch(BRIA_IMAGE_API_BASE_URL + BRIA_STATUS_PATH + '/' + encodeURIComponent(requestId), {
        method: 'GET', headers: { api_token: token, Accept: 'application/json' },
        cache: 'no-store', signal: controller.signal,
      })
      const statusPayload = await readJson(statusResponse)
      if (!statusResponse.ok) {
        const mapped = mapBriaBackgroundError(statusResponse.status)
        return fail('Could not check Auto Focus progress: ' + safeMessage(statusPayload, mapped.message), mapped.status, mapped.code, mapped.retryable)
      }
      const status = getBriaJobStatus(statusPayload)
      if (status === 'COMPLETED') {
        resultUrl = getBriaBackgroundResultUrl(statusPayload)
        if (!resultUrl) return fail('Auto Focus completed without a valid result image. Your original is unchanged.', 502, 'invalid_provider_response', true)
        break
      }
      if (status === 'ERROR') { jobError = (getBriaJobError(statusPayload) || 'The main subject could not be identified.').replace(/\\bBria\\b/gi, 'image service'); break }
      if (status === 'UNKNOWN' || !status) return fail('Could not find the Auto Focus job. Please try again.', 502, 'job_unknown', true)
    }
    if (jobError) return fail('Auto Focus failed: ' + jobError, 422, 'job_failed')
    if (!resultUrl) return fail('Auto Focus is still processing this image. Your original is unchanged; please try again.', 504, 'request_timeout', true)

    const output = await fetch(resultUrl, { cache: 'no-store', redirect: 'error', signal: controller.signal })
    if (!output.ok) return fail('Auto Focus finished but the result could not be downloaded.', 502, 'result_download_failed', true)
    const outputBytes = new Uint8Array(await output.arrayBuffer())
    const outputType = (output.headers.get('content-type') || '').split(';')[0].trim().toLowerCase()
    if (!outputBytes.length || outputBytes.length > 20 * 1024 * 1024 ||
      !['image/png', 'image/jpeg', 'image/webp'].includes(outputType) ||
      !detectObjectEraserImageType(outputBytes)) {
      return fail('The image service returned an invalid Auto Focus result. Your original is unchanged.', 502, 'invalid_provider_response')
    }
    const buffer = outputBytes.buffer.slice(outputBytes.byteOffset, outputBytes.byteOffset + outputBytes.byteLength) as ArrayBuffer
    return new NextResponse(buffer, { status: 200, headers: {
      ...NO_STORE, 'Content-Type': outputType, 'Content-Length': String(outputBytes.length),
      'X-Studio-AI-Feature': 'auto-focus',
    } })
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') return fail('Auto Focus took too long. Your original image is unchanged; please try again.', 504, 'request_timeout', true)
    return fail('Could not process the selected image. Your original is unchanged.', 500, 'processing_failed')
  } finally { clearTimeout(timeout) }
}
