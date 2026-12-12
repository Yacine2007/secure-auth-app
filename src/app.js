const express = require('express');
const helmet = require('helmet');
const crypto = require('crypto');
const env = require('./config/env');
const app = express();
app.set('trust proxy', 1);
app.use((req, res, next) => { req.id = crypto.randomUUID(); res.set('X-Request-Id', req.id); next(); });
const frame = Object.keys(env.ssoApps);
app.use(helmet({
  frameguard: false,
  contentSecurityPolicy: { useDefaults: false, directives: {
    defaultSrc: ["'self'"], scriptSrc: ["'self'"], styleSrc: ["'self'", "'unsafe-inline'", 'https://cdnjs.cloudflare.com'],
    fontSrc: ["'self'", 'https://cdnjs.cloudflare.com'], imgSrc: ["'self'", 'data:', 'https://i.ibb.co', 'https://ui-avatars.com', 'https://bypro-agnc.vercel.app'],
    connectSrc: ["'self'"], objectSrc: ["'none'"], baseUri: ["'none'"], frameAncestors: frame, formAction: ["'self'"], upgradeInsecureRequests: [] } },
  hsts: { maxAge: 31536000, includeSubDomains: true, preload: false },
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
}));
app.use(require('express-rate-limit')({ windowMs: 60000, limit: 120 }));
// CORS + CSRF: exact origins only; state-changing requests must send an allowed Origin.
app.use('/api', (req, res, next) => {
  const origin = req.get('origin');
  // App API: bearer tokens only, no cookies.
  if (req.path.startsWith('/v1/sso/') && req.path !== '/v1/sso/token') {
    res.set('Cache-Control', 'no-store').vary('Origin');
    if (origin && !env.ssoApps[origin] && !env.origins.includes(origin)) return res.status(403).json({ success: false, error: 'App not allowed' });
    if (origin) res.set({ 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Headers': 'Content-Type, Authorization', 'Access-Control-Allow-Methods': 'GET, POST, PATCH' });
    return req.method === 'OPTIONS' ? res.sendStatus(204) : next();
  }
  const allowed = env.origins.includes(origin);
  res.set('Cache-Control', 'no-store').vary('Origin');
  if (allowed) res.set({ 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Credentials': 'true', 'Access-Control-Allow-Headers': 'Content-Type, Authorization' });
  const safe = ['GET', 'HEAD'].includes(req.method);
  if ((origin && !allowed) || (!safe && !allowed)) return res.status(403).json({ success: false, error: 'Forbidden origin', requestId: req.id });
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});
app.use(express.json({ limit: '200kb' }));
app.use(require('cookie-parser')());
app.get('/api/v1/health', (req, res) => res.json({ success: true }));
app.use('/api/v1/auth', require('./routes/auth.routes'));
app.use('/api/v1', require('./routes/more.routes'));
app.use('/api/v1', require('./routes/extra.routes'));
app.use('/api/v1', require('./routes/sso.routes'));
const pub = require('path').join(__dirname, '..', 'public');
app.get('/', (req, res) => res.redirect('/login.html'));
app.use(express.static(pub, { setHeaders: (res, f) => { if (f.endsWith('bypro-auth.js')) res.set('Cross-Origin-Resource-Policy', 'cross-origin'); } }));
app.use((req, res) => res.status(404).json({ success: false, error: 'Not found', requestId: req.id }));
app.use((err, req, res, next) => {
  console.error(req.id, String(err.name).replace(/[\r\n]/g, ' '), err.code || '');
  res.status(err.status || 500).json({ success: false, error: 'Request failed', requestId: req.id });
});
module.exports = app;
