import { Router } from 'express';
import { z } from 'zod';
import { config } from '../config.js';
import { randomId, seal, unseal } from '../crypto.js';
import { all, logUsage, now, one, parseJSON, run } from '../db.js';
import { ApiError, asyncRoute } from '../errors.js';
import { authRequired } from '../auth.js';
import { fetchWithTimeout, readError } from '../providers/base.js';
import { chatProviders } from '../providers/chat.js';
import { mediaProviders } from '../providers/media.js';
import { voiceStatus } from '../providers/voice.js';
import { exchangeCode, googleConfigured, oauthTest, oauthUrl, saveOAuth, verifyState } from '../providers/google.js';

export const toolsRouter = Router();
toolsRouter.use(authRequired);

type Descriptor = { id: string; name: string; description: string; auth_type: 'api_key' | 'oauth'; group: string; docs: string };
export const TOOL_CATALOG: Descriptor[] = [
  { id: 'gemini', name: 'Google Gemini API', description: 'Chat, reasoning and multimodal generation.', auth_type: 'api_key', group: 'AI models', docs: 'https://aistudio.google.com/app/apikey' },
  { id: 'openrouter', name: 'OpenRouter', description: 'One key for hundreds of chat models.', auth_type: 'api_key', group: 'AI models', docs: 'https://openrouter.ai/keys' },
  { id: 'openai', name: 'OpenAI', description: 'GPT chat, Whisper transcription and image generation.', auth_type: 'api_key', group: 'AI models', docs: 'https://platform.openai.com/api-keys' },
  { id: 'anthropic', name: 'Anthropic Claude', description: 'Claude chat models.', auth_type: 'api_key', group: 'AI models', docs: 'https://console.anthropic.com/settings/keys' },
  { id: 'youtube', name: 'YouTube Data API', description: 'Search videos from the agent and Tasks.', auth_type: 'api_key', group: 'Google', docs: 'https://console.cloud.google.com/apis/credentials' },
  { id: 'google', name: 'Google Account', description: 'Google sign-in via OAuth.', auth_type: 'oauth', group: 'Google', docs: 'https://console.cloud.google.com/apis/credentials' },
  { id: 'gmail', name: 'Gmail', description: 'Read/send mail through approved agent actions.', auth_type: 'oauth', group: 'Google', docs: 'https://console.cloud.google.com/apis/credentials' },
  { id: 'calendar', name: 'Google Calendar', description: 'Read and schedule events with approval.', auth_type: 'oauth', group: 'Google', docs: 'https://console.cloud.google.com/apis/credentials' },
  { id: 'elevenlabs', name: 'ElevenLabs', description: 'Natural text-to-speech with Hindi support.', auth_type: 'api_key', group: 'Voice', docs: 'https://elevenlabs.io/app/settings/api-keys' },
  { id: 'deepgram', name: 'Deepgram', description: 'Speech-to-text for microphone input.', auth_type: 'api_key', group: 'Voice', docs: 'https://console.deepgram.com/' },
  { id: 'replicate', name: 'Replicate', description: 'Image and video generation models.', auth_type: 'api_key', group: 'Media', docs: 'https://replicate.com/account/api-tokens' },
  { id: 'fal', name: 'fal.ai', description: 'Image and video generation models.', auth_type: 'api_key', group: 'Media', docs: 'https://fal.ai/dashboard/keys' },
  { id: 'brave', name: 'Brave Search', description: 'Full web search results for the agent.', auth_type: 'api_key', group: 'Search', docs: 'https://brave.com/search/api/' },
  { id: 'serper', name: 'Serper', description: 'Google web results via API.', auth_type: 'api_key', group: 'Search', docs: 'https://serper.dev/' },
];

const envKeys: Record<string, string> = {
  gemini: config.geminiKey, openrouter: config.openrouterKey, openai: config.openaiKey, anthropic: config.anthropicKey,
  youtube: config.youtubeKey, elevenlabs: config.elevenLabsKey, deepgram: config.deepgramKey,
  replicate: config.replicateKey, fal: config.falKey, brave: config.braveKey, serper: config.serperKey,
};

const testCache = new Map<string, { at: number; ok: boolean; detail: string }>();

function configRow(provider: string, userId: string) {
  return one<{ api_key: string; extra: string; model: string }>('SELECT api_key, extra, model FROM provider_configs WHERE provider = ? AND (user_id = ? OR user_id IS NULL) ORDER BY user_id IS NOT NULL DESC, updated_at DESC LIMIT 1', provider, userId);
}

function keyFor(provider: string, userId: string): string {
  const row = configRow(provider, userId);
  return (row ? unseal(row.api_key) : '') || envKeys[provider] || '';
}

function baseFor(provider: string, userId: string, fallback: string): string {
  const extra = parseJSON<Record<string, any>>(configRow(provider, userId)?.extra || '{}', {});
  return String(extra.base_url || fallback).replace(/\/$/, '');
}

async function runTest(provider: string, userId: string): Promise<{ ok: boolean; detail: string }> {
  const desc = TOOL_CATALOG.find((t) => t.id === provider);
  if (!desc) return { ok: false, detail: 'Unknown tool' };
  if (desc.auth_type === 'oauth') {
    if (provider === 'google' && !googleConfigured()) return { ok: false, detail: 'GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET not set on server' };
    if (provider !== 'google' && !one('SELECT id FROM oauth_accounts WHERE user_id = ? AND provider = ?', userId, provider)) return { ok: false, detail: 'Not authorized' };
    if (provider === 'google') {
      const row = one<{ access_token: string }>('SELECT access_token FROM oauth_accounts WHERE user_id = ? AND provider = ?', userId, 'google');
      if (!row) return { ok: false, detail: 'Not signed in with Google' };
    }
    return oauthTest(userId, provider);
  }
  const key = keyFor(provider, userId);
  if (!key) return { ok: false, detail: 'API key not configured' };
  try {
    switch (provider) {
      case 'openai': {
        const res = await fetchWithTimeout(`${baseFor('openai', userId, config.openaiBase)}/models`, { headers: { Authorization: `Bearer ${key}` } }, 15000);
        return res.ok ? { ok: true, detail: 'Models endpoint reachable' } : { ok: false, detail: await readError(res, 'OpenAI') };
      }
      case 'openrouter': {
        const res = await fetchWithTimeout(`${baseFor('openrouter', userId, config.openrouterBase)}/models`, { headers: { Authorization: `Bearer ${key}` } }, 15000);
        return res.ok ? { ok: true, detail: 'Models endpoint reachable' } : { ok: false, detail: await readError(res, 'OpenRouter') };
      }
      case 'gemini': {
        const res = await fetchWithTimeout(`https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(key)}`, {}, 15000);
        return res.ok ? { ok: true, detail: 'Models endpoint reachable' } : { ok: false, detail: await readError(res, 'Gemini') };
      }
      case 'anthropic': {
        const res = await fetchWithTimeout('https://api.anthropic.com/v1/models', { headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01' } }, 15000);
        return res.ok ? { ok: true, detail: 'Models endpoint reachable' } : { ok: false, detail: await readError(res, 'Anthropic') };
      }
      case 'elevenlabs': {
        const res = await fetchWithTimeout('https://api.elevenlabs.io/v1/voices', { headers: { 'xi-api-key': key } }, 15000);
        return res.ok ? { ok: true, detail: 'Voices endpoint reachable' } : { ok: false, detail: await readError(res, 'ElevenLabs') };
      }
      case 'deepgram': {
        const res = await fetchWithTimeout('https://api.deepgram.com/v1/projects', { headers: { Authorization: `Token ${key}` } }, 15000);
        return res.ok ? { ok: true, detail: 'Projects endpoint reachable' } : { ok: false, detail: await readError(res, 'Deepgram') };
      }
      case 'replicate': {
        const res = await fetchWithTimeout('https://api.replicate.com/v1/models', { headers: { Authorization: `Bearer ${key}` } }, 15000);
        return res.ok ? { ok: true, detail: 'Models endpoint reachable' } : { ok: false, detail: await readError(res, 'Replicate') };
      }
      case 'fal': {
        const res = await fetchWithTimeout('https://api.fal.ai/v1/models', { headers: { Authorization: `Key ${key}` } }, 15000);
        return res.ok || res.status === 404 ? { ok: true, detail: 'fal.ai credential accepted' } : { ok: false, detail: await readError(res, 'fal.ai') };
      }
      case 'youtube': {
        const res = await fetchWithTimeout(`https://www.googleapis.com/youtube/v3/search?part=snippet&maxResults=1&q=test&key=${encodeURIComponent(key)}`, {}, 15000);
        return res.ok ? { ok: true, detail: 'YouTube Data API reachable' } : { ok: false, detail: await readError(res, 'YouTube') };
      }
      case 'brave': {
        const res = await fetchWithTimeout('https://api.search.brave.com/res/v1/web/search?q=test&count=1', { headers: { 'X-Subscription-Token': key, Accept: 'application/json' } }, 15000);
        return res.ok ? { ok: true, detail: 'Search endpoint reachable' } : { ok: false, detail: await readError(res, 'Brave') };
      }
      case 'serper': {
        const res = await fetchWithTimeout('https://google.serper.dev/search', { method: 'POST', headers: { 'X-API-KEY': key, 'Content-Type': 'application/json' }, body: JSON.stringify({ q: 'test', num: 1 }) }, 15000);
        return res.ok ? { ok: true, detail: 'Search endpoint reachable' } : { ok: false, detail: await readError(res, 'Serper') };
      }
      default:
        return { ok: false, detail: 'Test not implemented' };
    }
  } catch (err: any) {
    return { ok: false, detail: String(err?.message || err).slice(0, 300) };
  }
}

function cachedTest(provider: string, userId: string) {
  const key = `${userId}:${provider}`;
  return testCache.get(key);
}

async function toolView(desc: Descriptor, userId: string, force = false) {
  const hasKey = desc.auth_type === 'api_key' ? !!keyFor(desc.id, userId)
    : !!one('SELECT id FROM oauth_accounts WHERE user_id = ? AND provider = ?', userId, desc.id);
  const cacheKey = `${userId}:${desc.id}`;
  let test = cachedTest(desc.id, userId);
  if (hasKey && (force || !test || Date.now() - test.at > 10 * 60 * 1000)) {
    test = { at: Date.now(), ...(await runTest(desc.id, userId)) };
    testCache.set(cacheKey, test);
  }
  return {
    ...desc,
    configured: hasKey,
    connected: hasKey && !!test?.ok,
    last_test: test ? new Date(test.at).toISOString() : null,
    last_test_ok: !!test?.ok,
    error: test && !test.ok ? test.detail : '',
    detail: test?.detail || (hasKey ? 'Not tested yet' : 'Not configured'),
  };
}

toolsRouter.get('/', asyncRoute(async (req, res) => {
  const views = await Promise.all(TOOL_CATALOG.map((desc) => toolView(desc, req.user!.id)));
  res.json({ tools: views });
}));

toolsRouter.post('/:id/connect', asyncRoute(async (req, res) => {
  const desc = TOOL_CATALOG.find((t) => t.id === req.params.id);
  if (!desc) throw new ApiError(404, 'Unknown tool.', 'not_found');
  if (desc.auth_type === 'oauth') throw new ApiError(400, 'This tool uses OAuth. Use /oauth/start instead.', 'oauth_required');
  const body = z.object({ api_key: z.string().min(1), model: z.string().optional(), extra: z.record(z.any()).optional() }).parse(req.body);
  const extra = { ...parseJSON(one<{ extra: string }>('SELECT extra FROM provider_configs WHERE provider = ? AND user_id = ?', desc.id, req.user!.id)?.extra || '{}', {}), ...(body.extra || {}) };
  run(`INSERT INTO provider_configs(id,user_id,provider,api_key,extra,model,enabled,updated_at)
       VALUES(?,?,?,?,?,?,1,?)
       ON CONFLICT DO NOTHING`, randomId('pcf_'), req.user!.id, desc.id, seal(body.api_key.trim()), JSON.stringify(extra), body.model || '', now());
  run('UPDATE provider_configs SET api_key = ?, extra = ?, model = ?, enabled = 1, updated_at = ? WHERE provider = ? AND user_id = ?',
    seal(body.api_key.trim()), JSON.stringify(extra), body.model || '', now(), desc.id, req.user!.id);
  testCache.delete(`${req.user!.id}:${desc.id}`);
  const test = await runTest(desc.id, req.user!.id);
  testCache.set(`${req.user!.id}:${desc.id}`, { at: Date.now(), ...test });
  logUsage(req.user!.id, 'tool_connect', desc.id, desc.id, '', 0, test.ok ? 'ok' : 'failed');
  res.json({ tool: await toolView(desc, req.user!.id), test });
}));

toolsRouter.post('/:id/test', asyncRoute(async (req, res) => {
  const desc = TOOL_CATALOG.find((t) => t.id === req.params.id);
  if (!desc) throw new ApiError(404, 'Unknown tool.', 'not_found');
  const test = await runTest(desc.id, req.user!.id);
  testCache.set(`${req.user!.id}:${desc.id}`, { at: Date.now(), ...test });
  logUsage(req.user!.id, 'tool_test', desc.id, desc.id, '', 0, test.ok ? 'ok' : 'failed');
  res.json({ tool: await toolView(desc, req.user!.id), test });
}));

toolsRouter.post('/:id/disconnect', (req, res) => {
  const desc = TOOL_CATALOG.find((t) => t.id === req.params.id);
  if (!desc) throw new ApiError(404, 'Unknown tool.', 'not_found');
  run('DELETE FROM provider_configs WHERE provider = ? AND user_id = ?', desc.id, req.user!.id);
  run('DELETE FROM oauth_accounts WHERE provider = ? AND user_id = ?', desc.id, req.user!.id);
  testCache.delete(`${req.user!.id}:${desc.id}`);
  res.json({ ok: true });
});

function startOAuth(req: any, res: any) {
  const desc = TOOL_CATALOG.find((t) => t.id === req.params.id);
  if (!desc || desc.auth_type !== 'oauth') throw new ApiError(404, 'OAuth tool not found.', 'not_found');
  res.json({ url: oauthUrl(req.user!.id, desc.id) });
}
toolsRouter.get('/:id/oauth/start', startOAuth);
toolsRouter.post('/:id/oauth/start', startOAuth);

toolsRouter.get('/:id/oauth/callback', asyncRoute(async (req, res) => {
  const state = verifyState(String(req.query.state || ''));
  if (!state || state.sub !== req.user!.id) throw new ApiError(403, 'Invalid OAuth state. Please start again.', 'invalid_state');
  const code = String(req.query.code || '');
  if (!code) throw new ApiError(400, 'No authorization code returned.', 'missing_code');
  const tokens = await exchangeCode(code);
  saveOAuth(req.user!.id, String(state.provider), tokens);
  testCache.delete(`${req.user!.id}:${state.provider}`);
  res.redirect(`${process.env.FRONTEND_URL || 'http://localhost:5173'}/tools?connected=${encodeURIComponent(String(state.provider))}`);
}));

export const usageRouter = Router();
usageRouter.use(authRequired);
usageRouter.get('/', (req, res) => {
  res.json({ items: all('SELECT * FROM usage_logs WHERE user_id = ? ORDER BY created_at DESC LIMIT 200', req.user!.id) });
});
