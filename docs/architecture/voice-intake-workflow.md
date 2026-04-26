# PiShield Voice Intake Workflow

This is the end-to-end operating vision for the one-client PI voice intake product. The goal is simple: no qualified personal injury lead should get dropped between first contact and firm follow-up.

## Downloadable Picture Files

Use the PNG files when you want something easy to open, text, email, print, or drop into a presentation. Use the SVG files when you want a crisp scalable version. Use the PDF files when you want the easiest browser/print option without Word.

- [Download all workflow images ZIP](../assets/pishield-voice-workflow-images.zip)
- [Voice intake wall map PNG](../assets/voice-intake-wall-map.png)
- [Voice intake wall map PDF](../assets/voice-intake-wall-map.pdf)
- [Voice intake wall map SVG](../assets/voice-intake-wall-map.svg)
- [OpenAI Realtime sequence PNG](../assets/voice-intake-realtime-sequence.png)
- [OpenAI Realtime sequence PDF](../assets/voice-intake-realtime-sequence.pdf)
- [OpenAI Realtime sequence SVG](../assets/voice-intake-realtime-sequence.svg)

## Big Picture Decision Tree

```mermaid
flowchart TD
  A["Caller dials the law firm's intake number"] --> B{"Is this during configured business hours?"}

  B -- "Yes" --> C{"Firm-first ring enabled?"}
  B -- "No" --> H["After-hours protection mode"]

  C -- "Yes" --> D["Ring firm/front desk for configured seconds"]
  C -- "No" --> G["Send caller directly to PiShield voice intake"]

  D --> E{"Did firm answer?"}
  E -- "Yes" --> F["Human front desk handles call first"]
  E -- "No / busy / timeout" --> G

  F --> F1{"Was call resolved by staff?"}
  F1 -- "Yes" --> F2["Persist call event/status callback when available"]
  F1 -- "No / missed handoff" --> G

  H --> G

  G --> I{"OpenAI Realtime SIP enabled and healthy?"}
  I -- "Yes" --> J["Twilio SIP trunk sends call to OpenAI Realtime SIP"]
  I -- "No" --> K["Fallback to Twilio/TwiML Gather intake"]

  J --> L["OpenAI fires incoming-call webhook to apps/voice"]
  L --> M{"Valid OpenAI webhook and tenant configured?"}
  M -- "No" --> M1["Reject safely, record webhook/audit if tenant known"]
  M -- "Yes" --> N["PiShield accepts call and opens sideband control"]

  K --> K1["Vercel voice webhook verifies Twilio signature"]
  K1 --> K2{"Valid Twilio signature and tenant configured?"}
  K2 -- "No" --> K3["Reject 403 / fail safely"]
  K2 -- "Yes" --> O["Run structured PI intake loop"]
  N --> O

  O --> P["Emergency boundary and immediate-safety check"]
  P --> P1{"Immediate danger or emergency medical need?"}
  P1 -- "Yes" --> P2["Tell caller to hang up and call 911; stop normal intake"]
  P2 --> P3["Record emergency_redirect on voice session and audit trail"]
  P1 -- "No" --> Q["No emergency-support / no legal-advice boundary"]
  Q --> R["Collect caller identity and callback number"]
  R --> S["Collect incident type, date, location"]
  S --> T["Collect injury, treatment, police report, attorney status"]
  T --> U["Collect urgency, best callback time, SMS consent"]
  U --> V{"Low confidence, distressed caller, or urgent legal facts?"}

  V -- "Yes" --> W["Mark urgent legal callback / human review"]
  V -- "No" --> X["Classify deterministic fit level"]

  W --> Y["Confirm facts and complete structured intake"]
  X --> Y

  Y --> Z0["Persist lead, call event, voice session, triage, workflow, audit"]
  Z0 --> Z["Create clean staff handoff summary"]
  Z --> AA{"Caller consented to SMS?"}
  AA -- "Yes" --> AB["Send or queue SMS acknowledgement"]
  AA -- "No" --> AC["Record no-SMS path"]

  AB --> AD["Notify staff through configured channel"]
  AC --> AD

  AD --> AE["Lead enters staff queue"]
  AE --> AF{"Staff accepts lead as good fit?"}

  AF -- "Urgent / good fit" --> AG["Immediate callback, consult booking, packet/doc requests"]
  AF -- "Needs info" --> AH["Follow-up sequence and staff review"]
  AF -- "Not a fit" --> AI["Decline/archive with audit trail"]

  AG --> AJ["Qualified / booked / retained path"]
  AH --> AJ
  AI --> AK["Closed with reason"]
```

## Primary Realtime Sequence

```mermaid
sequenceDiagram
  participant Caller
  participant Twilio as Twilio Number/SIP Trunk
  participant OpenAI as OpenAI Realtime SIP
  participant Voice as apps/voice Persistent Controller
  participant DB as Postgres
  participant Staff as Staff Workspace
  participant SMS as SMS Provider

  Caller->>Twilio: Calls law firm number
  Twilio->>Twilio: Apply business-hours / overflow routing
  Twilio->>OpenAI: SIP INVITE to OpenAI SIP endpoint
  OpenAI->>Voice: realtime.call.incoming webhook
  Voice->>Voice: Verify OpenAI webhook signature
  Voice->>DB: Resolve tenant and office
  Voice->>DB: Record webhook delivery and audit event
  Voice->>OpenAI: Accept call with model, voice, instructions, tools
  Voice->>OpenAI: Open sideband WebSocket
  OpenAI->>Caller: Live voice intake conversation
  OpenAI->>Voice: complete_pi_intake tool call
  Voice->>DB: Create lead, call event, voice session, triage
  Voice->>DB: Create workflow events and audit trail
  Voice->>DB: Store staff handoff note
  Voice->>SMS: Send acknowledgement if consented
  SMS-->>Voice: Provider message id or error
  Voice->>DB: Store message event or failure audit
  Voice->>Staff: Staff sees clean handoff in queue
```

## A-To-Z Flow

1. A caller dials the law firm's public intake number.
2. Twilio receives the call.
3. The routing layer checks office hours and the firm's chosen first-shot setting.
4. If the firm-first option is on and the call is during business hours, Twilio rings the firm/front desk for the configured timeout.
5. If staff answers, the firm gets the first shot and PiShield records what it can from status callbacks.
6. If staff does not answer, the line is busy, the timeout is exceeded, or the call is after hours, PiShield overflow activates.
7. The preferred voice path sends the call through Twilio SIP trunking into OpenAI Realtime SIP.
8. OpenAI sends `realtime.call.incoming` to the persistent `apps/voice` controller.
9. `apps/voice` verifies the OpenAI webhook signature.
10. `apps/voice` resolves the configured one-client tenant and office.
11. If Realtime SIP is disabled, the controller rejects the call safely and records the rejected webhook and audit event when tenant context is available.
12. If Realtime SIP is enabled, the controller accepts the call with strict PI intake instructions and the typed `complete_pi_intake` and `record_emergency_redirect` tools.
13. The controller opens the sideband WebSocket so PiShield, not the model alone, owns business logic and tool handling.
14. The voice experience opens with the emergency boundary: "Before we begin, if you are in immediate danger or need emergency medical help right now, please hang up and call 911. This line is for legal intake and cannot provide emergency assistance."
15. If the caller indicates immediate danger or urgent medical need, PiShield tells the caller to call 911 immediately, stops normal intake, and records `emergency_redirect` on the voice session and audit trail.
16. If no emergency is indicated, the voice experience sets the no-legal-advice/no-promises boundary.
17. The voice experience collects identity and callback, incident facts, injury/treatment/police/attorney status, urgency, best callback time, and SMS consent.
18. The system confirms key facts before completion.
19. If the caller is distressed, confused, urgent, or low-confidence but not in an active emergency, the intake is marked for urgent legal callback/human review.
20. The model calls the typed tool with structured data.
21. PiShield validates the tool payload with Zod.
22. PiShield creates the lead and links it to the correct org and office.
23. PiShield stores the call event, voice intake session, triage assessment, workflow run, workflow event, and audit events.
24. PiShield creates a clean staff handoff summary, not a giant transcript dump.
25. If the caller consented to SMS, PiShield sends or queues the SMS acknowledgement.
26. If staff notification email is configured, PiShield sends the handoff to staff and records the message event.
27. The lead appears in the staff workspace.
28. Staff reviews urgency, fit level, callback info, source, handoff, and action history.
29. Staff chooses the next action: urgent callback, normal callback, consult booking, more-info follow-up, disqualification, or archive.
30. Follow-up jobs, packet requests, booking, and later signing flows continue from the same system of record.

## Intake Fields Captured

```text
caller full name
callback number
incident type
incident date
incident location
whether there was an injury
brief injury description
whether treatment has started
whether a police report exists
whether another attorney is already involved
urgency level
short freeform summary
best callback time
consent to receive follow-up SMS
```

## Decision Outcomes

```mermaid
flowchart TD
  A["Call begins"] --> A1{"Emergency indicators present?"}
  A1 -- "Yes" --> A2["Emergency redirect: tell caller to call 911; stop intake; audit"]
  A1 -- "No" --> B["Normal legal intake may continue"]
  B --> C{"Already represented?"}
  C -- "Yes" --> D["Likely disqualified / human review before contact"]
  C -- "No" --> E{"High urgency or serious injury indicators?"}
  E -- "Yes" --> F["Urgent legal callback"]
  E -- "No" --> G{"Injury plus treatment started?"}
  G -- "Yes" --> H["Good-fit lead / likely qualified"]
  G -- "No" --> I{"Enough facts to evaluate?"}
  I -- "No" --> J["Needs more info"]
  I -- "Yes" --> K["Possible-fit human review"]

  D --> L["Staff queue with reason"]
  F --> L
  H --> L
  J --> L
  K --> L
```

## Emergency Handling Policy

PiShield is a legal intake line, not an emergency response line. Caller safety always has priority over intake completion.

Canonical opening language:

```text
Before we begin, if you are in immediate danger or need emergency medical help right now, please hang up and call 911. This line is for legal intake and cannot provide emergency assistance.
```

Operating rules:

- Emergency screening is the first gate before normal intake.
- If the caller indicates immediate danger or urgent medical need, PiShield stops normal intake.
- PiShield instructs the caller to call 911 immediately. If someone is with them, PiShield may ask that person to call 911.
- PiShield must not continue gathering detailed case facts in that moment.
- PiShield may capture only minimal safe follow-up context if it does not delay or confuse the emergency instruction.
- The event is recorded as `emergency_redirect` on the voice session and audit trail.
- Fallback Twilio/TwiML paths must preserve the same safety behavior.

Emergency trigger examples:

- Immediate danger
- Needs ambulance or ER now
- Passed out or losing consciousness
- Trouble breathing
- Severe bleeding
- Head injury with confusion
- Child involved and unstable
- Caller too distressed, disoriented, or impaired to proceed safely

Outcome definitions:

- `emergency_redirect`: possible medical/safety emergency; caller told to call 911; intake stops.
- `urgent_callback`: serious facts but no active emergency; intake may complete and staff should call quickly.
- Normal intake: standard path with identity, callback, incident facts, triage, handoff, and follow-up.

## Client Configuration Questions

- Confirm whether the law firm wants custom emergency wording in addition to the baseline safety language.
- Confirm whether emergency-redirect events should notify a specific staff email/SMS address.
- Confirm whether minimal callback capture is desired before stopping, or whether the system should fully stop after the 911 instruction.

## Engineering Notes

- Emergency redirect must be deterministic and auditable, not a vague model-only judgment.
- The structured tool/outcome model supports `emergency_redirect`.
- Staff handoff must clearly show when intake was intentionally stopped for safety reasons.
- The audit trail must record the redirect reason.
- Primary Realtime and Twilio/TwiML fallback paths must preserve the same safety behavior.

## Fallback And Failure Paths

| Situation                       | What Happens                                    | Why                                                 |
| ------------------------------- | ----------------------------------------------- | --------------------------------------------------- |
| Firm answers first              | Staff handles call                              | The firm gets the first shot when configured        |
| Firm does not answer            | Overflow activates                              | Prevents missed-call leakage                        |
| After hours                     | Voice intake starts immediately                 | Protects paid leads outside office hours            |
| OpenAI Realtime enabled         | Use Realtime SIP plus sideband controller       | Best conversation quality and interruption handling |
| OpenAI Realtime disabled        | Reject safely and use configured fallback route | Allows controlled rollback                          |
| OpenAI webhook invalid          | Reject/fail safely                              | Prevents spoofed call events                        |
| Twilio fallback webhook invalid | Return 403                                      | Protects fallback ingress                           |
| Emergency indicators present    | Stop legal intake and redirect caller to 911    | Caller safety overrides intake completion           |
| Caller refuses SMS consent      | Do not send SMS                                 | Consent boundary stays explicit                     |
| SMS provider fails              | Audit failure, keep lead and handoff            | Staff can still manually follow up                  |
| Staff email fails               | Audit failure, keep DB handoff                  | Database remains source of truth                    |
| DB unavailable                  | Do not pretend intake succeeded                 | Better to fail safe than create unaudited work      |

## Staff Handoff Format

Every completed intake should produce a compact handoff like this:

```text
Lead identity: Maria Lane
Callback info: +14045550199; best time: this afternoon
Case snapshot: rear-end auto accident; date: 2026-04-15; location: Main Street in Atlanta
Injury/treatment: Neck and back pain after the crash; treatment started: yes
Police report: yes; attorney involved: no
Urgency: high; fit level: urgent_review; outcome: urgent_callback
Transfer status: openai_realtime_sip
Recommended next action: Call immediately. Caller reported high-urgency injury indicators.
Caller summary: Other driver hit her from behind and insurance has already called.
```

## Launch Configuration Options

| Option                | Default Launch Recommendation      | Notes                                            |
| --------------------- | ---------------------------------- | ------------------------------------------------ |
| Firm-first ring       | On during business hours           | Gives the firm first shot before overflow        |
| Ring timeout          | 15 to 25 seconds                   | Tune after live call testing                     |
| After-hours mode      | On                                 | Direct to protected intake                       |
| Emergency gate        | Always on                          | First gate before normal intake                  |
| OpenAI Realtime SIP   | Primary                            | Better live conversation path                    |
| Twilio/TwiML Gather   | Fallback                           | Keep live for rollback and reliability           |
| SMS acknowledgement   | On with consent                    | Never send if consent is false                   |
| Staff email handoff   | On if email provider is configured | DB handoff still remains primary                 |
| Live transfer from AI | Later controlled enhancement       | Do not overbuild before first client smoke tests |

## Product Principle

OpenAI Realtime is the conversation layer. Twilio is the phone/SIP layer. PiShield is the system of record.

The voice brain may collect facts, but PiShield owns:

```text
tenant context
lead state
workflow transitions
audit trail
message history
staff handoff
follow-up discipline
secure intake continuation
```
