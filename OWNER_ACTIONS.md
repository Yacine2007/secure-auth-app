# Owner steps
1. Private repo: `DB/mongodb_params.env` (line `MONGODB_URI=...`) and `img-api/key.env` (the key, or `IMGBB_API_KEY=...`).
2. GitHub fine-grained token: read-only Contents on that repo only.
3. Atlas: allow Render to connect. The free tier has no automatic backups.
4. Brevo: verify the sender email and create an API key.
5. Run `python env_manager.py`. Upload the project to GitHub without `.env`. In Render use "Add from .env".
6. The admin account is created on first start; its ID is in the Render log and emailed to ADMIN_SEED_EMAIL.
7. Stop the old service, delete the old CSV file and revoke the old Google key.
