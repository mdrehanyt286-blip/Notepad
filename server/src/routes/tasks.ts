import { Router } from 'express';
import { z } from 'zod';
import { randomId } from '../crypto.js';
import { all, now, one, run } from '../db.js';
import { ApiError, asyncRoute } from '../errors.js';
import { authRequired } from '../auth.js';
import { planSteps, publicTask, startDueTasks, startTask, subscribeTasks, type TaskRow } from '../services/tasks.js';

export const tasksRouter = Router();
tasksRouter.use(authRequired);

function getTask(id: string, userId: string) {
  const task = one<TaskRow>('SELECT * FROM tasks WHERE id = ? AND user_id = ?', id, userId);
  if (!task) throw new ApiError(404, 'Task not found.', 'not_found');
  return task;
}

tasksRouter.get('/', (req, res) => {
  startDueTasks();
  const status = String(req.query.status || '');
  const rows = status
    ? all<TaskRow>('SELECT * FROM tasks WHERE user_id = ? AND status = ? ORDER BY created_at DESC', req.user!.id, status)
    : all<TaskRow>('SELECT * FROM tasks WHERE user_id = ? ORDER BY created_at DESC LIMIT 200', req.user!.id);
  res.json({ tasks: rows.map(publicTask) });
});

tasksRouter.post('/', asyncRoute(async (req, res) => {
  const body = z.object({
    title: z.string().min(1).max(160),
    prompt: z.string().min(1).max(10000),
    scheduled_at: z.string().optional(),
    steps: z.array(z.object({ title: z.string(), instruction: z.string().optional() })).optional(),
  }).parse(req.body);
  const scheduled = body.scheduled_at && !Number.isNaN(Date.parse(body.scheduled_at)) ? new Date(body.scheduled_at).toISOString() : null;
  const steps = body.steps?.length
    ? body.steps.slice(0, 6).map((s) => ({ title: s.title, instruction: s.instruction || s.title, status: 'pending' }))
    : await planSteps(req.user!.id, body.prompt);
  const id = randomId('tsk_');
  run('INSERT INTO tasks(id,user_id,title,prompt,status,steps,scheduled_at,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)',
    id, req.user!.id, body.title.slice(0, 160), body.prompt.slice(0, 10000), scheduled ? 'scheduled' : 'pending', JSON.stringify(steps), scheduled, now(), now());
  res.status(201).json({ task: publicTask(getTask(id, req.user!.id)) });
}));

tasksRouter.patch('/:id', (req, res) => {
  const task = getTask(req.params.id, req.user!.id);
  const body = z.object({ title: z.string().min(1).optional(), prompt: z.string().min(1).optional(), status: z.enum(['pending', 'cancelled']).optional() }).parse(req.body);
  run('UPDATE tasks SET title = ?, prompt = ?, status = ?, updated_at = ? WHERE id = ?',
    body.title ?? task.title, body.prompt ?? task.prompt, body.status ?? task.status, now(), task.id);
  res.json({ task: publicTask(getTask(task.id, req.user!.id)) });
});

tasksRouter.post('/:id/run', (req, res) => {
  getTask(req.params.id, req.user!.id);
  const task = startTask(req.params.id);
  res.json({ task: publicTask(task!) });
});

tasksRouter.post('/:id/retry', (req, res) => {
  const task = getTask(req.params.id, req.user!.id);
  run('UPDATE tasks SET retries = ?, error = ?, status = ? WHERE id = ?', task.retries + 1, '', 'pending', task.id);
  const updated = startTask(task.id);
  res.json({ task: publicTask(updated!) });
});

tasksRouter.delete('/:id', (req, res) => {
  getTask(req.params.id, req.user!.id);
  run('DELETE FROM tasks WHERE id = ?', req.params.id);
  res.json({ ok: true });
});

tasksRouter.get('/events', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();
  res.write(`data: ${JSON.stringify({ type: 'connected' })}\n\n`);
  const unsubscribe = subscribeTasks((task) => {
    res.write(`data: ${JSON.stringify({ type: 'task', task })}\n\n`);
  });
  const keepalive = setInterval(() => res.write(': keepalive\n\n'), 20000);
  req.on('close', () => { clearInterval(keepalive); unsubscribe(); });
});

tasksRouter.get('/notifications/list', (req, res) => {
  res.json({ items: all('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 50', req.user!.id)
    .map((n: any) => ({ ...n, message: n.text, read: !!n.read, type: n.kind })) });
});

tasksRouter.post('/notifications/read', (req, res) => {
  run('UPDATE notifications SET read = 1 WHERE user_id = ?', req.user!.id);
  res.json({ ok: true });
});
