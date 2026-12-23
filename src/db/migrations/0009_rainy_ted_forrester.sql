CREATE TABLE `meal_combo_items` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`combo_id` integer NOT NULL,
	`food_id` text NOT NULL,
	`food_name` text NOT NULL,
	`serving_label` text NOT NULL,
	`quantity` real NOT NULL,
	`grams` real NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE INDEX `meal_combo_items_combo_idx` ON `meal_combo_items` (`combo_id`);--> statement-breakpoint
CREATE TABLE `meal_combos` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`default_slot` text,
	`use_count` integer DEFAULT 0 NOT NULL,
	`last_used_at` integer,
	`created_at` integer NOT NULL
);
