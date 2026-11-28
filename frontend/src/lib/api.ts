import type { ChatRequest, StreamEvent, UploadedFile } from './types'

const TOKEN_KEY = 'rehanvip_token'
export const UNAUTHORIZED_EVENT = 'rehanvip:unauthorized'

/** Empty for same-origin dev (Vite proxy); set VITE_API_URL for split hosting. */
export const API_BASE = String((import.meta.env.VITE_API_URL as string | undefined) || '').replace(/\/$/, '')
export const apiUrl = (path: string) => `${API_BASE}/api${path.startsWith('/') ? path : `/${path}`}`

export class ApiError extends Error {
  status: number
  code?: string
  details?: unknown

  constructor(message: string, status = 0, code?: string, details?: unknown) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.details = details
  }
}

export const getToken = (): string | null => localStorage.getItem(TOKEN_KEY)
export const setToken = (token: string): void => localStorage.setItem(TOKEN_KEY, token)
export const clearToken = (): void => localStorage.removeItem(TOKEN_KEY)

function extractError(data: unknown, status: number): ApiError {
  let code: string | undefined
  let message = ''

  if (typeof data === 'string') {
    message = data
  } else if (data && typeof data === 'object') {
    const obj = data as Record<string, unknown>
    if (typeof obj.error === 'string') {
      code = obj.error
      message = obj.error
    } else if (obj.error && typeof obj.error === 'object') {
      const inner = obj.error as Record<string, unknown>
      code = typeof inner.code === 'string' ? inner.code : undefined
      message = typeof inner.message === 'string' ? inner.message : ''
    }
    code = code || (typeof obj.code === 'string' ? obj.code : undefined)
    if (typeof obj.message === 'string' && obj.message) message = obj.message
    else if (typeof obj.detail === 'string' && obj.detail) message = obj.detail
    else if (Array.isArray(obj.detail)) {
      message = obj.detail
        .map((d) => (d && typeof d === 'object' && 'msg' in d ? String((d as { msg: unknown }).msg) : String(d)))
        .join(', ')
    }
    if (!message && typeof obj.error === 'object' && obj.error) message = JSON.stringify(obj.error)
  }

  if (code === 'configuration_required') {
    message = 'AI provider not configured. Add a server-side API key in Settings or Tools first.'
  }
  if (!message) message = status === 0 ? 'Network error — is the REHANVIP API running?' : `Request failed (${status})`
  return new ApiError(message, status, code, data)
}

interface RequestOptions extends Omit<RequestInit, 'body'> {
  body?: unknown
  /** Skip the global redirect when a 401 arrives (used by login/me calls). */
  skipUnauthorized?: boolean
}

export async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { skipUnauthorized, headers, body, ...rest } = options
  const isForm = body instanceof FormData
  const token = getToken()
  const response = await fetch(apiUrl(path), {
    ...rest,
    credentials: 'same-origin',
    headers: {
      ...(isForm ? {} : { 'Content-Type': 'application/json' }),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(headers as Record<string, string> | undefined),
    },
    body: (body === undefined || isForm ? body : typeof body === 'string' ? body : JSON.stringify(body)) as BodyInit | undefined,
  })

  if (response.status === 401 && !skipUnauthorized) {
    clearToken()
    window.dispatchEvent(new CustomEvent(UNAUTHORIZED_EVENT))
  }

  const text = await response.text()
  let data: unknown = null
  if (text) {
    try {
      data = JSON.parse(text)
    } catch {
      data = text
    }
  }
  if (!response.ok) throw extractError(data, response.status)
  return data as T
}

export const api = {
  get: <T>(path: string) => request<T>(path),
  post: <T>(path: string, body?: unknown) => request<T>(path, { method: 'POST', body: body as BodyInit | undefined }),
  patch: <T>(path: string, body?: unknown) => request<T>(path, { method: 'PATCH', body: body as BodyInit | undefined }),
  put: <T>(path: string, body?: unknown) => request<T>(path, { method: 'PUT', body: body as BodyInit | undefined }),
  del: <T>(path: string, body?: unknown) => request<T>(path, { method: 'DELETE', body: body as BodyInit | undefined }),
}

export interface StreamHandlers {
  onEvent?: (event: StreamEvent) => void
  onDelta?: (text: string) => void
  onStep?: (step: unknown) => void
  onDone?: (event: Extract<StreamEvent, { type: 'done' }>) => void
  onError?: (message: string) => void
  signal?: AbortSignal
}

/** POST /api/chat/stream and consume the text/event-stream response. */
export async function streamChat(payload: ChatRequest, handlers: StreamHandlers): Promise<void> {
  const token = getToken()
  const response = await fetch(apiUrl('/chat/stream'), {
    method: 'POST',
    credentials: 'same-origin',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(payload),
    signal: handlers.signal,
  })

  if (!response.ok) {
    const text = await response.text()
    let data: unknown = text
    try {
      data = JSON.parse(text)
    } catch {
      /* plain text error */
    }
    throw extractError(data, response.status)
  }
  if (!response.body) throw new ApiError('Streaming is not supported by this browser.')

  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''

  const dispatch = (raw: string) => {
    const line = raw.trim()
    if (!line || line === '[DONE]') return
    let event: StreamEvent
    try {
      event = JSON.parse(line) as StreamEvent
    } catch {
      handlers.onDelta?.(line)
      return
    }
    handlers.onEvent?.(event)
    switch (event.type) {
      case 'delta':
        handlers.onDelta?.(String((event as { text?: string }).text ?? ''))
        break
      case 'step':
        handlers.onStep?.((event as { step?: unknown }).step)
        break
      case 'done':
        handlers.onDone?.(event as Extract<StreamEvent, { type: 'done' }>)
        break
      case 'error':
        handlers.onError?.(String((event as { message?: string }).message ?? 'Stream failed'))
        break
      default:
        break
    }
  }

  // Handle both standard SSE framing (blank-line separated) and one JSON event per line.
  let payloadBuffer = ''
  const handleLine = (line: string) => {
    if (!line.startsWith('data:')) return
    const payload = line.slice(5).trimStart()
    if (!payload || payload === '[DONE]') return
    const candidate = payloadBuffer ? `${payloadBuffer}\n${payload}` : payload
    try {
      JSON.parse(candidate)
      dispatch(candidate)
      payloadBuffer = ''
    } catch {
      payloadBuffer = candidate
    }
  }

  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    const lines = buffer.split(/\r?\n/)
    buffer = lines.pop() ?? ''
    for (const line of lines) handleLine(line)
  }
  if (buffer) handleLine(buffer)
  if (payloadBuffer) dispatch(payloadBuffer)
}

/** Multipart upload with real progress reporting to any API endpoint. */
export function uploadTo<T>(
  path: string,
  field: string,
  file: File,
  extra?: Record<string, string>,
  onProgress?: (percent: number) => void,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('POST', apiUrl(path))
    const token = getToken()
    if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`)
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress?.(Math.round((e.loaded / e.total) * 100))
    }
    xhr.onerror = () => reject(new ApiError('Network error while uploading file.'))
    xhr.onload = () => {
      let data: unknown = null
      try {
        data = JSON.parse(xhr.responseText)
      } catch {
        data = xhr.responseText
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress?.(100)
        resolve(data as T)
      } else {
        if (xhr.status === 401) {
          clearToken()
          window.dispatchEvent(new CustomEvent(UNAUTHORIZED_EVENT))
        }
        reject(extractError(data, xhr.status))
      }
    }
    const form = new FormData()
    form.append(field, file)
    Object.entries(extra ?? {}).forEach(([key, value]) => form.append(key, value))
    xhr.send(form)
  })
}

/** POST /api/files multipart `file`. */
export function uploadFile(file: File, onProgress?: (percent: number) => void): Promise<{ file: UploadedFile }> {
  return uploadTo<{ file: UploadedFile }>('/files', 'file', file, undefined, onProgress)
}

/** Fetch a protected download and hand it to the browser as a file. */
export async function downloadFile(path: string, filename: string): Promise<void> {
  const token = getToken()
  const response = await fetch(apiUrl(path), {
    credentials: 'same-origin',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  })
  if (!response.ok) throw extractError(await response.text(), response.status)
  const blob = await response.blob()
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}

export function humanError(error: unknown): string {
  if (error instanceof ApiError) return error.message
  if (error instanceof Error) return error.message
  return 'Something went wrong. Please try again.'
}

export function isConfigurationError(error: unknown): boolean {
  if (!(error instanceof ApiError)) return false
  return error.code === 'configuration_required' || error.status === 503 || /not configured|configuration_required/i.test(error.message)
}
