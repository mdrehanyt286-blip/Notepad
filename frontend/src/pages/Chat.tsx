import { useCallback, useEffect, useRef, useState, type ChangeEvent, type KeyboardEvent } from 'react'
import {
  BookmarkPlus, Check, ChevronDown, Copy, Download, FileText, Loader2, MessageSquare,
  Paperclip, Pin, Plus, RefreshCw, Send, Sparkles, Square, Trash2, X,
} from 'lucide-react'
import { ConfirmDialog, Modal } from '../components/Modal'
import { Markdown } from '../components/Markdown'
import { Badge, Button, GlassCard, Input, Select, Toggle } from '../components/primitives'
import { EmptyState, ErrorState, InlineError, LoadingState } from '../components/States'
import { useToast } from '../components/Toast'
import { api, humanError, streamChat, uploadFile } from '../lib/api'
import type { Attachment, Message, ModelsResponse, Session, UploadedFile } from '../lib/types'
import { cn, stringifySteps, timeAgo } from '../lib/utils'

function attachmentName(attachment: Attachment | string): string {
  return typeof attachment === 'string' ? attachment : attachment.name || attachment.id || 'attachment'
}

export function ChatPage() {
  const toast = useToast()
  const [sessions, setSessions] = useState<Session[]>([])
  const [activeId, setActiveId] = useState<string | number | null>(null)
  const [messages, setMessages] = useState<Message[]>([])
  const [models, setModels] = useState<ModelsResponse | null>(null)
  const [selectedModel, setSelectedModel] = useState(() => localStorage.getItem('rehanvip_default_model') || '')
  const [agent, setAgent] = useState(false)
  const [loading, setLoading] = useState(true)
  const [messagesLoading, setMessagesLoading] = useState(false)
  const [sessionsError, setSessionsError] = useState<unknown>(null)
  const [messagesError, setMessagesError] = useState<unknown>(null)
  const [input, setInput] = useState('')
  const [sending, setSending] = useState(false)
  const [streamed, setStreamed] = useState('')
  const [steps, setSteps] = useState<string[]>([])
  const [attachments, setAttachments] = useState<UploadedFile[]>([])
  const [uploading, setUploading] = useState(false)
  const [uploadProgress, setUploadProgress] = useState(0)
  const [showSessions, setShowSessions] = useState(false)
  const [renameTarget, setRenameTarget] = useState<Session | null>(null)
  const [renameValue, setRenameValue] = useState('')
  const [deleteTarget, setDeleteTarget] = useState<Session | null>(null)
  const [busySession, setBusySession] = useState(false)
  const [copiedId, setCopiedId] = useState<string | number | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  const fileRef = useRef<HTMLInputElement | null>(null)
  const bottomRef = useRef<HTMLDivElement | null>(null)
  const textareaRef = useRef<HTMLTextAreaElement | null>(null)

  const loadSessions = useCallback(async () => {
    try {
      const data = await api.get<{ sessions: Session[] }>('/sessions')
      const list = data.sessions ?? []
      setSessions(list)
      setSessionsError(null)
      setActiveId((current) => {
        if (current && list.some((s) => String(s.id) === String(current))) return current
        const first = [...list].sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)))[0]
        return first?.id ?? null
      })
    } catch (error) {
      setSessionsError(error)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadSessions()
    api.get<ModelsResponse>('/models').then((data) => setModels(data)).catch(() => setModels(null))
  }, [loadSessions])

  const loadMessages = useCallback(async (id: string | number) => {
    setMessagesLoading(true)
    setMessagesError(null)
    try {
      const data = await api.get<{ messages: Message[] }>(`/sessions/${id}/messages`)
      setMessages(data.messages ?? [])
    } catch (error) {
      setMessagesError(error)
      setMessages([])
    } finally {
      setMessagesLoading(false)
    }
  }, [])

  useEffect(() => {
    if (activeId != null) void loadMessages(activeId)
    else setMessages([])
  }, [activeId, loadMessages])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [messages, streamed, steps])

  const createSession = async () => {
    setBusySession(true)
    try {
      const data = await api.post<{ session: Session }>('/sessions', { title: 'New conversation', ...(selectedModel ? { model: selectedModel } : {}) })
      setSessions((prev) => [data.session, ...prev])
      setActiveId(data.session.id)
      setShowSessions(false)
      toast.success('New session created')
    } catch (error) {
      toast.error(humanError(error))
    } finally {
      setBusySession(false)
    }
  }

  const patchSession = async (session: Session, patch: { title?: string; pinned?: boolean }) => {
    try {
      const data = await api.patch<{ session: Session }>(`/sessions/${session.id}`, patch)
      setSessions((prev) => prev.map((s) => (String(s.id) === String(session.id) ? data.session : s)))
      setRenameTarget(null)
      toast.success('Session updated')
    } catch (error) {
      toast.error(humanError(error))
    }
  }

  const deleteSession = async () => {
    if (!deleteTarget) return
    setBusySession(true)
    try {
      await api.del(`/sessions/${deleteTarget.id}`)
      const remaining = sessions.filter((s) => String(s.id) !== String(deleteTarget.id))
      setSessions(remaining)
      if (String(activeId) === String(deleteTarget.id)) setActiveId(remaining[0]?.id ?? null)
      toast.success('Session deleted')
      setDeleteTarget(null)
    } catch (error) {
      toast.error(humanError(error))
    } finally {
      setBusySession(false)
    }
  }

  const handleFiles = async (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? [])
    if (!files.length) return
    setUploading(true)
    setUploadProgress(0)
    try {
      for (const file of files) {
        const result = await uploadFile(file, setUploadProgress)
        setAttachments((prev) => [...prev, result.file])
      }
      toast.success(`${files.length} file(s) attached`)
    } catch (error) {
      toast.error(humanError(error))
    } finally {
      setUploading(false)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  const send = async () => {
    const text = input.trim()
    if ((!text && attachments.length === 0) || sending) return
    setSending(true)
    setStreamed('')
    setSteps([])
    setInput('')
    if (textareaRef.current) textareaRef.current.style.height = 'auto'

    let sessionId = activeId
    if (sessionId == null) {
      try {
        const created = await api.post<{ session: Session }>('/sessions', { title: (text || 'File chat').slice(0, 48) })
        setSessions((prev) => [created.session, ...prev])
        sessionId = created.session.id
        setActiveId(sessionId)
      } catch (error) {
        toast.error(humanError(error))
        setSending(false)
        setInput(text)
        return
      }
    }

    const optimistic: Message = {
      id: `temp-${Date.now()}`,
      role: 'user',
      content: text,
      attachments: attachments.map((file) => ({ id: String(file.id), name: file.name })),
      created_at: new Date().toISOString(),
    }
    setMessages((prev) => [...prev, optimistic])
    const fileIds = attachments.map((file) => file.id)
    setAttachments([])
    const controller = new AbortController()
    abortRef.current = controller
    let fullText = ''

    try {
      await streamChat(
        {
          session_id: sessionId,
          message: text,
          model: selectedModel || undefined,
          agent,
          files: fileIds.length ? fileIds : undefined,
        },
        {
          signal: controller.signal,
          onDelta: (delta) => {
            fullText += delta
            setStreamed((prev) => prev + delta)
          },
          onStep: (step) => setSteps((prev) => [...prev, ...stringifySteps([step])]),
          onError: (message) => toast.error(message),
          onDone: (event) => {
            if (event.message) setMessages((prev) => [...prev, event.message as Message])
            else if (fullText.trim()) {
              setMessages((prev) => [
                ...prev,
                { id: `local-${Date.now()}`, role: 'assistant', content: fullText, created_at: new Date().toISOString() },
              ])
            } else if (event.usage) toast.info('Response complete.')
          },
        },
      )
      void loadSessions()
    } catch (error) {
      if ((error as Error).name !== 'AbortError') toast.error(humanError(error))
    } finally {
      abortRef.current = null
      setSending(false)
    }
  }

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault()
      void send()
    }
  }

  const copyMessage = async (message: Message) => {
    try {
      await navigator.clipboard.writeText(message.content)
      setCopiedId(message.id)
      window.setTimeout(() => setCopiedId(null), 1500)
    } catch {
      toast.error('Clipboard access denied by browser')
    }
  }

  const downloadMessage = (message: Message) => {
    const url = URL.createObjectURL(new Blob([message.content], { type: 'text/markdown' }))
    const link = document.createElement('a')
    link.href = url
    link.download = `rehanvip-message-${message.id}.md`
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  const remember = async (message: Message) => {
    if (String(message.id).startsWith('temp-')) {
      toast.error('Wait for the response to finish before remembering it.')
      return
    }
    try {
      await api.post(`/chat/${message.id}/remember`, {})
      toast.success('Saved to memory with your approval')
    } catch (error) {
      toast.error(humanError(error))
    }
  }

  const sessionList = (
    <GlassCard className="p-3">
      <div className="mb-3 flex items-center justify-between px-1">
        <span className="text-[10px] uppercase tracking-[0.2em] text-slate-500">Sessions · {sessions.length}</span>
        <Button size="sm" variant="ghost" onClick={() => void createSession()} loading={busySession} aria-label="New session">
          <Plus size={15} /> New
        </Button>
      </div>
      {sessionsError ? (
        <InlineError error={sessionsError} />
      ) : loading ? (
        <LoadingState label="Loading sessions…" />
      ) : sessions.length === 0 ? (
        <p className="px-2 py-6 text-center text-xs text-slate-500">No sessions yet. Create one to begin.</p>
      ) : (
        <div className="max-h-[60vh] space-y-1 overflow-y-auto pr-1">
          {sessions.map((session) => (
            <div
              key={session.id}
              className={cn(
                'group flex items-center gap-1 rounded-xl px-2 py-2 transition',
                String(activeId) === String(session.id) ? 'bg-royal/20 text-white' : 'text-slate-400 hover:bg-white/5',
              )}
            >
              <button className="flex min-w-0 flex-1 items-center gap-2 text-left" onClick={() => setActiveId(session.id)}>
                <MessageSquare size={14} className="shrink-0" />
                <span className="truncate text-xs">{session.title || 'Untitled session'}</span>
              </button>
              {session.pinned && <Pin size={12} className="shrink-0 text-gold-light" />}
              <button
                className="rounded p-1 text-slate-500 hover:bg-white/10 hover:text-white"
                title="Pin / unpin"
                onClick={() => void patchSession(session, { pinned: !session.pinned })}
              >
                <Pin size={12} />
              </button>
              <button
                className="rounded p-1 text-slate-500 hover:bg-white/10 hover:text-white"
                title="Rename"
                onClick={() => { setRenameTarget(session); setRenameValue(session.title || '') }}
              >
                <FileText size={12} />
              </button>
              <button
                className="rounded p-1 text-slate-500 hover:bg-red-500/20 hover:text-red-300"
                title="Delete"
                onClick={() => setDeleteTarget(session)}
              >
                <Trash2 size={12} />
              </button>
            </div>
          ))}
        </div>
      )}
    </GlassCard>
  )

  return (
    <div className="animate-fade-up">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="flex-1">
          <h2 className="text-xl font-semibold text-white">Agent chat</h2>
          <p className="text-xs text-slate-400">Streaming answers, tools, attachments and persistent memory.</p>
        </div>
        <Button variant="secondary" size="sm" className="lg:hidden" onClick={() => setShowSessions((v) => !v)} icon={<ChevronDown size={14} />}>
          Sessions
        </Button>
        <Select
          value={selectedModel}
          onChange={(e) => setSelectedModel(e.target.value)}
          options={[
            { value: '', label: 'Server default model' },
            ...(models?.models ?? []).map((m) => ({ value: m.id, label: `${m.name || m.id}${m.configured === false ? ' (needs key)' : ''}` })),
          ]}
          className="w-auto min-w-[170px]"
        />
        <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs text-slate-300">
          <span>Agent mode</span>
          <Toggle checked={agent} onChange={setAgent} label="Agent mode" />
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[270px_minmax(0,1fr)]">
        <div className={cn(showSessions ? 'block' : 'hidden', 'lg:block')}>{sessionList}</div>

        <GlassCard className="flex min-h-[68vh] flex-col p-0">
          <div className="flex items-center justify-between border-b border-white/5 px-5 py-3">
            <div className="flex min-w-0 items-center gap-2">
              <Sparkles size={15} className="shrink-0 text-gold-light" />
              <span className="truncate text-sm text-white">{sessions.find((s) => String(s.id) === String(activeId))?.title || 'New conversation'}</span>
            </div>
            {activeId != null && (
              <Button variant="ghost" size="sm" onClick={() => void loadMessages(activeId)} icon={<RefreshCw size={13} />}>
                Reload
              </Button>
            )}
          </div>

          <div className="flex-1 space-y-5 overflow-y-auto px-4 py-5 sm:px-6">
            {Boolean(messagesError) && <ErrorState error={messagesError} onRetry={() => activeId != null && void loadMessages(activeId)} />}
            {messagesLoading ? (
              <LoadingState label="Loading messages…" />
            ) : messages.length === 0 && !streamed ? (
              <div className="flex min-h-[45vh] flex-col items-center justify-center text-center">
                <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-gold/20 bg-gold/5 text-gold-light">
                  <Sparkles size={24} />
                </div>
                <h3 className="text-base font-medium text-white">Start a conversation</h3>
                <p className="mt-2 max-w-md text-xs leading-relaxed text-slate-400">
                  Ask anything in हिंदी or English. Attach files, switch models, or enable agent mode to let REHANVIP use its tools.
                </p>
              </div>
            ) : (
              messages.map((message) => {
                const isUser = message.role === 'user'
                return (
                  <div key={message.id} className={cn('group flex gap-3 animate-fade-up', isUser && 'flex-row-reverse')}>
                    <div className={cn('mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[11px] font-semibold', isUser ? 'bg-royal/25 text-blue-200' : 'border border-gold/25 bg-gold/10 text-gold-light')}>
                      {isUser ? 'YOU' : 'AI'}
                    </div>
                    <div className={cn('max-w-[85%] min-w-0 flex-1 rounded-2xl border px-4 py-3', isUser ? 'border-royal-light/20 bg-royal/10' : 'border-white/10 bg-white/[0.035]')}>
                      {isUser ? (
                        <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-slate-100">{message.content}</p>
                      ) : (
                        <Markdown content={message.content} />
                      )}
                      {Boolean(message.attachments?.length) && (
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {(message.attachments ?? []).map((attachment, i) => (
                            <Badge key={i} tone="blue"><Paperclip size={10} /> {attachmentName(attachment)}</Badge>
                          ))}
                        </div>
                      )}
                      <div className="mt-3 flex flex-wrap items-center gap-1 border-t border-white/5 pt-2 opacity-60 transition group-hover:opacity-100">
                        <button onClick={() => void copyMessage(message)} className="rounded p-1.5 text-slate-400 hover:bg-white/10 hover:text-white" title="Copy message">
                          {copiedId === message.id ? <Check size={13} className="text-emerald-400" /> : <Copy size={13} />}
                        </button>
                        <button onClick={() => downloadMessage(message)} className="rounded p-1.5 text-slate-400 hover:bg-white/10 hover:text-white" title="Download as markdown">
                          <Download size={13} />
                        </button>
                        <button onClick={() => void remember(message)} className="flex items-center gap-1 rounded px-1.5 py-1 text-[10px] text-slate-400 hover:bg-white/10 hover:text-gold-light" title="Save to memory">
                          <BookmarkPlus size={13} /> Remember this
                        </button>
                        <span className="ml-auto text-[10px] text-slate-500">{timeAgo(message.created_at)}</span>
                      </div>
                    </div>
                  </div>
                )
              })
            )}

            {sending && (
              <div className="flex gap-3 animate-fade-up">
                <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-gold/25 bg-gold/10 text-gold-light">
                  <Sparkles size={14} className="animate-pulse" />
                </div>
                <div className="min-w-0 flex-1 rounded-2xl border border-white/10 bg-white/[0.035] px-4 py-3">
                  {steps.length > 0 && (
                    <div className="mb-3 space-y-1 border-b border-white/5 pb-2">
                      {steps.map((step, i) => (
                        <div key={i} className="flex items-start gap-2 text-[11px] text-blue-300">
                          <Loader2 size={11} className="mt-0.5 shrink-0 animate-spin" /> {step}
                        </div>
                      ))}
                    </div>
                  )}
                  {streamed ? <Markdown content={streamed} /> : <span className="text-xs text-slate-500">REHANVIP is thinking…</span>}
                  <span className="ml-0.5 inline-block h-3.5 w-1.5 animate-pulse bg-gold-light align-middle" />
                </div>
              </div>
            )}
            <div ref={bottomRef} />
          </div>

          <div className="border-t border-white/5 p-4">
            {attachments.length > 0 && (
              <div className="mb-2 flex flex-wrap gap-2">
                {attachments.map((file) => (
                  <span key={file.id} className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-[11px] text-slate-300">
                    <Paperclip size={11} /> {file.name}
                    <button onClick={() => setAttachments((prev) => prev.filter((f) => String(f.id) !== String(file.id)))} aria-label="Remove attachment">
                      <X size={11} className="hover:text-red-300" />
                    </button>
                  </span>
                ))}
              </div>
            )}
            <div className="flex items-end gap-2 rounded-2xl border border-white/10 bg-midnight-2/70 p-2 focus-within:border-royal-light/40">
              <input ref={fileRef} type="file" multiple hidden onChange={(e) => void handleFiles(e)} />
              <button onClick={() => fileRef.current?.click()} disabled={uploading} className="rounded-xl p-2 text-slate-400 transition hover:bg-white/10 hover:text-white disabled:opacity-50" title="Attach files">
                {uploading ? <Loader2 size={18} className="animate-spin" /> : <Paperclip size={18} />}
              </button>
              <textarea
                ref={textareaRef}
                rows={1}
                value={input}
                onChange={(e) => {
                  setInput(e.target.value)
                  e.target.style.height = 'auto'
                  e.target.style.height = `${Math.min(e.target.scrollHeight, 180)}px`
                }}
                onKeyDown={onKeyDown}
                placeholder="पूछिए कुछ भी… or ask anything in English (Enter to send, Shift+Enter for a new line)"
                className="max-h-44 min-h-[38px] flex-1 resize-none bg-transparent py-2 text-sm text-white placeholder:text-slate-500 focus:outline-none"
              />
              {sending ? (
                <button onClick={() => abortRef.current?.abort()} className="rounded-xl border border-red-400/25 bg-red-400/10 p-2.5 text-red-300 hover:bg-red-400/20" title="Stop generating">
                  <Square size={15} />
                </button>
              ) : (
                <button onClick={() => void send()} disabled={!input.trim() && attachments.length === 0} className="rounded-xl bg-gradient-to-r from-royal to-royal-light p-2.5 text-white shadow-glow transition disabled:opacity-40" title="Send message">
                  <Send size={16} />
                </button>
              )}
            </div>
            <div className="mt-2 flex items-center justify-between text-[10px] text-slate-500">
              <span>{uploading ? `Uploading ${uploadProgress}%…` : 'Files are stored server-side and scoped to your account.'}</span>
              <span>REHANVIP AI · {selectedModel || 'server default'}</span>
            </div>
          </div>
        </GlassCard>
      </div>

      <Modal open={Boolean(renameTarget)} onClose={() => setRenameTarget(null)} title="Rename session">
        <div className="space-y-4">
          <Input value={renameValue} onChange={(e) => setRenameValue(e.target.value)} label="Session title" onKeyDown={(e) => e.key === 'Enter' && renameTarget && void patchSession(renameTarget, { title: renameValue })} />
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setRenameTarget(null)}>Cancel</Button>
            <Button onClick={() => renameTarget && void patchSession(renameTarget, { title: renameValue })}>Save</Button>
          </div>
        </div>
      </Modal>
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => void deleteSession()}
        title="Delete session?"
        message={`This permanently removes “${deleteTarget?.title || 'Untitled session'}” and its messages.`}
        confirmLabel="Delete session"
        loading={busySession}
      />
    </div>
  )
}
