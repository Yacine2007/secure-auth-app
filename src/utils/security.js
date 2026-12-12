const crypto = require('crypto');
const argon2 = require('argon2');
const axios = require('axios');
const OPTS = { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 };
const sha256 = (v) => crypto.createHash('sha256').update(v).digest('hex');
const safeEqual = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
const hashPassword = (p) => argon2.hash(p, OPTS);
// HIBP's range API is defined on SHA-1; it is not used for authentication here.
async function isBreached(password) {
  const h = crypto.createHash('sha1').update(password).digest('hex').toUpperCase();
  try {
    const { data } = await axios.get(`https://api.pwnedpasswords.com/range/${h.slice(0, 5)}`, { timeout: 5000, headers: { 'Add-Padding': 'true' } });
    return data.split('\n').some((l) => { const [s, n] = l.trim().split(':'); return s === h.slice(5) && Number(n) > 0; });
  } catch { console.warn('HIBP unavailable (fail-open)'); return false; }
}
module.exports = { argon2, OPTS, sha256, safeEqual, hashPassword, isBreached };
