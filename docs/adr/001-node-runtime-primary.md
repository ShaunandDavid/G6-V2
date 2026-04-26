# ADR 001: Node Runtime Is Primary

## Status

Accepted

## Context

Shield PI handles protected intake, secure uploads, webhook verification, deterministic workflows, and background orchestration. These paths require richer server capabilities than lightweight edge execution is designed for.

## Decision

Use the Node.js runtime for the main business logic, protected route handlers, webhook verification, and secure intake services. Limit Edge usage to lightweight ingress concerns such as request decoration and security headers.

## Consequences

- Protected operations keep access to Node libraries, provider SDKs, and stable request parsing.
- Secure logging and redaction behavior remain centralized.
- Edge middleware remains small, fast, and free of PHI-bearing logic.
