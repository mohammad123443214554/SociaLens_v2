import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { detectObjectEraserImageType } from '@/lib/studio/object-eraser'
import { pngHasTransparentPixels } from '@/lib/studio/png-alpha'
import {
  BRIA_AI_EDIT_BASE_URL,
  BRIA_AI_EDIT_MAX_IMAGE_BYTES,
  BRIA_AI_EDIT_MAX_OUTPUT_BYTES,
  BRIA_AI_EDIT_MAX_PIXELS,
  BRIA_AI_EDIT_PATH,
  BRIA_AI_EDIT_STATUS_PATH,
  getBriaAiEditJobError,
  getBriaAiEditRequestId,
  getBriaAiEditResultUrl,
  getBriaAiEditStatus,
  mapBriaAiEditError,
  readBriaAiEditPngDimensions,
} from '@/lib/studio/bria-ai-edit'

export const runtime = 'nodejs'
export const maxDuration = 60

const NO_STORE = { 'Cache-Control': 'no-store, max-age=0' }
const AUTO_FOCUS_INSTRUCTION = [
  'Carefully inspect the entire supplied photograph and identify the ONE primary main subject: the dominant person, animal, product or object that is the clear visual focus of the image. If there are several objects, choose the most prominent foreground subject, not the background or scenery.',
  'Create a DRAMATIC, HIGH-STRENGTH professional portrait depth-of-field effect. The chosen main subject must remain crisp, detailed and completely in focus. EVERYTHING EXCEPT THAT ONE MAIN SUBJECT MUST BE STRONGLY AND CLEARLY OUT OF FOCUS: the entire background, walls, scenery, furniture, plants, buildings, lights, secondary people, secondary objects and all distracting details. Do not leave any background region sharp. Do not use a subtle, light or barely visible blur.',
  'Use the unmistakable look of a premium 85mm portrait lens at approximately f/1.2: very shallow depth of field, heavy optical background defocus, large soft creamy bokeh, strongly softened shapes and no readable background details. Make the blur intensity substantially stronger than a normal portrait blur so the background looks obviously and dramatically blurred at a glance. Keep the selected subject as the ONLY sharply focused content in the photograph.',
  'Preserve the selected main subject faithfully and sharply: its identity, face, expression, eyes, hair, body, pose, clothing, accessories, shape, proportions, position, silhouette, texture, colors, logos, lettering and every recognizable detail. Do not blur, beautify, restyle, redraw, replace, regenerate or otherwise alter the main subject.',
  'Create a clean, natural depth transition around the subject. Carefully preserve fine hair, glasses, fabric, transparent edges and the full subject silhouette. Avoid halos, cutout outlines, masking artifacts, double edges, smeared subject details or sharp background fragments. Blur secondary foreground objects as well; only the selected main subject stays sharp.',
  'This is a focus-only edit. Do not add, remove, invent, duplicate or move anything. Do not change the scene, lighting, color grading, exposure, perspective, camera angle, crop, framing or composition. Do not zoom or reframe. Do not return the source image unchanged. Do not reduce the blur to a subtle effect.',
  'Return the same photograph with the original composition, aspect ratio and pixel dimensions. The required visible result is unambiguous: ONE main subject tack-sharp; EVERYTHING ELSE heavily, smoothly and unmistakably blurred.',
].join('\n\n')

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
      .from('studio-projects').createSignedUrl(storagePath, 300)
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
  if (!Number.isSafeInteger(imageWidth) || !Number.isSafeInteger(imageHeight) ||
      imageWidth < 64 || imageHeight < 64 || imageWidth * imageHeight > BRIA_AI_EDIT_MAX_PIXELS) {
    return fail('This photo size is not supported by Auto Focus.', 400, 'invalid_dimensions')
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

  // Transparent assets are already cut out. Return their exact bytes without
  // sending the image to any AI service; the editor treats this as a normal,
  // Apply-ready pass-through preview.
  const sourceHasTransparency = clientDetectedTransparency ||
    (mimeType === 'image/png' && pngHasTransparentPixels(sourceBytes) === true)
  if (sourceHasTransparency) {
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
    // Image 1 is the exact selected Studio element. The natural-language
    // instruction asks the image editor to preserve the main subject and blur
    // all other content as one photographic depth-of-field edit.
    const upstream = await fetch(BRIA_AI_EDIT_BASE_URL + BRIA_AI_EDIT_PATH, {
      method: 'POST',
      headers: { api_token: apiToken, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        images: [toBase64(sourceBytes)],
        instruction: AUTO_FOCUS_INSTRUCTION,
        output_type: 'png',
        sync: false,
      }),
      cache: 'no-store',
      signal: controller.signal,
    })

    const submission = await readJson(upstream)
    if (!upstream.ok) {
      const mapped = mapBriaAiEditError(upstream.status)
      return fail('Auto Focus could not edit this photo: ' + safeProviderMessage(submission, mapped.message), mapped.status, mapped.code, mapped.retryable)
    }

    let resultUrl = getBriaAiEditResultUrl(submission)
    if (!resultUrl) {
      const requestId = getBriaAiEditRequestId(submission)
      if ((upstream.status !== 200 && upstream.status !== 202) || !requestId) {
        return fail('The image editor returned an invalid Auto Focus job response. Your original image is unchanged.', 502, 'invalid_provider_response', true)
      }

      const deadline = Date.now() + 48_000
      while (Date.now() < deadline) {
        await new Promise(resolve => setTimeout(resolve, 1_500))
        const statusResponse = await fetch(BRIA_AI_EDIT_BASE_URL + BRIA_AI_EDIT_STATUS_PATH + '/' + encodeURIComponent(requestId), {
          method: 'GET',
          headers: { api_token: apiToken, Accept: 'application/json' },
          cache: 'no-store',
          signal: controller.signal,
        })
        const statusPayload = await readJson(statusResponse)
        if (!statusResponse.ok) {
          const mapped = mapBriaAiEditError(statusResponse.status)
          return fail('Could not check Auto Focus progress: ' + safeProviderMessage(statusPayload, mapped.message), mapped.status, mapped.code, mapped.retryable)
        }
        const status = getBriaAiEditStatus(statusPayload)
        if (status === 'COMPLETED') {
          resultUrl = getBriaAiEditResultUrl(statusPayload)
          if (!resultUrl) return fail('Auto Focus completed without a valid result image. Your original image is unchanged.', 502, 'invalid_provider_response', true)
          break
        }
        if (status === 'ERROR') {
          const detail = getBriaAiEditJobError(statusPayload)
          return fail('Auto Focus could not complete this photo: ' + safeProviderMessage({ message: detail || 'The image editor could not process this photo.' }, 'The image editor could not process this photo.'), 422, 'job_failed')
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
      return fail('The image editor returned an invalid Auto Focus image. Your original image is unchanged.', 502, 'invalid_provider_response')
    }

    const output = outputBytes.buffer.slice(outputBytes.byteOffset, outputBytes.byteOffset + outputBytes.byteLength) as ArrayBuffer
    return new NextResponse(output, { status: 200, headers: {
      ...NO_STORE,
      'Content-Type': outputMime,
      'Content-Length': String(outputBytes.length),
      'X-Studio-Auto-Focus-Processed': 'true',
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
