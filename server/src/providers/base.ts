import { ConfigurationRequired } from '../errors.js';

export type ChatMessage = { role: 'system' | 'user' | 'assistant' | 'tool'; content: string | any[]; name?: string };

/** Text portion of a message; multimodal arrays contain text + image blocks. */
export function textOf(content: string | any[]): string {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content.filter((part) => part?.type === 'text').map((part) => String(part.text || '')).join('\n');
}

/** Images as OpenAI-style data URLs, for adapters that support vision. */
export function imagesOf(content: string | any[]): string[] {
  if (typeof content === 'string') return [];
  if (!Array.isArray(content)) return [];
  return content.filter((part) => part?.type === 'image_url').map((part) => String(part?.image_url?.url || '')).filter(Boolean);
}

export type Usage = { prompt_tokens: number; completion_tokens: number; total_tokens: number };
export type ChatResult = { text: string; usage: Usage; model: string; provider: string };
export type ChatOptions = { model?: string; temperature?: number; maxTokens?: number; signal?: AbortSignal };

export type ImageResult = { path: string; url: string; model: string; provider: string; meta: Record<string, any> };
export type VideoResult = ImageResult;

export interface ChatAdapter {
  id: string;
  name: string;
  chat(messages: ChatMessage[], options?: ChatOptions): Promise<ChatResult>;
  stream(messages: ChatMessage[], onDelta: (text: string) => void, options?: ChatOptions): Promise<ChatResult>;
  test(): Promise<boolean>;
  models(): string[];
}

export function requireKey(key: string | undefined, name: string) {
  if (!key) throw new ConfigurationRequired(name);
  return key;
}

export async function fetchWithTimeout(url: string, init: RequestInit = {}, timeoutMs = 90000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const external = init.signal;
  if (external) external.addEventListener('abort', () => controller.abort(), { once: true });
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (err: any) {
    if (err?.name === 'AbortError') throw new Error('Provider request timed out. Try again or use a smaller request.');
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export async function readError(res: Response, provider: string) {
  let detail = `${res.status} ${res.statusText}`;
  try {
    const text = await res.text();
    try {
      const json = JSON.parse(text);
      detail = json?.error?.message || json?.message || json?.detail || JSON.stringify(json).slice(0, 400);
    } catch {
      detail = text.slice(0, 400) || detail;
    }
  } catch { /* ignore */ }
  return `${provider}: ${detail}`.slice(0, 800);
}

export async function* sseEvents(res: Response): AsyncGenerator<any> {
  if (!res.body) return;
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let split: number;
    while ((split = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, split).trim();
      buffer = buffer.slice(split + 1);
      if (!line.startsWith('data:')) continue;
      const payload = line.slice(5).trim();
      if (!payload || payload === '[DONE]') return;
      try { yield JSON.parse(payload); } catch { /* skip malformed chunk */ }
    }
  }
}

export const emptyUsage: Usage = { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 };
