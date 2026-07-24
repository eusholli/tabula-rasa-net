CREATE TABLE `metrics` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`key` text NOT NULL,
	`value` real NOT NULL,
	`unit` text,
	`captured_at` integer NOT NULL,
	`meta` text
);
--> statement-breakpoint
CREATE INDEX `metrics_key_idx` ON `metrics` (`key`,`captured_at`);--> statement-breakpoint
CREATE TABLE `targets` (
	`key` text PRIMARY KEY NOT NULL,
	`label` text,
	`target` real NOT NULL,
	`direction` text DEFAULT 'gte' NOT NULL,
	`updated_at` integer NOT NULL
);
