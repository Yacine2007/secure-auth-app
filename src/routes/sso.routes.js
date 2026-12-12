const r = require('express').Router();
const jwt = require('jsonwebtoken');
const { col } = require('../db/mongo');
const env = require('../config/env');
const auth = require('../services/auth.service');
const { need: user } = require('./more.routes');
const { avatarHandlers } = require('./extra.routes');
const OPTS = { issuer: 'bypro-accounts', audience: 'bypro-app' };
const wrap = (f) => (q, s, n) => f(q, s).catch(n);
const no = (s, c, error) => s.status(c).json({ success: false, error });
const need = (scope) => wrapMw(async (q, s, n) => {
  let p;
  try { p = jwt.verify((q.get('authorization') || '').replace(/^Bearer /, ''), env.JWT_ACCESS_SECRET, { ...OPTS, algorithms: ['HS256'] }); } catch { return no(s, 401, 'Session expired'); }
  const scopes = env.ssoApps[p.app];
  const origin = q.get('origin');
  if (!scopes || (origin && origin !== p.app && !env.origins.includes(origin))) return no(s, 403, 'App not allowed');
  const [u, session] = await Promise.all([col('users').findOne({ userId: p.sub, status: 'active' }), col('sessions').findOne({ sid: p.sid })]);
  if (!u || !session) return no(s, 401, 'Session expired');
  if (scope && !scopes.includes(scope)) return no(s, 403, 'This app has no permission for that');
  q.user = u; q.app_ = p.app; q.scopes = scopes; n();
});
function wrapMw(f) { return (q, s, n) => f(q, s, n).catch(n); }

r.post('/sso/token', user(), wrap(async (q, s) => {
  const app = String(q.body?.app || '');
  if (!Object.hasOwn(env.ssoApps, app)) return no(s, 403, 'This app is not registered');
  const { sid } = jwt.decode(q.get('authorization').slice(7));
  await auth.audit('sso_token_issued', q, q.user.userId);
  s.json({ success: true, token: jwt.sign({ sub: q.user.userId, sid, app }, env.JWT_ACCESS_SECRET, { ...OPTS, algorithm: 'HS256', expiresIn: '30m' }) });
}));
r.get('/sso/me', need(), (q, s) => {
  const u = q.user, has = (x) => q.scopes.includes(x);
  s.json({ success: true, app: q.app_, permissions: q.scopes, user: { userId: u.userId, name: u.name, avatarUrl: u.avatarUrl || null, ...(has('email') && { email: u.email }), ...(has('phone') && { phone: u.phone }) } });
});
r.patch('/sso/name', need('edit_name'), wrap(async (q, s) => {
  const name = String(q.body?.name || '').trim();
  if (name.length < 2 || name.length > 80) return no(s, 400, 'Name must be 2-80 characters');
  await col('users').updateOne({ userId: q.user.userId }, { $set: { name } });
  await auth.audit('sso_name_changed', q, q.user.userId); s.json({ success: true, name });
}));
r.post('/sso/avatar', need('edit_avatar'), ...avatarHandlers);
module.exports = r;
