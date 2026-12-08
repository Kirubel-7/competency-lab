import { z } from "zod";

export const competencySchema = z.object({
  id: z.string().min(1),
  layer: z.enum([
    "general_programming",
    "language_specific",
  ]),
  category: z.string().min(1),
  concept: z.string().min(1),
  name: z.string().min(1),
  description: z.string().min(1),
});

export const dependencySchema = z.object({
  competencyId: z.string().min(1),
  requires: z.array(z.string().min(1)),
});

export const questionSchema = z.object({
  id: z.string().min(1),
  competencyId: z.string().min(1),
  type: z.enum([
    "multiple_choice",
    "explanation",
    "output_prediction",
    "code_writing",
    "debugging",
  ]),
  difficulty: z.number().int().min(1).max(5),
  competencyLevel: z.number().int().min(1).max(5),
  prompt: z.string().min(1),
  code: z.string().optional(),
  options: z.array(z.string()).optional(),
  correctAnswer: z.string().optional(),
  rubricId: z.string().min(1),
});

export const rubricSchema = z.object({
  id: z.string().min(1),
  maxScore: z.number().int().positive(),
  criteria: z.array(
    z.object({
      score: z.number().int().min(0),
      description: z.string().min(1),
    })
  ).min(1),
});

export const assessmentRulesSchema = z.object({
  startingDifficulty: z.number().int().min(1).max(5),
  minQuestionsPerCompetency: z.number().int().positive(),
  maxQuestionsPerCompetency: z.number().int().positive(),
  strongAnswerThreshold: z.number().min(0).max(1),
  weakAnswerThreshold: z.number().min(0).max(1),
});

export const competencyPackageSchema = z.object({
  schemaVersion: z.literal("1.0"),
  packageId: z.string().min(1),
  version: z.string().min(1),
  subject: z.string().min(1),
  competencies: z.array(competencySchema).min(1),
  dependencies: z.array(dependencySchema),
  questions: z.array(questionSchema).min(1),
  rubrics: z.array(rubricSchema).min(1),
  assessmentRules: assessmentRulesSchema,
});

export type CompetencyPackage = z.infer<
  typeof competencyPackageSchema
>;