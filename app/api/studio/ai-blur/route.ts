import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { detectObjectEraserImageType } from '@/lib/studio/object-eraser'
import { BRIA_AI_EDIT_BASE_URL, BRIA_AI_EDIT_MAX_IMAGE_BYTES, BRIA_AI_EDIT_MAX_MASK_BYTES, BRIA_AI_EDIT_MAX_PIXELS, readBriaAiEditPngDimensions } from '@/lib/studio/bria-ai-edit'

export const runtime = 'nodejs'
export const maxDuration = 60
const NO_STORE = { 'Cache-Control': 'no-store, max-age=0' }
const fail = (message: string, status: number, code: string) => NextResponse.json({ ok: false, error: message, code }, { status, headers: NO_STORE })
const toBase64 = (bytes: Uint8Array) => Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('base64')
async function readJson(response: Response): Promise<any> { try { return await response.json() } catch { return null } }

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
  const maskFile = form.get('mask')
  const parts = storagePath.split('/')
  if (!projectId || projectId.length > 100 || parts.length !== 3 || parts[0] !== user.id || parts[1] !== projectId || parts.some(p => !p || p === '.' || p === '..' || p.includes('\\'))) return fail('The selected image does not belong to this Studio project.', 403, 'invalid_asset')
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width < 64 || height < 64 || width * height > BRIA_AI_EDIT_MAX_PIXELS || Math.max(width / height, height / width) > 2.5) return fail('This image size is not supported by AI Blur.', 400, 'invalid_dimensions')
  if (!(maskFile instanceof File) || maskFile.type !== 'image/png' || !maskFile.size || maskFile.size > BRIA_AI_EDIT_MAX_MASK_BYTES) return fail('The brush mask is invalid or too large.', 400, 'invalid_mask')
  const brushMask = new Uint8Array(await maskFile.arrayBuffer())
  const brushDimensions = readBriaAiEditPngDimensions(brushMask)
  if (!brushDimensions || brushDimensions.width !== width || brushDimensions.height !== height) return fail('The brush mask dimensions do not match the selected image.', 400, 'invalid_mask')

  const { data: signed, error: signedError } = await supabase.storage.from('studio-projects').createSignedUrl(storagePath, 300)
  if (signedError || !signed?.signedUrl) return fail('Could not securely load the selected Studio image.', 400, 'asset_unavailable')
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 55_000)
  try {
    const sourceResponse = await fetch(signed.signedUrl, { cache: 'no-store', signal: controller.signal })
    if (!sourceResponse.ok) return fail('Could not load the original image.', 400, 'asset_unavailable')
    const sourceBytes = new Uint8Array(await sourceResponse.arrayBuffer())
    if (!sourceBytes.length || sourceBytes.length > BRIA_AI_EDIT_MAX_IMAGE_BYTES) return fail('AI Blur supports images up to 10 MB.', 413, 'image_too_large')
    if (!detectObjectEraserImageType(sourceBytes)) return fail('The selected asset is not a supported JPEG, PNG or WebP image.', 415, 'invalid_image')
    if (detectObjectEraserImageType(sourceBytes) === 'image/png') {
      const dimensions = readBriaAiEditPngDimensions(sourceBytes)
      if (!dimensions || dimensions.width !== width || dimensions.height !== height) return fail('The selected image dimensions changed. Reopen AI Blur and retry.', 400, 'invalid_dimensions')
    }

    // Bria segmentation identifies real object boundaries. Do not call Fibo image-edit:
    // its masked regions are regenerated and can replace/change the selected object.
    const segmentationResponse = await fetch(BRIA_AI_EDIT_BASE_URL + '/v2/image/segment/all_masks', {
      method: 'POST',
      headers: { api_token: token, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ image: toBase64(sourceBytes), sync: true }),
      cache: 'no-store',
      signal: controller.signal,
    })
    const segmentation = await readJson(segmentationResponse)
    if (!segmentationResponse.ok) return fail('Bria could not identify the selected object. Please try brushing over it again.', segmentationResponse.status === 429 ? 429 : 502, 'segmentation_failed')
    const masks = Array.isArray(segmentation?.result?.masks) ? segmentation.result.masks : Array.isArray(segmentation?.masks) ? segmentation.masks : []
    if (!masks.length) return fail('Bria could not identify an object in this image. Try a clearer brush selection.', 422, 'no_segments')

    const candidates: Array<{ id: number; area: number; confidence: number; pngBase64: string }> = []
    let totalBytes = 0
    for (const item of masks.slice(0, 48)) {
      const url = typeof item?.image_url === 'string' ? item.image_url : ''
      let parsed: URL
      try { parsed = new URL(url) } catch { continue }
      if (parsed.protocol !== 'https:' || !/(^|\\.)bria\\.ai$/i.test(parsed.hostname)) continue
      const maskResponse = await fetch(parsed.toString(), { cache: 'no-store', redirect: 'error', signal: controller.signal })
      if (!maskResponse.ok) continue
      const bytes = new Uint8Array(await maskResponse.arrayBuffer())
      if (!bytes.length || bytes.length > 4 * 1024 * 1024) continue
      const dimensions = readBriaAiEditPngDimensions(bytes)
      if (!dimensions || dimensions.width !== width || dimensions.height !== height) continue
      totalBytes += bytes.length
      if (totalBytes > 10 * 1024 * 1024) break
      candidates.push({ id: Number(item.id) || candidates.length + 1, area: Number(item.area) || 0, confidence: Number(item.confidence) || 0, pngBase64: toBase64(bytes) })
    }
    if (!candidates.length) return fail('Bria did not return usable object masks for this image.', 502, 'invalid_segments')
    return NextResponse.json({ ok: true, width, height, masks: candidates }, { status: 200, headers: { ...NO_STORE, 'Content-Type': 'application/json' } })
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') return fail('Bria object detection took too long. Your original image is unchanged.', 504, 'request_timeout')
    return fail('Could not prepare Bria object detection. Your original image is unchanged.', 500, 'image_preparation_failed')
  } finally { clearTimeout(timeout) }
}
