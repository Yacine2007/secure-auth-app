const r = require('express').Router();
const multer = require('multer');
const sharp = require('sharp');
const axios = require('axios');
const { z } = require('zod');
const limit = require('express-rate-limit');
const { col } = require('../db/mongo');
const env = require('../config/env');
const sec = require('../utils/security');
const auth = require('../services/auth.service');
const { need, revoke } = require('./more.routes');
const wrap = (f) => (q, s, n) => f(q, s).catch(n);
const no = (s, c, error) => s.status(c).json({ success: false, error });
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024, files: 1 } }).single('avatar');

r.post('/auth/resend-otp', limit({ windowMs: 600000, limit: 5 }), wrap(async (q, s) => {
  const user = await col('users').findOne({ email: String(q.body?.email || '').toLowerCase(), status: 'pending' });
  if (user) await auth.sendOtp(user);
  s.json({ success: true });
}));
r.post('/auth/change-password', limit({ windowMs: 900000, limit: 10 }), need(), wrap(async (q, s) => {
  const p = z.object({ oldPassword: z.string().max(128), newPassword: z.string().min(15).max(128).refine((v) => v === v.trim()) }).strict().safeParse(q.body);
  if (!p.success) return no(s, 400, 'New password must be 15-128 characters');
  if (!(await sec.argon2.verify(q.user.passwordHash, p.data.oldPassword))) return no(s, 400, 'Current password is wrong');
  if (await sec.isBreached(p.data.newPassword)) return no(s, 400, 'This password appeared in a data breach');
  await col('users').updateOne({ userId: q.user.userId }, { $set: { passwordHash: await sec.hashPassword(p.data.newPassword) } });
  await revoke(q.user.userId); await auth.audit('password_changed', q, q.user.userId);
  s.json({ success: true });
}));
const avatarHandlers = [(q, s, n) => upload(q, s, (e) => (e ? no(s, 400, 'File too large or invalid') : n())), wrap(async (q, s) => {
  if (!q.file || !['image/jpeg', 'image/png', 'image/webp'].includes(q.file.mimetype)) return no(s, 400, 'Only JPEG, PNG or WEBP');
  let image;
  try {
    const input = sharp(q.file.buffer, { limitInputPixels: 25e6 });
    if (!['jpeg', 'png', 'webp'].includes((await input.metadata()).format)) throw new Error();
    image = await input.rotate().resize(512, 512, { fit: 'cover' }).jpeg({ quality: 82 }).toBuffer();
  } catch { return no(s, 400, 'Invalid image'); }
  const { data } = await axios.post('https://api.imgbb.com/1/upload', new URLSearchParams({ image: image.toString('base64'), name: `av_${q.user.userId}` }), { params: { key: env.imgbbKey }, timeout: 15000 });
  await col('users').updateOne({ userId: q.user.userId }, { $set: { avatarUrl: data.data.url } });
  await auth.audit('avatar_uploaded', q, q.user.userId);
  s.json({ success: true, url: data.data.url });
})];
r.post('/auth/avatar', need(), ...avatarHandlers);
r.post('/admin/accounts/:id/edit', need('admin'), wrap(async (q, s) => {
  const name = String(q.body?.name || '').trim();
  if (name.length < 2 || name.length > 80) return no(s, 400, 'Name must be 2-80 characters');
  const x = await col('users').updateOne({ userId: q.params.id, deleted: { $ne: true } }, { $set: { name } });
  if (!x.matchedCount) return no(s, 404, 'Not found');
  await auth.audit('admin_edit', q, q.params.id); s.json({ success: true });
}));
module.exports = Object.assign(r, { avatarHandlers });
