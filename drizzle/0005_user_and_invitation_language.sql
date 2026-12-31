CREATE TYPE "public"."language" AS ENUM('en', 'fr');--> statement-breakpoint
ALTER TABLE "invitations" ADD COLUMN "language" "language" DEFAULT 'en' NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "language" "language" DEFAULT 'en' NOT NULL;