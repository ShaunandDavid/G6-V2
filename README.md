# XenTeck Shield PI

XenTeck Shield PI is a production-oriented intake conversion platform for personal injury firms. This monorepo is structured around deterministic intake workflows, strong auditability, secure intake boundaries, and a premium operator experience for staff and firm leadership.

This repository is fully self-contained inside the `PISHEILD` folder. It does not rely on any parent-repo imports, parent-level configuration, or external workspace tooling.

## Workspace

- `apps/web`: Next.js App Router application for public intake, staff workspace, dashboard, and admin.
- `apps/worker`: Node worker service for retries, delayed follow-up, webhook replay, and background processing.
- `apps/voice`: Persistent OpenAI Realtime SIP voice controller for live phone intake sideband control and tool handling.
- `packages/*`: shared platform packages for domain logic, DB schema, auth, audit, compliance, integrations, observability, and UI.
- `docs/*`: architecture notes, ADRs, runbooks, API documentation, and deployment guidance.

## Local setup

1. From this folder alone, enable `pnpm` if needed:
   - `corepack enable`
2. Copy `env.example` to `.env.local`.
3. Install dependencies with `pnpm install`.
4. Apply the generated Drizzle migrations into your local Postgres database:
   - `pnpm db:push`
5. Seed the local Postgres database and refresh the explicit demo fallback snapshot:
   - `pnpm seed:demo`
6. Start the full local stack:
   - `pnpm dev`
   - The web app now enqueues operational jobs into `pg-boss`, and the worker consumes follow-up, webhook replay, and transcript summary jobs from the same local Postgres instance.
7. If you only want one surface at a time:
   - `pnpm dev:web`
   - `pnpm dev:worker`
   - `pnpm dev:voice`
8. If you want the Postgres migration files regenerated locally:
   - `pnpm db:generate`
9. Local public intake now resolves through an explicit tenant key. With the seeded demo data, use:
   - `/intake/shield-demo`
   - or set `DEFAULT_PUBLIC_TENANT_KEY=shield-demo` so `/intake` redirects automatically in local dev.
10. Secure uploads are now packet-based. After a lead is qualified, staff create a secure intake packet, request documents, and generate a tenant-scoped public upload link such as:

- `/upload/shield-demo?leadId=<lead-id>&packetId=<packet-id>&requestId=<request-id>&token=<signed-token>`

11. If you need the explicit runtime fallback for UI-only work without Postgres, set `DEMO_MODE=true` before starting the app.
12. If you want the repository integration tests to hit a real Postgres instance, set `TEST_DATABASE_URL` to a disposable test database with the same schema.

## Local staff sign-in

After `pnpm seed:demo`, the local environment includes seeded staff users with DB-backed credentials, role grants, organization scope, and office scope.

- `intake.manager@example.com` / `ShieldPI-local-demo-2026!`
- `admin@example.com` / `ShieldPI-local-demo-2026!`
- `owner@example.com` / `ShieldPI-local-demo-2026!`
- `intake.staff@example.com` / `ShieldPI-local-demo-2026!`
- `reviewer@example.com` / `ShieldPI-local-demo-2026!`
- `afterhours.operator@example.com` / `ShieldPI-local-demo-2026!`

Protected routes now include:

- `/dashboard`
- `/leads/[leadId]`
- `/settings`
- `/upload`
- `/api/internal/*`
- `/api/public/uploads` accepts either a staff session or a signed public secure-upload token

## Exact local commands

```powershell
cd C:\Users\johnr\PISHEILD
Copy-Item env.example .env.local
corepack enable
pnpm install
pnpm db:push
pnpm seed:demo
pnpm lint
pnpm typecheck
pnpm test
pnpm test:e2e
pnpm dev
```

## Production database and launch manual

Production deployments should use Neon Postgres as the database of record for the first law-firm launch. The audit trail, workflow state, voice intake sessions, call events, lead records, message events, and secure intake metadata all depend on durable Postgres storage.

- Use the pooled Neon connection string for `DATABASE_URL` on Vercel.
- Use the same Neon database for `SECURE_INTAKE_DATABASE_URL` until secure intake is split into a separate database.
- Set `DATABASE_POOL_MAX=1` on Vercel to avoid serverless connection fanout.
- Set `DATABASE_POOL_MAX=5` on the worker host for steady pg-boss processing.
- Keep the worker deployed separately from Vercel as a persistent service.
- Keep `apps/voice` deployed separately from Vercel as a persistent service when OpenAI Realtime SIP is enabled.
- Follow `docs/runbooks/team-launch-todo.md` for the full launch checklist.

## Provider selector model

Launch-scope provider paths are now selected explicitly through env vars. The app defaults to local non-production adapters until you opt a path into a real provider.

- `SMS_PROVIDER=local|twilio`
- `VOICE_PROVIDER=local|twilio`
- `EMAIL_PROVIDER=local|resend`
- `OBJECT_STORAGE_PROVIDER=local|s3`
- `CALENDAR_PROVIDER=local|google`
- `ESIGN_PROVIDER=local|dropbox_sign`

Required real-provider env vars by path:

- Twilio SMS / voice:
  - `TWILIO_ACCOUNT_SID`
  - `TWILIO_AUTH_TOKEN`
  - `TWILIO_SMS_FROM`
  - `TWILIO_VOICE_FROM`
  - `TWILIO_STATUS_CALLBACK_URL` is optional for outbound voice calls
  - `TWILIO_PUBLIC_WEBHOOK_BASE_URL` must match the public URL configured in Twilio for inbound webhooks
  - `VOICE_INTAKE_TENANT_KEY` selects the one firm/tenant for inbound voice intake
  - `VOICE_INTAKE_OFFICE_KEY` selects the office lane for inbound voice intake
  - `VOICE_INTAKE_TRANSFER_ENABLED=true|false` controls whether business-hours calls try staff first
  - `VOICE_INTAKE_TRANSFER_PHONE` is the live transfer target when enabled
  - `VOICE_INTAKE_DEFAULT_STATE` is the jurisdiction fallback for voice-created leads
  - `VOICE_INTAKE_STAFF_NOTIFICATION_EMAIL` is optional for staff handoff email
  - `OPENAI_API_KEY` is required by the persistent Realtime voice controller
  - `OPENAI_WEBHOOK_SECRET` verifies OpenAI incoming-call webhooks
  - `OPENAI_REALTIME_MODEL` defaults to `gpt-realtime`
  - `OPENAI_REALTIME_VOICE` optionally selects the Realtime voice
  - `OPENAI_REALTIME_SIP_ENABLED=true` allows the controller to accept SIP calls
  - `OPENAI_REALTIME_SIDEBAND_ENABLED=true` keeps server-side control connected for tool calls
  - `VOICE_RELAY_PORT` controls the local/persistent voice service port
  - `VOICE_RELAY_PUBLIC_BASE_URL` is the public HTTPS origin for `apps/voice`
  - `VOICE_RELAY_FALLBACK_URL` points to the Vercel TwiML fallback route
- Resend email:
  - `EMAIL_PROVIDER_API_KEY`
  - `EMAIL_FROM_ADDRESS`
- S3-compatible object storage:
  - `OBJECT_STORAGE_BUCKET`
  - `OBJECT_STORAGE_REGION`
  - `OBJECT_STORAGE_ACCESS_KEY`
  - `OBJECT_STORAGE_SECRET_KEY`
  - `OBJECT_STORAGE_ENDPOINT` is optional for AWS and required for most S3-compatible local/staging targets
  - `OBJECT_STORAGE_FORCE_PATH_STYLE=true|false` is optional
- Google Calendar:
  - `CALENDAR_PROVIDER_TOKEN`
  - `CALENDAR_PROVIDER_CALENDAR_ID`
  - `CALENDAR_PROVIDER_SEND_UPDATES=all|externalOnly|none` is optional
- Dropbox Sign:
  - `ESIGN_PROVIDER_TOKEN`
  - `ESIGN_TEMPLATE_ID`
  - `ESIGN_TEMPLATE_SIGNER_ROLE` defaults to `Client`
  - `ESIGN_TEST_MODE=true|false`
  - `ESIGN_REDIRECT_URL` is optional

## Voice ingress: OpenAI Realtime primary, Twilio fallback

The preferred launch voice path is OpenAI Realtime SIP with Twilio as the phone/SIP provider. Twilio owns the phone number, the SIP trunk points to OpenAI's SIP endpoint, OpenAI fires an incoming-call webhook to `apps/voice`, and PiShield accepts the call with strict instructions plus typed `complete_pi_intake` and `record_emergency_redirect` tools. The persistent voice controller owns server-side tool handling, workflow persistence, audit events, staff handoff, and SMS acknowledgement.

Primary Realtime SIP configuration:

- OpenAI SIP endpoint target: `sip:$PROJECT_ID@sip.api.openai.com;transport=tls`
- OpenAI incoming-call webhook URL, HTTP POST: `${VOICE_RELAY_PUBLIC_BASE_URL}/webhooks/openai/realtime`
- Voice relay health check: `${VOICE_RELAY_PUBLIC_BASE_URL}/health`
- Local voice relay command: `pnpm dev:voice`
- Production voice relay command: `pnpm --filter @xenteck/voice start`

Keep the fallback Twilio/TwiML route live for reliability and incident response:

- Fallback voice webhook URL, HTTP POST: `${TWILIO_PUBLIC_WEBHOOK_BASE_URL}/api/voice/inbound`
- Fallback status callback URL, HTTP POST: `${TWILIO_PUBLIC_WEBHOOK_BASE_URL}/api/voice/status`
- Legacy-compatible inbound alias, HTTP POST: `${TWILIO_PUBLIC_WEBHOOK_BASE_URL}/api/webhooks/twilio/voice`

For local Twilio fallback testing through a tunnel such as ngrok, set `TWILIO_PUBLIC_WEBHOOK_BASE_URL` to the exact HTTPS tunnel origin Twilio calls. Signature validation depends on the exact public URL.

Voice behavior for the first client:

- OpenAI Realtime SIP is the natural conversation path and uses the persistent `apps/voice` sideband controller for business logic.
- Twilio/TwiML Gather remains the safe fallback when Realtime is disabled, unavailable, or intentionally bypassed.
- During configured office hours, `VOICE_INTAKE_TRANSFER_ENABLED=true` and `VOICE_INTAKE_TRANSFER_PHONE` let the firm answer first for `ringTimeoutSeconds` in the fallback path.
- Every voice path starts with the emergency boundary: "Before we begin, if you are in immediate danger or need emergency medical help right now, please hang up and call 911. This line is for legal intake and cannot provide emergency assistance."
- If emergency indicators are present, PiShield stops normal legal intake, redirects the caller to 911, and records `emergency_redirect` on the voice session and audit trail.
- Completed non-emergency voice intake creates a lead, call event, voice session, triage assessment, workflow events, audit events, staff handoff note, and SMS acknowledgement when the caller consented.

## Provider smoke tests

`scripts/smoke-providers.ts` exercises the real product paths instead of bypassing them with direct provider-only calls.

- `sms` / `voice` / `email` smoke tests run through the worker follow-up path.
- `storage` smoke tests create a packet, create a document request, mint a signed upload URL, upload a file, and mark the request uploaded.
- `calendar` smoke tests run through the public booking path.
- `esign` smoke tests run through secure intake signature preparation.

Smoke-test env vars:

- `PROVIDER_SMOKE_SMS_TO` for live SMS success verification
- `PROVIDER_SMOKE_VOICE_TO` for live voice success verification
- `PROVIDER_SMOKE_EMAIL_TO` for live email, calendar, and e-sign verification

Examples:

```powershell
pnpm smoke:providers -- --providers=sms,email
pnpm smoke:providers -- --providers=storage,esign
pnpm smoke:providers -- --providers=calendar
```

Failure safety is covered in the automated test suite through deterministic failing provider overrides. Live success still requires real launch-scope credentials and reachable provider accounts.

## Local tenant-aware public flow

1. Open `http://localhost:3000/intake/shield-demo`.
2. Submit the intake form.
3. Sign in to the staff workspace and open the lead detail page.
4. Create the secure intake packet, add a document request, and generate the public upload link from the secure packet panel.
5. Use that tenant-scoped `/upload/shield-demo?...` link to mint the signed upload URL for the correct firm, office, packet, and document request.
6. With `pnpm dev` running, the web app will queue day-zero follow-up jobs immediately and the worker will process them from `pgboss`.

## Quality gates

- `pnpm lint`
- `pnpm typecheck`
- `pnpm test`
- `pnpm test:e2e`
- `pnpm smoke:providers -- --providers=<comma-separated-provider-list>` once real credentials are configured

## Core design decisions

- Deterministic workflows govern the hot path. AI is limited to typed assistive tasks.
- The secure intake lane uses separate namespace and storage abstractions.
- Every automation leaves traceable workflow and audit events.
- Provider adapters are abstracted, with clearly marked non-production local implementations for development.

## Documentation map

- [Architecture overview](./docs/architecture/overview.md)
- [Voice intake workflow](./docs/architecture/voice-intake-workflow.md)
- [Download all voice workflow images ZIP](./docs/assets/pishield-voice-workflow-images.zip)
- [Downloadable voice intake wall map PNG](./docs/assets/voice-intake-wall-map.png)
- [Downloadable OpenAI Realtime sequence PNG](./docs/assets/voice-intake-realtime-sequence.png)
- [Node runtime ADR](./docs/adr/001-node-runtime-primary.md)
- [Deterministic workflows ADR](./docs/adr/002-deterministic-hot-path.md)
- [OpenAI Realtime SIP voice ADR](./docs/adr/003-openai-realtime-sip-primary.md)
- [Firm-ready definition of done](./docs/runbooks/firm-ready-definition-of-done.md)
- [Environment verification lane](./docs/runbooks/environment-verification-lane.md)
- [Webhook failure runbook](./docs/runbooks/webhook-failures.md)
- [Queue lag runbook](./docs/runbooks/queue-lag.md)
- [Incident response runbook](./docs/runbooks/incident-response.md)

