import "server-only";

import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { answers, assessments } from "@/lib/db/schema";
import { AssessmentError, publicQuestion, resolveAssessment } from "./engine";
import { refreshCompetencyProfile } from "./profile";

type Session = ReturnType<typeof resolveAssessment>;
type Question = Session["pkg"]["questions"][number];

function decide(session: Session) {
  const { assessment, pkg, baseline, order, dependencies } = session;
  const { startingDifficulty, minQuestionsPerCompetency, maxQuestionsPerCompetency,
    weakAnswerThreshold, strongAnswerThreshold } = pkg.assessmentRules;
  const questions = new Map(pkg.questions.map((question) => [question.id, question]));
  const history = db.select().from(answers).where(eq(answers.assessmentId, assessment.id)).all();
  const byQuestion = new Map(history.map((answer) => [answer.questionId, answer]));
  const issued = new Set(assessment.questionSequence);
  const rubricMax = new Map(pkg.rubrics.map((rubric) => [rubric.id, rubric.maxScore]));
  const targets = new Map(baseline.requiredCompetencies.map(({ competencyId, targetLevel }) => [competencyId, targetLevel]));
  const current = questions.get(assessment.questionSequence[assessment.questionSequence.length - 1]);
  if (!current) throw new AssessmentError("The current question is missing from the assessment package.", 422);

  const evidence = new Map<string, { question: Question; score: number }[]>();
  let answered = 0;
  let pendingGrade = false;
  for (const id of assessment.questionSequence) {
    const answer = byQuestion.get(id);
    const question = questions.get(id);
    if (!answer || !question) continue;
    answered++;
    const score = answer.humanScore ?? answer.finalScore ?? answer.aiScore;
    if (score === null) {
      pendingGrade = true;
      continue;
    }
    const items = evidence.get(question.competencyId) ?? [];
    items.push({ question, score: score / rubricMax.get(question.rubricId)! });
    evidence.set(question.competencyId, items);
  }

  const available = (id: string) => pkg.questions.filter((question) =>
    question.competencyId === id && !issued.has(question.id) && !byQuestion.has(question.id));
  const count = (id: string) => evidence.get(id)?.length ?? 0;
  const target = (id: string) => targets.get(id) ?? 1;
  const latest = (id: string) => {
    const items = evidence.get(id);
    return items?.[items.length - 1];
  };
  const evidenceGaps = order.flatMap((competencyId) => {
    const gradedQuestions = count(competencyId);
    const minimumQuestions = minQuestionsPerCompetency;
    if (gradedQuestions < minimumQuestions) {
      return [{ competencyId, gradedQuestions, minimumQuestions, reason: "question_bank_exhausted" }];
    }
    const targetLevel = targets.get(competencyId);
    if (targetLevel && !evidence.get(competencyId)?.some(({ question }) => question.competencyLevel >= targetLevel)) {
      return [{ competencyId, gradedQuestions, minimumQuestions, targetLevel, reason: "target_level_not_sampled" }];
    }
    return [];
  });
  const result = (progression: string, next?: Question) => ({
    current, progression, next, answered,
    evidenceGaps: progression === "completed" || progression === "ready_to_complete" ? evidenceGaps : [],
  });
  if (assessment.status === "completed") return result("completed");
  if (pendingGrade) return result("awaiting_grade");
  if (!byQuestion.has(current.id)) return result("awaiting_answer");

  if (assessment.reassessmentPlan) {
    const next = questions.get(assessment.reassessmentPlan[assessment.questionSequence.length]);
    return next ? result("ready_for_next", next) : result("ready_to_complete");
  }

  const direction = (score: number) => score >= strongAnswerThreshold ? 1 : score <= weakAnswerThreshold ? -1 : 0;
  const clamp = (level: number) => Math.max(1, Math.min(5, level));
  function pick(id: string, investigate = false) {
    if (count(id) >= maxQuestionsPerCompetency) return undefined;
    const last = latest(id);
    if (!investigate && last && count(id) >= minQuestionsPerCompetency &&
        last.score >= strongAnswerThreshold && last.question.competencyLevel >= target(id)) return undefined;

    const shift = last ? direction(last.score) : 0;
    const difficulty = clamp(last ? last.question.difficulty + shift : startingDifficulty);
    const level = clamp(last ? last.question.competencyLevel + shift : target(id));
    return available(id).sort((a, b) =>
      Math.abs(a.difficulty - difficulty) - Math.abs(b.difficulty - difficulty) ||
      Math.abs(a.competencyLevel - level) - Math.abs(b.competencyLevel - level) ||
      a.difficulty - b.difficulty || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
    )[0];
  }

  const currentEvidence = latest(current.competencyId);
  if (currentEvidence && direction(currentEvidence.score) === -1) {
    const visited = new Set<string>();
    const queue = [...(dependencies.get(current.competencyId) ?? [])];
    while (queue.length) {
      const id = queue.shift()!;
      if (visited.has(id)) continue;
      visited.add(id);
      const question = pick(id, true);
      if (question) return result("ready_for_next", question);
      queue.push(...(dependencies.get(id) ?? []));
    }
  }

  const next = pick(current.competencyId) ?? order.map((id) => pick(id)).find(Boolean);
  return next ? result("ready_for_next", next) : result("ready_to_complete");
}

export function getAssessment(id: string) {
  const session = resolveAssessment(id);
  const { current, progression, evidenceGaps, answered } = decide(session);
  const assessment = { ...session.assessment, reassessmentPlan: undefined };
  return {
    assessment,
    ...session.baseline,
    currentQuestion: progression === "completed" || progression === "ready_to_complete" ? null : publicQuestion(current),
    progression,
    answered,
    evidenceGaps,
  };
}

export function updateAssessment(id: string, action: "next" | "complete", questionId?: string) {
  return db.transaction(() => {
    const session = resolveAssessment(id);
    const decision = decide(session);
    if (action === "next" && decision.next && (questionId === undefined || questionId === decision.current.id)) {
      db.update(assessments).set({
        questionSequence: [...session.assessment.questionSequence, decision.next.id],
      }).where(eq(assessments.id, id)).run();
    } else if (action === "complete" && decision.progression !== "completed") {
      if (decision.progression !== "ready_to_complete") {
        throw new AssessmentError("The assessment still has unanswered questions, pending grading, or eligible work.", 409);
      }
      db.update(assessments).set({
        questionSequence: session.assessment.questionSequence,
        status: "completed",
        completedAt: new Date().toISOString(),
      }).where(eq(assessments.id, id)).run();
      refreshCompetencyProfile(id);
    }
    return getAssessment(id);
  }, { behavior: "immediate" });
}
