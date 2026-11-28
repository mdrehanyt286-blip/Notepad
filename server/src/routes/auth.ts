import { Router } from 'express';
import { z } from 'zod';
import { config } from '../config.js';
import { hashPassword, randomId, signToken, verifyPassword } from '../crypto.js';
import { all, audit, now, one, run } from '../db.js';
import { ApiError, asyncRoute } from '../errors.js';
import { authRequired, publicUser, type UserRow } from '../auth.js';
import { verifyGoogleCredential } from '../providers/google.js';

export const authRouter = Router();

function sessionResponse(user: UserRow, res: any) {
  const token = signToken({ sub: user.id, email: user.email, role: user.role });
  res.cookie('rv_token', token, { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', maxAge: 30 * 24 * 3600 * 1000 });
  return { token, user: publicUser(user) };
}

authRouter.post('/register', asyncRoute((req, res) => {
  if (!config.allowRegistration) throw new ApiError(403, 'Registration is disabled by the owner.', 'registration_disabled');
  const body = z.object({ email: z.string().email(), password: z.string().min(8), name: z.string().min(1).max(80) }).parse(req.body);
  const email = body.email.toLowerCase().trim();
  if (one('SELECT id FROM users WHERE email = ?', email)) throw new ApiError(409, 'An account with this email already exists.', 'email_taken');
  const id = randomId('usr_');
  const firstUser = Number(one<{ n: number }>('SELECT COUNT(*) AS n FROM users')?.n || 0) === 0;
  const role = email === config.adminEmail || (config.devAutoAdmin && firstUser) ? 'owner' : 'user';
  run('INSERT INTO users(id,email,name,password_hash,role,created_at) VALUES(?,?,?,?,?,?)', id, email, body.name.slice(0, 80), hashPassword(body.password), role, now());
  audit(id, 'register', email);
  const user = one<UserRow>('SELECT * FROM users WHERE id = ?', id)!;
  res.status(201).json(sessionResponse(user, res));
}));

authRouter.post('/login', asyncRoute((req, res) => {
  const body = z.object({ email: z.string().email(), password: z.string().min(1) }).parse(req.body);
  const user = one<UserRow>('SELECT * FROM users WHERE email = ?', body.email.toLowerCase().trim());
  if (!user || !verifyPassword(body.password, user.password_hash)) throw new ApiError(401, 'Incorrect email or password.', 'invalid_credentials');
  if (!user.enabled) throw new ApiError(403, 'This account has been disabled by the owner.', 'account_disabled');
  audit(user.id, 'login');
  res.json(sessionResponse(user, res));
}));

authRouter.post('/google', asyncRoute(async (req, res) => {
  const body = z.object({ credential: z.string().min(20) }).parse(req.body);
  const identity = await verifyGoogleCredential(body.credential);
  let user = one<UserRow>('SELECT * FROM users WHERE email = ?', identity.email);
  if (!user) {
    const id = randomId('usr_');
    const firstUser = Number(one<{ n: number }>('SELECT COUNT(*) AS n FROM users')?.n || 0) === 0;
    const role = identity.email === config.adminEmail || (config.devAutoAdmin && firstUser) ? 'owner' : 'user';
    run('INSERT INTO users(id,email,name,password_hash,role,created_at) VALUES(?,?,?,?,?,?)', id, identity.email, identity.name, hashPassword(randomId('oauth_')), role, now());
    user = one<UserRow>('SELECT * FROM users WHERE id = ?', id)!;
  }
  if (!user.enabled) throw new ApiError(403, 'This account has been disabled.', 'account_disabled');
  audit(user.id, 'google_login');
  res.json(sessionResponse(user, res));
}));

authRouter.get('/me', authRequired, (req, res) => res.json({ user: publicUser(req.user!) }));

authRouter.post('/logout', (req, res) => {
  res.clearCookie('rv_token');
  res.json({ ok: true });
});

authRouter.get('/users', authRequired, (req, res) => {
  // Lightweight directory for admin UI is under /api/admin/users; this returns only self.
  res.json({ users: [publicUser(req.user!)] });
});

authRouter.get('/sessions-list', authRequired, (req, res) => {
  res.json({ sessions: all('SELECT id, title, created_at FROM sessions WHERE user_id = ? ORDER BY created_at DESC LIMIT 20', req.user!.id) });
});
