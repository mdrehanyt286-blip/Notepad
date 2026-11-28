import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'
import { CheckCircle2, Info, X, XCircle } from 'lucide-react'
import { cn } from '../lib/utils'

type ToastType = 'success' | 'error' | 'info'
interface ToastItem {
  id: number
  message: string
  type: ToastType
}
interface ToastContextValue {
  toast: (message: string, type?: ToastType) => void
  success: (message: string) => void
  error: (message: string) => void
  info: (message: string) => void
}

const ToastContext = createContext<ToastContextValue | null>(null)
let counter = 0

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([])

  const toast = useCallback((message: string, type: ToastType = 'info') => {
    const id = ++counter
    setItems((prev) => [...prev, { id, message, type }])
    window.setTimeout(() => setItems((prev) => prev.filter((i) => i.id !== id)), 5000)
  }, [])

  const value = useMemo<ToastContextValue>(
    () => ({ toast, success: (m) => toast(m, 'success'), error: (m) => toast(m, 'error'), info: (m) => toast(m, 'info') }),
    [toast],
  )

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="pointer-events-none fixed right-4 top-4 z-[100] flex w-[min(92vw,360px)] flex-col gap-2">
        {items.map((item) => (
          <div
            key={item.id}
            className={cn(
              'pointer-events-auto flex items-start gap-3 rounded-xl border bg-panel/95 px-4 py-3 text-sm text-slate-100 shadow-2xl backdrop-blur-xl',
              item.type === 'success' && 'border-emerald-400/30',
              item.type === 'error' && 'border-red-400/35',
              item.type === 'info' && 'border-royal-light/30',
            )}
          >
            {item.type === 'success' ? (
              <CheckCircle2 size={17} className="mt-0.5 shrink-0 text-emerald-400" />
            ) : item.type === 'error' ? (
              <XCircle size={17} className="mt-0.5 shrink-0 text-red-400" />
            ) : (
              <Info size={17} className="mt-0.5 shrink-0 text-blue-400" />
            )}
            <span className="flex-1 leading-relaxed">{item.message}</span>
            <button onClick={() => setItems((prev) => prev.filter((i) => i.id !== item.id))} className="text-slate-500 hover:text-white">
              <X size={15} />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  )
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext)
  if (!ctx) throw new Error('useToast must be used inside ToastProvider')
  return ctx
}
