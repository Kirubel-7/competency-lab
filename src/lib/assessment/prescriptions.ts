import "server-only";

import { createHash, randomUUID } from "node:crypto";
import { desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { coachingPolicy, generateCoaching, type CoachingEvidence } from "@/lib/ai/coach";
import { db } from "@/lib/db";
import { objectives, prescriptions } from "@/lib/db/schema";
import { AssessmentError, resolveAssessment } from "./engine";
import { readCompetencyEntries } from "./profile";

const metadataSchema = z.object({
  revision: z.string(),
  provider: z.string().nullable(),
  model: z.string().nullable(),
  diagnosis: z.enum(["reviewed", "provisional", "insufficient_evidence"]),
  limitations: z.array(z.string()),
  items: z.array(z.unknown()),
});

function snapshot(id: string) {
  const { baseline, pkg } = resolveAssessment(id);
  const objective = db.select({
    name: objectives.name, description: objectives.description, requirements: objectives.requirements,
  }).from(objectives).where(eq(objectives.id, baseline.objectiveId)).get()!;
  const results = readCompetencyEntries(id);
  const competencies: CoachingEvidence[] = results.map(({ entry, saved, humanCurrent, reviews }) => {
    const { levels, rules, status } = entry.evidence;
    const measuredLevel = humanCurrent ? saved.finalLevel : saved.calculatedLevel;
    const targetLevel = saved.targetLevel;
    const byLevel = new Map(levels.map((band) => [band.level, band.status]));
    const samples = entry.samples.flatMap(({ blind, evidence, gradingReason }) => {
      const { questionId, testedLevel, score, maxScore, source, nonAnswer } = evidence;
      if (score === null) return [];
      return [{
        questionId, testedLevel, prompt: blind.question.prompt, code: blind.question.code,
        learnerAnswer: blind.learnerAnswer, rubric: blind.rubric.criteria,
        ...(nonAnswer ? { nonAnswer } : {}),
        score, maxScore, source, gradingReason, levelEvidence: byLevel.get(testedLevel) ?? "insufficient_evidence" as const,
      }];
    });
    const attempted = samples.filter(({ nonAnswer }) => !nonAnswer);
    const strengthEvidence = measuredLevel !== null && measuredLevel > 0
      ? attempted.filter(({ testedLevel }) => testedLevel === measuredLevel).map(({ questionId }) => questionId)
      : [];
    const relevant = attempted.filter(({ testedLevel, score, maxScore }) =>
      testedLevel <= targetLevel && (measuredLevel === null || testedLevel > measuredLevel) && score / maxScore < rules.strong);
    const weaknessEvidence = relevant.filter(({ levelEvidence }) => levelEvidence === "demonstrated_weakness").map(({ questionId }) => questionId);
    const mixedEvidence = relevant.filter(({ levelEvidence, source, gradingReason }) =>
      levelEvidence === "mixed" && source !== "deterministic" && gradingReason?.trim()).map(({ questionId }) => questionId);
    return {
      competencyId: saved.competencyId, name: entry.competency.name, targetLevel,
      measuredLevel, diagnosis: humanCurrent ? "reviewed" : "provisional",
      competencyReviewReason: humanCurrent ? reviews.human?.reason ?? null : null,
      evidenceStatus: status, levels, strengthEvidence, weaknessEvidence, mixedEvidence, samples,
    };
  });
  const limitations = competencies.flatMap((item) => {
    if (item.evidenceStatus === "unassessed") {
      return [`${item.name}: Unassessed. Collect graded evidence at the target level.`];
    }
    if (item.samples.length && item.samples.every(({ nonAnswer }) => nonAnswer)) {
      return [`${item.name}: Collect attempted responses to identify specific difficulties.`];
    }
    if (item.measuredLevel === null) {
      return [item.weaknessEvidence.length
        ? `${item.name}: Overall proficiency is undetermined. Assess any untested lower levels and collect more evidence as needed to establish a baseline.`
        : `${item.name}: Overall proficiency is undetermined. Gather more graded evidence at relevant levels to establish a baseline.`];
    }
    if (item.measuredLevel < item.targetLevel && !item.weaknessEvidence.length) {
      return [`${item.name}: Target attainment remains undetermined. Gather more graded evidence at the target level.`];
    }
    return [];
  });
  const input = { objective, competencies, dependencies: pkg.dependencies, limitations };
  const revision = createHash("sha256").update(JSON.stringify({
    policy: coachingPolicy, input,
    package: baseline.package,
  })).digest("hex");
  return { input, revision, packageIds: new Set(pkg.competencies.map(({ id }) => id)) };
}

function latest(id: string) {
  return db.select().from(prescriptions).where(eq(prescriptions.assessmentId, id))
    .orderBy(desc(prescriptions.createdAt), desc(sql`rowid`)).get();
}

function view(row: typeof prescriptions.$inferSelect, revision: string) {
  const metadata = metadataSchema.safeParse(row.activities).data;
  return {
    id: row.id, assessmentId: row.assessmentId, createdAt: row.createdAt,
    strengths: row.strengths, weaknesses: row.weaknesses, limitingFactor: row.limitingFactor,
    activities: metadata?.items ?? row.activities,
    diagnosis: metadata?.diagnosis ?? null, limitations: metadata?.limitations ?? [],
    provider: metadata?.provider ?? null, model: metadata?.model ?? null,
    stale: metadata?.revision !== revision,
  };
}

export function getPrescription(id: string) {
  return db.transaction(() => {
    const { revision } = snapshot(id);
    const row = latest(id);
    if (!row) throw new AssessmentError("No prescription has been generated for this assessment.", 404);
    return view(row, revision);
  });
}

export async function generatePrescription(id: string, regenerate: boolean) {
  const initial = db.transaction(() => {
    const current = snapshot(id);
    const row = latest(id);
    return { current, existing: row && view(row, current.revision) };
  }, { behavior: "immediate" });
  if (!regenerate && initial.existing && !initial.existing.stale) return { prescription: initial.existing, reused: true };
  const { current } = initial;
  const result = await generateCoaching(current.input, current.packageIds).catch(() => {
    throw new AssessmentError("Could not generate a valid prescription. Check AI settings or retry.", 502);
  });
  return db.transaction(() => {
    if (snapshot(id).revision !== current.revision) {
      throw new AssessmentError("The competency evidence changed during generation. Try again.", 409);
    }
    const existing = latest(id);
    if (!regenerate && existing && !view(existing, current.revision).stale) {
      return { prescription: view(existing, current.revision), reused: true };
    }
    const findings = [...result.strengths, ...result.weaknesses];
    const diagnosis = !findings.length ? "insufficient_evidence"
      : findings.every((item) => item.diagnosis === "reviewed") ? "reviewed" : "provisional";
    const saved = db.insert(prescriptions).values({
      id: randomUUID(), assessmentId: id,
      createdAt: new Date().toISOString(),
      strengths: result.strengths,
      weaknesses: result.weaknesses.map(({ competencyId, competencyName, description, rank, diagnosis, kind, evidenceQuestionIds }) => ({
        competencyId, competencyName, description, rank, diagnosis, kind, evidenceQuestionIds,
      })),
      limitingFactor: result.limitingFactor,
      activities: {
        revision: current.revision, diagnosis, limitations: current.input.limitations,
        provider: result.provider, model: result.model,
        items: result.weaknesses.flatMap(({ competencyId, activities }) =>
          activities.map((item) => ({ competencyId, ...item }))),
      },
    }).returning().get();
    return { prescription: view(saved, current.revision), reused: false };
  }, { behavior: "immediate" });
}
