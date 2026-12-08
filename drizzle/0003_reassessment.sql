ALTER TABLE `assessments` ADD `original_assessment_id` text REFERENCES assessments(id);--> statement-breakpoint
ALTER TABLE `assessments` ADD `reassessment_plan` text;