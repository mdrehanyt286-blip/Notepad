import path from 'node:path';
import { Router } from 'express';
import archiver from 'archiver';
import { z } from 'zod';
import { randomId } from '../crypto.js';
import { all, logUsage, now, one, parseJSON, run } from '../db.js';
import { ApiError, asyncRoute } from '../errors.js';
import { authRequired } from '../auth.js';
import { defaultProviderFor, getChatAdapter } from '../providers/chat.js';
import { textOf } from '../providers/base.js';

export const codeRouter = Router();
codeRouter.use(authRequired);

const MIME: Record<string, string> = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.txt': 'text/plain', '.md': 'text/markdown' };
const MAX_FILES = 80;

function getProject(id: string, userId: string) {
  const project = one<{ id: string; user_id: string; name: string; files: string }>('SELECT * FROM projects WHERE id = ? AND user_id = ?', id, userId);
  if (!project) throw new ApiError(404, 'Project not found.', 'not_found');
  return { ...project, filesMap: parseJSON<Record<string, string>>(project.files, {}) };
}

function safePath(p: string) {
  const clean = path.posix.normalize(String(p || '').replace(/\\/g, '/')).replace(/^(\.\.\/)+/, '').replace(/^\/+/, '');
  if (!clean || clean.includes('..') || clean.length > 200) throw new ApiError(400, 'Invalid file path.', 'invalid_path');
  return clean;
}

function publicProject(p: any) {
  return { id: p.id, name: p.name, files: p.filesMap, created_at: p.created_at, updated_at: p.updated_at };
}

codeRouter.get('/projects', (req, res) => {
  const projects = all('SELECT id,name,created_at,updated_at FROM projects WHERE user_id = ? ORDER BY updated_at DESC', req.user!.id)
    .map((p: any) => ({ ...p, files: Object.keys(parseJSON(one('SELECT files FROM projects WHERE id = ?', p.id)?.files || '{}', {})) }));
  res.json({ projects });
});

codeRouter.post('/projects', (req, res) => {
  const body = z.object({ name: z.string().min(1).max(80), files: z.record(z.string()).optional() }).parse(req.body || {});
  const id = randomId('prj_');
  const files: Record<string, string> = {};
  for (const [key, value] of Object.entries(body.files || {}).slice(0, MAX_FILES)) files[safePath(key)] = String(value).slice(0, 300000);
  run('INSERT INTO projects(id,user_id,name,files,created_at,updated_at) VALUES(?,?,?,?,?,?)', id, req.user!.id, body.name.slice(0, 80), JSON.stringify(files), now(), now());
  res.status(201).json({ project: publicProject(getProject(id, req.user!.id)) });
});

codeRouter.get('/projects/:id', (req, res) => res.json({ project: publicProject(getProject(req.params.id, req.user!.id)) }));

codeRouter.put('/projects/:id/files', (req, res) => {
  const project = getProject(req.params.id, req.user!.id);
  const body = z.object({ path: z.string().min(1), content: z.string() }).parse(req.body);
  const file = safePath(body.path);
  project.filesMap[file] = body.content.slice(0, 300000);
  if (Object.keys(project.filesMap).length > MAX_FILES) throw new ApiError(400, 'Project file limit reached.', 'limit');
  run('UPDATE projects SET files = ?, updated_at = ? WHERE id = ?', JSON.stringify(project.filesMap), now(), project.id);
  res.json({ ok: true, path: file });
});

codeRouter.delete('/projects/:id/files', (req, res) => {
  const project = getProject(req.params.id, req.user!.id);
  const body = z.object({ path: z.string().min(1) }).parse(req.body);
  delete project.filesMap[safePath(body.path)];
  run('UPDATE projects SET files = ?, updated_at = ? WHERE id = ?', JSON.stringify(project.filesMap), now(), project.id);
  res.json({ ok: true });
});

function manifestPrompt(prompt: string, existing: Record<string, string>) {
  return `You are a senior software engineer. Build a complete working project from this request: ${prompt}
${Object.keys(existing).length ? `Existing files: ${Object.keys(existing).join(', ')}` : ''}
Return ONLY valid JSON in this exact shape:
{"files":{"index.html":"<full file content>","style.css":"..."},"explanation":"short summary","run":"how to run/preview"}
Rules: include all files needed to run independently in a browser or via the stated runtime. No placeholders, no ellipses, no markdown fences. Use relative paths only. Maximum 12 files.`;
}

function parseManifest(text: string) {
  const cleaned = text.replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
  const parsed = JSON.parse(cleaned.slice(cleaned.indexOf('{'), cleaned.lastIndexOf('}') + 1));
  if (!parsed.files || typeof parsed.files !== 'object') throw new Error('Model did not return a files manifest.');
  return parsed;
}

codeRouter.post('/projects/:id/generate', asyncRoute(async (req, res) => {
  const project = getProject(req.params.id, req.user!.id);
  const body = z.object({ prompt: z.string().min(3).max(12000), model: z.string().optional(), provider: z.string().optional() }).parse(req.body);
  const adapter = getChatAdapter(body.provider, req.user!.id, body.model);
  const response = await adapter.chat([
    { role: 'system', content: 'You output ONLY valid JSON. You never wrap JSON in markdown fences.' },
    { role: 'user', content: manifestPrompt(body.prompt, project.filesMap) },
  ], { maxTokens: 8000, temperature: 0.2 });
  const parsed = parseManifest(textOf(response.text));
  const files: Record<string, string> = {};
  for (const [key, value] of Object.entries(parsed.files).slice(0, MAX_FILES)) files[safePath(key)] = String(value).slice(0, 300000);
  run('UPDATE projects SET files = ?, updated_at = ? WHERE id = ?', JSON.stringify(files), now(), project.id);
  logUsage(req.user!.id, 'code_generate', body.prompt.slice(0, 200), response.provider, response.model);
  res.json({ project: publicProject(getProject(project.id, req.user!.id)), files, explanation: String(parsed.explanation || '').slice(0, 4000), run: String(parsed.run || '').slice(0, 1000) });
}));

codeRouter.post('/projects/:id/explain', asyncRoute(async (req, res) => {
  const project = getProject(req.params.id, req.user!.id);
  const body = z.object({ path: z.string().optional(), prompt: z.string().optional() }).parse(req.body || {});
  const file = body.path ? safePath(body.path) : Object.keys(project.filesMap)[0];
  if (!file || !project.filesMap[file]) throw new ApiError(400, 'Choose a file to explain.', 'no_file');
  const adapter = getChatAdapter(undefined, req.user!.id);
  const result = await adapter.chat([
    { role: 'system', content: 'Explain code clearly with headings, key functions, data flow and caveats. Use Markdown.' },
    { role: 'user', content: `${body.prompt || 'Explain this code'}\n\n--- ${file} ---\n${project.filesMap[file].slice(0, 30000)}` },
  ], { maxTokens: 3000 });
  logUsage(req.user!.id, 'code_explain', file, result.provider, result.model);
  res.json({ explanation: textOf(result.text) });
}));

codeRouter.post('/projects/:id/debug', asyncRoute(async (req, res) => {
  const project = getProject(req.params.id, req.user!.id);
  const body = z.object({ error: z.string().min(1), path: z.string().optional() }).parse(req.body);
  const file = body.path ? safePath(body.path) : Object.keys(project.filesMap)[0];
  const adapter = getChatAdapter(undefined, req.user!.id);
  const result = await adapter.chat([
    { role: 'system', content: 'You are a debugging expert. Diagnose the error using the provided code. Return JSON only: {"explanation":"root cause","fix":"corrected full file content or patch"}.' },
    { role: 'user', content: `ERROR:\n${body.error.slice(0, 6000)}\n\n--- ${file || 'project'} ---\n${(project.filesMap[file] || Object.values(project.filesMap).join('\n')).slice(0, 30000)}` },
  ], { maxTokens: 5000 });
  let explanation = textOf(result.text), fix = '';
  try {
    const cleaned = result.text.replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
    const parsed = JSON.parse(cleaned.slice(cleaned.indexOf('{'), cleaned.lastIndexOf('}') + 1));
    explanation = String(parsed.explanation || explanation); fix = String(parsed.fix || '');
  } catch { /* plain text answer is still useful */ }
  logUsage(req.user!.id, 'code_debug', body.error.slice(0, 200), result.provider, result.model);
  res.json({ explanation, fix });
}));

codeRouter.post('/projects/:id/refactor', asyncRoute(async (req, res) => {
  const project = getProject(req.params.id, req.user!.id);
  const body = z.object({ path: z.string().min(1), instruction: z.string().min(1) }).parse(req.body);
  const file = safePath(body.path);
  if (!project.filesMap[file]) throw new ApiError(404, 'File not found in project.', 'not_found');
  const adapter = getChatAdapter(undefined, req.user!.id);
  const result = await adapter.chat([
    { role: 'system', content: 'Return ONLY the complete refactored file content. No prose, no markdown fences, no truncation.' },
    { role: 'user', content: `Instruction: ${body.instruction}\n\n--- ${file} ---\n${project.filesMap[file].slice(0, 30000)}` },
  ], { maxTokens: 6000 });
  let content = textOf(result.text).replace(/^```[a-z]*\n/i, '').replace(/\n```$/, '');
  project.filesMap[file] = content.slice(0, 300000);
  run('UPDATE projects SET files = ?, updated_at = ? WHERE id = ?', JSON.stringify(project.filesMap), now(), project.id);
  logUsage(req.user!.id, 'code_refactor', file, result.provider, result.model);
  res.json({ content, path: file });
}));

codeRouter.get('/projects/:id/preview/*', (req, res) => {
  const project = getProject(req.params.id, req.user!.id);
  const file = safePath(String((req.params as any)[0] || 'index.html'));
  const content = project.filesMap[file];
  if (content === undefined) throw new ApiError(404, 'File not found in project.', 'not_found');
  res.setHeader('Content-Type', MIME[path.extname(file).toLowerCase()] || 'text/plain; charset=utf-8');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Security-Policy', "sandbox allow-scripts");
  res.send(content);
});

codeRouter.get('/projects/:id/zip', (req, res) => {
  const project = getProject(req.params.id, req.user!.id);
  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', `attachment; filename="${project.name.replace(/[^a-zA-Z0-9_-]/g, '_')}.zip"`);
  const archive = archiver('zip', { zlib: { level: 9 } });
  archive.on('error', (err) => res.status(500).end(String(err)));
  archive.pipe(res);
  for (const [file, content] of Object.entries(project.filesMap)) archive.append(content, { name: file });
  void archive.finalize();
});
