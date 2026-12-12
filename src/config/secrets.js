const axios = require('axios');
const env = require('./env');
async function fetchSecret(path, key) {
  const { data } = await axios.get(`https://raw.githubusercontent.com/${env.MONGO_SECRETS_REPO}/main/${path}`, {
    headers: { Authorization: `token ${env.GITHUB_TOKEN}` }, timeout: 15000, maxContentLength: 4096, maxRedirects: 0, responseType: 'text',
  });
  const text = String(data).trim();
  const line = text.split(/\r?\n/).find((l) => l.startsWith(`${key}=`));
  const value = (line ? line.slice(key.length + 1) : text).trim().replace(/^["']|["']$/g, '');
  if (!value || /\s/.test(value)) throw new Error(`Bad secret file for ${key}`);
  return value;
}
module.exports = { fetchSecret };
