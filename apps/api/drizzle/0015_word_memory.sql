CREATE TABLE "learner_words" (
	"user_id" uuid NOT NULL,
	"language" text NOT NULL,
	"word_id" text NOT NULL,
	"lesson_id" text NOT NULL,
	"lesson_version" integer NOT NULL,
	"box" integer NOT NULL,
	"due_day" text NOT NULL,
	"last_day" text NOT NULL,
	"seen" integer NOT NULL,
	"misses" integer NOT NULL,
	"kinds" jsonb DEFAULT '{}'::jsonb NOT NULL,
	CONSTRAINT "learner_words_user_id_language_word_id_pk" PRIMARY KEY("user_id","language","word_id")
);
--> statement-breakpoint
ALTER TABLE "learner_words" ADD CONSTRAINT "learner_words_user_id_learner_accounts_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."learner_accounts"("id") ON DELETE cascade ON UPDATE no action;