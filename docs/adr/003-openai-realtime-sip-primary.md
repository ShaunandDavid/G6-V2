# ADR 003: OpenAI Realtime SIP As Primary Voice Layer

## Status

Accepted for the first one-client launch path.

## Context

PiShield's revenue-critical phone path needs a natural live conversation layer without moving business state into an agent. Vercel remains the right host for the Next.js web product, but it is not the right place for a long-lived Realtime sideband WebSocket or persistent voice controller.

OpenAI Realtime SIP supports a SIP trunk provider, such as Twilio, pointing calls to OpenAI's SIP endpoint. OpenAI then sends an incoming-call webhook to the application server, and the server accepts or rejects the call while configuring the Realtime session. A server-side sideband WebSocket can stay attached to the call for tool handling, monitoring, instruction updates, and deterministic business logic.

## Decision

Use OpenAI Realtime SIP as the primary live voice layer and keep Twilio/TwiML Gather as the safe fallback path.

The production voice topology is:

```text
Twilio phone number / SIP trunk
  -> OpenAI Realtime SIP
  -> apps/voice persistent controller
  -> Postgres, workflows, audit, staff handoff, SMS follow-up
```

`apps/web` stays on Vercel. `apps/worker` and `apps/voice` deploy as persistent services. PiShield remains the system of record for tenant resolution, workflow state, lead creation, audit events, message history, and handoff summaries.

## Consequences

- Realtime conversation quality and interruption handling become the primary voice experience.
- The voice controller must be deployed on a long-running host with stable outbound WebSocket access.
- OpenAI Realtime SIP can be disabled with `OPENAI_REALTIME_SIP_ENABLED=false`, leaving the Twilio/TwiML fallback available.
- AI may collect and structure intake facts, but deterministic PiShield services own all workflow state changes and audit records.
- Live launch requires OpenAI webhook secret configuration, SIP trunk configuration, and a real call smoke test before client cutover.
