import "server-only";

import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { competencyPackageSchema, type CompetencyPackage } from "@/lib/competency/schema";
import { validateRelationships } from "@/lib/competency/validator";
import { db } from "@/lib/db";
import { assessments, learnerProfiles, objectives, packages } from "@/lib/db/schema";

const objectiveMapping = z.object({
  competencies: z.array(z.object({
    competencyId: z.string().min(1),
    targetLevel: z.number().int().min(1).max(5),
  })),
  coverage: z.enum(["sufficient", "insufficient"]),
  missingCompetencies: z.array(z.string()),
});

export class AssessmentError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly details: { missingCompetencies?: string[]; competenciesWithoutQuestions?: string[] } = {},
  ) {
    super(message);
  }
}

function prerequisiteOrder(required: string[], pkg: CompetencyPackage) {
  const dependencies = new Map<string, string[]>();
  for (const { competencyId, requires } of pkg.dependencies) {
    dependencies.set(competencyId, [...(dependencies.get(competencyId) ?? []), ...requires]);
  }
  const prerequisites = new Set<string>();
  const visited = new Set<string>();
  const order: string[] = [];
  function visit(id: string) {
    if (visited.has(id)) return;
    visited.add(id);
    for (const prerequisite of (dependencies.get(id) ?? []).sort()) {
      prerequisites.add(prerequisite);
      visit(prerequisite);
    }
    order.push(id);
  }
  for (const id of required.sort()) visit(id);
  return { order, dependencies, prerequisiteCompetencyIds: order.filter((id) => prerequisites.has(id)) };
}

export function publicQuestion(question: CompetencyPackage["questions"][number]) {
  return {
    id: question.id,
    competencyId: question.competencyId,
    type: question.type,
    difficulty: question.difficulty,
    prompt: question.prompt,
    code: question.code,
    options: question.options,
  };
}

function prepareBaseline(learnerProfileId: string) {
  const context = db.select({
    learnerType: learnerProfiles.learnerType,
    objectiveId: objectives.id,
    mapping: objectives.requirements,
    packageRowId: packages.id,
    packageId: packages.packageId,
    version: packages.version,
    definition: packages.definition,
  }).from(learnerProfiles)
    .innerJoin(objectives, eq(objectives.id, learnerProfiles.objectiveId))
    .innerJoin(packages, eq(packages.id, objectives.packageId))
    .where(eq(learnerProfiles.id, learnerProfileId)).get();
  if (!context) throw new AssessmentError("Learner profile or its objective package was not found.", 404);
  if (context.learnerType !== "transfer") {
    throw new AssessmentError("Baseline assessment currently supports transfer learners only.", 422);
  }

  const mapping = objectiveMapping.safeParse(context.mapping);
  if (!mapping.success) throw new AssessmentError("Objective coverage could not be confirmed.", 422);
  const { competencies, coverage, missingCompetencies } = mapping.data;
  if (coverage !== "sufficient" || missingCompetencies.length || !competencies.length) {
    throw new AssessmentError("Package coverage is insufficient for this objective.", 422, { missingCompetencies });
  }

  const definition = competencyPackageSchema.safeParse(context.definition);
  if (!definition.success || definition.data.packageId !== context.packageId ||
      definition.data.version !== context.version || validateRelationships(definition.data).length) {
    throw new AssessmentError("The stored competency package is invalid.", 422);
  }
  const pkg = definition.data;
  const required = competencies.map(({ competencyId }) => competencyId);
  const available = new Set(pkg.competencies.map(({ id }) => id));
  if (new Set(required).size !== required.length || required.some((id) => !available.has(id))) {
    throw new AssessmentError("The objective contains invalid or duplicate competency IDs.", 422);
  }

  const { order, dependencies, prerequisiteCompetencyIds } = prerequisiteOrder(required, pkg);
  const questionCompetencies = new Set(pkg.questions.map(({ competencyId }) => competencyId));
  const competenciesWithoutQuestions = order.filter((id) => !questionCompetencies.has(id));
  if (competenciesWithoutQuestions.length) {
    throw new AssessmentError("Some required competencies or prerequisites have no questions.", 422, { competenciesWithoutQuestions });
  }

  // Establish a baseline for prerequisites first, regardless of reported experience.
  const startingDifficulty = pkg.assessmentRules.startingDifficulty;
  const question = pkg.questions.filter(({ competencyId }) => competencyId === order[0])
    .sort((a, b) => Math.abs(a.difficulty - startingDifficulty) - Math.abs(b.difficulty - startingDifficulty)
      || a.difficulty - b.difficulty || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))[0];

  const baseline = {
    objectiveId: context.objectiveId,
    package: { id: context.packageRowId, packageId: context.packageId, version: context.version },
    requiredCompetencies: competencies,
    prerequisiteCompetencyIds,
    initialQuestion: publicQuestion(question),
  };
  return { baseline, pkg, order, dependencies };
}

export function startBaselineAssessment(learnerProfileId: string) {
  const { baseline } = prepareBaseline(learnerProfileId);
  const assessment = db.insert(assessments).values({
    id: randomUUID(),
    learnerProfileId,
    type: "baseline",
    status: "in_progress",
    startedAt: new Date().toISOString(),
    questionSequence: [baseline.initialQuestion.id],
  }).returning().get();
  return { assessment, ...baseline, currentQuestion: baseline.initialQuestion, progression: "awaiting_answer", evidenceGaps: [] };
}

export function resolveAssessment(id: string) {
  const assessment = db.select().from(assessments).where(eq(assessments.id, id)).get();
  if (!assessment) throw new AssessmentError("Assessment not found.", 404);
  const prepared = prepareBaseline(assessment.learnerProfileId);
  if (assessment.type === "reassessment") {
    const plan = assessment.reassessmentPlan;
    const questions = new Map(prepared.pkg.questions.map((question) => [question.id, question]));
    if (!assessment.originalAssessmentId || !plan?.length || plan.some((id) => !questions.has(id)) ||
        !assessment.questionSequence.length || assessment.questionSequence.some((id, index) => id !== plan[index])) {
      throw new AssessmentError("The reassessment plan is missing or invalid.", 422);
    }
    return {
      ...prepared,
      assessment,
      baseline: { ...prepared.baseline, initialQuestion: publicQuestion(questions.get(plan[0])!) },
      order: [...new Set(plan.map((id) => questions.get(id)!.competencyId))],
    };
  }
  // Pre-migration sessions only ever issued the initial question.
  const sequence = assessment.questionSequence.length ? assessment.questionSequence : [prepared.baseline.initialQuestion.id];
  return { assessment: { ...assessment, questionSequence: sequence }, ...prepared };
}
