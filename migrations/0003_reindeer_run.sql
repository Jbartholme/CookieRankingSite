CREATE TABLE `run_best` (
	`voter_id` text PRIMARY KEY NOT NULL,
	`contest_id` text NOT NULL,
	`best_cookies` integer DEFAULT 0 NOT NULL,
	`best_meters` integer DEFAULT 0 NOT NULL,
	`cookies_at` text NOT NULL,
	`meters_at` text NOT NULL,
	`plays` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`voter_id`) REFERENCES `voter`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`contest_id`) REFERENCES `contest`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `run_best_cookies_idx` ON `run_best` (`contest_id`,`best_cookies`);--> statement-breakpoint
CREATE INDEX `run_best_meters_idx` ON `run_best` (`contest_id`,`best_meters`);--> statement-breakpoint
CREATE TABLE `run_session` (
	`id` text PRIMARY KEY NOT NULL,
	`contest_id` text NOT NULL,
	`voter_id` text NOT NULL,
	`started_at` text NOT NULL,
	`finished_at` text,
	FOREIGN KEY (`contest_id`) REFERENCES `contest`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`voter_id`) REFERENCES `voter`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `run_session_started_idx` ON `run_session` (`started_at`);