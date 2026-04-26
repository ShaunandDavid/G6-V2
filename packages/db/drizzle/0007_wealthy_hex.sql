CREATE TABLE "app"."voice_intake_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"office_id" uuid NOT NULL,
	"lead_id" uuid,
	"call_sid" varchar(128) NOT NULL,
	"from_phone" varchar(24) NOT NULL,
	"to_phone" varchar(24) NOT NULL,
	"status" varchar(48) NOT NULL,
	"current_step" varchar(64) NOT NULL,
	"collected_fields" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"transcript" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"handoff_summary" text,
	"decision_outcome" varchar(80),
	"fit_level" "triage_category",
	"transfer_status" varchar(64),
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "app"."voice_intake_sessions" ADD CONSTRAINT "voice_intake_sessions_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "app"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."voice_intake_sessions" ADD CONSTRAINT "voice_intake_sessions_office_id_offices_id_fk" FOREIGN KEY ("office_id") REFERENCES "app"."offices"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."voice_intake_sessions" ADD CONSTRAINT "voice_intake_sessions_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "app"."leads"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "voice_intake_sessions_call_sid_idx" ON "app"."voice_intake_sessions" USING btree ("call_sid");--> statement-breakpoint
CREATE UNIQUE INDEX "call_events_provider_call_sid_idx" ON "app"."call_events" USING btree ("provider","call_sid");