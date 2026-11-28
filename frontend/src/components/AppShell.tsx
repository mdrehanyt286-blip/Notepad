import { useEffect, useMemo, useState } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import {
  Bell, Brain, ChevronRight, Code2, Crown, Image as ImageIcon, LayoutDashboard, ListChecks,
  LogOut, Menu, MessageSquare, Mic, Plug, Settings, Shield, Sparkles, X,
} from 'lucide-react'
import { api, humanError } from '../lib/api'
import { useAuth } from '../lib/auth'
import type { AppNotification } from '../lib/types'
import { cn, initials, timeAgo } from '../lib/utils'
import { BrandName } from './Logo'
import { useToast } from './Toast'

const navGroups = [
  {
    label: 'Workspace',
    items: [
      { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
      { to: '/chat', label: 'Chat', icon: MessageSquare },
      { to: '/coding', label: 'Coding', icon: Code2 },
      { to: '/voice', label: 'Voice', icon: Mic },
      { to: '/media', label: 'Media', icon: ImageIcon },
    ],
  },
  {
    label: 'Automate',
    items: [
      { to: '/tasks', label: 'Tasks', icon: ListChecks },
      { to: '/tools', label: 'Tools', icon: Plug },
      { to: '/memory', label: 'Memory', icon: Brain },
    ],
  },
  {
    label: 'Account',
    items: [
      { to: '/settings', label: 'Settings', icon: Settings },
      { to: '/premium', label: 'Premium', icon: Crown },
      { to: '/admin', label: 'Admin', icon: Shield },
    ],
  },
]

export function Aurora() {
  return (
    <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden bg-midnight">
      <div className="absolute inset-0 opacity-[0.18]" style={{ backgroundImage: 'linear-gradient(rgba(255,255,255,0.05) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.05) 1px, transparent 1px)', backgroundSize: '48px 48px' }} />
      <div className="absolute -left-40 -top-40 h-[420px] w-[420px] rounded-full bg-royal/25 blur-[120px] animate-float" />
      <div className="absolute -right-32 top-1/4 h-[380px] w-[380px] rounded-full bg-[#6d28d9]/20 blur-[120px] animate-drift" />
      <div className="absolute bottom-0 left-1/3 h-[320px] w-[320px] rounded-full bg-gold/10 blur-[120px] animate-float" />
      <div className="absolute inset-0 bg-gradient-to-b from-midnight/20 via-transparent to-midnight" />
    </div>
  )
}

function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  const { user, logout, isOwner } = useAuth()
  return (
    <div className="flex h-full flex-col">
      <div className="border-b border-white/5 px-5 py-5">
        <NavLink to="/dashboard" onClick={onNavigate} className="block">
          <BrandName />
        </NavLink>
      </div>

      <nav className="flex-1 space-y-6 overflow-y-auto px-3 py-5">
        {navGroups.map((group) => (
          <div key={group.label}>
            <div className="mb-2 px-3 text-[10px] font-semibold uppercase tracking-[0.22em] text-slate-500">{group.label}</div>
            <div className="space-y-0.5">
              {group.items
                .filter((item) => item.to !== '/admin' || isOwner)
                .map(({ to, label, icon: Icon }) => (
                  <NavLink
                    key={to}
                    to={to}
                    onClick={onNavigate}
                    className={({ isActive }) =>
                      cn(
                        'group flex items-center justify-between rounded-xl px-3 py-2.5 text-sm transition-all',
                        isActive
                          ? 'bg-gradient-to-r from-royal/25 to-transparent text-white shadow-[inset_2px_0_0_#f5d27a]'
                          : 'text-slate-400 hover:bg-white/5 hover:text-white',
                      )
                    }
                  >
                    <span className="flex items-center gap-3">
                      <Icon size={17} className="group-hover:text-royal-light" />
                      {label}
                    </span>
                    <ChevronRight size={13} className="opacity-0 transition group-hover:opacity-50" />
                  </NavLink>
                ))}
            </div>
          </div>
        ))}
      </nav>

      <div className="border-t border-white/5 p-3">
        <div className="mb-2 flex items-center gap-3 rounded-xl px-2 py-2">
          <div className="flex h-9 w-9 items-center justify-center rounded-full border border-gold/30 bg-gradient-to-br from-royal/40 to-gold/20 text-xs font-semibold text-white">
            {initials(user?.name || user?.email)}
          </div>
          <div className="min-w-0 flex-1">
            <div className="truncate text-xs font-medium text-white">{user?.name || 'REHANVIP user'}</div>
            <div className="truncate text-[11px] text-slate-500">{user?.email}</div>
          </div>
        </div>
        <button onClick={() => void logout()} className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-sm text-slate-400 transition hover:bg-red-500/10 hover:text-red-300">
          <LogOut size={16} /> Sign out
        </button>
      </div>
    </div>
  )
}

function NotificationBell() {
  const [open, setOpen] = useState(false)
  const [items, setItems] = useState<AppNotification[]>([])
  const [loading, setLoading] = useState(false)
  const toast = useToast()

  const load = async () => {
    setLoading(true)
    try {
      const data = await api.get<{ items: AppNotification[] }>('/notifications')
      setItems(data.items ?? [])
    } catch (error) {
      toast.error(humanError(error))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
    // Refresh when tasks change via their own SSE feed.
    const refresh = () => void load()
    window.addEventListener('rehanvip:refresh-notifications', refresh)
    return () => window.removeEventListener('rehanvip:refresh-notifications', refresh)
  }, [])

  const unread = items.filter((item) => !item.read).length
  const markRead = async () => {
    try {
      await api.post('/notifications/read')
      setItems((prev) => prev.map((i) => ({ ...i, read: true })))
    } catch (error) {
      toast.error(humanError(error))
    }
  }

  return (
    <div className="relative">
      <button
        onClick={() => {
          setOpen((v) => !v)
          if (!open) void load()
        }}
        className="relative rounded-xl border border-white/10 bg-white/5 p-2 text-slate-300 transition hover:text-white"
        aria-label="Notifications"
      >
        <Bell size={17} />
        {unread > 0 && <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-gold px-1 text-[9px] font-bold text-midnight">{unread}</span>}
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
          <div className="absolute right-0 z-40 mt-2 w-[min(90vw,340px)] rounded-2xl border border-white/10 bg-panel/95 p-3 shadow-2xl backdrop-blur-xl">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-semibold text-white">Notifications</span>
              {unread > 0 && (
                <button className="text-[11px] text-blue-300 hover:text-blue-200" onClick={() => void markRead()}>
                  Mark all read
                </button>
              )}
            </div>
            {loading ? (
              <div className="py-6 text-center text-xs text-slate-500">Loading…</div>
            ) : items.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-500">No notifications yet.</div>
            ) : (
              <div className="max-h-80 space-y-1 overflow-y-auto">
                {items.map((item) => (
                  <div key={item.id} className={cn('rounded-lg px-2.5 py-2 text-xs', item.read ? 'text-slate-400' : 'bg-royal/10 text-slate-200')}>
                    <div className="font-medium">{item.title || item.message || item.body || 'Notification'}</div>
                    {item.title && (item.message || item.body) && <div className="mt-0.5 text-[11px] text-slate-400">{item.message || item.body}</div>}
                    <div className="mt-1 text-[10px] text-slate-500">{timeAgo(item.created_at)}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  )
}

export function AppShell() {
  const [drawerOpen, setDrawerOpen] = useState(false)
  const location = useLocation()
  const navigate = useNavigate()
  const { user } = useAuth()

  const pageTitle = useMemo(() => {
    const all = navGroups.flatMap((g) => g.items)
    return all.find((item) => item.to === location.pathname)?.label ?? 'REHANVIP AI'
  }, [location.pathname])

  useEffect(() => setDrawerOpen(false), [location.pathname])

  return (
    <div className="min-h-screen">
      <Aurora />
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-64 border-r border-white/[0.07] bg-midnight-2/80 backdrop-blur-xl lg:block">
        <SidebarContent />
      </aside>

      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={() => setDrawerOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-[min(84vw,290px)] border-r border-white/10 bg-midnight-2 shadow-2xl animate-[fadeUp_0.2s_ease-out]">
            <button className="absolute right-3 top-5 z-10 rounded-lg p-1 text-slate-400 hover:text-white" onClick={() => setDrawerOpen(false)} aria-label="Close menu">
              <X size={18} />
            </button>
            <SidebarContent onNavigate={() => setDrawerOpen(false)} />
          </aside>
        </div>
      )}

      <div className="lg:pl-64">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-white/[0.07] bg-midnight/75 px-4 backdrop-blur-xl sm:px-6">
          <button className="rounded-xl border border-white/10 bg-white/5 p-2 text-slate-300 lg:hidden" onClick={() => setDrawerOpen(true)} aria-label="Open menu">
            <Menu size={18} />
          </button>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <Sparkles size={15} className="text-gold-light" />
              <h1 className="truncate text-sm font-semibold text-white sm:text-base">{pageTitle}</h1>
            </div>
            <div className="hidden text-[10px] uppercase tracking-[0.18em] text-slate-500 sm:block">REHANVIP AI · {user?.role || 'member'}</div>
          </div>
          <NotificationBell />
          <button
            onClick={() => navigate('/premium')}
            className="hidden items-center gap-1.5 rounded-xl border border-gold/25 bg-gold/10 px-3 py-2 text-xs font-medium text-gold-light transition hover:bg-gold/20 sm:inline-flex"
          >
            <Crown size={14} /> {user?.is_premium ? 'Premium active' : 'Go Premium'}
          </button>
          <button
            onClick={() => navigate('/settings')}
            className="flex h-9 w-9 items-center justify-center rounded-full border border-white/10 bg-gradient-to-br from-royal/40 to-gold/20 text-xs font-semibold text-white"
            aria-label="Settings"
          >
            {initials(user?.name || user?.email)}
          </button>
        </header>

        <main className="mx-auto w-full max-w-[1500px] px-4 py-6 sm:px-6 lg:px-8">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
