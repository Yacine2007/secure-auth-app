const { MongoClient } = require('mongodb');
let db;
async function connect(uri) {
  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 10000 });
  await client.connect();
  db = client.db('bypro');
  await Promise.all([
    db.collection('users').createIndex({ userId: 1 }, { unique: true }),
    db.collection('users').createIndex({ email: 1 }, { unique: true }),
    db.collection('sessions').createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    db.collection('sessions').createIndex({ refreshHash: 1 }),
    db.collection('sessions').createIndex({ usedHashes: 1 }),
    db.collection('otps').createIndex({ userId: 1 }, { unique: true }),
    db.collection('otps').createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    db.collection('qr_tokens').createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
  ]);
}
const col = (name) => db.collection(name);
module.exports = { connect, col };
