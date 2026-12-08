import "server-only";

import { createHash, randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { requestAiGrade } from "@/lib/ai/grader";
import { db } from "@/lib/db";
import { answers, competencyResults } from "@/lib/db/schema";
import { AssessmentError, resolveAssessment } from "./engine";

const reviewSchema = z.object({ revision: z.string(), reason: z.string() });
const storedReviews = z.object({
  ai: reviewSchema.extend({ provider: z.string(), model: z.string() }).optional(),
  human: reviewSchema.optional(),
});
const gradeSchema = z.strictObject({
  level: z.number().int().min(0).max(5).nullable(),
  reason: z.string().trim().min(1).max(500).regex(/^[^\r\n\u0085\u2028\u2029]+$/u),
});

function collect(id: string) {
  const { assessment, baseline, pkg, order } = resolveAssessment(id);
  if (assessment.status !== "completed") throw new AssessmentError("Complete the assessment before profiling.", 409);
  const issued = new Set(assessment.questionSequence);
  const questions = new Map(pkg.questions.map((item) => [item.id, item]));
  const rubrics = new Map(pkg.rubrics.map((item) => [item.id, item]));
  const submissions = db.select().from(answers).where(eq(answers.assessmentId, id)).all()
    .filter((answer) => issued.has(answer.questionId))
    .sort((a, b) => assessment.questionSequence.indexOf(a.questionId) - assessment.questionSequence.indexOf(b.questionId));
  const targets = new Map(baseline.requiredCompetencies.map(({ competencyId, targetLevel }) => [competencyId, targetLevel]));
  const { minQuestionsPerCompetency: minimum, strongAnswerThreshold: strong, weakAnswerThreshold: weak } = pkg.assessmentRules;

  return order.map((competencyId) => {
    const competency = pkg.competencies.find(({ id }) => id === competencyId)!;
    const targetLevel = targets.get(competencyId) ?? 1;
    const samples = submissions.flatMap((answer) => {
      const question = questions.get(answer.questionId);
      if (question?.competencyId !== competencyId) return [];
      const rubric = rubrics.get(question.rubricId)!;
      const score = answer.humanScore ?? answer.finalScore ?? answer.aiScore;
      const source = answer.humanScore !== null ? "human" : answer.finalScore !== null ? "deterministic" : score !== null ? "ai" : "pending";
      return [{
        blind: { question, rubric, learnerAnswer: answer.nonAnswer ? null : answer.response,
          ...(answer.nonAnswer ? { nonAnswer: true as const } : {}) },
        gradingReason: source === "human" ? answer.humanReason : source === "ai" ? answer.aiReason
          : answer.nonAnswer ? "Learner explicitly selected ‘I don’t know.’"
          : source === "deterministic" ? score === rubric.maxScore ? "Response matched the answer key." : "Response did not match the answer key."
          : null,
        evidence: {
          answerId: answer.id, questionId: question.id, testedLevel: question.competencyLevel,
          score, maxScore: rubric.maxScore, source,
          provider: source === "ai" ? answer.aiProvider : null,
          model: source === "ai" ? answer.aiModel : null,
          ...(answer.nonAnswer ? { nonAnswer: true as const } : {}),
        },
      }];
    });
    const items = samples.map(({ evidence }) => evidence);
    const levels = [1, 2, 3, 4, 5].flatMap((level) => {
      const scores = items.flatMap((item) =>
        item.testedLevel === level && item.score !== null ? [item.score / item.maxScore] : []);
      if (!scores.length) return [];
      const mean = scores.reduce((a, b) => a + b, 0) / scores.length;
      const status = scores.length < minimum ? "insufficient_evidence"
        : mean >= strong ? "supported" : mean <= weak ? "demonstrated_weakness" : "mixed";
      return [{ level, count: scores.length, mean, status } as const];
    });
    const eligible = levels.filter(({ count }) => count >= minimum);
    const supported = eligible.filter(({ status }) => status === "supported").map(({ level }) => level);
    const foundationalWeakness = eligible.some(({ level, status }) => level === 1 && status === "demonstrated_weakness");
    const calculatedLevel = supported.length ? Math.max(...supported) : foundationalWeakness ? 0 : null;
    const status = calculatedLevel === 0 ? "demonstrated_weakness" : calculatedLevel !== null ? "measured"
      : items.length ? "insufficient_evidence" : "unassessed";
    const rules = { minimum, strong, weak };
    const revision = createHash("sha256").update(JSON.stringify({ items, targetLevel, rules })).digest("hex");
    return {
      competency, packageId: pkg.packageId, targetLevel, isPrerequisiteOnly: !targets.has(competencyId),
      calculatedLevel, eligibleLevels: eligible.map(({ level }) => level),
      evidence: { revision, status, items, levels, rules },
      samples,
    };
  });
}

function collectProfile(id: string) {
  const previous = new Map(db.select().from(competencyResults)
    .where(eq(competencyResults.assessmentId, id)).all().map((row) => [row.competencyId, row]));
  return collect(id).map((entry) => {
    const row = previous.get(entry.competency.id);
    const reviews = storedReviews.safeParse(row?.evidence).data ?? {};
    const humanCurrent = reviews.human?.revision === entry.evidence.revision;
    const fields = {
      targetLevel: entry.targetLevel,
      calculatedLevel: entry.calculatedLevel,
      finalLevel: humanCurrent ? row?.humanLevel ?? null : null,
      evidence: { ...entry.evidence, ...reviews },
    };
    return { entry, row, reviews, humanCurrent, fields };
  });
}

export function refreshCompetencyProfile(id: string) {
  return collectProfile(id).map(({ entry, row, reviews, humanCurrent, fields }) => {
    // A policy correction changes the projection without replacing the recorded calculation for the same evidence.
    if (row && row.evidence && typeof row.evidence === "object" && "revision" in row.evidence &&
        row.evidence.revision === entry.evidence.revision) {
      return { entry, saved: { ...row, ...fields }, reviews, humanCurrent };
    }
    const saved = db.insert(competencyResults).values({
      id: randomUUID(), assessmentId: id, competencyId: entry.competency.id,
      createdAt: new Date().toISOString(), ...fields,
    }).onConflictDoUpdate({
      target: [competencyResults.assessmentId, competencyResults.competencyId],
      set: fields,
    }).returning().get();
    return { entry, saved, reviews, humanCurrent };
  });
}

export function getCompetencyProfile(id: string) {
  return db.transaction(() => readCompetencyProfile(id));
}

export function readCompetencyProfile(id: string) {
  return projectCompetencyProfile(id, readCompetencyEntries(id));
}

export function readCompetencyEntries(id: string) {
  return collectProfile(id).map(({ entry, row, reviews, humanCurrent, fields }) => ({
    entry, reviews, humanCurrent,
    saved: { ...fields, competencyId: entry.competency.id, aiLevel: row?.aiLevel ?? null, humanLevel: row?.humanLevel ?? null },
  }));
}

type ProfileEntry = ReturnType<typeof refreshCompetencyProfile>[number];
function projectCompetencyProfile(id: string, results: (Omit<ProfileEntry, "saved"> & {
  saved: Pick<ProfileEntry["saved"], "competencyId" | "targetLevel" | "calculatedLevel" | "finalLevel" | "humanLevel" | "aiLevel">;
})[]) {
  return { assessmentId: id, competencies: results.map(({ entry, saved, reviews, humanCurrent }) => {
    const aiCurrent = reviews.ai?.revision === entry.evidence.revision && aiLevelSupported(entry, saved.aiLevel);
    const level = humanCurrent ? saved.finalLevel : saved.calculatedLevel;
    return {
      competencyId: saved.competencyId, name: entry.competency.name, layer: entry.competency.layer,
      targetLevel: saved.targetLevel, prerequisiteOnly: entry.isPrerequisiteOnly,
      calculatedLevel: saved.calculatedLevel, finalLevel: saved.finalLevel,
      reviewStatus: humanCurrent ? "reviewed" : reviews.human ? "review_stale" : "provisional",
      aiReviewStatus: aiCurrent ? "provisional" : reviews.ai ? "stale" : "not_run",
      ...(humanCurrent ? { aiLevel: aiCurrent ? saved.aiLevel : null, aiReview: aiCurrent ? reviews.ai : undefined,
        humanLevel: saved.humanLevel, humanReview: reviews.human } : {}),
      targetGap: level === null ? null : Math.max(0, saved.targetLevel - level),
      evidenceStatus: entry.evidence.status,
      evidence: {
        levels: entry.evidence.levels, rules: entry.evidence.rules,
        items: entry.evidence.items.map(({ score, provider, model, ...item }) => ({
          ...item, ...(item.source !== "ai" || humanCurrent ? { score, provider, model } : {}),
        })),
      },
    };
  }) };
}

function reviewEntry(id: string, competencyId: string) {
  const entry = collect(id).find(({ competency }) => competency.id === competencyId);
  if (!entry) throw new AssessmentError("Competency is not part of this assessment.", 404);
  return entry;
}

export function getCompetencyReview(id: string, competencyId: string) {
  return db.transaction(() => {
    const entry = reviewEntry(id, competencyId);
    const { competency, packageId, samples, evidence, targetLevel, eligibleLevels, calculatedLevel } = entry;
    const saved = db.select().from(competencyResults)
      .where(and(eq(competencyResults.assessmentId, id), eq(competencyResults.competencyId, competencyId))).get();
    const { ai, human } = storedReviews.safeParse(saved?.evidence).data ?? {};
    const reviewStatus = human?.revision === evidence.revision ? "reviewed" : human ? "review_stale" : "provisional";
    const aiCurrent = ai?.revision === evidence.revision && aiLevelSupported(entry, saved?.aiLevel ?? null);
    const comparison = reviewStatus === "reviewed" ? {
      humanReview: human, humanLevel: saved?.humanLevel ?? null, calculatedLevel, finalLevel: saved?.humanLevel ?? null,
      aiReview: aiCurrent ? ai : undefined, aiLevel: aiCurrent ? saved?.aiLevel ?? null : null,
      aiReviewStatus: aiCurrent ? "provisional" : ai ? "stale" : "not_run",
    } : null;
    return { competency, packageId, targetLevel, rules: evidence.rules, revision: evidence.revision,
      submissions: samples.map(({ blind }) => blind), eligibleLevels, reviewStatus, comparison, gradeVersion: humanGradeVersion(human, saved?.humanLevel) };
  });
}

export function listCompetenciesForReview(id: string) {
  return collect(id).map(({ competency }) => ({ id: competency.id, name: competency.name }));
}

function aiLevelSupported(entry: ReturnType<typeof reviewEntry>, level: number | null) {
  if (level === null) return true;
  if (level === 0) return entry.calculatedLevel === 0;
  return entry.evidence.levels.some((band) => band.level === level && band.status === "supported");
}

function humanGradeVersion(human: z.infer<typeof reviewSchema> | undefined, level: number | null | undefined) {
  return human ? createHash("sha256").update(JSON.stringify({ human, level })).digest("hex") : "ungraded";
}

export function reviewCompetency(id: string, competencyId: string, revision: string, grade: unknown, gradeVersion?: string) {
  db.transaction(() => {
    const result = refreshCompetencyProfile(id).find(({ entry }) => entry.competency.id === competencyId);
    if (!result) throw new AssessmentError("Competency is not part of this assessment.", 404);
    const { entry, saved, reviews } = result;
    if (revision !== entry.evidence.revision) throw new AssessmentError("Evidence changed. Reload the review before submitting.", 409);
    if (gradeVersion !== undefined && gradeVersion !== humanGradeVersion(reviews.human, saved.humanLevel)) {
      throw new AssessmentError("The saved human grade changed. Reload the review before updating it.", 409);
    }
    const parsed = gradeSchema.refine(({ level }) =>
      level === null || entry.eligibleLevels.includes(level === 0 ? 1 : level)).safeParse(grade);
    if (!parsed.success) throw new AssessmentError("Provide a level with sufficient samples (Level 1 samples for Level 0), or an inconclusive result, and a one-line reason.", 422);
    db.update(competencyResults).set({
      humanLevel: parsed.data.level, finalLevel: parsed.data.level,
      evidence: { ...entry.evidence, ...reviews, human: { revision, reason: parsed.data.reason } },
    }).where(eq(competencyResults.id, saved.id)).run();
  }, { behavior: "immediate" });
  return getCompetencyProfile(id);
}

export async function gradeCompetency(id: string, competencyId: string) {
  const entry = reviewEntry(id, competencyId);
  if (!entry.eligibleLevels.length) throw new AssessmentError("There is insufficient evidence to grade this competency.", 422);
  const result = await requestAiGrade(
    "Independently grade the competency from the submitted answers and rubrics. A submission marked nonAnswer explicitly records no attempted solution. Return only JSON with level and a one-line reason. Award a positive level only when it is in eligibleLevels and supported under the supplied evidence rules. Choose the highest supported tested level when the evidence differs across levels. Award 0 only when sufficient Level 1 evidence demonstrates foundational weakness and no positive level is supported. Weakness at a higher level alone leaves overall proficiency inconclusive. Use null for inconclusive evidence, including mixed results with no supported level. Do not infer proficiency at an untested level.",
    { competency: entry.competency, eligibleLevels: entry.eligibleLevels, rules: entry.evidence.rules,
      submissions: entry.samples.map(({ blind }) => blind) },
    gradeSchema.refine(({ level }) => aiLevelSupported(entry, level)),
  ).catch(() => { throw new AssessmentError("AI competency grading failed. You can retry.", 502); });
  db.transaction(() => {
    const current = refreshCompetencyProfile(id).find(({ entry }) => entry.competency.id === competencyId);
    if (!current || current.entry.evidence.revision !== entry.evidence.revision) {
      throw new AssessmentError("Evidence changed during grading. Retry on the updated evidence.", 409);
    }
    db.update(competencyResults).set({
      aiLevel: result.data.level,
      evidence: { ...entry.evidence, ...current.reviews,
        ai: { revision: entry.evidence.revision, reason: result.data.reason, provider: result.provider, model: result.model } },
    }).where(eq(competencyResults.id, current.saved.id)).run();
  }, { behavior: "immediate" });
  return getCompetencyProfile(id);
}
