import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(here, '../..');
export const SERVER_DIR = path.resolve(ROOT, 'server');
export const DATA_DIR = process.env.DATA_DIR || path.join(SERVER_DIR, 'data');
export const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
export const MEDIA_DIR = path.join(DATA_DIR, 'media');
export const VOICE_DIR = path.join(DATA_DIR, 'voice');
export const WORKSPACE_DIR = path.join(DATA_DIR, 'workspace');
export const FRONTEND_DIR = path.join(ROOT, 'frontend', 'dist');

for (const dir of [DATA_DIR, UPLOAD_DIR, MEDIA_DIR, VOICE_DIR, WORKSPACE_DIR]) {
  fs.mkdirSync(dir, { recursive: true });
}

/** Tiny .env loader — no dependency, no secrets ever exposed to the browser. */
function loadEnv(file: string) {
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const clean = line.trim();
    if (!clean || clean.startsWith('#')) continue;
    const eq = clean.indexOf('=');
    if (eq < 0) continue;
    const key = clean.slice(0, eq).trim();
    let value = clean.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) process.env[key] = value;
  }
}
loadEnv(path.join(ROOT, '.env'));

const num = (key: string, fallback: number) => {
  const v = Number(process.env[key]);
  return Number.isFinite(v) && v > 0 ? v : fallback;
};
const bool = (key: string, fallback = false) => {
  const v = process.env[key];
  return v === undefined ? fallback : ['1', 'true', 'yes', 'on'].includes(v.toLowerCase());
};

export const config = {
  name: 'REHANVIP AI',
  tagline: 'YOUR PERSONAL ALL-IN-ONE AI AGENT',
  owner: 'REHAN',
  version: '1.0.0',
  port: num('PORT', 8000),
  host: process.env.HOST || '0.0.0.0',
  secret: process.env.SECRET_KEY || 'rehanvip-local-dev-secret-change-me',
  dbPath: process.env.DB_PATH || path.join(DATA_DIR, 'rehanvip.db'),
  adminEmail: (process.env.ADMIN_EMAIL || '').toLowerCase(),
  adminPassword: process.env.ADMIN_PASSWORD || '',
  allowedOrigins: (process.env.ALLOWED_ORIGINS || '*').split(',').map((s) => s.trim()).filter(Boolean),
  // AI providers
  openaiKey: process.env.OPENAI_API_KEY || '',
  openaiBase: process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1',
  openrouterKey: process.env.OPENROUTER_API_KEY || '',
  openrouterBase: process.env.OPENROUTER_BASE_URL || 'https://openrouter.ai/api/v1',
  geminiKey: process.env.GEMINI_API_KEY || '',
  anthropicKey: process.env.ANTHROPIC_API_KEY || '',
  defaultModel: process.env.DEFAULT_MODEL || 'openai/gpt-4o-mini',
  // voice
  elevenLabsKey: process.env.ELEVENLABS_API_KEY || '',
  elevenLabsVoice: process.env.ELEVENLABS_VOICE_ID || '21m00Tcm4TlvDq8ikWAM',
  deepgramKey: process.env.DEEPGRAM_API_KEY || '',
  // media
  replicateKey: process.env.REPLICATE_API_TOKEN || '',
  falKey: process.env.FAL_KEY || '',
  hfToken: process.env.HF_TOKEN || '',
  // search & integrations
  braveKey: process.env.BRAVE_SEARCH_API_KEY || '',
  serperKey: process.env.SERPER_API_KEY || '',
  youtubeKey: process.env.YOUTUBE_API_KEY || '',
  googleClientId: process.env.GOOGLE_CLIENT_ID || '',
  googleClientSecret: process.env.GOOGLE_CLIENT_SECRET || '',
  googleRedirectUri: process.env.GOOGLE_REDIRECT_URI || 'http://localhost:8000/api/tools/google/oauth/callback',
  smtpHost: process.env.SMTP_HOST || '',
  smtpPort: num('SMTP_PORT', 587),
  smtpUser: process.env.SMTP_USER || '',
  smtpPass: process.env.SMTP_PASS || '',
  // limits
  maxAgentIters: num('MAX_AGENT_ITERS', 8),
  maxTokens: num('MAX_TOKENS', 2048),
  requestTimeoutMs: num('REQUEST_TIMEOUT_MS', 90000),
  rateLimitPerMin: num('RATE_LIMIT_PER_MIN', 60),
  allowRegistration: bool('ALLOW_REGISTRATION', true),
  devAutoAdmin: bool('DEV_AUTO_ADMIN', false),
};

export const PLANS = [
  { id: '1m', months: 1, price_inr: 99, label: '1 Month' },
  { id: '3m', months: 3, price_inr: 299, label: '3 Months' },
  { id: '6m', months: 6, price_inr: 499, label: '6 Months' },
  { id: '12m', months: 12, price_inr: 999, label: '12 Months' },
];
