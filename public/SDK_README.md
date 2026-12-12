# BYPRO Auth SDK
1. Add your app origin to `EMBED_ORIGINS` (and to `ALLOWED_ORIGINS` for getCurrentUser).
2. Load `<APP_URL>/bypro-auth.js`, then `new BYPROAuth({ apiBase, onLogin, onLogout })`.
Methods: show, hide, logout (local only), getCurrentUser, isAuthenticated, destroy.
The access token lasts 15 minutes; on expiry call show() again. An app with its own server must validate the token by calling `GET /api/v1/auth/me` from that server with `Authorization: Bearer <token>`. Never share JWT secrets with apps.
