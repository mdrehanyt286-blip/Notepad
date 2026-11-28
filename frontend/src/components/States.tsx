import type { ReactNode } from 'react'
import { AlertTriangle, Inbox, Loader2, ServerOff, Settings2 } from 'lucide-react'
import { Button, GlassCard } from './primitives'
import { humanError, isConfigurationError } from '../lib/api'

export function LoadingState({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="flex min-h-40 flex-col items-center justify-center gap-3 text-slate-400">
      <Loader2 size={24} className="animate-spin text-royal-light" />
      <span className="text-sm">{label}</span>
    </div>
  )
}

export function EmptyState({ title, description, icon, action }: { title: string; description?: string; icon?: ReactNode; action?: ReactNode }) {
  return (
    <GlassCard className="flex flex-col items-center justify-center py-12 text-center">
      <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl border border-white/10 bg-white/5 text-slate-400">
        {icon ?? <Inbox size={22} />}
      </div>
      <h3 className="text-sm font-semibold text-white">{title}</h3>
      {description && <p className="mt-1 max-w-sm text-xs leading-relaxed text-slate-400">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </GlassCard>
  )
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const config = isConfigurationError(error)
  const Icon = config ? Settings2 : ServerOff
  return (
    <GlassCard className="border-gold/20 text-center">
      <div className={`mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl border ${config ? 'border-gold/30 bg-gold/10 text-gold-light' : 'border-red-400/25 bg-red-400/10 text-red-300'}`}>
        <Icon size={22} />
      </div>
      <h3 className="text-sm font-semibold text-white">{config ? 'AI provider not configured' : 'Could not load this data'}</h3>
      <p className="mx-auto mt-2 max-w-lg text-xs leading-relaxed text-slate-400">{humanError(error)}</p>
      {onRetry && (
        <Button variant="secondary" size="sm" className="mt-4" onClick={onRetry}>
          Try again
        </Button>
      )}
    </GlassCard>
  )
}

export function InlineError({ error }: { error: unknown }) {
  if (!error) return null
  const config = isConfigurationError(error)
  return (
    <div className={`flex items-start gap-2 rounded-xl border px-3 py-2 text-xs ${config ? 'border-gold/25 bg-gold/5 text-gold-light' : 'border-red-400/25 bg-red-400/5 text-red-300'}`}>
      <AlertTriangle size={14} className="mt-0.5 shrink-0" />
      <span>{humanError(error)}</span>
    </div>
  )
}
