# Deployment Guide

## Targets

- `apps/web` deploys to Vercel.
- `apps/worker` deploys as a separate long-running container/service.
- `apps/voice` deploys as a separate long-running Realtime SIP voice controller service.
- Neon Postgres is the recommended production database of record for the first client deployment.

## Recommended production topology

```text
Vercel apps/web -> Neon Postgres
apps/worker on persistent host -> same Neon Postgres
apps/voice on persistent host -> OpenAI Realtime SIP webhook + sideband control -> same Neon Postgres
Twilio phone/SMS -> OpenAI Realtime SIP primary, Vercel TwiML fallback
```

Vercel is the public web, staff, and fallback Twilio/TwiML front door. The worker and voice controller must not be deployed as short-lived Vercel functions because pg-boss workers and OpenAI Realtime sideband control need long-running processes.

## Neon Postgres

1. Create a Neon project and production database.
2. Use the pooled Neon connection string for Vercel runtime connections.
3. Ensure the connection string requires SSL, commonly with `sslmode=require`.
4. Set `DATABASE_URL` and `SECURE_INTAKE_DATABASE_URL` to the Neon connection string.
5. Set `DATABASE_POOL_MAX=1` on Vercel to avoid serverless connection fanout.
6. Set `DATABASE_POOL_MAX=5` on the worker host unless the production Neon plan requires a smaller value.
7. Keep `DATABASE_IDLE_TIMEOUT_MS=10000` and `DATABASE_CONNECTION_TIMEOUT_MS=5000` unless load testing says otherwise.
8. Enable backups or point-in-time recovery appropriate for lawyer-facing audit records.

## Web deployment on Vercel

1. Import `ShaunandDavid/PISHEILD` from GitHub.
2. Set project root to `apps/web`.
3. Use the Next.js framework preset.
4. Configure environment variables from `env.example`.
5. Set `APP_BASE_URL` and `TWILIO_PUBLIC_WEBHOOK_BASE_URL` to the production Vercel origin.
6. Deploy the web app.
7. Confirm `/api/health` returns healthy after deployment.

Suggested Vercel commands/settings:

```text
Install Command: pnpm install --frozen-lockfile
Build Command: pnpm build
Output Directory: Next.js default
```

If workspace dependency resolution fails from the `apps/web` root, use the monorepo fallback:

```text
Install Command: cd ../.. && pnpm install --frozen-lockfile
Build Command: cd ../.. && pnpm --filter @xenteck/web build
```

## Migrations

Run migrations from a controlled shell with production environment variables loaded:

```powershell
pnpm db:push
```

Confirm these schemas exist after migration:

- `app`
- `audit`
- `secure_intake`
- `pgboss`

Confirm these tables exist at minimum:

- `app.leads`
- `app.call_events`
- `app.workflow_runs`
- `app.workflow_events`
- `app.voice_intake_sessions`
- `app.message_events`
- `audit.audit_events`

## Worker deployment

1. Reuse shared production env vars and Neon database connectivity.
2. Ensure `PG_BOSS_SCHEMA` exists and is writable.
3. Deploy `apps/worker` as a long-running container or managed service.
4. Use a persistent host such as Railway, Render, Fly.io, or a managed VM/container platform.
5. Expose health checks through process supervision or a sidecar.
6. Confirm worker logs are retained.

Worker commands:

```powershell
pnpm --filter @xenteck/worker build
pnpm --filter @xenteck/worker start
```
Worker container build from the repo root:

```powershell
docker build -f apps/worker/Dockerfile -t pisheild-worker .
```

## OpenAI Realtime voice controller deployment

1. Deploy `apps/voice` as a long-running service on Railway, Render, Fly.io, a VPS, or another persistent host.
2. Set `OPENAI_API_KEY`, `OPENAI_WEBHOOK_SECRET`, `OPENAI_REALTIME_SIP_ENABLED`, `OPENAI_REALTIME_SIDEBAND_ENABLED`, `VOICE_RELAY_PUBLIC_BASE_URL`, and the same tenant/database/provider variables used by the web app.
3. Configure OpenAI's incoming-call webhook to `https://YOUR-VOICE-RELAY-DOMAIN/webhooks/openai/realtime`.
4. Point the Twilio SIP trunk to `sip:$PROJECT_ID@sip.api.openai.com;transport=tls`.
5. Keep the Vercel Twilio/TwiML routes configured as fallback URLs for incident response.

Voice controller commands:

```powershell
pnpm --filter @xenteck/voice build
pnpm --filter @xenteck/voice start
```
Voice controller container build from the repo root:

```powershell
docker build -f apps/voice/Dockerfile -t pisheild-voice .
```

Health check:

```text
https://YOUR-VOICE-RELAY-DOMAIN/health
```

## Twilio fallback webhook settings

Keep these Vercel HTTP `POST` endpoints configured as the safe TwiML fallback path:

```text
Voice webhook: https://YOUR-VERCEL-DOMAIN/api/voice/inbound
Status callback: https://YOUR-VERCEL-DOMAIN/api/voice/status
Legacy alias: https://YOUR-VERCEL-DOMAIN/api/webhooks/twilio/voice
```

`TWILIO_PUBLIC_WEBHOOK_BASE_URL` must exactly match the public Vercel origin Twilio calls. Twilio signature verification depends on the exact URL.

## Release concerns

- Run unit and Playwright suites in CI before promoting.
- Run live OpenAI Realtime SIP and Twilio fallback call smoke tests before giving the number to the client.
- Run emergency redirect smoke tests in both Realtime and Twilio fallback paths; confirm PiShield says to call 911, stops normal intake, and records `emergency_redirect` in audit.
- Replay any failed webhooks before cutover if changing ingress behavior.
- Validate audit and secure upload flows against a staging bucket before production.
- Confirm worker queue consumption before launch.
- Confirm rollback path in Vercel and Twilio before launch.

See `docs/runbooks/team-launch-todo.md` for the full team checklist and `docs/runbooks/environment-verification-lane.md` for the install-and-prove lane.


