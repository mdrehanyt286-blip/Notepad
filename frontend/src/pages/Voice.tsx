import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { AudioLines, CircleStop, Languages, Mic, Play, Send, Sparkles, Volume2 } from 'lucide-react'
import { Badge, Button, GlassCard, SectionTitle, Select, Textarea } from '../components/primitives'
import { ErrorState, InlineError, LoadingState } from '../components/States'
import { useToast } from '../components/Toast'
import { api, apiUrl, getToken, humanError, uploadTo } from '../lib/api'
import type { Message, Session, Voice, VoiceStatus } from '../lib/types'

export function VoicePage() {
  const toast = useToast()
  const [status, setStatus] = useState<VoiceStatus | null>(null)
  const [voices, setVoices] = useState<Voice[]>([])
  const [statusError, setStatusError] = useState<unknown>(null)
  const [loading, setLoading] = useState(true)
  const [language, setLanguage] = useState('en')
  const [voice, setVoice] = useState('')
  const [recording, setRecording] = useState(false)
  const [blob, setBlob] = useState<Blob | null>(null)
  const [transcript, setTranscript] = useState('')
  const [audioUrl, setAudioUrl] = useState('')
  const [busy, setBusy] = useState<'transcribe' | 'synthesize' | 'chat' | null>(null)
  const [error, setError] = useState<unknown>(null)
  const [chatReply, setChatReply] = useState('')
  const recorderRef = useRef<MediaRecorder | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const chunksRef = useRef<Blob[]>([])

  const load = useCallback(async () => {
    setLoading(true)
    const results = await Promise.allSettled([
      api.get<VoiceStatus>('/voice/status'),
      api.get<{ voices: Voice[] }>('/voice/voices'),
    ])
    if (results[0].status === 'fulfilled') { setStatus(results[0].value); setStatusError(null) }
    else setStatusError(results[0].reason)
    if (results[1].status === 'fulfilled') setVoices(results[1].value.voices ?? [])
    setLoading(false)
  }, [])

  useEffect(() => {
    void load()
    return () => {
      streamRef.current?.getTracks().forEach((track) => track.stop())
    }
  }, [load])

  const filteredVoices = useMemo(() => voices.filter((v) => !v.language || v.language.toLowerCase().startsWith(language)), [voices, language])

  const startRecording = async () => {
    setError(null)
    try {
      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
        throw new Error('Microphone recording is not available in this browser.')
      }
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      streamRef.current = stream
      const recorder = new MediaRecorder(stream)
      chunksRef.current = []
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunksRef.current.push(event.data)
      }
      recorder.onstop = () => {
        setBlob(new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' }))
        setRecording(false)
        stream.getTracks().forEach((track) => track.stop())
      }
      recorder.start()
      recorderRef.current = recorder
      setRecording(true)
      toast.info('Recording — speak now, then press Stop.')
    } catch (err) {
      setError(err)
      toast.error(humanError(err))
    }
  }

  const stopRecording = () => {
    if (recorderRef.current && recorderRef.current.state !== 'inactive') recorderRef.current.stop()
    else setRecording(false)
  }

  const transcribe = async () => {
    if (!blob) return
    setBusy('transcribe')
    setError(null)
    try {
      const audioFile = new File([blob], 'voice-recording.webm', { type: blob.type || 'audio/webm' })
      const data = await uploadTo<{ text: string; language?: string }>('/voice/transcribe', 'audio', audioFile, { language })
      setTranscript(data.text || '')
      if (data.language) setLanguage(data.language.slice(0, 2))
      toast.success('Transcription complete')
    } catch (err) {
      setError(err)
      toast.error(humanError(err))
    } finally {
      setBusy(null)
    }
  }

  const synthesize = async () => {
    if (!transcript.trim()) return
    setBusy('synthesize')
    setError(null)
    try {
      const data = await api.post<{ audio_url: string }>('/voice/synthesize', { text: transcript, language, ...(voice ? { voice } : {}) })
      setAudioUrl(data.audio_url.startsWith('/api/') ? apiUrl(data.audio_url.slice(4)) : data.audio_url)
      toast.success('Speech generated')
    } catch (err) {
      setError(err)
      toast.error(humanError(err))
    } finally {
      setBusy(null)
    }
  }

  const sendToChat = async () => {
    if (!transcript.trim()) return
    setBusy('chat')
    setError(null)
    setChatReply('')
    try {
      const created = await api.post<{ session: Session }>('/sessions', { title: transcript.slice(0, 48) })
      const data = await api.post<{ message: Message }>('/chat', { session_id: created.session.id, message: transcript })
      setChatReply(data.message?.content || 'Response received. Open Chat to view it.')
      toast.success('Sent to chat')
    } catch (err) {
      setError(err)
      toast.error(humanError(err))
    } finally {
      setBusy(null)
    }
  }

  if (loading) return <LoadingState label="Checking voice providers…" />

  return (
    <div className="space-y-5 animate-fade-up">
      <div>
        <h2 className="text-xl font-semibold text-white">Voice assistant</h2>
        <p className="text-xs text-slate-400">Speak in हिंदी or English. Transcription and synthesis run through your configured server providers.</p>
      </div>

      {Boolean(statusError) && <ErrorState error={statusError} onRetry={() => void load()} />}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <GlassCard>
          <SectionTitle title="Speak" subtitle="Microphone audio never leaves your device except for the active transcription request" action={<Mic size={16} className="text-gold-light" />} />
          <div className="flex flex-wrap gap-3">
            <Select
              label="Language"
              value={language}
              onChange={(e) => { setLanguage(e.target.value); setVoice('') }}
              options={[{ value: 'en', label: 'English' }, { value: 'hi', label: 'हिन्दी (Hindi)' }]}
              className="w-40"
            />
            <Select
              label="Voice"
              value={voice}
              onChange={(e) => setVoice(e.target.value)}
              options={[{ value: '', label: 'Server default' }, ...filteredVoices.map((v) => ({ value: v.id, label: `${v.name || v.id}${v.provider ? ` · ${v.provider}` : ''}` }))]}
              className="w-52"
            />
          </div>

          <div className="my-6 flex flex-col items-center gap-4 rounded-2xl border border-white/10 bg-midnight-2/50 py-8">
            <button
              onClick={recording ? stopRecording : () => void startRecording()}
              className={`flex h-20 w-20 items-center justify-center rounded-full border transition ${recording ? 'border-red-400/50 bg-red-500/20 text-red-300 animate-pulse' : 'border-gold/40 bg-gradient-to-br from-royal/40 to-gold/20 text-white shadow-glow hover:scale-105'}`}
              aria-label={recording ? 'Stop recording' : 'Start recording'}
            >
              {recording ? <CircleStop size={28} /> : <Mic size={30} />}
            </button>
            <div className="text-xs text-slate-400">{recording ? 'Recording… tap to stop' : blob ? 'Recording ready to transcribe' : 'Tap to record your voice'}</div>
            {blob && (
              <audio controls src={URL.createObjectURL(blob)} className="w-full max-w-sm" />
            )}
            <div className="flex flex-wrap justify-center gap-2">
              <Button variant="secondary" size="sm" onClick={() => void transcribe()} disabled={!blob || busy !== null} loading={busy === 'transcribe'} icon={<AudioLines size={14} />}>
                Transcribe
              </Button>
              <Button variant="secondary" size="sm" onClick={() => void synthesize()} disabled={!transcript.trim() || busy !== null} loading={busy === 'synthesize'} icon={<Volume2 size={14} />}>
                Speak it back
              </Button>
              <Button size="sm" onClick={() => void sendToChat()} disabled={!transcript.trim() || busy !== null} loading={busy === 'chat'} icon={<Send size={14} />}>
                Send to chat
              </Button>
            </div>
          </div>

          <Textarea label="Transcript (editable)" value={transcript} onChange={(e) => setTranscript(e.target.value)} rows={4} placeholder="Your speech will appear here…" />
          {Boolean(error) && <div className="mt-3"><InlineError error={error} /></div>}
          {audioUrl && (
            <div className="mt-4 rounded-xl border border-white/10 bg-white/5 p-3">
              <div className="mb-2 text-[10px] uppercase tracking-wider text-slate-500">Generated speech</div>
              <audio controls src={`${audioUrl}${audioUrl.includes('?') ? '&' : '?'}token=${encodeURIComponent(getToken() || '')}`} className="w-full" />
            </div>
          )}
          {chatReply && (
            <div className="mt-4 rounded-xl border border-royal-light/20 bg-royal/10 p-3 text-sm leading-relaxed text-slate-200">
              <div className="mb-1 text-[10px] uppercase tracking-wider text-blue-300">Assistant reply</div>
              {chatReply}
              <div className="mt-2"><Link to="/chat" className="text-xs text-gold-light hover:underline">Open in Chat →</Link></div>
            </div>
          )}
        </GlassCard>

        <div className="space-y-5">
          <GlassCard>
            <SectionTitle title="Provider status" action={<Languages size={15} className="text-slate-500" />} />
            {status ? (
              <div className="space-y-4 text-xs">
                <div>
                  <div className="mb-1.5 text-slate-500">Speech-to-text</div>
                  <div className="flex flex-wrap gap-1.5">
                    {(status.stt ?? []).length ? status.stt!.map((p) => <Badge key={p} tone="blue">{p}</Badge>) : <span className="text-slate-500">None configured</span>}
                  </div>
                </div>
                <div>
                  <div className="mb-1.5 text-slate-500">Text-to-speech</div>
                  <div className="flex flex-wrap gap-1.5">
                    {(status.tts ?? []).length ? status.tts!.map((p) => <Badge key={p} tone="gold">{p}</Badge>) : <span className="text-slate-500">None configured</span>}
                  </div>
                </div>
                <div className="flex items-center justify-between border-t border-white/5 pt-3">
                  <span className="text-slate-400">Hindi support</span>
                  <Badge tone={status.hindi ? 'green' : 'slate'}>{status.hindi ? 'Enabled' : 'Unavailable'}</Badge>
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-500">Voice status unavailable.</p>
            )}
          </GlassCard>

          <GlassCard>
            <SectionTitle title="Available voices" subtitle={`${filteredVoices.length} for ${language === 'hi' ? 'हिन्दी' : 'English'}`} action={<Sparkles size={15} className="text-gold-light" />} />
            {filteredVoices.length === 0 ? (
              <p className="text-xs text-slate-500">No voices reported. Configure a speech provider in Settings to enable synthesis.</p>
            ) : (
              <div className="space-y-2">
                {filteredVoices.map((v) => (
                  <button
                    key={v.id}
                    onClick={() => setVoice(v.id)}
                    className={`flex w-full items-center justify-between rounded-xl border px-3 py-2 text-left text-xs transition ${voice === v.id ? 'border-royal-light/40 bg-royal/15 text-white' : 'border-white/5 bg-white/[0.02] text-slate-300 hover:border-white/15'}`}
                  >
                    <span>{v.name || v.id}</span>
                    <span className="text-[10px] text-slate-500">{v.provider || v.language || ''}</span>
                  </button>
                ))}
              </div>
            )}
          </GlassCard>
        </div>
      </div>
    </div>
  )
}
