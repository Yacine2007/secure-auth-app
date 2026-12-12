const r = require('express').Router();
const crypto = require('crypto');
const QR = require('qrcode');
const { col } = require('../db/mongo');
const { sha256 } = require('../utils/security');
const auth = require('../services/auth.service');
const env = require('../config/env');
const COOKIE = '__Host-bypro_refresh';
const wrap = (f) => (q, s, n) => f(q, s).catch(n);
const no = (s, c) => s.status(c).json({ success: false });
const revoke = (userId) => Promise.all(['sessions', 'qr_tokens'].map((c) => col(c).deleteMany({ userId })));
const need = (role) => (q, s, n) => (async () => {
  let p;
  try { p = auth.verifyAccess((q.get('authorization') || '').replace(/^Bearer /, '')); } catch { return no(s, 401); }
  const [user, session] = await Promise.all([col('users').findOne({ userId: p.sub, status: 'active' }), col('sessions').findOne({ sid: p.sid })]);
  if (!user || !session) return no(s, 401);
  if (role && user.role !== role) return no(s, 403);
  q.user = user; n();
})().catch(n);
const clean = (u) => ({ userId: u.userId, name: u.name, email: u.email, phone: u.phone, role: u.role, status: u.status, createdAt: u.createdAt, avatarUrl: u.avatarUrl || null });

r.get('/config', (q, s) => s.json({ embed: env.EMBED_ORIGINS.split(',').map((x) => x.trim()) }));
r.get('/auth/me', need(), (q, s) => s.json({ success: true, user: clean(q.user) }));
r.post('/auth/logout-all', need(), wrap(async (q, s) => {
  await revoke(q.user.userId); await auth.audit('logout_all', q, q.user.userId);
  s.clearCookie(COOKIE, { path: '/', secure: true }).json({ success: true });
}));
r.post('/auth/qr/generate', need(), wrap(async (q, s) => {
  const raw = crypto.randomBytes(32).toString('hex');
  await col('qr_tokens').deleteMany({ userId: q.user.userId });
  await col('qr_tokens').insertOne({ tokenHash: sha256(raw), userId: q.user.userId, used: false, expiresAt: new Date(Date.now() + 31536e6) });
  await auth.audit('qr_generated', q, q.user.userId);
  s.json({ success: true, qrDataUrl: await QR.toDataURL(`BYPRO-QR:${raw}`, { width: 260 }) });
}));
const qrLimit = require('express-rate-limit')({ windowMs: 900000, limit: 10 });
r.post('/auth/qr-login', qrLimit, wrap(async (q, s) => {
  const { token } = q.body || {};
  const t = typeof token === 'string' && await col('qr_tokens').findOneAndUpdate({ tokenHash: sha256(token), used: false, expiresAt: { $gt: new Date() } }, { $set: { used: true } });
  const user = t && await col('users').findOne({ userId: t.userId, status: 'active' });
  if (!user) { await auth.audit('qr_login_failed', q); return s.status(401).json({ success: false, error: 'This QR code was already used or replaced. Log in with your password and create a new one.' }); }
  const x = await auth.createSession(user); await auth.audit('qr_login_success', q, user.userId);
  s.cookie(COOKIE, x.raw, { httpOnly: true, secure: true, sameSite: 'strict', path: '/', maxAge: 2592e6 }).json({ success: true, accessToken: x.token });
}));

r.get('/admin/accounts', need('admin'), wrap(async (q, s) => {
  const term = String(q.query.q || '').slice(0, 200).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const page = Math.max(1, parseInt(q.query.page, 10) || 1);
  const f = { deleted: { $ne: true }, ...(term && { $or: ['name', 'email', 'userId'].map((k) => ({ [k]: { $regex: term, $options: 'i' } })) }) };
  const users = await col('users').find(f).sort({ createdAt: -1 }).skip((page - 1) * 20).limit(20).toArray();
  const count = (x) => col('users').countDocuments({ deleted: { $ne: true }, ...x });
  const [total, active, blocked, locked] = await Promise.all([count({}), count({ status: 'active' }), count({ status: 'blocked' }), count({ status: 'locked' })]);
  s.json({ success: true, accounts: users.map(clean), stats: { total, active, blocked, locked }, page });
}));
const target = async (q) => q.params.id !== q.user.userId && col('users').findOne({ userId: q.params.id, deleted: { $ne: true } });
r.post('/admin/accounts/:id/block', need('admin'), wrap(async (q, s) => {
  const u = await target(q); const { blocked } = q.body || {};
  if (!u || typeof blocked !== 'boolean') return no(s, 400);
  await col('users').updateOne({ userId: u.userId }, { $set: { status: blocked ? 'blocked' : u.emailVerified ? 'active' : 'pending', failedLoginCount: 0 } });
  if (blocked) await revoke(u.userId);
  await auth.audit(blocked ? 'admin_block' : 'admin_unblock', q, u.userId); s.json({ success: true });
}));
r.delete('/admin/accounts/:id', need('admin'), wrap(async (q, s) => {
  const u = await target(q); if (!u) return no(s, 400);
  await col('users').updateOne({ userId: u.userId }, { $set: { status: 'blocked', deleted: true } });
  await revoke(u.userId); await auth.audit('admin_delete', q, u.userId); s.json({ success: true });
}));
r.get('/admin/audit-log', need('admin'), wrap(async (q, s) => s.json({ success: true, events: await col('audit').find({}, { projection: { _id: 0 } }).sort({ at: -1 }).limit(50).toArray() })));
module.exports = Object.assign(r, { need, revoke });
