# Environment Verification Lane

This runbook turns the built PiShield product into an installable, firm-ready deployment. It is intentionally about proof, not new product features.

## Current Gate

PiShield is ready for environment verification when these are true:

- The repo is clean on `main`.
- `.env`, `.env.local`, `.env.production`, `.vercel`, provider keys, and database URLs are not committed.
- `pnpm install`, `pnpm db:push`, `pnpm seed:demo`, `pnpm typecheck`, `pnpm lint`, `pnpm test`, and `pnpm build` pass from the repo root.
- GitHub Actions CI is green on `main`.

## Phase 1: Neon Postgres

Create one Neon production project for the first law firm. Use Neon as the database of record for leads, calls, workflow state, audit events, voice sessions, message events, and secure intake packet metadata.

Required outputs:

- Pooled production connection string for Vercel.
- Direct or pooled connection string for worker and voice services, depending on the host limits.
- Backups or point-in-time recovery enabled.
- `app`, `audit`, `secure_intake`, and `pgboss` schemas created by `pnpm db:push`.

Production env values:

```text
DATABASE_URL=<neon pooled postgres url with sslmode=require>
SECURE_INTAKE_DATABASE_URL=<same Neon url for launch>
DATABASE_POOL_MAX=1
DATABASE_IDLE_TIMEOUT_MS=10000
DATABASE_CONNECTION_TIMEOUT_MS=5000
PG_BOSS_SCHEMA=pgboss
DEMO_MODE=false
```

Use `DATABASE_POOL_MAX=5` for the persistent worker and voice hosts unless the Neon plan requires lower concurrency.

## Phase 2: Vercel Web

Deploy only `apps/web` to Vercel. Do not deploy `apps/worker` or `apps/voice` as Vercel Functions.

Recommended Vercel setup:

```text
Repository: ShaunandDavid/PISHEILD
Framework: Next.js
Root Directory: apps/web
Install Command: pnpm install --frozen-lockfile
Build Command: pnpm build
Output Directory: Next.js default
```

If Vercel cannot resolve workspace packages from the `apps/web` root, use the monorepo fallback:

```text
Install Command: cd ../.. && pnpm install --frozen-lockfile
Build Command: cd ../.. && pnpm --filter @xenteck/web build
```

After first deploy, set:

```text
APP_BASE_URL=https://<vercel-production-domain>
TWILIO_PUBLIC_WEBHOOK_BASE_URL=https://<vercel-production-domain>
```

Health check:

```text
https://<vercel-production-domain>/api/health
```

## Phase 3: Persistent Worker

Deploy `apps/worker` as a long-running service on Railway, Render, Fly.io, or a managed container host. Use the included Dockerfile from the repo root:

```powershell
docker build -f apps/worker/Dockerfile -t pisheild-worker .
docker run --env-file .env.production pisheild-worker
```

Production command if the host uses Node directly:

```powershell
pnpm install --frozen-lockfile
pnpm --filter @xenteck/worker build
pnpm --filter @xenteck/worker start
```

The worker must share the same production database and `PG_BOSS_SCHEMA` as the web app.

## Phase 4: Persistent Voice Controller

Deploy `apps/voice` as a long-running service on Railway, Render, Fly.io, or a managed container host. Use the included Dockerfile from the repo root:

```powershell
docker build -f apps/voice/Dockerfile -t pisheild-voice .
docker run --env-file .env.production -p 8787:8787 pisheild-voice
```

Production command if the host uses Node directly:

```powershell
pnpm install --frozen-lockfile
pnpm --filter @xenteck/voice build
pnpm --filter @xenteck/voice start
```

Required public health check:

```text
https://<voice-service-domain>/health
```

OpenAI incoming-call webhook:

```text
https://<voice-service-domain>/webhooks/openai/realtime
```

## Phase 5: Provider Smoke Tests

Run provider smoke tests only after Neon, Vercel, worker, and voice are connected to the same production or staging environment.

Examples:

```powershell
pnpm smoke:providers -- --providers=sms,email
pnpm smoke:providers -- --providers=storage,esign
pnpm smoke:providers -- --providers=calendar
```

A provider is not launch-ready until one success and one intentional failure are visible in logs, workflow records, and audit events.

## Phase 6: Live Inbound Call Tests

Run these before giving the phone number to the firm:

- Normal new PI lead call through OpenAI Realtime SIP.
- Emergency redirect call where intake stops and `emergency_redirect` is audited.
- Twilio/TwiML fallback call.
- After-hours completed intake.
- Business-hours transfer attempt.
- Provider failure path with safe staff visibility.
- Worker temporarily down, then restarted with queued jobs processed.

## Definition Of Done

The environment lane is complete when `docs/runbooks/firm-ready-definition-of-done.md` is green for the target firm.
