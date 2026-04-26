# Runbook: Webhook Failures

1. Confirm provider delivery status and timestamp.
2. Verify signature configuration and header presence.
3. Check `webhook_deliveries` for idempotency key collisions or signature failures.
4. Inspect structured logs using correlation ID.
5. Replay safe events through the replay endpoint or worker queue after root cause is fixed.
6. Record remediation steps in `incidents` if failures affected conversion or secure intake.
