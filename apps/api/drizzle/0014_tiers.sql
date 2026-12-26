ALTER TABLE "courses" ADD COLUMN "tier" text DEFAULT 'beginner' NOT NULL;--> statement-breakpoint
ALTER TABLE "languages" ADD COLUMN "tier_stars" jsonb DEFAULT '{}'::jsonb NOT NULL;