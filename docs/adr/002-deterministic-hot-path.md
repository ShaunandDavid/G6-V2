# ADR 002: Deterministic Workflows Over Agentic Orchestration

## Status

Accepted

## Context

Revenue-critical intake conversion needs explicit state, idempotent retries, traceable side effects, and predictable operator review. Agentic orchestration introduces hidden branching and makes auditability harder on the hot path.

## Decision

Use deterministic state machines and named workflow steps for intake capture, missed-call recovery, follow-up orchestration, booking progression, and secure packet flow. AI is limited to typed assistive outputs such as transcript summaries and structured extraction.

## Consequences

- State transitions are explainable and testable.
- Automated actions map cleanly to audit records.
- AI can improve operator efficiency without becoming the source of truth.
