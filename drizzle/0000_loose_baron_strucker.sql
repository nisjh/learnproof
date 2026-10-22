CREATE TABLE `attempts` (
	`id` text PRIMARY KEY NOT NULL,
	`participant_id` text NOT NULL,
	`stage` text NOT NULL,
	`started` integer NOT NULL,
	`submitted` integer,
	`score` real,
	`mode` text NOT NULL,
	`question_ids` text NOT NULL,
	`retention_due` integer
);
--> statement-breakpoint
CREATE UNIQUE INDEX `attempt_unique` ON `attempts` (`participant_id`,`stage`);--> statement-breakpoint
CREATE TABLE `auth` (
	`token` text PRIMARY KEY NOT NULL,
	`user_id` text,
	`participant_id` text,
	`expires` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `classes` (
	`id` text PRIMARY KEY NOT NULL,
	`owner` text NOT NULL,
	`name` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `feedback` (
	`participant_id` text PRIMARY KEY NOT NULL,
	`rating` integer NOT NULL,
	`text` text NOT NULL,
	`created` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `grants` (
	`session_id` text NOT NULL,
	`user_id` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `grant_unique` ON `grants` (`session_id`,`user_id`);--> statement-breakpoint
CREATE TABLE `limits` (
	`key` text PRIMARY KEY NOT NULL,
	`count` integer NOT NULL,
	`expires` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `participants` (
	`id` text PRIMARY KEY NOT NULL,
	`session_id` text NOT NULL,
	`code` text NOT NULL,
	`pin_hash` text NOT NULL,
	`study_group` text NOT NULL,
	`created` integer NOT NULL,
	`learning_started` integer,
	`review_started` integer,
	`review_completed` integer,
	`dropout` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `participant_code` ON `participants` (`session_id`,`code`);--> statement-breakpoint
CREATE TABLE `practice` (
	`id` text PRIMARY KEY NOT NULL,
	`participant_id` text NOT NULL,
	`question_id` text NOT NULL,
	`answer` text NOT NULL,
	`correct` integer NOT NULL,
	`confidence` integer NOT NULL,
	`created` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `practice_unique` ON `practice` (`participant_id`,`question_id`);--> statement-breakpoint
CREATE TABLE `responses` (
	`id` text PRIMARY KEY NOT NULL,
	`attempt_id` text NOT NULL,
	`question_id` text NOT NULL,
	`concept` text NOT NULL,
	`answer` text NOT NULL,
	`correct` integer NOT NULL,
	`confidence` integer NOT NULL,
	`time_ms` integer NOT NULL,
	`misconception` text,
	`classification` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `sessions` (
	`id` text PRIMARY KEY NOT NULL,
	`owner` text NOT NULL,
	`class_id` text NOT NULL,
	`name` text NOT NULL,
	`code` text NOT NULL,
	`code_expires` integer NOT NULL,
	`mode` text NOT NULL,
	`synthetic` integer NOT NULL,
	`approved` integer DEFAULT 0 NOT NULL,
	`school_approved` integer DEFAULT 0 NOT NULL,
	`questions` text NOT NULL,
	`stage` text DEFAULT 'closed' NOT NULL,
	`window_ends` integer DEFAULT 0 NOT NULL,
	`release` text DEFAULT '[]' NOT NULL,
	`delay_days` integer DEFAULT 7 NOT NULL,
	`short_form` integer DEFAULT 1 NOT NULL,
	`review_minutes` integer DEFAULT 5 NOT NULL,
	`created` integer NOT NULL,
	`setup_minutes` real,
	`interpret_minutes` real,
	`teacher_rating` integer,
	`teacher_feedback` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `sessions_code_unique` ON `sessions` (`code`);--> statement-breakpoint
CREATE TABLE `users` (
	`id` text PRIMARY KEY NOT NULL,
	`username` text NOT NULL,
	`password` text NOT NULL,
	`role` text NOT NULL,
	`synthetic` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `users_username_unique` ON `users` (`username`);