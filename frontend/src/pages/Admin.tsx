import { useCallback, useEffect, useState } from 'react'
import { Activity, CheckCircle2, Database, Download, FileWarning, Flag, Shield, Users, XCircle } from 'lucide-react'
import { Badge, Button, GlassCard, Input, SectionTitle, Select, StatusPill, Toggle } from '../components/primitives'
import { EmptyState, ErrorState, InlineError, LoadingState } from '../components/States'
import { useToast } from '../components/Toast'
import { api, downloadFile, humanError } from '../lib/api'
import { useAuth } from '../lib/auth'
import type { AdminOverview, AdminSettings, AdminProvider, Payment, User } from '../lib/types'
import { cn, formatDate } from '../lib/utils'

type AdminTab = 'overview' | 'users' | 'logs' | 'providers' | 'settings' | 'payments'
const tabs: Array<{ id: AdminTab; label: string; icon: typeof Users }> = [
  { id: 'overview', label: 'Overview', icon: Activity },
  { id: 'users', label: 'Users', icon: Users },
  { id: 'logs', label: 'Logs', icon: FileWarning },
  { id: 'providers', label: 'Providers', icon: Database },
  { id: 'settings', label: 'Settings', icon: Flag },
  { id: 'payments', label: 'Payments', icon: CheckCircle2 },
]

export function AdminPage() {
  const toast = useToast()
  const { user, isOwner, loading: authLoading } = useAuth()
  const [tab, setTab] = useState<AdminTab>('overview')
  const [overview, setOverview] = useState<AdminOverview | null>(null)
  const [users, setUsers] = useState<User[]>([])
  const [payments, setPayments] = useState<Payment[]>([])
  const [logs, setLogs] = useState<Record<string, unknown>[]>([])
  const [logType, setLogType] = useState<'usage' | 'error' | 'audit'>('usage')
  const [settings, setSettings] = useState<AdminSettings | null>(null)
  const [settingsText, setSettingsText] = useState('')
  const [providers, setProviders] = useState<AdminProvider[] | null>(null)
  const [providersText, setProvidersText] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<unknown>(null)
  const [actionError, setActionError] = useState<unknown>(null)
  const [busy, setBusy] = useState(false)

  const loadOverview = useCallback(async () => {
    try {
      const data = await api.get<AdminOverview>('/admin/overview')
      setOverview(data)
      setError(null)
    } catch (err) {
      setError(err)
    }
  }, [])

  const loadUsers = useCallback(async () => {
    try {
      const data = await api.get<{ users: User[] }>('/admin/users')
      setUsers(data.users ?? [])
    } catch (err) {
      setError(err)
    }
  }, [])

  const loadPayments = useCallback(async () => {
    try {
      const data = await api.get<{ payments: Payment[] }>('/admin/payments')
      setPayments(data.payments ?? [])
    } catch (err) {
      setError(err)
    }
  }, [])

  const loadLogs = useCallback(async (type: 'usage' | 'error' | 'audit') => {
    try {
      const data = await api.get<{ items: Record<string, unknown>[] }>(`/admin/logs?type=${type}`)
      setLogs(data.items ?? [])
    } catch (err) {
      setError(err)
    }
  }, [])

  const loadSettings = useCallback(async () => {
    try {
      const data = await api.get<{ settings: AdminSettings } | AdminSettings>('/admin/settings')
      const value = (data as { settings?: AdminSettings }).settings ?? (data as AdminSettings)
      setSettings(value)
      setSettingsText(JSON.stringify(value, null, 2))
    } catch (err) {
      setError(err)
    }
  }, [])

  const loadProviders = useCallback(async () => {
    try {
      const data = await api.get<{ providers: AdminProvider[] } | AdminProvider[]>('/admin/providers')
      const value = Array.isArray(data) ? data : data.providers
      setProviders(value)
      setProvidersText(JSON.stringify(value, null, 2))
    } catch (err) {
      setError(err)
    }
  }, [])

  useEffect(() => {
    if (!isOwner) return
    setLoading(true)
    void Promise.all([loadOverview(), loadUsers(), loadPayments(), loadSettings(), loadProviders(), loadLogs('usage')]).finally(() => setLoading(false))
  }, [isOwner, loadOverview, loadUsers, loadPayments, loadSettings, loadProviders, loadLogs])

  useEffect(() => {
    if (isOwner && tab === 'logs') void loadLogs(logType)
  }, [isOwner, tab, logType, loadLogs])

  const patchUser = async (target: User, patch: Partial<User>) => {
    setBusy(true)
    setActionError(null)
    try {
      const data = await api.patch<{ user: User }>(`/admin/users/${target.id}`, patch)
      setUsers((prev) => prev.map((u) => (String(u.id) === String(target.id) ? { ...u, ...data.user } : u)))
      toast.success('User updated')
    } catch (err) {
      setActionError(err)
      toast.error(humanError(err))
    } finally {
      setBusy(false)
    }
  }

  const moderatePayment = async (payment: Payment, action: 'approve' | 'reject') => {
    setBusy(true)
    setActionError(null)
    try {
      const data = await api.post<{ payment: Payment }>(`/admin/payments/${payment.id}/${action}`, {})
      setPayments((prev) => prev.map((p) => (String(p.id) === String(payment.id) ? data.payment : p)))
      void loadOverview()
      toast.success(`Payment ${action}d`)
    } catch (err) {
      setActionError(err)
      toast.error(humanError(err))
    } finally {
      setBusy(false)
    }
  }

  const saveJson = async (kind: 'settings' | 'providers') => {
    setBusy(true)
    setActionError(null)
    try {
      const value = JSON.parse(kind === 'settings' ? settingsText : providersText) as unknown
      const data = await api.put<{ settings?: AdminSettings; providers?: AdminProvider[] }>(`/admin/${kind}`, value)
      if (kind === 'settings') {
        const next = data.settings ?? (value as AdminSettings)
        setSettings(next)
        setSettingsText(JSON.stringify(next, null, 2))
      } else {
        const next = data.providers ?? (value as AdminProvider[])
        setProviders(next)
        setProvidersText(JSON.stringify(next, null, 2))
      }
      toast.success(`${kind === 'settings' ? 'Settings' : 'Providers'} saved server-side`)
    } catch (err) {
      setActionError(err instanceof SyntaxError ? new Error('Invalid JSON — check your edits.') : err)
      toast.error('Could not save configuration')
    } finally {
      setBusy(false)
    }
  }

  if (authLoading) return <LoadingState label="Checking access…" />
  if (!isOwner) {
    return (
      <div className="mx-auto max-w-xl pt-10">
        <GlassCard className="border-red-400/25 text-center">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-red-400/25 bg-red-400/10 text-red-300"><Shield size={24} /></div>
          <h2 className="text-lg font-semibold text-white">Access denied</h2>
          <p className="mt-2 text-sm text-slate-400">The admin console is restricted to the REHANVIP owner and administrators. Your account has the role “{user?.role || 'user'}”.</p>
        </GlassCard>
      </div>
    )
  }

  const statCards = [
    { label: 'Users', value: overview?.users ?? '—' },
    { label: 'Active users', value: overview?.active_users ?? '—' },
    { label: 'Premium users', value: overview?.premium_users ?? '—' },
    { label: 'Pending revenue', value: overview?.revenue_pending != null ? `₹${overview.revenue_pending}` : '—' },
    { label: 'Requests today', value: overview?.requests_today ?? '—' },
    { label: 'Errors today', value: overview?.errors_today ?? '—' },
  ]

  return (
    <div className="space-y-5 animate-fade-up">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-white">Owner console</h2>
          <p className="text-xs text-slate-400">REHAN-only controls for users, providers, payments and system configuration.</p>
        </div>
        <Button variant="secondary" size="sm" onClick={() => void downloadFile('/admin/backup', 'rehanvip-backup.sqlite').catch((e) => toast.error(humanError(e)))} icon={<Download size={14} />}>
          Download backup
        </Button>
      </div>

      <div className="flex flex-wrap gap-2">
        {tabs.map(({ id, label, icon: Icon }) => (
          <button key={id} onClick={() => setTab(id)} className={cn('flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs transition', tab === id ? 'border-royal-light/40 bg-royal/20 text-white' : 'border-white/10 text-slate-400 hover:text-white')}>
            <Icon size={13} /> {label}
          </button>
        ))}
      </div>

      {Boolean(actionError) && <InlineError error={actionError} />}
      {loading ? (
        <LoadingState label="Loading admin data…" />
      ) : error ? (
        <ErrorState error={error} onRetry={() => { void loadOverview(); void loadUsers(); void loadPayments(); void loadSettings(); void loadProviders() }} />
      ) : (
        <>
          {tab === 'overview' && (
            <>
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {statCards.map((stat) => (
                  <GlassCard key={stat.label}>
                    <div className="text-[11px] uppercase tracking-wider text-slate-500">{stat.label}</div>
                    <div className="mt-2 text-2xl font-semibold text-white">{stat.value}</div>
                  </GlassCard>
                ))}
              </div>
              <GlassCard>
                <SectionTitle title="Backend health" />
                <pre className="max-h-64 overflow-auto rounded-xl border border-white/5 bg-midnight-2/60 p-3 text-[11px] text-slate-300">{overview?.health ? JSON.stringify(overview.health, null, 2) : 'No health details reported.'}</pre>
              </GlassCard>
            </>
          )}

          {tab === 'users' && (
            <GlassCard>
              <SectionTitle title={`Users · ${users.length}`} subtitle="Change roles, premium access or account availability" />
              {users.length === 0 ? <EmptyState title="No users found" /> : (
                <div className="space-y-2">
                  {users.map((account) => (
                    <div key={account.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-white/5 bg-white/[0.02] p-3">
                      <div className="min-w-[160px] flex-1">
                        <div className="text-xs text-white">{account.name || account.email}</div>
                        <div className="text-[11px] text-slate-500">{account.email} · joined {formatDate(account.created_at)}</div>
                      </div>
                      <Select
                        value={account.role || 'user'}
                        onChange={(e) => void patchUser(account, { role: e.target.value })}
                        options={['user', 'admin', 'owner'].map((r) => ({ value: r, label: r }))}
                        className="w-28"
                      />
                      <div className="flex items-center gap-2 text-[11px] text-slate-400">
                        Premium <Toggle checked={Boolean(account.is_premium)} onChange={(v) => void patchUser(account, { is_premium: v })} label="Premium" />
                      </div>
                      <div className="flex items-center gap-2 text-[11px] text-slate-400">
                        Enabled <Toggle checked={account.enabled !== false} onChange={(v) => void patchUser(account, { enabled: v })} label="Enabled" />
                      </div>
                      {busy && <span className="text-[10px] text-blue-300">Saving…</span>}
                    </div>
                  ))}
                </div>
              )}
            </GlassCard>
          )}

          {tab === 'logs' && (
            <GlassCard>
              <SectionTitle title="Logs" action={
                <Select value={logType} onChange={(e) => setLogType(e.target.value as 'usage' | 'error' | 'audit')} options={['usage', 'error', 'audit'].map((t) => ({ value: t, label: t }))} className="w-32" />
              } />
              {logs.length === 0 ? <EmptyState title={`No ${logType} logs`} /> : (
                <div className="max-h-[65vh] space-y-1 overflow-y-auto">
                  {logs.map((log, i) => (
                    <details key={i} className="rounded-lg border border-white/5 bg-white/[0.02] px-3 py-2 text-xs">
                      <summary className="cursor-pointer text-slate-300">
                        {String(log.event || log.type || log.message || log.action || `Entry ${i + 1}`)}
                        <span className="ml-2 text-[10px] text-slate-500">{formatDate(String(log.created_at || log.timestamp || ''))}</span>
                      </summary>
                      <pre className="mt-2 overflow-auto text-[10px] text-slate-400">{JSON.stringify(log, null, 2)}</pre>
                    </details>
                  ))}
                </div>
              )}
            </GlassCard>
          )}

          {tab === 'providers' && (
            <GlassCard>
              <SectionTitle title="Provider configuration" subtitle="Values are merged with server environment overrides; keys come back masked" action={<Button size="sm" onClick={() => void saveJson('providers')} loading={busy}>Save</Button>} />
              <textarea value={providersText} onChange={(e) => setProvidersText(e.target.value)} spellCheck={false} rows={18} className="w-full rounded-xl border border-white/10 bg-[#030612] p-3 font-mono text-xs text-slate-200 focus:border-royal-light/50 focus:outline-none" />
              {providers && <div className="mt-3 flex flex-wrap gap-2">{(Array.isArray(providers) ? providers : []).map((p, i) => <Badge key={p.id || i} tone={p.configured ? 'green' : 'slate'}>{p.name || p.id || `Provider ${i + 1}`}</Badge>)}</div>}
            </GlassCard>
          )}

          {tab === 'settings' && (
            <GlassCard>
              <SectionTitle title="Global settings" subtitle="Feature flags, UPI ID, QR URL and model allowlist" action={<Button size="sm" onClick={() => void saveJson('settings')} loading={busy}>Save</Button>} />
              <textarea value={settingsText} onChange={(e) => setSettingsText(e.target.value)} spellCheck={false} rows={18} className="w-full rounded-xl border border-white/10 bg-[#030612] p-3 font-mono text-xs text-slate-200 focus:border-royal-light/50 focus:outline-none" />
              {settings && <p className="mt-3 text-[11px] text-slate-500">Current keys: {Object.keys(settings).join(', ') || 'none'}</p>}
            </GlassCard>
          )}

          {tab === 'payments' && (
            <GlassCard>
              <SectionTitle title={`Payment reviews · ${payments.length}`} subtitle="Approval activates premium automatically on the server" />
              {payments.length === 0 ? <EmptyState title="No payment submissions" /> : (
                <div className="space-y-2">
                  {payments.map((payment) => (
                    <div key={payment.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-white/5 bg-white/[0.02] p-3">
                      <div className="min-w-[180px] flex-1">
                        <div className="text-xs text-white">{payment.user_email || `User ${payment.id}`} · {payment.plan_label || `Plan ${payment.plan_id ?? ''}`}</div>
                        <div className="font-mono text-[11px] text-slate-500">{payment.upi_ref || 'no ref'} · {formatDate(payment.created_at)}</div>
                      </div>
                      <StatusPill status={payment.status} />
                      {(payment.status === 'pending' || !payment.status) && (
                        <>
                          <Button size="sm" onClick={() => void moderatePayment(payment, 'approve')} loading={busy} icon={<CheckCircle2 size={13} />}>Approve</Button>
                          <Button size="sm" variant="danger" onClick={() => void moderatePayment(payment, 'reject')} loading={busy} icon={<XCircle size={13} />}>Reject</Button>
                        </>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </GlassCard>
          )}
        </>
      )}

      <p className="text-center text-[11px] text-slate-500">Owner access · {user?.email}</p>
    </div>
  )
}
