const $ = (s) => document.querySelector(s);
const page = document.body.dataset.page;
const say = (t) => { $('#msg').textContent = t || ''; };

/* ---------- Loading overlay (created dynamically) ---------- */
const loadingEl = document.createElement('div');
loadingEl.id = 'loading';
loadingEl.className = 'loading-overlay';
loadingEl.innerHTML =
  '<div class="loading-spinner"></div>' +
  '<div class="loading-text">Please wait<span class="dots"><span>.</span><span>.</span><span>.</span></span></div>';
document.body.appendChild(loadingEl);
const showLoading = () => loadingEl.classList.add('open');
const hideLoading = () => loadingEl.classList.remove('open');

// In-page replacements for the browser's own dialogs and validation bubbles.
if ($('#copy')) $('#copy').onclick = async () => { await navigator.clipboard.writeText($('#uid').textContent); $('#copy').textContent = 'Copied'; };
const invalid = (f) => say(`${f.closest('label')?.firstChild.textContent.trim() || 'This box'}: ${f.validity.valueMissing ? 'required' : f.validationMessage}`);
document.querySelectorAll('form').forEach((f) => { f.noValidate = true; });
function ask(message, value) {
  return new Promise((done) => {
    const box = document.createElement('div'); box.className = 'modal open'; box.style.zIndex = 10001;
    const card = document.createElement('div'); card.className = 'modal-content';
    const text = document.createElement('p'); text.textContent = message;
    const input = document.createElement('input'); input.value = value || ''; input.hidden = value === undefined;
    const row = document.createElement('div'); row.className = 'modal-actions';
    for (const [label, ok] of [['Cancel', false], ['OK', true]]) {
      const b = document.createElement('button'); b.type = 'button'; b.textContent = label;
      b.onclick = () => { box.remove(); done(ok && (value === undefined || input.value.trim())); };
      row.append(b);
    }
    card.append(text, input, row); box.append(card); document.body.append(box);
  });
}

const embed = new URLSearchParams(location.search).get('embed');

async function api(path, body, method = body ? 'POST' : 'GET', retry = true) {
  const res = await fetch('/api/v1' + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      Authorization: 'Bearer ' + (sessionStorage.bypro || ''),
    },
    body: body && JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && retry && sessionStorage.bypro && !/\/auth\/(login|qr-login)/.test(path)) {
    const r = await fetch('/api/v1/auth/refresh', { method: 'POST' });
    if (!r.ok) { sessionStorage.clear(); location.href = 'login.html'; throw data; }
    sessionStorage.bypro = (await r.json()).accessToken;
    return api(path, body, method, false);
  }
  if (!res.ok) throw { error: `Request failed (${res.status})`, ...data };
  return data;
}

const errorText = (e) =>
  (e.issues?.map((i) => i.field + ': ' + i.message).join(' | ')) ||
  e.error ||
  e.message ||
  'Request failed';

const run = (f) => async (ev) => {
  ev?.preventDefault();
  say();
  showLoading();
  try {
    await f();
  } catch (e) {
    say(errorText(e));
  } finally {
    hideLoading();
  }
};

async function loggedIn(token) {
  sessionStorage.bypro = token;
  if (embed && window.parent !== window) {
    const r = await api('/sso/token', { app: embed });
    return window.parent.postMessage({ type: 'BYPRO_LOGIN', token: r.token }, embed);
  }
  await showAccount();
}

async function showAccount() {
  const { user } = await api('/auth/me');
  $('#loginBox').hidden = true; $('#account').hidden = false;
  $('#hello').textContent = `Welcome, ${user.name} (${user.email})`;
  $('#uid').textContent = user.userId;
  $('#adm').hidden = user.role !== 'admin';
  if (user.avatarUrl) { $('#av').src = user.avatarUrl; $('#av').hidden = false; }
}

/* ---------- Form submit (login / signup / verify) ---------- */
const form = $('form');
if (form) form.onsubmit = run(async () => {
  const bad = [...form.querySelectorAll('input')].find((f) => !f.checkValidity());
  if (bad) return invalid(bad);
  const b = Object.fromEntries([...new FormData(form)].filter(([, v]) => v));
  if (page === 'login') return loggedIn((await api('/auth/login', b)).accessToken);
  if (page === 'signup') {
    b.acceptTerms = form.acceptTerms.checked;
    await api('/auth/signup', b);
    location.href = 'verify-email.html?email=' + encodeURIComponent(b.email);
  }
  if (page === 'verify-email') {
    const r = await api('/auth/verify-email', b);
    $('#verifyBox').hidden = true; $('#done').hidden = false;
    $('#uid').textContent = r.userId;
    $('#qrimg').src = $('#save').href = r.qrDataUrl;
  }
});

if (page === 'verify-email') form.email.value = new URLSearchParams(location.search).get('email') || '';

/* ---------- Signup: password meter + WIZARD ---------- */
if (page === 'signup') {
  form.password.oninput = () => {
    const l = form.password.value.length;
    $('#meter').textContent =
      l < 15 ? `${15 - l} more characters needed` : l < 20 ? 'Good' : 'Strong';
  };

  const steps = [...document.querySelectorAll('.step')];
  const btnNext = $('#next');
  const btnBack = $('#back');
  const btnSubmit = $('#submitBtn');
  const fill = $('#stepsFill');
  const stepLabel = $('#stepLabel');
  let current = 1;

  const showStep = (n) => {
    current = n;
    steps.forEach((s, i) => { s.hidden = i !== n - 1; });
    fill.style.width = (n / steps.length) * 100 + '%';
    stepLabel.textContent = `Step ${n} of ${steps.length}`;
    btnBack.hidden = n === 1;
    btnNext.hidden = n === steps.length;
    btnSubmit.hidden = n !== steps.length;
  };

  const validateStep = () => {
    const fields = steps[current - 1].querySelectorAll('input[required]');
    for (const f of fields) {
      if (!f.checkValidity()) { invalid(f); return false; }
    }
    return true;
  };

  btnNext.onclick = () => { say(); if (validateStep()) showStep(current + 1); };
  btnBack.onclick = () => showStep(current - 1);

  form.onkeydown = (e) => { if (e.key === 'Enter' && current < steps.length) { e.preventDefault(); btnNext.click(); } };
  const match = () => form.passwordConfirm.setCustomValidity(form.passwordConfirm.value === form.password.value ? '' : 'Passwords do not match');
  form.passwordConfirm.addEventListener('input', match);
  form.password.addEventListener('input', match);

  const terms = $('#termsModal');
  const toggleTerms = (show) => { terms.classList.toggle('open', show); document.body.style.overflow = show ? 'hidden' : ''; };
  $('#openTerms').onclick = () => toggleTerms(true);
  $('#closeTerms').onclick = $('#termsCloseBtn').onclick = () => toggleTerms(false);
  terms.onclick = (e) => { if (e.target === terms) toggleTerms(false); };

  showStep(1);
}

/* ---------- Verify email: resend ---------- */
if (page === 'verify-email') $('#resend').onclick = run(async () => {
  await api('/auth/resend-otp', { email: form.email.value });
  say('If the account is awaiting verification, a code was sent');
});

/* ---------- Login: show password + QR popup ---------- */
if (page === 'login') {
  $('#show').onchange = (e) => {
    form.password.type = e.target.checked ? 'text' : 'password';
  };

  const qrModal = $('#qrModal');
  const qrChoice = $('#qrChoice');
  const qrCameraPanel = $('#qrCameraPanel');
  const qrUploadPanel = $('#qrUploadPanel');
  const qrVideo = $('#qrVideo');
  const qrFile = $('#qrFile');
  const qrMsg = $('#qrMsg');
  let stream = null;

  const closeQr = () => {
    qrModal.classList.remove('open');
    qrChoice.hidden = false;
    qrCameraPanel.hidden = true;
    qrUploadPanel.hidden = true;
    if (stream) { stream.getTracks().forEach((t) => t.stop()); stream = null; }
    qrVideo.srcObject = null;
  };

  const decodeQr = async (source) => {
    let src, w, h;
    if (source instanceof HTMLCanvasElement) {
      src = source; w = source.width; h = source.height;
    } else {
      const bmp = await createImageBitmap(source);
      src = bmp; w = bmp.width; h = bmp.height;
    }
    const k = Math.min(1, 1200 / Math.max(w, h));
    const c = document.createElement('canvas');
    c.width = w * k;
    c.height = h * k;
    const ctx = c.getContext('2d');
    ctx.drawImage(src, 0, 0, c.width, c.height);
    const code = jsQR(
      ctx.getImageData(0, 0, c.width, c.height).data,
      c.width,
      c.height
    );
    if (!code?.data.startsWith('BYPRO-QR:')) throw new Error('Invalid QR code');
    await loggedIn(
      (await api('/auth/qr-login', { token: code.data.slice(9) })).accessToken
    );
  };

  $('#qrBtn').onclick = () => {
    qrMsg.textContent = '';
    qrChoice.hidden = false;
    qrCameraPanel.hidden = true;
    qrUploadPanel.hidden = true;
    qrModal.classList.add('open');
  };

  $('#qrClose').onclick = closeQr;
  qrModal.addEventListener('click', (e) => { if (e.target === qrModal) closeQr(); });

  $('#qrCameraBtn').onclick = async () => {
    qrMsg.textContent = '';
    qrChoice.hidden = true;
    qrCameraPanel.hidden = false;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      qrVideo.srcObject = stream;
    } catch (e) {
      qrChoice.hidden = false;
      qrCameraPanel.hidden = true;
      qrMsg.textContent = 'Camera access denied';
    }
  };

  $('#qrCapture').onclick = run(async () => {
    if (!stream) return;
    const c = document.createElement('canvas');
    c.width = qrVideo.videoWidth;
    c.height = qrVideo.videoHeight;
    c.getContext('2d').drawImage(qrVideo, 0, 0);
    closeQr();
    await decodeQr(c);
  });

  $('#qrUploadBtn').onclick = () => {
    qrMsg.textContent = '';
    qrChoice.hidden = true;
    qrUploadPanel.hidden = false;
  };

  qrFile.onchange = run(async () => {
    const file = qrFile.files[0];
    qrFile.value = '';
    if (!file) return;
    closeQr();
    await decodeQr(file);
  });
}

/* ---------- Forgot password ---------- */
if (page === 'forgot-password') {
  $('#fid').oninput = (e) => {
    $('#wa').href =
      'https://wa.me/213795082763?text=' +
      encodeURIComponent('Hi, I forgot my B.Y PRO password for account ID: ' + e.target.value);
  };
}

/* ---------- My account ---------- */
if (page === 'login') {
  $('#gen').onclick = run(async () => {
    const r = await api('/auth/qr/generate', {});
    $('#qrimg').src = $('#save').href = r.qrDataUrl;
    $('#qrbox').hidden = false;
  });
  $('#photo').onchange = run(async () => {
    const f = new FormData();
    f.append('avatar', $('#photo').files[0]);
    const res = await fetch('/api/v1/auth/avatar', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + sessionStorage.bypro },
      body: f,
    });
    const d = await res.json();
    if (!res.ok) throw d;
    $('#av').src = d.url; $('#av').hidden = false;
  });
  $('#chg').onclick = run(async () => {
    await api('/auth/change-password', {
      oldPassword: $('#old').value,
      newPassword: $('#new').value,
    });
    sessionStorage.clear();
    location.href = 'login.html';
  });
  $('#out').onclick = run(async () => {
    await api('/auth/logout-all', {});
    sessionStorage.clear();
    location.href = 'login.html';
  });
  $('#logoutBtn').onclick = run(async () => {
    await api('/auth/logout', {});
    sessionStorage.clear();
    location.href = 'login.html';
  });
  // Restore an existing session (not inside an embedding app).
  if (!embed) (async () => {
    try {
      if (!sessionStorage.bypro) sessionStorage.bypro = (await api('/auth/refresh', {})).accessToken;
      await showAccount();
    } catch { sessionStorage.removeItem('bypro'); }
  })();
}

/* ---------- Admin ---------- */
if (page === 'admin') {
  let n = 1, timer;
  const load = run(async () => {
    const d = await api(`/admin/accounts?page=${n}&q=${encodeURIComponent($('#q').value)}`);
    const s = d.stats;
    $('#stats').textContent = `Total ${s.total} · Active ${s.active} · Blocked ${s.blocked} · Locked ${s.locked}`;
    $('#rows').replaceChildren(...d.accounts.map((a) => {
      const tr = document.createElement('tr');
      for (const v of [a.name, a.email, a.userId, a.status])
        tr.insertCell().textContent = v;
      const td = tr.insertCell();
      const act = (label, fn) => {
        const b = document.createElement('button');
        b.textContent = label;
        b.onclick = run(async () => {
          if (!(await ask(label + ' ' + a.name + '?'))) return;
          await fn();
          await load();
        });
        td.append(b);
      };
      const off = ['blocked', 'locked'].includes(a.status);
      act(off ? 'Unblock' : 'Block', () =>
        api(`/admin/accounts/${a.userId}/block`, { blocked: !off }));
      const ed = document.createElement('button');
      ed.textContent = 'Edit';
      ed.onclick = run(async () => {
        const name = await ask('New name', a.name);
        if (name) {
          await api(`/admin/accounts/${a.userId}/edit`, { name });
          await load();
        }
      });
      td.append(ed);
      act('Delete', () => api(`/admin/accounts/${a.userId}`, undefined, 'DELETE'));
      return tr;
    }));
  });
  $('#q').oninput = () => {
    clearTimeout(timer);
    timer = setTimeout(() => { n = 1; load(); }, 300);
  };
  $('#prev').onclick = () => { n = Math.max(1, n - 1); load(); };
  $('#next').onclick = () => { n++; load(); };
  $('#log').onclick = run(async () => {
    $('#events').textContent = (await api('/admin/audit-log')).events
      .map((e) => `${e.at} ${e.event} ${e.userId || ''}`).join('\n');
  });
  load();
}