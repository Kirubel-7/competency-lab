import { z } from "zod";
import { AssessmentError } from "@/lib/assessment/engine";
import { getAssessment, updateAssessment } from "@/lib/assessment/progression";
import { participantSession } from "@/lib/assessment/participant-session";

const headers = { "Cache-Control": "no-store" };
const update = z.object({ action: z.enum(["next", "complete"]), questionId: z.string().min(1).optional() });
type Context = { params: Promise<{ id: string }> };

function failure(error: unknown) {
  if (error instanceof AssessmentError) {
    return Response.json({ error: error.message, ...error.details }, { status: error.status, headers });
  }
  return Response.json({ error: "Could not process the assessment." }, { status: 500, headers });
}

export async function GET(_request: Request, { params }: Context) {
  try {
    const { id } = await params;
    return Response.json(participantSession(getAssessment(id)), { headers });
  } catch (error) {
    return failure(error);
  }
}

export async function PATCH(request: Request, { params }: Context) {
  const host = request.headers.get("host") ?? "";
  if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host) ||
      request.headers.get("origin") !== `http://${host}`) {
    return Response.json({ error: "Update assessments from the local application." }, { status: 403, headers });
  }
  const parsed = update.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Provide a next or complete action." }, { status: 400, headers });
  try {
    const { id } = await params;
    return Response.json(participantSession(updateAssessment(id, parsed.data.action, parsed.data.questionId)), { headers });
  } catch (error) {
    return failure(error);
  }
}
