import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { detectObjectEraserImageType, OBJECT_ERASER_MAX_IMAGE_BYTES } from '@/lib/studio/object-eraser'
import { BRIA_ERASE_PATH, BRIA_IMAGE_API_BASE_URL, getBriaImageUrl, mapBriaEraseError } from '@/lib/studio/bria-erase'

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
  const detail = typeof record.message === 'string' ? record.message : typeof record.detail === 'string' ? record.detail : ''
  return (detail || fallback)
    .replace(/https?:\/\/\S+/g, '[provider URL]')
    .replace(/(?:api[_-]?token|api[_-]?key|authorization)[=: ]+[^&\s,]+/gi, '[redacted]')
    .slice(0, 400)
}

function readPngDimensions(bytes: Uint8Array) {
  if (bytes.length < 24 || detectObjectEraserImageType(bytes) !== 'image/png') return null
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  return { width: view.getUint32(16), height: view.getUint32(20) }
}

function toBase64(bytes: Uint8Array) {
  return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('base64')
}

export async function POST(request: NextRequest) {
  const user = await getUser()
  if (!user) return fail('Please sign in to use AI object removal.', 401, 'unauthorized')

  const apiToken = process.env.BRIA_API_TOKEN?.trim()
  if (!apiToken) return fail('Bria is not configured yet. Add BRIA_API_TOKEN to Vercel Environment Variables after the three Studio AI migrations are complete.', 503, 'not_configured')

  const contentLength = Number(request.headers.get('content-length') || 0)
  if (contentLength > 9 * 1024 * 1024) return fail('The object mask or image request is too large. Please run detection again.', 413, 'mask_too_large')

  let body: Record<string, unknown>
  try { body = await request.json() } catch { return fail('Invalid AI removal request.', 400, 'invalid_request') }

  const storagePath = typeof body.storagePath === 'string' ? body.storagePath : ''
  const projectId = typeof body.projectId === 'string' ? body.projectId : ''
  const maskDataUrl = typeof body.maskDataUrl === 'string' ? body.maskDataUrl : ''
  const imageWidth = Number(body.imageWidth)
  const imageHeight = Number(body.imageHeight)

  if (!projectId || projectId.length > 100 || !storagePath.startsWith(user.id + '/' + projectId + '/')) {
    return fail('The selected Studio image does not belong to this project.', 403, 'invalid_asset')
  }
  if (!Number.isSafeInteger(imageWidth) || !Number.isSafeInteger(imageHeight) || imageWidth < 64 || imageHeight < 64 || imageWidth * imageHeight > 9_437_184) {
    return fail('The selected photo dimensions are not supported for object removal.', 400, 'invalid_dimensions')
  }
  if (!/^data:image\/png;base64,[A-Za-z0-9+/]+=*$/.test(maskDataUrl) || maskDataUrl.length > 2_500_000) {
    return fail('The object mask is invalid or too large. Please detect the object again.', 400, 'invalid_mask')
  }

  const maskBytes = Buffer.from(maskDataUrl.slice('data:image/png;base64,'.length), 'base64')
  const maskDimensions = readPngDimensions(new Uint8Array(maskBytes))
  if (!maskDimensions || maskDimensions.width !== imageWidth || maskDimensions.height !== imageHeight) {
    return fail('The object mask dimensions do not match the original photo. Please reopen Object Eraser and try again.', 400, 'invalid_mask')
  }

  const supabase = await createClient()
  const { data: signed, error: signedError } = await supabase.storage.from('studio-projects').createSignedUrl(storagePath, 60 * 5)
  if (signedError || !signed?.signedUrl) return fail('Could not securely prepare the selected image for AI editing.', 400, 'asset_unavailable')

  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 55_000)
  try {
    const imageResponse = await fetch(signed.signedUrl, { cache: 'no-store', signal: controller.signal })
    if (!imageResponse.ok) return fail('Could not load the original Studio image for AI editing.', 400, 'asset_unavailable')
    const imageBytes = new Uint8Array(await imageResponse.arrayBuffer())
    if (imageBytes.length <= 0 || imageBytes.length > OBJECT_ERASER_MAX_IMAGE_BYTES) {
      return fail('The original image must be 4 MB or smaller for Object Eraser.', 413, 'image_too_large')
    }
    const mimeType = detectObjectEraserImageType(imageBytes)
    if (!mimeType) return fail('The original Studio asset is not a supported JPEG, PNG or WebP image.', 415, 'invalid_image')

    // Bria's mask polarity is white = erase, black = preserve. The editor
    // already builds that exact binary mask from the user's selected object.
    // Use sync mode so this authenticated route can return the finished image
    // blob to the editor without exposing Bria's temporary result URL.
    const upstream = await fetch(BRIA_IMAGE_API_BASE_URL + BRIA_ERASE_PATH, {
      method: 'POST',
      headers: { api_token: apiToken, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        image: toBase64(imageBytes),
        mask: toBase64(new Uint8Array(maskBytes)),
        mask_type: 'automatic',
        composite: true,
        preserve_alpha: true,
        sync: true,
      }),
      cache: 'no-store',
      signal: controller.signal,
    })

    if (!upstream.ok) {
      let payload: unknown = null
      try { payload = await upstream.json() } catch { /* provider returned no JSON body */ }
      const mapped = mapBriaEraseError(upstream.status)
      return fail('Object Eraser failed: ' + safeProviderMessage(payload, mapped.message), mapped.status, mapped.code, mapped.retryable)
    }

    let payload: unknown
    try { payload = await upstream.json() } catch { return fail('Bria returned an unreadable removal result.', 502, 'invalid_provider_response', true) }
    const resultUrl = getBriaImageUrl(payload)
    if (!resultUrl) return fail('Bria did not return a valid finished image URL. Your original image is unchanged.', 502, 'invalid_provider_response', true)

    let resultResponse: Response
    try {
      resultResponse = await fetch(resultUrl, { cache: 'no-store', redirect: 'error', signal: controller.signal })
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') throw error
      return fail('Could not download the completed Bria image. Please try again.', 502, 'result_download_failed', true)
    }
    if (!resultResponse.ok) return fail('Bria completed the edit but its result could not be downloaded. Please try again.', 502, 'result_download_failed', true)

    const outputBytes = new Uint8Array(await resultResponse.arrayBuffer())
    const outputMime = (resultResponse.headers.get('content-type') || '').split(';')[0].trim().toLowerCase()
    if (!outputBytes.length || outputBytes.length > 20 * 1024 * 1024 || !outputMime.startsWith('image/')) {
      return fail('Bria returned an invalid or oversized image result.', 502, 'invalid_provider_response')
    }
    const outputType = detectObjectEraserImageType(outputBytes)
    if (!outputType) return fail('Bria returned an unsupported image format.', 502, 'invalid_provider_response')

    const outputBuffer = outputBytes.buffer.slice(outputBytes.byteOffset, outputBytes.byteOffset + outputBytes.byteLength) as ArrayBuffer
    return new NextResponse(outputBuffer, {
      status: 200,
      headers: {
        ...NO_STORE,
        'Content-Type': outputType,
        'Content-Length': String(outputBytes.length),
        'X-Object-Eraser-Provider': 'bria-erase',
        'X-Object-Eraser-Mode': 'mask-guided-object-removal',
      },
    })
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      return fail('Bria took too long to finish. Your original image is unchanged; please try again.', 504, 'request_timeout', true)
    }
    return fail('Could not prepare the image for Bria editing. Your original image is unchanged.', 500, 'image_preparation_failed')
  } finally {
    clearTimeout(timeout)
  }
}
