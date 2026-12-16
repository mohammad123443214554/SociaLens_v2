import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const LIBRARY_BASE = 'https://socialens-elements.pages.dev'
const MODEL = 'gemini-2.5-flash'
const json = (body: unknown, status = 200) => NextResponse.json(body, {
  status,
  headers: { 'Cache-Control': 'private, no-store, max-age=0' },
})

async function requireUser() {
  const supabase = await createClient()
  const { data: { user }, error } = await supabase.auth.getUser()
  return error || !user ? null : { supabase, user }
}

export async function GET() {
  const auth = await requireUser()
  if (!auth) return json({ ok: false, error: 'Please sign in to browse Studio elements.' }, 401)

  const rows: Array<{ asset_number: number; title: string; description: string; tags: string[]; search_text: string }> = []
  for (let start = 0; start < 2500; start += 1000) {
    const { data, error } = await auth.supabase
      .from('studio_element_metadata')
      .select('asset_number,title,description,tags,search_text')
      .order('asset_number', { ascending: true })
      .range(start, Math.min(start + 999, 2499))
    if (error) return json({ ok: false, error: 'Could not load the element search index.' }, 500)
    rows.push(...(data || []))
  }
  return json({ ok: true, metadata: rows, indexedCount: rows.length, total: 2500 })
}

export async function POST(request: NextRequest) {
  const auth = await requireUser()
  if (!auth) return json({ ok: false, error: 'Please sign in to index Studio elements.' }, 401)

  const apiKey = process.env.GEMINI_API_KEY?.trim()
  if (!apiKey) return json({ ok: false, error: 'The server-side Gemini API key is not configured.' }, 503)

  let body: { numbers?: unknown }
  try { body = await request.json() as { numbers?: unknown } }
  catch { return json({ ok: false, error: 'Invalid indexing request.' }, 400) }

  const numbers = Array.isArray(body.numbers)
    ? [...new Set(body.numbers.map(Number).filter(n => Number.isInteger(n) && n >= 1 && n <= 2500))].slice(0, 6)
    : []
  if (!numbers.length) return json({ ok: false, error: 'Choose up to six valid graphic numbers.' }, 400)

  const { data: existing, error: readError } = await auth.supabase
    .from('studio_element_metadata')
    .select('asset_number')
    .in('asset_number', numbers)
  if (readError) return json({ ok: false, error: 'Could not check saved element metadata.' }, 500)

  const missing = numbers.filter(n => !(existing || []).some(row => row.asset_number === n))
  if (!missing.length) return json({ ok: true, indexed: [], alreadyIndexed: numbers })

  const fetchedImages = await Promise.all(missing.map(async number => {
    try {
      const response = await fetch(LIBRARY_BASE + '/graphic-' + number + '.png', {
        signal: AbortSignal.timeout(12000),
        cache: 'force-cache',
      })
      if (!response.ok) return null
      const bytes = await response.arrayBuffer()
      if (!bytes.byteLength || bytes.byteLength > 5 * 1024 * 1024) return null
      return { number, data: Buffer.from(bytes).toString('base64') }
    } catch {
      return null
    }
  }))
  const images = fetchedImages.filter((image): image is { number: number; data: string } => image !== null)
  if (!images.length) return json({ ok: false, error: 'The Cloudflare graphic images could not be loaded.' }, 502)

  const parts: Array<Record<string, unknown>> = [{
    text: 'Analyze each transparent-background PNG graphic. For every image, identify the main visible object or subject. Return ONLY valid JSON: {"items":[{"number":1,"title":"short natural name","description":"one concise visual description","tags":["specific","searchable","visual","synonyms"]}]}. Preserve the supplied number for each image. Use accurate visible content only; do not guess brand, text, or context. Include common singular/plural names and useful synonyms in tags. Use 6-12 tags per image. Titles should be 1-5 words.',
  }]
  for (const image of images) {
    parts.push({ text: 'Image number: ' + image.number })
    parts.push({ inline_data: { mime_type: 'image/png', data: image.data } })
  }

  const aiResponse = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + MODEL + ':generateContent?key=' + encodeURIComponent(apiKey), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ role: 'user', parts }],
      generationConfig: { temperature: 0.1, responseMimeType: 'application/json' },
    }),
    signal: AbortSignal.timeout(55000),
    cache: 'no-store',
  })
  if (!aiResponse.ok) {
    const status = aiResponse.status
    return json({ ok: false, error: status === 429 ? 'AI indexing is temporarily rate-limited. Please try again shortly.' : 'AI could not analyze this batch right now.' }, status === 429 ? 429 : 502)
  }

  const aiData = await aiResponse.json() as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> }
  const raw = aiData.candidates?.[0]?.content?.parts?.map(part => part.text || '').join('') || ''
  let parsed: { items?: Array<{ number?: number; title?: string; description?: string; tags?: string[] }> }
  try {
    parsed = JSON.parse(raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, ''))
  } catch {
    return json({ ok: false, error: 'AI returned unreadable metadata. The images are still available; retry indexing.' }, 502)
  }

  const records = (parsed.items || []).flatMap(item => {
    const number = Number(item.number)
    if (!images.some(image => image.number === number)) return []
    const title = String(item.title || '').trim().slice(0, 80) || 'Graphic ' + number
    const description = String(item.description || '').trim().slice(0, 240)
    const tags = [...new Set((Array.isArray(item.tags) ? item.tags : [])
      .map(tag => String(tag).trim().toLowerCase().slice(0, 40))
      .filter(Boolean))].slice(0, 16)
    const searchText = [title, description, ...tags, 'graphic transparent png element'].join(' ').toLowerCase()
    return [{ asset_number: number, title, description, tags, search_text: searchText, model: MODEL }]
  })
  if (!records.length) return json({ ok: false, error: 'AI did not return valid image labels.' }, 502)

  const { error: saveError } = await auth.supabase
    .from('studio_element_metadata')
    .upsert(records, { onConflict: 'asset_number' })
  if (saveError) return json({ ok: false, error: 'Could not save AI-generated element metadata.' }, 500)

  return json({ ok: true, indexed: records.map(record => record.asset_number), metadata: records })
}
