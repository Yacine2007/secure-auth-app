const axios = require('axios');
const env = require('../config/env');
const send = (to, subject, textContent) => axios.post('https://api.brevo.com/v3/smtp/email',
  { sender: { email: env.EMAIL_FROM, name: env.EMAIL_FROM_NAME }, to: [{ email: to }], subject, textContent },
  { headers: { 'api-key': env.BREVO_API_KEY }, timeout: 15000 })
  .catch((e) => console.error('Email failed, status', e.response?.status || e.code));
module.exports = { send };
