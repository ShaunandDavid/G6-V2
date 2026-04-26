ALTER TABLE "app"."offices" ADD COLUMN "public_key" varchar(80);--> statement-breakpoint
ALTER TABLE "app"."offices" ADD COLUMN "accepts_public_intake" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "app"."offices" ADD COLUMN "is_primary_public_intake" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "app"."organizations" ADD COLUMN "public_key" varchar(80);--> statement-breakpoint
UPDATE "app"."organizations"
SET "public_key" = LEFT(
  CONCAT(
    TRIM(BOTH '-' FROM LOWER(REGEXP_REPLACE("name", '[^a-zA-Z0-9]+', '-', 'g'))),
    '-',
    RIGHT(REPLACE("id"::text, '-', ''), 6)
  ),
  80
)
WHERE "public_key" IS NULL;--> statement-breakpoint
UPDATE "app"."offices"
SET "public_key" = LEFT(
  CONCAT(
    TRIM(BOTH '-' FROM LOWER(REGEXP_REPLACE("name", '[^a-zA-Z0-9]+', '-', 'g'))),
    '-',
    RIGHT(REPLACE("id"::text, '-', ''), 6)
  ),
  80
)
WHERE "public_key" IS NULL;--> statement-breakpoint
ALTER TABLE "app"."organizations" ALTER COLUMN "public_key" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "app"."offices" ALTER COLUMN "public_key" SET NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "offices_organization_public_key_idx" ON "app"."offices" USING btree ("organization_id","public_key");--> statement-breakpoint
CREATE UNIQUE INDEX "organizations_public_key_idx" ON "app"."organizations" USING btree ("public_key");
