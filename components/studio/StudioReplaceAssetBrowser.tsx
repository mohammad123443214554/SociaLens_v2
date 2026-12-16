'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, LoaderCircle, Search, Sparkles, X } from 'lucide-react'

type Asset = {
  id: string
  title: string
  kind: 'image'
  previewUrl: string
  assetUrl: string
  sourceUrl: string
}
type Metadata = { asset_number: number; title: string; description: string; tags: string[]; search_text: string }
type LibraryResponse = { ok: boolean; metadata?: Metadata[]; error?: string }

const TOTAL_ELEMENTS = 2500
const PAGE_SIZE = 18
const INDEX_BATCH_SIZE = 6
const LIBRARY_BASE = 'https://socialens-elements.pages.dev'
const RECENT_KEY = 'socialens-studio-replace-recent-v2'

const CURATED_ASSET_NAMES: Record<number, string> = {
  356: 'Aperonix Logo',
  670: 'SociaLens Logo',
  357: 'Bloomei Logo',
  358: 'Aura Logo',
}
const CURATED_SEARCH_GROUPS = [
  { numbers: [356, 670], terms: ['socialens', 'socia lens', 'aperonix', 'sl', 'logo', 'logos', 'social media', 'socialmedia', 'brand'] },
  { numbers: [357, 358], terms: ['bloomei', 'bloomie', 'aura', 'ba', 'bloomei and aura', 'bloomei & aura', 'bloomie and aura', 'bloomie & aura'] },
]

function makeAsset(number: number, metadata?: Metadata): Asset {
  const url = LIBRARY_BASE + '/graphic-' + number + '.png'
  return { id: 'socialens-graphic-' + number, title: CURATED_ASSET_NAMES[number] || metadata?.title || 'Graphic ' + number, kind: 'image', previewUrl: url, assetUrl: url, sourceUrl: url }
}

function rankAsset(number: number, metadata: Metadata | undefined, query: string) {
  if (!query.trim()) return 0
  const normalized = query.toLowerCase().replace(/[^a-z0-9&\\s]/g, ' ').replace(/\\s+/g, ' ').trim()
  const curated = CURATED_SEARCH_GROUPS.find(group =>
    group.terms.some(term => normalized === term || normalized.includes(term) || term.includes(normalized))
  )
  if (curated?.numbers.includes(number)) return 10000
  if (!metadata) return 0
  const terms = normalized.split(/\\s+/).filter(Boolean)
  const title = metadata.title.toLowerCase()
  const tags = metadata.tags.map(tag => tag.toLowerCase())
  const description = metadata.description.toLowerCase()
  const haystack = metadata.search_text.toLowerCase()
  let score = 0
  for (const term of terms) {
    if (title === term) score += 100
    else if (title.startsWith(term)) score += 55
    else if (title.includes(term)) score += 35
    if (tags.some(tag => tag === term)) score += 30
    else if (tags.some(tag => tag.includes(term))) score += 20
    if (description.includes(term)) score += 8
    if (haystack.includes(term)) score += 3
  }
  return score
}

export function StudioReplaceAssetBrowser({ onSelectAsset, importingId = null, onDedicatedViewChange }: {
  category?: string
  query?: string
  onSelectAsset: (asset: Asset) => Promise<void>
  importingId?: string | null
  onDedicatedViewChange?: (open: boolean) => void
}) {
  const [recent, setRecent] = useState<Asset[]>([])
  const [metadata, setMetadata] = useState<Record<number, Metadata>>({})
  const [query, setQuery] = useState('')
  const [dedicated, setDedicated] = useState(false)
  const [viewMode, setViewMode] = useState<'recent' | 'more'>('more')
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE)
  const [loadingLibrary, setLoadingLibrary] = useState(false)
  const [metadataLoaded, setMetadataLoaded] = useState(false)
  const [indexing, setIndexing] = useState(false)
  const [error, setError] = useState('')
  const [importError, setImportError] = useState('')
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const indexQueueRef = useRef(false)
  const initialIndexStartedRef = useRef(false)
  const indexCursorRef = useRef(1)

  useEffect(() => {
    try {
      const parsed = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]')
      setRecent(Array.isArray(parsed) ? parsed.slice(0, 30) : [])
    } catch { setRecent([]) }
  }, [])

  const remember = useCallback((asset: Asset) => {
    setRecent(current => {
      const next = [asset, ...current.filter(item => item.id !== asset.id)].slice(0, 30)
      try { localStorage.setItem(RECENT_KEY, JSON.stringify(next)) } catch {}
      return next
    })
  }, [])

  const choose = useCallback(async (asset: Asset) => {
    if (importingId) return
    setImportError('')
    try { await onSelectAsset(asset); remember(asset) }
    catch (cause) { setImportError(cause instanceof Error ? cause.message : 'Could not import this element.') }
  }, [importingId, onSelectAsset, remember])

  const removeRecent = (id: string) => {
    setRecent(current => {
      const next = current.filter(asset => asset.id !== id)
      try { localStorage.setItem(RECENT_KEY, JSON.stringify(next)) } catch {}
      return next
    })
  }

  const loadMetadata = useCallback(async () => {
    setLoadingLibrary(true)
    setError('')
    try {
      const response = await fetch('/api/studio/replace/library', { cache: 'no-store' })
      const data = await response.json() as LibraryResponse
      if (!response.ok || !data.ok) throw new Error(data.error || 'Could not load the graphic library.')
      const next: Record<number, Metadata> = {}
      for (const item of data.metadata || []) next[item.asset_number] = item
      setMetadata(next)
      setMetadataLoaded(true)
      const firstMissing = Array.from({ length: TOTAL_ELEMENTS }, (_, i) => i + 1).find(n => !next[n])
      indexCursorRef.current = firstMissing || TOTAL_ELEMENTS + 1
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not load saved search labels.')
    } finally { setLoadingLibrary(false) }
  }, [])

  const indexNextBatch = useCallback(async () => {
    if (indexQueueRef.current || Object.keys(metadata).length >= TOTAL_ELEMENTS) return
    indexQueueRef.current = true
    setIndexing(true)
    try {
      let next = indexCursorRef.current
      const numbers: number[] = []
      while (next <= TOTAL_ELEMENTS && numbers.length < INDEX_BATCH_SIZE) {
        if (!metadata[next]) numbers.push(next)
        next += 1
      }
      if (!numbers.length) { indexCursorRef.current = TOTAL_ELEMENTS + 1; return }
      const response = await fetch('/api/studio/replace/library', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ numbers }),
      })
      const data = await response.json() as LibraryResponse
      if (!response.ok || !data.ok) throw new Error(data.error || 'AI indexing could not continue.')
      const received = data.metadata || []
      if (received.length) {
        setMetadata(current => {
          const updated = { ...current }
          for (const item of received) updated[item.asset_number] = item
          return updated
        })
      }
      indexCursorRef.current = Math.max(indexCursorRef.current, ...numbers) + 1
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'AI indexing could not continue.')
    } finally {
      indexQueueRef.current = false
      setIndexing(false)
    }
  }, [metadata])

  useEffect(() => {
    if (dedicated && viewMode === 'more') void loadMetadata()
  }, [dedicated, viewMode, loadMetadata])

  useEffect(() => { onDedicatedViewChange?.(dedicated) }, [dedicated, onDedicatedViewChange])
  useEffect(() => {
    if (dedicated && viewMode === 'more' && metadataLoaded && Object.keys(metadata).length === 0 && !loadingLibrary && !initialIndexStartedRef.current) {
      initialIndexStartedRef.current = true
      void indexNextBatch()
    }
  }, [dedicated, viewMode, metadataLoaded, metadata, loadingLibrary, indexNextBatch])

  // Keep indexing the remaining library in small, resumable batches while More elements is open.
  // Saved rows are reused on later visits, so already-indexed PNGs are never analyzed again.
  useEffect(() => {
    if (!dedicated || viewMode !== 'more' || !metadataLoaded || loadingLibrary || indexing || Object.keys(metadata).length >= TOTAL_ELEMENTS || error) return
    const timer = window.setTimeout(() => { void indexNextBatch() }, 1500)
    return () => window.clearTimeout(timer)
  }, [dedicated, viewMode, metadataLoaded, loadingLibrary, indexing, metadata, error, indexNextBatch])

  const allAssets = useMemo(() => Array.from({ length: TOTAL_ELEMENTS }, (_, i) => makeAsset(i + 1, metadata[i + 1])), [metadata])
  const orderedAssets = useMemo(() => {
    if (!query.trim()) return allAssets
    return [...allAssets].sort((a, b) => {
      const aNumber = Number(a.id.slice(a.id.lastIndexOf('-') + 1))
      const bNumber = Number(b.id.slice(b.id.lastIndexOf('-') + 1))
      const score = rankAsset(bNumber, metadata[bNumber], query.trim()) - rankAsset(aNumber, metadata[aNumber], query.trim())
      return score || aNumber - bNumber
    })
  }, [allAssets, metadata, query])
  const visibleAssets = orderedAssets.slice(0, visibleCount)
  const matchingCount = query.trim()
    ? allAssets.filter(asset => rankAsset(Number(asset.id.slice(asset.id.lastIndexOf('-') + 1)), metadata[Number(asset.id.slice(asset.id.lastIndexOf('-') + 1))], query.trim()) > 0).length
    : TOTAL_ELEMENTS

  const handleScroll = () => {
    const node = scrollRef.current
    if (node && node.scrollHeight - node.scrollTop - node.clientHeight < 520) {
      setVisibleCount(current => Math.min(TOTAL_ELEMENTS, current + PAGE_SIZE))
      if (!loadingLibrary && !indexing && Object.keys(metadata).length < TOTAL_ELEMENTS) void indexNextBatch()
    }
  }

  const renderAsset = (asset: Asset) => (
    <button key={asset.id} type="button" onClick={() => void choose(asset)} disabled={Boolean(importingId)}
      title={asset.title} aria-label={'Use ' + asset.title}
      className="group relative h-full w-full aspect-square min-w-0 overflow-hidden rounded-lg border border-white/[0.08] bg-[linear-gradient(45deg,#24252d_25%,transparent_25%),linear-gradient(-45deg,#24252d_25%,transparent_25%),linear-gradient(45deg,transparent_75%,#24252d_75%),linear-gradient(-45deg,transparent_75%,#24252d_75%)] bg-[length:16px_16px] bg-[position:0_0,0_8px,8px_-8px,-8px_0px] transition hover:border-fuchsia-400/70 hover:ring-1 hover:ring-fuchsia-400/50 disabled:opacity-50">
      <img src={asset.previewUrl} alt={asset.title} loading={dedicated ? "eager" : "lazy"} decoding="async" fetchPriority="low" className="h-full w-full object-contain p-1 transition-opacity duration-150 group-hover:scale-105" />
      {importingId === asset.id && <span className="absolute inset-0 flex items-center justify-center bg-black/60"><LoaderCircle className="h-5 w-5 animate-spin text-white" /></span>}
    </button>
  )

  if (dedicated) return <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
    <div className="flex shrink-0 items-center gap-2 border-b border-white/[0.08] px-3 py-2">
      <button type="button" onClick={() => { setDedicated(false); setQuery(''); setVisibleCount(PAGE_SIZE) }} aria-label="Back to Replace panel" className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-400 hover:bg-white/[0.07] hover:text-white"><ArrowLeft className="h-4 w-4" /></button>
      {viewMode === 'more' ? <label className="flex h-8 min-w-0 flex-1 items-center gap-2 rounded-md border border-white/10 bg-white/[0.045] px-2.5 focus-within:border-fuchsia-400/50">
        <Search className="h-3.5 w-3.5 shrink-0 text-slate-500" />
        <input value={query} onChange={event => { setQuery(event.target.value); setVisibleCount(PAGE_SIZE); if (scrollRef.current) scrollRef.current.scrollTop = 0 }} placeholder="Search 2,500 elements" aria-label="Search graphic elements" className="h-full min-w-0 flex-1 bg-transparent text-[10px] text-white outline-none placeholder:text-slate-500" />
        {query && <button type="button" onClick={() => { setQuery(''); setVisibleCount(PAGE_SIZE) }} aria-label="Clear search" className="text-slate-400 hover:text-white"><X className="h-3.5 w-3.5" /></button>}
      </label> : <h3 className="text-[11px] font-semibold text-white">Recently used</h3>}
    </div>
    <div ref={scrollRef} onScroll={viewMode === 'more' ? handleScroll : undefined} className="min-h-0 flex-1 overflow-y-auto px-3 py-3 [scrollbar-width:thin] [scrollbar-color:rgba(168,85,247,.45)_transparent]">
      {viewMode === 'recent' ? <div className="grid grid-cols-3 gap-2">{recent.map(asset => <div key={asset.id} className="aspect-square min-w-0">{renderAsset(asset)}</div>)}</div> : <>
      <div className="mb-2 text-[9px] text-slate-400">{query.trim() ? matchingCount + ' matching elements' : 'Browse elements'}</div>
      <div className="grid grid-cols-3 gap-2">{visibleAssets.map(asset => <div key={asset.id} className="aspect-square min-w-0">{renderAsset(asset)}</div>)}</div>
      {(loadingLibrary || indexing) && <div className="flex items-center justify-center gap-2 py-4 text-[9px] text-slate-400"><LoaderCircle className="h-3.5 w-3.5 animate-spin" />{indexing ? 'AI is learning element names and tags…' : 'Loading saved element labels…'}</div>}
      {error && <p role="status" className="py-2 text-center text-[9px] text-amber-300">{error}</p>}
      {visibleCount < TOTAL_ELEMENTS && <p className="py-3 text-center text-[9px] text-slate-500">Scroll to load more elements</p>}
      </>}
    </div>
  </div>

  return <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
    {importError && <p role="alert" className="mb-2 text-[9px] text-red-300">{importError}</p>}
    <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3">
      <section className="mb-5">
        <div className="mb-2 flex items-center justify-between">
          <h3 className="text-[12px] font-semibold text-slate-100">Recently</h3>
          <button type="button" onClick={() => { setViewMode('recent'); setDedicated(true) }} className="text-[10px] font-semibold text-slate-300 hover:text-white">See more</button>
        </div>
        {recent.length ? <div className="flex gap-2 overflow-x-auto pb-2">
          {recent.slice(0, 10).map(asset => <div key={asset.id} className="group/recent relative h-[84px] w-[84px] shrink-0">
            {renderAsset(asset)}
            <button type="button" onClick={() => removeRecent(asset.id)} aria-label={'Remove ' + asset.title + ' from Recently'} className="absolute right-1 top-1 z-10 flex h-5 w-5 items-center justify-center rounded-full border border-white/20 bg-black/75 text-white hover:bg-red-600"><X className="h-3 w-3" /></button>
          </div>)}
        </div> : <div className="flex h-[58px] items-center gap-2 text-[10px] text-slate-500"><Sparkles className="h-4 w-4" />Your recently used elements will appear here</div>}
      </section>
      <section className="mb-2">
        <div className="mb-2 flex items-center justify-between">
          <h3 className="text-[12px] font-semibold text-slate-100">More elements</h3>
          <button type="button" onClick={() => { setViewMode('more'); setDedicated(true); setVisibleCount(PAGE_SIZE) }} className="text-[10px] font-semibold text-slate-300 hover:text-white">See more</button>
        </div>
        <div className="flex gap-2 overflow-x-auto pb-2">{Array.from({ length: 10 }, (_, i) => makeAsset(i + 1, metadata[i + 1])).map(asset => <div key={asset.id} className="h-[84px] w-[84px] shrink-0">{renderAsset(asset)}</div>)}</div>
      </section>
    </div>
  </div>
}
