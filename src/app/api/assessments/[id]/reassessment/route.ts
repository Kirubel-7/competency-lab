import { z } from "zod";
import { AssessmentError } from "@/lib/assessment/engine";
import { startReassessment } from "@/lib/assessment/reassessment";

const input = z.strictObject({ competencyIds: z.array(z.string().min(1)).min(1).optional() });
const headers = { "Cache-Control": "no-store" };

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const host = request.headers.get("host") ?? "";
  if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host) || request.headers.get("origin") !== `http://${host}`) {
    return Response.json({ error: "Start reassessments from the local application." }, { status: 403, headers });
  }
  const parsed = input.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Provide a valid reassessment scope." }, { status: 400, headers });
  try {
    const { id } = await params;
    const result = startReassessment(id, parsed.data.competencyIds);
    return Response.json(result, { status: result.resumed ? 200 : 201, headers });
  } catch (error) {
    return error instanceof AssessmentError
      ? Response.json({ error: error.message }, { status: error.status, headers })
      : Response.json({ error: "Could not start the reassessment." }, { status: 500, headers });
  }
}
