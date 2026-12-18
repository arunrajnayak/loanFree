CREATE TABLE `interest_rate_changes` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`loan_id` integer NOT NULL,
	`effective_date` text NOT NULL,
	`interest_rate` real NOT NULL,
	`notes` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`loan_id`) REFERENCES `loans`(`id`) ON UPDATE no action ON DELETE no action
);
