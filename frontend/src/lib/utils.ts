import type { ProjectFiles } from './types'

export function cn(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ')
}

export function formatDate(value?: string | null): string {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
}

export function timeAgo(value?: string | null): string {
  if (!value) return '—'
  const date = new Date(value).getTime()
  if (Number.isNaN(date)) return value
  const seconds = Math.round((Date.now() - date) / 1000)
  if (seconds < 60) return 'just now'
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`
  return `${Math.floor(seconds / 86400)}d ago`
}

export function initials(name?: string | null): string {
  const parts = (name || 'REHAN').trim().split(/\s+/).slice(0, 2)
  return parts.map((p) => p[0]?.toUpperCase() ?? '').join('') || 'R'
}

/** /api/projects/{id} returns either a path→content map or a list of entries. */
export function normalizeFiles(files: ProjectFiles | undefined | null): Array<{ path: string; content: string }> {
  if (!files) return []
  if (Array.isArray(files)) {
    return files.map((f) => ({ path: f.path, content: f.content ?? '' }))
  }
  return Object.entries(files).map(([path, content]) => ({ path, content: typeof content === 'string' ? content : '' }))
}

export function stringifySteps(steps: unknown): string[] {
  if (!Array.isArray(steps)) return []
  return steps.map((step) => {
    if (typeof step === 'string') return step
    if (step && typeof step === 'object') {
      const obj = step as Record<string, unknown>
      return String(obj.title ?? obj.description ?? obj.name ?? obj.status ?? JSON.stringify(obj))
    }
    return String(step)
  })
}
