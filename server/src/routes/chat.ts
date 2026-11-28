import fs from 'node:fs/promises';
import path from 'node:path';
import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { UPLOAD_DIR } from '../config.js';
import { randomId } from '../crypto.js';
import { all, logUsage, now, one, parseJSON, run } from '../db.js';
import { ApiError, asyncRoute } from '../errors.js';
import { authRequired } from '../auth.js';
import { allModels } from '../providers/chat.js';
import { runAgent } from '../services/agent.js';
import { extractText, safeName } from '../services/files.js';

export const chatRouter = Router();
chatRouter.use(authRequired);

const chatBody = z.object({
  session_id: z.string().optional(),
  message: z.string().min(1).max(30000),
  model: z.string().optional(),
  provider: z.string().optional(),
  agent: z.boolean().default(true),
  files: z.array(z.string()).default([]),
});

function getSession(id: string, userId: string) {
  const session = one('SELECT * FROM sessions WHERE id = ? AND user_id = ?', id, userId);
  if (!session) throw new ApiError(404, 'Conversation not found.', 'not_found');
  return session;
}

function historyFor(sessionId: string, userId: string) {
  return all<{ role: any; content: string }>('SELECT role, content FROM messages WHERE session_id = ? AND user_id = ? ORDER BY created_at ASC LIMIT 60', sessionId, userId)
    .map((m) => ({ role: m.role, content: m.content }));
}

function attachmentsFor(ids: string[], userId: string) {
  return ids.map((id) => {
    const file = one<{ id: string; name: string; mime: string; path: string; extracted_text: string }>('SELECT * FROM files WHERE id = ? AND user_id = ?', id, userId);
    if (!file) throw new ApiError(400, `Attachment ${id} not found.`, 'not_found');
    return file;
  });
}

async function persistTurn(userId: string, sessionId: string, message: string, fileIds: string[], result: any) {
  const created = now();
  run('INSERT INTO messages(id,session_id,user_id,role,content,attachments,created_at) VALUES(?,?,?,?,?,?,?)',
    randomId('msg_'), sessionId, userId, 'user', message, JSON.stringify(fileIds), created);
  const assistantId = randomId('msg_');
  run('INSERT INTO messages(id,session_id,user_id,role,content,attachments,tool_steps,created_at) VALUES(?,?,?,?,?,?,?,?)',
    assistantId, sessionId, userId, 'assistant', result.text, '[]', JSON.stringify(result.steps || []), now());
  run('UPDATE sessions SET updated_at = ? WHERE id = ?', now(), sessionId);
  logUsage(userId, 'chat', message.slice(0, 200), result.provider, result.model, result.usage?.total_tokens || 0);
  return {
    message: { id: assistantId, role: 'assistant', content: result.text, tool_steps: result.steps || [], created_at: created },
    usage: result.usage,
    tool_steps: result.steps || [],
  };
}

chatRouter.get('/sessions', (req, res) => {
  res.json({ sessions: all('SELECT id,title,model,pinned,created_at,updated_at FROM sessions WHERE user_id = ? ORDER BY pinned DESC, updated_at DESC', req.user!.id) });
});

chatRouter.post('/sessions', (req, res) => {
  const body = z.object({ title: z.string().optional(), model: z.string().optional() }).parse(req.body || {});
  const id = randomId('ses_');
  run('INSERT INTO sessions(id,user_id,title,model,created_at,updated_at) VALUES(?,?,?,?,?,?)', id, req.user!.id, (body.title || 'New conversation').slice(0, 120), body.model || '', now(), now());
  res.status(201).json({ session: one('SELECT * FROM sessions WHERE id = ?', id) });
});

chatRouter.patch('/sessions/:id', (req, res) => {
  const session = getSession(req.params.id, req.user!.id);
  const body = z.object({ title: z.string().min(1).optional(), pinned: z.boolean().optional(), model: z.string().optional() }).parse(req.body);
  run('UPDATE sessions SET title = ?, pinned = ?, model = ? WHERE id = ?', body.title ?? session.title, body.pinned === undefined ? session.pinned : Number(body.pinned), body.model ?? session.model, session.id);
  res.json({ session: one('SELECT * FROM sessions WHERE id = ?', session.id) });
});

chatRouter.delete('/sessions/:id', (req, res) => {
  getSession(req.params.id, req.user!.id);
  run('DELETE FROM sessions WHERE id = ?', req.params.id);
  res.json({ ok: true });
});

chatRouter.get('/sessions/:id/messages', (req, res) => {
  getSession(req.params.id, req.user!.id);
  const messages = all('SELECT id,role,content,attachments,tool_steps,created_at FROM messages WHERE session_id = ? ORDER BY created_at ASC', req.params.id)
    .map((m: any) => ({ ...m, attachments: parseJSON(m.attachments, []), tool_steps: parseJSON(m.tool_steps, []) }));
  res.json({ messages });
});

chatRouter.post('/chat', asyncRoute(async (req, res) => {
  const body = chatBody.parse(req.body);
  let sessionId = body.session_id;
  if (!sessionId) {
    sessionId = randomId('ses_');
    run('INSERT INTO sessions(id,user_id,title,model,created_at,updated_at) VALUES(?,?,?,?,?,?)',
      sessionId, req.user!.id, body.message.slice(0, 60).replace(/\s+/g, ' ').trim(), body.model || '', now(), now());
  }
  const session = getSession(sessionId, req.user!.id);
  const attachments = attachmentsFor(body.files, req.user!.id);
  const result = await runAgent({
    userId: req.user!.id, provider: body.provider || undefined, model: body.model || session.model || undefined,
    history: historyFor(sessionId!, req.user!.id), message: body.message,
    attachments: attachments.map((f) => ({ name: f.name, mime: f.mime, extracted_text: f.extracted_text, path: f.path })),
    agent: body.agent,
  });
  res.json(await persistTurn(req.user!.id, sessionId!, body.message, body.files, result));
}));

chatRouter.post('/chat/stream', asyncRoute(async (req, res) => {
  const body = chatBody.parse(req.body);
  let sessionId = body.session_id;
  if (!sessionId) {
    sessionId = randomId('ses_');
    run('INSERT INTO sessions(id,user_id,title,model,created_at,updated_at) VALUES(?,?,?,?,?,?)',
      sessionId, req.user!.id, body.message.slice(0, 60).replace(/\s+/g, ' ').trim(), body.model || '', now(), now());
  }
  getSession(sessionId, req.user!.id);
  const attachments = attachmentsFor(body.files, req.user!.id);
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();
  const send = (event: any) => res.write(`data: ${JSON.stringify(event)}\n\n`);
  try {
    const result = await runAgent({
      userId: req.user!.id, provider: body.provider || undefined, model: body.model || undefined,
      history: historyFor(sessionId!, req.user!.id), message: body.message,
      attachments: attachments.map((f) => ({ name: f.name, mime: f.mime, extracted_text: f.extracted_text, path: f.path })),
      agent: body.agent,
      onStep: (step) => send({ type: 'step', step }),
      onDelta: (text) => send({ type: 'delta', text }),
    });
    const saved = await persistTurn(req.user!.id, sessionId!, body.message, body.files, result);
    send({ type: 'done', message: saved.message, usage: saved.usage, tool_steps: saved.tool_steps, session_id: sessionId });
  } catch (err: any) {
    send({ type: 'error', message: String(err?.message || err).slice(0, 800), code: err?.code || 'error' });
  }
  res.end();
}));

chatRouter.post('/chat/:messageId/remember', asyncRoute((req, res) => {
  const message = one<{ id: string; content: string; user_id: string }>('SELECT * FROM messages WHERE id = ? AND user_id = ?', req.params.messageId, req.user!.id);
  if (!message) throw new ApiError(404, 'Message not found.', 'not_found');
  const id = randomId('mem_');
  run('INSERT INTO memories(id,user_id,content,category,source,approved,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)',
    id, req.user!.id, message.content.slice(0, 4000), 'conversation', 'chat', 1, now(), now());
  run('UPDATE users SET memory_enabled = 1 WHERE id = ?', req.user!.id);
  res.status(201).json({ memory: one('SELECT * FROM memories WHERE id = ?', id) });
}));

const upload = multer({ storage: multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOAD_DIR),
  filename: (_req, file, cb) => cb(null, `${randomId('file_')}_${safeName(file.originalname)}`),
}), limits: { fileSize: 20 * 1024 * 1024, files: 5 } });

chatRouter.post('/files', upload.single('file'), asyncRoute(async (req, res) => {
  if (!req.file) throw new ApiError(400, 'No file uploaded. Use field name "file".', 'no_file');
  const extracted = await extractText(req.file.path, req.file.mimetype);
  const id = randomId('fil_');
  run('INSERT INTO files(id,user_id,name,mime,size,path,extracted_text,created_at) VALUES(?,?,?,?,?,?,?,?)',
    id, req.user!.id, safeName(req.file.originalname), req.file.mimetype, req.file.size, req.file.path, extracted.text, now());
  logUsage(req.user!.id, 'file_upload', req.file.originalname);
  res.status(201).json({ file: { id, name: safeName(req.file.originalname), mime: req.file.mimetype, size: req.file.size, extracted_text: extracted.text.slice(0, 40000), kind: extracted.kind } });
}));

chatRouter.get('/files/:id', (req, res) => {
  const file = one<{ path: string; mime: string; name: string }>('SELECT * FROM files WHERE id = ? AND user_id = ?', req.params.id, req.user!.id);
  if (!file) throw new ApiError(404, 'File not found.', 'not_found');
  res.setHeader('Content-Type', file.mime || 'application/octet-stream');
  res.setHeader('Content-Disposition', `inline; filename="${file.name.replace(/"/g, '')}"`);
  res.sendFile(path.resolve(file.path));
});

chatRouter.get('/models', (req, res) => res.json(allModels(req.user!.id)));
