const axios = require('axios');
const env = require('../config/env');
const send = (to, subject, textContent) => axios.post('https://api.brevo.com/v3/smtp/email',
  { sender: { email: env.EMAIL_FROM, name: env.EMAIL_FROM_NAME }, to: [{ email: to }], subject, textContent },
  { headers: { 'api-key': env.BREVO_API_KEY }, timeout: 15000 })
  .then(() => { console.log('Email accepted by Brevo'); return true; })
  .catch((e) => { console.error('Email failed:', e.response?.status || e.code, String(e.response?.data?.message || '').replace(/[\r\n]/g, ' ')); return false; });
module.exports = { send };
