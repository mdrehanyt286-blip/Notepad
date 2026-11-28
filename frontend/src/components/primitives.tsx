import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from 'react'
import { Loader2 } from 'lucide-react'
import { cn } from '../lib/utils'

type Variant = 'primary' | 'secondary' | 'ghost' | 'gold' | 'danger'

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant
  size?: 'sm' | 'md'
  loading?: boolean
  icon?: ReactNode
}

const variants: Record<Variant, string> = {
  primary:
    'bg-gradient-to-r from-royal to-royal-light text-white shadow-[0_8px_24px_-10px_rgba(47,92,255,0.9)] hover:from-royal-light hover:to-royal',
  secondary: 'bg-white/[0.06] text-slate-100 border border-white/10 hover:bg-white/[0.11] hover:border-white/20',
  ghost: 'text-slate-300 hover:bg-white/[0.06] hover:text-white',
  gold: 'bg-gradient-to-r from-gold to-gold-light text-midnight font-semibold hover:brightness-110 shadow-gold',
  danger: 'bg-red-500/15 text-red-300 border border-red-500/25 hover:bg-red-500/25',
}

export function Button({ variant = 'primary', size = 'md', loading, icon, className, children, disabled, ...rest }: ButtonProps) {
  return (
    <button
      className={cn(
        'inline-flex items-center justify-center gap-2 rounded-xl font-medium transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-royal-light/70 disabled:cursor-not-allowed disabled:opacity-50 active:scale-[0.98]',
        size === 'sm' ? 'px-3 py-1.5 text-xs' : 'px-4 py-2.5 text-sm',
        variants[variant],
        className,
      )}
      disabled={disabled || loading}
      {...rest}
    >
      {loading ? <Loader2 size={15} className="animate-spin" /> : icon}
      {children}
    </button>
  )
}

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string
  hint?: string
}

export function Input({ label, hint, className, id, ...rest }: InputProps) {
  return (
    <label className="block space-y-1.5" htmlFor={id}>
      {label && <span className="block text-xs font-medium text-slate-300">{label}</span>}
      <input
        id={id}
        className={cn(
          'w-full rounded-xl border border-white/10 bg-midnight-2/70 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 transition focus:border-royal-light/60 focus:outline-none focus:ring-2 focus:ring-royal/25',
          className,
        )}
        {...rest}
      />
      {hint && <span className="block text-[11px] text-slate-500">{hint}</span>}
    </label>
  )
}

interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string
  hint?: string
}

export function Textarea({ label, hint, className, id, ...rest }: TextareaProps) {
  return (
    <label className="block space-y-1.5" htmlFor={id}>
      {label && <span className="block text-xs font-medium text-slate-300">{label}</span>}
      <textarea
        id={id}
        className={cn(
          'w-full rounded-xl border border-white/10 bg-midnight-2/70 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 transition focus:border-royal-light/60 focus:outline-none focus:ring-2 focus:ring-royal/25',
          className,
        )}
        {...rest}
      />
      {hint && <span className="block text-[11px] text-slate-500">{hint}</span>}
    </label>
  )
}

interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label?: string
  options: Array<{ value: string; label: string }>
}

export function Select({ label, options, className, ...rest }: SelectProps) {
  return (
    <label className="block space-y-1.5">
      {label && <span className="block text-xs font-medium text-slate-300">{label}</span>}
      <select
        className={cn(
          'w-full rounded-xl border border-white/10 bg-midnight-2/70 px-3 py-2.5 text-sm text-white transition focus:border-royal-light/60 focus:outline-none focus:ring-2 focus:ring-royal/25 [&>option]:bg-panel',
          className,
        )}
        {...rest}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  )
}

export function GlassCard({ className, children, ...rest }: { className?: string; children: ReactNode } & React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        'relative overflow-hidden rounded-2xl border border-white/10 bg-white/[0.035] p-5 shadow-[0_20px_60px_-30px_rgba(0,0,0,0.9)] backdrop-blur-xl',
        className,
      )}
      {...rest}
    >
      {children}
    </div>
  )
}

type Tone = 'blue' | 'gold' | 'green' | 'red' | 'slate' | 'purple'
const badgeTones: Record<Tone, string> = {
  blue: 'border-royal-light/30 bg-royal/15 text-blue-200',
  gold: 'border-gold/30 bg-gold/10 text-gold-light',
  green: 'border-emerald-400/30 bg-emerald-400/10 text-emerald-300',
  red: 'border-red-400/30 bg-red-400/10 text-red-300',
  slate: 'border-white/10 bg-white/5 text-slate-300',
  purple: 'border-violet-400/30 bg-violet-400/10 text-violet-300',
}

export function Badge({ tone = 'slate', children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return <span className={cn('inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium', badgeTones[tone], className)}>{children}</span>
}

const statusTones: Record<string, Tone> = {
  pending: 'gold',
  queued: 'gold',
  running: 'blue',
  completed: 'green',
  approved: 'green',
  success: 'green',
  connected: 'green',
  configured: 'green',
  active: 'green',
  failed: 'red',
  rejected: 'red',
  error: 'red',
  disconnected: 'slate',
  disabled: 'slate',
  paused: 'slate',
}

export function StatusPill({ status, label }: { status?: string | null; label?: string }) {
  const tone = statusTones[(status || '').toLowerCase()] ?? 'slate'
  return (
    <Badge tone={tone}>
      <span className={cn('h-1.5 w-1.5 rounded-full', tone === 'slate' ? 'bg-slate-400' : tone === 'gold' ? 'bg-gold-light' : tone === 'red' ? 'bg-red-400' : tone === 'blue' ? 'bg-blue-400' : 'bg-emerald-400')} />
      {label ?? status ?? 'unknown'}
    </Badge>
  )
}

export function SectionTitle({ title, subtitle, action }: { title: string; subtitle?: string; action?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h2 className="text-lg font-semibold text-white">{title}</h2>
        {subtitle && <p className="mt-1 text-xs text-slate-400">{subtitle}</p>}
      </div>
      {action}
    </div>
  )
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (next: boolean) => void; label?: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={cn('relative h-6 w-11 shrink-0 rounded-full border transition-colors', checked ? 'border-royal-light bg-royal' : 'border-white/15 bg-white/10')}
    >
      <span className={cn('absolute top-0.5 h-4.5 w-4.5 rounded-full bg-white shadow transition-all', checked ? 'left-[22px]' : 'left-0.5')} style={{ height: 18, width: 18 }} />
    </button>
  )
}
