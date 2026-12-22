import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { detectObjectEraserImageType } from '@/lib/studio/object-eraser'
import { pngHasTransparentPixels } from '@/lib/studio/png-alpha'
import { buildBriaDrawingCustomizeInstruction } from '@/lib/studio/drawing-customize'
import { buildBriaThreeDCustomizeInstruction } from '@/lib/studio/three-d-customize'
import { buildBriaAnimeCustomizeInstruction } from '@/lib/studio/anime-customize'
import { buildBriaPixelArtCustomizeInstruction } from '@/lib/studio/pixel-art-customize'
import { buildBriaTextArtCustomizeInstruction } from '@/lib/studio/text-art-customize'
import { buildBriaOneLineCustomizeInstruction } from '@/lib/studio/one-line-customize'
import { buildBriaRealisticCustomizeInstruction } from '@/lib/studio/realistic-customize'
import { BRIA_BACKGROUND_MODEL, BRIA_BACKGROUND_REMOVE_PATH, BRIA_IMAGE_API_BASE_URL, BRIA_STATUS_PATH, getBriaBackgroundResultUrl, getBriaJobError, getBriaJobStatus, getBriaRequestId } from '@/lib/studio/bria-background-eraser'
import {
  BRIA_AI_EDIT_BASE_URL,
  BRIA_AI_EDIT_MAX_IMAGE_BYTES,
  BRIA_AI_EDIT_MAX_PIXELS,
  BRIA_AI_EDIT_MAX_PROMPT_LENGTH,
  BRIA_AI_EDIT_MAX_OUTPUT_BYTES,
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

function promptRequestsTransparentBackground(prompt: string) {
  // Accept common English misspellings and Hinglish transliterations too.
  return /transparen(?:t|cy|tly)|transperen(?:t|cy)|transperan(?:t|cy)|no background|remove background|background remove|cutout|पारदर्शी|बैकग्राउंड हट|background\\s*hata|bg\\s*hata|bg\\s*transparen|bg\\s*transperen/i.test(prompt)
}

function promptRequestsOpaqueBackground(prompt: string) {
  return /no transparency|not transparent|opaque background|solid background|background mat hata|bg mat hata|background nahi hata|bg nahi hata|transparent.{0,24}(mat|nahi|nahin|don't|do not)|(?:mat|nahi|nahin).{0,24}transparent|(?:background|bg).{0,20}(white|black|red|blue|green|yellow|pink|purple|grey|gray|solid)|(?:white|black|red|blue|green|yellow|pink|purple|grey|gray).{0,20}(background|bg)/i.test(prompt)
}

function buildBriaAiEditInstruction(prompt: string, preserveTransparentBackground: boolean) {
  return [
    'Edit the provided source image itself. Do not create a different image or replace the subject.',
    'Apply only the specific change requested by the user. Interpret the request in the context of the visible objects and materials in this image.',
    'Preserve the original subject identity, face, body, pose, clothing design, composition, camera angle, crop, lighting, shadows, background, and all unrequested details as closely as possible.',
    'Do not add, remove, duplicate, reposition, or redesign anything unless the user explicitly asks for it.',
    'Return the edited image at the same dimensions and framing as the source.',
    preserveTransparentBackground ? 'The source asset contains real transparent pixels. Preserve a transparent background in the edited output. Keep the edited subject fully visible and preserve its actual colors, including black details. Never replace transparent pixels with black, white, checkerboard or a solid color.' : 'The source asset has no transparent background. Keep the background opaque unless the user explicitly requests transparency.',
    'User request: ' + prompt,
  ].join('\n\n')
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

async function readJson(response: Response): Promise<unknown> {
  try { return await response.json() } catch { return null }
}

export async function POST(request: NextRequest) {
  const user = await getUser()
  if (!user) return fail('Please sign in to use Edit with AI.', 401, 'unauthorized')

  const apiToken = process.env.BRIA_API_TOKEN?.trim()
  if (!apiToken) return fail('Bria is not configured yet. Add BRIA_API_TOKEN to Vercel Environment Variables after all three Studio AI migrations are complete.', 503, 'not_configured')

  const contentLength = Number(request.headers.get('content-length') || 0)
  if (contentLength > 64 * 1024) return fail('The AI edit request is too large. Please shorten the prompt and retry.', 413, 'request_too_large')

  let form: FormData
  try { form = await request.formData() } catch { return fail('Could not read the AI edit request.', 400, 'invalid_request') }

  const projectId = String(form.get('projectId') || '')
  const storagePath = String(form.get('storagePath') || '')
  const prompt = String(form.get('prompt') || '').trim()
  const styleId = String(form.get('styleId') || '').trim()
  const imageWidth = Number(form.get('imageWidth'))
  const imageHeight = Number(form.get('imageHeight'))

  const pathParts = storagePath.split('/')
  if (!projectId || projectId.length > 100 || pathParts.length !== 3 ||
      pathParts[0] !== user.id || pathParts[1] !== projectId ||
      pathParts.some(part => !part || part === '.' || part === '..' || part.includes('\\'))) {
    return fail('The selected Studio image does not belong to this project.', 403, 'invalid_asset')
  }
  if (styleId && styleId !== 'sketch' && styleId !== 'drawing' && styleId !== '3d' && styleId !== 'anime' && styleId !== 'pixel-art' && styleId !== 'text-art' && styleId !== 'one-line' && styleId !== 'realistic') return fail('This customization style is not available.', 400, 'invalid_style')
  if ((!styleId && prompt.length < 3) || (styleId === 'sketch' && prompt.length > 1200) || prompt.length > BRIA_AI_EDIT_MAX_PROMPT_LENGTH) {
    return fail(styleId === 'sketch' ? 'Customization details must be 1,200 characters or fewer.' : 'Enter an AI edit prompt between 3 and 10,000 characters.', 400, 'invalid_prompt')
  }
  if (!Number.isSafeInteger(imageWidth) || !Number.isSafeInteger(imageHeight) ||
      imageWidth < 64 || imageHeight < 64 || imageWidth * imageHeight > BRIA_AI_EDIT_MAX_PIXELS ||
      Math.max(imageWidth / imageHeight, imageHeight / imageWidth) > 2.5) {
    return fail('This image size or aspect ratio is not supported by Bria AI Edit.', 400, 'invalid_dimensions')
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
    if (!sourceBytes.length || sourceBytes.length > BRIA_AI_EDIT_MAX_IMAGE_BYTES) {
      return fail('AI Edit supports original images up to 10 MB.', 413, 'image_too_large')
    }
    const mimeType = detectObjectEraserImageType(sourceBytes)
    if (!mimeType) return fail('The selected asset is not a supported JPEG, PNG or WebP image.', 415, 'invalid_image')
    let sourceHasTransparentBackground = false
    if (mimeType === 'image/png') {
      sourceHasTransparentBackground = pngHasTransparentPixels(sourceBytes) === true
      const sourceDimensions = readBriaAiEditPngDimensions(sourceBytes)
      if (!sourceDimensions || sourceDimensions.width !== imageWidth || sourceDimensions.height !== imageHeight) {
        return fail('The selected image changed while preparing the AI edit. Please reopen the tool.', 400, 'invalid_dimensions')
      }
    }

    const userRequestsTransparentBackground = promptRequestsTransparentBackground(prompt)
    const userRequestsOpaqueBackground = promptRequestsOpaqueBackground(prompt)
    const preserveTransparentBackground = !userRequestsOpaqueBackground &&
      (sourceHasTransparentBackground || userRequestsTransparentBackground)

    // Style Customize sends the user's element as image 1 and the selected
    // style's own uploaded sample as image 2. Fibo 2 supports 1–4 reference images.
    const inputImages = [toBase64(sourceBytes)]
    let instruction = buildBriaAiEditInstruction(prompt, preserveTransparentBackground)
    if (styleId === 'sketch' || styleId === 'drawing' || styleId === '3d' || styleId === 'anime' || styleId === 'pixel-art' || styleId === 'text-art' || styleId === 'one-line' || styleId === 'realistic') {
      const styleTitle = styleId === 'realistic' ? 'Realistic' : styleId === 'one-line' ? 'One Line' : styleId === 'text-art' ? 'Text Art' : styleId === 'pixel-art' ? 'Pixel Art' : styleId === 'anime' ? 'Anime' : styleId === '3d' ? '3D' : styleId === 'drawing' ? 'Drawing' : 'Sketch'
      const referencePath = styleId === 'realistic' ? '/studio/customize/realistic/realistic-example.png' : styleId === 'one-line' ? '/studio/customize/one-line/one-line-example.webp' : styleId === 'text-art' ? '/studio/customize/text-art/text-art-example.png' : styleId === 'pixel-art'
        ? '/studio/customize/pixel-art/pixel-art-example.png'
        : styleId === 'anime'
          ? '/studio/customize/anime/anime-example.png'
          : styleId === '3d'
            ? '/studio/customize/3d/3d-example.png'
            : styleId === 'drawing'
              ? '/studio/customize/drawing/drawing-example.png'
              : '/studio/customize/sketch/sketch-example.png'
      const referenceResponse = await fetch(new URL(referencePath, request.url), { cache: 'no-store', signal: controller.signal })
      if (!referenceResponse.ok) {
        const expectedFile = styleId === 'realistic' ? 'realistic-example.png' : styleId === 'one-line' ? 'one-line-example.webp' : styleId === 'text-art' ? 'text-art-example.png' : styleId === 'pixel-art' ? 'pixel-art-example.png' : styleId === 'anime' ? 'anime-example.png' : styleId === '3d' ? '3d-example.png' : styleId === 'drawing' ? 'drawing-example.png' : 'sketch-example.png'
        const expectedFolder = styleId === 'realistic' ? 'public/studio/customize/realistic/' : styleId === 'one-line' ? 'public/studio/customize/one-line/' : styleId === 'text-art' ? 'public/studio/customize/text-art/' : styleId === 'pixel-art' ? 'public/studio/customize/pixel-art/' : styleId === 'anime' ? 'public/studio/customize/anime/' : styleId === '3d' ? 'public/studio/customize/3d/' : styleId === 'drawing' ? 'public/studio/customize/drawing/' : 'public/studio/customize/sketch/'
        return fail('The ' + styleTitle + ' example image is not uploaded yet. Add ' + expectedFile + ' to ' + expectedFolder + ' and retry.', 503, 'style_reference_missing')
      }
      const referenceBytes = new Uint8Array(await referenceResponse.arrayBuffer())
      if (!referenceBytes.length || referenceBytes.length > 10 * 1024 * 1024 || !detectObjectEraserImageType(referenceBytes)) {
        return fail('The ' + styleTitle + ' example must be a valid PNG, JPEG or WebP image up to 10 MB.', 415, 'invalid_style_reference')
      }
      inputImages.push(toBase64(referenceBytes))
      if (styleId === 'sketch') {
        instruction = [
          'Create a faithful hand-drawn pencil sketch version of image 1, using image 2 strictly as the visual style reference.',
          'Image 1 is the subject and must remain the same object, character, product, silhouette, pose, proportions, orientation, camera view and composition. Do not substitute it with the subject shown in the reference.',
          'Image 2 defines only the sketch treatment: match its pencil/ink line quality, outline character, shading, hatching, texture, contrast and illustration finish. Do not copy its subject, shape, objects or background.',
          'Preserve all meaningful details and recognizable identity from image 1. Convert the entire visible subject consistently into the sketch style; do not leave photorealistic patches.',
          'Keep the output canvas exactly the same width, height, framing and aspect ratio as image 1.',
          preserveTransparentBackground ? 'Image 1 has a transparent background. Preserve genuine alpha transparency around the complete sketched subject. Do not add paper, white, black, checkerboard or any solid backdrop. Keep all sketch strokes and subject details visible over transparency.' : 'Preserve the original background content and composition; apply the sketch treatment consistently without adding a new background.',
          'No extra text, watermark, frame, border or additional object.',
        ].join('\n\n')
      } else if (styleId === 'drawing') {
        instruction = buildBriaDrawingCustomizeInstruction(preserveTransparentBackground)
      } else if (styleId === '3d') {
        instruction = buildBriaThreeDCustomizeInstruction(preserveTransparentBackground)
      } else if (styleId === 'anime') {
        instruction = buildBriaAnimeCustomizeInstruction(preserveTransparentBackground)
      } else if (styleId === 'pixel-art') {
        instruction = buildBriaPixelArtCustomizeInstruction(preserveTransparentBackground)
      } else if (styleId === 'text-art') {
        instruction = buildBriaTextArtCustomizeInstruction(preserveTransparentBackground)
      } else if (styleId === 'one-line') {
        instruction = buildBriaOneLineCustomizeInstruction(preserveTransparentBackground)
      } else {
        instruction = buildBriaRealisticCustomizeInstruction(preserveTransparentBackground)
      }
    }

    const upstream = await fetch(BRIA_AI_EDIT_BASE_URL + BRIA_AI_EDIT_PATH, {
      method: 'POST',
      headers: { api_token: apiToken, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        images: inputImages,
        instruction,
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
        return fail('Bria returned an invalid AI-edit job response. Your original canvas is unchanged.', 502, 'invalid_provider_response', true)
      }

      const deadline = Date.now() + 34_000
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
          return fail('Could not check Bria AI-edit progress: ' + safeProviderMessage(statusPayload, mapped.message), mapped.status, mapped.code, mapped.retryable)
        }
        const status = getBriaAiEditStatus(statusPayload)
        if (status === 'COMPLETED') {
          resultUrl = getBriaAiEditResultUrl(statusPayload)
          if (!resultUrl) return fail('Bria completed the AI edit but did not return a valid image URL. Your canvas is unchanged.', 502, 'invalid_provider_response', true)
          break
        }
        if (status === 'ERROR') {
          return fail('Bria AI edit failed: ' + (getBriaAiEditJobError(statusPayload) || 'The provider could not process this image.'), 422, 'job_failed')
        }
        if (status === 'UNKNOWN' || !status) {
          return fail('Bria could not find the AI-edit job. Your canvas is unchanged; please try again.', 502, 'job_unknown', true)
        }
      }
    }

    if (!resultUrl) return fail('Bria is still processing this image. Your canvas is unchanged; please try again.', 504, 'request_timeout', true)

    const resultResponse = await fetch(resultUrl, { cache: 'no-store', redirect: 'error', signal: controller.signal })
    if (!resultResponse.ok) return fail('Bria finished the AI edit but its image could not be downloaded. Please try again.', 502, 'result_download_failed', true)
    const outputBytes = new Uint8Array(await resultResponse.arrayBuffer())
    const outputMime = (resultResponse.headers.get('content-type') || '').split(';')[0].trim().toLowerCase()
    const outputDimensions = readBriaAiEditPngDimensions(outputBytes)
    // Fibo 2 may return a valid edited PNG at a different resolution/aspect ratio.
    // The editor already composites the generated image onto a canvas at the
    // original source dimensions, so reject malformed/oversized files, not
    // legitimate provider output dimensions.
    if (!outputBytes.length || outputBytes.length > BRIA_AI_EDIT_MAX_OUTPUT_BYTES ||
        outputMime !== 'image/png' || !outputDimensions ||
        outputDimensions.width < 64 || outputDimensions.height < 64 ||
        outputDimensions.width * outputDimensions.height > BRIA_AI_EDIT_MAX_PIXELS * 2) {
      return fail('Bria did not return a valid, supported PNG image. Your canvas is unchanged.', 502, 'invalid_provider_response')
    }

    let finalOutputBytes = outputBytes
    const mustReturnTransparent = preserveTransparentBackground

    // Fibo 2 does not document preserve_alpha and may leave an opaque backdrop
    // even when a few pixels already have alpha. Whenever transparency is
    // required, run RMBG3 and verify the returned PNG has real transparent pixels.
    if (mustReturnTransparent) {
      const cutoutSubmissionResponse = await fetch(BRIA_IMAGE_API_BASE_URL + BRIA_BACKGROUND_REMOVE_PATH, {
        method: 'POST',
        headers: { api_token: apiToken, 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ image: toBase64(outputBytes), model: BRIA_BACKGROUND_MODEL, preserve_alpha: true, sync: false }),
        cache: 'no-store',
        signal: controller.signal,
      })
      const cutoutSubmission = await readJson(cutoutSubmissionResponse)
      if (!cutoutSubmissionResponse.ok) {
        const mapped = mapBriaAiEditError(cutoutSubmissionResponse.status)
        return fail('AI edit finished, but transparent-background processing failed: ' + safeProviderMessage(cutoutSubmission, mapped.message), mapped.status, mapped.code, mapped.retryable)
      }
      const cutoutRequestId = getBriaRequestId(cutoutSubmission)
      if (!cutoutRequestId) return fail('Bria did not start transparent-background processing. Your original canvas is unchanged.', 502, 'invalid_provider_response', true)

      let cutoutUrl: string | null = null
      const cutoutDeadline = Date.now() + 18_000
      while (Date.now() < cutoutDeadline) {
        await new Promise(resolve => setTimeout(resolve, 1_200))
        const statusResponse = await fetch(BRIA_IMAGE_API_BASE_URL + BRIA_STATUS_PATH + '/' + encodeURIComponent(cutoutRequestId), {
          method: 'GET',
          headers: { api_token: apiToken, Accept: 'application/json' },
          cache: 'no-store',
          signal: controller.signal,
        })
        const statusPayload = await readJson(statusResponse)
        if (!statusResponse.ok) {
          const mapped = mapBriaAiEditError(statusResponse.status)
          return fail('Could not check transparent-background progress: ' + safeProviderMessage(statusPayload, mapped.message), mapped.status, mapped.code, mapped.retryable)
        }
        const status = getBriaJobStatus(statusPayload)
        if (status === 'COMPLETED') {
          cutoutUrl = getBriaBackgroundResultUrl(statusPayload)
          break
        }
        if (status === 'ERROR') return fail('Bria could not preserve the transparent background: ' + (getBriaJobError(statusPayload) || 'Background processing failed.'), 422, 'transparency_processing_failed')
        if (status === 'UNKNOWN' || !status) return fail('Bria could not find the transparency-processing job. Your original canvas is unchanged.', 502, 'job_unknown', true)
      }
      if (!cutoutUrl) return fail('Transparent-background processing took too long. Your original canvas is unchanged; please try again.', 504, 'transparency_timeout', true)

      const cutoutResponse = await fetch(cutoutUrl, { cache: 'no-store', redirect: 'error', signal: controller.signal })
      if (!cutoutResponse.ok) return fail('Bria created the transparent image but it could not be downloaded.', 502, 'result_download_failed', true)
      const cutoutBytes = new Uint8Array(await cutoutResponse.arrayBuffer())
      const cutoutMime = (cutoutResponse.headers.get('content-type') || '').split(';')[0].trim().toLowerCase()
      if (!cutoutBytes.length || cutoutBytes.length > BRIA_AI_EDIT_MAX_OUTPUT_BYTES || cutoutMime !== 'image/png' ||
          !readBriaAiEditPngDimensions(cutoutBytes) || pngHasTransparentPixels(cutoutBytes) !== true) {
        return fail('Bria did not return a PNG with real transparent pixels. Your original canvas is unchanged.', 502, 'transparency_not_verified')
      }
      finalOutputBytes = cutoutBytes
    }

    const outputBuffer = finalOutputBytes.buffer.slice(finalOutputBytes.byteOffset, finalOutputBytes.byteOffset + finalOutputBytes.byteLength) as ArrayBuffer
    return new NextResponse(outputBuffer, {
      status: 200,
      headers: {
        ...NO_STORE,
        'Content-Type': 'image/png',
        'Content-Length': String(finalOutputBytes.length),
        'X-Studio-AI-Edit-Transparency': mustReturnTransparent ? 'verified' : 'source-default',
        'X-Studio-AI-Edit-Provider': 'bria-fibo2',
      },
    })
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      return fail('Bria took too long to edit this image. Your canvas is unchanged; please try again.', 504, 'request_timeout', true)
    }
    return fail('Could not prepare the original image for Bria AI Edit. Your canvas is unchanged.', 500, 'image_preparation_failed')
  } finally {
    clearTimeout(timeout)
  }
}
