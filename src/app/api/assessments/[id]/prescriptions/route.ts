import { z } from "zod";
import { AssessmentError } from "@/lib/assessment/engine";
import { generatePrescription, getPrescription } from "@/lib/assessment/prescriptions";

type Context = { params: Promise<{ id: string }> };
const options = z.strictObject({ regenerate: z.boolean().default(false) });

function reply(body: object, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

function failure(error: unknown) {
  return error instanceof AssessmentError
    ? reply({ error: error.message }, error.status)
    : reply({ error: "Could not process the training prescription." }, 500);
}

function isLocal(request: Request) {
  const host = request.headers.get("host") ?? "";
  const origin = request.headers.get("origin");
  return /^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host) &&
    (origin === `http://${host}` || (request.method === "GET" && origin === null &&
      [null, "none", "same-origin"].includes(request.headers.get("sec-fetch-site"))));
}

export async function GET(request: Request, { params }: Context) {
  if (!isLocal(request)) return reply({ error: "Open prescriptions from the local application." }, 403);
  try {
    const { id } = await params;
    return reply({ prescription: getPrescription(id) });
  } catch (error) {
    return failure(error);
  }
}

export async function POST(request: Request, { params }: Context) {
  if (!isLocal(request)) return reply({ error: "Generate prescriptions from the local application." }, 403);
  const parsed = options.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return reply({ error: "Provide a JSON object with an optional regenerate flag." }, 400);
  try {
    const { id } = await params;
    const result = await generatePrescription(id, parsed.data.regenerate);
    return reply(result, result.reused ? 200 : 201);
  } catch (error) {
    return failure(error);
  }
}
