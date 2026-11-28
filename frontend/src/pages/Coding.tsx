import { useCallback, useEffect, useMemo, useState } from 'react'
import { Bug, Code2, Download, FileCode2, FilePlus2, FolderOpen, Lightbulb, Play, RefreshCw, Save, Sparkles, Trash2, Wand2 } from 'lucide-react'
import { ConfirmDialog, Modal } from '../components/Modal'
import { Badge, Button, GlassCard, Input, SectionTitle, Select, Textarea } from '../components/primitives'
import { EmptyState, ErrorState, InlineError, LoadingState } from '../components/States'
import { useToast } from '../components/Toast'
import { api, apiUrl, downloadFile, getToken, humanError } from '../lib/api'
import type { ModelsResponse, Project, ProjectDetailResponse } from '../lib/types'
import { cn, normalizeFiles, timeAgo } from '../lib/utils'

type AiTab = 'generate' | 'explain' | 'debug' | 'refactor'

export function CodingPage() {
  const toast = useToast()
  const [projects, setProjects] = useState<Project[]>([])
  const [selectedId, setSelectedId] = useState<string | number | null>(null)
  const [detail, setDetail] = useState<ProjectDetailResponse | null>(null)
  const [activePath, setActivePath] = useState<string | null>(null)
  const [content, setContent] = useState('')
  const [loading, setLoading] = useState(true)
  const [detailLoading, setDetailLoading] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const [detailError, setDetailError] = useState<unknown>(null)
  const [models, setModels] = useState<ModelsResponse | null>(null)
  const [model, setModel] = useState('')
  const [createOpen, setCreateOpen] = useState(false)
  const [newName, setNewName] = useState('')
  const [newFileOpen, setNewFileOpen] = useState(false)
  const [newPath, setNewPath] = useState('')
  const [deletePath, setDeletePath] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [aiTab, setAiTab] = useState<AiTab>('generate')
  const [prompt, setPrompt] = useState('')
  const [errorText, setErrorText] = useState('')
  const [instruction, setInstruction] = useState('')
  const [aiResult, setAiResult] = useState('')
  const [aiError, setAiError] = useState<unknown>(null)

  const files = useMemo(() => normalizeFiles(detail?.files), [detail])

  const loadProjects = useCallback(async () => {
    setLoading(true)
    try {
      const data = await api.get<{ projects: Project[] }>('/projects')
      setProjects(data.projects ?? [])
      setError(null)
      setSelectedId((current) => (current != null && (data.projects ?? []).some((p) => String(p.id) === String(current)) ? current : data.projects?.[0]?.id ?? null))
    } catch (err) {
      setError(err)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadProjects()
    api.get<ModelsResponse>('/models').then(setModels).catch(() => setModels(null))
  }, [loadProjects])

  const loadDetail = useCallback(async (id: string | number) => {
    setDetailLoading(true)
    setDetailError(null)
    try {
      const data = await api.get<ProjectDetailResponse>(`/projects/${id}`)
      setDetail(data)
      const list = normalizeFiles(data.files)
      const target = activePath && list.some((f) => f.path === activePath) ? activePath : list[0]?.path ?? null
      setActivePath(target)
      setContent(list.find((f) => f.path === target)?.content ?? '')
    } catch (err) {
      setDetailError(err)
      setDetail(null)
    } finally {
      setDetailLoading(false)
    }
  }, [activePath])

  useEffect(() => {
    if (selectedId != null) void loadDetail(selectedId)
    else {
      setDetail(null)
      setActivePath(null)
      setContent('')
    }
  }, [selectedId]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!activePath) return
    const found = files.find((f) => f.path === activePath)
    if (found && found.content !== content && !detailLoading) setContent(found.content)
  }, [activePath]) // eslint-disable-line react-hooks/exhaustive-deps

  const createProject = async () => {
    if (!newName.trim()) return
    setBusy(true)
    try {
      const data = await api.post<{ project: Project }>('/projects', { name: newName.trim() })
      setProjects((prev) => [data.project, ...prev])
      setSelectedId(data.project.id)
      setNewName('')
      setCreateOpen(false)
      toast.success('Project created')
    } catch (err) {
      toast.error(humanError(err))
    } finally {
      setBusy(false)
    }
  }

  const saveFile = async () => {
    if (!activePath || selectedId == null) return
    setBusy(true)
    try {
      await api.put(`/projects/${selectedId}/files`, { path: activePath, content })
      setDetail((prev) => {
        if (!prev) return prev
        const list = normalizeFiles(prev.files)
        const next = list.map((f) => (f.path === activePath ? { ...f, content } : f))
        return { ...prev, files: Object.fromEntries(next.map((f) => [f.path, f.content])) }
      })
      toast.success(`Saved ${activePath}`)
    } catch (err) {
      toast.error(humanError(err))
    } finally {
      setBusy(false)
    }
  }

  const addFile = async () => {
    if (!newPath.trim() || selectedId == null) return
    setBusy(true)
    try {
      await api.put(`/projects/${selectedId}/files`, { path: newPath.trim(), content: '' })
      setNewFileOpen(false)
      setNewPath('')
      await loadDetail(selectedId)
      setActivePath(newPath.trim())
      setContent('')
      toast.success('File created')
    } catch (err) {
      toast.error(humanError(err))
    } finally {
      setBusy(false)
    }
  }

  const removeFile = async () => {
    if (!deletePath || selectedId == null) return
    setBusy(true)
    try {
      await api.del(`/projects/${selectedId}/files`, { path: deletePath })
      setDeletePath(null)
      setActivePath(null)
      await loadDetail(selectedId)
      toast.success('File deleted')
    } catch (err) {
      toast.error(humanError(err))
    } finally {
      setBusy(false)
    }
  }

  const runAi = async () => {
    if (selectedId == null) return
    setBusy(true)
    setAiError(null)
    setAiResult('')
    try {
      if (aiTab === 'generate') {
        const data = await api.post<{ files: unknown; explanation?: string }>(`/projects/${selectedId}/generate`, { prompt, ...(model ? { model } : {}) })
        setAiResult(data.explanation || 'Generation complete. Files are now in the project tree.')
        await loadDetail(selectedId)
      } else if (aiTab === 'explain') {
        const data = await api.post<{ explanation: string }>(`/projects/${selectedId}/explain`, { ...(activePath ? { path: activePath } : {}), ...(prompt ? { prompt } : {}) })
        setAiResult(data.explanation)
      } else if (aiTab === 'debug') {
        const data = await api.post<{ explanation: string; fix?: string }>(`/projects/${selectedId}/debug`, { error: errorText, ...(activePath ? { path: activePath } : {}) })
        setAiResult(`${data.explanation}${data.fix ? `\n\nSuggested fix:\n\n${data.fix}` : ''}`)
      } else {
        const data = await api.post<{ content: string }>(`/projects/${selectedId}/refactor`, { path: activePath || '', instruction })
        setAiResult(data.content)
      }
    } catch (err) {
      setAiError(err)
    } finally {
      setBusy(false)
    }
  }

  const lineNumbers = useMemo(() => Array.from({ length: Math.max(1, content.split('\n').length) }, (_, i) => i + 1), [content])

  if (loading) return <LoadingState label="Loading coding workspace…" />

  return (
    <div className="space-y-5 animate-fade-up">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-white">Coding workspace</h2>
          <p className="text-xs text-slate-400">Generate, edit and preview static projects. Files stay sandboxed on the server.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" onClick={() => void loadProjects()} icon={<RefreshCw size={14} />}>Refresh</Button>
          <Button size="sm" onClick={() => setCreateOpen(true)} icon={<FilePlus2 size={14} />}>New project</Button>
        </div>
      </div>

      {Boolean(error) && <ErrorState error={error} onRetry={() => void loadProjects()} />}

      <div className="grid gap-4 xl:grid-cols-[210px_minmax(0,1fr)_330px]">
        <div className="space-y-4">
          <GlassCard className="p-3">
            <SectionTitle title="Projects" />
            {projects.length === 0 ? (
              <EmptyState title="No projects" description="Create a project to start building." icon={<FolderOpen size={20} />} />
            ) : (
              <div className="space-y-1">
                {projects.map((project) => (
                  <button
                    key={project.id}
                    onClick={() => setSelectedId(project.id)}
                    className={cn('flex w-full flex-col items-start rounded-xl px-3 py-2.5 text-left transition', String(selectedId) === String(project.id) ? 'bg-royal/20 text-white' : 'text-slate-400 hover:bg-white/5')}
                  >
                    <span className="flex w-full items-center gap-2 truncate text-xs font-medium">
                      <Code2 size={13} className="shrink-0" /> {project.name}
                    </span>
                    <span className="mt-0.5 pl-5 text-[10px] text-slate-500">Updated {timeAgo(project.updated_at || project.created_at)}</span>
                  </button>
                ))}
              </div>
            )}
          </GlassCard>

          <GlassCard className="p-3">
            <SectionTitle title="File tree" subtitle={`${files.length} file(s)`} />
            {files.length === 0 ? (
              <p className="px-2 py-4 text-center text-xs text-slate-500">No files in this project yet.</p>
            ) : (
              <div className="space-y-0.5">
                {files.map((file) => {
                  const parts = file.path.split('/')
                  const depth = Math.max(0, parts.length - 1)
                  return (
                    <button
                      key={file.path}
                      onClick={() => { setActivePath(file.path); setContent(file.content) }}
                      title={file.path}
                      className={cn(
                        'flex w-full items-center gap-1.5 rounded-lg py-1.5 pr-2 text-left text-[11px] transition',
                        activePath === file.path ? 'bg-royal/20 text-white' : 'text-slate-400 hover:bg-white/5 hover:text-white',
                      )}
                      style={{ paddingLeft: `${8 + depth * 10}px` }}
                    >
                      {depth > 0 && <FolderOpen size={11} className="shrink-0 text-slate-600" />}
                      <FileCode2 size={12} className="shrink-0" />
                      <span className="truncate">{parts[parts.length - 1]}</span>
                    </button>
                  )
                })}
              </div>
            )}
          </GlassCard>
        </div>

        <div className="space-y-4">
          {detailLoading ? (
            <GlassCard><LoadingState label="Opening project…" /></GlassCard>
          ) : detailError ? (
            <ErrorState error={detailError} onRetry={() => selectedId != null && void loadDetail(selectedId)} />
          ) : !detail ? (
            <EmptyState title="Select or create a project" description="Your code editor and preview will appear here." icon={<FileCode2 size={20} />} />
          ) : (
            <>
              <GlassCard className="p-0">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/5 px-4 py-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone="blue">{detail.project.name}</Badge>
                    {activePath && <span className="font-mono text-[11px] text-slate-400">{activePath}</span>}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button variant="ghost" size="sm" onClick={() => setNewFileOpen(true)} icon={<FilePlus2 size={13} />}>New file</Button>
                    <Button variant="secondary" size="sm" onClick={() => void saveFile()} disabled={!activePath} loading={busy} icon={<Save size={13} />}>Save</Button>
                    <Button variant="secondary" size="sm" onClick={() => activePath && setDeletePath(activePath)} disabled={!activePath} icon={<Trash2 size={13} />}>Delete</Button>
                    <Button variant="gold" size="sm" onClick={() => void downloadFile(`/projects/${selectedId}/zip`, `${detail.project.name}.zip`).catch((e) => toast.error(humanError(e)))} icon={<Download size={13} />}>ZIP</Button>
                  </div>
                </div>
                <div className="flex max-h-[52vh] min-h-[320px] overflow-auto bg-[#030612]/80">
                  <div className="select-none border-r border-white/5 px-3 py-3 text-right font-mono text-xs leading-6 text-slate-600">
                    {lineNumbers.map((n) => <div key={n}>{n}</div>)}
                  </div>
                  <textarea
                    value={content}
                    onChange={(e) => setContent(e.target.value)}
                    spellCheck={false}
                    placeholder={activePath ? '' : 'Create a file to start editing…'}
                    className="min-h-[320px] w-full flex-1 resize-none bg-transparent px-3 py-3 font-mono text-xs leading-6 text-slate-200 placeholder:text-slate-600 focus:outline-none"
                  />
                </div>
              </GlassCard>

              <GlassCard>
                <SectionTitle title="Static preview" subtitle="Served from /api/projects/{id}/preview/index.html" action={<Play size={15} className="text-emerald-400" />} />
                {files.some((f) => f.path === 'index.html') ? (
                  <iframe
                    title="Project preview"
                    src={`${apiUrl(`/projects/${selectedId}/preview/index.html`)}${getToken() ? `?token=${encodeURIComponent(getToken()!)}` : ''}`}
                    className="h-72 w-full rounded-xl border border-white/10 bg-white"
                    sandbox="allow-scripts"
                  />
                ) : (
                  <div className="rounded-xl border border-dashed border-white/10 py-8 text-center text-xs text-slate-500">
                    Add an <code className="text-gold-light">index.html</code> file to enable the preview.
                  </div>
                )}
              </GlassCard>
            </>
          )}
        </div>

        <GlassCard>
          <SectionTitle title="AI assistant" subtitle="Powered by configured server providers" action={<Wand2 size={16} className="text-gold-light" />} />
          <div className="mb-4 grid grid-cols-4 gap-1 rounded-xl border border-white/10 bg-midnight-2/60 p-1">
            {([
              { id: 'generate', label: 'Gen', icon: Sparkles },
              { id: 'explain', label: 'Explain', icon: Lightbulb },
              { id: 'debug', label: 'Debug', icon: Bug },
              { id: 'refactor', label: 'Refactor', icon: Code2 },
            ] as const).map(({ id, label, icon: Icon }) => (
              <button key={id} onClick={() => { setAiTab(id); setAiResult(''); setAiError(null) }} className={cn('flex flex-col items-center gap-1 rounded-lg px-1 py-2 text-[10px] transition', aiTab === id ? 'bg-royal/30 text-white' : 'text-slate-400 hover:text-white')}>
                <Icon size={14} /> {label}
              </button>
            ))}
          </div>
          <div className="space-y-3">
            {aiTab === 'generate' && (
              <>
                <Select label="Model" value={model} onChange={(e) => setModel(e.target.value)} options={[{ value: '', label: 'Server default' }, ...(models?.models ?? []).map((m) => ({ value: m.id, label: m.name || m.id }))]} />
                <Textarea label="What should it build?" value={prompt} onChange={(e) => setPrompt(e.target.value)} rows={4} placeholder="A responsive landing page for a royal AI product…" />
              </>
            )}
            {aiTab === 'explain' && <Textarea label="Focus (optional)" value={prompt} onChange={(e) => setPrompt(e.target.value)} rows={3} placeholder={`Explain ${activePath || 'the project'}`} />}
            {aiTab === 'debug' && <Textarea label="Error message" value={errorText} onChange={(e) => setErrorText(e.target.value)} rows={4} placeholder="Paste the error you are seeing…" />}
            {aiTab === 'refactor' && <Textarea label="Instruction" value={instruction} onChange={(e) => setInstruction(e.target.value)} rows={4} placeholder="Improve readability and add types" />}
            <Button className="w-full" onClick={() => void runAi()} loading={busy} disabled={selectedId == null} icon={<Sparkles size={14} />}>
              Run {aiTab}
            </Button>
            {Boolean(aiError) && <InlineError error={aiError} />}
            {aiResult && (
              <div className="rounded-xl border border-white/10 bg-midnight-2/60 p-3">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-[10px] uppercase tracking-wider text-slate-500">Result</span>
                  {aiTab === 'refactor' && <Button size="sm" variant="ghost" onClick={() => { if (activePath) { setContent(aiResult); toast.info('Refactor loaded into editor — save to apply.') } }}>Apply to editor</Button>}
                </div>
                <pre className="max-h-72 overflow-auto whitespace-pre-wrap font-mono text-[11px] leading-relaxed text-slate-300">{aiResult}</pre>
              </div>
            )}
          </div>
        </GlassCard>
      </div>

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Create project">
        <div className="space-y-4">
          <Input label="Project name" value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="my-awesome-app" />
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button onClick={() => void createProject()} loading={busy}>Create</Button>
          </div>
        </div>
      </Modal>
      <Modal open={newFileOpen} onClose={() => setNewFileOpen(false)} title="New file">
        <div className="space-y-4">
          <Input label="File path" value={newPath} onChange={(e) => setNewPath(e.target.value)} placeholder="index.html" />
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setNewFileOpen(false)}>Cancel</Button>
            <Button onClick={() => void addFile()} loading={busy}>Create file</Button>
          </div>
        </div>
      </Modal>
      <ConfirmDialog open={Boolean(deletePath)} onClose={() => setDeletePath(null)} onConfirm={() => void removeFile()} title="Delete file?" message={`Remove ${deletePath} from this project?`} confirmLabel="Delete file" loading={busy} />
    </div>
  )
}
