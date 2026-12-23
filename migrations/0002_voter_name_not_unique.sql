DROP INDEX `voter_contest_name_uq`;--> statement-breakpoint
CREATE INDEX `voter_contest_name_idx` ON `voter` (`contest_id`,`name_norm`);