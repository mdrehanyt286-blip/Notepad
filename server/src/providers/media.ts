import fs from 'node:fs/promises';
import path from 'node:path';
import { config, MEDIA_DIR } from '../config.js';
import { unseal } from '../crypto.js';
import { one } from '../db.js';
import { ApiError, ConfigurationRequired, UpstreamError } from '../errors.js';
import { fetchWithTimeout, readError, requireKey, type ImageResult } from './base.js';

type Row = { api_key: string; extra: string; model: string; enabled: number };

function keyFor(provider: string, userId: string): string {
  const row = one<Row>('SELECT * FROM provider_configs WHERE provider = ? AND (user_id = ? OR user_id IS NULL) ORDER BY user_id IS NOT NULL DESC, updated_at DESC LIMIT 1', provider, userId);
  const fromDb = row ? unseal(row.api_key) : '';
  const env: Record<string, string> = { replicate: config.replicateKey, fal: config.falKey, openai: config.openaiKey, gemini: config.geminiKey };
  const key = fromDb || env[provider] || '';
  if (row && !row.enabled) throw new ConfigurationRequired(`${provider} (disabled)`);
  return requireKey(key, provider);
}

function extraFor(provider: string, userId: string): Record<string, any> {
  const row = one<Row>('SELECT * FROM provider_configs WHERE provider = ? AND (user_id = ? OR user_id IS NULL) ORDER BY user_id IS NOT NULL DESC, updated_at DESC LIMIT 1', provider, userId);
  try { return JSON.parse(row?.extra || '{}'); } catch { return {}; }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function saveRemote(url: string, prefix: string): Promise<string> {
  if (!url) throw new UpstreamError('media', 'Provider returned no media URL');
  const res = await fetchWithTimeout(url, {}, 120000);
  if (!res.ok) throw new UpstreamError('media', await readError(res, 'media download'));
  const type = res.headers.get('content-type') || '';
  const ext = type.includes('mp4') ? '.mp4' : type.includes('webp') ? '.webp' : type.includes('jpeg') ? '.jpg' : type.includes('png') ? '.png' : '.bin';
  const name = `${prefix}${ext}`;
  const target = path.join(MEDIA_DIR, name);
  await fs.writeFile(target, Buffer.from(await res.arrayBuffer()));
  return target;
}

async function saveBase64(b64: string, prefix: string): Promise<string> {
  const target = path.join(MEDIA_DIR, `${prefix}.png`);
  await fs.writeFile(target, Buffer.from(b64, 'base64'));
  return target;
}

async function replicatePredict(model: string, input: Record<string, any>, key: string, label: string): Promise<any> {
  let res = await fetchWithTimeout(`https://api.replicate.com/v1/models/${model}/predictions`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', Prefer: 'wait=60' },
    body: JSON.stringify({ input }),
  }, 120000);
  if (!res.ok) throw new UpstreamError(label, await readError(res, label));
  let data: any = await res.json();
  const deadline = Date.now() + config.requestTimeoutMs;
  while (['starting', 'processing', 'queued', 'in_queue'].includes(data?.status) && Date.now() < deadline) {
    await sleep(2000);
    const poll = await fetchWithTimeout(`https://api.replicate.com/v1/predictions/${data.id}`, { headers: { Authorization: `Bearer ${key}` } }, 30000);
    if (!poll.ok) throw new UpstreamError(label, await readError(poll, label));
    data = await poll.json();
  }
  if (data?.status !== 'succeeded') throw new UpstreamError(label, String(data?.error || `prediction ${data?.status || 'unknown'}`));
  return data;
}

function replicateOutput(data: any): string {
  const out = data?.output;
  if (Array.isArray(out)) return out[0] || '';
  return typeof out === 'string' ? out : String(out?.url || out?.video || '');
}

async function falPredict(model: string, input: Record<string, any>, key: string, label: string): Promise<any> {
  const headers = { Authorization: `Key ${key}`, 'Content-Type': 'application/json' };
  let res = await fetchWithTimeout(`https://queue.fal.run/${model}`, { method: 'POST', headers, body: JSON.stringify(input) }, 120000);
  if (!res.ok) throw new UpstreamError(label, await readError(res, label));
  const submitted: any = await res.json();
  const requestId = submitted.request_id;
  if (!requestId) throw new UpstreamError(label, 'No request_id returned');
  const deadline = Date.now() + config.requestTimeoutMs;
  let status: any;
  while (Date.now() < deadline) {
    await sleep(2000);
    const poll = await fetchWithTimeout(`https://queue.fal.run/${model}/requests/${requestId}/status`, { headers }, 30000);
    if (!poll.ok) throw new UpstreamError(label, await readError(poll, label));
    status = await poll.json();
    if (status?.status === 'COMPLETED') break;
    if (status?.status === 'FAILED') throw new UpstreamError(label, String(status?.error || 'generation failed'));
  }
  if (status?.status !== 'COMPLETED') throw new UpstreamError(label, 'Generation timed out');
  const result = await fetchWithTimeout(`https://queue.fal.run/${model}/requests/${requestId}`, { headers }, 60000);
  if (!result.ok) throw new UpstreamError(label, await readError(result, label));
  return result.json();
}

function falOutput(data: any): string {
  const item = data?.images?.[0] || data?.video || data?.output;
  return typeof item === 'string' ? item : String(item?.url || '');
}

export async function generateImage(userId: string, opts: { prompt: string; model?: string; size?: string; provider?: string; imagePath?: string }): Promise<ImageResult> {
  const provider = opts.provider || (config.replicateKey ? 'replicate' : config.falKey ? 'fal' : config.openaiKey ? 'openai' : 'replicate');
  const key = keyFor(provider, userId);
  const extra = extraFor(provider, userId);
  const prefix = `img_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const size = opts.size || '1024x1024';
  const openaiBase = String(extra.base_url || config.openaiBase).replace(/\/$/, '');

  if (provider === 'openai') {
    const model = opts.model || extra.image_model || (process.env.OPENAI_IMAGE_MODEL || 'gpt-image-1');
    const body: any = { model, prompt: opts.prompt, size: size === '1024x1024' || size === '1536x1024' || size === '1024x1536' ? size : '1024x1024', n: 1 };
    let res: Response;
    if (opts.imagePath) {
      const form = new FormData();
      form.set('model', model); form.set('prompt', opts.prompt); form.set('n', '1');
      form.set('image', new Blob([await fs.readFile(opts.imagePath)], { type: 'image/png' }), 'input.png');
      res = await fetchWithTimeout(`${openaiBase}/images/edits`, { method: 'POST', headers: { Authorization: `Bearer ${key}` }, body: form }, 180000);
    } else {
      res = await fetchWithTimeout(`${openaiBase}/images/generations`, { method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }, 180000);
    }
    if (!res.ok) throw new UpstreamError('OpenAI Images', await readError(res, 'OpenAI Images'));
    const data: any = await res.json();
    const item = data?.data?.[0] || {};
    const local = item.b64_json ? await saveBase64(item.b64_json, prefix) : await saveRemote(item.url, prefix);
    return { path: local, url: '', model, provider, meta: { revised_prompt: item.revised_prompt || '' } };
  }

  if (provider === 'replicate') {
    const model = opts.model || extra.image_model || process.env.REPLICATE_IMAGE_MODEL || 'black-forest-labs/flux-schnell';
    const input: Record<string, any> = { prompt: opts.prompt, output_format: 'png', num_outputs: 1 };
    if (opts.imagePath) input.image = `data:image/png;base64,${(await fs.readFile(opts.imagePath)).toString('base64')}`;
    const data = await replicatePredict(model, input, key, 'Replicate Image');
    const local = await saveRemote(replicateOutput(data), prefix);
    return { path: local, url: '', model, provider, meta: { prediction_id: data.id } };
  }

  if (provider === 'fal') {
    const model = opts.model || extra.image_model || process.env.FAL_IMAGE_MODEL || 'fal-ai/flux/schnell';
    const input: Record<string, any> = { prompt: opts.prompt, image_size: size };
    if (opts.imagePath) input.image_url = `data:image/png;base64,${(await fs.readFile(opts.imagePath)).toString('base64')}`;
    const data = await falPredict(model, input, key, 'fal.ai Image');
    const local = await saveRemote(falOutput(data), prefix);
    return { path: local, url: '', model, provider, meta: {} };
  }

  throw new ApiError(400, `Unsupported image provider: ${provider}`, 'unsupported_provider');
}

export async function generateVideo(userId: string, opts: { prompt: string; model?: string; provider?: string; imagePath?: string }): Promise<ImageResult> {
  const provider = opts.provider || (config.replicateKey ? 'replicate' : config.falKey ? 'fal' : 'replicate');
  const key = keyFor(provider, userId);
  const extra = extraFor(provider, userId);
  const prefix = `vid_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

  if (provider === 'replicate') {
    const model = opts.model || extra.video_model || process.env.REPLICATE_VIDEO_MODEL || 'wan-video/wan-2.1-1.3b';
    const input: Record<string, any> = { prompt: opts.prompt };
    if (opts.imagePath) input.image = `data:image/png;base64,${(await fs.readFile(opts.imagePath)).toString('base64')}`;
    const data = await replicatePredict(model, input, key, 'Replicate Video');
    const local = await saveRemote(replicateOutput(data), prefix);
    return { path: local, url: '', model, provider, meta: { prediction_id: data.id } };
  }

  if (provider === 'fal') {
    const model = opts.model || extra.video_model || process.env.FAL_VIDEO_MODEL || 'fal-ai/ltx-video';
    const input: Record<string, any> = { prompt: opts.prompt };
    if (opts.imagePath) input.image_url = `data:image/png;base64,${(await fs.readFile(opts.imagePath)).toString('base64')}`;
    const data = await falPredict(model, input, key, 'fal.ai Video');
    const local = await saveRemote(falOutput(data), prefix);
    return { path: local, url: '', model, provider, meta: {} };
  }

  throw new ApiError(400, `Unsupported video provider: ${provider}`, 'unsupported_provider');
}

export function mediaProviders(userId: string) {
  return ['replicate', 'fal', 'openai'].map((id) => {
    let configured = false;
    try { configured = !!keyFor(id, userId); } catch { configured = false; }
    return { id, configured, kinds: id === 'openai' ? ['image'] : ['image', 'video'] };
  });
}
