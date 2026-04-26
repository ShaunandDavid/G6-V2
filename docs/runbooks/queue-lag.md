# Runbook: Queue Lag

1. Check worker health and `pg-boss` backlog depth.
2. Inspect delayed follow-up jobs for high retry or poison-message patterns.
3. Prioritize `follow-up.send` and `webhook.replay` queues if lead response SLA is at risk.
4. Scale worker concurrency or add capacity.
5. Capture an incident if queue lag threatens speed-to-lead or after-hours recovery.
