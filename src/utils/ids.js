const crypto = require('crypto');
const { col } = require('../db/mongo');
// 6-digit IDs; the unique index on userId guarantees no two accounts share one.
async function insertUser(user) {
  for (let i = 0; i < 20; i++) {
    const userId = String(crypto.randomInt(100000, 1000000));
    try { await col('users').insertOne({ ...user, userId }); return userId; }
    catch (e) { if (e.code !== 11000 || !e.keyPattern?.userId) throw e; }
  }
  throw new Error('Could not allocate an account ID');
}
module.exports = { insertUser };
