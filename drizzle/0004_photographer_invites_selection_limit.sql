ALTER TABLE "invitations" ADD COLUMN "role" "user_role" DEFAULT 'client' NOT NULL;--> statement-breakpoint
ALTER TABLE "libraries" ADD COLUMN "selection_limit" integer;--> statement-breakpoint
ALTER TABLE "libraries" ADD CONSTRAINT "libraries_selection_limit_min" CHECK ("libraries"."selection_limit" >= 1);