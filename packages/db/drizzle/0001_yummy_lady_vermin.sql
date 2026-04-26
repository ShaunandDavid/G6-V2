CREATE TYPE "public"."document_status" AS ENUM('upload_granted', 'available', 'archived');--> statement-breakpoint
ALTER TABLE "app"."message_events" ALTER COLUMN "lead_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "secure_intake"."documents" ADD COLUMN "storage_bucket" varchar(120) NOT NULL;--> statement-breakpoint
ALTER TABLE "secure_intake"."documents" ADD COLUMN "file_name" varchar(255) NOT NULL;--> statement-breakpoint
ALTER TABLE "secure_intake"."documents" ADD COLUMN "content_type" varchar(120) NOT NULL;--> statement-breakpoint
ALTER TABLE "secure_intake"."documents" ADD COLUMN "status" "document_status" DEFAULT 'upload_granted' NOT NULL;--> statement-breakpoint
ALTER TABLE "secure_intake"."documents" ADD COLUMN "upload_granted_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "secure_intake"."documents" ADD COLUMN "uploaded_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "secure_intake"."documents" ADD COLUMN "updated_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "documents_storage_key_idx" ON "secure_intake"."documents" USING btree ("storage_key");--> statement-breakpoint
CREATE UNIQUE INDEX "workflow_runs_idempotency_idx" ON "app"."workflow_runs" USING btree ("idempotency_key");