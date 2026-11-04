CREATE TABLE `pilot_assignments` (
	`session_id` text PRIMARY KEY NOT NULL,
	`objective` text NOT NULL,
	`concepts` text NOT NULL,
	`material_id` text,
	`policy_version` text NOT NULL,
	`approved_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `pilot_attempts` (
	`id` text PRIMARY KEY NOT NULL,
	`run_id` text NOT NULL,
	`decision_id` text NOT NULL,
	`item_id` text NOT NULL,
	`answer` text NOT NULL,
	`confidence` integer NOT NULL,
	`verification` text NOT NULL,
	`reasoning` text,
	`elapsed_ms` integer,
	`hint_count` integer NOT NULL,
	`created` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `pilot_attempts_decision_id_unique` ON `pilot_attempts` (`decision_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `pilot_item_once` ON `pilot_attempts` (`run_id`,`item_id`);--> statement-breakpoint
CREATE TABLE `pilot_audit` (
	`id` text PRIMARY KEY NOT NULL,
	`owner` text NOT NULL,
	`entity_id` text NOT NULL,
	`action` text NOT NULL,
	`created` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `pilot_cohort_grants` (
	`cohort_id` text NOT NULL,
	`user_id` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `pilot_cohort_grant` ON `pilot_cohort_grants` (`cohort_id`,`user_id`);--> statement-breakpoint
CREATE TABLE `pilot_cohorts` (
	`id` text PRIMARY KEY NOT NULL,
	`owner` text NOT NULL,
	`name` text NOT NULL,
	`synthetic` integer NOT NULL,
	`created` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `pilot_decisions` (
	`id` text PRIMARY KEY NOT NULL,
	`run_id` text NOT NULL,
	`sequence` integer NOT NULL,
	`item_id` text,
	`decision` text NOT NULL,
	`created` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `pilot_decision_sequence` ON `pilot_decisions` (`run_id`,`sequence`);--> statement-breakpoint
CREATE TABLE `pilot_events` (
	`id` text PRIMARY KEY NOT NULL,
	`run_id` text NOT NULL,
	`item_id` text,
	`kind` text NOT NULL,
	`data` text NOT NULL,
	`created` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `pilot_materials` (
	`id` text PRIMARY KEY NOT NULL,
	`owner` text NOT NULL,
	`name` text NOT NULL,
	`data` text NOT NULL,
	`size` integer NOT NULL,
	`extracted` text NOT NULL,
	`extraction_status` text NOT NULL,
	`concepts` text NOT NULL,
	`objective` text,
	`approved` integer DEFAULT 0 NOT NULL,
	`created` integer NOT NULL,
	`expires` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `pilot_outcomes` (
	`id` text PRIMARY KEY NOT NULL,
	`cohort_id` text NOT NULL,
	`alias` text NOT NULL,
	`condition` text NOT NULL,
	`baseline` real,
	`post` real,
	`delayed` real,
	`independent` integer NOT NULL,
	`source` text NOT NULL,
	`assessment_date` text NOT NULL,
	`created` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `pilot_outcome_alias` ON `pilot_outcomes` (`cohort_id`,`alias`);--> statement-breakpoint
CREATE TABLE `pilot_reviews` (
	`id` text PRIMARY KEY NOT NULL,
	`run_id` text NOT NULL,
	`teacher_id` text NOT NULL,
	`misconception` text NOT NULL,
	`action` text NOT NULL,
	`reason` text NOT NULL,
	`created` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `pilot_runs` (
	`id` text PRIMARY KEY NOT NULL,
	`participant_id` text NOT NULL,
	`session_id` text NOT NULL,
	`created` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `pilot_runs_participant_id_unique` ON `pilot_runs` (`participant_id`);--> statement-breakpoint
CREATE TABLE `pilot_walkthroughs` (
	`id` text PRIMARY KEY NOT NULL,
	`owner` text NOT NULL,
	`task` text NOT NULL,
	`completed` integer NOT NULL,
	`duration_ms` integer,
	`confusion` text,
	`comment` text,
	`suggestion` text,
	`external_consent` integer NOT NULL,
	`version` text NOT NULL,
	`created` integer NOT NULL
);
