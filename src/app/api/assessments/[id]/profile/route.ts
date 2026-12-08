import { getAssessmentReport } from "@/lib/assessment/tracking";
import { z } from "zod";
import { AssessmentError } from "@/lib/assessment/engine";
import { getCompetencyReview, gradeCompetency, listCompetenciesForReview, reviewCompetency } from "@/lib/assessment/profile";

type Context = { params: Promise<{ id: string }> };
const competencyId = z.string().trim().min(1);
const update = z.discriminatedUnion("action", [
  z.object({ action: z.literal("ai"), competencyId }),
  z.object({ action: z.literal("review"), competencyId, revision: z.string().min(1), level: z.number().nullable(), reason: z.string(), gradeVersion: z.string().min(1).optional() }),
]);

function reply(body: object, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

function failure(error: unknown) {
  return error instanceof AssessmentError
    ? reply({ error: error.message }, error.status)
    : reply({ error: "Could not process the competency profile." }, 500);
}

function isLocal(request: Request) {
  const host = request.headers.get("host") ?? "";
  const origin = request.headers.get("origin");
  return /^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host) &&
    (origin === `http://${host}` || (request.method === "GET" && origin === null &&
      [null, "none", "same-origin"].includes(request.headers.get("sec-fetch-site"))));
}

export async function GET(request: Request, { params }: Context) {
  if (!isLocal(request)) return reply({ error: "Open the profile from the local application." }, 403);
  try {
    const { id } = await params;
    const query = new URL(request.url).searchParams;
    if (query.get("view") === "review-list") return reply({ competencies: listCompetenciesForReview(id) });
    if (query.get("view") !== "review") return reply(getAssessmentReport(id));
    const parsed = competencyId.safeParse(query.get("competencyId"));
    if (!parsed.success) return reply({ error: "Provide a competency ID for review." }, 400);
    return reply(getCompetencyReview(id, parsed.data));
  } catch (error) {
    return failure(error);
  }
}

export async function PATCH(request: Request, { params }: Context) {
  if (!isLocal(request)) return reply({ error: "Review competencies from the local application." }, 403);
  const parsed = update.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return reply({ error: "Provide an AI or human review action and competency ID." }, 400);
  try {
    const { id } = await params;
    const action = parsed.data;
    const profile = action.action === "ai" ? await gradeCompetency(id, action.competencyId)
      : reviewCompetency(id, action.competencyId, action.revision, { level: action.level, reason: action.reason }, action.gradeVersion);
    if (new URL(request.url).searchParams.get("view") === "review") {
      return reply(getCompetencyReview(id, action.competencyId));
    }
    return reply(profile);
  } catch (error) {
    return failure(error);
  }
}
