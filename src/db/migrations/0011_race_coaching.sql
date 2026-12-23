ALTER TABLE `settings` ADD `weekly_review_enabled` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `settings` ADD `weekly_review_day` text DEFAULT 'sun' NOT NULL;--> statement-breakpoint
ALTER TABLE `settings` ADD `weekly_review_time` text DEFAULT '18:00' NOT NULL;--> statement-breakpoint
ALTER TABLE `settings` ADD `race_dashboard` integer DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE `settings` ADD `nutrition_objective` text DEFAULT 'goal' NOT NULL;