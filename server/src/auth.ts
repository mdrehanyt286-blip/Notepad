import type { NextFunction, Request, Response } from 'express';
import { config } from './config.js';
import { all, one, run, now } from './db.js';
import { ApiError } from './errors.js';
import { randomId, verifyToken } from './crypto.js';

export type UserRow = {
  id: string;
  email: string;
  name: string;
  password_hash: string;
  role: string;
  avatar: string;
  enabled: number;
  is_premium: number;
  premium_until: string | null;
  memory_enabled: number;
  preferences: string;
  created_at: string;
  last_seen: string | null;
};

declare global {
  namespace Express {
    interface Request {
      user?: UserRow;
    }
  }
}

export function publicUser(user: UserRow) {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    avatar: user.avatar,
    is_premium: !!user.is_premium && (!user.premium_until || new Date(user.premium_until).getTime() > Date.now()),
    premium_until: user.premium_until,
    memory_enabled: !!user.memory_enabled,
    preferences: typeof user.preferences === 'string' ? JSON.parse(user.preferences || '{}') : user.preferences,
    created_at: user.created_at,
  };
}

function tokenFrom(req: Request): string {
  const header = req.get('authorization') || '';
  if (header.toLowerCase().startsWith('bearer ')) return header.slice(7).trim();
  // EventSource cannot set headers, so SSE streams accept a short-lived query token.
  const queryToken = (req as any).query?.token;
  if (typeof queryToken === 'string' && queryToken) return queryToken;
  return String((req as any).cookies?.rv_token || '');
}

export function attachUser(req: Request, _res: Response, next: NextFunction) {
  const payload = verifyToken(tokenFrom(req));
  if (payload?.sub) {
    const user = one<UserRow>('SELECT * FROM users WHERE id = ?', payload.sub);
    if (user && user.enabled) req.user = user;
  }
  next();
}

export function authRequired(req: Request, _res: Response, next: NextFunction) {
  if (!req.user) return next(new ApiError(401, 'Please sign in to continue.', 'unauthorized'));
  run('UPDATE users SET last_seen = ? WHERE id = ?', now(), req.user.id);
  next();
}

export function adminRequired(req: Request, _res: Response, next: NextFunction) {
  if (!req.user) return next(new ApiError(401, 'Please sign in to continue.', 'unauthorized'));
  if (!['owner', 'admin'].includes(req.user.role)) return next(new ApiError(403, 'Owner access required.', 'forbidden'));
  next();
}

const hits = new Map<string, { count: number; reset: number }>();
export function rateLimit(req: Request, _res: Response, next: NextFunction) {
  const key = `${req.user?.id || 'anon'}:${Math.floor(Date.now() / 60000)}`;
  const entry = hits.get(key) || { count: 0, reset: Date.now() + 60000 };
  entry.count += 1;
  hits.set(key, entry);
  if (hits.size > 5000) for (const [k, v] of hits) if (v.reset < Date.now()) hits.delete(k);
  if (entry.count > config.rateLimitPerMin) return next(new ApiError(429, 'Too many requests. Please slow down.', 'rate_limited'));
  next();
}

/** Owner-only action guard: sensitive actions must be explicitly approved by the user. */
export function assertApproval(approve: unknown) {
  if (approve !== true) throw new ApiError(403, 'This action is sensitive. Ask the user to approve it explicitly (approve: true).', 'approval_required');
}

export function userFiles(userId: string) {
  return all('SELECT * FROM files WHERE user_id = ? ORDER BY created_at DESC', userId);
}

export function newId(prefix: string) {
  return randomId(prefix);
}
