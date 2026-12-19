-- 12/19: the old "Normal" speed is now "Insane", and a new, slower Normal sits between Beginner and Insane.
-- Scores and open runs played at the old Normal speed move to the Insane board.
UPDATE `run_best` SET `mode` = 'insane' WHERE `mode` = 'normal';--> statement-breakpoint
UPDATE `run_session` SET `mode` = 'insane' WHERE `mode` = 'normal';
