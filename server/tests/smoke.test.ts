import assert from 'node:assert/strict';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';

const base = process.env.API_URL || 'http://127.0.0.1:8000';
let token = '';
let paymentId = '';
const email = `smoke_${Date.now()}@example.com`;

async function call(path: string, options: RequestInit = {}) {
  const res = await fetch(`${base}${path}`, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(options.headers || {}) },
  });
  const text = await res.text();
  let body: any;
  try { body = text ? JSON.parse(text) : {}; } catch { body = text; }
  return { status: res.status, body };
}

test('health is public and branded', async () => {
  const { status, body } = await call('/api/health');
  assert.equal(status, 200);
  assert.equal(body.name, 'REHANVIP AI');
});

test('register and authenticate', async () => {
  const res = await call('/api/auth/register', { method: 'POST', body: JSON.stringify({ email, password: 'Test@12345', name: 'Smoke Tester' }) });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  token = res.body.token;
  assert.ok(token);
  assert.equal(res.body.user.email, email);
  const me = await call('/api/auth/me');
  assert.equal(me.status, 200);
});

test('duplicate registration is rejected', async () => {
  const res = await call('/api/auth/register', { method: 'POST', body: JSON.stringify({ email, password: 'Test@12345', name: 'Dup' }) });
  assert.equal(res.status, 409);
});

test('sessions and messages are user scoped', async () => {
  const created = await call('/api/sessions', { method: 'POST', body: JSON.stringify({ title: 'Smoke session' }) });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const list = await call('/api/sessions');
  assert.ok(list.body.sessions.some((s: any) => s.id === created.body.session.id));
  const messages = await call(`/api/sessions/${created.body.session.id}/messages`);
  assert.deepEqual(messages.body.messages, []);
  const renamed = await call(`/api/sessions/${created.body.session.id}`, { method: 'PATCH', body: JSON.stringify({ title: 'Renamed', pinned: true }) });
  assert.equal(renamed.body.session.title, 'Renamed');
  assert.equal(renamed.body.session.pinned, 1);
});

test('file upload and text extraction', async () => {
  const form = new FormData();
  form.set('file', new Blob(['hello rehanvip\nsecond line'], { type: 'text/plain' }), 'notes.txt');
  const res = await fetch(`${base}/api/files`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: form });
  const body: any = await res.json();
  assert.equal(res.status, 201, JSON.stringify(body));
  assert.match(body.file.extracted_text, /hello rehanvip/);
});

test('models endpoint reports honest configuration state', async () => {
  const res = await call('/api/models');
  assert.equal(res.status, 200);
  assert.ok(Array.isArray(res.body.models));
  assert.ok(Array.isArray(res.body.configured_providers));
});

test('tools report connection status without fabricating success', async () => {
  const res = await call('/api/tools');
  assert.equal(res.status, 200);
  assert.ok(res.body.tools.length >= 10);
  const unconfigured = res.body.tools.find((t: any) => t.id === 'elevenlabs' && !t.configured);
  if (unconfigured) assert.equal(unconfigured.connected, false);
});

test('memory requires explicit consent, then supports CRUD', async () => {
  const off = await call('/api/memory', { method: 'POST', body: JSON.stringify({ content: 'test' }) });
  assert.equal(off.status, 403);
  await call('/api/memory/consent', { method: 'POST', body: JSON.stringify({ enabled: true }) });
  const created = await call('/api/memory', { method: 'POST', body: JSON.stringify({ content: 'I prefer Hindi responses', category: 'language' }) });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const search = await call('/api/memory?q=Hindi');
  assert.ok(search.body.memories.length >= 1);
  const edited = await call(`/api/memory/${created.body.memory.id}`, { method: 'PATCH', body: JSON.stringify({ content: 'I prefer Hinglish responses' }) });
  assert.equal(edited.body.memory.content, 'I prefer Hinglish responses');
  const deleted = await call(`/api/memory/${created.body.memory.id}`, { method: 'DELETE' });
  assert.equal(deleted.status, 200);
});

test('coding project CRUD, ZIP and static preview', async () => {
  const created = await call('/api/projects', { method: 'POST', body: JSON.stringify({ name: 'Smoke App', files: { 'index.html': '<h1>Hi</h1>', 'style.css': 'body{}' } }) });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const id = created.body.project.id;
  const saved = await call(`/api/projects/${id}/files`, { method: 'PUT', body: JSON.stringify({ path: 'main.js', content: 'console.log(1)' }) });
  assert.equal(saved.body.path, 'main.js');
  const preview = await fetch(`${base}/api/projects/${id}/preview/index.html`, { headers: { Authorization: `Bearer ${token}` } });
  assert.equal(preview.status, 200);
  assert.match(await preview.text(), /Hi/);
  const zip = await fetch(`${base}/api/projects/${id}/zip`, { headers: { Authorization: `Bearer ${token}` } });
  assert.equal(zip.status, 200);
  assert.ok((await zip.arrayBuffer()).byteLength > 100);
});

test('task creation and execution state transitions', async () => {
  const created = await call('/api/tasks', { method: 'POST', body: JSON.stringify({ title: 'Write summary', prompt: 'Summarize REHANVIP AI in one line', steps: [{ title: 'Draft summary', instruction: 'Write one sentence' }] }) });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  assert.equal(created.body.task.steps.length, 1);
  const listed = await call('/api/tasks');
  assert.ok(listed.body.tasks.some((t: any) => t.id === created.body.task.id));
  const cancelled = await call(`/api/tasks/${created.body.task.id}`, { method: 'PATCH', body: JSON.stringify({ status: 'cancelled' }) });
  assert.equal(cancelled.body.task.status, 'cancelled');
});

test('premium plans and payment submission', async () => {
  const plans = await call('/api/plans');
  assert.equal(plans.status, 200);
  assert.deepEqual(plans.body.plans.map((p: any) => p.price_inr), [99, 299, 499, 999]);
  const payment = await call('/api/payments', { method: 'POST', body: JSON.stringify({ plan_id: '1m', upi_ref: 'UPI123456789' }) });
  assert.equal(payment.status, 201, JSON.stringify(payment.body));
  assert.equal(payment.body.payment.status, 'pending');
  paymentId = payment.body.payment.id;
  const mine = await call('/api/payments/mine');
  assert.ok(mine.body.payments.some((p: any) => p.id === payment.body.payment.id));
});

test('admin routes block normal users', async () => {
  const res = await call('/api/admin/overview');
  assert.equal(res.status, 403);
});

test('owner dashboard manages users, settings and premium approval', async () => {
  const dbPath = process.env.DB_PATH || path.resolve('data/rehanvip.db');
  const db = new DatabaseSync(dbPath);
  db.prepare('UPDATE users SET role = ? WHERE email = ?').run('owner', email);
  db.close();
  const overview = await call('/api/admin/overview');
  assert.equal(overview.status, 200, JSON.stringify(overview.body));
  assert.ok(overview.body.users >= 1);
  const users = await call('/api/admin/users');
  assert.ok(users.body.users.some((u: any) => u.email === email));
  const settings = await call('/api/admin/settings', { method: 'PUT', body: JSON.stringify({ upi_id: 'test@upi', feature_media: false }) });
  assert.equal(settings.body.ok, true);
  const approve = await call(`/api/admin/payments/${paymentId}/approve`, { method: 'POST', body: JSON.stringify({ note: 'Verified in test' }) });
  assert.equal(approve.body.payment.status, 'approved', JSON.stringify(approve.body));
  const status = await call('/api/premium/status');
  assert.equal(status.body.premium, true);
  const logs = await call('/api/admin/logs?type=usage');
  assert.ok(logs.body.items.length >= 1);
  const providers = await call('/api/admin/providers');
  assert.ok(Array.isArray(providers.body.providers));
});

test('unauthenticated requests are rejected', async () => {
  const saved = token;
  token = '';
  const res = await call('/api/sessions');
  assert.equal(res.status, 401);
  token = saved;
});
