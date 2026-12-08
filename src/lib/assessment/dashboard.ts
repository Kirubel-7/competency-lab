import "server-only";

import { count, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { answers } from "@/lib/db/schema";
import { listAssessmentHistory } from "./tracking";

export function getDashboardContexts() {
  const history = listAssessmentHistory();
  const completed = history.filter(({ status }) => status === "completed").sort((a, b) =>
    (b.completedAt ?? b.startedAt).localeCompare(a.completedAt ?? a.startedAt));
  const inProgress = history.find(({ status }) => status === "in_progress");

  return {
    completed,
    inProgress: inProgress ? {
      ...inProgress,
      answered: db.select({ total: count() }).from(answers)
        .where(eq(answers.assessmentId, inProgress.id)).get()?.total ?? 0,
    } : null,
  };
}
