require('dotenv').config();
const names = ['NODE_ENV','PORT','GITHUB_TOKEN','MONGO_SECRETS_REPO','MONGO_SECRETS_PATH','IMGBB_SECRETS_PATH','JWT_ACCESS_SECRET','JWT_REFRESH_SECRET','BREVO_API_KEY','EMAIL_FROM','EMAIL_FROM_NAME','ALLOWED_ORIGINS','EMBED_ORIGINS','ADMIN_SEED_EMAIL','ADMIN_SEED_PASSWORD'];
const missing = names.filter((n) => !process.env[n]);
if (missing.length) { console.error('Missing env:', missing.join(', ')); process.exit(1); }
const env = Object.fromEntries(names.map((n) => [n, process.env[n]]));
if (env.JWT_ACCESS_SECRET.length < 32 || env.JWT_REFRESH_SECRET.length < 32) { console.error('JWT secrets too short'); process.exit(1); }
env.origins = env.ALLOWED_ORIGINS.split(',').map((s) => s.trim());
if (process.env.RENDER_EXTERNAL_URL) env.origins.push(process.env.RENDER_EXTERNAL_URL);
const list = (v) => v.split(',').map((s) => s.trim()).filter(Boolean);
env.ssoApps = Object.fromEntries(list(env.EMBED_ORIGINS).map((o) => [o, ['email', 'phone']]));
for (const entry of (process.env.SSO_APPS || '').split(';')) {
  const [origin, scopes = ''] = entry.trim().split('=');
  if (origin) env.ssoApps[origin] = list(scopes);
}
module.exports = env;
