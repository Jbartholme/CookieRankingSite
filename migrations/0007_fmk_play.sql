CREATE TABLE `fmk_play` (
	`id` text PRIMARY KEY NOT NULL,
	`contest_id` text NOT NULL,
	`name` text,
	`fuck_id` text NOT NULL,
	`marry_id` text NOT NULL,
	`kill_id` text NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`contest_id`) REFERENCES `contest`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`fuck_id`) REFERENCES `cookie`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`marry_id`) REFERENCES `cookie`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`kill_id`) REFERENCES `cookie`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `fmk_play_contest_idx` ON `fmk_play` (`contest_id`,`created_at`);