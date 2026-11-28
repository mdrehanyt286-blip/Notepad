import { config } from '../config.js';
import { all, one } from '../db.js';
import { unseal } from '../crypto.js';
import { ApiError, ConfigurationRequired, UpstreamError } from '../errors.js';
import {
  type ChatAdapter, type ChatMessage, type ChatOptions, type ChatResult, type Usage,
  emptyUsage, fetchWithTimeout, imagesOf, readError, requireKey, sseEvents, textOf,
} from './base.js';

type ConfigRow = {
  id: string; user_id: string | null; provider: string; api_key: string; extra: string;
  model: string; default_model: number; enabled: number;
};

function usageOf(data: any, provider: string, model: string): Usage {
  const u = data?.usage || {};
  return {
    prompt_tokens: Number(u.prompt_tokens ?? u.input_tokens ?? 0) || 0,
    completion_tokens: Number(u.completion_tokens ?? u.output_tokens ?? 0) || 0,
    total_tokens: Number(u.total_tokens ?? (u.prompt_tokens || 0) + (u.completion_tokens || 0)) || 0,
  };
}

class OpenAICompatibleAdapter implements ChatAdapter {
  id: string;
  name: string;
  private key: string;
  private base: string;
  private fallbackModel: string;

  constructor(id: string, name: string, key: string, base: string, fallbackModel: string) {
    this.id = id; this.name = name; this.key = key; this.base = base.replace(/\/$/, ''); this.fallbackModel = fallbackModel;
  }
  models() { return [this.fallbackModel]; }
  async test() {
    const r = await this.chat([{ role: 'user', content: 'Reply with exactly: OK' }], { maxTokens: 8 });
    return /ok/i.test(r.text);
  }
  private body(messages: ChatMessage[], options: ChatOptions = {}, stream: boolean) {
    return JSON.stringify({
      model: options.model || this.fallbackModel,
      messages: messages.map(({ role, content }) => ({ role, content })),
      temperature: options.temperature ?? 0.6,
      max_tokens: options.maxTokens ?? config.maxTokens,
      stream,
    });
  }
  private headers() {
    return { 'Content-Type': 'application/json', Authorization: `Bearer ${this.key}`, 'HTTP-Referer': 'http://localhost:8000', 'X-Title': 'REHANVIP AI' };
  }
  async chat(messages: ChatMessage[], options: ChatOptions = {}): Promise<ChatResult> {
    requireKey(this.key, this.name);
    const res = await fetchWithTimeout(`${this.base}/chat/completions`, { method: 'POST', headers: this.headers(), body: this.body(messages, options, false) }, config.requestTimeoutMs);
    if (!res.ok) throw new UpstreamError(this.name, await readError(res, this.name));
    const data: any = await res.json();
    const text = data?.choices?.[0]?.message?.content ?? '';
    if (!text) throw new UpstreamError(this.name, 'Empty response from provider');
    return { text: String(text), usage: usageOf(data, this.id, options.model || this.fallbackModel), model: data?.model || options.model || this.fallbackModel, provider: this.id };
  }
  async stream(messages: ChatMessage[], onDelta: (text: string) => void, options: ChatOptions = {}): Promise<ChatResult> {
    requireKey(this.key, this.name);
    const res = await fetchWithTimeout(`${this.base}/chat/completions`, { method: 'POST', headers: this.headers(), body: this.body(messages, options, true) }, config.requestTimeoutMs);
    if (!res.ok) throw new UpstreamError(this.name, await readError(res, this.name));
    let text = '';
    for await (const event of sseEvents(res)) {
      const delta = event?.choices?.[0]?.delta?.content;
      if (delta) { text += delta; onDelta(String(delta)); }
    }
    if (!text) throw new UpstreamError(this.name, 'Empty streamed response');
    return { text, usage: emptyUsage, model: options.model || this.fallbackModel, provider: this.id };
  }
}

class GeminiAdapter implements ChatAdapter {
  id = 'gemini'; name = 'Google Gemini';
  constructor(private key: string, private fallbackModel: string) {}
  models() { return [this.fallbackModel, 'gemini-2.0-flash', 'gemini-2.5-pro']; }
  async test() {
    const r = await this.chat([{ role: 'user', content: 'Reply with exactly: OK' }], { maxTokens: 8 });
    return /ok/i.test(r.text);
  }
  private convert(messages: ChatMessage[]) {
    let system = '';
    const contents: any[] = [];
    for (const m of messages) {
      if (m.role === 'system') { system += `${textOf(m.content)}\n`; continue; }
      const parts: any[] = [{ text: textOf(m.content) }];
      for (const image of imagesOf(m.content)) {
        const match = image.match(/^data:([^;]+);base64,(.+)$/);
        if (match) parts.push({ inline_data: { mime_type: match[1], data: match[2] } });
      }
      contents.push({ role: m.role === 'assistant' ? 'model' : 'user', parts });
    }
    const body: any = { contents, generationConfig: { maxOutputTokens: config.maxTokens, temperature: 0.6 } };
    if (system) body.systemInstruction = { parts: [{ text: system }] };
    return body;
  }
  private url(model: string, stream: boolean) {
    const base = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:${stream ? 'streamGenerateContent?alt=sse&' : 'generateContent?'}`;
    return `${base}key=${encodeURIComponent(this.key)}`;
  }
  async chat(messages: ChatMessage[], options: ChatOptions = {}): Promise<ChatResult> {
    requireKey(this.key, this.name);
    const model = options.model || this.fallbackModel;
    const res = await fetchWithTimeout(this.url(model, false), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(this.convert(messages)) }, config.requestTimeoutMs);
    if (!res.ok) throw new UpstreamError(this.name, await readError(res, this.name));
    const data: any = await res.json();
    const text = (data?.candidates || []).map((c: any) => (c?.content?.parts || []).map((p: any) => p?.text || '').join('')).join('\n');
    if (!text) throw new UpstreamError(this.name, 'Empty response from Gemini');
    const u = data?.usageMetadata || {};
    return { text, model, provider: this.id, usage: { prompt_tokens: u.promptTokenCount || 0, completion_tokens: u.candidatesTokenCount || 0, total_tokens: u.totalTokenCount || 0 } };
  }
  async stream(messages: ChatMessage[], onDelta: (text: string) => void, options: ChatOptions = {}): Promise<ChatResult> {
    requireKey(this.key, this.name);
    const model = options.model || this.fallbackModel;
    const res = await fetchWithTimeout(this.url(model, true), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(this.convert(messages)) }, config.requestTimeoutMs);
    if (!res.ok) throw new UpstreamError(this.name, await readError(res, this.name));
    let text = '';
    for await (const event of sseEvents(res)) {
      const parts = event?.candidates?.[0]?.content?.parts || [];
      for (const part of parts) if (part?.text) { text += part.text; onDelta(part.text); }
    }
    if (!text) throw new UpstreamError(this.name, 'Empty streamed response');
    return { text, usage: emptyUsage, model, provider: this.id };
  }
}

class AnthropicAdapter implements ChatAdapter {
  id = 'anthropic'; name = 'Anthropic Claude';
  constructor(private key: string, private fallbackModel: string) {}
  models() { return [this.fallbackModel, 'claude-3-5-sonnet-latest', 'claude-3-5-haiku-latest']; }
  async test() {
    const r = await this.chat([{ role: 'user', content: 'Reply with exactly: OK' }], { maxTokens: 8 });
    return /ok/i.test(r.text);
  }
  private convert(messages: ChatMessage[]) {
    const system = messages.filter((m) => m.role === 'system').map((m) => textOf(m.content)).join('\n');
    const chat = messages.filter((m) => m.role !== 'system').map((m) => {
      const text = textOf(m.content);
      const images = imagesOf(m.content);
      const blocks: any[] = text ? [{ type: 'text', text }] : [];
      for (const image of images) {
        const match = image.match(/^data:([^;]+);base64,(.+)$/);
        if (match) blocks.push({ type: 'image', source: { type: 'base64', media_type: match[1], data: match[2] } });
      }
      return { role: m.role === 'assistant' ? 'assistant' : 'user', content: blocks.length ? blocks : text };
    });
    return { system, messages: chat };
  }
  private headers() {
    return { 'Content-Type': 'application/json', 'x-api-key': this.key, 'anthropic-version': '2023-06-01' };
  }
  async chat(messages: ChatMessage[], options: ChatOptions = {}): Promise<ChatResult> {
    requireKey(this.key, this.name);
    const model = options.model || this.fallbackModel;
    const { system, messages: chat } = this.convert(messages);
    const body: any = { model, messages: chat, max_tokens: options.maxTokens ?? config.maxTokens, temperature: options.temperature ?? 0.6 };
    if (system) body.system = system;
    const res = await fetchWithTimeout('https://api.anthropic.com/v1/messages', { method: 'POST', headers: this.headers(), body: JSON.stringify(body) }, config.requestTimeoutMs);
    if (!res.ok) throw new UpstreamError(this.name, await readError(res, this.name));
    const data: any = await res.json();
    const text = (data?.content || []).filter((c: any) => c.type === 'text').map((c: any) => c.text).join('');
    if (!text) throw new UpstreamError(this.name, 'Empty response from Claude');
    return { text, model, provider: this.id, usage: usageOf(data, this.id, model) };
  }
  async stream(messages: ChatMessage[], onDelta: (text: string) => void, options: ChatOptions = {}): Promise<ChatResult> {
    requireKey(this.key, this.name);
    const model = options.model || this.fallbackModel;
    const { system, messages: chat } = this.convert(messages);
    const body: any = { model, messages: chat, max_tokens: options.maxTokens ?? config.maxTokens, stream: true };
    if (system) body.system = system;
    const res = await fetchWithTimeout('https://api.anthropic.com/v1/messages', { method: 'POST', headers: this.headers(), body: JSON.stringify(body) }, config.requestTimeoutMs);
    if (!res.ok) throw new UpstreamError(this.name, await readError(res, this.name));
    let text = '';
    for await (const event of sseEvents(res)) {
      if (event?.type === 'content_block_delta' && event?.delta?.type === 'text_delta') { text += event.delta.text; onDelta(event.delta.text); }
    }
    if (!text) throw new UpstreamError(this.name, 'Empty streamed response');
    return { text, usage: emptyUsage, model, provider: this.id };
  }
}

const envDefaults: Record<string, { name: string; key: string; base: string; model: string }> = {
  openrouter: { name: 'OpenRouter', key: config.openrouterKey, base: config.openrouterBase, model: config.defaultModel },
  openai: { name: 'OpenAI', key: config.openaiKey, base: config.openaiBase, model: config.defaultModel.includes('/') ? 'gpt-4o-mini' : config.defaultModel },
  gemini: { name: 'Google Gemini', key: config.geminiKey, base: '', model: config.defaultModel.startsWith('gemini') ? config.defaultModel : 'gemini-2.0-flash' },
  anthropic: { name: 'Anthropic Claude', key: config.anthropicKey, base: '', model: config.defaultModel.startsWith('claude') ? config.defaultModel : 'claude-3-5-haiku-latest' },
};

/** Prefers the user's own key, then the workspace-wide admin setting, then env. */
export function resolveProvider(provider: string, userId?: string | null) {
  const row = (userId
    ? one<ConfigRow>('SELECT * FROM provider_configs WHERE provider = ? AND user_id = ? ORDER BY updated_at DESC LIMIT 1', provider, userId)
    : null) || one<ConfigRow>('SELECT * FROM provider_configs WHERE provider = ? AND user_id IS NULL ORDER BY updated_at DESC LIMIT 1', provider);
  const env = envDefaults[provider];
  if (!env && !row) throw new ApiError(404, `Unknown provider: ${provider}`, 'unknown_provider');
  const extra = (() => { try { return JSON.parse(row?.extra || '{}'); } catch { return {}; } })();
  const key = row ? unseal(row.api_key) || env?.key || '' : env?.key || '';
  const base = extra.base_url || env?.base || (provider === 'openrouter' ? config.openrouterBase : config.openaiBase);
  const model = row?.model || env?.model || config.defaultModel;
  return { row, key, base, model, enabled: row ? !!row.enabled : true, name: env?.name || provider };
}

export function getChatAdapter(provider?: string, userId?: string | null, modelOverride?: string): ChatAdapter {
  const id = provider || (config.openrouterKey ? 'openrouter' : config.openaiKey ? 'openai' : config.geminiKey ? 'gemini' : config.anthropicKey ? 'anthropic' : 'openrouter');
  const resolved = resolveProvider(id, userId);
  if (!resolved.enabled) throw new ConfigurationRequired(`${resolved.name} (disabled)`);
  requireKey(resolved.key, resolved.name);
  const model = modelOverride || resolved.model;
  if (id === 'gemini') return new GeminiAdapter(resolved.key, model);
  if (id === 'anthropic') return new AnthropicAdapter(resolved.key, model);
  return new OpenAICompatibleAdapter(id, resolved.name, resolved.key, resolved.base, model);
}

export function chatProviders(userId?: string | null) {
  return Object.entries(envDefaults).map(([id, def]) => {
    const resolved = resolveProvider(id, userId);
    return {
      id, name: def.name, configured: !!resolved.key, enabled: resolved.enabled,
      model: resolved.model, has_user_key: !!(userId && resolved.row?.user_id === userId),
      source: resolved.row ? (resolved.row.user_id === userId ? 'user' : 'admin') : (resolved.key ? 'environment' : 'none'),
    };
  });
}

export function allModels(userId?: string | null) {
  const providers = chatProviders(userId);
  const known: Record<string, string[]> = {
    openrouter: ['openai/gpt-4o-mini', 'openai/gpt-4o', 'anthropic/claude-3.5-sonnet', 'google/gemini-2.0-flash-001', 'meta-llama/llama-3.3-70b-instruct', 'deepseek/deepseek-chat'],
    openai: ['gpt-4o-mini', 'gpt-4o', 'gpt-4.1', 'o4-mini'],
    gemini: ['gemini-2.0-flash', 'gemini-2.5-pro', 'gemini-2.5-flash'],
    anthropic: ['claude-3-5-haiku-latest', 'claude-3-5-sonnet-latest'],
  };
  const models: any[] = [];
  for (const p of providers) {
    for (const id of [...new Set([p.model, ...(known[p.id] || [])])]) {
      if (!models.some((m) => m.id === id)) models.push({ id, name: id, provider: p.id, configured: p.configured });
    }
  }
  return { models, configured_providers: providers.filter((p) => p.configured && p.enabled).map((p) => p.id) };
}

export function defaultProviderFor(userId?: string | null) {
  const row = one<ConfigRow>('SELECT * FROM provider_configs WHERE default_model = 1 AND enabled = 1 AND (user_id = ? OR user_id IS NULL) ORDER BY user_id IS NOT NULL DESC LIMIT 1', userId || '');
  const configured = chatProviders(userId).filter((p) => p.configured && p.enabled);
  return row?.provider || configured[0]?.id || 'openrouter';
}

export { OpenAICompatibleAdapter };
