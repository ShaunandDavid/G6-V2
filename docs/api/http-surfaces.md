# HTTP Surfaces

## Public

- `POST /api/public/leads`
- `POST /api/public/uploads`
- `GET /api/health`

## Webhooks

- `POST /api/webhooks/twilio/voice`
- `POST /api/webhooks/twilio/sms`

## Internal

- `POST /api/internal/leads/:leadId/assign`
- `POST /api/internal/leads/:leadId/triage`
- `POST /api/internal/admin/replay-webhook`

## Design notes

- Core route handlers run on Node.
- Webhook handlers require signed requests.
- Internal actions are expected to sit behind session auth and RBAC middleware when fully wired.
