import "server-only";

import { and, desc, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { answers, assessments, learnerProfiles, objectives, packages } from "@/lib/db/schema";
import { AssessmentError, resolveAssessment } from "./engine";
import { getCompetencyProfile, readCompetencyProfile } from "./profile";

function agreement(pairs: { ai: number | null; human: number | null }[]) {
  const graded = pairs.filter(({ ai, human }) => ai !== null && human !== null);
  return {
    paired: graded.length,
    exact: graded.filter(({ ai, human }) => ai === human).length,
  };
}

type Competency = ReturnType<typeof getCompetencyProfile>["competencies"][number];

function measurement(item: Competency) {
  const reviewed = item.reviewStatus === "reviewed";
  return { level: reviewed ? item.finalLevel : item.calculatedLevel, reviewed };
}

export function getAssessmentReport(id: string) {
  const profile = getCompetencyProfile(id);
  const assessment = db.select({
    type: assessments.type, originalAssessmentId: assessments.originalAssessmentId,
    completedAt: assessments.completedAt, objective: objectives.name,
    subject: packages.subject, version: packages.version,
  }).from(assessments)
    .innerJoin(learnerProfiles, eq(learnerProfiles.id, assessments.learnerProfileId))
    .innerJoin(objectives, eq(objectives.id, learnerProfiles.objectiveId))
    .innerJoin(packages, eq(packages.id, objectives.packageId))
    .where(eq(assessments.id, id)).get()!;
  const original = assessment.originalAssessmentId ? getCompetencyProfile(assessment.originalAssessmentId) : null;
  const comparison = compareCompetencies(original?.competencies ?? [], profile.competencies);
  const { answers, competencies } = assessmentAgreement(id, profile.competencies);
  return { ...profile, ...assessment, comparison, agreement: { answers, competencies } };
}

function compareCompetencies(original: Competency[], current: Competency[]) {
  const before = new Map(original.map((item) => [item.competencyId, item]));
  return current.flatMap((item) => {
    const prior = before.get(item.competencyId);
    if (!prior) return [];
    const baseline = measurement(prior);
    const reassessment = measurement(item);
    const delta = baseline.level === null || reassessment.level === null ? null : reassessment.level - baseline.level;
    const outcome = delta === null ? "Insufficient evidence" : delta > 0 ? "Improved" : delta < 0 ? "Regressed" : "Unchanged";
    return [{
      competencyId: item.competencyId, name: item.name, baseline, reassessment, delta, outcome,
    } as const];
  });
}

function assessmentAgreement(id: string, competencies: Competency[]) {
  const answerGrades = db.select({ ai: answers.aiScore, human: answers.humanScore, provider: answers.aiProvider, model: answers.aiModel })
    .from(answers).where(and(eq(answers.assessmentId, id), eq(answers.nonAnswer, false))).all();
  const competencyGrades = competencies.flatMap((item) =>
    item.reviewStatus === "reviewed" && item.aiReviewStatus === "provisional"
      ? [{ ai: item.aiLevel ?? null, human: item.humanLevel ?? null, provider: item.aiReview?.provider, model: item.aiReview?.model }] : []);
  const models = (grades: { ai: number | null; human: number | null; provider?: string | null; model?: string | null }[]) =>
    [...new Set(grades.filter(({ ai, human }) => ai !== null && human !== null)
      .map(({ provider, model }) => [provider, model].filter(Boolean).join(" · ")).filter(Boolean))];
  return { answers: agreement(answerGrades), competencies: agreement(competencyGrades),
    answerModels: models(answerGrades), competencyModels: models(competencyGrades) };
}

export function listAssessmentHistory() {
  return queryHistory().map(({ run }) => run);
}

function queryHistory() {
  return db.select({
    run: {
      id: assessments.id, type: assessments.type, status: assessments.status,
      startedAt: assessments.startedAt, completedAt: assessments.completedAt,
      originalAssessmentId: assessments.originalAssessmentId,
      objective: objectives.name, subject: packages.subject, version: packages.version,
    },
    learnerProfileId: assessments.learnerProfileId, packageRowId: packages.id, objectiveId: objectives.id,
  }).from(assessments)
    .innerJoin(learnerProfiles, eq(learnerProfiles.id, assessments.learnerProfileId))
    .innerJoin(objectives, eq(objectives.id, learnerProfiles.objectiveId))
    .innerJoin(packages, eq(packages.id, objectives.packageId))
    .orderBy(desc(assessments.startedAt), desc(assessments.id)).all();
}

type HistoryRow = ReturnType<typeof queryHistory>[number];
type Evaluation = "provisional" | "reviewed" | "mixed" | "review_stale" | "unavailable";
type RunScope = "Baseline" | "Full reassessment" | "Targeted reassessment" | "Reassessment";

export function getPerformanceHistory(requested?: string) {
  return db.transaction(() => {
    const rows = queryHistory().sort((a, b) => historyDate(b.run).localeCompare(historyDate(a.run)));
    const byId = new Map(rows.map((row) => [row.run.id, row]));
    const profiles = new Map<string, Competency[]>();
    for (const { run } of rows) {
      if (run.status !== "completed") continue;
      try {
        profiles.set(run.id, readCompetencyProfile(run.id).competencies);
      } catch (cause) {
        if (!(cause instanceof AssessmentError)) throw cause;
      }
    }
    const history = rows.map((row) => {
      const { run } = row;
      const link = run.originalAssessmentId ? byId.get(run.originalAssessmentId) : undefined;
      const baseline = compatibleBaseline(row, link);
      const baselineProfile = baseline ? profiles.get(baseline.run.id) : undefined;
      const profile = profiles.get(run.id);
      const scope = assessmentScope(run, baselineProfile, profile);
      const evaluation = run.status === "completed" ? evaluationStatus(profile) : null;
      const canCompare = run.type === "reassessment" && !!baselineProfile && !!profile && scope !== "Reassessment";
      return { ...run, scope, evaluation, baselineId: baseline?.run.id, canCompare };
    });

    const selected = requested ? history.find(({ id }) => id === requested) : history.find(({ status }) => status === "completed");
    const profile = selected ? profiles.get(selected.id) : undefined;
    const baseline = selected?.type === "baseline" ? selected : history.find(({ id }) => id === selected?.baselineId);
    const baselineProfile = baseline ? profiles.get(baseline.id) : undefined;
    if (!selected || !profile || !baseline || !baselineProfile || (selected.type === "reassessment" && !selected.canCompare)) {
      return { history, selected, comparison: null };
    }

    const linked = history.filter(({ baselineId, canCompare }) => baselineId === baseline.id && canCompare).reverse();
    const end = linked.findIndex(({ id }) => id === selected.id);
    const attempts = [baseline, ...linked.slice(0, end + 1)].map((run, index) => ({
      id: run.id, date: historyDate(run), label: index === 0 ? "Baseline" : `Run ${index}`,
      scope: run.scope, evaluation: run.evaluation,
      competencies: profiles.get(run.id)!.map((item) => ({
        competencyId: item.competencyId, evidenceStatus: item.evidenceStatus, ...measurement(item),
      })),
    }));
    const changes = end < 0 ? null : compareCompetencies(baselineProfile, profile);
    const included = new Set(profile.map(({ competencyId }) => competencyId));
    return { history, selected, comparison: {
      attempts, baseline, target: attempts.at(-1)!, changes,
      outsideScope: changes ? baselineProfile.filter(({ competencyId }) => !included.has(competencyId))
        .map(({ competencyId, name }) => ({ competencyId, name })) : [],
      competencies: baselineProfile.map(({ competencyId, name, targetLevel }) => ({ competencyId, name, targetLevel })),
      agreement: assessmentAgreement(selected.id, profile),
    } };
  });
}

function compatibleBaseline(row: HistoryRow, link?: HistoryRow) {
  return row.run.type === "reassessment" && link?.run.type === "baseline" && link.run.status === "completed" &&
    row.learnerProfileId === link.learnerProfileId && row.packageRowId === link.packageRowId && row.objectiveId === link.objectiveId ? link : undefined;
}

function assessmentScope(row: HistoryRow["run"], baseline?: Competency[], profile?: Competency[]): RunScope {
  if (row.type === "baseline") return "Baseline";
  if (!baseline) return "Reassessment";
  let scope = profile?.map(({ competencyId }) => competencyId);
  if (row.status === "in_progress") {
    try {
      scope = resolveAssessment(row.id).order;
    } catch (cause) {
      if (!(cause instanceof AssessmentError)) throw cause;
    }
  }
  const baselineIds = new Set(baseline.map(({ competencyId }) => competencyId));
  if (!scope?.length || !scope.every((id) => baselineIds.has(id))) return "Reassessment";
  return scope.length === baselineIds.size ? "Full reassessment" : "Targeted reassessment";
}

function evaluationStatus(profile?: Competency[]): Evaluation {
  if (!profile) return "unavailable";
  const reviewed = profile.filter(({ reviewStatus }) => reviewStatus === "reviewed").length;
  if (reviewed > 0) return reviewed === profile.length ? "reviewed" : "mixed";
  return profile.some(({ reviewStatus }) => reviewStatus === "review_stale") ? "review_stale" : "provisional";
}

function historyDate(row: { completedAt: string | null; startedAt: string }) {
  return row.completedAt ?? row.startedAt;
}
