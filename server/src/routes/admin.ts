import fs from 'node:fs/promises';
import path from 'node:path';
import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { config, DATA_DIR } from '../config.js';
import { maskSecret, randomId, seal, unseal } from '../crypto.js';
import { all, audit, notify, now, one, parseJSON, run, setSetting, setting } from '../db.js';
import { ApiError, asyncRoute } from '../errors.js';
import { adminRequired, publicUser } from '../auth.js';
import { PLANS } from '../config.js';
import { chatProviders } from '../providers/chat.js';

export const adminRouter = Router();
adminRouter.use(adminRequired);

function overview() {
  const today = new Date().toISOString().slice(0, 10);
  const count = (sql: string, ...args: any[]) => Number(one<any>(sql, ...args)?.n || 0);
  return {
    users: count('SELECT COUNT(*) AS n FROM users'),
    active_users: count('SELECT COUNT(*) AS n FROM users WHERE last_seen >= ?', new Date(Date.now() - 7 * 86400000).toISOString()),
    premium_users: count('SELECT COUNT(*) AS n FROM users WHERE is_premium = 1'),
    pending_payments: count("SELECT COUNT(*) AS n FROM payments WHERE status = 'pending'"),
    revenue_pending_inr: count("SELECT COALESCE(SUM(amount_inr),0) AS n FROM payments WHERE status = 'pending'"),
    revenue_pending: count("SELECT COALESCE(SUM(amount_inr),0) AS n FROM payments WHERE status = 'pending'"),
    sessions: count('SELECT COUNT(*) AS n FROM sessions'),
    tasks: count('SELECT COUNT(*) AS n FROM tasks'),
    requests_today: count('SELECT COUNT(*) AS n FROM usage_logs WHERE created_at >= ?', `${today}T00:00:00.000Z`),
    errors_today: count("SELECT COUNT(*) AS n FROM usage_logs WHERE created_at >= ? AND status = 'failed'", `${today}T00:00:00.000Z`),
    health: { status: 'ok', database: 'sqlite', version: config.version, uptime_s: Math.floor(process.uptime()) },
  };
}

adminRouter.get('/overview', (_req, res) => res.json(overview()));

adminRouter.get('/users', (req, res) => {
  const users = all<any>('SELECT * FROM users ORDER BY created_at DESC LIMIT 500').map((u) => ({
    ...publicUser(u), enabled: !!u.enabled, last_seen: u.last_seen,
    sessions: Number(one<any>('SELECT COUNT(*) AS n FROM sessions WHERE user_id = ?', u.id)?.n || 0),
    tasks: Number(one<any>('SELECT COUNT(*) AS n FROM tasks WHERE user_id = ?', u.id)?.n || 0),
  }));
  res.json({ users });
});

adminRouter.patch('/users/:id', (req, res) => {
  const target = one<any>('SELECT * FROM users WHERE id = ?', req.params.id);
  if (!target) throw new ApiError(404, 'User not found.', 'not_found');
  const body = z.object({
    role: z.enum(['user', 'admin', 'owner']).optional(),
    is_premium: z.boolean().optional(),
    premium_until: z.string().optional(),
    enabled: z.boolean().optional(),
  }).parse(req.body);
  if (body.role === 'owner' && req.user!.role !== 'owner') throw new ApiError(403, 'Only the owner can assign owner role.', 'forbidden');
  run('UPDATE users SET role = ?, is_premium = ?, premium_until = ?, enabled = ? WHERE id = ?',
    body.role ?? target.role,
    body.is_premium === undefined ? target.is_premium : Number(body.is_premium),
    body.premium_until === undefined ? target.premium_until : body.premium_until,
    body.enabled === undefined ? target.enabled : Number(body.enabled),
    target.id);
  audit(req.user!.id, 'user_update', `${target.email}: ${JSON.stringify(body)}`);
  const fresh = one<any>('SELECT * FROM users WHERE id = ?', target.id);
  res.json({ user: { ...publicUser(fresh), enabled: !!fresh.enabled } });
});

adminRouter.get('/logs', (req, res) => {
  const type = String(req.query.type || 'usage');
  const table = type === 'error' ? 'usage_logs' : type === 'audit' ? 'audit_logs' : 'usage_logs';
  const where = type === 'error' ? "WHERE status = 'failed'" : '';
  res.json({ items: all(`SELECT * FROM ${table} ${where} ORDER BY created_at DESC LIMIT 300`) });
});

adminRouter.get('/settings', (_req, res) => {
  res.json({ settings: {
    upi_id: setting('upi_id', ''), upi_qr_url: setting('upi_qr_url', ''),
    support_handle: setting('support_handle', '@CHAT_VIP123'),
    feature_chat: setting('feature_chat', true), feature_coding: setting('feature_coding', true),
    feature_voice: setting('feature_voice', true), feature_media: setting('feature_media', true),
    feature_tasks: setting('feature_tasks', true),
    model_allowlist: setting('model_allowlist', []), maintenance_message: setting('maintenance_message', ''),
  }, plans: PLANS });
});

adminRouter.put('/settings', (req, res) => {
  const body = z.object({
    upi_id: z.string().max(120).optional(), support_handle: z.string().max(120).optional(),
    feature_chat: z.boolean().optional(), feature_coding: z.boolean().optional(), feature_voice: z.boolean().optional(),
    feature_media: z.boolean().optional(), feature_tasks: z.boolean().optional(),
    model_allowlist: z.array(z.string()).optional(), maintenance_message: z.string().max(500).optional(),
  }).parse(req.body);
  for (const [key, value] of Object.entries(body)) setSetting(key, value);
  audit(req.user!.id, 'settings_update', JSON.stringify(body));
  res.json({ ok: true });
});

const qrUpload = multer({ storage: multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, DATA_DIR),
  filename: (_req, file, cb) => cb(null, `upi-qr${path.extname(file.originalname).toLowerCase() === '.png' ? '.png' : '.jpg'}`),
}), limits: { fileSize: 3 * 1024 * 1024 } });

adminRouter.post('/settings/qr', qrUpload.single('qr'), (req, res) => {
  if (!req.file) throw new ApiError(400, 'Upload a QR image with field name "qr".', 'no_file');
  setSetting('upi_qr_url', '/api/admin/qr');
  audit(req.user!.id, 'qr_upload', req.file.filename);
  res.json({ ok: true, url: '/api/admin/qr' });
});

adminRouter.get('/qr', asyncRoute(async (_req, res) => {
  for (const ext of ['png', 'jpg']) {
    const file = path.join(DATA_DIR, `upi-qr.${ext}`);
    try { await fs.access(file); return res.sendFile(file); } catch { /* try next */ }
  }
  throw new ApiError(404, 'No QR code uploaded yet.', 'not_found');
}));

adminRouter.get('/providers', (_req, res) => {
  const rows = all<any>('SELECT * FROM provider_configs ORDER BY user_id IS NULL DESC, updated_at DESC LIMIT 100');
  res.json({ providers: chatProviders(null).map((p) => ({
    ...p,
    key_masked: maskSecret(unseal(rows.find((r) => r.provider === p.id && !r.user_id)?.api_key || '')),
  })), environment_secrets_present: {
    openrouter: !!config.openrouterKey, openai: !!config.openaiKey, gemini: !!config.geminiKey,
    anthropic: !!config.anthropicKey, elevenlabs: !!config.elevenLabsKey, replicate: !!config.replicateKey,
  } });
});

/** Bulk save from the admin UI (array of provider objects with masked keys). */
adminRouter.put('/providers', (req, res) => {
  const rows = z.array(z.object({
    id: z.string(), api_key: z.string().optional(), model: z.string().optional(),
    enabled: z.boolean().optional(), extra: z.record(z.any()).optional(),
  })).parse(req.body);
  for (const row of rows) {
    const existing = one<any>('SELECT * FROM provider_configs WHERE provider = ? AND user_id IS NULL LIMIT 1', row.id);
    const hasNewKey = row.api_key && !row.api_key.includes('••');
    run(`INSERT INTO provider_configs(id,user_id,provider,api_key,extra,model,enabled,updated_at)
         VALUES(?,NULL,?,?,?,?,?,?)`, randomId('pcf_'), row.id, seal(hasNewKey ? row.api_key : ''), JSON.stringify(row.extra || {}), row.model || '', row.enabled === false ? 0 : 1, now());
    run('UPDATE provider_configs SET api_key = ?, extra = ?, model = ?, enabled = ?, updated_at = ? WHERE provider = ? AND user_id IS NULL',
      hasNewKey ? seal(row.api_key) : existing?.api_key || '',
      row.extra ? JSON.stringify(row.extra) : existing?.extra || '{}',
      row.model ?? existing?.model ?? '',
      row.enabled === undefined ? (existing?.enabled ?? 1) : Number(row.enabled), now(), row.id);
  }
  audit(req.user!.id, 'providers_bulk_update', `${rows.length} providers`);
  res.json({ providers: chatProviders(null).map((p) => ({ ...p, key_masked: maskSecret(unseal(one<any>('SELECT api_key FROM provider_configs WHERE provider = ? AND user_id IS NULL', p.id)?.api_key || '')) })) });
});

adminRouter.put('/providers/:id', (req, res) => {
  const body = z.object({ api_key: z.string().optional(), model: z.string().optional(), enabled: z.boolean().optional(), extra: z.record(z.any()).optional() }).parse(req.body);
  const id = req.params.id;
  const existing = one<any>('SELECT * FROM provider_configs WHERE provider = ? AND user_id IS NULL LIMIT 1', id);
  run(`INSERT INTO provider_configs(id,user_id,provider,api_key,extra,model,enabled,updated_at)
       VALUES(?,NULL,?,?,?,?,?,?)`, randomId('pcf_'), id, seal(body.api_key || ''), JSON.stringify(body.extra || {}), body.model || '', body.enabled === false ? 0 : 1, now());
  run('UPDATE provider_configs SET api_key = ?, extra = ?, model = ?, enabled = ?, updated_at = ? WHERE provider = ? AND user_id IS NULL',
    body.api_key === undefined ? existing?.api_key || '' : seal(body.api_key),
    body.extra ? JSON.stringify(body.extra) : existing?.extra || '{}',
    body.model ?? existing?.model ?? '',
    body.enabled === undefined ? (existing?.enabled ?? 1) : Number(body.enabled), now(), id);
  audit(req.user!.id, 'provider_update', id);
  res.json({ ok: true });
});

function paymentView(p: any) {
  return { ...p, amount: p.amount_inr, plan_label: `${p.months} Month${p.months > 1 ? 's' : ''}`, user_email: p.email || '' };
}

adminRouter.get('/payments', (_req, res) => {
  const payments = all('SELECT p.*, u.email, u.name FROM payments p LEFT JOIN users u ON u.id = p.user_id ORDER BY p.created_at DESC LIMIT 300');
  res.json({ payments: payments.map(paymentView) });
});

function decidePayment(req: any, res: any, status: 'approved' | 'rejected') {
  const payment = one<any>('SELECT * FROM payments WHERE id = ?', req.params.id);
  if (!payment) throw new ApiError(404, 'Payment not found.', 'not_found');
  if (payment.status !== 'pending') throw new ApiError(400, 'This payment was already reviewed.', 'already_reviewed');
  const note = String(req.body?.note || '').slice(0, 500);
  run('UPDATE payments SET status = ?, reviewed_by = ?, review_note = ?, reviewed_at = ? WHERE id = ?', status, req.user!.id, note, now(), payment.id);
  if (status === 'approved') {
    const user = one<any>('SELECT * FROM users WHERE id = ?', payment.user_id);
    const base = user?.is_premium && user.premium_until && new Date(user.premium_until).getTime() > Date.now() ? new Date(user.premium_until).getTime() : Date.now();
    const until = new Date(base + payment.months * 30 * 86400000).toISOString();
    run('UPDATE users SET is_premium = 1, premium_until = ? WHERE id = ?', until, payment.user_id);
    notify(payment.user_id, `Premium activated: ${payment.months} month(s). Thank you!`, 'success');
  } else {
    notify(payment.user_id, `Payment rejected. Note: ${note || 'Please resubmit a valid UPI reference.'}`, 'error');
  }
  audit(req.user!.id, `payment_${status}`, payment.id);
  res.json({ payment: paymentView(one('SELECT * FROM payments WHERE id = ?', payment.id)) });
}

adminRouter.post('/payments/:id/approve', (req, res) => decidePayment(req, res, 'approved'));
adminRouter.post('/payments/:id/reject', (req, res) => decidePayment(req, res, 'rejected'));

adminRouter.get('/backup', asyncRoute(async (_req, res) => {
  const file = config.dbPath;
  const data = await fs.readFile(file);
  res.setHeader('Content-Type', 'application/octet-stream');
  res.setHeader('Content-Disposition', `attachment; filename="rehanvip-backup-${new Date().toISOString().slice(0, 10)}.db"`);
  res.send(data);
}));
