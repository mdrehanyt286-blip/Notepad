import fs from 'node:fs/promises';
import path from 'node:path';
import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { MEDIA_DIR } from '../config.js';
import { randomId } from '../crypto.js';
import { all, logUsage, now, one, parseJSON, run } from '../db.js';
import { ApiError, asyncRoute } from '../errors.js';
import { authRequired } from '../auth.js';
import { generateImage, generateVideo, mediaProviders } from '../providers/media.js';
import { defaultProviderFor, getChatAdapter } from '../providers/chat.js';
import { textOf } from '../providers/base.js';
import { safeName } from '../services/files.js';

export const mediaRouter = Router();
mediaRouter.use(authRequired);

const upload = multer({ storage: multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, MEDIA_DIR),
  filename: (_req, file, cb) => cb(null, `${randomId('edit_')}_${safeName(file.originalname)}`),
}), limits: { fileSize: 20 * 1024 * 1024 } });

function publicItem(row: any) {
  return { ...row, meta: parseJSON(row.meta, {}), created_at: row.created_at, updated_at: row.updated_at };
}

function getMedia(id: string, userId: string) {
  const row = one('SELECT * FROM media WHERE id = ? AND user_id = ?', id, userId);
  if (!row) throw new ApiError(404, 'Media item not found.', 'not_found');
  return row;
}

function createItem(userId: string, kind: string, prompt: string, provider: string, model: string) {
  const id = randomId('med_');
  run('INSERT INTO media(id,user_id,kind,provider,model,prompt,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)',
    id, userId, kind, provider, model, prompt.slice(0, 5000), 'running', now(), now());
  return id;
}

function finishItem(id: string, result: any) {
  run('UPDATE media SET status = ?, path = ?, url = ?, meta = ?, updated_at = ? WHERE id = ?', 'completed', result.path, `/api/media/${id}/download`, JSON.stringify(result.meta || {}), now(), id);
  return getMedia(id, '');
}

function failItem(id: string, error: string) {
  run('UPDATE media SET status = ?, error = ?, updated_at = ? WHERE id = ?', 'failed', String(error).slice(0, 1000), now(), id);
}

mediaRouter.get('/providers', (req, res) => res.json({ providers: mediaProviders(req.user!.id) }));

mediaRouter.get('/', (req, res) => {
  const kind = String(req.query.kind || '');
  const rows = kind
    ? all('SELECT * FROM media WHERE user_id = ? AND kind = ? ORDER BY created_at DESC LIMIT 100', req.user!.id, kind)
    : all('SELECT * FROM media WHERE user_id = ? ORDER BY created_at DESC LIMIT 100', req.user!.id);
  res.json({ items: rows.map(publicItem) });
});

mediaRouter.get('/:id', (req, res) => res.json({ item: publicItem(getMedia(req.params.id, req.user!.id)) }));

mediaRouter.post('/image', asyncRoute(async (req, res) => {
  const body = z.object({ prompt: z.string().min(3).max(5000), model: z.string().optional(), size: z.string().optional(), provider: z.string().optional() }).parse(req.body);
  const id = createItem(req.user!.id, 'image', body.prompt, body.provider || 'auto', body.model || '');
  try {
    const result = await generateImage(req.user!.id, { prompt: body.prompt, model: body.model, size: body.size, provider: body.provider });
    run('UPDATE media SET provider = ?, model = ?, status = ?, path = ?, url = ?, meta = ?, updated_at = ? WHERE id = ?',
      result.provider, result.model, 'completed', result.path, `/api/media/${id}/download`, JSON.stringify(result.meta), now(), id);
    logUsage(req.user!.id, 'image_generate', body.prompt.slice(0, 200), result.provider, result.model);
    res.status(201).json({ item: publicItem(getMedia(id, req.user!.id)) });
  } catch (err: any) {
    failItem(id, String(err?.message || err));
    throw err;
  }
}));

mediaRouter.post('/image/edit', upload.single('image'), asyncRoute(async (req, res) => {
  const prompt = String(req.body?.prompt || '').trim();
  if (prompt.length < 3) throw new ApiError(400, 'Describe the edit in the prompt.', 'invalid_prompt');
  if (!req.file) throw new ApiError(400, 'Upload an image with field name "image".', 'no_image');
  const id = createItem(req.user!.id, 'image', prompt, 'edit', '');
  try {
    const result = await generateImage(req.user!.id, { prompt, imagePath: req.file.path, provider: req.body?.provider });
    run('UPDATE media SET provider = ?, model = ?, status = ?, path = ?, url = ?, meta = ?, updated_at = ? WHERE id = ?',
      result.provider, result.model, 'completed', result.path, `/api/media/${id}/download`, JSON.stringify(result.meta), now(), id);
    logUsage(req.user!.id, 'image_edit', prompt.slice(0, 200), result.provider, result.model);
    res.status(201).json({ item: publicItem(getMedia(id, req.user!.id)) });
  } catch (err: any) {
    failItem(id, String(err?.message || err));
    throw err;
  }
}));

mediaRouter.post('/video', asyncRoute(async (req, res) => {
  const body = z.object({ prompt: z.string().min(3).max(5000), model: z.string().optional(), provider: z.string().optional(), image_url: z.string().optional() }).parse(req.body);
  const id = createItem(req.user!.id, 'video', body.prompt, body.provider || 'auto', body.model || '');
  try {
    const result = await generateVideo(req.user!.id, { prompt: body.prompt, model: body.model, provider: body.provider, imagePath: undefined });
    run('UPDATE media SET provider = ?, model = ?, status = ?, path = ?, url = ?, meta = ?, updated_at = ? WHERE id = ?',
      result.provider, result.model, 'completed', result.path, `/api/media/${id}/download`, JSON.stringify(result.meta), now(), id);
    logUsage(req.user!.id, 'video_generate', body.prompt.slice(0, 200), result.provider, result.model);
    res.status(201).json({ item: publicItem(getMedia(id, req.user!.id)) });
  } catch (err: any) {
    failItem(id, String(err?.message || err));
    throw err;
  }
}));

mediaRouter.post('/video/prompt', asyncRoute(async (req, res) => {
  const body = z.object({ idea: z.string().min(3).max(3000) }).parse(req.body);
  const adapter = getChatAdapter(defaultProviderFor(req.user!.id), req.user!.id);
  const result = await adapter.chat([
    { role: 'system', content: 'You write cinematic video generation prompts. Return only the prompt: subject, setting, camera movement, lighting, style, aspect, duration. No prose.' },
    { role: 'user', content: body.idea },
  ], { maxTokens: 600 });
  res.json({ prompt: textOf(result.text) });
}));

mediaRouter.post('/:id/retry', asyncRoute(async (req, res) => {
  const item = getMedia(req.params.id, req.user!.id);
  run('UPDATE media SET status = ?, error = ?, updated_at = ? WHERE id = ?', 'running', '', now(), item.id);
  try {
    const result = item.kind === 'video'
      ? await generateVideo(req.user!.id, { prompt: item.prompt, model: item.model, provider: item.provider === 'auto' ? undefined : item.provider })
      : await generateImage(req.user!.id, { prompt: item.prompt, model: item.model, provider: item.provider === 'auto' || item.provider === 'edit' ? undefined : item.provider });
    run('UPDATE media SET provider = ?, model = ?, status = ?, path = ?, url = ?, error = ?, meta = ?, updated_at = ? WHERE id = ?',
      result.provider, result.model, 'completed', result.path, `/api/media/${item.id}/download`, '', JSON.stringify(result.meta), now(), item.id);
    res.json({ item: publicItem(getMedia(item.id, req.user!.id)) });
  } catch (err: any) {
    failItem(item.id, String(err?.message || err));
    throw err;
  }
}));

mediaRouter.get('/:id/download', asyncRoute(async (req, res) => {
  const item = getMedia(req.params.id, req.user!.id);
  if (!item.path) throw new ApiError(404, 'No generated file for this item.', 'not_found');
  const file = path.resolve(item.path);
  if (!file.startsWith(path.resolve(MEDIA_DIR) + path.sep)) throw new ApiError(403, 'Invalid media path.', 'forbidden');
  await fs.access(file);
  const ext = path.extname(file);
  res.setHeader('Content-Type', ext === '.mp4' ? 'video/mp4' : ext === '.webp' ? 'image/webp' : ext === '.jpg' ? 'image/jpeg' : 'image/png');
  res.setHeader('Content-Disposition', `attachment; filename="${item.id}${ext}"`);
  res.sendFile(file);
}));
