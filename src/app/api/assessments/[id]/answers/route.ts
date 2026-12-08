import { z } from "zod";
import { eq } from "drizzle-orm";
import { getAnswerForReview, retryAnswerGrade, reviewAnswer, submitAnswer } from "@/lib/assessment/answers";
import { AssessmentError } from "@/lib/assessment/engine";
import { db } from "@/lib/db";
import { assessments } from "@/lib/db/schema";

const questionId = z.string().trim().min(1);
const submission = z.union([
  z.strictObject({ questionId, response: z.string().max(20_000).refine((value) => value.trim().length > 0) }),
  z.strictObject({ questionId, nonAnswer: z.literal(true) }),
]);
const update = z.discriminatedUnion("action", [
  z.object({ action: z.literal("retry"), questionId }),
  z.object({ action: z.literal("review"), questionId, score: z.number(), reason: z.string() }),
]);
type Context = { params: Promise<{ id: string }> };

function reply(body: object, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

function isLocal(request: Request) {
  const host = request.headers.get("host") ?? "";
  const origin = request.headers.get("origin");
  return /^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host) &&
    (origin === `http://${host}` ||
      (request.method === "GET" && origin === null &&
        [null, "none", "same-origin"].includes(request.headers.get("sec-fetch-site"))));
}

function failure(error: unknown) {
  return error instanceof AssessmentError
    ? reply({ error: error.message, ...error.details }, error.status)
    : reply({ error: "Could not process the answer." }, 500);
}

function requireCompletedAssessment(id: string) {
  const assessment = db.select({ status: assessments.status }).from(assessments).where(eq(assessments.id, id)).get();
  if (!assessment) throw new AssessmentError("Assessment not found.", 404);
  if (assessment.status !== "completed") throw new AssessmentError("Complete the assessment before reviewing answers.", 409);
}

export async function POST(request: Request, { params }: Context) {
  if (!isLocal(request)) return reply({ error: "Submit answers from the local application." }, 403);
  const parsed = submission.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return reply({ error: "Provide a question ID and either an answer of up to 20,000 characters or an explicit non-answer." }, 400);
  try {
    const { id } = await params;
    return reply(await submitAnswer(id, parsed.data.questionId, "response" in parsed.data ? parsed.data.response : null), 201);
  } catch (error) {
    return failure(error);
  }
}

export async function GET(request: Request, { params }: Context) {
  if (!isLocal(request)) return reply({ error: "Review answers from the local application." }, 403);
  const parsed = questionId.safeParse(new URL(request.url).searchParams.get("questionId"));
  if (!parsed.success) return reply({ error: "Provide a question ID." }, 400);
  try {
    const { id } = await params;
    requireCompletedAssessment(id);
    return reply(getAnswerForReview(id, parsed.data));
  } catch (error) {
    return failure(error);
  }
}

export async function PATCH(request: Request, { params }: Context) {
  if (!isLocal(request)) return reply({ error: "Grade answers from the local application." }, 403);
  const parsed = update.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return reply({ error: "Provide a question ID and a valid retry or review action." }, 400);
  try {
    const { id } = await params;
    const action = parsed.data;
    if (action.action === "retry") return reply(await retryAnswerGrade(id, action.questionId));
    requireCompletedAssessment(id);
    return reply(reviewAnswer(id, action.questionId, { score: action.score, reason: action.reason }));
  } catch (error) {
    return failure(error);
  }
}
