CREATE TABLE `email_tokens` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`token` text NOT NULL,
	`type` text NOT NULL,
	`expires` integer NOT NULL,
	`used` integer DEFAULT 0 NOT NULL,
	`created` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `email_tokens_token_unique` ON `email_tokens` (`token`);--> statement-breakpoint
CREATE TABLE `participant_accommodations` (
	`id` text PRIMARY KEY NOT NULL,
	`participant_id` text NOT NULL,
	`time_multiplier` real DEFAULT 1 NOT NULL,
	`created` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `participant_accommodations_participant_id_unique` ON `participant_accommodations` (`participant_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `participant_accommodation_unique` ON `participant_accommodations` (`participant_id`);--> statement-breakpoint
CREATE TABLE `question_bank_entries` (
	`id` text PRIMARY KEY NOT NULL,
	`bank_id` text NOT NULL,
	`question` text NOT NULL,
	`created` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `question_bank_entry_unique` ON `question_bank_entries` (`bank_id`,`question`);--> statement-breakpoint
CREATE TABLE `question_banks` (
	`id` text PRIMARY KEY NOT NULL,
	`owner` text NOT NULL,
	`name` text NOT NULL,
	`description` text,
	`visibility` text DEFAULT 'private' NOT NULL,
	`created` integer NOT NULL,
	`updated` integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE `sessions` ADD `shuffle` integer DEFAULT 0 NOT NULL;