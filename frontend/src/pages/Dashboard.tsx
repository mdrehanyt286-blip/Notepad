import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Activity, ArrowUpRight, Brain, Code2, Crown, Image, ListChecks, MessageSquare, Mic, Plug, RefreshCw, Sparkles } from 'lucide-react'
import { Badge, Button, GlassCard, SectionTitle, StatusPill } from '../components/primitives'
import { EmptyState, ErrorState, LoadingState } from '../components/States'
import { api, humanError } from '../lib/api'
import { useAuth } from '../lib/auth'
import type { Health, Memory, ModelsResponse, Session, Task } from '../lib/types'
import { cn, timeAgo } from '../lib/utils'

const quickActions = [
  { to: '/chat', label: 'New chat', icon: MessageSquare, tone: 'from-royal/30 to-transparent' },
  { to: '/coding', label: 'Build code', icon: Code2, tone: 'from-violet-500/25 to-transparent' },
  { to: '/voice', label: 'Speak', icon: Mic, tone: 'from-gold/20 to-transparent' },
  { to: '/media', label: 'Create media', icon: Image, tone: 'from-pink-500/20 to-transparent' },
  { to: '/tasks', label: 'Automate', icon: ListChecks, tone: 'from-emerald-500/20 to-transparent' },
  { to: '/tools', label: 'Connect tools', icon: Plug, tone: 'from-blue-400/20 to-transparent' },
]

export function DashboardPage() {
  const { user } = useAuth()
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<unknown>(null)
  const [health, setHealth] = useState<Health | null>(null)
  const [sessions, setSessions] = useState<Session[]>([])
  const [tasks, setTasks] = useState<Task[]>([])
  const [memories, setMemories] = useState<Memory[]>([])
  const [models, setModels] = useState<ModelsResponse | null>(null)
  const [sectionsError, setSectionsError] = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    setSectionsError(null)
    const results = await Promise.allSettled([
      api.get<Health>('/health'),
      api.get<{ sessions: Session[] }>('/sessions'),
      api.get<{ tasks: Task[] }>('/tasks'),
      api.get<{ memories: Memory[] }>('/memory'),
      api.get<ModelsResponse>('/models'),
    ])
    if (results[0].status === 'fulfilled') setHealth(results[0].value)
    else setError(results[0].reason)
    if (results[1].status === 'fulfilled') setSessions(results[1].value.sessions ?? [])
    if (results[2].status === 'fulfilled') setTasks(results[2].value.tasks ?? [])
    if (results[3].status === 'fulfilled') setMemories(results[3].value.memories ?? [])
    if (results[4].status === 'fulfilled') setModels(results[4].value)
    const failed = results.filter((r) => r.status === 'rejected').length
    if (failed > 1) setSectionsError(`${failed} of 5 workspace feeds could not be loaded. The API may be starting up.`)
    setLoading(false)
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const stats = [
    { label: 'Chat sessions', value: sessions.length, icon: MessageSquare, hint: 'Conversations saved', to: '/chat' },
    { label: 'Active tasks', value: tasks.filter((t) => t.status === 'running' || t.status === 'pending').length, icon: ListChecks, hint: `${tasks.length} total tasks`, to: '/tasks' },
    { label: 'Memories', value: memories.length, icon: Brain, hint: 'Consent-first recall', to: '/memory' },
    { label: 'Premium', value: user?.is_premium ? 'Active' : 'Free', icon: Crown, hint: user?.is_premium ? 'Thanks for supporting REHANVIP' : 'Unlock the full experience', to: '/premium' },
  ]

  const configuredProviders = models?.configured_providers
  const providerNames = Array.isArray(configuredProviders)
    ? configuredProviders
    : configuredProviders && typeof configuredProviders === 'object'
      ? Object.keys(configuredProviders).filter((k) => Boolean((configuredProviders as Record<string, unknown>)[k]))
      : []

  if (loading) return <LoadingState label="Preparing your AI workspace…" />

  return (
    <div className="space-y-6 animate-fade-up">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="mb-1 flex items-center gap-2 text-xs text-gold-light">
            <Sparkles size={14} /> {new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-white sm:text-3xl">
            Good to see you, <span className="bg-gradient-to-r from-gold-light to-gold bg-clip-text text-transparent">{user?.name || 'REHAN'}</span>.
          </h1>
          <p className="mt-1 text-sm text-slate-400">Your AI operating system is ready. What are we building today?</p>
        </div>
        <Button variant="secondary" size="sm" onClick={() => void load()} icon={<RefreshCw size={14} />}>
          Refresh
        </Button>
      </div>

      {sectionsError && <div className="rounded-xl border border-gold/20 bg-gold/5 px-4 py-2.5 text-xs text-gold-light">{sectionsError}</div>}
      {Boolean(error) && <ErrorState error={error} onRetry={() => void load()} />}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {stats.map(({ label, value, icon: Icon, hint, to }) => (
          <Link key={label} to={to} className="group">
            <GlassCard className="h-full transition group-hover:border-royal-light/30 group-hover:shadow-glow">
              <div className="flex items-start justify-between">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-royal-light/20 bg-royal/10 text-blue-300">
                  <Icon size={19} />
                </div>
                <ArrowUpRight size={15} className="text-slate-600 transition group-hover:text-gold-light" />
              </div>
              <div className="mt-4 text-2xl font-semibold text-white">{value}</div>
              <div className="mt-1 text-xs font-medium text-slate-300">{label}</div>
              <div className="mt-0.5 text-[11px] text-slate-500">{hint}</div>
            </GlassCard>
          </Link>
        ))}
      </div>

      <div>
        <SectionTitle title="Quick actions" subtitle="Jump straight into a module" />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {quickActions.map(({ to, label, icon: Icon, tone }) => (
            <Link key={to} to={to} className={cn('group rounded-2xl border border-white/10 bg-gradient-to-br p-4 backdrop-blur-xl transition hover:-translate-y-0.5 hover:border-white/20', tone)}>
              <Icon size={20} className="text-white/85 transition group-hover:text-gold-light" />
              <div className="mt-3 text-xs font-medium text-white">{label}</div>
            </Link>
          ))}
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <GlassCard className="lg:col-span-2">
          <SectionTitle title="Recent sessions" action={<Link to="/chat" className="text-xs text-blue-300 hover:text-blue-200">Open chat →</Link>} />
          {sessions.length === 0 ? (
            <EmptyState title="No conversations yet" description="Start a chat and your sessions will appear here." action={<Link to="/chat"><Button size="sm">Start chatting</Button></Link>} />
          ) : (
            <div className="space-y-2">
              {sessions.slice(0, 5).map((session) => (
                <Link key={session.id} to="/chat" className="flex items-center justify-between rounded-xl border border-white/5 bg-white/[0.02] px-3 py-2.5 transition hover:border-royal-light/25 hover:bg-white/5">
                  <div className="flex min-w-0 items-center gap-3">
                    <MessageSquare size={15} className="shrink-0 text-slate-500" />
                    <span className="truncate text-sm text-slate-200">{session.title || 'Untitled session'}</span>
                    {session.pinned && <Badge tone="gold">pinned</Badge>}
                  </div>
                  <span className="ml-3 shrink-0 text-[11px] text-slate-500">{timeAgo(session.updated_at || session.created_at)}</span>
                </Link>
              ))}
            </div>
          )}
        </GlassCard>

        <GlassCard>
          <SectionTitle title="System health" action={<Activity size={16} className="text-slate-500" />} />
          {health ? (
            <div className="space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-slate-400">API status</span>
                <StatusPill status={health.status === 'ok' || health.status === 'healthy' ? 'connected' : health.status} label={health.status} />
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Service</span>
                <span className="text-slate-200">{health.name || 'REHANVIP API'}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Version</span>
                <span className="font-mono text-slate-300">{health.version || '—'}</span>
              </div>
              {health.features && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {(Array.isArray(health.features) ? health.features : Object.keys(health.features)).slice(0, 12).map((feature) => (
                    <Badge key={String(feature)} tone="blue">{String(feature)}</Badge>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <p className="text-xs text-slate-500">Health endpoint unavailable.</p>
          )}
        </GlassCard>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <GlassCard>
          <SectionTitle title="Recent tasks" action={<Link to="/tasks" className="text-xs text-blue-300 hover:text-blue-200">View all →</Link>} />
          {tasks.length === 0 ? (
            <EmptyState title="No tasks scheduled" description="Create a task from a natural-language prompt in the Tasks module." />
          ) : (
            <div className="space-y-2">
              {tasks.slice(0, 5).map((task) => (
                <div key={task.id} className="flex items-center justify-between rounded-xl border border-white/5 bg-white/[0.02] px-3 py-2.5">
                  <span className="truncate text-sm text-slate-200">{task.title || task.prompt || `Task ${task.id}`}</span>
                  <StatusPill status={task.status} />
                </div>
              ))}
            </div>
          )}
        </GlassCard>

        <GlassCard>
          <SectionTitle title="Provider status" action={<Link to="/settings" className="text-xs text-blue-300 hover:text-blue-200">Configure →</Link>} />
          {models ? (
            <>
              <div className="mb-3 flex items-center justify-between text-xs">
                <span className="text-slate-400">Models available</span>
                <span className="text-white">{models.models?.length ?? 0}</span>
              </div>
              <div className="max-h-48 space-y-2 overflow-y-auto">
                {(models.models ?? []).slice(0, 10).map((model) => (
                  <div key={model.id} className="flex items-center justify-between rounded-lg bg-white/[0.02] px-2.5 py-2 text-xs">
                    <span className="truncate text-slate-300">{model.name || model.id}</span>
                    <StatusPill status={model.configured ? 'configured' : 'disconnected'} label={model.configured ? 'ready' : 'needs key'} />
                  </div>
                ))}
                {(models.models ?? []).length === 0 && <p className="text-xs text-slate-500">No models reported by the API.</p>}
              </div>
            </>
          ) : (
            <p className="text-xs text-slate-500">Provider information unavailable.</p>
          )}
        </GlassCard>
      </div>
    </div>
  )
}
