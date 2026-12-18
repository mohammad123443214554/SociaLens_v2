import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { detectObjectEraserImageType, OBJECT_ERASER_MAX_IMAGE_BYTES } from '@/lib/studio/object-eraser'
import {
  BRIA_BACKGROUND_MODEL,
  BRIA_BACKGROUND_REMOVE_PATH,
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
const fail = (message: string, status: number, code: string, retryable = false) =>
  NextResponse.json({ ok: false, error: message, code, retryable }, { status, headers: NO_STORE })

async function getUser() {
  const supabase = await createClient()
  const { data: { user }, error } = await supabase.auth.getUser()
  return error || !user ? null : user
}

function safeProviderMessage(payload: unknown, fallback: string) {
  if (!payload || typeof payload !== 'object') return fallback
  const record = payload as Record<string, unknown>
  const error = record.error
  if (error && typeof error === 'object') {
    const details = (error as Record<string, unknown>).details
    const message = (error as Record<string, unknown>).message
    const value = typeof details === 'string' ? details : typeof message === 'string' ? message : ''
    if (value) return value.replace(/https?:\/\/\S+/g, '[provider URL]').replace(/(?:api[_-]?token|api[_-]?key|authorization)[=: ]+[^&\s,]+/gi, '[redacted]').slice(0, 400)
  }
  const detail = typeof record.message === 'string' ? record.message : typeof record.detail === 'string' ? record.detail : ''
  return (detail || fallback).replace(/https?:\/\/\S+/g, '[provider URL]').slice(0, 400)
}

function toBase64(bytes: Uint8Array) {
  return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('base64')
}

function hasPngAlphaChannel(bytes: Uint8Array) {
  // PNG IHDR color type 4 = grayscale+alpha, 6 = RGBA.
  return bytes.length >= 26 &&
    detectObjectEraserImageType(bytes) === 'image/png' &&
    (bytes[25] === 4 || bytes[25] === 6)
}

async function readJson(response: Response): Promise<unknown> {
  try { return await response.json() } catch { return null }
}

export async function POST(request: NextRequest) {
  const user = await getUser()
  if (!user) return fail('Please sign in to use Background Eraser.', 401, 'unauthorized')

  const apiToken = process.env.BRIA_API_TOKEN?.trim()
  if (!apiToken) return fail('Bria is not configured yet. Add BRIA_API_TOKEN to Vercel Environment Variables after the three Studio AI migrations are complete.', 503, 'not_configured')

  const contentLength = Number(request.headers.get('content-length') || 0)
  if (contentLength > OBJECT_ERASER_MAX_IMAGE_BYTES + 256 * 1024) {
    return fail('The original photo must be 4 MB or smaller for background removal.', 413, 'image_too_large')
  }

  let form: FormData
  try { form = await request.formData() } catch { return fail('Could not read the photo upload. Please try again.', 400, 'invalid_upload') }
  const image = form.get('image')
  if (!(image instanceof File)) return fail('Please attach the original photo.', 400, 'missing_image')
  if (image.size <= 0) return fail('The selected photo is empty.', 400, 'invalid_image')
  if (image.size > OBJECT_ERASER_MAX_IMAGE_BYTES) return fail('The original photo must be 4 MB or smaller for background removal.', 413, 'image_too_large')

  const imageBytes = new Uint8Array(await image.arrayBuffer())
  const mimeType = detectObjectEraserImageType(imageBytes)
  if (!mimeType || (image.type && image.type !== mimeType)) {
    return fail('The selected file is not a valid JPEG, PNG or WebP photo.', 415, 'invalid_image')
  }

  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 55_000)
  try {
    // RMBG 3.0 is asynchronous by design. Send the complete original image,
    // without prompts or masks, then poll Bria's documented status endpoint.
    const upstream = await fetch(BRIA_IMAGE_API_BASE_URL + BRIA_BACKGROUND_REMOVE_PATH, {
      method: 'POST',
      headers: { api_token: apiToken, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        image: toBase64(imageBytes),
        model: BRIA_BACKGROUND_MODEL,
        preserve_alpha: true,
        sync: false,
      }),
      cache: 'no-store',
      signal: controller.signal,
    })

    const submission = await readJson(upstream)
    if (!upstream.ok) {
      const mapped = mapBriaBackgroundError(upstream.status)
      return fail('Background removal failed: ' + safeProviderMessage(submission, mapped.message), mapped.status, mapped.code, mapped.retryable)
    }

    const requestId = getBriaRequestId(submission)
    if (upstream.status !== 202 || !requestId) {
      return fail('Bria returned an invalid background-removal job response. Your original photo is unchanged.', 502, 'invalid_provider_response', true)
    }

    let resultUrl: string | null = null
    let terminalError = ''
    const deadline = Date.now() + 48_000
    while (Date.now() < deadline) {
      await new Promise(resolve => setTimeout(resolve, 1_500))
      const statusResponse = await fetch(BRIA_IMAGE_API_BASE_URL + BRIA_STATUS_PATH + '/' + encodeURIComponent(requestId), {
        method: 'GET',
        headers: { api_token: apiToken, Accept: 'application/json' },
        cache: 'no-store',
        signal: controller.signal,
      })
      const statusPayload = await readJson(statusResponse)
      if (!statusResponse.ok) {
        const mapped = mapBriaBackgroundError(statusResponse.status)
        return fail('Could not check Bria background-removal progress: ' + safeProviderMessage(statusPayload, mapped.message), mapped.status, mapped.code, mapped.retryable)
      }
      const jobStatus = getBriaJobStatus(statusPayload)
      if (jobStatus === 'COMPLETED') {
        resultUrl = getBriaBackgroundResultUrl(statusPayload)
        if (!resultUrl) return fail('Bria completed the job but did not return a valid image URL. Your original photo is unchanged.', 502, 'invalid_provider_response', true)
        break
      }
      if (jobStatus === 'ERROR') {
        terminalError = getBriaJobError(statusPayload) || 'Bria could not process this photo.'
        break
      }
      if (jobStatus === 'UNKNOWN' || !jobStatus) {
        return fail('Bria could not find the background-removal job. Your original photo is unchanged; please try again.', 502, 'job_unknown', true)
      }
    }

    if (terminalError) return fail('Background removal failed: ' + terminalError, 422, 'job_failed')
    if (!resultUrl) return fail('Bria is still processing this photo. Your original photo is unchanged; please try again.', 504, 'request_timeout', true)

    const resultResponse = await fetch(resultUrl, { cache: 'no-store', redirect: 'error', signal: controller.signal })
    if (!resultResponse.ok) return fail('Bria finished the cutout but its image could not be downloaded. Please try again.', 502, 'result_download_failed', true)
    const outputBytes = new Uint8Array(await resultResponse.arrayBuffer())
    const outputMime = (resultResponse.headers.get('content-type') || '').split(';')[0].trim().toLowerCase()
    if (!outputBytes.length || outputBytes.length > 20 * 1024 * 1024 || outputMime !== 'image/png' || !hasPngAlphaChannel(outputBytes)) {
      return fail('Bria did not return a valid transparent PNG. Your original photo is unchanged.', 502, 'invalid_provider_response')
    }

    const outputBuffer = outputBytes.buffer.slice(outputBytes.byteOffset, outputBytes.byteOffset + outputBytes.byteLength) as ArrayBuffer
    return new NextResponse(outputBuffer, {
      status: 200,
      headers: {
        ...NO_STORE,
        'Content-Type': 'image/png',
        'Content-Length': String(outputBytes.length),
        'X-Background-Eraser-Provider': 'bria-rmbg3',
        'X-Background-Eraser-Model': BRIA_BACKGROUND_MODEL,
      },
    })
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      return fail('Bria took too long to remove the background. Your original photo is unchanged; please try again.', 504, 'request_timeout', true)
    }
    return fail('Could not prepare the original photo for Bria. Your original image is unchanged.', 500, 'image_preparation_failed')
  } finally {
    clearTimeout(timeout)
  }
}
