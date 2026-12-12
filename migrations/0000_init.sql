CREATE TABLE `contest` (
	`id` text PRIMARY KEY NOT NULL,
	`slug` text NOT NULL,
	`title` text NOT NULL,
	`closes_at` text NOT NULL,
	`is_current` integer DEFAULT 0 NOT NULL,
	`closed_at` text,
	`purged_at` text,
	`music_key` text,
	`results_version` integer DEFAULT 0 NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `contest_slug_uq` ON `contest` (`slug`);--> statement-breakpoint
CREATE TABLE `cookie` (
	`id` text PRIMARY KEY NOT NULL,
	`contest_id` text NOT NULL,
	`key` text NOT NULL,
	`grp` text NOT NULL,
	`name` text NOT NULL,
	`photo_key` text,
	FOREIGN KEY (`contest_id`) REFERENCES `contest`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `cookie_contest_key_uq` ON `cookie` (`contest_id`,`key`);--> statement-breakpoint
CREATE UNIQUE INDEX `cookie_contest_name_uq` ON `cookie` (`contest_id`,`name`);--> statement-breakpoint
CREATE TABLE `rate_limit` (
	`kind` text NOT NULL,
	`ip_hash` text NOT NULL,
	`window_start` text NOT NULL,
	`count` integer DEFAULT 0 NOT NULL,
	PRIMARY KEY(`kind`, `ip_hash`, `window_start`)
);
--> statement-breakpoint
CREATE TABLE `result_snapshot` (
	`contest_id` text PRIMARY KEY NOT NULL,
	`results_json` text NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`contest_id`) REFERENCES `contest`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `verdict_cache` (
	`contest_id` text NOT NULL,
	`list_id` text NOT NULL,
	`input_hash` text NOT NULL,
	`text` text NOT NULL,
	`created_at` text NOT NULL,
	PRIMARY KEY(`contest_id`, `list_id`),
	FOREIGN KEY (`contest_id`) REFERENCES `contest`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `vote` (
	`voter_id` text NOT NULL,
	`cookie_id` text NOT NULL,
	`choice` text NOT NULL,
	PRIMARY KEY(`voter_id`, `cookie_id`),
	FOREIGN KEY (`voter_id`) REFERENCES `voter`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`cookie_id`) REFERENCES `cookie`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `vote_cookie_idx` ON `vote` (`cookie_id`);--> statement-breakpoint
CREATE TABLE `voter` (
	`id` text PRIMARY KEY NOT NULL,
	`contest_id` text NOT NULL,
	`name_display` text,
	`name_norm` text,
	`device_hash` text,
	`ip_hash` text,
	`recovery_hash` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`contest_id`) REFERENCES `contest`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `voter_contest_name_uq` ON `voter` (`contest_id`,`name_norm`);--> statement-breakpoint
CREATE INDEX `voter_recovery_idx` ON `voter` (`recovery_hash`);