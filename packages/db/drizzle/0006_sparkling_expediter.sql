ALTER TABLE "app"."appointments" ADD COLUMN "organization_id" uuid NOT NULL;--> statement-breakpoint
ALTER TABLE "app"."appointments" ADD COLUMN "office_id" uuid NOT NULL;--> statement-breakpoint
ALTER TABLE "app"."appointments" ADD COLUMN "provider_event_id" varchar(128);--> statement-breakpoint
ALTER TABLE "app"."appointments" ADD COLUMN "external_url" varchar(255);--> statement-breakpoint
ALTER TABLE "app"."appointments" ADD COLUMN "created_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "app"."appointments" ADD COLUMN "updated_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "app"."appointments" ADD CONSTRAINT "appointments_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "app"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."appointments" ADD CONSTRAINT "appointments_office_id_offices_id_fk" FOREIGN KEY ("office_id") REFERENCES "app"."offices"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "appointments_lead_start_idx" ON "app"."appointments" USING btree ("lead_id","starts_at");