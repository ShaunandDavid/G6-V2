# Data Classification Guide

## Classes

- `public`: marketing copy, general product metadata, non-sensitive configuration labels
- `internal`: operational settings, routing rules, templates without lead data
- `pii`: names, phone numbers, email addresses, source metadata tied to a person
- `phi`: medical treatment details, injury descriptions, packet content, uploaded records
- `restricted`: audit chains, signed URLs, incident records, security-sensitive configuration

## Handling rules

- PII and PHI must never be placed in query strings.
- PHI must never be emitted to client analytics.
- Edge middleware must not log request bodies.
- Secure intake documents belong in the `secure_intake` schema and secure bucket prefix.
- Audit records should store references and diffs carefully, with redaction when rendered.

## Default observability stance

- Log correlation IDs, route names, and lead IDs when safe.
- Redact free-text summaries, message bodies, and document references before logging.
- Treat transcription outputs as PHI-adjacent until reviewed.

## Retention hooks

- Lead operational records and secure intake packet records should support independent retention windows.
- Export and deletion actions must create immutable audit records.
- Document downloads and external exports should be logged as restricted security events.
