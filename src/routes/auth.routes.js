const router = require('express').Router();
const { z } = require('zod');
const crypto = require('crypto');
const { insertUser } = require('../utils/ids');
const limit = require('express-rate-limit');
const { col } = require('../db/mongo');
const sec = require('../utils/security');
const auth = require('../services/auth.service');
const email = require('../services/email.service');
const QR = require('qrcode');

const COOKIE = '__Host-bypro_refresh';
const cookie = { httpOnly: true, secure: true, sameSite: 'strict', path: '/' };
const rl = (max, minutes) => limit({ windowMs: minutes * 60000, limit: max, message: { error: 'Too many attempts. Please wait and try again.' }, standardHeaders: true, legacyHeaders: false });
const wrap = (fn) => (req, res, next) => fn(req, res).catch(next);
const body = (shape) => (req, res, next) => {
  const r = z.object(shape).strict().safeParse(req.body);
  if (!r.success) return res.status(400).json({ success: false, issues: r.error.issues.map((i) => ({ field: i.path[0], message: i.message })), requestId: req.id });
  req.body = r.data; next();
};
const fail = (req, res, code, error, extra) => res.status(code).json({ success: false, error, ...extra, requestId: req.id });
const password = z.string().min(15).max(128).refine((p) => p === p.trim(), 'No leading/trailing spaces');
const mail = z.string().email().max(254).transform((s) => s.toLowerCase());
const userId = z.string().trim().regex(/^\d{6}$/);
let dummyHash;

router.post('/signup', rl(5, 60), body({
  fullName: z.string().trim().min(2).max(80), email: mail, phone: z.string().transform((v) => v.replace(/[\s().-]/g, '')).pipe(z.string().regex(/^\+?\d{7,15}$/, 'Invalid phone number')).optional(),
  password, passwordConfirm: z.string().max(128), acceptTerms: z.literal(true),
}), wrap(async (req, res) => {
  const b = req.body;
  if (b.password !== b.passwordConfirm) return fail(req, res, 400, 'Passwords do not match');
  if (await sec.isBreached(b.password)) return fail(req, res, 400, 'This password appeared in a data breach');
  const user = { userId: String(crypto.randomInt(100000, 1000000)), name: b.fullName, email: b.email, phone: b.phone || null, passwordHash: await sec.hashPassword(b.password),
    role: 'user', status: 'pending', emailVerified: false, failedLoginCount: 0, createdAt: new Date(), termsVersion: '1.0', termsAcceptedAt: new Date() };
  // Same answer for new and existing emails; what differs is only what the mailbox receives.
  let sent;
  const existing = await col('users').findOne({ email: b.email });
  if (!existing) {
    user.userId = await insertUser(user);
    await auth.audit('signup', req, user.userId);
    sent = await auth.sendOtp(user);
  } else if (existing.status === 'pending') {
    const { userId: ignored, createdAt, ...fresh } = user;
    await col('users').updateOne({ userId: existing.userId }, { $set: fresh });
    sent = await auth.sendOtp(existing);
  } else {
    sent = await email.send(b.email, 'B.Y PRO: you already have an account', `An account already exists for this email. Your ID: ${existing.userId}`);
  }
  if (!sent) return fail(req, res, 502, 'We could not send the email. Please try again later.');
  res.status(201).json({ success: true, userId: user.userId, email: user.email, message: 'Verification code sent' });
}));

router.post('/verify-email', rl(5, 10), body({ email: mail, code: z.string().regex(/^\d{6}$/) }), wrap(async (req, res) => {
  const user = await col('users').findOne({ email: req.body.email, status: 'pending' });
  const otp = user && await col('otps').findOneAndUpdate({ userId: user.userId, attempts: { $lt: 5 }, expiresAt: { $gt: new Date() } }, { $inc: { attempts: 1 } });
  if (!otp || !sec.safeEqual(otp.codeHash, sec.sha256(req.body.code))) return fail(req, res, 400, 'Invalid or expired code');
  await col('users').updateOne({ userId: user.userId }, { $set: { emailVerified: true, status: 'active' } });
  await col('otps').deleteOne({ userId: user.userId });
  await auth.audit('email_verified', req, user.userId);
  const raw = crypto.randomBytes(32).toString('hex');
  await col('qr_tokens').insertOne({ tokenHash: sec.sha256(raw), userId: user.userId, used: false, expiresAt: new Date(Date.now() + 31536e6) });
  res.json({ success: true, userId: user.userId, qrDataUrl: await QR.toDataURL(`BYPRO-QR:${raw}`, { width: 260 }) });
}));

router.post('/login', rl(10, 15), body({ userId, password: z.string().min(1).max(128) }), wrap(async (req, res) => {
  const user = await col('users').findOne({ userId: req.body.userId });
  dummyHash ||= await sec.hashPassword('dummy-password-for-timing');
  const ok = await sec.argon2.verify(user?.passwordHash || dummyHash, req.body.password);
  if (!user || !ok) {
    if (user) {
      const u = await col('users').findOneAndUpdate({ userId: user.userId }, { $inc: { failedLoginCount: 1 } }, { returnDocument: 'after' });
      if (u.failedLoginCount >= 100 && u.status === 'active') {
        await col('users').updateOne({ userId: u.userId }, { $set: { status: 'locked' } });
        await col('sessions').deleteMany({ userId: u.userId });
        await auth.audit('account_locked', req, u.userId);
        await email.send(u.email, 'B.Y PRO account locked', 'Contact support on WhatsApp: +213 795 082 763');
      }
    }
    await auth.audit('login_failed', req, user?.userId);
    return fail(req, res, 401, 'Invalid ID or password');
  }
  if (user.status === 'pending') { await auth.sendOtp(user); return fail(req, res, 403, 'Email not verified', { email: user.email }); }
  if (user.status !== 'active') { await auth.audit('login_blocked', req, user.userId); return fail(req, res, 403, 'Account unavailable'); }
  const update = { failedLoginCount: 0 };
  if (sec.argon2.needsRehash(user.passwordHash, sec.OPTS)) update.passwordHash = await sec.hashPassword(req.body.password);
  await col('users').updateOne({ userId: user.userId }, { $set: update });
  const s = await auth.createSession(user);
  const here = { ip: req.ip, ua: String(req.get('user-agent') || '').slice(0, 200), at: new Date() };
  if (!(user.recentLogins || []).slice(-3).some((l) => l.ip === here.ip && l.ua === here.ua)) await email.send(user.email, 'New login to your B.Y PRO account', `New login from ${here.ip} on ${here.at.toISOString()}. If this wasn't you, contact support: +213 795 082 763`);
  await col('users').updateOne({ userId: user.userId }, { $push: { recentLogins: { $each: [here], $slice: -5 } } });
  await auth.audit('login_success', req, user.userId);
  res.cookie(COOKIE, s.raw, { ...cookie, maxAge: 30 * 86400000 }).json({ success: true, accessToken: s.token });
}));

router.post('/refresh', wrap(async (req, res) => {
  const s = req.cookies[COOKIE] && await auth.rotate(req.cookies[COOKIE], req);
  if (!s) return fail(res.clearCookie(COOKIE, cookie) && req, res, 401, 'Session expired');
  res.cookie(COOKIE, s.raw, { ...cookie, maxAge: 30 * 86400000 }).json({ success: true, accessToken: s.token });
}));

router.post('/logout', wrap(async (req, res) => {
  const raw = req.cookies[COOKIE];
  const s = raw && await col('sessions').findOneAndDelete({ refreshHash: auth.refreshHash(raw) });
  if (s) await auth.audit('logout', req, s.userId);
  res.clearCookie(COOKIE, cookie).json({ success: true });
}));
module.exports = router;
