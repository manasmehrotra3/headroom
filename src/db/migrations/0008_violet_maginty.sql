CREATE TABLE `grocery_checks` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`week_start` text NOT NULL,
	`item_key` text NOT NULL,
	`checked` integer DEFAULT true NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `grocery_checks_week_idx` ON `grocery_checks` (`week_start`);--> statement-breakpoint
CREATE UNIQUE INDEX `grocery_checks_week_item` ON `grocery_checks` (`week_start`,`item_key`);--> statement-breakpoint
ALTER TABLE `activities` ADD `fit_detail` text;--> statement-breakpoint
ALTER TABLE `settings` ADD `theme_palette` text DEFAULT 'ocean' NOT NULL;--> statement-breakpoint
ALTER TABLE `settings` ADD `font_pair` text DEFAULT 'system' NOT NULL;