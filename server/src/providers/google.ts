import { config } from '../config.js';
import { randomId, seal, signToken, unseal, verifyToken } from '../crypto.js';
import { now, one, run } from '../db.js';
import { ConfigurationRequired, UpstreamError } from '../errors.js';
import { fetchWithTimeout, readError } from './base.js';

const SCOPES: Record<string, string> = {
  google: 'openid email profile',
  gmail: 'https://www.googleapis.com/auth/gmail.readonly https://www.googleapis.com/auth/gmail.send',
  calendar: 'https://www.googleapis.com/auth/calendar.readonly https://www.googleapis.com/auth/calendar.events',
  youtube: 'https://www.googleapis.com/auth/youtube.readonly',
};

export function googleConfigured() {
  return !!(config.googleClientId && config.googleClientSecret);
}

export function oauthUrl(userId: string, provider: string): string {
  if (!googleConfigured()) throw new ConfigurationRequired('Google OAuth (GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET)');
  const scope = SCOPES[provider];
  if (!scope) throw new Error(`Unsupported OAuth provider: ${provider}`);
  const state = signToken({ sub: userId, provider }, 600);
  const params = new URLSearchParams({
    client_id: config.googleClientId,
    redirect_uri: config.googleRedirectUri,
    response_type: 'code',
    scope,
    access_type: 'offline',
    prompt: 'consent',
    state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params}`;
}

export function verifyState(state: string) {
  return verifyToken(state);
}

export async function exchangeCode(code: string) {
  const res = await fetchWithTimeout('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code, client_id: config.googleClientId, client_secret: config.googleClientSecret,
      redirect_uri: config.googleRedirectUri, grant_type: 'authorization_code',
    }),
  }, 30000);
  if (!res.ok) throw new UpstreamError('Google OAuth', await readError(res, 'Google OAuth'));
  return res.json() as Promise<{ access_token: string; refresh_token?: string; expires_in?: number; scope?: string; id_token?: string }>;
}

export function saveOAuth(userId: string, provider: string, tokens: { access_token: string; refresh_token?: string; expires_in?: number; scope?: string }) {
  run(`INSERT INTO oauth_accounts(id,user_id,provider,access_token,refresh_token,expires_at,scope,created_at)
       VALUES(?,?,?,?,?,?,?,?)
       ON CONFLICT(user_id,provider) DO UPDATE SET access_token=excluded.access_token,
       refresh_token=COALESCE(excluded.refresh_token, oauth_accounts.refresh_token),
       expires_at=excluded.expires_at, scope=excluded.scope`,
    randomId('oauth_'), userId, provider, seal(tokens.access_token), seal(tokens.refresh_token || ''),
    tokens.expires_in ? new Date(Date.now() + tokens.expires_in * 1000).toISOString() : null,
    tokens.scope || '', now());
}

export function accessToken(userId: string, provider: string): string {
  const row = one<{ access_token: string }>('SELECT access_token FROM oauth_accounts WHERE user_id = ? AND provider = ?', userId, provider);
  return row ? unseal(row.access_token) : '';
}

export async function oauthTest(userId: string, provider: string): Promise<{ ok: boolean; detail: string }> {
  const token = accessToken(userId, provider);
  if (!token) return { ok: false, detail: 'Not authorized' };
  const urls: Record<string, string> = {
    gmail: 'https://gmail.googleapis.com/gmail/v1/users/me/profile',
    calendar: 'https://www.googleapis.com/calendar/v3/calendars/primary',
    google: 'https://www.googleapis.com/oauth2/v3/userinfo',
    youtube: 'https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true',
  };
  const url = urls[provider];
  if (!url) return { ok: false, detail: 'Unsupported provider' };
  try {
    const res = await fetchWithTimeout(url, { headers: { Authorization: `Bearer ${token}` } }, 20000);
    if (!res.ok) return { ok: false, detail: await readError(res, provider) };
    return { ok: true, detail: 'Authorized and verified' };
  } catch (err: any) {
    return { ok: false, detail: String(err?.message || err) };
  }
}

/** Google One Tap / token verification (server-side, real token info call). */
export async function verifyGoogleCredential(credential: string) {
  const res = await fetchWithTimeout(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(credential)}`, {}, 20000);
  if (!res.ok) throw new UpstreamError('Google Sign-In', await readError(res, 'Google Sign-In'));
  const data: any = await res.json();
  if (!config.googleClientId || data.aud !== config.googleClientId) throw new UpstreamError('Google Sign-In', 'Token audience mismatch');
  if (!data.email || data.email_verified !== 'true') throw new UpstreamError('Google Sign-In', 'Email not verified');
  return { email: data.email.toLowerCase(), name: data.name || data.email.split('@')[0], sub: data.sub };
}
