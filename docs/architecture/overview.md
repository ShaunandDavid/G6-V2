# XenTeck Shield PI Architecture Overview

## Product spine

Shield PI is organized around one deterministic conversion path:

1. Inbound lead or call arrives.
2. The system validates and normalizes the intake payload.
3. A lead record is created with source attribution and urgency scoring.
4. A deterministic workflow decides acknowledgement, assignment, and follow-up steps.
5. Secure intake and document collection occur inside a protected namespace.
6. Staff review, triage, booking, and retention decisions remain explicit and auditable.

## Runtime split

- `apps/web`: public intake, operator workspace, executive dashboard, and webhook ingress.
- `apps/worker`: retries, delayed follow-up, replay jobs, and transcript processing.
- `packages/*`: shared domain, security, audit, config, integrations, AI, and schema modules.

## Deterministic hot path

- Workflow state is explicit and finite.
- Side effects are scheduled or invoked from named workflow steps.
- AI outputs are assistive and typed, never the authoritative workflow state.
- Idempotency and replay support are designed into webhook and background job surfaces.

## Secure intake boundary

- Separate schema namespace: `secure_intake`
- Separate storage prefix: `secure-intake/...`
- Signed URLs only
- No sensitive values in query parameters
- Redaction and analytics sanitization helpers in shared compliance package

## Core tables

- `app.leads`, `app.call_events`, `app.message_events`, `app.triage_assessments`
- `app.workflow_runs`, `app.workflow_events`, `audit.audit_events`
- `secure_intake.intake_packets`, `secure_intake.documents`, `secure_intake.signatures`

## Operational posture

- Node runtime is primary for protected routes and business logic.
- Middleware is limited to lightweight ingress concerns.
- Observability favors structured logs, correlation IDs, and PHI-safe payloads.
- Provider interfaces are abstracted to avoid vendor lock-in on critical capture paths.
