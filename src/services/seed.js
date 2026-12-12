const { insertUser } = require('../utils/ids');
const crypto = require('crypto');
const env = require('../config/env');
const { col } = require('../db/mongo');
const { hashPassword } = require('../utils/security');
const email = require('./email.service');
// Converts accounts created with the old long IDs to 6-digit IDs.
async function migrateIds() {
  for (const u of await col('users').find({}).toArray()) {
    if (/^\d{6}$/.test(u.userId)) continue;
    let userId;
    do userId = String(crypto.randomInt(100000, 1000000)); while (await col('users').findOne({ userId }));
    await col('users').updateOne({ userId: u.userId }, { $set: { userId } });
    for (const c of ['sessions', 'qr_tokens', 'otps']) await col(c).deleteMany({ userId: u.userId });
    console.log(u.role === 'admin' ? `New admin ID: ${userId}` : 'Converted one account ID');
    await email.send(u.email, 'Your new B.Y PRO account ID', `Your new account ID: ${userId}`);
  }
}
module.exports = async function seedAdmin() {
  await migrateIds();
  if (await col('users').findOne({ role: 'admin' })) return console.log('Admin already exists, skipping');
  if (env.ADMIN_SEED_PASSWORD.length < 15) throw new Error('ADMIN_SEED_PASSWORD too short');
    const mail = env.ADMIN_SEED_EMAIL.toLowerCase();
  const userId = await insertUser({ name: 'Admin', email: mail, passwordHash: await hashPassword(env.ADMIN_SEED_PASSWORD), role: 'admin', status: 'active', emailVerified: true, failedLoginCount: 0, createdAt: new Date() });
  console.log('Admin created. ID:', userId);
  await email.send(mail, 'B.Y PRO admin account', `Your admin ID: ${userId}`);
};
