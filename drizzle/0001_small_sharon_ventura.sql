CREATE TABLE `class_members` (
	`id` text PRIMARY KEY NOT NULL,
	`class_id` text NOT NULL,
	`alias` text NOT NULL,
	`password` text NOT NULL,
	`created` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `class_alias` ON `class_members` (`class_id`,`alias`);--> statement-breakpoint
CREATE TABLE `teacher_drafts` (
	`user_id` text PRIMARY KEY NOT NULL,
	`draft` text NOT NULL,
	`updated` integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE `attempts` ADD `draft` text DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TABLE `auth` ADD `member_id` text;--> statement-breakpoint
ALTER TABLE `classes` ADD `join_code` text;--> statement-breakpoint
CREATE UNIQUE INDEX `classes_join_code_unique` ON `classes` (`join_code`);--> statement-breakpoint
ALTER TABLE `participants` ADD `member_id` text;--> statement-breakpoint
CREATE UNIQUE INDEX `participant_member` ON `participants` (`session_id`,`member_id`);--> statement-breakpoint
ALTER TABLE `sessions` ADD `check_type` text DEFAULT 'full' NOT NULL;--> statement-breakpoint
ALTER TABLE `sessions` ADD `workflow` text DEFAULT 'legacy' NOT NULL;--> statement-breakpoint
ALTER TABLE `sessions` ADD `objective` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `sessions` ADD `due_at` integer;--> statement-breakpoint
ALTER TABLE `sessions` ADD `time_limit` integer DEFAULT 20 NOT NULL;--> statement-breakpoint
ALTER TABLE `sessions` ADD `resources` text DEFAULT 'Teacher-defined conditions' NOT NULL;