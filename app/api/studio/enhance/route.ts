import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { detectObjectEraserImageType } from '@/lib/studio/object-eraser'
import { pngHasTransparentPixels } from '@/lib/studio/png-alpha'
import { BRIA_AI_EDIT_BASE_URL, BRIA_AI_EDIT_MAX_IMAGE_BYTES, BRIA_AI_EDIT_MAX_OUTPUT_BYTES, BRIA_AI_EDIT_STATUS_PATH, getBriaAiEditJobError, getBriaAiEditRequestId, getBriaAiEditResultUrl, getBriaAiEditStatus, mapBriaAiEditError, readBriaAiEditPngDimensions } from '@/lib/studio/bria-ai-edit'
import { BRIA_UPSCALE_EXACT_PATH, BRIA_UPSCALE_FACTOR, BRIA_UPSCALE_INPUT_SHARPNESS, BRIA_UPSCALE_MAX_OUTPUT_PIXELS } from '@/lib/studio/bria-upscale-exact'

export const runtime = 'nodejs'
export const maxDuration = 60
const NO_STORE = { 'Cache-Control': 'no-store, max-age=0' }
const fail = (message: string, status: number, code: string, retryable = false) =>
  NextResponse.json({ ok: false, error: message, code, retryable }, { status, headers: NO_STORE })

function toBase64(bytes: Uint8Array) {
  return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('base64')
}
async function readJson(response: Response): Promise<unknown> {
  try { return await response.json() } catch { return null }
}
function safeMessage(payload: unknown, fallback: string) {
  if (!payload || typeof payload !== 'object') return fallback
  const record = payload as Record<string, unknown>
  const error = record.error
  const value = error && typeof error === 'object'
    ? (typeof (error as Record<string, unknown>).details === 'string' ? (error as Record<string, unknown>).details : (error as Record<string, unknown>).message)
    : record.message
  return (typeof value === 'string' ? value : fallback)
    .replace(/https?:\/\/\S+/g, '[provider URL]')
    .replace(/(?:api[_-]?token|api[_-]?key|authorization)[=: ]+[^&\s,]+/gi, '[redacted]')
    .slice(0, 400)
}

export async function POST(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user }, error: authError } = await supabase.auth.getUser()
  if (authError || !user) return fail('Please sign in to use Enhance.', 401, 'unauthorized')
  const token = process.env.BRIA_API_TOKEN?.trim()
  if (!token) return fail('Bria is not configured. Add BRIA_API_TOKEN to Vercel.', 503, 'not_configured')
  if (Number(request.headers.get('content-length') || 0) > 64 * 1024) return fail('Enhance request is too large.', 413, 'request_too_large')

  let form: FormData
  try { form = await request.formData() } catch { return fail('Could not read the Enhance request.', 400, 'invalid_request') }
  const projectId = String(form.get('projectId') || '')
  const storagePath = String(form.get('storagePath') || '')
  const parts = storagePath.split('/')
  if (!projectId || projectId.length > 100 || parts.length !== 3 || parts[0] !== user.id || parts[1] !== projectId ||
      parts.some(part => !part || part === '.' || part === '..' || part.includes('\\'))) {
    return fail('The selected image does not belong to this Studio project.', 403, 'invalid_asset')
  }
  const { data: signed, error: signedError } = await supabase.storage.from('studio-projects').createSignedUrl(storagePath, 300)
  if (signedError || !signed?.signedUrl) return fail('Could not securely prepare the selected image.', 400, 'asset_unavailable')

  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 55_000)
  try {
    const sourceResponse = await fetch(signed.signedUrl, { cache: 'no-store', signal: controller.signal })
    if (!sourceResponse.ok) return fail('Could not load the original Studio image.', 400, 'asset_unavailable')
    const source = new Uint8Array(await sourceResponse.arrayBuffer())
    if (!source.length || source.length > BRIA_AI_EDIT_MAX_IMAGE_BYTES) return fail('Enhance supports images up to 10 MB.', 413, 'image_too_large')
    const mime = detectObjectEraserImageType(source)
    if (!mime) return fail('Use a valid JPEG, PNG or WebP image.', 415, 'invalid_image')
    const sourceHasAlpha = mime === 'image/png' && pngHasTransparentPixels(source) === true

    // Upscale Exact is fidelity-first: it redraws fine detail while keeping source
    // content/colour, and carries the PNG alpha channel into the upscaled output.
    const submissionResponse = await fetch(BRIA_AI_EDIT_BASE_URL + BRIA_UPSCALE_EXACT_PATH, {
      method: 'POST',
      headers: { api_token: token, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ image: toBase64(source), upscale_factor: BRIA_UPSCALE_FACTOR, input_sharpness: BRIA_UPSCALE_INPUT_SHARPNESS, preserve_alpha: true, output_type: 'png' }),
      cache: 'no-store',
      signal: controller.signal,
    })
    const submission = await readJson(submissionResponse)
    if (!submissionResponse.ok) {
      const mapped = mapBriaAiEditError(submissionResponse.status)
      return fail(safeMessage(submission, mapped.message), mapped.status, mapped.code, mapped.retryable)
    }
    let resultUrl = getBriaAiEditResultUrl(submission)
    if (!resultUrl) {
      const requestId = getBriaAiEditRequestId(submission)
      if (!requestId) return fail('Bria returned an invalid Enhance job response. Original image is unchanged.', 502, 'invalid_provider_response', true)
      const deadline = Date.now() + 48_000
      while (Date.now() < deadline) {
        await new Promise(resolve => setTimeout(resolve, 1_500))
        const statusResponse = await fetch(BRIA_AI_EDIT_BASE_URL + BRIA_AI_EDIT_STATUS_PATH + '/' + encodeURIComponent(requestId), {
          headers: { api_token: token, Accept: 'application/json' }, cache: 'no-store', signal: controller.signal,
        })
        const statusPayload = await readJson(statusResponse)
        if (!statusResponse.ok) {
          const mapped = mapBriaAiEditError(statusResponse.status)
          return fail(safeMessage(statusPayload, mapped.message), mapped.status, mapped.code, mapped.retryable)
        }
        const status = getBriaAiEditStatus(statusPayload)
        if (status === 'COMPLETED') { resultUrl = getBriaAiEditResultUrl(statusPayload); break }
        if (status === 'ERROR') return fail('Enhance failed: ' + (getBriaAiEditJobError(statusPayload) || 'Bria could not process this image.'), 422, 'job_failed')
        if (status === 'UNKNOWN' || !status) return fail('Bria could not find the Enhance job. Original image is unchanged.', 502, 'job_unknown', true)
      }
    }
    if (!resultUrl) return fail('Enhance is taking longer than expected. Original image is unchanged; please retry.', 504, 'request_timeout', true)

    const resultResponse = await fetch(resultUrl, { cache: 'no-store', redirect: 'error', signal: controller.signal })
    if (!resultResponse.ok) return fail('Bria finished Enhance but the image could not be downloaded.', 502, 'result_download_failed', true)
    const output = new Uint8Array(await resultResponse.arrayBuffer())
    const outputMime = (resultResponse.headers.get('content-type') || '').split(';')[0].trim().toLowerCase()
    const dimensions = readBriaAiEditPngDimensions(output)
    if (!output.length || output.length > BRIA_AI_EDIT_MAX_OUTPUT_BYTES || outputMime !== 'image/png' ||
        !dimensions || dimensions.width < 1 || dimensions.height < 1 || dimensions.width * dimensions.height > BRIA_UPSCALE_MAX_OUTPUT_PIXELS) {
      return fail('Bria did not return a valid enhanced PNG image.', 502, 'invalid_provider_response')
    }
    if (sourceHasAlpha && pngHasTransparentPixels(output) !== true) {
      return fail('Bria did not preserve the original transparent background. Original image is unchanged.', 502, 'transparency_not_preserved')
    }
    const buffer = output.buffer.slice(output.byteOffset, output.byteOffset + output.byteLength) as ArrayBuffer
    return new NextResponse(buffer, { status: 200, headers: { ...NO_STORE, 'Content-Type': 'image/png', 'Content-Length': String(output.length), 'X-Studio-Enhance-Provider': 'bria-upscale-exact', 'X-Studio-Enhance-Alpha': sourceHasAlpha ? 'verified' : 'not-required' } })
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') return fail('Enhance took too long. Original image is unchanged; please try again.', 504, 'request_timeout', true)
    return fail('Could not prepare the original image for Enhance. Original image is unchanged.', 500, 'image_preparation_failed')
  } finally { clearTimeout(timeout) }
}
