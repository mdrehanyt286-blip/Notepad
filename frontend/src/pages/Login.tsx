import { useEffect, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowRight, Brain, Code2, Crown, KeyRound, MessageSquare, Mic, Sparkles } from 'lucide-react'
import { Aurora } from '../components/AppShell'
import { Logo } from '../components/Logo'
import { Button, GlassCard, Input } from '../components/primitives'
import { humanError } from '../lib/api'
import { useAuth } from '../lib/auth'

export function LoginPage() {
  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const { login, register, user, loading } = useAuth()
  const navigate = useNavigate()

  useEffect(() => {
    if (!loading && user) navigate('/dashboard', { replace: true })
  }, [user, loading, navigate])

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    setBusy(true)
    try {
      if (mode === 'login') await login(email, password)
      else await register(email, password, name)
    } catch (err) {
      setError(humanError(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center px-4 py-10">
      <Aurora />
      <div className="grid w-full max-w-5xl gap-6 lg:grid-cols-[1.05fr_0.95fr]">
        <div className="relative hidden flex-col justify-between overflow-hidden rounded-3xl border border-white/10 bg-white/[0.03] p-10 backdrop-blur-xl lg:flex">
          <div className="absolute -right-20 -top-20 h-64 w-64 rounded-full bg-royal/30 blur-[100px]" />
          <div className="relative">
            <Logo size={64} />
            <h1 className="mt-8 text-3xl font-semibold tracking-tight text-white">
              Your personal
              <br />
              <span className="bg-gradient-to-r from-gold-light via-gold to-royal-light bg-clip-text text-transparent">all-in-one AI agent.</span>
            </h1>
            <p className="mt-4 max-w-md text-sm leading-relaxed text-slate-400">
              One intelligent workspace for conversation, code, voice, generative media and autonomous tasks — built for REHAN.
            </p>
          </div>
          <div className="relative mt-10 grid grid-cols-2 gap-3">
            {[
              { icon: MessageSquare, label: 'Agent chat', text: 'Streaming reasoning + tools' },
              { icon: Code2, label: 'Coding studio', text: 'Generate, debug, preview' },
              { icon: Mic, label: 'Voice', text: 'Hindi + English speech' },
              { icon: Brain, label: 'Memory', text: 'Consent-first recall' },
            ].map(({ icon: Icon, label, text }) => (
              <div key={label} className="rounded-2xl border border-white/10 bg-midnight/50 p-4">
                <Icon size={18} className="text-gold-light" />
                <div className="mt-3 text-xs font-medium text-white">{label}</div>
                <div className="mt-1 text-[11px] text-slate-500">{text}</div>
              </div>
            ))}
          </div>
          <div className="relative mt-8 flex items-center gap-2 text-[11px] text-slate-500">
            <Crown size={14} className="text-gold" /> Crafted by REHAN · Premium experience available
          </div>
        </div>

        <GlassCard className="p-7 sm:p-9">
          <div className="mb-7 flex items-center justify-between">
            <div className="lg:hidden">
              <Logo size={44} />
            </div>
            <div className="flex rounded-xl border border-white/10 bg-midnight-2/60 p-1">
              {(['login', 'register'] as const).map((m) => (
                <button
                  key={m}
                  onClick={() => { setMode(m); setError('') }}
                  className={`rounded-lg px-4 py-1.5 text-xs font-medium capitalize transition ${mode === m ? 'bg-royal text-white shadow-glow' : 'text-slate-400 hover:text-white'}`}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>

          <div className="mb-6">
            <div className="mb-2 flex items-center gap-2 text-gold-light">
              <Sparkles size={15} />
              <span className="text-[10px] uppercase tracking-[0.25em]">Welcome to the OS</span>
            </div>
            <h2 className="text-2xl font-semibold text-white">{mode === 'login' ? 'Welcome back' : 'Create your account'}</h2>
            <p className="mt-1 text-xs text-slate-400">
              {mode === 'login' ? 'Sign in to your private AI workspace.' : 'Start your private AI workspace in seconds.'}
            </p>
          </div>

          <form onSubmit={submit} className="space-y-4">
            {mode === 'register' && (
              <Input label="Your name" value={name} onChange={(e) => setName(e.target.value)} placeholder="REHAN or your name" required autoComplete="name" />
            )}
            <Input label="Email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" required autoComplete="email" />
            <Input label="Password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="At least 8 characters" required minLength={8} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} />
            {error && <div className="rounded-xl border border-red-400/25 bg-red-400/10 px-3 py-2 text-xs text-red-300">{error}</div>}
            <Button type="submit" loading={busy} className="w-full">
              {mode === 'login' ? 'Sign in' : 'Create account'} <ArrowRight size={15} />
            </Button>
          </form>

          <div className="mt-6 rounded-xl border border-gold/20 bg-gold/[0.05] p-3 text-[11px] leading-relaxed text-slate-400">
            <div className="mb-1 flex items-center gap-1.5 font-medium text-gold-light">
              <KeyRound size={13} /> Provider setup
            </div>
            AI provider keys are configured server-side by the owner in Settings / Admin. Secret keys are never stored in this browser, so features requiring a provider will show a configuration state until a key is added.
          </div>
        </GlassCard>
      </div>
    </div>
  )
}
