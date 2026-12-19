import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { detectObjectEraserImageType } from '@/lib/studio/object-eraser'
import {
  BRIA_AI_EDIT_BASE_URL, BRIA_AI_EDIT_PATH, BRIA_AI_EDIT_MAX_IMAGE_BYTES,
  BRIA_AI_EDIT_MAX_MASK_BYTES, BRIA_AI_EDIT_MAX_PIXELS, BRIA_AI_EDIT_MAX_OUTPUT_BYTES,
  BRIA_AI_EDIT_STATUS_PATH, getBriaAiEditJobError, getBriaAiEditRequestId,
  getBriaAiEditResultUrl, getBriaAiEditStatus, mapBriaAiEditError,
  readBriaAiEditPngDimensions,
} from '@/lib/studio/bria-ai-edit'

export const runtime = 'nodejs'
export const maxDuration = 60
const NO_STORE = { 'Cache-Control': 'no-store, max-age=0' }
const fail = (message: string, status: number, code: string, retryable = false) =>
  NextResponse.json({ ok: false, error: message, code, retryable }, { status, headers: NO_STORE })
const toBase64 = (bytes: Uint8Array) => Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('base64')
async function readJson(response: Response): Promise<unknown> { try { return await response.json() } catch { return null } }
function safeMessage(payload: unknown, fallback: string) {
  if (!payload || typeof payload !== 'object') return fallback
  const r = payload as Record<string, unknown>
  const value = typeof r.message === 'string' ? r.message : typeof r.detail === 'string' ? r.detail : fallback
  return value.replace(/https?:\/\/\S+/g, '[provider URL]').replace(/(?:api[_-]?token|api[_-]?key|authorization)[=: ]+[^&\s,]+/gi, '[redacted]').slice(0, 400)
}
export async function POST(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user }, error: authError } = await supabase.auth.getUser()
  if (authError || !user) return fail('Please sign in to use AI Blur.', 401, 'unauthorized')
  const token = process.env.BRIA_API_TOKEN?.trim()
  if (!token) return fail('Bria is not configured. Add BRIA_API_TOKEN in Vercel.', 503, 'not_configured')
  if (Number(request.headers.get('content-length') || 0) > 15 * 1024 * 1024) return fail('The AI Blur request is too large.', 413, 'request_too_large')
  let form: FormData
  try { form = await request.formData() } catch { return fail('Could not read the AI Blur request.', 400, 'invalid_request') }
  const projectId = String(form.get('projectId') || '')
  const storagePath = String(form.get('storagePath') || '')
  const width = Number(form.get('imageWidth'))
  const height = Number(form.get('imageHeight'))
  const intensity = Number(form.get('intensity'))
  const maskFile = form.get('mask')
  const parts = storagePath.split('/')
  if (!projectId || projectId.length > 100 || parts.length !== 3 || parts[0] !== user.id || parts[1] !== projectId || parts.some(p => !p || p === '.' || p === '..' || p.includes('\\'))) return fail('The selected image does not belong to this Studio project.', 403, 'invalid_asset')
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width < 64 || height < 64 || width * height > BRIA_AI_EDIT_MAX_PIXELS || Math.max(width / height, height / width) > 2.5) return fail('This image size is not supported by Bria AI Blur.', 400, 'invalid_dimensions')
  if (!Number.isInteger(intensity) || intensity < 5 || intensity > 100) return fail('Choose a blur intensity between 5 and 100.', 400, 'invalid_intensity')
  if (!(maskFile instanceof File) || maskFile.type !== 'image/png' || !maskFile.size || maskFile.size > BRIA_AI_EDIT_MAX_MASK_BYTES) return fail('The brush mask is invalid or too large.', 400, 'invalid_mask')
  const maskBytes = new Uint8Array(await maskFile.arrayBuffer())
  const maskDimensions = readBriaAiEditPngDimensions(maskBytes)
  if (!maskDimensions || maskDimensions.width !== width || maskDimensions.height !== height) return fail('The brush mask dimensions do not match the selected image.', 400, 'invalid_mask')
  const { data: signed, error: signedError } = await supabase.storage.from('studio-projects').createSignedUrl(storagePath, 300)
  if (signedError || !signed?.signedUrl) return fail('Could not securely load the selected Studio image.', 400, 'asset_unavailable')
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 55_000)
  try {
    const sourceResponse = await fetch(signed.signedUrl, { cache: 'no-store', signal: controller.signal })
    if (!sourceResponse.ok) return fail('Could not load the original image.', 400, 'asset_unavailable')
    const sourceBytes = new Uint8Array(await sourceResponse.arrayBuffer())
    if (!sourceBytes.length || sourceBytes.length > BRIA_AI_EDIT_MAX_IMAGE_BYTES) return fail('AI Blur supports images up to 10 MB.', 413, 'image_too_large')
    const mime = detectObjectEraserImageType(sourceBytes)
    if (!mime) return fail('The selected asset is not a supported JPEG, PNG or WebP image.', 415, 'invalid_image')
    if (mime === 'image/png') {
      const dimensions = readBriaAiEditPngDimensions(sourceBytes)
      if (!dimensions || dimensions.width !== width || dimensions.height !== height) return fail('The selected image dimensions changed. Reopen AI Blur and retry.', 400, 'invalid_dimensions')
    }
    const upstream = await fetch(BRIA_AI_EDIT_BASE_URL + BRIA_AI_EDIT_PATH, {
      method: 'POST',
      headers: { api_token: token, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        images: [toBase64(sourceBytes)],
        mask: toBase64(maskBytes),
        instruction: [
          'TASK: Apply a realistic optical defocus blur to the one specific object the user painted over. The white mask is the user brush selection and identifies the target object; inspect the source image to understand the object, then blur that object rather than treating the brush mark as a graphic overlay.',
          'BLUR STRENGTH: The user selected intensity '+intensity+' out of 100. Match this strength: 5–20 = subtle softening, 21–40 = light blur, 41–60 = medium blur, 61–80 = strong blur, 81–100 = very strong blur. Do not ignore or reinterpret this requested strength.',
          'Apply blur to the selected object only, including its visible outline and fine details. Follow the object boundary where identifiable. Do not blur unrelated background, nearby objects, or the entire image.',
          'Preserve the selected object identity, geometry, silhouette, position, scale, colors, and composition. Only its focus/sharpness should change.',
          'Do not replace, redesign, beautify, sharpen, erase, add, remove, duplicate, recolor, warp, or otherwise transform any content.',
          'Keep all non-target pixels unchanged and keep the original image dimensions and framing.',
          'Preserve the source alpha channel exactly. Transparent pixels must remain fully transparent; never fill transparency with black, white, checkerboard, or a solid color.',
        ].join(' '),
        sync: false,
        output_type: 'png',
      }),
      cache: 'no-store',
      signal: controller.signal,
    })
    const submission = await readJson(upstream)
    if (!upstream.ok) {
      const mapped = mapBriaAiEditError(upstream.status)
      return fail('Bria AI Blur failed: ' + (upstream.status === 401 ? mapped.message : safeMessage(submission, mapped.message)), mapped.status, mapped.code, mapped.retryable)
    }
    let resultUrl = getBriaAiEditResultUrl(submission)
    if (!resultUrl) {
      const requestId = getBriaAiEditRequestId(submission)
      if (!requestId) return fail('Bria returned an invalid AI Blur job response.', 502, 'invalid_provider_response', true)
      const deadline = Date.now() + 42_000
      while (Date.now() < deadline) {
        await new Promise(resolve => setTimeout(resolve, 1500))
        const statusResponse = await fetch(BRIA_AI_EDIT_BASE_URL + BRIA_AI_EDIT_STATUS_PATH + '/' + encodeURIComponent(requestId), { headers: { api_token: token, Accept: 'application/json' }, cache: 'no-store', signal: controller.signal })
        const statusPayload = await readJson(statusResponse)
        if (!statusResponse.ok) { const mapped = mapBriaAiEditError(statusResponse.status); return fail('Could not check Bria AI Blur progress: ' + safeMessage(statusPayload, mapped.message), mapped.status, mapped.code, mapped.retryable) }
        const status = getBriaAiEditStatus(statusPayload)
        if (status === 'COMPLETED') { resultUrl = getBriaAiEditResultUrl(statusPayload); break }
        if (status === 'ERROR') return fail('Bria AI Blur failed: ' + (getBriaAiEditJobError(statusPayload) || 'The provider could not process this image.'), 422, 'job_failed')
        if (status !== 'IN_PROGRESS') return fail('Bria could not find the AI Blur job.', 502, 'job_unknown', true)
      }
    }
    if (!resultUrl) return fail('Bria is still processing this image. Your original image is unchanged; please retry.', 504, 'request_timeout', true)
    const outputResponse = await fetch(resultUrl, { cache: 'no-store', redirect: 'error', signal: controller.signal })
    if (!outputResponse.ok) return fail('Bria finished AI Blur but the result could not be downloaded.', 502, 'result_download_failed', true)
    const outputBytes = new Uint8Array(await outputResponse.arrayBuffer())
    const outputMime = (outputResponse.headers.get('content-type') || '').split(';')[0].trim().toLowerCase()
    const dimensions = readBriaAiEditPngDimensions(outputBytes)
    if (!outputBytes.length || outputBytes.length > BRIA_AI_EDIT_MAX_OUTPUT_BYTES || outputMime !== 'image/png' || !dimensions || dimensions.width !== width || dimensions.height !== height) return fail('Bria returned an invalid image or changed the image dimensions.', 502, 'invalid_provider_response')
    const buffer = outputBytes.buffer.slice(outputBytes.byteOffset, outputBytes.byteOffset + outputBytes.byteLength) as ArrayBuffer
    return new NextResponse(buffer, { status: 200, headers: { ...NO_STORE, 'Content-Type': 'image/png', 'Content-Length': String(outputBytes.length), 'X-Studio-AI-Blur-Provider': 'bria-fibo2-masked' } })
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') return fail('Bria AI Blur took too long. Your original image is unchanged.', 504, 'request_timeout', true)
    return fail('Could not prepare the image for Bria AI Blur. Your original image is unchanged.', 500, 'image_preparation_failed')
  } finally { clearTimeout(timeout) }
}
