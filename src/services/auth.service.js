const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const env = require('../config/env');
const { col } = require('../db/mongo');
const { sha256 } = require('../utils/security');
const email = require('./email.service');
const DAY = 86400000;
const JWT_OPTS = { issuer: 'bypro-accounts', audience: 'bypro-client' };

const audit = (event, req, userId) => col('audit').insertOne({ event, userId, ip: req.ip, requestId: req.id, at: new Date() });

async function sendOtp(user) {
  const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
  await col('otps').replaceOne({ userId: user.userId },
    { userId: user.userId, codeHash: sha256(code), attempts: 0, expiresAt: new Date(Date.now() + 600000) }, { upsert: true });
  return email.send(user.email, 'B.Y PRO verification code', `Your account ID: ${user.userId}\nVerification code: ${code}\nIt expires in 10 minutes.`);
}

const accessToken = (user, sid) => jwt.sign({ sub: user.userId, sid, role: user.role }, env.JWT_ACCESS_SECRET, { ...JWT_OPTS, algorithm: 'HS256', expiresIn: '15m' });
const verifyAccess = (t) => jwt.verify(t, env.JWT_ACCESS_SECRET, { ...JWT_OPTS, algorithms: ['HS256'] });
const newRefresh = () => crypto.randomBytes(48).toString('hex');
const refreshHash = (raw) => crypto.createHmac('sha256', env.JWT_REFRESH_SECRET).update(raw).digest('hex');

async function createSession(user) {
  const raw = newRefresh();
  const sid = crypto.randomUUID();
  await col('sessions').insertOne({ sid, userId: user.userId, refreshHash: refreshHash(raw), usedHashes: [], lastUsedAt: new Date(), expiresAt: new Date(Date.now() + 30 * DAY) });
  return { raw, token: accessToken(user, sid) };
}

async function rotate(raw, req) {
  const hash = refreshHash(raw);
  const next = newRefresh();
  const s = await col('sessions').findOneAndUpdate(
    { refreshHash: hash, expiresAt: { $gt: new Date() }, lastUsedAt: { $gt: new Date(Date.now() - 7 * DAY) } },
    { $set: { refreshHash: refreshHash(next), lastUsedAt: new Date() }, $push: { usedHashes: hash } });
  if (!s) {
    const reused = await col('sessions').findOne({ usedHashes: hash });
    if (reused) { await col('sessions').deleteMany({ userId: reused.userId }); await audit('refresh_reuse_detected', req, reused.userId); }
    return null;
  }
  const user = await col('users').findOne({ userId: s.userId, status: 'active' });
  return user && { raw: next, token: accessToken(user, s.sid) };
}
module.exports = { audit, sendOtp, createSession, rotate, verifyAccess, refreshHash };
