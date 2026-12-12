// BYPRO SSO. The app only ever receives a limited, app-specific token.
window.BYPROAuth = class {
  constructor({ apiBase, onLogin = () => {}, onLogout = () => {}, onError = () => {} }) {
    Object.assign(this, { base: new URL(apiBase).origin, onLogin, onLogout, onError });
    this.listener = async (e) => {
      if (e.origin !== this.base || !this.box || e.source !== this.frame.contentWindow) return;
      if (e.data?.type !== 'BYPRO_LOGIN' || typeof e.data.token !== 'string') return;
      sessionStorage.setItem('bypro_app', e.data.token); this.hide();
      const user = await this.getUser(); if (user) this.onLogin(user);
    };
    addEventListener('message', this.listener);
  }
  show() {
    this.hide();
    this.box = document.createElement('div');
    this.box.style.cssText = 'position:fixed;inset:0;z-index:999999;background:#000';
    this.frame = document.createElement('iframe');
    this.frame.allow = 'camera';
    this.frame.src = `${this.base}/login.html?embed=${encodeURIComponent(location.origin)}`;
    this.frame.style.cssText = 'width:100%;height:100%;border:0';
    const close = document.createElement('button');
    close.textContent = '×'; close.setAttribute('aria-label', 'Close');
    close.style.cssText = 'position:absolute;top:10px;right:14px;font-size:28px;background:none;border:0;color:#fff;cursor:pointer';
    close.onclick = () => this.hide();
    this.box.append(this.frame, close); document.body.append(this.box);
  }
  hide() { this.box?.remove(); this.box = null; }
  async request(path, options = {}) {
    const res = await fetch(`${this.base}/api/v1/sso/${path}`, { ...options, headers: { ...options.headers, Authorization: 'Bearer ' + this.getToken() } });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401) this.logout();
    if (!res.ok) { const err = new Error(data.error || 'Request failed'); this.onError(err); throw err; }
    return data;
  }
  getToken() { return sessionStorage.getItem('bypro_app') || ''; }
  isAuthenticated() { return !!this.getToken(); }
  async getUser() { if (!this.getToken()) return null; try { return (await this.request('me')).user; } catch { return null; } }
  updateName(name) { return this.request('name', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name }) }); }
  updateAvatar(file) { const f = new FormData(); f.append('avatar', file); return this.request('avatar', { method: 'POST', body: f }); }
  logout() { if (!this.getToken()) return; sessionStorage.removeItem('bypro_app'); this.onLogout(); }
  destroy() { this.hide(); removeEventListener('message', this.listener); }
};
