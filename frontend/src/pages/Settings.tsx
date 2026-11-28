import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { BarChart3, CheckCircle2, Crown, KeyRound, LockKeyhole, RefreshCw, ShieldCheck, TestTube2 } from 'lucide-react'
import { Modal } from '../components/Modal'
import { Badge, Button, GlassCard, Input, SectionTitle, Select, StatusPill, Toggle } from '../components/primitives'
import { EmptyState, ErrorState, InlineError, LoadingState } from '../components/States'
import { useToast } from '../components/Toast'
import { api, humanError } from '../lib/api'
import { useAuth } from '../lib/auth'
import type { AdminProvider, ModelsResponse, ToolInfo, UsageItem } from '../lib/types'
import { formatDate } from '../lib/utils'

const DEFAULT_MODEL_KEY = 'rehanvip_default_model'

export function SettingsPage() {
  const toast = useToast()
  const { isOwner } = useAuth()
  const [tools, setTools] = useState<ToolInfo[]>([])
  const [models, setModels] = useState<ModelsResponse | null>(null)
  const [providers, setProviders] = useState<AdminProvider[] | null>(null)
  const [usage, setUsage] = useState<UsageItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<unknown>(null)
  const [actionError, setActionError] = useState<unknown>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [defaultModel, setDefaultModel] = useState(() => localStorage.getItem(DEFAULT_MODEL_KEY) || '')
  const [keyTarget, setKeyTarget] = useState<ToolInfo | null>(null)
  const [apiKey, setApiKey] = useState('')
  const [testResults, setTestResults] = useState<Record<string, string>>({})

  const load = useCallback(async () => {
    setLoading(true)
    const results = await Promise.allSettled([
      api.get<{ tools: ToolInfo[] }>('/tools'),
      api.get<ModelsResponse>('/models'),
      api.get<{ items: UsageItem[] }>('/usage'),
      ...(isOwner ? [api.get<{ providers: AdminProvider[] } | AdminProvider[]>('/admin/providers')] : []),
    ])
    if (results[0].status === 'fulfilled') { setTools(results[0].value.tools ?? []); setError(null) }
    else setError(results[0].reason)
    if (results[1].status === 'fulfilled') setModels(results[1].value)
    if (results[2].status === 'fulfilled') setUsage(results[2].value.items ?? [])
    if (isOwner && results[3]) {
      if (results[3].status === 'fulfilled') {
        const value = results[3].value as { providers?: AdminProvider[] } | AdminProvider[]
        setProviders(Array.isArray(value) ? value : value.providers ?? null)
      } else setProviders(null)
    }
    setLoading(false)
  }, [isOwner])

  useEffect(() => {
    void load()
  }, [load])

  const test = async (tool: ToolInfo) => {
    setBusyId(tool.id)
    setActionError(null)
    try {
      const data = await api.post<{ tool: ToolInfo }>(`/tools/${tool.id}/test`, {})
      setTools((prev) => prev.map((t) => (t.id === tool.id ? { ...t, ...data.tool } : t)))
      setTestResults((prev) => ({ ...prev, [tool.id]: data.tool.error ? `Failed: ${data.tool.error}` : 'Connection test passed' }))
      toast.success(data.tool.error ? 'Test failed — see details' : 'Connection test passed')
    } catch (err) {
      setActionError(err)
      toast.error(humanError(err))
    } finally {
      setBusyId(null)
    }
  }

  const saveKey = async () => {
    if (!keyTarget || !apiKey.trim()) return
    setBusyId(keyTarget.id)
    setActionError(null)
    try {
      const data = await api.post<{ tool: ToolInfo }>(`/tools/${keyTarget.id}/connect`, { api_key: apiKey.trim() })
      setTools((prev) => prev.map((t) => (t.id === keyTarget.id ? { ...t, ...data.tool } : t)))
      setTestResults((prev) => ({ ...prev, [keyTarget.id]: data.tool.error ? `Failed: ${data.tool.error}` : 'Saved and verified' }))
      toast.success('Key stored encrypted on the server')
      setKeyTarget(null)
      setApiKey('')
    } catch (err) {
      setActionError(err)
      toast.error(humanError(err))
    } finally {
      setBusyId(null)
    }
  }

  const disable = async (tool: ToolInfo) => {
    setBusyId(tool.id)
    try {
      await api.post(`/tools/${tool.id}/disconnect`, {})
      setTools((prev) => prev.map((t) => (t.id === tool.id ? { ...t, connected: false, configured: false } : t)))
      toast.success(`${tool.name || tool.id} disabled`)
    } catch (err) {
      toast.error(humanError(err))
    } finally {
      setBusyId(null)
    }
  }

  const saveDefaultModel = () => {
    if (defaultModel) localStorage.setItem(DEFAULT_MODEL_KEY, defaultModel)
    else localStorage.removeItem(DEFAULT_MODEL_KEY)
    toast.success('Default model saved for this device')
  }

  if (loading) return <LoadingState label="Loading settings…" />

  return (
    <div className="space-y-5 animate-fade-up">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-white">Settings</h2>
          <p className="text-xs text-slate-400">Manage provider credentials, models and usage. Secrets stay on the server.</p>
        </div>
        <Button variant="secondary" size="sm" onClick={() => void load()} icon={<RefreshCw size={14} />}>Refresh</Button>
      </div>

      <div className="flex items-start gap-3 rounded-2xl border border-gold/20 bg-gold/[0.05] p-4 text-xs leading-relaxed text-slate-300">
        <LockKeyhole size={17} className="mt-0.5 shrink-0 text-gold-light" />
        <div>
          <span className="font-semibold text-gold-light">Server-side encryption.</span> API keys are stored encrypted by the backend and never delivered to or persisted in this browser. The UI only shows status, masked values, and real test results.
        </div>
      </div>

      {Boolean(error) && <ErrorState error={error} onRetry={() => void load()} />}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <GlassCard>
          <SectionTitle title="Provider credentials" subtitle="Connect, test, or disable each integration" action={<KeyRound size={16} className="text-gold-light" />} />
          {Boolean(actionError) && <div className="mb-3"><InlineError error={actionError} /></div>}
          {tools.length === 0 ? (
            <EmptyState title="No providers reported" description="The API did not return any configurable integrations." />
          ) : (
            <div className="space-y-2">
              {tools.map((tool) => {
                const masked = providers?.find((p) => p.id === tool.id || p.name === tool.name)?.key_masked
                return (
                  <div key={tool.id} className="rounded-xl border border-white/10 bg-white/[0.02] p-3">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-medium text-white">{tool.name || tool.id}</span>
                          <StatusPill status={tool.configured ? 'configured' : 'disconnected'} />
                        </div>
                        <div className="mt-1 text-[11px] text-slate-500">
                          {masked ? `Server key: ${masked}` : tool.description || 'No masked key reported by the API.'}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <Toggle checked={Boolean(tool.connected || tool.configured)} onChange={(enabled) => (enabled ? (setKeyTarget(tool), setApiKey('')) : void disable(tool))} label={`Enable ${tool.name}`} />
                        <Button size="sm" variant="secondary" onClick={() => { setKeyTarget(tool); setApiKey('') }} icon={<KeyRound size={12} />}>Key</Button>
                        <Button size="sm" variant="ghost" onClick={() => void test(tool)} loading={busyId === tool.id} icon={<TestTube2 size={12} />}>Test</Button>
                      </div>
                    </div>
                    {testResults[tool.id] && (
                      <div className={`mt-2 flex items-center gap-1.5 text-[11px] ${/fail/i.test(testResults[tool.id]) ? 'text-red-300' : 'text-emerald-300'}`}>
                        <CheckCircle2 size={12} /> {testResults[tool.id]}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </GlassCard>

        <div className="space-y-5">
          <GlassCard>
            <SectionTitle title="Default model" subtitle="Used to prefill the chat selector on this device" action={<ShieldCheck size={15} className="text-slate-500" />} />
            <div className="space-y-3">
              <Select
                label="Model"
                value={defaultModel}
                onChange={(e) => setDefaultModel(e.target.value)}
                options={[{ value: '', label: 'Server default' }, ...(models?.models ?? []).map((m) => ({ value: m.id, label: `${m.name || m.id}${m.configured === false ? ' (needs key)' : ''}` }))]}
              />
              <Button variant="secondary" className="w-full" onClick={saveDefaultModel}>Save default</Button>
              <div className="text-[11px] text-slate-500">This preference is stored locally; the model itself runs through your configured server provider.</div>
            </div>
          </GlassCard>

          <GlassCard className="border-gold/20">
            <SectionTitle title="Premium" action={<Crown size={15} className="text-gold-light" />} />
            <p className="text-xs leading-relaxed text-slate-400">Unlock higher limits and the full REHANVIP experience with a plan that suits you.</p>
            <Link to="/premium" className="mt-3 inline-flex"><Button variant="gold" size="sm">View plans</Button></Link>
          </GlassCard>

          {isOwner && (
            <GlassCard>
              <SectionTitle title="Admin provider config" action={<Badge tone="gold">owner</Badge>} />
              {providers ? (
                <div className="space-y-2 text-xs">
                  {(Array.isArray(providers) ? providers : []).map((provider, i) => (
                    <div key={provider.id || i} className="flex items-center justify-between rounded-lg bg-white/[0.02] px-2 py-2">
                      <span className="text-slate-300">{provider.name || provider.id || `Provider ${i + 1}`}</span>
                      <Badge tone={provider.configured ? 'green' : 'slate'}>{provider.configured ? 'configured' : 'not configured'}</Badge>
                    </div>
                  ))}
                  {(Array.isArray(providers) ? providers : []).length === 0 && <p className="text-slate-500">No provider overrides reported.</p>}
                </div>
              ) : (
                <p className="text-xs text-slate-500">Provider configuration unavailable.</p>
              )}
              <Link to="/admin" className="mt-3 inline-block text-xs text-blue-300 hover:text-blue-200">Open admin console →</Link>
            </GlassCard>
          )}
        </div>
      </div>

      <GlassCard>
        <SectionTitle title="Usage" subtitle="Your own request logs from /api/usage" action={<BarChart3 size={16} className="text-slate-500" />} />
        {usage.length === 0 ? (
          <EmptyState title="No usage logged yet" description="Provider calls will appear here once they are made." />
        ) : (
          <div className="max-h-96 space-y-1 overflow-y-auto">
            {usage.map((item, i) => (
              <div key={item.id ?? i} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white/[0.02] px-3 py-2 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={item.success === false ? 'red' : 'blue'}>{item.event || item.type || 'request'}</Badge>
                  {item.provider && <span className="text-slate-400">{item.provider}</span>}
                  {item.model && <span className="text-slate-500">{item.model}</span>}
                </div>
                <div className="flex items-center gap-3 text-[11px] text-slate-500">
                  {typeof item.tokens === 'number' && <span>{item.tokens} tokens</span>}
                  <span>{formatDate(item.created_at)}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </GlassCard>

      <Modal open={Boolean(keyTarget)} onClose={() => setKeyTarget(null)} title={`Set key · ${keyTarget?.name || keyTarget?.id}`}>
        <div className="space-y-4">
          <Input label="API key" type="password" value={apiKey} onChange={(e) => setApiKey(e.target.value)} placeholder="Server-side credential" hint="Encrypted at rest. Never sent back to the browser." />
          {Boolean(actionError) && <InlineError error={actionError} />}
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setKeyTarget(null)}>Cancel</Button>
            <Button onClick={() => void saveKey()} loading={busyId === keyTarget?.id} disabled={!apiKey.trim()}>Save & verify</Button>
          </div>
        </div>
      </Modal>
    </div>
  )
}
