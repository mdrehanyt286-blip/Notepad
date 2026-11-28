import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react'
import { Download, Image as ImageIcon, Loader2, Pencil, RefreshCw, Sparkles, Video, WandSparkles } from 'lucide-react'
import { Badge, Button, GlassCard, Input, SectionTitle, Select, StatusPill, Textarea } from '../components/primitives'
import { EmptyState, ErrorState, InlineError, LoadingState } from '../components/States'
import { useToast } from '../components/Toast'
import { api, apiUrl, downloadFile, humanError, uploadTo } from '../lib/api'
import type { MediaItem, ModelsResponse, ToolInfo } from '../lib/types'
import { cn, formatDate } from '../lib/utils'

type Kind = 'image' | 'video'

function mediaSrc(item: MediaItem): string {
  const absolute = (value: unknown) => typeof value === 'string' && value
    ? (value.startsWith('/api/') ? apiUrl(value.slice(4)) : value)
    : ''
  return absolute(item.url) || absolute(item.thumbnail_url) || apiUrl(`/media/${item.id}/download`)
}

export function MediaPage() {
  const toast = useToast()
  const [kind, setKind] = useState<Kind>('image')
  const [items, setItems] = useState<MediaItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<unknown>(null)
  const [actionError, setActionError] = useState<unknown>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [prompt, setPrompt] = useState('')
  const [idea, setIdea] = useState('')
  const [model, setModel] = useState('')
  const [provider, setProvider] = useState('')
  const [size, setSize] = useState('1024x1024')
  const [imageUrl, setImageUrl] = useState('')
  const [editPrompt, setEditPrompt] = useState('')
  const fileRef = useRef<HTMLInputElement | null>(null)
  const [models, setModels] = useState<ModelsResponse | null>(null)
  const [tools, setTools] = useState<ToolInfo[]>([])

  const load = useCallback(async (target: Kind) => {
    setLoading(true)
    setError(null)
    try {
      const data = await api.get<{ items: MediaItem[] }>(`/media?kind=${target}`)
      setItems(data.items ?? [])
    } catch (err) {
      setError(err)
      setItems([])
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load(kind)
  }, [kind, load])

  useEffect(() => {
    api.get<ModelsResponse>('/models').then(setModels).catch(() => setModels(null))
    api.get<{ tools: ToolInfo[] }>('/tools').then((data) => setTools(data.tools ?? [])).catch(() => setTools([]))
  }, [])

  const providerOptions = useMemo(() => {
    const fromModels = (models?.models ?? []).map((m) => m.provider).filter((p): p is string => Boolean(p))
    const fromTools = tools.filter((t) => t.configured || t.connected).map((t) => t.id)
    return Array.from(new Set([...fromModels, ...fromTools]))
  }, [models, tools])

  const generate = async () => {
    if (!prompt.trim()) return
    setBusy('generate')
    setActionError(null)
    try {
      const body = kind === 'image'
        ? { prompt, ...(model ? { model } : {}), ...(provider ? { provider } : {}), size }
        : { prompt, ...(model ? { model } : {}), ...(provider ? { provider } : {}), ...(imageUrl ? { image_url: imageUrl } : {}) }
      const data = await api.post<{ item: MediaItem }>(kind === 'image' ? '/media/image' : '/media/video', body)
      setItems((prev) => [data.item, ...prev])
      toast.success(`${kind === 'image' ? 'Image' : 'Video'} generation submitted`)
    } catch (err) {
      setActionError(err)
      toast.error(humanError(err))
    } finally {
      setBusy(null)
    }
  }

  const generatePrompt = async () => {
    if (!idea.trim()) return
    setBusy('prompt')
    setActionError(null)
    try {
      const data = await api.post<{ prompt: string }>('/media/video/prompt', { idea })
      setPrompt(data.prompt || '')
      toast.success('Prompt generated')
    } catch (err) {
      setActionError(err)
      toast.error(humanError(err))
    } finally {
      setBusy(null)
    }
  }

  const editImage = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file) return
    setBusy('edit')
    setActionError(null)
    try {
      const data = await uploadTo<{ item: MediaItem }>('/media/image/edit', 'image', file, { prompt: editPrompt || 'Edit this image' })
      setItems((prev) => [data.item, ...prev])
      toast.success('Edited image ready')
    } catch (err) {
      setActionError(err)
      toast.error(humanError(err))
    } finally {
      setBusy(null)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  const retry = async (item: MediaItem) => {
    setBusy(`retry-${item.id}`)
    setActionError(null)
    try {
      const data = await api.post<{ item: MediaItem }>(`/media/${item.id}/retry`, {})
      setItems((prev) => prev.map((i) => (String(i.id) === String(item.id) ? data.item : i)))
      toast.success('Retry started')
    } catch (err) {
      setActionError(err)
      toast.error(humanError(err))
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="space-y-5 animate-fade-up">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-white">Generative media</h2>
          <p className="text-xs text-slate-400">Real provider calls only — no placeholder or simulated results.</p>
        </div>
        <div className="flex rounded-xl border border-white/10 bg-midnight-2/60 p-1">
          {(['image', 'video'] as const).map((tab) => (
            <button
              key={tab}
              onClick={() => { setKind(tab); setPrompt(''); setActionError(null) }}
              className={cn('flex items-center gap-1.5 rounded-lg px-4 py-1.5 text-xs font-medium capitalize transition', kind === tab ? 'bg-royal text-white' : 'text-slate-400 hover:text-white')}
            >
              {tab === 'image' ? <ImageIcon size={14} /> : <Video size={14} />} {tab}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-[340px_minmax(0,1fr)]">
        <div className="space-y-5">
          <GlassCard>
            <SectionTitle title={`Generate ${kind}`} subtitle="Configure providers in Settings" action={<Sparkles size={16} className="text-gold-light" />} />
            <div className="space-y-3">
              <Textarea label="Prompt" value={prompt} onChange={(e) => setPrompt(e.target.value)} rows={4} placeholder={kind === 'image' ? 'A royal blue and gold orbital crown, cinematic lighting…' : 'A calm robot assistant walking through a futuristic city…'} />
              <Select label="Model" value={model} onChange={(e) => setModel(e.target.value)} options={[{ value: '', label: 'Provider default' }, ...(models?.models ?? []).map((m) => ({ value: m.id, label: m.name || m.id }))]} />
              <Select label="Provider" value={provider} onChange={(e) => setProvider(e.target.value)} options={[{ value: '', label: 'Auto (configured provider)' }, ...providerOptions.map((p) => ({ value: p, label: p }))]} />
              {kind === 'image' ? (
                <Select label="Size" value={size} onChange={(e) => setSize(e.target.value)} options={['1024x1024', '1024x1792', '1792x1024', '512x512'].map((s) => ({ value: s, label: s }))} />
              ) : (
                <Input label="Starting image URL (optional)" value={imageUrl} onChange={(e) => setImageUrl(e.target.value)} placeholder="https://…" />
              )}
              <Button className="w-full" onClick={() => void generate()} disabled={!prompt.trim() || busy !== null} loading={busy === 'generate'} icon={<WandSparkles size={14} />}>
                Generate {kind}
              </Button>
              {Boolean(actionError) && <InlineError error={actionError} />}
            </div>
          </GlassCard>

          {kind === 'video' && (
            <GlassCard>
              <SectionTitle title="Prompt generator" subtitle="Uses your configured chat model" action={<WandSparkles size={15} className="text-gold-light" />} />
              <div className="space-y-3">
                <Textarea label="Your idea" value={idea} onChange={(e) => setIdea(e.target.value)} rows={3} placeholder="A short cinematic ad for an AI agent…" />
                <Button variant="secondary" className="w-full" onClick={() => void generatePrompt()} disabled={!idea.trim() || busy !== null} loading={busy === 'prompt'}>
                  Expand into a video prompt
                </Button>
              </div>
            </GlassCard>
          )}

          {kind === 'image' && (
            <GlassCard>
              <SectionTitle title="Edit an image" subtitle="Upload an image and describe the change" action={<Pencil size={15} className="text-gold-light" />} />
              <div className="space-y-3">
                <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => void editImage(e)} />
                <Input label="Edit instruction" value={editPrompt} onChange={(e) => setEditPrompt(e.target.value)} placeholder="Make the background midnight blue" />
                <Button variant="secondary" className="w-full" onClick={() => fileRef.current?.click()} disabled={busy !== null} loading={busy === 'edit'} icon={<ImageIcon size={14} />}>
                  Upload & edit
                </Button>
              </div>
            </GlassCard>
          )}
        </div>

        <GlassCard>
          <SectionTitle title="History" subtitle={`${items.length} ${kind}(s) from the server`} action={<Button variant="ghost" size="sm" onClick={() => void load(kind)} icon={<RefreshCw size={13} />}>Refresh</Button>} />
          {loading ? (
            <LoadingState label="Loading media history…" />
          ) : error ? (
            <ErrorState error={error} onRetry={() => void load(kind)} />
          ) : items.length === 0 ? (
            <EmptyState title={`No ${kind}s yet`} description="Generated media will appear here. Results come from configured providers only." icon={kind === 'image' ? <ImageIcon size={20} /> : <Video size={20} />} />
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {items.map((item) => (
                <div key={item.id} className="group overflow-hidden rounded-2xl border border-white/10 bg-midnight-2/50">
                  <div className="flex h-44 items-center justify-center overflow-hidden bg-black/40">
                    {kind === 'image' ? (
                      <img src={mediaSrc(item)} alt={item.prompt || `Generated image ${item.id}`} className="h-full w-full object-cover" loading="lazy" />
                    ) : item.url || item.thumbnail_url ? (
                      <video src={mediaSrc(item)} controls className="h-full w-full" />
                    ) : (
                      <div className="flex flex-col items-center gap-2 text-slate-500">
                        {busy === `retry-${item.id}` ? <Loader2 className="animate-spin" size={22} /> : <Video size={22} />}
                        <span className="text-[11px]">{item.status || 'Video pending'}</span>
                      </div>
                    )}
                  </div>
                  <div className="space-y-2 p-3">
                    <p className="line-clamp-2 text-xs leading-relaxed text-slate-300">{item.prompt || 'No prompt recorded'}</p>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <StatusPill status={item.status || 'completed'} />
                      {item.model && <Badge tone="purple">{item.model}</Badge>}
                    </div>
                    <div className="flex items-center justify-between text-[10px] text-slate-500">
                      <span>{formatDate(item.created_at)}</span>
                      <div className="flex gap-1">
                        <button className="rounded p-1 text-slate-400 hover:bg-white/10 hover:text-white" title="Download" onClick={() => void downloadFile(`/media/${item.id}/download`, `rehanvip-${kind}-${item.id}`).catch((e) => toast.error(humanError(e)))}>
                          <Download size={13} />
                        </button>
                        <button className="rounded p-1 text-slate-400 hover:bg-white/10 hover:text-white" title="Retry" onClick={() => void retry(item)} disabled={busy !== null}>
                          <RefreshCw size={13} />
                        </button>
                      </div>
                    </div>
                    {item.error && <p className="text-[10px] text-red-300">{item.error}</p>}
                  </div>
                </div>
              ))}
            </div>
          )}
        </GlassCard>
      </div>
    </div>
  )
}
