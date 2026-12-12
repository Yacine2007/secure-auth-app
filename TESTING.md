# Testing (after deployment)
    U=https://YOUR-APP.onrender.com
    curl -I $U/login.html                        # CSP, HSTS, nosniff
    curl -i $U/api/v1/admin/accounts             # 401
    curl -i -X POST $U/api/v1/auth/login -H 'Origin: https://evil.example'   # 403
    curl -i $U/.env                              # 404
    for i in $(seq 11); do curl -s -o /dev/null -w '%{http_code}\n' -X POST $U/api/v1/auth/login -H "Origin: $U" -H 'Content-Type: application/json' -d '{}'; done   # last: 429
Manual: files over 5MB or SVG are rejected (400); a name like `<img src=x onerror=alert(1)>` shows as text; a QR code cannot be used twice; passwordHash starts with `$argon2id$`.
