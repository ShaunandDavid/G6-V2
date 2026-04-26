CREATE TYPE "public"."document_request_status" AS ENUM('requested', 'upload_granted', 'uploaded', 'reviewed', 'waived', 'canceled');--> statement-breakpoint
CREATE TYPE "public"."intake_packet_status" AS ENUM('draft', 'documents_requested', 'collecting_documents', 'ready_for_signature', 'signature_prepared', 'completed', 'canceled');--> statement-breakpoint
CREATE TYPE "public"."signature_status" AS ENUM('prepared', 'sent', 'signed', 'declined', 'voided');--> statement-breakpoint
ALTER TABLE "secure_intake"."document_requests" ALTER COLUMN "intake_packet_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "secure_intake"."document_requests" ALTER COLUMN "status" SET DEFAULT 'requested'::"public"."document_request_status";--> statement-breakpoint
ALTER TABLE "secure_intake"."document_requests" ALTER COLUMN "status" SET DATA TYPE "public"."document_request_status" USING "status"::"public"."document_request_status";--> statement-breakpoint
ALTER TABLE "secure_intake"."intake_packets" ALTER COLUMN "status" SET DEFAULT 'draft'::"public"."intake_packet_status";--> statement-breakpoint
ALTER TABLE "secure_intake"."intake_packets" ALTER COLUMN "status" SET DATA TYPE "public"."intake_packet_status" USING "status"::"public"."intake_packet_status";--> statement-breakpoint
ALTER TABLE "secure_intake"."signatures" ALTER COLUMN "status" SET DEFAULT 'prepared'::"public"."signature_status";--> statement-breakpoint
ALTER TABLE "secure_intake"."signatures" ALTER COLUMN "status" SET DATA TYPE "public"."signature_status" USING "status"::"public"."signature_status";--> statement-breakpoint
ALTER TABLE "secure_intake"."document_requests" ADD COLUMN "organization_id" uuid NOT NULL;--> statement-breakpoint
ALTER TABLE "secure_intake"."document_requests" ADD COLUMN "office_id" uuid NOT NULL;--> statement-breakpoint
ALTER TABLE "secure_intake"."document_requests" ADD COLUMN "title" varchar(180) NOT NULL;--> statement-breakpoint
ALTER TABLE "secure_intake"."document_requests" ADD COLUMN "instructions" text;--> statement-breakpoint
ALTER TABLE "secure_intake"."document_requests" ADD COLUMN "required" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "secure_intake"."document_requests" ADD COLUMN "requested_by_user_id" uuid;--> statement-breakpoint
ALTER TABLE "secure_intake"."document_requests" ADD COLUMN "linked_document_id" uuid;--> statement-breakpoint
ALTER TABLE "secure_intake"."document_requests" ADD COLUMN "upload_granted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "secure_intake"."document_requests" ADD COLUMN "uploaded_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "secure_intake"."document_requests" ADD COLUMN "reviewed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "secure_intake"."document_requests" ADD COLUMN "created_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "secure_intake"."document_requests" ADD COLUMN "updated_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "secure_intake"."documents" ADD COLUMN "document_request_id" uuid;--> statement-breakpoint
ALTER TABLE "secure_intake"."intake_packets" ADD COLUMN "organization_id" uuid NOT NULL;--> statement-breakpoint
ALTER TABLE "secure_intake"."intake_packets" ADD COLUMN "office_id" uuid NOT NULL;--> statement-breakpoint
ALTER TABLE "secure_intake"."intake_packets" ADD COLUMN "created_by_user_id" uuid;--> statement-breakpoint
ALTER TABLE "secure_intake"."intake_packets" ADD COLUMN "completed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "secure_intake"."intake_packets" ADD COLUMN "updated_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "secure_intake"."signatures" ADD COLUMN "intake_packet_id" uuid NOT NULL;--> statement-breakpoint
ALTER TABLE "secure_intake"."signatures" ADD COLUMN "organization_id" uuid NOT NULL;--> statement-breakpoint
ALTER TABLE "secure_intake"."signatures" ADD COLUMN "office_id" uuid NOT NULL;--> statement-breakpoint
ALTER TABLE "secure_intake"."signatures" ADD COLUMN "signing_url" varchar(255);--> statement-breakpoint
ALTER TABLE "secure_intake"."signatures" ADD COLUMN "prepared_by_user_id" uuid;--> statement-breakpoint
ALTER TABLE "secure_intake"."signatures" ADD COLUMN "prepared_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "secure_intake"."signatures" ADD COLUMN "sent_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "secure_intake"."signatures" ADD COLUMN "updated_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "secure_intake"."document_requests" ADD CONSTRAINT "document_requests_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "app"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "secure_intake"."document_requests" ADD CONSTRAINT "document_requests_office_id_offices_id_fk" FOREIGN KEY ("office_id") REFERENCES "app"."offices"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "secure_intake"."document_requests" ADD CONSTRAINT "document_requests_requested_by_user_id_users_id_fk" FOREIGN KEY ("requested_by_user_id") REFERENCES "app"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "secure_intake"."document_requests" ADD CONSTRAINT "document_requests_linked_document_id_documents_id_fk" FOREIGN KEY ("linked_document_id") REFERENCES "secure_intake"."documents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "secure_intake"."documents" ADD CONSTRAINT "documents_document_request_id_document_requests_id_fk" FOREIGN KEY ("document_request_id") REFERENCES "secure_intake"."document_requests"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "secure_intake"."intake_packets" ADD CONSTRAINT "intake_packets_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "app"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "secure_intake"."intake_packets" ADD CONSTRAINT "intake_packets_office_id_offices_id_fk" FOREIGN KEY ("office_id") REFERENCES "app"."offices"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "secure_intake"."intake_packets" ADD CONSTRAINT "intake_packets_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "app"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "secure_intake"."signatures" ADD CONSTRAINT "signatures_intake_packet_id_intake_packets_id_fk" FOREIGN KEY ("intake_packet_id") REFERENCES "secure_intake"."intake_packets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "secure_intake"."signatures" ADD CONSTRAINT "signatures_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "app"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "secure_intake"."signatures" ADD CONSTRAINT "signatures_office_id_offices_id_fk" FOREIGN KEY ("office_id") REFERENCES "app"."offices"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "secure_intake"."signatures" ADD CONSTRAINT "signatures_prepared_by_user_id_users_id_fk" FOREIGN KEY ("prepared_by_user_id") REFERENCES "app"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "signatures_provider_packet_id_idx" ON "secure_intake"."signatures" USING btree ("provider_packet_id");