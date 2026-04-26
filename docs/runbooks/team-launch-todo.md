# XenTeck Shield PI Team Launch Manual

This checklist is the team operating manual for taking the one-client PI voice intake product from GitHub to a live Vercel deployment. Keep it practical, keep secrets out of GitHub, and do not point a real Twilio number at production until the smoke tests pass.

## Source Of Truth

- Repo: `https://github.com/ShaunandDavid/PISHEILD.git`
- Local project root: `C:\Users\johnr\PISHEILD`
- Web app: `apps/web`
- Worker app: `apps/worker`
- Voice controller app: `apps/voice`
- Shared packages: `packages/*`
- OpenAI Realtime webhook ingress: `apps/voice/src/index.ts`
- Realtime SIP business logic: `apps/voice/src/realtime.ts`
- Twilio fallback voice ingress: `apps/web/app/api/voice/*`
- Twilio fallback voice service: `apps/web/lib/voice-intake.ts`
- Required env reference: `env.example`
- Deployment overview: `docs/architecture/deployment.md`
- Environment verification lane: `docs/runbooks/environment-verification-lane.md`
- Firm-ready definition of done: `docs/runbooks/firm-ready-definition-of-done.md`

## Non-Negotiable Rules

- Do not commit `.env`, `.env.local`, `.env.production`, provider keys, database URLs, Twilio tokens, signing keys, or Vercel project tokens.
- Use Neon Postgres as the production database of record unless a later infrastructure decision explicitly replaces it.
- Keep `apps/web` on Vercel and keep `apps/worker` on a persistent worker/container host.
- Do not host OpenAI Realtime sideband WebSockets inside Vercel Functions. Deploy `apps/voice` as a separate long-lived relay/controller service.
- Do not bypass the database, workflow, audit, and tenant context layers for call intake.
- Do not let PiShield continue legal intake when a caller may need immediate emergency help. The emergency boundary and 911 redirect are mandatory in Realtime and fallback paths.

## Recommended Production Layout

```text
GitHub
  -> source repo

Vercel
  -> apps/web
  -> public pages
  -> staff dashboard
  -> API routes
  -> Twilio/TwiML fallback webhooks

Neon Postgres
  -> production database
  -> audit_events
  -> leads
  -> call_events
  -> workflow_runs and workflow_events
  -> voice_intake_sessions
  -> message_events
  -> secure intake packet metadata

Railway, Render, Fly.io, or another persistent host
  -> apps/worker
  -> pg-boss follow-up jobs
  -> transcript jobs
  -> webhook replay jobs
  -> apps/voice
  -> OpenAI Realtime SIP incoming-call webhook
  -> OpenAI Realtime sideband WebSocket control

Twilio
  -> inbound phone number
  -> SMS
  -> Elastic SIP trunk to OpenAI Realtime SIP endpoint
  -> fallback voice webhook points to Vercel

OpenAI Realtime
  -> SIP endpoint receives trunked calls
  -> incoming-call webhook points to apps/voice
  -> sideband control stays connected to apps/voice
```

## Phase 1: Fresh Clone And Local Verification

- [ ] Clone the repo into the intended local folder.

```powershell
cd C:\Users\johnr
git clone https://github.com/ShaunandDavid/PISHEILD.git
cd C:\Users\johnr\PISHEILD
```

- [ ] Start local Postgres.

```powershell
docker start pisheild-postgres
```

- [ ] If the container does not exist yet, create it.

```powershell
docker run --name pisheild-postgres -e POSTGRES_USER=postgres -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=pisheild -p 5432:5432 -d postgres:16
```

- [ ] Create `.env.local` from `env.example`.

```powershell
Copy-Item env.example .env.local
```

- [ ] Fill in local-safe values in `.env.local`.
- [ ] Install dependencies.

```powershell
corepack enable
pnpm install --frozen-lockfile
```

- [ ] Apply the database schema and seed demo data.

```powershell
pnpm db:push
pnpm seed:demo
```

- [ ] Confirm GitHub Actions CI is green on `main`.
- [ ] Run the quality gates.

```powershell
pnpm typecheck
pnpm lint
pnpm test
pnpm build
```

- [ ] Start the local app, worker, and voice controller in separate shells when testing the full local stack.

```powershell
pnpm dev
```

```powershell
pnpm dev:worker
```

```powershell
pnpm dev:voice
```

## Phase 2: Neon Postgres Setup

- [ ] Create a Neon project for production.
- [ ] Create a production database such as `pisheild`.
- [ ] Use the pooled Neon connection string for Vercel serverless runtime.
- [ ] Make sure the connection string includes SSL, usually `sslmode=require`.
- [ ] Store the pooled connection string in Vercel as `DATABASE_URL`.
- [ ] Store the same pooled connection string in Vercel as `SECURE_INTAKE_DATABASE_URL` for now.
- [ ] Store the same production connection string on the worker host.
- [ ] Set `DATABASE_POOL_MAX=1` on Vercel to avoid serverless connection fanout.
- [ ] Set `DATABASE_POOL_MAX=5` on the worker host unless Neon connection limits require a smaller value.
- [ ] Set `DATABASE_IDLE_TIMEOUT_MS=10000`.
- [ ] Set `DATABASE_CONNECTION_TIMEOUT_MS=5000`.
- [ ] Confirm point-in-time recovery or backups are enabled for the production Neon project.
- [ ] Do not run throwaway demo seed data into production unless the launch tenant is intentionally the seeded firm.

## Phase 3: Apply Production Migrations

Run migrations from a controlled shell with production env loaded. This should be done deliberately, not casually from a developer laptop with the wrong `.env.local`.

- [ ] Confirm `DATABASE_URL` points to production Neon.
- [ ] Confirm the production branch/database is correct.
- [ ] Apply migrations.

```powershell
pnpm db:push
```

- [ ] Confirm these schemas exist: `app`, `audit`, `secure_intake`, and `pgboss`.
- [ ] Confirm these tables exist at minimum: `app.leads`, `app.call_events`, `app.workflow_runs`, `app.workflow_events`, `app.voice_intake_sessions`, `audit.audit_events`.
- [ ] Confirm the worker database user can read/write the `pgboss` schema.

## Phase 4: Vercel Project Setup

- [ ] In Vercel, import the GitHub repo `ShaunandDavid/PISHEILD`.
- [ ] Set the Vercel project root directory to `apps/web`.
- [ ] Use the Next.js framework preset.
- [ ] Use `pnpm` as the package manager.
- [ ] Use this install command.

```text
pnpm install --frozen-lockfile
```

- [ ] Use this build command.

```text
pnpm build
```

- [ ] Leave the output directory as the Next.js default.
- [ ] If Vercel cannot resolve workspace packages, switch to the monorepo fallback commands below.

```text
Install Command: cd ../.. && pnpm install --frozen-lockfile
Build Command: cd ../.. && pnpm --filter @xenteck/web build
```

- [ ] After the first successful deployment, copy the production Vercel domain.
- [ ] Set `APP_BASE_URL` and `TWILIO_PUBLIC_WEBHOOK_BASE_URL` to the production Vercel origin.

## Phase 5: Vercel Environment Variables

Add these in Vercel Project Settings under Environment Variables. Use Production, Preview, and Development intentionally. Production provider credentials should not be reused casually in preview.

### Required Core Runtime

- [ ] `DATABASE_URL`
- [ ] `SECURE_INTAKE_DATABASE_URL`
- [ ] `DATABASE_POOL_MAX`
- [ ] `DATABASE_IDLE_TIMEOUT_MS`
- [ ] `DATABASE_CONNECTION_TIMEOUT_MS`
- [ ] `SESSION_SECRET`
- [ ] `ENCRYPTION_KEY`
- [ ] `AUDIT_SIGNING_KEY`
- [ ] `APP_BASE_URL`
- [ ] `NEXT_PUBLIC_APP_NAME`
- [ ] `DEFAULT_TIMEZONE`
- [ ] `PG_BOSS_SCHEMA`
- [ ] `DEMO_MODE`
- [ ] `DEFAULT_PUBLIC_TENANT_KEY`
- [ ] `SECURE_INTAKE_BUCKET`
- [ ] `SECURE_INTAKE_SIGNING_SECRET`

### Required Voice Intake

- [ ] `TWILIO_ACCOUNT_SID`
- [ ] `TWILIO_AUTH_TOKEN`
- [ ] `TWILIO_SMS_FROM`
- [ ] `TWILIO_VOICE_FROM`
- [ ] `TWILIO_PUBLIC_WEBHOOK_BASE_URL`
- [ ] `VOICE_INTAKE_TENANT_KEY`
- [ ] `VOICE_INTAKE_OFFICE_KEY`
- [ ] `VOICE_INTAKE_TRANSFER_ENABLED`
- [ ] `VOICE_INTAKE_TRANSFER_PHONE`
- [ ] `VOICE_INTAKE_STAFF_NOTIFICATION_EMAIL`
- [ ] `VOICE_INTAKE_DEFAULT_STATE`
- [ ] `OPENAI_API_KEY`
- [ ] `OPENAI_WEBHOOK_SECRET`
- [ ] `OPENAI_REALTIME_MODEL`
- [ ] `OPENAI_REALTIME_VOICE`
- [ ] `OPENAI_REALTIME_SIP_ENABLED`
- [ ] `OPENAI_REALTIME_SIDEBAND_ENABLED`
- [ ] `VOICE_RELAY_PORT`
- [ ] `VOICE_RELAY_PUBLIC_BASE_URL`
- [ ] `VOICE_RELAY_FALLBACK_URL`

### Provider-Specific Launch Variables

- [ ] Add email provider variables if staff notification email is live.
- [ ] Add object storage provider variables if secure uploads are live.
- [ ] Add calendar provider variables if booking is live.
- [ ] Add e-sign provider variables if signature prep is live.
- [ ] Keep local fake providers only for local development, never for launch confidence.

## Phase 6: Worker And Voice Controller Deployment

Vercel runs the web front door. The worker and voice controller must run separately as long-lived processes.

- [ ] Choose the worker host for `apps/worker`, such as Railway, Render, Fly.io, a VPS, or another container platform.
- [ ] Set the same production Neon `DATABASE_URL` and `SECURE_INTAKE_DATABASE_URL` on the worker host.
- [ ] Set `DATABASE_POOL_MAX=5` on the worker host to allow steady background job processing.
- [ ] Set all provider env vars needed for follow-up, transcript, replay, storage, calendar, and e-sign work.
- [ ] Confirm the worker command or container build. For container hosts, build from repo root with `docker build -f apps/worker/Dockerfile -t pisheild-worker .`.

```powershell
pnpm --filter @xenteck/worker build
pnpm --filter @xenteck/worker start
```

- [ ] If the host needs a single start command, use:

```text
pnpm --filter @xenteck/worker start
```

- [ ] Confirm the worker can connect to Neon.
- [ ] Confirm pg-boss jobs are consumed.
- [ ] Confirm worker logs are retained somewhere the team can inspect.
- [ ] Do not launch Twilio or OpenAI Realtime intake until the worker is processing follow-up jobs.
- [ ] Deploy `apps/voice` as a persistent service, not on Vercel Functions. Use `apps/voice/Dockerfile` when deploying to a container host.
- [ ] Set the same production Neon `DATABASE_URL`, tenant keys, provider variables, and OpenAI variables on the voice host.
- [ ] Confirm the voice controller command.

```powershell
pnpm --filter @xenteck/voice build
pnpm --filter @xenteck/voice start
```

- [ ] Confirm `https://YOUR-VOICE-RELAY-DOMAIN/health` returns healthy.
- [ ] Confirm voice controller logs are retained somewhere the team can inspect.

## Phase 7: OpenAI Realtime SIP Primary Configuration

Use the deployed persistent `apps/voice` URL for OpenAI incoming-call webhooks. Do not point OpenAI webhook traffic at Vercel.

- [ ] In OpenAI project settings, create an incoming-call webhook for Realtime SIP.
- [ ] Set the OpenAI webhook URL to HTTP `POST`.

```text
https://YOUR-VOICE-RELAY-DOMAIN/webhooks/openai/realtime
```

- [ ] Store the generated OpenAI webhook secret as `OPENAI_WEBHOOK_SECRET` on the voice host.
- [ ] Set `OPENAI_REALTIME_SIP_ENABLED=true` on the voice host only when ready to accept calls.
- [ ] Point the Twilio SIP trunk at the OpenAI SIP endpoint.

```text
sip:$PROJECT_ID@sip.api.openai.com;transport=tls
```

- [ ] Confirm `VOICE_INTAKE_TENANT_KEY` and `VOICE_INTAKE_OFFICE_KEY` select the launch firm and office.
- [ ] Confirm OpenAI accepts one test call and creates `voice_intake_sessions`, `leads`, `workflow_events`, `message_events`, and `audit_events`.

## Phase 8: Twilio Fallback Phone Number Configuration

Use the deployed Vercel URL for all public Twilio webhooks. The URL must match `TWILIO_PUBLIC_WEBHOOK_BASE_URL` exactly or Twilio signature validation will fail.

- [ ] In Twilio, select the production phone number.
- [ ] Set inbound voice webhook to HTTP `POST`.

```text
https://YOUR-VERCEL-DOMAIN/api/voice/inbound
```

- [ ] Set primary status callback to HTTP `POST`.

```text
https://YOUR-VERCEL-DOMAIN/api/voice/status
```

- [ ] Keep this legacy-compatible alias available if needed.

```text
https://YOUR-VERCEL-DOMAIN/api/webhooks/twilio/voice
```

- [ ] Confirm `TWILIO_AUTH_TOKEN` in Vercel matches the Twilio account used by the phone number.
- [ ] Confirm `TWILIO_SMS_FROM` can send SMS to the expected caller region.
- [ ] Confirm `VOICE_INTAKE_TRANSFER_PHONE` is the real firm/front-desk number in E.164 format.
- [ ] Confirm `VOICE_INTAKE_TRANSFER_ENABLED=true` if the firm gets first shot during business hours.

## Emergency Safety Configuration

Baseline opening language must stay present in every live voice path:

```text
Before we begin, if you are in immediate danger or need emergency medical help right now, please hang up and call 911. This line is for legal intake and cannot provide emergency assistance.
```

- [ ] Confirm whether the firm wants custom emergency wording in addition to the baseline language.
- [ ] Confirm whether emergency-redirect events should notify a specific staff email/SMS address.
- [ ] Confirm whether minimal callback capture is desired before stopping, or whether the system should fully stop after the 911 instruction.
- [ ] Confirm staff understands the difference between `emergency_redirect`, `urgent_callback`, and normal intake.
- [ ] Confirm emergency redirects are visible in `voice_intake_sessions`, message events, and audit events.

## Phase 9: Live Smoke Tests

Run these before the client sees the number.

- [ ] Call through the OpenAI Realtime SIP path and confirm the controller accepts the call.
- [ ] In a controlled internal test, answer the emergency gate with an active emergency and confirm PiShield tells the caller to call 911, stops intake, records `emergency_redirect`, and does not create a normal lead.
- [ ] Repeat the emergency redirect test through the Twilio/TwiML fallback path.
- [ ] Complete one Realtime intake and confirm the typed tool creates lead, triage, handoff, SMS, workflow, and audit records.
- [ ] Disable `OPENAI_REALTIME_SIP_ENABLED` in staging and confirm the call rejects/fails safely.
- [ ] Call the Twilio fallback number during business hours and confirm the firm transfer path rings first.
- [ ] Let the transfer time out and confirm overflow intake starts.
- [ ] Call after hours and confirm intake starts without trying the firm first.
- [ ] Complete a full intake and confirm the lead appears in the staff workspace.
- [ ] Confirm the call event persists with Twilio `CallSid`.
- [ ] Confirm voice intake session persists.
- [ ] Confirm triage assessment is created.
- [ ] Confirm workflow events are created.
- [ ] Confirm audit events are created.
- [ ] Confirm staff handoff note is readable and not a messy transcript dump.
- [ ] Confirm caller receives SMS acknowledgement when consent is captured.
- [ ] Confirm OpenAI incoming-call webhook records are stored.
- [ ] Confirm Twilio fallback status callbacks are stored.
- [ ] Confirm an invalid Twilio signature is rejected.
- [ ] Confirm worker consumes queued follow-up jobs.
- [ ] Confirm provider failures are visible in logs and audit records.

## Phase 10: Staff Readiness

- [ ] Create or confirm launch staff users.
- [ ] Confirm each user can sign in.
- [ ] Confirm role permissions match the intended launch workflow.
- [ ] Confirm staff knows where to find the lead queue.
- [ ] Confirm staff knows where to find the lead detail timeline.
- [ ] Confirm staff knows how to read the voice handoff summary.
- [ ] Confirm staff knows how to mark next action and update lead status.
- [ ] Confirm staff knows how to escalate urgent callback leads.
- [ ] Confirm staff understands that emergency redirects are not urgent legal callbacks; emergency redirects mean intake intentionally stopped and the caller was instructed to call 911.
- [ ] Confirm staff understands the product does not give legal advice, medical advice, or make promises about case value.

## Phase 11: Launch-Day Cutover

- [ ] Confirm web deployment is healthy.
- [ ] Confirm worker is running.
- [ ] Confirm voice relay is running.
- [ ] Confirm production database is healthy.
- [ ] Confirm OpenAI incoming-call webhook points to the production voice relay.
- [ ] Confirm Twilio SIP trunk points to OpenAI Realtime SIP.
- [ ] Confirm Twilio fallback webhooks are pointed to production Vercel.
- [ ] Confirm SMS sender is approved and working.
- [ ] Place one final internal test call.
- [ ] Watch web logs, voice relay logs, worker logs, OpenAI webhook/call logs, Twilio logs, and database records during the test call.
- [ ] Only after the final test passes, give the number/link to the client.

## Phase 12: Rollback And Incident Notes

- [ ] If Vercel deployment is bad, roll back in Vercel to the prior production deployment.
- [ ] If OpenAI Realtime intake is bad, set `OPENAI_REALTIME_SIP_ENABLED=false` and route calls through Twilio/TwiML fallback or the firm direct line.
- [ ] If Twilio fallback intake is bad, temporarily point the Twilio number back to the firm's direct fallback number or a known-good Twilio Studio flow.
- [ ] If worker is down, keep web intake running but manually monitor lead records and follow-up queue.
- [ ] If provider sends fail, stop relying on automation and have staff call leads manually until fixed.
- [ ] Use `docs/runbooks/webhook-failures.md` for webhook replay and webhook troubleshooting.
- [ ] Use `docs/runbooks/queue-lag.md` for pg-boss/worker lag.
- [ ] Use `docs/runbooks/incident-response.md` for security or operational incidents.

## First Live Client Done Criteria

- [ ] Production Vercel deployment is green.
- [ ] Production worker is green.
- [ ] Production voice relay is green.
- [ ] Production Neon database is green.
- [ ] OpenAI Realtime SIP inbound voice test passes.
- [ ] Twilio/TwiML fallback inbound voice test passes.
- [ ] Overflow and after-hours intake both pass.
- [ ] SMS acknowledgement passes.
- [ ] Staff handoff passes.
- [ ] Audit trail is visible for the call.
- [ ] Follow-up job is queued and consumed.
- [ ] Rollback path is known by the team.
- [ ] The firm has completed one supervised test call and approves the handoff format.



