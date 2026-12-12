# Security report
PASS = seen in code and exercised in a local test with an in-memory fake database and stubbed Brevo/ImgBB/HIBP. UNVERIFIED = not tested. Nothing was tested against real Atlas, Brevo, ImgBB, GitHub or Render.
The USCFAiC v2.0 card itself was not provided, only the project prompt, so §0, §1, §14, §16 cannot be assessed.

| § | Status | Evidence |
|---|---|---|
| 2 Passwords | PASS (HIBP, rehash UNVERIFIED) | src/utils/security.js, routes/auth.routes.js |
| 3 Sessions | PASS (idle/absolute expiry UNVERIFIED) | services/auth.service.js |
| 4 Authorization | PASS for tested routes | routes/more.routes.js `need` |
| 5 Input/Output | UNVERIFIED | zod, textContent; not every route uses a strict schema |
| 6 Browser | UNVERIFIED | src/app.js |
| 7 Abuse | UNVERIFIED | rate limits in app.js and routes |
| 8 Crypto | UNVERIFIED | crypto module only |
| 9 Secrets | UNVERIFIED | config/env.js, config/secrets.js |
| 10 Data | FAIL (partial) | no key-redacting logger; audit stores no email |
| 11 Uploads | PASS valid image; rejection UNVERIFIED | routes/extra.routes.js |
| 12 Errors | UNVERIFIED | app.js error handler |
| 13 Supply chain | UNVERIFIED | exact versions + lock; min-release-age needs npm 11.10+ |
| 15 Tests | UNVERIFIED | TESTING.md |

Deviations: Node 22, mongodb 7, zod 4, merged util/service files, single-page signup, automatic admin seeding.
Known advisory: see `npm audit` (cross-spawn, pulled in by argon2).
