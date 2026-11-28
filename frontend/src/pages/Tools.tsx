import { useCallback, useEffect, useState } from 'react'
import { CheckCircle2, ExternalLink, KeyRound, Plug, RefreshCw, TestTube2, Unplug, XCircle } from 'lucide-react'
import { Modal } from '../components/Modal'
import { Badge, Button, GlassCard, Input, SectionTitle, StatusPill, Textarea } from '../components/primitives'
import { EmptyState, ErrorState, InlineError, LoadingState } from '../components/States'
import { useToast } from '../components/Toast'
import { api, humanError } from '../lib/api'
import type { ToolInfo } from '../lib/types'

function renderTest(value: ToolInfo['last_test']): string {
  if (value == null) return 'No test run yet.'
  if (typeof value === 'string') return value
  return JSON.stringify(value, null, 2)
}

export function ToolsPage() {
  const toast = useToast()
  const [tools, setTools] = useState<ToolInfo[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<unknown>(null)
  const [connectTarget, setConnectTarget] = useState<ToolInfo | null>(null)
  const [apiKey, setApiKey] = useState('')
  const [extra, setExtra] = useState('')
  const [busyId, setBusyId] = useState<string | null>(null)
  const [actionError, setActionError] = useState<{ id: string; message: string } | null>(null)
  const [testResults, setTestResults] = useState<Record<string, string>>({})

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const data = await api.get<{ tools: ToolInfo[] }>('/tools')
      setTools(data.tools ?? [])
      setError(null)
    } catch (err) {
      setError(err)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const updateTool = (tool: ToolInfo) => setTools((prev) => prev.map((t) => (t.id === tool.id ? { ...t, ...tool } : t)))

  const connect = async () => {
    if (!connectTarget || !apiKey.trim()) return
    setBusyId(connectTarget.id)
    setActionError(null)
    try {
      let parsedExtra: Record<string, unknown> | undefined
      if (extra.trim()) parsedExtra = JSON.parse(extra) as Record<string, unknown>
      const data = await api.post<{ tool: ToolInfo }>(`/tools/${connectTarget.id}/connect`, { api_key: apiKey.trim(), ...(parsedExtra ? { extra: parsedExtra } : {}) })
      updateTool(data.tool)
      setTestResults((prev) => ({ ...prev, [connectTarget.id]: renderTest(data.tool.last_test) }))
      toast.success(`${connectTarget.name || connectTarget.id} connected and tested`)
      setConnectTarget(null)
      setApiKey('')
      setExtra('')
    } catch (err) {
      setActionError({ id: connectTarget.id, message: humanError(err) })
      toast.error(humanError(err))
    } finally {
      setBusyId(null)
    }
  }

  const oauth = async (tool: ToolInfo) => {
    setBusyId(tool.id)
    setActionError(null)
    try {
      const data = await api.post<{ url: string }>(`/tools/${tool.id}/oauth/start`, {})
      window.open(data.url, '_blank', 'noopener,noreferrer')
      toast.info('Complete authorization in the new tab, then refresh this page.')
    } catch (err) {
      setActionError({ id: tool.id, message: humanError(err) })
      toast.error(humanError(err))
    } finally {
      setBusyId(null)
    }
  }

  const test = async (tool: ToolInfo) => {
    setBusyId(tool.id)
    setActionError(null)
    try {
      const data = await api.post<{ tool: ToolInfo }>(`/tools/${tool.id}/test`, {})
      updateTool(data.tool)
      setTestResults((prev) => ({ ...prev, [tool.id]: renderTest(data.tool.last_test) }))
      toast.success(data.tool.error ? 'Test failed — see details below' : 'Connection test passed')
    } catch (err) {
      setActionError({ id: tool.id, message: humanError(err) })
      toast.error(humanError(err))
    } finally {
      setBusyId(null)
    }
  }

  const disconnect = async (tool: ToolInfo) => {
    setBusyId(tool.id)
    setActionError(null)
    try {
      await api.post(`/tools/${tool.id}/disconnect`, {})
      updateTool({ ...tool, connected: false, configured: false, last_test: null, error: null })
      toast.success(`${tool.name || tool.id} disconnected`)
    } catch (err) {
      setActionError({ id: tool.id, message: humanError(err) })
      toast.error(humanError(err))
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div className="space-y-5 animate-fade-up">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-white">Tools & integrations</h2>
          <p className="text-xs text-slate-400">Keys are encrypted server-side. Connecting a tool runs a real verification call.</p>
        </div>
        <Button variant="secondary" size="sm" onClick={() => void load()} icon={<RefreshCw size={14} />}>Refresh</Button>
      </div>

      {loading ? (
        <LoadingState label="Loading integrations…" />
      ) : error ? (
        <ErrorState error={error} onRetry={() => void load()} />
      ) : tools.length === 0 ? (
        <EmptyState title="No integrations registered" description="The API did not report any tools. Configure providers in Settings or Admin." icon={<Plug size={20} />} />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {tools.map((tool) => (
            <GlassCard key={tool.id} className="flex flex-col">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-royal-light/20 bg-royal/10 text-blue-300">
                    <Plug size={18} />
                  </div>
                  <div>
                    <h3 className="text-sm font-medium text-white">{tool.name || tool.id}</h3>
                    <div className="text-[10px] uppercase tracking-wider text-slate-500">{tool.auth_type || 'api_key'}</div>
                  </div>
                </div>
                <StatusPill status={tool.connected || tool.configured ? 'connected' : 'disconnected'} />
              </div>

              <p className="mt-3 flex-1 text-xs leading-relaxed text-slate-400">{tool.description || 'No description provided by the API.'}</p>

              {tool.scopes && (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {(Array.isArray(tool.scopes) ? tool.scopes : [tool.scopes]).slice(0, 6).map((scope) => (
                    <Badge key={scope} tone="slate">{scope}</Badge>
                  ))}
                </div>
              )}

              {(actionError?.id === tool.id || tool.error) && (
                <div className="mt-3 text-[11px] text-red-300">{actionError?.id === tool.id ? actionError.message : tool.error}</div>
              )}
              {testResults[tool.id] && (
                <pre className="mt-3 max-h-32 overflow-auto rounded-xl border border-white/10 bg-midnight-2/60 p-2 text-[10px] text-slate-300">{testResults[tool.id]}</pre>
              )}
              {tool.last_test && !testResults[tool.id] && (
                <div className="mt-3 text-[10px] text-slate-500">Last test: {renderTest(tool.last_test)}</div>
              )}

              <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-white/5 pt-3">
                <Button size="sm" variant={tool.configured ? 'secondary' : 'primary'} onClick={() => { setConnectTarget(tool); setApiKey(''); setExtra('') }} icon={<KeyRound size={13} />}>
                  {tool.configured ? 'Update key' : 'Connect'}
                </Button>
                {tool.auth_type === 'oauth' || /google|oauth/i.test(tool.id) ? (
                  <Button size="sm" variant="secondary" onClick={() => void oauth(tool)} loading={busyId === tool.id} icon={<ExternalLink size={13} />}>Authorize</Button>
                ) : null}
                <Button size="sm" variant="ghost" onClick={() => void test(tool)} loading={busyId === tool.id} disabled={!tool.configured && !tool.connected} icon={<TestTube2 size={13} />}>Test</Button>
                {tool.connected && (
                  <Button size="sm" variant="ghost" onClick={() => void disconnect(tool)} loading={busyId === tool.id} icon={<Unplug size={13} />}>Disconnect</Button>
                )}
                {testResults[tool.id] && (
                  <span className="ml-auto flex items-center gap-1 text-[10px] text-emerald-400">
                    {tool.error ? <XCircle size={12} /> : <CheckCircle2 size={12} />} {tool.error ? 'failed' : 'passed'}
                  </span>
                )}
              </div>
            </GlassCard>
          ))}
        </div>
      )}

      <Modal open={Boolean(connectTarget)} onClose={() => setConnectTarget(null)} title={`Connect ${connectTarget?.name || connectTarget?.id || 'tool'}`}>
        <div className="space-y-4">
          <Input label="API key / credential" type="password" value={apiKey} onChange={(e) => setApiKey(e.target.value)} placeholder="Paste the server-side credential" hint="Stored encrypted on the server. It is never saved in this browser." />
          <Textarea label="Extra configuration (optional JSON)" value={extra} onChange={(e) => setExtra(e.target.value)} rows={3} placeholder='{"model": "gpt-4o-mini"}' />
          {actionError && actionError.id === connectTarget?.id && <InlineError error={new Error(actionError.message)} />}
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setConnectTarget(null)}>Cancel</Button>
            <Button onClick={() => void connect()} loading={busyId === connectTarget?.id} disabled={!apiKey.trim()}>Connect & test</Button>
          </div>
        </div>
      </Modal>
    </div>
  )
}
