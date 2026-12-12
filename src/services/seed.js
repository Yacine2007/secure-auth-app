const { ulid } = require('ulid');
const env = require('../config/env');
const { col } = require('../db/mongo');
const { hashPassword } = require('../utils/security');
const email = require('./email.service');
module.exports = async function seedAdmin() {
  if (await col('users').findOne({ role: 'admin' })) return console.log('Admin already exists, skipping');
  if (env.ADMIN_SEED_PASSWORD.length < 15) throw new Error('ADMIN_SEED_PASSWORD too short');
  const userId = ulid();
  const mail = env.ADMIN_SEED_EMAIL.toLowerCase();
  await col('users').insertOne({ userId, name: 'Admin', email: mail, passwordHash: await hashPassword(env.ADMIN_SEED_PASSWORD), role: 'admin', status: 'active', emailVerified: true, failedLoginCount: 0, createdAt: new Date() });
  console.log('Admin created. ID:', userId);
  await email.send(mail, 'B.Y PRO admin account', `Your admin ID: ${userId}`);
};
