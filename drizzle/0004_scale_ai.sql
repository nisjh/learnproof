CREATE TABLE `ai_cache` (
	`key` text PRIMARY KEY NOT NULL,
	`fingerprint` text NOT NULL,
	`payload` text NOT NULL,
	`source` text NOT NULL,
	`model` text,
	`expires` integer NOT NULL,
	`created` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `ai_cache_expires_idx` ON `ai_cache` (`expires`);--> statement-breakpoint
CREATE INDEX `auth_user_idx` ON `auth` (`user_id`);--> statement-breakpoint
CREATE INDEX `auth_participant_idx` ON `auth` (`participant_id`);--> statement-breakpoint
CREATE INDEX `auth_member_idx` ON `auth` (`member_id`);--> statement-breakpoint
CREATE INDEX `auth_expires_idx` ON `auth` (`expires`);--> statement-breakpoint
CREATE INDEX `classes_owner_idx` ON `classes` (`owner`);--> statement-breakpoint
CREATE INDEX `grants_user_idx` ON `grants` (`user_id`);--> statement-breakpoint
CREATE INDEX `limits_expires_idx` ON `limits` (`expires`);--> statement-breakpoint
CREATE INDEX `pilot_assignments_material_idx` ON `pilot_assignments` (`material_id`);--> statement-breakpoint
CREATE INDEX `pilot_attempts_run_idx` ON `pilot_attempts` (`run_id`,`created`);--> statement-breakpoint
CREATE INDEX `pilot_audit_owner_idx` ON `pilot_audit` (`owner`);--> statement-breakpoint
CREATE INDEX `pilot_audit_entity_idx` ON `pilot_audit` (`entity_id`);--> statement-breakpoint
CREATE INDEX `pilot_cohort_grants_user_idx` ON `pilot_cohort_grants` (`user_id`);--> statement-breakpoint
CREATE INDEX `pilot_cohorts_owner_idx` ON `pilot_cohorts` (`owner`);--> statement-breakpoint
CREATE INDEX `pilot_events_run_idx` ON `pilot_events` (`run_id`,`created`);--> statement-breakpoint
CREATE INDEX `pilot_events_item_idx` ON `pilot_events` (`run_id`,`item_id`,`kind`);--> statement-breakpoint
CREATE INDEX `pilot_materials_owner_idx` ON `pilot_materials` (`owner`,`created`);--> statement-breakpoint
CREATE INDEX `pilot_reviews_run_idx` ON `pilot_reviews` (`run_id`,`created`);--> statement-breakpoint
CREATE INDEX `pilot_runs_session_idx` ON `pilot_runs` (`session_id`);--> statement-breakpoint
CREATE INDEX `pilot_walkthroughs_owner_idx` ON `pilot_walkthroughs` (`owner`,`created`);--> statement-breakpoint
CREATE INDEX `responses_attempt_question_idx` ON `responses` (`attempt_id`,`question_id`);--> statement-breakpoint
CREATE INDEX `sessions_owner_idx` ON `sessions` (`owner`);--> statement-breakpoint
CREATE INDEX `sessions_class_created_idx` ON `sessions` (`class_id`,`created`);