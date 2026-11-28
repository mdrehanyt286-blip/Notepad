import { config } from '../config.js';
import { all, one, parseJSON } from '../db.js';
import { getChatAdapter } from '../providers/chat.js';
import { webSearch, youtubeSearch } from '../providers/search.js';
import { fetchWithTimeout, textOf, type ChatMessage, type ChatResult, type Usage } from '../providers/base.js';
import { attachmentContext } from './files.js';

export type AgentStep = { title: string; tool: string; input?: string; status: 'pending' | 'running' | 'done' | 'error'; detail?: string };
export type AgentRun = { text: string; usage: Usage; model: string; provider: string; steps: AgentStep[] };

const SYSTEM = `You are REHANVIP AI, a premium all-in-one AI agent created by REHAN.
Tagline: YOUR PERSONAL ALL-IN-ONE AI AGENT.
You are precise, helpful, multilingual (Hindi + English), and transparent about what you can and cannot do.
When you use information from tools, cite the source URL when available.
If credentials are missing, say so plainly and tell the user where to configure them. Never invent results, files, links or API responses.
Format answers in Markdown. Use fenced code blocks with language names for code. Keep answers focused and actionable.`;

function parsePlan(text: string): { needs_tools: boolean; steps: AgentStep[] } {
  try {
    const cleaned = text.replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start < 0 || end < start) throw new Error('no json');
    const parsed = JSON.parse(cleaned.slice(start, end + 1));
    const steps = Array.isArray(parsed.steps)
      ? parsed.steps.slice(0, 4).map((s: any) => ({
          title: String(s.title || s.description || 'Step').slice(0, 120),
          tool: String(s.tool || '').toLowerCase(),
          input: String(s.input || s.title || '').slice(0, 500),
          status: 'pending' as const,
          detail: '',
        }))
      : [];
    return { needs_tools: !!parsed.needs_tools && steps.length > 0, steps };
  } catch {
    return { needs_tools: false, steps: [] };
  }
}

const PLAN_PROMPT = `You are the planning module of an AI agent. Decide whether tools are needed to answer the user's request.
Available read-only tools: web_search(query), calculator(expression), get_time(), memory_search(query), fetch_url(url), youtube_search(query).
Respond with ONLY this JSON shape, no prose:
{"needs_tools": true|false, "steps": [{"title":"short label","tool":"web_search","input":"exact input"}]}
Use at most 3 steps. Use needs_tools=false for greetings, writing, code, reasoning, or when you already know the answer. Never invent capabilities.`;

async function executeTool(tool: string, input: string, userId: string): Promise<string> {
  switch (tool) {
    case 'web_search': {
      const result = await webSearch(userId, input || 'REHANVIP AI');
      const lines = result.results.map((r) => `- ${r.title}\n  ${r.url}\n  ${r.snippet}`).join('\n');
      return `Web search (${result.provider}):\n${lines || result.engine_note || 'No results.'}${result.engine_note ? `\nNote: ${result.engine_note}` : ''}`;
    }
    case 'youtube_search': {
      const videos = await youtubeSearch(userId, input);
      return `YouTube results:\n${videos.map((v) => `- ${v.title} — ${v.url}`).join('\n') || 'No videos found.'}`;
    }
    case 'calculator': {
      if (!/^[\d\s+\-*/().%]+$/.test(input)) return 'Calculator: invalid expression (only numbers and + - * / ( ) . % allowed).';
      try {
        const value = Function(`"use strict"; return (${input})`)();
        return `Calculator: ${input} = ${value}`;
      } catch (err: any) {
        return `Calculator error: ${err?.message || err}`;
      }
    }
    case 'get_time':
      return `Current UTC time: ${new Date().toISOString()}`;
    case 'memory_search': {
      const rows = all<{ content: string; category: string }>('SELECT content, category FROM memories WHERE user_id = ? AND approved = 1 AND (content LIKE ? OR category LIKE ?) LIMIT 10', userId, `%${input}%`, `%${input}%`);
      return `Saved memory:\n${rows.map((r) => `- [${r.category}] ${r.content}`).join('\n') || 'No matching saved memories.'}`;
    }
    case 'fetch_url': {
      if (!/^https?:\/\//i.test(input)) return 'fetch_url: only http(s) URLs are allowed.';
      const res = await fetchWithTimeout(input, { headers: { 'User-Agent': 'REHANVIP-AI/1.0' } }, 20000);
      const html = (await res.text()).replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
      return `Fetched ${input} (${res.status}):\n${html.slice(0, 6000)}`;
    }
    default:
      return `Tool "${tool}" is not available in autonomous mode.`;
  }
}

export async function runAgent(opts: {
  userId: string;
  provider?: string;
  model?: string;
  history: ChatMessage[];
  message: string;
  attachments?: Array<{ name: string; mime: string; extracted_text?: string; path?: string }>;
  onStep?: (step: AgentStep) => void;
  onDelta?: (text: string) => void;
  agent?: boolean;
}): Promise<AgentRun> {
  const user = one<{ preferences: string; memory_enabled: number }>('SELECT preferences, memory_enabled FROM users WHERE id = ?', opts.userId);
  const prefs = parseJSON<Record<string, any>>(user?.preferences, {});
  const memories = user?.memory_enabled
    ? all<{ content: string }>('SELECT content FROM memories WHERE user_id = ? AND approved = 1 ORDER BY updated_at DESC LIMIT 12', opts.userId).map((m) => m.content)
    : [];

  let system = SYSTEM;
  if (Object.keys(prefs).length) system += `\nUser preferences: ${JSON.stringify(prefs).slice(0, 1500)}`;
  if (memories.length) system += `\nApproved long-term memory:\n${memories.map((m) => `- ${m}`).join('\n')}`;

  const steps: AgentStep[] = [];
  const push = (step: AgentStep) => { steps.push(step); opts.onStep?.(step); };
  let toolContext = '';

  if (opts.agent !== false) {
    try {
      const planner = getChatAdapter(opts.provider, opts.userId, opts.model);
      const planned = await planner.chat([
        { role: 'system', content: PLAN_PROMPT },
        { role: 'user', content: opts.message.slice(0, 4000) },
      ], { maxTokens: 300, temperature: 0 });
      const plan = parsePlan(planned.text);
      for (const raw of plan.steps) {
        if (['web_search', 'calculator', 'get_time', 'memory_search', 'fetch_url', 'youtube_search'].includes(raw.tool) === false) continue;
        const step: AgentStep = { ...raw, status: 'running' };
        push(step);
        try {
          const detail = await executeTool(raw.tool, raw.input || raw.title, opts.userId);
          step.status = 'done'; step.detail = detail.slice(0, 4000);
          toolContext += `\n\n[TOOL: ${step.title}]\n${detail}`;
        } catch (err: any) {
          step.status = 'error'; step.detail = String(err?.message || err).slice(0, 500);
          toolContext += `\n\n[TOOL ERROR: ${step.title}] ${step.detail}`;
        }
        opts.onStep?.(step);
      }
    } catch (err: any) {
      push({ title: 'Planning skipped', tool: 'planner', status: 'error', detail: String(err?.message || err).slice(0, 300) });
    }
  }

  const userContent: any[] = [{ type: 'text', text: opts.message }];
  if (opts.attachments?.length) {
    const context = attachmentContext(opts.attachments);
    if (context) userContent.push({ type: 'text', text: context });
    const fs = await import('node:fs/promises');
    for (const file of opts.attachments.filter((f) => f.mime?.startsWith('image/') && f.path)) {
      const b64 = (await fs.readFile(file.path!)).toString('base64');
      userContent.push({ type: 'image_url', image_url: { url: `data:${file.mime};base64,${b64}` } });
    }
  }
  if (toolContext) userContent.push({ type: 'text', text: `Tool results (use them, do not invent more):${toolContext}` });

  const messages: ChatMessage[] = [
    { role: 'system', content: system },
    ...opts.history.slice(-20).map((m) => ({ role: m.role, content: textOf(m.content) })),
    { role: 'user', content: userContent },
  ];

  const adapter = getChatAdapter(opts.provider, opts.userId, opts.model);
  let result: ChatResult;
  if (opts.onDelta) {
    result = await adapter.stream(messages, opts.onDelta, { model: opts.model, maxTokens: config.maxTokens });
  } else {
    result = await adapter.chat(messages, { model: opts.model, maxTokens: config.maxTokens });
  }
  return { text: result.text, usage: result.usage, model: result.model, provider: result.provider, steps };
}
