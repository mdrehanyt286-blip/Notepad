import { Router } from 'express';
import { z } from 'zod';
import { randomId } from '../crypto.js';
import { all, now, one, run } from '../db.js';
import { ApiError, asyncRoute } from '../errors.js';
import { authRequired, publicUser } from '../auth.js';

export const memoryRouter = Router();
memoryRouter.use(authRequired);

function requireConsent(req: any) {
  if (!req.user.memory_enabled) throw new ApiError(403, 'Long-term memory is off. Enable it in Memory settings to save new memories.', 'memory_consent_required');
}

function getMemory(id: string, userId: string) {
  const row = one('SELECT * FROM memories WHERE id = ? AND user_id = ?', id, userId);
  if (!row) throw new ApiError(404, 'Memory not found.', 'not_found');
  return row;
}

memoryRouter.get('/', (req, res) => {
  const q = String(req.query.q || '').trim();
  const rows = q
    ? all('SELECT * FROM memories WHERE user_id = ? AND (content LIKE ? OR category LIKE ?) ORDER BY updated_at DESC LIMIT 200', req.user!.id, `%${q}%`, `%${q}%`)
    : all('SELECT * FROM memories WHERE user_id = ? ORDER BY updated_at DESC LIMIT 200', req.user!.id);
  res.json({ memories: rows });
});

memoryRouter.post('/', asyncRoute((req, res) => {
  requireConsent(req);
  const body = z.object({ content: z.string().min(1).max(4000), category: z.string().max(40).default('preference') }).parse(req.body);
  const id = randomId('mem_');
  run('INSERT INTO memories(id,user_id,content,category,source,approved,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)',
    id, req.user!.id, body.content, body.category, 'user', 1, now(), now());
  res.status(201).json({ memory: getMemory(id, req.user!.id) });
}));

memoryRouter.patch('/:id', asyncRoute((req, res) => {
  const existing = getMemory(req.params.id, req.user!.id) as any;
  const body = z.object({ content: z.string().min(1).max(4000).optional(), category: z.string().max(40).optional(), approved: z.boolean().optional() }).parse(req.body);
  run('UPDATE memories SET content = ?, category = ?, approved = ?, updated_at = ? WHERE id = ? AND user_id = ?',
    body.content ?? existing.content, body.category ?? existing.category,
    body.approved === undefined ? existing.approved : Number(body.approved), now(), req.params.id, req.user!.id);
  res.json({ memory: getMemory(req.params.id, req.user!.id) });
}));

memoryRouter.delete('/:id', (req, res) => {
  getMemory(req.params.id, req.user!.id);
  run('DELETE FROM memories WHERE id = ?', req.params.id);
  res.json({ ok: true });
});

memoryRouter.post('/consent', (req, res) => {
  const body = z.object({ enabled: z.boolean() }).parse(req.body);
  run('UPDATE users SET memory_enabled = ? WHERE id = ?', Number(body.enabled), req.user!.id);
  const user = one<any>('SELECT * FROM users WHERE id = ?', req.user!.id);
  if (!body.enabled) run('DELETE FROM memories WHERE user_id = ?', req.user!.id);
  res.json({ user: publicUser(user) });
});
