import "server-only";

import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { packages } from "@/lib/db/schema";
import { AssessmentError } from "./engine";
import type { getAssessment } from "./progression";

export function participantSession(session: ReturnType<typeof getAssessment>) {
  const { assessment, currentQuestion, progression } = session;
  const pkg = db.select({ subject: packages.subject }).from(packages)
    .where(eq(packages.id, session.package.id)).get();
  if (!pkg) throw new AssessmentError("The assessment package could not be loaded.", 404);

  const question = progression === "awaiting_answer" && currentQuestion ? {
    id: currentQuestion.id,
    type: currentQuestion.type,
    prompt: currentQuestion.prompt,
    code: currentQuestion.code,
    options: currentQuestion.options,
  } : null;

  return {
    assessment: { id: assessment.id, type: assessment.type },
    package: { subject: pkg.subject, packageId: session.package.packageId, version: session.package.version },
    progression,
    answered: session.answered,
    currentQuestion: question,
    pendingQuestionId: progression === "awaiting_grade" ? currentQuestion?.id : undefined,
    nextForQuestionId: progression === "ready_for_next" ? currentQuestion?.id : undefined,
    completedGaps: progression === "completed" ? session.evidenceGaps : undefined,
  };
}
