import { useCallback, useEffect, useMemo, useState } from 'react'
import { CalendarClock, CheckCircle2, Circle, ListChecks, Play, Plus, RefreshCw, RotateCcw, Trash2, XCircle } from 'lucide-react'
import { ConfirmDialog, Modal } from '../components/Modal'
import { Button, GlassCard, Input, SectionTitle, StatusPill, Textarea } from '../components/primitives'
import { EmptyState, ErrorState, InlineError, LoadingState } from '../components/States'
import { useToast } from '../components/Toast'
import { api, apiUrl, getToken, humanError } from '../lib/api'
import type { Task } from '../lib/types'
import { cn, formatDate, stringifySteps } from '../lib/utils'

const filters = ['all', 'pending', 'running', 'completed', 'failed'] as const
type Filter = (typeof filters)[number]

export function TasksPage() {
  const toast = useToast()
  const [tasks, setTasks] = useState<Task[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<unknown>(null)
  const [actionError, setActionError] = useState<unknown>(null)
  const [filter, setFilter] = useState<Filter>('all')
  const [createOpen, setCreateOpen] = useState(false)
  const [title, setTitle] = useState('')
  const [prompt, setPrompt] = useState('')
  const [scheduled, setScheduled] = useState('')
  const [stepsText, setStepsText] = useState('')
  const [deleteTarget, setDeleteTarget] = useState<Task | null>(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const data = await api.get<{ tasks: Task[] }>('/tasks')
      setTasks(data.tasks ?? [])
      setError(null)
    } catch (err) {
      setError(err)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
    const token = getToken()
    const url = apiUrl(`/tasks/events${token ? `?token=${encodeURIComponent(token)}` : ''}`)
    const source = new EventSource(url, { withCredentials: true })
    source.addEventListener('task', (event) => {
      try {
        const payload = JSON.parse((event as MessageEvent).data) as { task?: Task }
        if (payload.task) {
          setTasks((prev) => {
            const exists = prev.some((t) => String(t.id) === String(payload.task!.id))
            return exists ? prev.map((t) => (String(t.id) === String(payload.task!.id) ? payload.task! : t)) : [payload.task!, ...prev]
          })
          window.dispatchEvent(new Event('rehanvip:refresh-notifications'))
        }
      } catch {
        /* ignore malformed event */
      }
    })
    source.onerror = () => {
      // EventSource reconnects automatically; surface nothing until data is actually stale.
    }
    return () => source.close()
  }, [load])

  const visible = useMemo(() => (filter === 'all' ? tasks : tasks.filter((t) => t.status === filter)), [tasks, filter])

  const create = async () => {
    if (!title.trim() || !prompt.trim()) return
    setBusy(true)
    setActionError(null)
    try {
      const steps = stepsText.split('\n').map((s) => s.trim()).filter(Boolean)
      const data = await api.post<{ task: Task }>('/tasks', {
        title: title.trim(),
        prompt: prompt.trim(),
        ...(scheduled ? { scheduled_at: new Date(scheduled).toISOString() } : {}),
        ...(steps.length ? { steps } : {}),
      })
      setTasks((prev) => [data.task, ...prev])
      setCreateOpen(false)
      setTitle('')
      setPrompt('')
      setScheduled('')
      setStepsText('')
      toast.success('Task created — plan is ready')
    } catch (err) {
      setActionError(err)
      toast.error(humanError(err))
    } finally {
      setBusy(false)
    }
  }

  const act = async (task: Task, action: 'run' | 'retry' | 'delete') => {
    setBusy(true)
    setActionError(null)
    try {
      if (action === 'delete') {
        await api.del(`/tasks/${task.id}`)
        setTasks((prev) => prev.filter((t) => String(t.id) !== String(task.id)))
        setDeleteTarget(null)
        toast.success('Task deleted')
      } else {
        const data = await api.post<{ task: Task }>(`/tasks/${task.id}/${action}`, {})
        setTasks((prev) => prev.map((t) => (String(t.id) === String(task.id) ? data.task : t)))
        toast.success(action === 'run' ? 'Task started' : 'Task queued for retry')
      }
    } catch (err) {
      setActionError(err)
      toast.error(humanError(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-5 animate-fade-up">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-white">Autonomous tasks</h2>
          <p className="text-xs text-slate-400">Describe the outcome — REHANVIP plans the steps and streams progress live.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" size="sm" onClick={() => void load()} icon={<RefreshCw size={14} />}>Refresh</Button>
          <Button size="sm" onClick={() => setCreateOpen(true)} icon={<Plus size={14} />}>New task</Button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {filters.map((f) => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={cn('rounded-full border px-3 py-1.5 text-xs capitalize transition', filter === f ? 'border-royal-light/40 bg-royal/20 text-white' : 'border-white/10 bg-white/[0.03] text-slate-400 hover:text-white')}
          >
            {f} {f !== 'all' && <span className="ml-1 text-[10px] text-slate-500">{tasks.filter((t) => t.status === f).length}</span>}
          </button>
        ))}
      </div>

      {Boolean(actionError) && <InlineError error={actionError} />}
      {error ? (
        <ErrorState error={error} onRetry={() => void load()} />
      ) : loading ? (
        <LoadingState label="Loading tasks…" />
      ) : visible.length === 0 ? (
        <EmptyState title={filter === 'all' ? 'No tasks yet' : `No ${filter} tasks`} description="Create a task from a natural-language prompt to see planning and step progress here." icon={<ListChecks size={20} />} action={<Button size="sm" onClick={() => setCreateOpen(true)}>Create a task</Button>} />
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {visible.map((task) => {
            const steps = stringifySteps(task.steps)
            return (
              <GlassCard key={task.id} className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="truncate text-sm font-medium text-white">{task.title || task.prompt || `Task ${task.id}`}</h3>
                    {task.prompt && task.prompt !== task.title && <p className="mt-1 line-clamp-2 text-xs text-slate-400">{task.prompt}</p>}
                  </div>
                  <StatusPill status={task.status} />
                </div>

                {steps.length > 0 && (
                  <div className="space-y-1.5 rounded-xl border border-white/5 bg-midnight-2/50 p-3">
                    <div className="mb-1 text-[10px] uppercase tracking-wider text-slate-500">Plan · {steps.length} steps</div>
                    {steps.map((step, i) => (
                      <div key={i} className="flex items-start gap-2 text-xs text-slate-300">
                        {task.status === 'completed' ? <CheckCircle2 size={13} className="mt-0.5 shrink-0 text-emerald-400" /> : task.status === 'failed' ? <XCircle size={13} className="mt-0.5 shrink-0 text-red-400" /> : <Circle size={13} className="mt-0.5 shrink-0 text-blue-400" />}
                        <span>{step}</span>
                      </div>
                    ))}
                  </div>
                )}

                {task.result && <p className="line-clamp-4 rounded-xl border border-emerald-400/15 bg-emerald-400/5 p-3 text-xs leading-relaxed text-slate-200">{task.result}</p>}
                {task.error && <p className="rounded-xl border border-red-400/20 bg-red-400/5 p-3 text-xs text-red-300">{task.error}</p>}

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/5 pt-3 text-[11px] text-slate-500">
                  <span className="flex items-center gap-1"><CalendarClock size={12} /> {task.scheduled_at ? `Scheduled ${formatDate(task.scheduled_at)}` : `Created ${formatDate(task.created_at)}`}</span>
                  <div className="flex gap-1">
                    {task.status === 'pending' && <Button size="sm" variant="secondary" onClick={() => void act(task, 'run')} loading={busy} icon={<Play size={12} />}>Run</Button>}
                    {task.status === 'failed' && <Button size="sm" variant="secondary" onClick={() => void act(task, 'retry')} loading={busy} icon={<RotateCcw size={12} />}>Retry</Button>}
                    <Button size="sm" variant="ghost" onClick={() => setDeleteTarget(task)} icon={<Trash2 size={12} />}>Delete</Button>
                  </div>
                </div>
              </GlassCard>
            )
          })}
        </div>
      )}

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Create a task">
        <div className="space-y-4">
          <Input label="Short title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Daily AI news digest" />
          <Textarea label="What should the agent do?" value={prompt} onChange={(e) => setPrompt(e.target.value)} rows={4} placeholder="Summarize today's AI headlines and save a report…" />
          <Input label="Schedule for (optional)" type="datetime-local" value={scheduled} onChange={(e) => setScheduled(e.target.value)} />
          <Textarea label="Steps (optional, one per line)" value={stepsText} onChange={(e) => setStepsText(e.target.value)} rows={3} placeholder={'Search the web\nSummarize findings\nSave report'} />
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button onClick={() => void create()} loading={busy} disabled={!title.trim() || !prompt.trim()}>Create task</Button>
          </div>
        </div>
      </Modal>
      <ConfirmDialog open={Boolean(deleteTarget)} onClose={() => setDeleteTarget(null)} onConfirm={() => deleteTarget && void act(deleteTarget, 'delete')} title="Delete task?" message={`Remove “${deleteTarget?.title || 'this task'}” and its history?`} confirmLabel="Delete" loading={busy} />
    </div>
  )
}
