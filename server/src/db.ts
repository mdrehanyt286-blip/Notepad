import { DatabaseSync } from 'node:sqlite';
import { config } from './config.js';
import { hashPassword } from './crypto.js';

export const db = new DatabaseSync(config.dbPath);
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  password_hash TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL DEFAULT 'user',
  avatar TEXT NOT NULL DEFAULT '',
  enabled INTEGER NOT NULL DEFAULT 1,
  is_premium INTEGER NOT NULL DEFAULT 0,
  premium_until TEXT,
  memory_enabled INTEGER NOT NULL DEFAULT 0,
  preferences TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  last_seen TEXT
);
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  model TEXT NOT NULL DEFAULT '',
  pinned INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL,
  content TEXT NOT NULL,
  attachments TEXT NOT NULL DEFAULT '[]',
  tool_steps TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_messages_session ON messages(session_id);
CREATE TABLE IF NOT EXISTS files (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  session_id TEXT,
  name TEXT NOT NULL,
  mime TEXT NOT NULL,
  size INTEGER NOT NULL,
  path TEXT NOT NULL,
  extracted_text TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS memories (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  content TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'preference',
  source TEXT NOT NULL DEFAULT 'user',
  approved INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_memories_user ON memories(user_id);
CREATE TABLE IF NOT EXISTS tasks (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  prompt TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  steps TEXT NOT NULL DEFAULT '[]',
  current_step INTEGER NOT NULL DEFAULT 0,
  result TEXT NOT NULL DEFAULT '',
  error TEXT NOT NULL DEFAULT '',
  retries INTEGER NOT NULL DEFAULT 0,
  scheduled_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  completed_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_tasks_user ON tasks(user_id);
CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  files TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS media (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  provider TEXT NOT NULL,
  model TEXT NOT NULL,
  prompt TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  path TEXT NOT NULL DEFAULT '',
  url TEXT NOT NULL DEFAULT '',
  error TEXT NOT NULL DEFAULT '',
  meta TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_media_user ON media(user_id);
CREATE TABLE IF NOT EXISTS provider_configs (
  id TEXT PRIMARY KEY,
  user_id TEXT,
  provider TEXT NOT NULL,
  api_key TEXT NOT NULL DEFAULT '',
  extra TEXT NOT NULL DEFAULT '{}',
  model TEXT NOT NULL DEFAULT '',
  default_model INTEGER NOT NULL DEFAULT 0,
  enabled INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_provider_scope ON provider_configs(provider, user_id);
CREATE TABLE IF NOT EXISTS oauth_accounts (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider TEXT NOT NULL,
  access_token TEXT NOT NULL DEFAULT '',
  refresh_token TEXT NOT NULL DEFAULT '',
  expires_at TEXT,
  scope TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  UNIQUE(user_id, provider)
);
CREATE TABLE IF NOT EXISTS payments (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  plan_id TEXT NOT NULL,
  months INTEGER NOT NULL,
  amount_inr INTEGER NOT NULL,
  upi_ref TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  reviewed_by TEXT,
  review_note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  reviewed_at TEXT
);
CREATE TABLE IF NOT EXISTS usage_logs (
  id TEXT PRIMARY KEY,
  user_id TEXT,
  action TEXT NOT NULL,
  provider TEXT NOT NULL DEFAULT '',
  model TEXT NOT NULL DEFAULT '',
  tokens INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'ok',
  detail TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_usage_user ON usage_logs(user_id);
CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  text TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'info',
  read INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  actor_id TEXT,
  action TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);
`);

export const now = () => new Date().toISOString();

function args(values: any[]) {
  return values.map((v) => (v === undefined ? null : typeof v === 'object' && v !== null ? JSON.stringify(v) : v)) as any[];
}

export function all<T = any>(sql: string, ...values: any[]): T[] {
  return db.prepare(sql).all(...args(values)) as T[];
}
export function one<T = any>(sql: string, ...values: any[]): T | null {
  return (db.prepare(sql).get(...args(values)) as T | undefined) ?? null;
}
export function run(sql: string, ...values: any[]) {
  return db.prepare(sql).run(...args(values));
}

export function parseJSON<T = any>(value: any, fallback: T): T {
  if (value === null || value === undefined || value === '') return fallback;
  if (typeof value !== 'string') return value as T;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

export function setting(key: string, fallback: any = null): any {
  const row = one<{ value: string }>('SELECT value FROM settings WHERE key = ?', key);
  if (!row) return fallback;
  return parseJSON(row.value, fallback);
}

export function setSetting(key: string, value: any) {
  run('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', key, JSON.stringify(value));
}

const defaults: Record<string, any> = {
  upi_id: 'rehanvip@upi',
  upi_qr_url: '',
  support_handle: '@CHAT_VIP123',
  feature_chat: true,
  feature_coding: true,
  feature_voice: true,
  feature_media: true,
  feature_tasks: true,
  model_allowlist: [],
  maintenance_message: '',
};
for (const [key, value] of Object.entries(defaults)) {
  run('INSERT OR IGNORE INTO settings(key,value) VALUES(?,?)', key, JSON.stringify(value));
}

if (config.adminEmail) {
  const existing = one('SELECT id FROM users WHERE email = ?', config.adminEmail);
  if (!existing) {
    run(`INSERT INTO users(id,email,name,password_hash,role,created_at) VALUES(?,?,?,?,?,?)`,
      `usr_admin_${Date.now().toString(36)}`, config.adminEmail, 'REHAN', hashPassword(config.adminPassword || 'change-me-admin'), 'owner', now());
    console.log(`[rehanvip] Owner account created for ${config.adminEmail}`);
  } else {
    run('UPDATE users SET role = ? WHERE email = ?', 'owner', config.adminEmail);
  }
}

export function logUsage(userId: string | null, action: string, detail = '', provider = '', model = '', tokens = 0, status = 'ok') {
  run('INSERT INTO usage_logs(id,user_id,action,provider,model,tokens,status,detail,created_at) VALUES(?,?,?,?,?,?,?,?,?)',
    `log_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`, userId, action, provider, model, tokens, status, detail.slice(0, 1000), now());
}

export function notify(userId: string, text: string, kind = 'info') {
  run('INSERT INTO notifications(id,user_id,text,kind,created_at) VALUES(?,?,?,?,?)',
    `ntf_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`, userId, text, kind, now());
}

export function audit(actorId: string | null, action: string, detail = '') {
  run('INSERT INTO audit_logs(id,actor_id,action,detail,created_at) VALUES(?,?,?,?,?)',
    `aud_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`, actorId, action, detail.slice(0, 1000), now());
}
