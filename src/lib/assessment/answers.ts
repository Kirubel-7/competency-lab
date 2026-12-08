import "server-only";

import { randomUUID } from "node:crypto";
import { and, eq, isNull } from "drizzle-orm";
import { deterministicScore, gradeSchema, gradeWithAi } from "@/lib/ai/grader";
import { db } from "@/lib/db";
import { answers } from "@/lib/db/schema";
import { AssessmentError, publicQuestion, resolveAssessment } from "./engine";
import { refreshCompetencyProfile } from "./profile";

function context(id: string, questionId: string, submitting = false) {
  const resolved = resolveAssessment(id);
  const sequence = resolved.assessment.questionSequence;
  if (submitting && resolved.assessment.status !== "in_progress") {
    throw new AssessmentError("The assessment is no longer in progress.", 409);
  }
  if (!sequence.includes(questionId)) {
    throw new AssessmentError("This question is not eligible for the assessment.", 422);
  }
  if (submitting && sequence[sequence.length - 1] !== questionId) {
    throw new AssessmentError("This question has already been answered.", 409);
  }
  const question = resolved.pkg.questions.find(({ id }) => id === questionId);
  if (!question) throw new AssessmentError("The issued question is missing from the assessment package.", 422);
  return { assessment: resolved.assessment, question, rubric: resolved.pkg.rubrics.find(({ id }) => id === question.rubricId)! };
}

function findAnswer(id: string, questionId: string) {
  const answer = db.select().from(answers)
    .where(and(eq(answers.assessmentId, id), eq(answers.questionId, questionId))).get();
  if (!answer) throw new AssessmentError("Answer not found.", 404);
  return answer;
}

function reviewView(answer: typeof answers.$inferSelect) {
  const { aiScore, aiReason, aiProvider, aiModel, finalScore, ...submission } = answer;
  const visible = { ...submission, response: answer.nonAnswer ? null : answer.response };
  if (submission.humanScore === null) return visible;
  return { ...visible, aiScore, aiReason, aiProvider, aiModel, finalScore };
}

async function gradeSavedAnswer(answer: typeof answers.$inferSelect, resolved: ReturnType<typeof context>) {
  try {
    const result = await gradeWithAi(resolved.question, resolved.rubric, answer.response);
    db.update(answers).set({
      aiScore: result.data.score,
      aiReason: result.data.reason,
      aiProvider: result.provider,
      aiModel: result.model,
    }).where(and(eq(answers.id, answer.id), isNull(answers.aiScore))).run();
  } catch {
    if (findAnswer(answer.assessmentId, answer.questionId).aiScore === null) {
      return { gradingStatus: "retry_available", error: "Answer saved. AI grading failed and can be retried." };
    }
  }
  return { gradingStatus: "provisional" };
}

const gradesInFlight = new Map<string, ReturnType<typeof gradeSavedAnswer>>();

function attemptAiGrade(answer: typeof answers.$inferSelect, resolved: ReturnType<typeof context>) {
  const existing = gradesInFlight.get(answer.id);
  if (existing) return existing;
  const grading = gradeSavedAnswer(answer, resolved).finally(() => gradesInFlight.delete(answer.id));
  gradesInFlight.set(answer.id, grading);
  return grading;
}

export async function submitAnswer(id: string, questionId: string, response: string | null) {
  const { answer, resolved } = db.transaction(() => {
    const resolved = context(id, questionId, true);
    const nonAnswer = response === null;
    const finalScore = nonAnswer ? 0 : deterministicScore(resolved.question, resolved.rubric, response);
    const answer = db.insert(answers).values({
      id: randomUUID(), assessmentId: id, questionId, response: response ?? "", nonAnswer, finalScore,
      answeredAt: new Date().toISOString(),
    }).onConflictDoNothing({ target: [answers.assessmentId, answers.questionId] }).returning().get();
    if (!answer) throw new AssessmentError("A response has already been submitted for this question.", 409);
    return { answer, resolved };
  }, { behavior: "immediate" });
  if (answer.finalScore !== null) return { answerId: answer.id, gradingStatus: "deterministic" };
  return { answerId: answer.id, ...await attemptAiGrade(answer, resolved) };
}

export async function retryAnswerGrade(id: string, questionId: string) {
  const resolved = context(id, questionId);
  const answer = findAnswer(id, questionId);
  if (answer.nonAnswer || answer.humanScore !== null || answer.aiScore !== null || answer.finalScore !== null) {
    throw new AssessmentError("This response has already been graded.", 409);
  }
  return { answerId: answer.id, ...await attemptAiGrade(answer, resolved) };
}

export function getAnswerForReview(id: string, questionId: string) {
  const { question, rubric } = context(id, questionId);
  const answer = findAnswer(id, questionId);
  return {
    answer: reviewView(answer),
    question: { ...publicQuestion(question), correctAnswer: question.correctAnswer },
    rubric: { maxScore: rubric.maxScore, criteria: rubric.criteria },
  };
}

export function reviewAnswer(id: string, questionId: string, grade: unknown) {
  return db.transaction(() => saveHumanGrade(id, questionId, grade), { behavior: "immediate" });
}

function saveHumanGrade(id: string, questionId: string, grade: unknown) {
  const { assessment, rubric } = context(id, questionId);
  const answer = findAnswer(id, questionId);
  const parsed = gradeSchema(rubric).safeParse(grade);
  if (!parsed.success) throw new AssessmentError("Submit a permitted integer score and a one-line reason.", 422);
  const reviewed = db.update(answers).set({
    humanScore: parsed.data.score,
    humanReason: parsed.data.reason,
    finalScore: parsed.data.score,
  }).where(and(eq(answers.id, answer.id), isNull(answers.humanScore))).returning().get();
  if (!reviewed) throw new AssessmentError("An independent human grade has already been recorded.", 409);
  if (assessment.status === "completed") refreshCompetencyProfile(id);
  return { answer: reviewView(reviewed) };
}
