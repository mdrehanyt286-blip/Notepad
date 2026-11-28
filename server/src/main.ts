import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import { config, FRONTEND_DIR } from './config.js';
import { all, one } from './db.js';
import { errorHandler } from './errors.js';
import { attachUser, authRequired } from './auth.js';
import { authRouter } from './routes/auth.js';
import { chatRouter } from './routes/chat.js';
import { codeRouter } from './routes/code.js';
import { voiceRouter } from './routes/voice.js';
import { mediaRouter } from './routes/media.js';
import { tasksRouter } from './routes/tasks.js';
import { toolsRouter, usageRouter } from './routes/tools.js';
import { memoryRouter } from './routes/memory.js';
import { adminRouter } from './routes/admin.js';
import { billingRouter } from './routes/billing.js';
import { startDueTasks } from './services/tasks.js';

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', true);

const origins = config.allowedOrigins.includes('*') ? true : config.allowedOrigins;
app.use(cors({ origin: origins, credentials: true }));
app.use(express.json({ limit: '12mb' }));
app.use(express.urlencoded({ extended: true, limit: '12mb' }));
app.use(cookieParser());
app.use(attachUser);

app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok', name: config.name, tagline: config.tagline, owner: config.owner, version: config.version,
    database: 'sqlite', uptime_s: Math.floor(process.uptime()),
    features: ['chat', 'coding', 'voice', 'media', 'tasks', 'tools', 'memory', 'premium', 'admin'],
  });
});

app.use('/api/auth', authRouter);
app.use('/api', chatRouter);
app.use('/api', codeRouter);
app.use('/api/voice', voiceRouter);
app.use('/api/media', mediaRouter);
app.use('/api/tasks', tasksRouter);
app.use('/api/tools', toolsRouter);
app.use('/api/usage', usageRouter);
app.use('/api/memory', memoryRouter);
app.use('/api/admin', adminRouter);
app.use('/api', billingRouter);
app.use('/api/premium', billingRouter);

const notifications = express.Router();
notifications.use(authRequired);
notifications.get('/', (req, res) => res.json({
  items: all('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 50', req.user!.id)
    .map((n: any) => ({ ...n, message: n.text, read: !!n.read, type: n.kind })),
}));
notifications.post('/read', (req, res) => {
  one('UPDATE notifications SET read = 1 WHERE user_id = ?', req.user!.id);
  res.json({ ok: true });
});
app.use('/api/notifications', notifications);

app.use('/api', (_req, res) => res.status(404).json({ error: 'API route not found.', code: 'not_found' }));

if (fs.existsSync(FRONTEND_DIR)) {
  app.use(express.static(FRONTEND_DIR, { index: false, maxAge: '1h' }));
  app.get('*', (_req, res) => res.sendFile(path.join(FRONTEND_DIR, 'index.html')));
} else {
  app.get('/', (_req, res) => res.status(200).send(`
    <!doctype html><html><head><meta charset="utf-8"><title>${config.name}</title></head>
    <body style="background:#050914;color:#e8ecff;font-family:system-ui;padding:48px">
      <h1 style="color:#d4af37">${config.name}</h1><p>${config.tagline}</p>
      <p>API is running. Build the frontend with <code>pnpm --dir frontend build</code> to serve the full UI here.</p>
    </body></html>`));
}

app.use(errorHandler);

process.on('unhandledRejection', (reason) => console.error('[rehanvip:unhandled]', reason));
process.on('uncaughtException', (err) => console.error('[rehanvip:uncaught]', err));

startDueTasks();
setInterval(() => { try { startDueTasks(); } catch { /* ignore */ } }, 60000).unref();

app.listen(config.port, config.host, () => {
  console.log(`[rehanvip] ${config.name} ${config.version} listening on http://${config.host}:${config.port}`);
  console.log(`[rehanvip] ${config.tagline}`);
});
