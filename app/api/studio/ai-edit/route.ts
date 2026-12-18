import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { detectObjectEraserImageType } from '@/lib/studio/object-eraser'
import { getStabilityImageApiBaseUrl, mapStabilityApiError, STABILITY_INPAINT_PATH } from '@/lib/studio/stability-inpaint'

export const runtime = 'nodejs'
export const maxDuration = 60

const MAX_SOURCE_BYTES = 10 * 1024 * 1024
// Keep the browser-to-function request comfortably below Vercel's 4.5 MB body limit.
const MAX_MASK_BYTES = 4 * 1024 * 1024
const MAX_IMAGE_PIXELS = 9_437_184
const NO_STORE = { 'Cache-Control': 'no-store, max-age=0' }
const fail = (message: string, status: number, code: string, retryable = false) =>
  NextResponse.json({ ok: false, error: message, code, retryable }, { status, headers: NO_STORE })

async function getUser() {
  const supabase = await createClient()
  const { data: { user }, error } = await supabase.auth.getUser()
  return error || !user ? null : user
}

function readPngDimensions(bytes: Uint8Array) {
  if (bytes.length < 24 || detectObjectEraserImageType(bytes) !== 'image/png') return null
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  return { width: view.getUint32(16), height: view.getUint32(20) }
}

function safeProviderMessage(payload: unknown, fallback: string) {
  if (!payload || typeof payload !== 'object') return fallback
  const record = payload as Record<string, unknown>
  const detail = Array.isArray(record.errors)
    ? record.errors.filter(item => typeof item === 'string').join('; ')
    : typeof record.message === 'string'
      ? record.message
      : typeof record.detail === 'string'
        ? record.detail
        : ''
  return (detail || fallback)
    .replace(/https?:\/\/\S+/g, '[provider URL]')
    .replace(/(?:api[_-]?key|authorization)[=: ]+[^&\s,]+/gi, '[redacted]')
    .slice(0, 400)
}

export async function POST(request: NextRequest) {
  const user = await getUser()
  if (!user) return fail('Please sign in to use Edit with AI.', 401, 'unauthorized')

  // This env var now stores the Comfy API key required for Stability Image Services.
  // Accept either a raw Comfy API key or a value pasted with its Bearer prefix.
  const apiKey = process.env.STABILITY_API_KEY?.trim().replace(/^Bearer\s+/i, '')
  if (!apiKey) return fail('A Comfy API key is required. Add it to STABILITY_API_KEY in Vercel Environment Variables.', 503, 'not_configured')

  const contentLength = Number(request.headers.get('content-length') || 0)
  if (contentLength > 4.25 * 1024 * 1024) return fail('The AI edit mask is too large for this request. Please use a smaller image or retry.', 413, 'request_too_large')

  let form: FormData
  try { form = await request.formData() } catch { return fail('Could not read the AI edit request.', 400, 'invalid_request') }

  const projectId = String(form.get('projectId') || '')
  const storagePath = String(form.get('storagePath') || '')
  const prompt = String(form.get('prompt') || '').trim()
  const imageWidth = Number(form.get('imageWidth'))
  const imageHeight = Number(form.get('imageHeight'))
  const maskFile = form.get('mask')

  const pathParts = storagePath.split('/')
  if (!projectId || projectId.length > 100 || pathParts.length !== 3 ||
      pathParts[0] !== user.id || pathParts[1] !== projectId ||
      pathParts.some(part => !part || part === '.' || part === '..' || part.includes('\\'))) {
    return fail('The selected Studio image does not belong to this project.', 403, 'invalid_asset')
  }
  if (prompt.length < 3 || prompt.length > 10000) {
    return fail('Enter an AI edit prompt between 3 and 10,000 characters.', 400, 'invalid_prompt')
  }
  if (!Number.isSafeInteger(imageWidth) || !Number.isSafeInteger(imageHeight) ||
      imageWidth < 64 || imageHeight < 64 || imageWidth * imageHeight > MAX_IMAGE_PIXELS ||
      Math.max(imageWidth / imageHeight, imageHeight / imageWidth) > 2.5) {
    return fail('This image size or aspect ratio is not supported by Stability AI Inpaint.', 400, 'invalid_dimensions')
  }
  if (!(maskFile instanceof File) || maskFile.size <= 0 || maskFile.size > MAX_MASK_BYTES) {
    return fail('The AI edit mask is missing or too large. Please reopen Edit with AI and try again.', 413, 'invalid_mask')
  }

  const maskBytes = new Uint8Array(await maskFile.arrayBuffer())
  const maskDimensions = readPngDimensions(maskBytes)
  if (!maskDimensions || maskDimensions.width !== imageWidth || maskDimensions.height !== imageHeight) {
    return fail('The AI edit mask does not match the selected image dimensions.', 400, 'invalid_mask')
  }

  const supabase = await createClient()
  const { data: signed, error: signedError } = await supabase.storage
    .from('studio-projects')
    .createSignedUrl(storagePath, 60 * 5)
  if (signedError || !signed?.signedUrl) {
    return fail('Could not securely prepare the selected Studio image for AI editing.', 400, 'asset_unavailable')
  }

  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 55_000)
  try {
    const sourceResponse = await fetch(signed.signedUrl, { cache: 'no-store', signal: controller.signal })
    if (!sourceResponse.ok) return fail('Could not load the original Studio image for AI editing.', 400, 'asset_unavailable')
    const sourceBytes = new Uint8Array(await sourceResponse.arrayBuffer())
    if (!sourceBytes.length || sourceBytes.length > MAX_SOURCE_BYTES) {
      return fail('AI Edit supports original images up to 10 MB.', 413, 'image_too_large')
    }
    const mimeType = detectObjectEraserImageType(sourceBytes)
    if (!mimeType) return fail('The selected asset is not a supported JPEG, PNG or WebP image.', 415, 'invalid_image')
    if (mimeType === 'image/png') {
      const sourceDimensions = readPngDimensions(sourceBytes)
      if (!sourceDimensions || sourceDimensions.width !== imageWidth || sourceDimensions.height !== imageHeight) {
        return fail('The selected image changed while preparing the AI edit. Please reopen the tool.', 400, 'invalid_dimensions')
      }
    }

    const stabilityForm = new FormData()
    stabilityForm.set(
      'image',
      new Blob([sourceBytes.buffer.slice(sourceBytes.byteOffset, sourceBytes.byteOffset + sourceBytes.byteLength) as ArrayBuffer], { type: mimeType }),
      'selected-element'
    )
    stabilityForm.set(
      'mask',
      new Blob([maskBytes.buffer.slice(maskBytes.byteOffset, maskBytes.byteOffset + maskBytes.byteLength) as ArrayBuffer], { type: 'image/png' }),
      'element-mask.png'
    )
    stabilityForm.set('prompt', prompt)
    stabilityForm.set('grow_mask', '0')
    stabilityForm.set('output_format', 'png')

    let upstream: Response
    try {
      upstream = await fetch(getStabilityImageApiBaseUrl() + STABILITY_INPAINT_PATH, {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + apiKey, Accept: 'image/*' },
        body: stabilityForm,
        cache: 'no-store',
        signal: controller.signal,
      })
    } catch (error) {
      if (error instanceof Error && error.message.includes('STABILITY_API_BASE_URL')) {
        return fail(error.message, 500, 'invalid_provider_configuration')
      }
      if (error instanceof Error && error.name === 'AbortError') {
        return fail('Stability AI took too long to edit this image. Your canvas is unchanged; please try again.', 504, 'request_timeout', true)
      }
      return fail('Could not connect to Stability AI. Please try again later.', 503, 'provider_unavailable', true)
    }

    if (!upstream.ok) {
      let payload: unknown = null
      try { payload = await upstream.json() } catch { /* provider may return no JSON body */ }
      const mapped = mapStabilityApiError(upstream.status)
      // Do not let an unhelpful upstream 401 body hide the actionable Comfy-key guidance.
      const providerMessage = upstream.status === 401 ? mapped.message : safeProviderMessage(payload, mapped.message)
      return fail(providerMessage, mapped.httpStatus, mapped.code, mapped.retryable)
    }

    const outputBytes = new Uint8Array(await upstream.arrayBuffer())
    const outputMime = (upstream.headers.get('content-type') || '').split(';')[0].trim().toLowerCase()
    if (!outputBytes.length || outputBytes.length > 25 * 1024 * 1024 ||
        outputMime !== 'image/png' || detectObjectEraserImageType(outputBytes) !== 'image/png') {
      return fail('Stability AI returned an invalid AI edit preview. Your original canvas element is unchanged.', 502, 'invalid_provider_response')
    }

    const outputBuffer = outputBytes.buffer.slice(outputBytes.byteOffset, outputBytes.byteOffset + outputBytes.byteLength) as ArrayBuffer
    return new NextResponse(outputBuffer, {
      status: 200,
      headers: {
        ...NO_STORE,
        'Content-Type': 'image/png',
        'Content-Length': String(outputBytes.length),
        'X-Studio-AI-Edit-Provider': 'stability-ai-inpaint',
      },
    })
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      return fail('Preparing the original image timed out. Your canvas is unchanged; please try again.', 504, 'request_timeout', true)
    }
    return fail('Could not prepare the original image for Stability AI. Your canvas is unchanged.', 500, 'image_preparation_failed')
  } finally {
    clearTimeout(timeout)
  }
}
