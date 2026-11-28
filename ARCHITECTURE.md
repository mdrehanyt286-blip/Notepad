# REHANVIP AI — Architecture & API contract

## Product
REHANVIP AI — YOUR PERSONAL ALL-IN-ONE AI AGENT. Owner: REHAN.
Original product built from scratch. No copied branding or proprietary design.

## Stack
- Frontend: React 18 + TypeScript + Vite + Tailwind CSS, mobile-first, midnight/royal-blue/gold glass UI.
- Backend: Node.js 22+ (tested on Node 26), TypeScript, Express, SQLite via built-in `node:sqlite` (portable local dev; can be swapped for Postgres later), no native modules.
- Auth: email/password with scrypt (Node crypto) + signed session tokens (HMAC-SHA256, HttpOnly cookie and `Authorization: Bearer`).
- Secrets: encrypted at rest with AES-256-GCM (`node:crypto`), key derived from `SECRET_KEY`; never sent to browser.
- Providers: adapter registry, every provider key is server-side only.
- Background: asyncio task runner with persisted tasks in SQLite and SSE progress events.
- Sandbox: coding workspace under `server/workspace/<user>/<project>`; only static preview and ZIP export, no untrusted execution on server. Optional isolated Docker runner is documented but never enabled by default.

## Layout
```
rehanvip/
  frontend/     React app
  server/       FastAPI app, SQLite DB, adapters, routes, services
  README.md     full setup / deploy / troubleshooting
  .env.example  every configuration knob (no real secrets)
  docker-compose.yml, Dockerfile
```

## API contract (all JSON unless stated, auth via Bearer or cookie)
Public:
- `GET  /api/health` → `{status, name, version, features}`
- `POST /api/auth/register` `{email,password,name}` → `{token,user}`
- `POST /api/auth/login` `{email,password}` → `{token,user}`
- `POST /api/auth/google` `{credential}` → `{token,user}` (only when GOOGLE_CLIENT_ID configured)
- `GET  /api/auth/me` → `{user}`
- `POST /api/auth/logout`

Chat:
- `GET  /api/sessions` → `{sessions:[{id,title,model,created_at,updated_at,pinned}]}`
- `POST /api/sessions` `{title?,model?}` → `{session}`
- `PATCH /api/sessions/{id}` `{title?,pinned?}` → `{session}`
- `DELETE /api/sessions/{id}` → `{ok:true}`
- `GET  /api/sessions/{id}/messages` → `{messages:[{id,role,content,attachments,created_at}]}`
- `POST /api/chat` `{session_id?,message,model?,agent?,files?:[file_id]}` → `{message,usage,tool_steps}` (non-streaming agent loop)
- `POST /api/chat/stream` same body → `text/event-stream` events: `{"type":"delta","text":"..."}`, `{"type":"step","step":...}`, `{"type":"done","message":...,"usage":...}`, `{"type":"error","message":...}`
- `POST /api/files` multipart `file` → `{file:{id,name,mime,size,extracted_text}}`
- `GET  /api/files/{id}` → raw file (owner only)
- `GET  /api/models` → `{models:[{id,name,provider,configured}],configured_providers}`

Coding:
- `GET  /api/projects` → `{projects}`
- `POST /api/projects` `{name,files?:{path:content}}` → `{project}`
- `GET  /api/projects/{id}` → `{project,files}`
- `PUT  /api/projects/{id}/files` `{path,content}` → `{ok:true,path}`
- `DELETE /api/projects/{id}/files` `{path}` → `{ok:true}`
- `POST /api/projects/{id}/generate` `{prompt,model?}` → `{project,files,explanation}` (AI generates a full file manifest, saved to project)
- `POST /api/projects/{id}/explain` `{path?,prompt?}` → `{explanation}`
- `POST /api/projects/{id}/debug` `{error,path?}` → `{explanation,fix}`
- `POST /api/projects/{id}/refactor` `{path,instruction}` → `{content}`
- `GET  /api/projects/{id}/preview/{path:path}` → file content with correct media type (sandboxed static)
- `GET  /api/projects/{id}/zip` → ZIP download

Voice:
- `GET  /api/voice/status` → `{stt:[...],tts:[...],hindi:true}`
- `POST /api/voice/transcribe` multipart `audio`, `language?` → `{text,language}`
- `POST /api/voice/synthesize` `{text,voice?,language?}` → `{audio_url}` (served from `/api/voice/audio/{id}`)
- `GET  /api/voice/voices` → `{voices:[{id,name,language,provider}]}`
- `GET  /api/voice/audio/{id}` → audio bytes

Media:
- `GET  /api/media?kind=image|video` → `{items}`
- `POST /api/media/image` `{prompt,model?,size?,provider?}` → `{item}` (real provider call; 501-style `{error:"configuration_required"}` when no key)
- `POST /api/media/image/edit` multipart `image`, `prompt` → `{item}`
- `POST /api/media/video` `{prompt,model?,image_url?,provider?}` → `{item}`
- `POST /api/media/video/prompt` `{idea}` → `{prompt}` (uses configured chat model)
- `GET  /api/media/{id}` → item; `GET /api/media/{id}/download` → file bytes
- `POST /api/media/{id}/retry` → `{item}`

Tasks:
- `GET  /api/tasks` → `{tasks}`
- `POST /api/tasks` `{title,prompt,scheduled_at?,steps?}` → `{task}` (natural language title/prompt; AI plans steps)
- `PATCH /api/tasks/{id}` `{status?,title?,prompt?}` → `{task}`
- `POST /api/tasks/{id}/run` → `{task}` (starts background asyncio worker)
- `POST /api/tasks/{id}/retry` → `{task}`
- `DELETE /api/tasks/{id}` → `{ok:true}`
- `GET  /api/tasks/events` → SSE `{type:"task",task}` emitted on changes
- `GET  /api/notifications` → `{items}`; `POST /api/notifications/read` → `{ok:true}`

Tools / integrations:
- `GET  /api/tools` → `{tools:[{id,name,description,connected,configured,auth_type,scopes,last_test,error}]}`
- `POST /api/tools/{id}/connect` `{api_key?,extra?}` → `{tool}` (stores encrypted, runs real test call)
- `POST /api/tools/{id}/oauth/start` → `{url}` (Google providers; only when client id/secret configured)
- `GET  /api/tools/{id}/oauth/callback?code=...` → redirects to frontend with result
- `POST /api/tools/{id}/disconnect` → `{ok:true}`
- `POST /api/tools/{id}/test` → `{tool}` (real test, no fake success)
- `GET  /api/usage` → `{items}` (user's own logs)

Memory:
- `GET  /api/memory?q?` → `{memories}`
- `POST /api/memory` `{content,category?}` → `{memory}` (requires user consent flag `memory_enabled`)
- `PATCH /api/memory/{id}` `{content?,category?,approved?}` → `{memory}`
- `DELETE /api/memory/{id}` → `{ok:true}`
- `POST /api/memory/consent` `{enabled}` → `{user}`
- `POST /api/chat/{message_id}/remember` → `{memory}` (explicit user approval)

Premium:
- `GET  /api/plans` → `{plans:[{id,months,price_inr,label}],upi_id,qr_url,support}`
- `POST /api/payments` `{plan_id,upi_ref}` → `{payment}` (pending review)
- `GET  /api/payments/mine` → `{payments}`

Admin (requires role=owner/admin):
- `GET  /api/admin/overview` → `{users,active_users,premium_users,revenue_pending,requests_today,errors_today,health}`
- `GET  /api/admin/users` → `{users}`; `PATCH /api/admin/users/{id}` `{role?,is_premium?,premium_until?,enabled?}`
- `GET  /api/admin/logs?type=usage|error|audit` → `{items}`
- `GET/PUT /api/admin/settings` → `{settings}` (UPI ID, QR upload, feature flags, model allowlist)
- `GET/PUT /api/admin/providers` → `{providers}` (server env + DB overrides; keys masked)
- `GET  /api/admin/payments` → `{payments}`; `POST /api/admin/payments/{id}/approve|reject` → `{payment}` (activation automatic on approve)
- `POST /api/admin/backup` → SQLite snapshot download

## Provider adapters
`server/adapters/base.py` defines `ChatAdapter`, `ImageAdapter`, `VideoAdapter`, `VoiceAdapter`, `SearchAdapter` protocols + `ProviderResult`.
`registry.py` resolves configured adapters from env/DB. Every adapter raises `ConfigurationRequired` when key missing; UI renders a clear state. No fake results.

## Safety
- Sensitive tool actions (shell/email/calendar/send) require explicit `approve=true` token from UI.
- Untrusted code never executed; coding preview is static files only.
- Strict user scoping on every query (`WHERE user_id = ?`).
- Rate limit per user on expensive endpoints.
- All provider calls happen server-side with timeouts; errors surfaced verbatim (sanitized) to UI.
