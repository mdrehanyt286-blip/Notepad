# REHANVIP AI

**YOUR PERSONAL ALL-IN-ONE AI AGENT** · Owner: **REHAN**

🌐 **Live:** [https://rehanvip-ai.onrender.com](https://rehanvip-ai.onrender.com)
(Render free — sleeps after inactivity, first open may take ~30–60 seconds.)

A complete, original, local-first AI agent platform: premium dark UI, real provider integrations, multi-step agent loop, coding workspace, voice, image/video generation, tasks, long-term memory, tools center, manual UPI premium and an owner-only admin panel.

No fake generation results. No secrets in the browser. No paid VPS required.

---

## 1. What is inside

| Module | What it actually does |
| --- | --- |
| **Dashboard** | Live health, usage stats, sessions, tasks, premium status, quick actions |
| **AI Chat** | Streaming SSE replies, multiple sessions, file/PDF/image attachments, agent tool steps, model picker, markdown + code blocks, copy/download, explicit "remember this" |
| **AI Agent Brain** | Plans 1–4 read-only steps (web search, calculator, clock, memory lookup, URL fetch, YouTube), executes them, shows progress, then answers with the real tool results. Sensitive actions need explicit approval |
| **Coding Agent** | Projects with file tree, editor, AI generate/explain/debug/refactor, sandboxed static preview and ZIP export. Untrusted code is **never executed** on the server |
| **Voice** | Microphone → Deepgram/Whisper STT, ElevenLabs TTS with Hindi/English voices, audio playback and chat handoff |
| **Image / Video** | Real OpenAI Images, Replicate or fal.ai calls with polling and local download. Honest `configuration_required` state when no key exists |
| **Task Manager** | Natural-language task creation with AI planning, scheduled tasks, background workers, steps, retry, live SSE events, notifications |
| **Tools Center** | Per-provider API keys encrypted at rest, real connection tests, Google OAuth for Gmail/Calendar, mask + disconnect, per-user usage log |
| **Long-term Memory** | Opt-in consent, create/search/edit/delete, private per user, conversation memories only after explicit approval |
| **Premium** | ₹99 / ₹299 / ₹499 / ₹999 plans, owner-configurable UPI ID + QR, reference submission, manual approval, automatic activation |
| **Admin** | Owner login, users, usage/error/audit logs, provider config, feature flags, model allowlist, payment review, DB backup |

---

## 2. Architecture

```
rehanvip/
├── frontend/              React 18 + TypeScript + Vite + Tailwind
│   └── src/{components,lib,pages}/
├── server/                Node.js 22+ + Express + TypeScript + node:sqlite
│   ├── src/{routes,providers,services}/
│   ├── tests/             node:test integration suites (15 tests)
│   └── data/              SQLite DB, uploads, generated media, workspace
├── ARCHITECTURE.md        full route/adapter contract
├── .env.example           every setting (no real secrets)
├── Dockerfile, docker-compose.yml
└── scripts/dev.sh
```

- Auth: scrypt password hashing + HMAC-signed 30-day tokens (cookie and Bearer).
- Secrets: AES-256-GCM encryption at rest with a key derived from `SECRET_KEY`; browser only sees masked values and connection status.
- Storage: SQLite via built-in `node:sqlite` — zero native modules. Set `DB_PATH` to move it.
- Providers: adapter registry; user key → admin key → environment key; every adapter raises `configuration_required` when missing.
- Background tasks: persisted in SQLite, driven by an async runner with SSE progress.

Full API contract: [`ARCHITECTURE.md`](ARCHITECTURE.md).

---

## 3. Install & run locally

Requirements: **Node.js 22+** (tested on Node 26), **pnpm 10+**, no Python and no database server.

```bash
cd rehanvip
cp .env.example .env
# edit .env: set SECRET_KEY, ADMIN_EMAIL, ADMIN_PASSWORD and at least one AI key

pnpm --dir server install
pnpm --dir frontend install

# one command for both apps:
bash scripts/dev.sh
```

- UI: http://localhost:5173
- API: http://localhost:8000/api/health
- The built UI is also served by the API at http://localhost:8000 after `pnpm --dir frontend build`.

Owner account: on server start, `ADMIN_EMAIL` becomes the owner (password `ADMIN_PASSWORD`). Other users register from the login page. Registration can be disabled with `ALLOW_REGISTRATION=false`.

---

## 3b. Android APK + 24/7 on the phone

The signed WebView APK is in [`android/REHANVIP-AI.apk`](android/README.md). The shipped APK is
built with the live backend URL `https://rehanvip-ai.onrender.com`; it supports microphone, file
upload and back navigation, and shows a setup screen with a **Connect** button if the backend is
not reachable. Rebuild with `APP_URL=http://127.0.0.1:8000 bash android/build.sh` for local-only use.

Install it from this device:

```bash
bash scripts/install-apk.sh
```

Then allow **Install unknown apps** and tap Install. The APK is also copied to
`/sdcard/Download/REHANVIP-AI.apk`, so it can be tapped from Downloads.

Keep the AI online while the phone is on:

```bash
bash scripts/serve-24x7.sh     # detached supervisor + wake lock + auto-restart
bash scripts/stop-24x7.sh      # stop it
```

`serve-24x7.sh` takes a Termux wake lock, starts the API detached from the shell, and restarts it
if it exits. Health: `http://localhost:8000/api/health`.

**Limits of phone-only 24/7:** Android can still kill background processes under memory pressure,
battery optimisation or reboot. For a reboot-proof, internet-reachable AI, deploy the backend to a
host (next step) and rebuild the APK with `APP_URL=https://your-api.example.com`.
The offline screen can also change the URL without rebuilding.

Production-style single process:

```bash
pnpm --dir frontend build
pnpm --dir server start
```

Docker (optional):

```bash
docker compose up -d --build
```

---

## 4. Provider setup

Keys can be set in `.env` (workspace-wide) **or** entered by each user in **Settings / Tools**. A provider is shown as connected only after a live test call succeeds.

| Feature | Provider variable | Where to get it |
| --- | --- | --- |
| Chat (recommended) | `OPENROUTER_API_KEY` | openrouter.ai/keys |
| Chat | `OPENAI_API_KEY` | platform.openai.com/api-keys |
| Chat | `GEMINI_API_KEY` | aistudio.google.com/app/apikey |
| Chat | `ANTHROPIC_API_KEY` | console.anthropic.com |
| Speech to text | `DEEPGRAM_API_KEY` or `OPENAI_API_KEY` | console.deepgram.com |
| Text to speech | `ELEVENLABS_API_KEY` | elevenlabs.io/app/settings/api-keys |
| Images | `OPENAI_API_KEY`, `REPLICATE_API_TOKEN` or `FAL_KEY` | respective dashboards |
| Video | `REPLICATE_API_TOKEN` or `FAL_KEY` | respective dashboards |
| Web search | `BRAVE_SEARCH_API_KEY`, `SERPER_API_KEY` | optional; free DuckDuckGo fallback |
| YouTube | `YOUTUBE_API_KEY` | Google Cloud console |
| Google sign-in / Gmail / Calendar | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI` | Google Cloud OAuth client |

`DEFAULT_MODEL` picks the default chat model. Users choose another model per chat from **/api/models**. Admin can set defaults per provider under **Admin → Providers**.

**Important:** without a key the UI shows a clear "configuration required" message. It never invents chat replies or generated media.

---

## 5. Premium (manual UPI)

1. Owner: **Admin → Settings** → set UPI ID and upload the QR image.
2. User: **Premium** → choose plan → pay by UPI → submit the UPI reference.
3. Owner: **Admin → Payments** → approve or reject with a note.
4. On approval, premium is activated automatically and the user gets a notification.

Support handle: **@CHAT_VIP123** (editable in admin settings).

---

## 6. Deployment without a VPS

- **Frontend:** Vercel/Netlify/Cloudflare Pages, build command `pnpm --dir frontend build`, output `frontend/dist`, build env `VITE_API_URL=https://your-backend.example.com` (leave blank when hosted on the same origin as the API). The frontend builds absolute API/SSE/image URLs from this value.
- **Backend:** Render, Fly.io, Railway or any free/cheap Node host. Start command `pnpm --dir server start`, port from `PORT`. Use a persistent volume for `server/data` or set `DB_PATH` to a mounted path.
- Set `ALLOWED_ORIGINS=https://your-frontend.example.com`, `FRONTEND_URL=https://your-frontend.example.com`, `NODE_ENV=production`, and a strong `SECRET_KEY`.
- Google OAuth redirect URI must match `GOOGLE_REDIRECT_URI` exactly.
- Free tiers sleep and have limits — this app is portable but not unlimited. For always-on local use, `scripts/dev.sh` on a computer is enough.

---

## 7. Tests

With the API running:

```bash
cd rehanvip/server
pnpm test
```

The suite covers auth/isolation, sessions, uploads, tools state, memory consent + CRUD, coding projects/preview/ZIP, tasks, premium, admin approval and a **local mock OpenAI-compatible server** that verifies real streaming chat, code generation, image generation, downloads, task workers and usage logs. All 15 tests pass locally.

Type check: `pnpm --dir server build` and `pnpm --dir frontend build`.

---

## 8. Troubleshooting

| Problem | Fix |
| --- | --- |
| `configuration_required` on chat/media/voice | Add the provider key in Settings/Tools or `.env`, then run **Test connection** |
| "Incorrect API key" from OpenAI | Check the key and `OPENAI_BASE_URL`; if using a proxy, set `base_url` in Tools → OpenAI |
| pnpm refuses `esbuild` build script | Keep `server/pnpm-workspace.yaml`; run `pnpm approve-builds --all` once, then `pnpm install` |
| Android / Termux: Python wheel errors | This project uses Node only. `cryptography` and `pydantic-core` need Rust wheels that do not build on Android's `aarch64-linux-android` target, so FastAPI was replaced with Express + built-in `node:sqlite` |
| Port 8000 in use | `PORT=8100` in `.env`; update the Vite proxy in `frontend/vite.config.ts` |
| Can't sign in after changing owner email | The owner is created on first start; delete `server/data/rehanvip.db` or use Admin → Users to promote |
| Premium not activating | Check the payment status and approve it as owner; approval sets `is_premium` and `premium_until` |
| Empty web search results | Configure Brave/Serper; DuckDuckGo fallback only returns instant answers |
| Google OAuth fails | Verify client id/secret, exact redirect URI and enabled Gmail/Calendar APIs |

---

## 9. Safety notes

- Provider keys are encrypted at rest and never returned to the frontend in plain text.
- User data is scoped by `user_id` on every query.
- Agent tools are read-only; sending mail, calendar writes or other sensitive actions require explicit user approval.
- Coding preview serves static files only; no server-side execution of generated code.
- Change `SECRET_KEY`, `ADMIN_PASSWORD` and `ALLOWED_ORIGINS` before exposing the app publicly.
