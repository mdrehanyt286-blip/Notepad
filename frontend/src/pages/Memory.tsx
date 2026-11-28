import { useCallback, useEffect, useMemo, useState } from 'react'
import { Brain, LockKeyhole, Pencil, Plus, Search, ShieldCheck, Trash2 } from 'lucide-react'
import { ConfirmDialog, Modal } from '../components/Modal'
import { Badge, Button, GlassCard, Input, SectionTitle, Textarea, Toggle } from '../components/primitives'
import { EmptyState, ErrorState, InlineError, LoadingState } from '../components/States'
import { useToast } from '../components/Toast'
import { api, humanError } from '../lib/api'
import { useAuth } from '../lib/auth'
import type { Memory as MemoryType } from '../lib/types'
import { cn, formatDate } from '../lib/utils'

export function MemoryPage() {
  const toast = useToast()
  const { user, setUser } = useAuth()
  const [memories, setMemories] = useState<MemoryType[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<unknown>(null)
  const [actionError, setActionError] = useState<unknown>(null)
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('all')
  const [editTarget, setEditTarget] = useState<MemoryType | null>(null)
  const [createOpen, setCreateOpen] = useState(false)
  const [content, setContent] = useState('')
  const [memoryCategory, setMemoryCategory] = useState('general')
  const [deleteTarget, setDeleteTarget] = useState<MemoryType | null>(null)
  const [busy, setBusy] = useState(false)
  const [consentBusy, setConsentBusy] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const data = await api.get<{ memories: MemoryType[] }>(`/memory${query ? `?q=${encodeURIComponent(query)}` : ''}`)
      setMemories(data.memories ?? [])
      setError(null)
    } catch (err) {
      setError(err)
    } finally {
      setLoading(false)
    }
  }, [query])

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 250)
    return () => window.clearTimeout(timer)
  }, [load])

  const categories = useMemo(() => ['all', ...Array.from(new Set(memories.map((m) => m.category).filter((c): c is string => Boolean(c))))], [memories])
  const visible = category === 'all' ? memories : memories.filter((m) => m.category === category)

  const toggleConsent = async (enabled: boolean) => {
    setConsentBusy(true)
    try {
      const data = await api.post<{ user: NonNullable<typeof user> }>('/memory/consent', { enabled })
      if (data.user) setUser(data.user)
      toast.success(enabled ? 'Memory enabled — your approval is required before saving chat content' : 'Memory disabled — no new memories will be saved')
    } catch (err) {
      setActionError(err)
      toast.error(humanError(err))
    } finally {
      setConsentBusy(false)
    }
  }

  const save = async () => {
    if (!content.trim()) return
    setBusy(true)
    setActionError(null)
    try {
      if (editTarget) {
        const data = await api.patch<{ memory: MemoryType }>(`/memory/${editTarget.id}`, { content: content.trim(), category: memoryCategory })
        setMemories((prev) => prev.map((m) => (String(m.id) === String(editTarget.id) ? data.memory : m)))
        toast.success('Memory updated')
      } else {
        const data = await api.post<{ memory: MemoryType }>('/memory', { content: content.trim(), category: memoryCategory })
        setMemories((prev) => [data.memory, ...prev])
        toast.success('Memory saved')
      }
      setCreateOpen(false)
      setEditTarget(null)
      setContent('')
    } catch (err) {
      setActionError(err)
      toast.error(humanError(err))
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    if (!deleteTarget) return
    setBusy(true)
    try {
      await api.del(`/memory/${deleteTarget.id}`)
      setMemories((prev) => prev.filter((m) => String(m.id) !== String(deleteTarget.id)))
      setDeleteTarget(null)
      toast.success('Memory deleted')
    } catch (err) {
      setActionError(err)
      toast.error(humanError(err))
    } finally {
      setBusy(false)
    }
  }

  const openEdit = (memory: MemoryType) => {
    setEditTarget(memory)
    setContent(memory.content)
    setMemoryCategory(memory.category || 'general')
    setActionError(null)
  }

  return (
    <div className="space-y-5 animate-fade-up">
      <div>
        <h2 className="text-xl font-semibold text-white">Memory vault</h2>
        <p className="text-xs text-slate-400">Privacy-first recall. Nothing is saved from chat unless you explicitly approve it.</p>
      </div>

      <div className="grid gap-5 lg:grid-cols-[330px_minmax(0,1fr)]">
        <div className="space-y-5">
          <GlassCard className="border-gold/20">
            <SectionTitle title="Consent" action={<ShieldCheck size={16} className="text-gold-light" />} />
            <div className="flex items-center justify-between gap-4">
              <div>
                <div className="text-sm font-medium text-white">Remember things about me</div>
                <div className="mt-1 text-[11px] leading-relaxed text-slate-400">When enabled, you can still approve each chat message individually before it becomes a memory.</div>
              </div>
              <Toggle checked={Boolean(user?.memory_enabled)} onChange={(v) => void toggleConsent(v)} label="Memory consent" />
            </div>
            {consentBusy && <div className="mt-2 text-[11px] text-blue-300">Saving consent…</div>}
            <div className="mt-4 flex items-start gap-2 rounded-xl border border-white/5 bg-white/[0.02] p-3 text-[11px] leading-relaxed text-slate-500">
              <LockKeyhole size={14} className="mt-0.5 shrink-0 text-gold" />
              Memories are stored in your private account scope. You can edit or delete any memory at any time.
            </div>
          </GlassCard>

          <GlassCard>
            <SectionTitle title="Add memory" action={<Plus size={15} className="text-slate-500" />} />
            <div className="space-y-3">
              <Textarea value={content} onChange={(e) => setContent(e.target.value)} rows={4} placeholder="REHAN prefers concise answers in Hindi…" />
              <Input label="Category" value={memoryCategory} onChange={(e) => setMemoryCategory(e.target.value)} placeholder="preference" />
              <Button className="w-full" onClick={() => void save()} disabled={!content.trim()} loading={busy}>Save memory</Button>
              {Boolean(actionError) && <InlineError error={actionError} />}
            </div>
          </GlassCard>
        </div>

        <GlassCard>
          <SectionTitle
            title="Your memories"
            subtitle={`${memories.length} stored`}
            action={<Button size="sm" onClick={() => { setCreateOpen(true); setContent(''); setMemoryCategory('general') }} icon={<Plus size={13} />}>New</Button>}
          />
          <div className="mb-4 flex flex-wrap gap-2">
            <div className="flex flex-1 items-center gap-2 rounded-xl border border-white/10 bg-midnight-2/70 px-3">
              <Search size={14} className="text-slate-500" />
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search memories…" className="w-full bg-transparent py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none" />
            </div>
          </div>
          <div className="mb-4 flex flex-wrap gap-1.5">
            {categories.map((cat) => (
              <button key={cat} onClick={() => setCategory(cat)} className={cn('rounded-full border px-3 py-1 text-[11px] capitalize transition', category === cat ? 'border-gold/40 bg-gold/10 text-gold-light' : 'border-white/10 text-slate-400 hover:text-white')}>
                {cat}
              </button>
            ))}
          </div>

          {loading ? (
            <LoadingState label="Loading memories…" />
          ) : error ? (
            <ErrorState error={error} onRetry={() => void load()} />
          ) : visible.length === 0 ? (
            <EmptyState title={query ? 'No matching memories' : 'No memories yet'} description={query ? 'Try a different search term or category.' : 'Save a memory or approve one from a chat response.'} icon={<Brain size={20} />} />
          ) : (
            <div className="space-y-2">
              {visible.map((memory) => (
                <div key={memory.id} className="group rounded-xl border border-white/10 bg-white/[0.02] p-3 transition hover:border-royal-light/25">
                  <div className="flex items-start justify-between gap-3">
                    <p className="flex-1 whitespace-pre-wrap text-xs leading-relaxed text-slate-200">{memory.content}</p>
                    <div className="flex shrink-0 gap-1 opacity-50 transition group-hover:opacity-100">
                      <button onClick={() => openEdit(memory)} className="rounded p-1 text-slate-400 hover:bg-white/10 hover:text-white" title="Edit"><Pencil size={13} /></button>
                      <button onClick={() => setDeleteTarget(memory)} className="rounded p-1 text-slate-400 hover:bg-red-500/20 hover:text-red-300" title="Delete"><Trash2 size={13} /></button>
                    </div>
                  </div>
                  <div className="mt-2 flex items-center gap-2">
                    {memory.category && <Badge tone="gold">{memory.category}</Badge>}
                    {memory.approved === false && <Badge tone="slate">pending approval</Badge>}
                    <span className="ml-auto text-[10px] text-slate-500">{formatDate(memory.created_at)}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </GlassCard>
      </div>

      <Modal open={createOpen || Boolean(editTarget)} onClose={() => { setCreateOpen(false); setEditTarget(null) }} title={editTarget ? 'Edit memory' : 'New memory'}>
        <div className="space-y-4">
          <Textarea label="Memory content" value={content} onChange={(e) => setContent(e.target.value)} rows={5} />
          <Input label="Category" value={memoryCategory} onChange={(e) => setMemoryCategory(e.target.value)} />
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => { setCreateOpen(false); setEditTarget(null) }}>Cancel</Button>
            <Button onClick={() => void save()} loading={busy} disabled={!content.trim()}>Save</Button>
          </div>
        </div>
      </Modal>
      <ConfirmDialog open={Boolean(deleteTarget)} onClose={() => setDeleteTarget(null)} onConfirm={() => void remove()} title="Delete memory?" message="This memory will be permanently removed from your private vault." confirmLabel="Delete" loading={busy} />
    </div>
  )
}
