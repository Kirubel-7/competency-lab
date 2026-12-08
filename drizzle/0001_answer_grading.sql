ALTER TABLE `answers` ADD `ai_provider` text;--> statement-breakpoint
ALTER TABLE `answers` ADD `ai_model` text;--> statement-breakpoint
CREATE UNIQUE INDEX `answer_assessment_question_idx` ON `answers` (`assessment_id`,`question_id`);