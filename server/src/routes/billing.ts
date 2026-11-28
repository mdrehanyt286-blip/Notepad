import { Router } from 'express';
import { z } from 'zod';
import { PLANS, config } from '../config.js';
import { randomId } from '../crypto.js';
import { all, now, one, run, setting } from '../db.js';
import { ApiError } from '../errors.js';
import { authRequired, publicUser } from '../auth.js';

export const billingRouter = Router();
billingRouter.use(authRequired);

function paymentView(p: any) {
  return { ...p, amount: p.amount_inr, plan_label: PLANS.find((plan) => plan.id === p.plan_id)?.label || p.plan_id };
}

billingRouter.get('/plans', (_req, res) => {
  res.json({
    plans: PLANS,
    upi_id: setting('upi_id', ''),
    qr_url: setting('upi_qr_url', '') || null,
    support: setting('support_handle', '@CHAT_VIP123'),
    instructions: 'Pay by UPI, then submit the UPI transaction reference. The owner verifies it manually and premium activates automatically after approval.',
  });
});

billingRouter.post('/payments', (req, res) => {
  const body = z.object({ plan_id: z.string().min(1), upi_ref: z.string().min(6).max(120) }).parse(req.body);
  const plan = PLANS.find((p) => p.id === body.plan_id);
  if (!plan) throw new ApiError(400, 'Unknown plan.', 'invalid_plan');
  const recent = one<any>('SELECT created_at FROM payments WHERE user_id = ? AND status = ? ORDER BY created_at DESC LIMIT 1', req.user!.id, 'pending');
  if (recent && Date.now() - new Date(recent.created_at).getTime() < 10 * 60 * 1000) {
    throw new ApiError(429, 'You already have a payment under review. Please wait for the owner to verify it.', 'duplicate_payment');
  }
  const id = randomId('pay_');
  run('INSERT INTO payments(id,user_id,plan_id,months,amount_inr,upi_ref,status,created_at) VALUES(?,?,?,?,?,?,?,?)',
    id, req.user!.id, plan.id, plan.months, plan.price_inr, body.upi_ref.trim(), 'pending', now());
  res.status(201).json({ payment: paymentView(one('SELECT * FROM payments WHERE id = ?', id)) });
});

billingRouter.get('/payments/mine', (req, res) => {
  res.json({ payments: all('SELECT * FROM payments WHERE user_id = ? ORDER BY created_at DESC', req.user!.id).map(paymentView) });
});

billingRouter.get('/status', (req, res) => {
  const user = one<any>('SELECT * FROM users WHERE id = ?', req.user!.id);
  res.json({ premium: publicUser(user).is_premium, premium_until: user?.premium_until || null, support: setting('support_handle', '@CHAT_VIP123'), owner: config.owner });
});
