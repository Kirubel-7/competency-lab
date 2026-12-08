import "server-only";

import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { answers, assessments, learnerProfiles, objectives } from "@/lib/db/schema";
import type { CompetencyPackage } from "@/lib/competency/schema";
import { AssessmentError, resolveAssessment } from "./engine";
import { readCompetencyEntries } from "./profile";
import { getPrescription } from "./prescriptions";

type Question = CompetencyPackage["questions"][number];

function contentKey(question: Question) {
  return JSON.stringify([question.prompt.trim().replace(/\s+/g, " "), question.code?.trim() ?? ""]);
}

export function startReassessment(originalId: string, competencyIds?: string[]) {
  return db.transaction(() => {
    const { assessment, baseline, pkg } = resolveAssessment(originalId);
    if (assessment.type !== "baseline" || assessment.status !== "completed") {
      throw new AssessmentError("Start reassessment from a completed baseline diagnostic.", 409);
    }
    const results = readCompetencyEntries(originalId);
    const selected = competencyIds ? new Set(competencyIds) : null;
    if (selected) {
      const report = getPrescription(originalId);
      if (report.stale) throw new AssessmentError("Regenerate the coaching report before targeting weaknesses.", 409);
      const weaknesses = new Set((report.weaknesses as { competencyId: string }[]).map(({ competencyId }) => competencyId));
      if ([...selected].some((id) => !weaknesses.has(id))) {
        throw new AssessmentError("Select weaknesses identified in the current coaching report.", 422);
      }
    }

    const scope = results.filter(({ entry }) => !selected || selected.has(entry.competency.id));
    const questions = new Map(pkg.questions.map((question) => [question.id, question]));
    const active = db.select().from(assessments).where(and(
      eq(assessments.originalAssessmentId, originalId), eq(assessments.status, "in_progress"),
    )).get();
    if (active) {
      const activeScope = new Set(active.reassessmentPlan?.map((id) => questions.get(id)?.competencyId));
      if (activeScope.size === scope.length && scope.every(({ entry }) => activeScope.has(entry.competency.id))) {
        return { id: active.id, resumed: true };
      }
      throw new AssessmentError("Finish the in-progress reassessment from Assessment history before starting a different scope.", 409);
    }

    const packageSessions = db.select({
      id: assessments.id, sequence: assessments.questionSequence, plan: assessments.reassessmentPlan,
    }).from(assessments)
      .innerJoin(learnerProfiles, eq(learnerProfiles.id, assessments.learnerProfileId))
      .innerJoin(objectives, eq(objectives.id, learnerProfiles.objectiveId))
      .where(eq(objectives.packageId, baseline.package.id)).all();
    const answered = db.select({ questionId: answers.questionId }).from(answers)
      .innerJoin(assessments, eq(assessments.id, answers.assessmentId))
      .innerJoin(learnerProfiles, eq(learnerProfiles.id, assessments.learnerProfileId))
      .innerJoin(objectives, eq(objectives.id, learnerProfiles.objectiveId))
      .where(eq(objectives.packageId, baseline.package.id)).all();
    const usedIds = new Set([
      ...packageSessions.flatMap(({ sequence, plan }) => [...sequence, ...(plan ?? [])]),
      ...answered.map(({ questionId }) => questionId),
    ]);
    // Older baselines exposed their initial question before sequences were persisted.
    for (const session of packageSessions) {
      if (!session.sequence.length) usedIds.add(resolveAssessment(session.id).assessment.questionSequence[0]);
    }
    const usedContent = new Set(pkg.questions.filter(({ id }) => usedIds.has(id)).map(contentKey));

    const plan: string[] = [];
    const gaps: string[] = [];
    for (const { entry } of scope) {
      const { competency, eligibleLevels, evidence } = entry;
      if (!eligibleLevels.length) {
        gaps.push(`${competency.name} has insufficient baseline evidence`);
        continue;
      }
      const samples = evidence.items.filter((sample) =>
        sample.score !== null && eligibleLevels.includes(sample.testedLevel));
      let matched = true;
      for (const sample of samples) {
        const original = questions.get(sample.questionId)!;
        const replacement = pkg.questions.find((question) =>
          question.competencyId === competency.id && question.competencyLevel === original.competencyLevel &&
          question.difficulty === original.difficulty && !usedContent.has(contentKey(question)));
        if (!replacement) {
          matched = false;
          break;
        }
        usedContent.add(contentKey(replacement));
        plan.push(replacement.id);
      }
      if (!matched) gaps.push(`${competency.name} needs more unseen questions at matching levels and difficulties`);
    }
    if (gaps.length) {
      throw new AssessmentError(`The available evidence and question bank cannot support meaningful reassessment. ${gaps.join(". ")}.`, 422);
    }

    const id = randomUUID();
    db.insert(assessments).values({
      id, learnerProfileId: assessment.learnerProfileId, type: "reassessment",
      originalAssessmentId: originalId, reassessmentPlan: plan,
      startedAt: new Date().toISOString(), questionSequence: [plan[0]],
    }).run();
    return { id, resumed: false };
  }, { behavior: "immediate" });
}
