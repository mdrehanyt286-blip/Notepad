import fs from 'node:fs/promises';
import path from 'node:path';
import { config, VOICE_DIR } from '../config.js';
import { unseal } from '../crypto.js';
import { one } from '../db.js';
import { ConfigurationRequired, UpstreamError } from '../errors.js';
import { fetchWithTimeout, readError, requireKey } from './base.js';

type Row = { api_key: string; extra: string };

function keyFor(provider: string, userId: string): string {
  const row = one<Row>('SELECT * FROM provider_configs WHERE provider = ? AND (user_id = ? OR user_id IS NULL) ORDER BY user_id IS NOT NULL DESC, updated_at DESC LIMIT 1', provider, userId);
  const env: Record<string, string> = { elevenlabs: config.elevenLabsKey, deepgram: config.deepgramKey, openai: config.openaiKey };
  return requireKey((row ? unseal(row.api_key) : '') || env[provider] || '', provider);
}

export async function transcribe(userId: string, audio: Buffer, mime: string, language = 'en'): Promise<{ text: string; language: string; provider: string }> {
  let deepgram = '';
  let openai = '';
  try { deepgram = keyFor('deepgram', userId); } catch { /* optional */ }
  try { openai = keyFor('openai', userId); } catch { /* optional */ }

  if (deepgram) {
    const url = `https://api.deepgram.com/v1/listen?model=nova-2&language=${encodeURIComponent(language)}&smart_format=true`;
    const res = await fetchWithTimeout(url, { method: 'POST', headers: { Authorization: `Token ${deepgram}`, 'Content-Type': mime || 'audio/webm' }, body: new Uint8Array(audio) }, 120000);
    if (!res.ok) throw new UpstreamError('Deepgram', await readError(res, 'Deepgram'));
    const data: any = await res.json();
    const text = data?.results?.channels?.[0]?.alternatives?.[0]?.transcript || '';
    if (!text) throw new UpstreamError('Deepgram', 'No speech detected');
    return { text, language, provider: 'deepgram' };
  }

  if (openai) {
    const form = new FormData();
    form.set('file', new Blob([audio], { type: mime || 'audio/webm' }), 'speech.webm');
    form.set('model', 'whisper-1');
    form.set('language', language);
    const base = config.openaiBase.replace(/\/$/, '');
    const res = await fetchWithTimeout(`${base}/audio/transcriptions`, { method: 'POST', headers: { Authorization: `Bearer ${openai}` }, body: form }, 120000);
    if (!res.ok) throw new UpstreamError('OpenAI Whisper', await readError(res, 'OpenAI Whisper'));
    const data: any = await res.json();
    if (!data?.text) throw new UpstreamError('OpenAI Whisper', 'No speech detected');
    return { text: data.text, language, provider: 'openai' };
  }

  throw new ConfigurationRequired('Speech-to-text (set DEEPGRAM_API_KEY or OPENAI_API_KEY)');
}

export async function synthesize(userId: string, text: string, voice?: string, language = 'en'): Promise<{ id: string; audio_url: string; provider: string; voice: string }> {
  const key = keyFor('elevenlabs', userId);
  const voiceId = voice || config.elevenLabsVoice;
  const res = await fetchWithTimeout(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}`, {
    method: 'POST',
    headers: { 'xi-api-key': key, 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
    body: JSON.stringify({ text, model_id: 'eleven_multilingual_v2', voice_settings: { stability: 0.5, similarity_boost: 0.75 } }),
  }, 120000);
  if (!res.ok) throw new UpstreamError('ElevenLabs', await readError(res, 'ElevenLabs'));
  const bytes = Buffer.from(await res.arrayBuffer());
  if (!bytes.length) throw new UpstreamError('ElevenLabs', 'Empty audio response');
  const id = `voice_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  await fs.writeFile(path.join(VOICE_DIR, `${id}.mp3`), bytes);
  return { id, audio_url: `/api/voice/audio/${id}`, provider: 'elevenlabs', voice: voiceId };
}

export async function listVoices(userId: string) {
  try {
    const key = keyFor('elevenlabs', userId);
    const res = await fetchWithTimeout('https://api.elevenlabs.io/v1/voices', { headers: { 'xi-api-key': key } }, 30000);
    if (!res.ok) return { configured: false, voices: [], error: await readError(res, 'ElevenLabs') };
    const data: any = await res.json();
    return {
      configured: true,
      voices: (data?.voices || []).map((v: any) => ({ id: v.voice_id, name: v.name, language: v.labels?.language || 'multilingual', provider: 'elevenlabs', preview: v.preview_url || '' })),
      error: '',
    };
  } catch (err: any) {
    return { configured: false, voices: [], error: String(err?.message || err) };
  }
}

export function voiceStatus(userId: string) {
  const stt: string[] = [];
  try { keyFor('deepgram', userId); stt.push('deepgram'); } catch { /* not configured */ }
  try { keyFor('openai', userId); stt.push('openai-whisper'); } catch { /* not configured */ }
  let tts = false;
  try { keyFor('elevenlabs', userId); tts = true; } catch { /* not configured */ }
  return { stt, tts, hindi: true, browser_fallback: true };
}
