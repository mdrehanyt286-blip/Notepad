import { useCallback, useEffect, useState } from 'react'
import { Check, Crown, ExternalLink, QrCode, Receipt, Sparkles } from 'lucide-react'
import { Modal } from '../components/Modal'
import { Badge, Button, GlassCard, Input, SectionTitle, StatusPill } from '../components/primitives'
import { EmptyState, ErrorState, InlineError, LoadingState } from '../components/States'
import { useToast } from '../components/Toast'
import { api, apiUrl, getToken, humanError } from '../lib/api'
import type { Payment, Plan, PlansResponse } from '../lib/types'
import { cn, formatDate } from '../lib/utils'
import { useAuth } from '../lib/auth'

export function PremiumPage() {
  const toast = useToast()
  const { user, refresh } = useAuth()
  const [data, setData] = useState<PlansResponse | null>(null)
  const [payments, setPayments] = useState<Payment[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<unknown>(null)
  const [actionError, setActionError] = useState<unknown>(null)
  const [selected, setSelected] = useState<Plan | null>(null)
  const [upiRef, setUpiRef] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    const results = await Promise.allSettled([
      api.get<PlansResponse>('/plans'),
      api.get<{ payments: Payment[] }>('/payments/mine'),
    ])
    if (results[0].status === 'fulfilled') { setData(results[0].value); setError(null) }
    else setError(results[0].reason)
    if (results[1].status === 'fulfilled') setPayments(results[1].value.payments ?? [])
    setLoading(false)
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const submitPayment = async () => {
    if (!selected || !upiRef.trim()) return
    setBusy(true)
    setActionError(null)
    try {
      const data = await api.post<{ payment: Payment }>('/payments', { plan_id: selected.id, upi_ref: upiRef.trim() })
      setPayments((prev) => [data.payment, ...prev])
      setSelected(null)
      setUpiRef('')
      toast.success('Payment reference submitted for review')
      void refresh()
    } catch (err) {
      setActionError(err)
      toast.error(humanError(err))
    } finally {
      setBusy(false)
    }
  }

  const planTone = (index: number) => index === 2 ? 'border-gold/50 shadow-gold' : 'border-white/10'

  if (loading) return <LoadingState label="Loading plans…" />

  return (
    <div className="space-y-6 animate-fade-up">
      <div className="text-center">
        <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl border border-gold/30 bg-gold/10 text-gold-light shadow-gold">
          <Crown size={26} />
        </div>
        <h2 className="text-2xl font-semibold tracking-tight text-white">REHANVIP <span className="text-gold-light">Premium</span></h2>
        <p className="mx-auto mt-2 max-w-xl text-sm text-slate-400">Unlock the full AI operating system. Plans are activated by the owner after UPI payment review.</p>
        {user?.is_premium && <Badge tone="green" className="mt-3">Premium active{user.premium_until ? ` until ${formatDate(user.premium_until)}` : ''}</Badge>}
      </div>

      {Boolean(error) && <ErrorState error={error} onRetry={() => void load()} />}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {(data?.plans ?? []).map((plan, index) => (
          <GlassCard key={plan.id} className={cn('flex flex-col border', planTone(index))}>
            {index === 2 && <div className="absolute right-3 top-3"><Badge tone="gold">Popular</Badge></div>}
            <div className="text-xs font-medium uppercase tracking-wider text-slate-400">{plan.label || `${plan.months || 1} month${plan.months === 1 ? '' : 's'}`}</div>
            <div className="mt-3 flex items-end gap-1">
              <span className="text-3xl font-semibold text-white">₹{plan.price_inr ?? '—'}</span>
              {typeof plan.price_inr === 'number' && <span className="mb-1 text-xs text-slate-500">/ {plan.months || 1} mo</span>}
            </div>
            <ul className="mt-4 flex-1 space-y-2 text-xs text-slate-400">
              {['Priority AI access', 'All workspace modules', 'Premium models when configured', 'Direct owner support'].map((feature) => (
                <li key={feature} className="flex items-start gap-2"><Check size={13} className="mt-0.5 shrink-0 text-gold-light" /> {feature}</li>
              ))}
            </ul>
            <Button className="mt-5 w-full" variant={index === 2 ? 'gold' : 'secondary'} onClick={() => { setSelected(plan); setUpiRef(''); setActionError(null) }}>
              Choose plan
            </Button>
          </GlassCard>
        ))}
        {(data?.plans ?? []).length === 0 && !error && (
          <div className="sm:col-span-2 xl:col-span-4">
            <EmptyState title="No plans available" description="The API did not return any plans. Check back after the owner configures them." icon={<Crown size={20} />} />
          </div>
        )}
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <GlassCard>
          <SectionTitle title="Pay by UPI" subtitle="Pay, then submit your UPI reference for manual approval" action={<QrCode size={16} className="text-gold-light" />} />
          <div className="space-y-4">
            <div className="rounded-xl border border-white/10 bg-midnight-2/60 p-4">
              <div className="text-[10px] uppercase tracking-wider text-slate-500">UPI ID</div>
              <div className="mt-1 font-mono text-sm text-gold-light">{data?.upi_id || 'Not configured by the owner yet'}</div>
            </div>
            {data?.qr_url ? (
              <div className="flex justify-center rounded-xl border border-white/10 bg-white p-3">
                <img src={`${apiUrl(data.qr_url.startsWith('/api/') ? data.qr_url.slice(4) : data.qr_url)}?token=${encodeURIComponent(getToken() || '')}`} alt="UPI payment QR code" className="h-48 w-48 object-contain" />
              </div>
            ) : (
              <div className="flex h-32 flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-white/10 text-xs text-slate-500">
                <QrCode size={20} /> No QR code configured
              </div>
            )}
            <Button className="w-full" onClick={() => data?.plans?.[0] && setSelected(data.plans[0])} disabled={!data?.plans?.length}>
              <Receipt size={14} /> Submit payment reference
            </Button>
          </div>
        </GlassCard>

        <GlassCard>
          <SectionTitle title="My payments" subtitle={`${payments.length} submission(s)`} />
          {payments.length === 0 ? (
            <EmptyState title="No payments yet" description="After you submit a UPI reference, its review status will appear here." icon={<Receipt size={20} />} />
          ) : (
            <div className="max-h-96 space-y-2 overflow-y-auto">
              {payments.map((payment) => (
                <div key={payment.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/5 bg-white/[0.02] px-3 py-2.5">
                  <div>
                    <div className="text-xs text-white">{payment.plan_label || `Plan ${payment.plan_id ?? ''}`} {typeof payment.amount === 'number' && <span className="text-slate-400">· ₹{payment.amount}</span>}</div>
                    <div className="mt-0.5 font-mono text-[10px] text-slate-500">{payment.upi_ref || 'No reference'} · {formatDate(payment.created_at)}</div>
                  </div>
                  <StatusPill status={payment.status} />
                </div>
              ))}
            </div>
          )}
          <div className="mt-4 rounded-xl border border-gold/20 bg-gold/5 p-3 text-xs text-slate-300">
            <div className="mb-1 font-medium text-gold-light">Support</div>
            Reach the owner on Telegram:{' '}
            <a href="https://t.me/CHAT_VIP123" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-blue-300 hover:text-blue-200">
              @CHAT_VIP123 <ExternalLink size={11} />
            </a>
            <div className="mt-1 text-[11px] text-slate-500">{data?.support || 'Payment questions and activation help are handled there.'}</div>
          </div>
        </GlassCard>
      </div>

      <div className="flex items-center justify-center gap-2 text-[11px] text-slate-500">
        <Sparkles size={12} className="text-gold" /> Built by REHAN · Premium is reviewed manually, never auto-activated by this browser.
      </div>

      <Modal open={Boolean(selected)} onClose={() => setSelected(null)} title={`Subscribe · ${selected?.label || ''}`}>
        <div className="space-y-4">
          <div className="rounded-xl border border-white/10 bg-midnight-2/60 p-3 text-xs text-slate-300">
            Pay ₹{selected?.price_inr ?? '—'} to <span className="font-mono text-gold-light">{data?.upi_id || '(UPI not configured)'}</span>, then paste the UPI transaction reference below.
          </div>
          {data?.qr_url && <img src={`${apiUrl(data.qr_url.startsWith('/api/') ? data.qr_url.slice(4) : data.qr_url)}?token=${encodeURIComponent(getToken() || '')}`} alt="UPI QR" className="mx-auto h-40 w-40 rounded-lg bg-white p-2" />}
          <Input label="UPI reference number" value={upiRef} onChange={(e) => setUpiRef(e.target.value)} placeholder="e.g. 412345678901" />
          {Boolean(actionError) && <InlineError error={actionError} />}
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setSelected(null)}>Cancel</Button>
            <Button variant="gold" onClick={() => void submitPayment()} loading={busy} disabled={!upiRef.trim()}>Submit reference</Button>
          </div>
        </div>
      </Modal>
    </div>
  )
}
