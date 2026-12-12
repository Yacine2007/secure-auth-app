const env = require('./config/env');
const { fetchSecret } = require('./config/secrets');
const { connect } = require('./db/mongo');
(async () => {
  await connect(await fetchSecret(env.MONGO_SECRETS_PATH, 'MONGODB_URI'));
  env.imgbbKey = await fetchSecret(env.IMGBB_SECRETS_PATH, 'IMGBB_API_KEY');
  await require('./services/seed')();
  require('./app').listen(Number(env.PORT), '0.0.0.0', () => console.log('B.Y PRO Accounts listening'));
})().catch((e) => { console.error('Startup failed:', e.name, e.response?.status || ''); process.exit(1); });
