CREATE TABLE `dbm_health_runs` (
	`id` text PRIMARY KEY NOT NULL,
	`checker_type` text NOT NULL,
	`status` text NOT NULL,
	`started_at` integer NOT NULL,
	`completed_at` integer NOT NULL,
	`checks_performed` integer NOT NULL,
	`problems_found` integer NOT NULL,
	`created_by` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `dbm_health_findings` (
	`id` text PRIMARY KEY NOT NULL,
	`run_id` text NOT NULL,
	`table_name` text NOT NULL,
	`finding_type` text NOT NULL,
	`severity` text NOT NULL,
	`description` text NOT NULL,
	`suggested_action` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `dbm_audit_events` (
	`id` text PRIMARY KEY NOT NULL,
	`actor_user_id` text NOT NULL,
	`action` text NOT NULL,
	`target_table` text NOT NULL,
	`target_id` text,
	`details` text,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `dbm_health_findings_run_id_idx` ON `dbm_health_findings` (`run_id`);--> statement-breakpoint
CREATE INDEX `dbm_audit_events_actor_idx` ON `dbm_audit_events` (`actor_user_id`);--> statement-breakpoint
CREATE INDEX `dbm_audit_events_created_idx` ON `dbm_audit_events` (`created_at`);
