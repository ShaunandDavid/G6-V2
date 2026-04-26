# PiShield Firm-Ready Definition Of Done

PiShield is firm-ready only when every required check below passes in staging or production-like infrastructure with `DEMO_MODE=false`.

This is the go/no-go gate for plugging in a real law firm. Passing a deploy is not enough. The product must answer real calls, route safely, persist records, notify staff, process jobs, and prove rollback.

## Required Environment

- [ ] Neon Postgres is provisioned for staging or production.
- [ ] `DATABASE_URL` points to the Neon database.
- [ ] `SECURE_INTAKE_DATABASE_URL` points to the intended secure intake database/schema.
- [ ] `PG_BOSS_SCHEMA` is configured.
- [ ] `DEMO_MODE=false`.
- [ ] `apps/web` is deployed on Vercel.
- [ ] `apps/voice` is deployed on a persistent host.
- [ ] `apps/worker` is deployed on a persistent host.
- [ ] Web, voice, and worker services can all reach the same database.
- [ ] Health checks pass for web, voice, and worker.

## Inbound Voice

- [ ] A real inbound Twilio call reaches the configured PiShield path.
- [ ] OpenAI Realtime SIP primary path answers.
- [ ] Twilio/TwiML fallback path answers when Realtime is disabled.
- [ ] Firm-first ring works during configured business hours.
- [ ] Overflow activates after timeout, busy, or no-answer.
- [ ] After-hours routing bypasses firm-first ring when configured.
- [ ] Twilio status callbacks are persisted.
- [ ] Twilio signature validation rejects invalid requests.

## Emergency Safety

- [ ] Caller hears the canonical emergency boundary before normal intake.
- [ ] Emergency redirect tells the caller to call 911 immediately.
- [ ] Emergency redirect stops normal legal intake.
- [ ] Emergency redirect does not create a normal completed lead.
- [ ] Emergency redirect creates a voice session record.
- [ ] Emergency redirect creates an internal handoff note.
- [ ] Emergency redirect creates an audit event.
- [ ] Staff can distinguish `emergency_redirect` from `urgent_callback`.
- [ ] Realtime and Twilio/TwiML fallback preserve the same emergency behavior.

Canonical emergency boundary:

```text
Before we begin, if you are in immediate danger or need emergency medical help right now, please hang up and call 911. This line is for legal intake and cannot provide emergency assistance.
```

## Normal Intake

- [ ] Normal call captures caller identity and callback number.
- [ ] Normal call captures incident type, date, and location.
- [ ] Normal call captures injury and treatment status.
- [ ] Normal call captures police report status.
- [ ] Normal call captures attorney involvement.
- [ ] Normal call captures urgency, best callback time, and SMS consent.
- [ ] Normal call creates a lead.
- [ ] Normal call creates a triage assessment.
- [ ] Normal call creates a call event.
- [ ] Normal call creates a voice intake session.
- [ ] Normal call creates workflow run and workflow event records.
- [ ] Normal call creates message events where applicable.
- [ ] Normal call creates audit records.

## Staff Handoff

- [ ] Staff receives a compact handoff summary, not a raw transcript dump.
- [ ] Handoff includes lead identity.
- [ ] Handoff includes callback info.
- [ ] Handoff includes case snapshot.
- [ ] Handoff includes urgency and fit level.
- [ ] Handoff includes transfer status.
- [ ] Handoff includes recommended next action.
- [ ] Staff notification sends through the configured provider.
- [ ] Staff notification failure is visible and audited.

## Follow-Up And Worker

- [ ] SMS acknowledgement sends when consent is captured.
- [ ] SMS acknowledgement is not sent when consent is false.
- [ ] Follow-up job is queued.
- [ ] Worker consumes queued follow-up job.
- [ ] Worker records sent message events.
- [ ] Worker records workflow events.
- [ ] Worker records audit events.
- [ ] Queue failure and retry behavior are visible.
- [ ] Worker down scenario does not lose the persisted lead/session/audit trail.

## Secure Intake Continuation

- [ ] Staff can create a secure intake packet for a qualified lead.
- [ ] Staff can create document requests.
- [ ] Public upload link is signed and tenant-scoped.
- [ ] Uploaded document metadata attaches to the correct packet/request.
- [ ] Signed URLs do not expose PHI in query strings.
- [ ] Secure intake actions create audit events.

## Provider Smoke Tests

- [ ] Real SMS success path works.
- [ ] Real SMS failure path is audited.
- [ ] Real email success path works.
- [ ] Real email failure path is audited.
- [ ] Real object storage signed upload URL works.
- [ ] Real object storage failure path is audited.
- [ ] Real OpenAI Realtime SIP accept path works.
- [ ] Real OpenAI Realtime failure/disabled path fails safely.
- [ ] Real Twilio fallback webhook path works.
- [ ] Real bad Twilio signature test fails safely.
- [ ] Calendar booking path works if enabled for launch.
- [ ] E-sign preparation path works if enabled for launch.

## Persistence And Audit

- [ ] Neon contains expected organization and office records.
- [ ] Neon contains expected lead records.
- [ ] Neon contains expected call events.
- [ ] Neon contains expected voice intake sessions.
- [ ] Neon contains expected workflow runs and events.
- [ ] Neon contains expected message events.
- [ ] Neon contains expected audit events.
- [ ] Audit trail records successful actions.
- [ ] Audit trail records provider failures.
- [ ] Audit trail records emergency redirects.
- [ ] No PHI appears in URLs.
- [ ] No PHI appears in unsafe client logs.
- [ ] No secrets appear in logs.

## Rollback

- [ ] `OPENAI_REALTIME_SIP_ENABLED=false` safely disables Realtime acceptance.
- [ ] Twilio/TwiML fallback can handle calls when Realtime is unavailable.
- [ ] Twilio number can be pointed back to the firm's direct line.
- [ ] Worker failure has a clear recovery path.
- [ ] Provider failure has a clear manual follow-up path.
- [ ] Rollback steps are documented and tested before launch.

## Firm Plug-In Kit

- [ ] Firm name is configured.
- [ ] Office address is configured.
- [ ] Office timezone is configured.
- [ ] Office hours are configured.
- [ ] Firm-first ring preference is configured.
- [ ] Ring timeout is configured.
- [ ] Transfer phone number is configured in E.164 format.
- [ ] Staff notification recipient is configured.
- [ ] Staff users are created.
- [ ] Staff roles are assigned.
- [ ] SMS wording is approved.
- [ ] Emergency wording is approved.
- [ ] Intake link or phone number is verified.
- [ ] First internal test call is completed with firm staff.

## Final Gate

- [ ] Fresh clone setup works without hidden local knowledge.
- [ ] GitHub CI is green.
- [ ] Vercel web deployment is healthy.
- [ ] Voice controller deployment is healthy.
- [ ] Worker deployment is healthy.
- [ ] Provider smoke tests pass.
- [ ] Live-fire normal call passes.
- [ ] Live-fire emergency redirect passes.
- [ ] Staff handoff verification passes.
- [ ] Audit verification passes.
- [ ] Rollback verification passes.
- [ ] Firm onboarding checklist is complete.

If any item fails, PiShield is not firm-ready yet. Fix the failing item, repeat the relevant smoke test, and keep the launch blocked until the checklist is green.
