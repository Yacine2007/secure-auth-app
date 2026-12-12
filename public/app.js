const $ = (s) => document.querySelector(s);
const page = document.body.dataset.page;
const say = (t) => { $('#msg').textContent = t || ''; };
const embed = new URLSearchParams(location.search).get('embed');
async function api(path, body, method = body ? 'POST' : 'GET', retry = true) {
  const res = await fetch('/api/v1' + path, { method, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (sessionStorage.bypro || '') }, body: body && JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && retry && ['welcome', 'admin'].includes(page)) {
    const r = await fetch('/api/v1/auth/refresh', { method: 'POST' });
    if (!r.ok) { location.href = 'login.html'; throw data; }
    sessionStorage.bypro = (await r.json()).accessToken;
    return api(path, body, method, false);
  }
  if (!res.ok) throw data;
  return data;
}
const errorText = (e) => e.issues?.map((i) => i.field + ': ' + i.message).join(' | ') || e.error || 'Request failed';
const run = (f) => async (ev) => { ev?.preventDefault(); say(); try { await f(); } catch (e) { say(errorText(e)); } };
async function loggedIn(token) {
  sessionStorage.bypro = token;
  if (embed && window.parent !== window) {
    const { embed: allowed } = await api('/config');
    if (allowed.includes(embed)) return window.parent.postMessage({ type: 'BYPRO_LOGIN', accessToken: token }, embed);
  }
  location.href = 'welcome.html';
}
const form = $('form');
if (form) form.onsubmit = run(async () => {
  const b = Object.fromEntries([...new FormData(form)].filter(([, v]) => v));
  if (page === 'login') return loggedIn((await api('/auth/login', b)).accessToken);
  if (page === 'signup') { b.acceptTerms = form.acceptTerms.checked; await api('/auth/signup', b); location.href = 'verify-email.html?email=' + encodeURIComponent(b.email); }
  if (page === 'verify-email') { const r = await api('/auth/verify-email', b); alert('Verified. Your account ID: ' + r.userId); location.href = 'login.html'; }
});
if (page === 'verify-email') form.email.value = new URLSearchParams(location.search).get('email') || '';
if (page === 'signup') form.password.oninput = () => { const l = form.password.value.length; $('#meter').textContent = l < 15 ? `${15 - l} more characters needed` : l < 20 ? 'Good' : 'Strong'; };
if (page === 'verify-email') $('#resend').onclick = run(async () => { await api('/auth/resend-otp', { email: form.email.value }); say('If the account is awaiting verification, a code was sent'); });
if (page === 'login') {
  $('#show').onchange = (e) => { form.password.type = e.target.checked ? 'text' : 'password'; };
  $('#qr').onchange = run(async () => {
    const img = await createImageBitmap($('#qr').files[0]);
    const k = Math.min(1, 1200 / Math.max(img.width, img.height));
    const c = document.createElement('canvas'); c.width = img.width * k; c.height = img.height * k;
    const x = c.getContext('2d'); x.drawImage(img, 0, 0, c.width, c.height);
    const code = jsQR(x.getImageData(0, 0, c.width, c.height).data, c.width, c.height);
    if (!code?.data.startsWith('BYPRO-QR:')) return say('Invalid QR code');
    await loggedIn((await api('/auth/qr-login', { token: code.data.slice(9) })).accessToken);
  });
}
if (page === 'forgot-password') $('#fid').oninput = (e) => { $('#wa').href = 'https://wa.me/213795082763?text=' + encodeURIComponent('Hi, I forgot my B.Y PRO password for account ID: ' + e.target.value); };
if (page === 'welcome') {
  const gen = run(async () => { const r = await api('/auth/qr/generate', {}); $('#qrimg').src = $('#save').href = r.qrDataUrl; });
  run(async () => { const { user } = await api('/auth/me'); $('#uid').textContent = user.userId; $('#adm').hidden = user.role !== 'admin'; if (user.avatarUrl) $('#av').src = user.avatarUrl; await gen(); })();
  $('#gen').onclick = gen;
  $('#photo').onchange = run(async () => {
    const f = new FormData(); f.append('avatar', $('#photo').files[0]);
    const res = await fetch('/api/v1/auth/avatar', { method: 'POST', headers: { Authorization: 'Bearer ' + sessionStorage.bypro }, body: f });
    const d = await res.json(); if (!res.ok) throw d; $('#av').src = d.url;
  });
  $('#chg').onclick = run(async () => { await api('/auth/change-password', { oldPassword: $('#old').value, newPassword: $('#new').value }); sessionStorage.clear(); location.href = 'login.html'; });
  $('#copy').onclick = () => navigator.clipboard.writeText($('#uid').textContent);
  $('#out').onclick = run(async () => { await api('/auth/logout-all', {}); sessionStorage.clear(); location.href = 'login.html'; });
}
if (page === 'admin') {
  let n = 1, timer;
  const load = run(async () => {
    const d = await api(`/admin/accounts?page=${n}&q=${encodeURIComponent($('#q').value)}`);
    const s = d.stats; $('#stats').textContent = `Total ${s.total} · Active ${s.active} · Blocked ${s.blocked} · Locked ${s.locked}`;
    $('#rows').replaceChildren(...d.accounts.map((a) => {
      const tr = document.createElement('tr');
      for (const v of [a.name, a.email, a.userId, a.status]) tr.insertCell().textContent = v;
      const td = tr.insertCell();
      const act = (label, fn) => { const b = document.createElement('button'); b.textContent = label; b.onclick = run(async () => { if (!confirm(label + ' ' + a.name + '?')) return; await fn(); await load(); }); td.append(b); };
      const off = ['blocked', 'locked'].includes(a.status);
      act(off ? 'Unblock' : 'Block', () => api(`/admin/accounts/${a.userId}/block`, { blocked: !off }));
      const ed = document.createElement('button'); ed.textContent = 'Edit'; ed.onclick = run(async () => { const name = prompt('New name', a.name); if (name) { await api(`/admin/accounts/${a.userId}/edit`, { name }); await load(); } }); td.append(ed);
      act('Delete', () => api(`/admin/accounts/${a.userId}`, undefined, 'DELETE'));
      return tr;
    }));
  });
  $('#q').oninput = () => { clearTimeout(timer); timer = setTimeout(() => { n = 1; load(); }, 300); };
  $('#prev').onclick = () => { n = Math.max(1, n - 1); load(); };
  $('#next').onclick = () => { n++; load(); };
  $('#log').onclick = run(async () => { $('#events').textContent = (await api('/admin/audit-log')).events.map((e) => `${e.at} ${e.event} ${e.userId || ''}`).join('\n'); });
  load();
}
