# Making REHANVIP AI reachable 24/7 from anywhere

> **Deployed:** <https://rehanvip-ai.onrender.com> via the free Render Blueprint from branch
> `rehanvip-ai` of `mdrehanyt286-blip/Notepad`. Health: `/api/health`. The APK is built with this
> URL. Free tier sleeps on inactivity and has ephemeral storage — see Path B for always-on.

Phone-only mode (`scripts/serve-24x7.sh`) works while the phone is on, but the app is only on
`127.0.0.1`. For a public, stable URL there are two practical paths. Pick one; the frontend and APK
both read the backend URL from configuration, so no code changes are needed.

---

## Path A — Cloudflare Tunnel (no VPS, recommended for this project)

The Node backend keeps running on the phone (already set up). Cloudflare gives it a public HTTPS
hostname. Phone must stay powered, but no cloud VM or card is needed.

1. Create a free Cloudflare account and add a domain to Cloudflare.
2. Install `cloudflared` on this device (Termux):
   ```bash
   pkg install -y cloudflared || curl -L -o cloudflared \
     https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-arm64
   ```
3. Authenticate and create the tunnel:
   ```bash
   cloudflared tunnel login
   cloudflared tunnel create rehanvip
   ```
4. Copy `deploy/cloudflared/config.yml.example` to `~/.cloudflared/config.yml`, replace the
   tunnel UUID and hostname (`ai.example.com`), then add DNS:
   ```bash
   cloudflared tunnel route dns rehanvip ai.example.com
   ```
5. Run it in background with the existing supervisor (append to `scripts/serve-24x7.sh`):
   ```bash
   nohup cloudflared tunnel --config ~/.cloudflared/config.yml run rehanvip \
     >> ~/rehanvip/server/data/cloudflared.log 2>&1 &
   ```
6. Set `ALLOWED_ORIGINS=https://ai.example.com` and `FRONTEND_URL=https://ai.example.com` in `.env`.
7. Rebuild the APK with the public URL:
   ```bash
   APP_URL=https://ai.example.com bash android/build.sh
   bash scripts/install-apk.sh
   ```
   (Or just open the installed app, tap the offline screen URL field and enter the public URL once.)

**Pros:** free, no server to rent, same SQLite data on the phone. **Cons:** phone must stay on;
Android battery optimisation can still pause the tunnel.

---

## Path B — Real cloud host (backend off the phone)

Use `deploy/render.yaml` (Render), `deploy/fly.toml` or `deploy/railway.json`.

- Push `rehanvip/` to a Git repo (the workspace is not a git repo yet).
- Create the web service from the config file; set the env vars from `.env.example`.
- **Persistent data:** `deploy/render.yaml` is free but ephemeral — SQLite data is lost on
  restart. For real use deploy `deploy/render-paid.yaml` (adds a 1 GB disk) or use the Fly volume
  in `deploy/fly.toml`. Railway needs a volume added in the dashboard.

Quick commands once you have the CLI installed and a git remote:

```bash
# Render: push repo, import deploy/render.yaml (or render-paid.yaml) in the dashboard.

# Fly.io
fly launch --config deploy/fly.toml --no-deploy
fly volumes create rehanvip_data --region sin --size 1
fly secrets set SECRET_KEY="$(openssl rand -hex 32)" ADMIN_EMAIL=you@example.com ADMIN_PASSWORD='strong-pass'
fly secrets set OPENROUTER_API_KEY='...' ALLOWED_ORIGINS='https://rehanvip-ai.fly.dev'
fly deploy --config deploy/fly.toml

# Railway (after linking the repo)
railway up
railway variables set SECRET_KEY="$(openssl rand -hex 32)" ADMIN_EMAIL=you@example.com ADMIN_PASSWORD='strong-pass'
railway variables set OPENROUTER_API_KEY='...' ALLOWED_ORIGINS='https://your-app.up.railway.app'
```
- Set `ALLOWED_ORIGINS` and `FRONTEND_URL` to the public backend URL.
- Deploy the frontend separately (Vercel/Netlify) with build env:
  `VITE_API_URL=https://your-backend.example.com`.
- Rebuild the APK with `APP_URL=https://your-backend.example.com`.

**Pros:** truly 24/7, independent of phone. **Cons:** needs an account and usually a card for
always-on/persistent storage.

---

## After either path

Verify from another device/browser:

```bash
curl https://YOUR_URL/api/health
```

Expected: `{"status":"ok","name":"REHANVIP AI", ...}`.

Then open the UI, register/login, connect at least one provider in **Tools**, and test chat.
Secrets stay server-side; never put provider keys in the frontend or APK.
