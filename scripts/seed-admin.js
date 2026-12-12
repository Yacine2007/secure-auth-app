const env = require('../src/config/env');
const { fetchSecret } = require('../src/config/secrets');
const { connect } = require('../src/db/mongo');
(async () => {
  await connect(await fetchSecret(env.MONGO_SECRETS_PATH, 'MONGODB_URI'));
  await require('../src/services/seed')(); process.exit(0);
})().catch((e) => { console.error(e.message); process.exit(1); });
