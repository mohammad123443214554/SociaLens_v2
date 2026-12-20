import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { detectObjectEraserImageType } from '@/lib/studio/object-eraser'
import {
  BRIA_AI_EDIT_BASE_URL,
  BRIA_AI_EDIT_MAX_IMAGE_BYTES,
  BRIA_AI_EDIT_MAX_PIXELS,
  BRIA_AI_EDIT_MAX_OUTPUT_BYTES,
  BRIA_AI_EDIT_STATUS_PATH,
  getBriaAiEditJobError,
  getBriaAiEditRequestId,
  getBriaAiEditResultUrl,
  getBriaAiEditStatus,
  mapBriaAiEditError,
  readBriaAiEditPngDimensions,
} from '@/lib/studio/bria-ai-edit'
import {
  BRIA_BACKGROUND_REPLACE_MAX_PROMPT_LENGTH,
  BRIA_BACKGROUND_REPLACE_MODE,
  BRIA_BACKGROUND_REPLACE_PATH,
  buildBriaBackgroundReplacePrompt,
} from '@/lib/studio/bria-background-replace'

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

function toBase64(bytes: Uint8Array) {
  return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('base64')
}

async function readJson(response: Response): Promise<unknown> {
  try { return await response.json() } catch { return null }
}

function safeProviderMessage(payload: unknown, fallback: string) {
  if (!payload || typeof payload !== 'object') return fallback
  const record = payload as Record<string, unknown>
  const errors = Array.isArray(record.errors) ? record.errors.filter(item => typeof item === 'string').join('; ') : ''
  const detail = typeof record.message === 'string' ? record.message : typeof record.detail === 'string' ? record.detail : errors
  return (detail || fallback)
    .replace(/https?:\/\/\S+/g, '[provider URL]')
    .replace(/(?:api[_-]?token|api[_-]?key|authorization)[=: ]+[^&\s,]+/gi, '[redacted]')
    .slice(0, 400)
}

export async function POST(request: NextRequest) {
  const user = await getUser()
  if (!user) return fail('Please sign in to use Background Replace.', 401, 'unauthorized')

  const apiToken = process.env.BRIA_API_TOKEN?.trim()
  if (!apiToken) return fail('Bria is not configured. Check BRIA_API_TOKEN in Vercel Environment Variables.', 503, 'not_configured')

  const contentLength = Number(request.headers.get('content-length') || 0)
  if (contentLength > 64 * 1024) return fail('The Background Replace request is too large. Please shorten the prompt and retry.', 413, 'request_too_large')

  let form: FormData
  try { form = await request.formData() } catch { return fail('Could not read the Background Replace request.', 400, 'invalid_request') }

  const projectId = String(form.get('projectId') || '')
  const storagePath = String(form.get('storagePath') || '')
  const userPrompt = String(form.get('prompt') || '').trim()
  const imageWidth = Number(form.get('imageWidth'))
  const imageHeight = Number(form.get('imageHeight'))
  const pathParts = storagePath.split('/')

  if (!projectId || projectId.length > 100 || pathParts.length !== 3 ||
      pathParts[0] !== user.id || pathParts[1] !== projectId ||
      pathParts.some(part => !part || part === '.' || part === '..' || part.includes('\\'))) {
    return fail('The selected Studio image does not belong to this project.', 403, 'invalid_asset')
  }
  if (userPrompt.length < 3 || userPrompt.length > BRIA_BACKGROUND_REPLACE_MAX_PROMPT_LENGTH) {
    return fail('Describe the new background in 3 to 1,200 characters. Use English for Bria prompt accuracy.', 400, 'invalid_prompt')
  }
  if (!Number.isSafeInteger(imageWidth) || !Number.isSafeInteger(imageHeight) ||
      imageWidth < 64 || imageHeight < 64 || imageWidth * imageHeight > BRIA_AI_EDIT_MAX_PIXELS ||
      Math.max(imageWidth / imageHeight, imageHeight / imageWidth) > 2.5) {
    return fail('This image size or aspect ratio is not supported by Bria Background Replace.', 400, 'invalid_dimensions')
  }

  let briaPrompt: string
  try {
    briaPrompt = buildBriaBackgroundReplacePrompt(userPrompt)
  } catch {
    return fail('Describe the new background in 3 to 1,200 characters.', 400, 'invalid_prompt')
  }

  const supabase = await createClient()
  const { data: signed, error: signedError } = await supabase.storage
    .from('studio-projects')
    .createSignedUrl(storagePath, 60 * 5)
  if (signedError || !signed?.signedUrl) {
    return fail('Could not securely prepare the selected Studio image for Background Replace.', 400, 'asset_unavailable')
  }

  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 55_000)
  try {
    const sourceResponse = await fetch(signed.signedUrl, { cache: 'no-store', signal: controller.signal })
    if (!sourceResponse.ok) return fail('Could not load the original Studio image for Background Replace.', 400, 'asset_unavailable')
    const sourceBytes = new Uint8Array(await sourceResponse.arrayBuffer())
    if (!sourceBytes.length || sourceBytes.length > BRIA_AI_EDIT_MAX_IMAGE_BYTES) {
      return fail('Background Replace supports original images up to 10 MB.', 413, 'image_too_large')
    }
    const mimeType = detectObjectEraserImageType(sourceBytes)
    if (!mimeType) return fail('The selected asset is not a supported JPEG, PNG or WebP image.', 415, 'invalid_image')
    if (mimeType === 'image/png') {
      const sourceDimensions = readBriaAiEditPngDimensions(sourceBytes)
      if (!sourceDimensions || sourceDimensions.width !== imageWidth || sourceDimensions.height !== imageHeight) {
        return fail('The selected image changed while preparing Background Replace. Please reopen the tool.', 400, 'invalid_dimensions')
      }
    }

    // Bria's dedicated Replace Background route is used in Fibo2 mode. Bria
    // creates the requested environment and composites the original foreground
    // subject back over it. original_quality preserves the source resolution.
    const upstream = await fetch(BRIA_AI_EDIT_BASE_URL + BRIA_BACKGROUND_REPLACE_PATH, {
      method: 'POST',
      headers: { api_token: apiToken, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        image: toBase64(sourceBytes),
        prompt: briaPrompt,
        mode: BRIA_BACKGROUND_REPLACE_MODE,
        original_quality: true,
        refine_prompt: true,
        force_background_detection: true,
        prompt_content_moderation: true,
        visual_output_content_moderation: true,
        sync: false,
      }),
      cache: 'no-store',
      signal: controller.signal,
    })

    const submission = await readJson(upstream)
    if (!upstream.ok) {
      const mapped = mapBriaAiEditError(upstream.status)
      const providerMessage = upstream.status === 401 ? mapped.message : safeProviderMessage(submission, mapped.message)
      return fail(providerMessage, mapped.status, mapped.code, mapped.retryable)
    }

    let resultUrl = getBriaAiEditResultUrl(submission)
    if (!resultUrl) {
      const requestId = getBriaAiEditRequestId(submission)
      if ((upstream.status !== 202 && upstream.status !== 200) || !requestId) {
        return fail('Bria returned an invalid Background Replace job response. Your original canvas is unchanged.', 502, 'invalid_provider_response', true)
      }

      const deadline = Date.now() + 45_000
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
          return fail('Could not check Bria Background Replace progress: ' + safeProviderMessage(statusPayload, mapped.message), mapped.status, mapped.code, mapped.retryable)
        }
        const status = getBriaAiEditStatus(statusPayload)
        if (status === 'COMPLETED') {
          resultUrl = getBriaAiEditResultUrl(statusPayload)
          if (!resultUrl) return fail('Bria completed Background Replace but did not return a valid image URL. Your canvas is unchanged.', 502, 'invalid_provider_response', true)
          break
        }
        if (status === 'ERROR') {
          return fail('Bria Background Replace failed: ' + (getBriaAiEditJobError(statusPayload) || 'The provider could not process this image.'), 422, 'job_failed')
        }
        if (status === 'UNKNOWN' || !status) {
          return fail('Bria could not find the Background Replace job. Your canvas is unchanged; please try again.', 502, 'job_unknown', true)
        }
      }
    }

    if (!resultUrl) return fail('Bria is still creating this background. Your canvas is unchanged; please try again.', 504, 'request_timeout', true)

    const resultResponse = await fetch(resultUrl, { cache: 'no-store', redirect: 'error', signal: controller.signal })
    if (!resultResponse.ok) return fail('Bria finished Background Replace but its image could not be downloaded. Please try again.', 502, 'result_download_failed', true)
    const outputBytes = new Uint8Array(await resultResponse.arrayBuffer())
    const outputMime = (resultResponse.headers.get('content-type') || '').split(';')[0].trim().toLowerCase()
    const outputDimensions = readBriaAiEditPngDimensions(outputBytes)
    if (!outputBytes.length || outputBytes.length > BRIA_AI_EDIT_MAX_OUTPUT_BYTES ||
        outputMime !== 'image/png' || !outputDimensions ||
        outputDimensions.width < 64 || outputDimensions.height < 64 ||
        outputDimensions.width * outputDimensions.height > BRIA_AI_EDIT_MAX_PIXELS * 2) {
      return fail('Bria did not return a valid, supported PNG background replacement. Your canvas is unchanged.', 502, 'invalid_provider_response')
    }

    const outputBuffer = outputBytes.buffer.slice(outputBytes.byteOffset, outputBytes.byteOffset + outputBytes.byteLength) as ArrayBuffer
    return new NextResponse(outputBuffer, {
      status: 200,
      headers: {
        ...NO_STORE,
        'Content-Type': 'image/png',
        'Content-Length': String(outputBytes.length),
        'X-Studio-Background-Replace-Mode': BRIA_BACKGROUND_REPLACE_MODE,
        'X-Studio-Background-Replace-Provider': 'bria',
      },
    })
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      return fail('Bria took too long to replace this background. Your canvas is unchanged; please try again.', 504, 'request_timeout', true)
    }
    return fail('Could not prepare the original image for Bria Background Replace. Your canvas is unchanged.', 500, 'image_preparation_failed')
  } finally {
    clearTimeout(timeout)
  }
}
