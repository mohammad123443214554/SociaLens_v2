import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { detectObjectEraserImageType } from '@/lib/studio/object-eraser'
import {
  BRIA_AI_EDIT_BASE_URL,
  BRIA_AI_EDIT_MAX_IMAGE_BYTES,
  BRIA_AI_EDIT_MAX_MASK_BYTES,
  BRIA_AI_EDIT_MAX_PIXELS,
  BRIA_AI_EDIT_STATUS_PATH,
  readBriaAiEditPngDimensions,
} from '@/lib/studio/bria-ai-edit'

export const runtime = 'nodejs'
export const maxDuration = 60

const NO_STORE = { 'Cache-Control': 'no-store, max-age=0' }
const fail = (message: string, status: number, code: string, requestId?: string) =>
  NextResponse.json({ ok: false, error: message, code, ...(requestId ? { requestId } : {}) }, { status, headers: NO_STORE })

const toBase64 = (bytes: Uint8Array) =>
  Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('base64')

async function readJson(response: Response): Promise<any> {
  try { return await response.json() } catch { return null }
}

function safeBriaError(payload: unknown) {
  if (!payload || typeof payload !== 'object') return ''
  const record = payload as Record<string, unknown>
  const error = record.error
  if (error && typeof error === 'object') {
    const item = error as Record<string, unknown>
    const message = typeof item.details === 'string' ? item.details : typeof item.message === 'string' ? item.message : ''
    return message.replace(/https?:\/\/\S+/g, '[provider URL]').replace(/(?:api[_-]?token|api[_-]?key|authorization)[=: ]+[^&\s,]+/gi, '[redacted]').slice(0, 240)
  }
  const message = typeof record.message === 'string' ? record.message : typeof record.detail === 'string' ? record.detail : ''
  return message.replace(/https?:\/\/\S+/g, '[provider URL]').slice(0, 240)
}

function getRequestId(payload: unknown): string | null {
  if (!payload || typeof payload !== 'object') return null
  const value = (payload as Record<string, unknown>).request_id
  return typeof value === 'string' && /^[a-f0-9-]{16,64}$/i.test(value) ? value : null
}

function getStatus(payload: unknown): string {
  if (!payload || typeof payload !== 'object') return ''
  const value = (payload as Record<string, unknown>).status
  return typeof value === 'string' ? value.toUpperCase() : ''
}

function getMasks(payload: unknown): any[] {
  if (!payload || typeof payload !== 'object') return []
  const record = payload as Record<string, any>
  const result = record.result && typeof record.result === 'object' ? record.result : null
  return Array.isArray(result?.masks) ? result.masks : Array.isArray(record.masks) ? record.masks : []
}

function isBriaAssetUrl(value: unknown): value is string {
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
  if (authError || !user) return fail('Please sign in to use AI Blur.', 401, 'unauthorized')

  const token = process.env.BRIA_API_TOKEN?.trim()
  if (!token) return fail('Bria is not configured. Add BRIA_API_TOKEN in Vercel.', 503, 'not_configured')

  if (Number(request.headers.get('content-length') || 0) > 15 * 1024 * 1024) {
    return fail('The AI Blur request is too large.', 413, 'request_too_large')
  }

  let form: FormData
  try { form = await request.formData() } catch { return fail('Could not read the AI Blur request.', 400, 'invalid_request') }

  const projectId = String(form.get('projectId') || '')
  const storagePath = String(form.get('storagePath') || '')
  const width = Number(form.get('imageWidth'))
  const height = Number(form.get('imageHeight'))
  const maskFile = form.get('mask')
  const parts = storagePath.split('/')

  if (!projectId || projectId.length > 100 || parts.length !== 3 || parts[0] !== user.id ||
    parts[1] !== projectId || parts.some(part => !part || part === '.' || part === '..' || part.includes('\\'))) {
    return fail('The selected image does not belong to this Studio project.', 403, 'invalid_asset')
  }
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width < 64 || height < 64 ||
    width * height > BRIA_AI_EDIT_MAX_PIXELS || Math.max(width / height, height / width) > 2.5) {
    return fail('This image size is not supported by AI Blur.', 400, 'invalid_dimensions')
  }
  if (!(maskFile instanceof File) || maskFile.type !== 'image/png' || !maskFile.size ||
    maskFile.size > BRIA_AI_EDIT_MAX_MASK_BYTES) {
    return fail('The brush mask is invalid or too large.', 400, 'invalid_mask')
  }

  const brushMask = new Uint8Array(await maskFile.arrayBuffer())
  const brushDimensions = readBriaAiEditPngDimensions(brushMask)
  if (!brushDimensions || brushDimensions.width !== width || brushDimensions.height !== height) {
    return fail('The brush mask dimensions do not match the selected image.', 400, 'invalid_mask')
  }

  const { data: signed, error: signedError } = await supabase.storage
    .from('studio-projects').createSignedUrl(storagePath, 300)
  if (signedError || !signed?.signedUrl) {
    return fail('Could not securely load the selected Studio image.', 400, 'asset_unavailable')
  }

  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 55_000)

  try {
    const sourceResponse = await fetch(signed.signedUrl, {
      cache: 'no-store', signal: controller.signal,
    })
    if (!sourceResponse.ok) return fail('Could not load the original image.', 400, 'asset_unavailable')

    const sourceBytes = new Uint8Array(await sourceResponse.arrayBuffer())
    if (!sourceBytes.length || sourceBytes.length > BRIA_AI_EDIT_MAX_IMAGE_BYTES) {
      return fail('AI Blur supports images up to 10 MB.', 413, 'image_too_large')
    }
    if (!detectObjectEraserImageType(sourceBytes)) {
      return fail('The selected asset is not a supported JPEG, PNG or WebP image.', 415, 'invalid_image')
    }
    if (detectObjectEraserImageType(sourceBytes) === 'image/png') {
      const dimensions = readBriaAiEditPngDimensions(sourceBytes)
      if (!dimensions || dimensions.width !== width || dimensions.height !== height) {
        return fail('The selected image dimensions changed. Reopen AI Blur and retry.', 400, 'invalid_dimensions')
      }
    }

    // Submit asynchronously. Synchronous all_masks calls can hold a Vercel function
    // open while Bria segments a large image, causing a gateway 502/timeout.
    const submitResponse = await fetch(BRIA_AI_EDIT_BASE_URL + '/v2/image/segment/all_masks', {
      method: 'POST',
      headers: { api_token: token, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ image: toBase64(sourceBytes), sync: false }),
      cache: 'no-store',
      signal: controller.signal,
    })
    const submission = await readJson(submitResponse)
    if (!submitResponse.ok) {
      const detail = safeBriaError(submission)
      const status = submitResponse.status === 429 ? 429 :
        submitResponse.status === 401 ? 401 :
        submitResponse.status === 403 ? 403 :
        submitResponse.status >= 500 ? 503 : 422
      return fail(
        detail ? 'Bria segmentation error (' + submitResponse.status + '): ' + detail :
          'Bria could not start object detection (HTTP ' + submitResponse.status + '). Please try again.',
        status, 'segmentation_submit_failed',
      )
    }

    const requestId = getRequestId(submission)
    if (submitResponse.status !== 202 || !requestId) {
      return fail('Bria returned an invalid object-detection job response.', 502, 'invalid_provider_response')
    }

    let completedPayload: unknown = null
    const deadline = Date.now() + 45_000
    while (Date.now() < deadline) {
      await new Promise(resolve => setTimeout(resolve, 1_500))
      const statusResponse = await fetch(
        BRIA_AI_EDIT_BASE_URL + BRIA_AI_EDIT_STATUS_PATH + '/' + encodeURIComponent(requestId),
        { method: 'GET', headers: { api_token: token, Accept: 'application/json' }, cache: 'no-store', signal: controller.signal },
      )
      const statusPayload = await readJson(statusResponse)
      if (!statusResponse.ok) {
        const detail = safeBriaError(statusPayload)
        return fail(
          detail ? 'Bria status error (' + statusResponse.status + '): ' + detail :
            'Could not check Bria object-detection progress (HTTP ' + statusResponse.status + ').',
          statusResponse.status === 429 ? 429 : 502, 'segmentation_status_failed', requestId,
        )
      }
      const status = getStatus(statusPayload)
      if (status === 'COMPLETED') { completedPayload = statusPayload; break }
      if (status === 'ERROR') {
        const detail = safeBriaError(statusPayload)
        return fail(
          detail ? 'Bria could not segment this image: ' + detail :
            'Bria could not identify objects in this image. Try brushing over a clearer area.',
          422, 'segmentation_failed', requestId,
        )
      }
      if (status === 'UNKNOWN') {
        return fail('Bria lost the object-detection job. Please retry AI Blur.', 502, 'segmentation_job_unknown', requestId)
      }
    }

    if (!completedPayload) {
      return fail('Bria is still detecting objects. Please retry in a moment; your original image is unchanged.', 504, 'segmentation_timeout', requestId)
    }

    const masks = getMasks(completedPayload)
    if (!masks.length) {
      return fail('Bria could not identify an object in this image. Try a clearer brush selection.', 422, 'no_segments', requestId)
    }

    const candidates: Array<{ id: number; area: number; confidence: number; pngBase64: string }> = []
    let totalBytes = 0
    let nextIndex = 0
    const workers = Array.from({ length: Math.min(6, masks.length, 128) }, async () => {
      while (nextIndex < Math.min(masks.length, 128) && !controller.signal.aborted) {
        const index = nextIndex++
        const item = masks[index]
        if (!isBriaAssetUrl(item?.image_url)) continue
        try {
          const maskResponse = await fetch(item.image_url, {
            cache: 'no-store', redirect: 'error', signal: controller.signal,
          })
          if (!maskResponse.ok) continue
          const bytes = new Uint8Array(await maskResponse.arrayBuffer())
          if (!bytes.length || bytes.length > 4 * 1024 * 1024) continue
          const dimensions = readBriaAiEditPngDimensions(bytes)
          if (!dimensions || dimensions.width !== width || dimensions.height !== height) continue
          totalBytes += bytes.length
          if (totalBytes > 10 * 1024 * 1024) { totalBytes -= bytes.length; continue }
          candidates.push({
            id: Number(item.id) || index + 1,
            area: Number(item.area) || 0,
            confidence: Number(item.confidence) || 0,
            pngBase64: toBase64(bytes),
          })
        } catch {
          // A single expired/unavailable mask must not fail the whole segmentation job.
        }
      }
    })
    await Promise.all(workers)

    if (!candidates.length) {
      return fail('Bria finished segmentation but did not return usable object masks. Please try again.', 502, 'invalid_segments', requestId)
    }

    candidates.sort((a, b) => a.id - b.id)
    return NextResponse.json(
      { ok: true, width, height, masks: candidates },
      { status: 200, headers: { ...NO_STORE, 'Content-Type': 'application/json' } },
    )
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      return fail('Bria object detection took too long. Your original image is unchanged; please try again.', 504, 'request_timeout')
    }
    return fail('Could not prepare Bria object detection. Your original image is unchanged.', 500, 'image_preparation_failed')
  } finally {
    clearTimeout(timeout)
  }
}
