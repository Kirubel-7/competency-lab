import {
  sqliteTable,
  type AnySQLiteColumn,
  text,
  integer,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

export const packages = sqliteTable(
  "packages",
  {
    id: text("id").primaryKey(),
    packageId: text("package_id").notNull(),
    subject: text("subject").notNull(),
    version: text("version").notNull(),
    definition: text("definition", {
      mode: "json",
    }).notNull(),
    createdAt: text("created_at").notNull(),
  },
  (table) => [
    uniqueIndex("package_version_idx").on(
      table.packageId,
      table.version
    ),
  ]
);

export const objectives = sqliteTable("objectives", {
  id: text("id").primaryKey(),
  packageId: text("package_id")
    .notNull()
    .references(() => packages.id),
  name: text("name").notNull(),
  description: text("description").notNull(),
  requirements: text("requirements", {
    mode: "json",
  }).notNull(),
  createdAt: text("created_at").notNull(),
});

export const learnerProfiles = sqliteTable("learner_profiles", {
  id: text("id").primaryKey(),
  objectiveId: text("objective_id")
    .notNull()
    .references(() => objectives.id),
  learnerType: text("learner_type").notNull(),
  background: text("background", {
    mode: "json",
  }).notNull(),
  createdAt: text("created_at").notNull(),
});

export const assessments = sqliteTable("assessments", {
  id: text("id").primaryKey(),
  learnerProfileId: text("learner_profile_id")
    .notNull()
    .references(() => learnerProfiles.id),
  type: text("type", {
    enum: ["baseline", "reassessment"],
  }).notNull(),
  status: text("status", {
    enum: ["in_progress", "completed"],
  }).notNull().default("in_progress"),
  startedAt: text("started_at").notNull(),
  completedAt: text("completed_at"),
  originalAssessmentId: text("original_assessment_id").references((): AnySQLiteColumn => assessments.id),
  reassessmentPlan: text("reassessment_plan", { mode: "json" }).$type<string[]>(),
  questionSequence: text("question_sequence", { mode: "json" }).$type<string[]>().notNull().default([]),
});

export const answers = sqliteTable("answers", {
  id: text("id").primaryKey(),
  assessmentId: text("assessment_id")
    .notNull()
    .references(() => assessments.id),
  questionId: text("question_id").notNull(),
  response: text("response").notNull(),
    nonAnswer: integer("non_answer", { mode: "boolean" }).notNull().default(false),
  aiScore: integer("ai_score"),
  aiReason: text("ai_reason"),
  aiProvider: text("ai_provider"),
  aiModel: text("ai_model"),
  humanScore: integer("human_score"),
  humanReason: text("human_reason"),
  finalScore: integer("final_score"),
  answeredAt: text("answered_at").notNull(),
}, (table) => [
  uniqueIndex("answer_assessment_question_idx").on(table.assessmentId, table.questionId),
]);

export const competencyResults = sqliteTable(
  "competency_results",
  {
    id: text("id").primaryKey(),
    assessmentId: text("assessment_id")
      .notNull()
      .references(() => assessments.id),
    competencyId: text("competency_id").notNull(),
    targetLevel: integer("target_level").notNull(),
    calculatedLevel: integer("calculated_level"),
    aiLevel: integer("ai_level"),
    humanLevel: integer("human_level"),
    finalLevel: integer("final_level"),
    evidence: text("evidence", {
      mode: "json",
    }).notNull(),
    createdAt: text("created_at").notNull(),
  },
  (table) => [
    uniqueIndex("assessment_competency_idx").on(
      table.assessmentId,
      table.competencyId
    ),
  ]
);

export const prescriptions = sqliteTable("prescriptions", {
  id: text("id").primaryKey(),
  assessmentId: text("assessment_id")
    .notNull()
    .references(() => assessments.id),
  strengths: text("strengths", {
    mode: "json",
  }).notNull(),
  weaknesses: text("weaknesses", {
    mode: "json",
  }).notNull(),
  limitingFactor: text("limiting_factor", {
    mode: "json",
  }),
  activities: text("activities", {
    mode: "json",
  }).notNull(),
  createdAt: text("created_at").notNull(),
});
