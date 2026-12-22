import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { detectObjectEraserImageType } from '@/lib/studio/object-eraser'
import { pngHasTransparentPixels } from '@/lib/studio/png-alpha'
import {
  BRIA_IMAGE_API_BASE_URL,
  BRIA_STATUS_PATH,
  getBriaBackgroundResultUrl,
  getBriaJobError,
  getBriaJobStatus,
  getBriaRequestId,
  mapBriaBackgroundError,
} from '@/lib/studio/bria-background-eraser'
import {
  BRIA_AI_EDIT_MAX_IMAGE_BYTES,
  BRIA_AI_EDIT_MAX_OUTPUT_BYTES,
  BRIA_AI_EDIT_MAX_PIXELS,
  readBriaAiEditPngDimensions,
} from '@/lib/studio/bria-ai-edit'

export const runtime = 'nodejs'
export const maxDuration = 60

const NO_STORE = { 'Cache-Control': 'no-store, max-age=0' }
const BLUR_BACKGROUND_PATH = '/v2/image/edit/blur_background'
const BACKGROUND_BLUR_SCALE = 5

const fail = (message: string, status: number, code: string, retryable = false) =>
  NextResponse.json({ ok: false, error: message, code, retryable }, { status, headers: NO_STORE })

async function readJson(response: Response): Promise<unknown> {
  try { return await response.json() } catch { return null }
}

const toBase64 = (bytes: Uint8Array) =>
  Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('base64')

function safeProviderMessage(payload: unknown, fallback: string) {
  if (!payload || typeof payload !== 'object') return fallback
  const record = payload as Record<string, unknown>
  const error = record.error && typeof record.error === 'object' ? record.error as Record<string, unknown> : null
  const details = typeof error?.details === 'string' ? error.details :
    typeof error?.message === 'string' ? error.message :
    typeof record.message === 'string' ? record.message : fallback
  return details
    .replace(/https?:\/\/\S+/g, '[provider URL]')
    .replace(/(?:api[_-]?token|api[_-]?key|authorization)[=: ]+[^&\s,]+/gi, '[redacted]')
    .replace(/\bBria\b/gi, 'image service')
    .slice(0, 360)
}

export async function POST(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user }, error: authError } = await supabase.auth.getUser()
  if (authError || !user) return fail('Please sign in to use Auto Focus.', 401, 'unauthorized')

  if (Number(request.headers.get('content-length') || 0) > 4 * 1024 * 1024 + 256 * 1024) {
    return fail('This Auto Focus request is too large. Reopen the saved Studio image and try again.', 413, 'image_too_large')
  }

  let form: FormData
  try { form = await request.formData() } catch { return fail('Could not read the selected image.', 400, 'invalid_upload') }

  const image = form.get('image')
  const projectId = String(form.get('projectId') || '')
  const storagePath = String(form.get('storagePath') || '')
  const imageWidth = Number(form.get('imageWidth'))
  const imageHeight = Number(form.get('imageHeight'))
  const clientDetectedTransparency = form.get('transparentBackground') === 'true'

  if (!Number.isSafeInteger(imageWidth) || !Number.isSafeInteger(imageHeight) ||
      imageWidth < 64 || imageHeight < 64 || imageWidth * imageHeight > BRIA_AI_EDIT_MAX_PIXELS) {
    return fail('This photo size is not supported by Auto Focus.', 400, 'invalid_dimensions')
  }

  let sourceBytes: Uint8Array
  if (storagePath) {
    const parts = storagePath.split('/')
    if (!projectId || projectId.length > 100 || parts.length !== 3 ||
        parts[0] !== user.id || parts[1] !== projectId ||
        parts.some(part => !part || part === '.' || part === '..' || part.includes('\\'))) {
      return fail('The selected image does not belong to this Studio project.', 403, 'invalid_asset')
    }

    const { data: signed, error: signedError } = await supabase.storage
      .from('studio-projects')
      .createSignedUrl(storagePath, 300)
    if (signedError || !signed?.signedUrl) {
      return fail('Could not securely load the selected Studio photo.', 400, 'asset_unavailable')
    }

    const storedResponse = await fetch(signed.signedUrl, { cache: 'no-store', redirect: 'error' })
    if (!storedResponse.ok) return fail('Could not load the selected Studio photo.', 400, 'asset_unavailable')
    sourceBytes = new Uint8Array(await storedResponse.arrayBuffer())
  } else {
    if (!(image instanceof File) || !image.size) {
      return fail('Save this image in the Studio project before using Auto Focus.', 400, 'missing_asset')
    }
    // Keep direct multipart uploads comfortably below Vercel's request limit.
    if (image.size > 3 * 1024 * 1024) {
      return fail('Save this image in the Studio project before using Auto Focus.', 413, 'image_too_large')
    }
    sourceBytes = new Uint8Array(await image.arrayBuffer())
  }

  if (!sourceBytes.length || sourceBytes.length > BRIA_AI_EDIT_MAX_IMAGE_BYTES) {
    return fail('Auto Focus supports photos up to 10 MB.', 413, 'image_too_large')
  }

  const mimeType = detectObjectEraserImageType(sourceBytes)
  if (!mimeType || (image instanceof File && image.type && image.type !== mimeType)) {
    return fail('Auto Focus accepts valid JPEG, PNG or WebP photos.', 415, 'invalid_image')
  }

  if (mimeType === 'image/png') {
    const dimensions = readBriaAiEditPngDimensions(sourceBytes)
    if (!dimensions || dimensions.width !== imageWidth || dimensions.height !== imageHeight) {
      return fail('The selected photo dimensions changed. Please reopen Auto Focus and try again.', 400, 'invalid_dimensions')
    }
  }

  // A transparent cutout has no photographic background to blur. Return the
  // original bytes unchanged and keep the editor's Apply-ready pass-through.
  const sourceHasTransparency = (mimeType === 'image/png' && pngHasTransparentPixels(sourceBytes) === true)
  if (sourceHasTransparency || clientDetectedTransparency) {
    const output = sourceBytes.buffer.slice(sourceBytes.byteOffset, sourceBytes.byteOffset + sourceBytes.byteLength) as ArrayBuffer
    return new NextResponse(output, { status: 200, headers: {
      ...NO_STORE,
      'Content-Type': mimeType,
      'Content-Length': String(sourceBytes.length),
      'X-Studio-Auto-Focus-Passthrough': 'transparent',
    } })
  }

  const apiToken = process.env.BRIA_API_TOKEN?.trim()
  if (!apiToken) return fail('Auto Focus is not configured yet. Please check the server image-service settings.', 503, 'not_configured')

  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 55_000)

  try {
    // Use the dedicated background-focus endpoint rather than a general
    // instruction editor. This model detects the foreground automatically
    // and applies a true background-only blur; scale 5 is the strongest level.
    const upstream = await fetch(BRIA_IMAGE_API_BASE_URL + BLUR_BACKGROUND_PATH, {
      method: 'POST',
      headers: {
        api_token: apiToken,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        image: toBase64(sourceBytes),
        scale: BACKGROUND_BLUR_SCALE,
        preserve_alpha: true,
        sync: false,
      }),
      cache: 'no-store',
      signal: controller.signal,
    })

    const submission = await readJson(upstream)
    if (!upstream.ok) {
      const mapped = mapBriaBackgroundError(upstream.status)
      return fail(
        'Auto Focus could not process this photo: ' + safeProviderMessage(submission, mapped.message),
        mapped.status,
        mapped.code,
        mapped.retryable,
      )
    }

    // The API supports immediate (200) result URLs and queued (202) jobs.
    let resultUrl = getBriaBackgroundResultUrl(submission)
    if (!resultUrl) {
      const requestId = getBriaRequestId(submission)
      if ((upstream.status !== 200 && upstream.status !== 202) || !requestId) {
        return fail('The image service returned an invalid Auto Focus response. Your original image is unchanged.', 502, 'invalid_provider_response', true)
      }

      const deadline = Date.now() + 48_000
      while (Date.now() < deadline) {
        await new Promise(resolve => setTimeout(resolve, 1_500))
        const statusResponse = await fetch(
          BRIA_IMAGE_API_BASE_URL + BRIA_STATUS_PATH + '/' + encodeURIComponent(requestId),
          {
            method: 'GET',
            headers: { api_token: apiToken, Accept: 'application/json' },
            cache: 'no-store',
            signal: controller.signal,
          },
        )
        const statusPayload = await readJson(statusResponse)

        if (!statusResponse.ok) {
          const mapped = mapBriaBackgroundError(statusResponse.status)
          return fail(
            'Could not check Auto Focus progress: ' + safeProviderMessage(statusPayload, mapped.message),
            mapped.status,
            mapped.code,
            mapped.retryable,
          )
        }

        const status = getBriaJobStatus(statusPayload)
        if (status === 'COMPLETED') {
          resultUrl = getBriaBackgroundResultUrl(statusPayload)
          if (!resultUrl) return fail('Auto Focus completed without a valid result image. Your original image is unchanged.', 502, 'invalid_provider_response', true)
          break
        }
        if (status === 'ERROR') {
          const detail = getBriaJobError(statusPayload)
          return fail(
            'Auto Focus could not blur this photo: ' + safeProviderMessage({ message: detail || 'The background could not be separated.' }, 'The background could not be separated.'),
            422,
            'job_failed',
          )
        }
        if (status === 'UNKNOWN' || !status) {
          return fail('The Auto Focus job could not be found. Please try again.', 502, 'job_unknown', true)
        }
      }
    }

    if (!resultUrl) return fail('Auto Focus is still processing this photo. Please try again in a moment.', 504, 'request_timeout', true)

    const outputResponse = await fetch(resultUrl, { cache: 'no-store', redirect: 'error', signal: controller.signal })
    if (!outputResponse.ok) return fail('Auto Focus finished but its result could not be downloaded.', 502, 'result_download_failed', true)

    const outputBytes = new Uint8Array(await outputResponse.arrayBuffer())
    const outputMime = detectObjectEraserImageType(outputBytes)
    if (!outputBytes.length || outputBytes.length > BRIA_AI_EDIT_MAX_OUTPUT_BYTES || !outputMime) {
      return fail('The image service returned an invalid Auto Focus image. Your original image is unchanged.', 502, 'invalid_provider_response')
    }

    const output = outputBytes.buffer.slice(outputBytes.byteOffset, outputBytes.byteOffset + outputBytes.byteLength) as ArrayBuffer
    return new NextResponse(output, { status: 200, headers: {
      ...NO_STORE,
      'Content-Type': outputMime,
      'Content-Length': String(outputBytes.length),
      'X-Studio-Auto-Focus-Processed': 'true',
      'X-Studio-Auto-Focus-Scale': String(BACKGROUND_BLUR_SCALE),
    } })
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      return fail('Auto Focus took too long. Your original image is unchanged; please try again.', 504, 'request_timeout', true)
    }
    return fail('Could not prepare the selected photo for Auto Focus. Your original image is unchanged.', 500, 'processing_failed')
  } finally {
    clearTimeout(timeout)
  }
}
