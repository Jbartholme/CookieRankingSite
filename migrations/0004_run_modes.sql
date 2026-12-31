PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_run_best` (
	`voter_id` text NOT NULL,
	`mode` text DEFAULT 'normal' NOT NULL,
	`contest_id` text NOT NULL,
	`best_cookies` integer DEFAULT 0 NOT NULL,
	`best_meters` integer DEFAULT 0 NOT NULL,
	`cookies_at` text NOT NULL,
	`meters_at` text NOT NULL,
	`plays` integer DEFAULT 0 NOT NULL,
	PRIMARY KEY(`voter_id`, `mode`),
	FOREIGN KEY (`voter_id`) REFERENCES `voter`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`contest_id`) REFERENCES `contest`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
INSERT INTO `__new_run_best`("voter_id", "mode", "contest_id", "best_cookies", "best_meters", "cookies_at", "meters_at", "plays") SELECT "voter_id", 'normal', "contest_id", "best_cookies", "best_meters", "cookies_at", "meters_at", "plays" FROM `run_best`;--> statement-breakpoint
DROP TABLE `run_best`;--> statement-breakpoint
ALTER TABLE `__new_run_best` RENAME TO `run_best`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE INDEX `run_best_cookies_idx` ON `run_best` (`contest_id`,`mode`,`best_cookies`);--> statement-breakpoint
CREATE INDEX `run_best_meters_idx` ON `run_best` (`contest_id`,`mode`,`best_meters`);--> statement-breakpoint
ALTER TABLE `run_session` ADD `mode` text DEFAULT 'normal' NOT NULL;