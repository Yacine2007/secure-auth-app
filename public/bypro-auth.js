// Usage: new BYPROAuth({ apiBase, onLogin(token) }).show()  (your origin must be in EMBED_ORIGINS)
window.BYPROAuth = class {
  constructor({ apiBase, onLogin = () => {}, onLogout = () => {} }) {
    this.onLogout = onLogout;
    this.base = new URL(apiBase).origin;
    this.listener = (e) => {
      if (e.origin !== this.base || !this.frame || e.source !== this.frame.contentWindow) return;
      if (e.data?.type !== 'BYPRO_LOGIN' || typeof e.data.accessToken !== 'string') return;
      sessionStorage.setItem('bypro', e.data.accessToken); this.hide(); onLogin(e.data.accessToken);
    };
    addEventListener('message', this.listener);
  }
  show() {
    this.hide();
    this.frame = document.createElement('iframe');
    this.frame.allow = 'camera';
    this.frame.src = `${this.base}/login.html?embed=${encodeURIComponent(location.origin)}`;
    this.frame.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;border:0;z-index:999999';
    document.body.append(this.frame);
  }
  hide() { this.frame?.remove(); this.frame = null; }
  isAuthenticated() { return !!sessionStorage.getItem('bypro'); }
  logout() { sessionStorage.removeItem('bypro'); this.onLogout(); }
  async getCurrentUser() {
    const r = await fetch(`${this.base}/api/v1/auth/me`, { headers: { Authorization: 'Bearer ' + sessionStorage.getItem('bypro') } });
    return r.ok ? (await r.json()).user : null;
  }
  destroy() { this.hide(); removeEventListener('message', this.listener); }
};
