# BY PRO SSO
## Register an app (Render environment)
`SSO_APPS=https://app1.com=email,phone;https://app2.com=email,edit_name,edit_avatar`
Every app gets ID, name and photo. Extras: email, phone, edit_name, edit_avatar. Unlisted EMBED_ORIGINS get email and phone, read only. No app can delete accounts or reach passwords.

## Use
    <script src="https://YOUR-ACCOUNTS.onrender.com/bypro-auth.js"></script>
    const sso = new BYPROAuth({ apiBase: 'https://YOUR-ACCOUNTS.onrender.com', onLogin: (user) => {} });
    sso.show();
Methods: show, hide, getUser, updateName(name), updateAvatar(file), getToken, isAuthenticated, logout, destroy. The token lasts 30 minutes.

## App servers
Send getToken() to your server, which calls `GET /api/v1/sso/me` with `Authorization: Bearer <token>`. Your server MUST check that `app` in the reply equals its own origin, and key its records on `userId`.
