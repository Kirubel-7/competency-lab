import { randomUUID } from "node:crypto";
import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import { learnerProfiles, objectives } from "@/lib/db/schema";

const inputSchema = z.object({
  objectiveId: z.string().trim().min(1),
  learnerType: z.literal("transfer"),
  previousLanguages: z.array(z.string().trim().min(1).max(80)).min(1).max(30),
});

export function GET(request: Request) {
  const headers = { "Cache-Control": "no-store" };
  const host = request.headers.get("host") ?? "";
  const origin = request.headers.get("origin");
  if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host) ||
      (origin !== null && origin !== `http://${host}`) ||
      ![null, "none", "same-origin"].includes(request.headers.get("sec-fetch-site"))) {
    return Response.json({ error: "Open learner profiles from the local application." }, { status: 403, headers });
  }
  const objectiveId = new URL(request.url).searchParams.get("objectiveId")?.trim();
  if (!objectiveId) return Response.json({ error: "Select an objective first." }, { status: 400, headers });

  try {
    const profiles = db.select({
      id: learnerProfiles.id,
      learnerType: learnerProfiles.learnerType,
      background: learnerProfiles.background,
      createdAt: learnerProfiles.createdAt,
    }).from(learnerProfiles).where(eq(learnerProfiles.objectiveId, objectiveId))
      .orderBy(desc(learnerProfiles.createdAt), desc(learnerProfiles.id)).all();
    return Response.json(profiles, { headers });
  } catch {
    return Response.json({ error: "Could not load saved learner profiles." }, { status: 500, headers });
  }
}

export async function POST(request: Request) {
  const host = request.headers.get("host") ?? "";
  if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host) ||
      request.headers.get("origin") !== `http://${host}`) {
    return Response.json({ error: "Save learner profiles from the local application." }, { status: 403 });
  }

  const parsed = inputSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({
      error: "Select an objective and the transfer learner type, and enter 1–30 previous languages (up to 80 characters each).",
    }, { status: 400 });
  }

  const { objectiveId, learnerType, previousLanguages } = parsed.data;
  const languages = new Map<string, string>();
  for (const language of previousLanguages) {
    const key = language.normalize("NFKC").toLowerCase();
    if (!languages.has(key)) languages.set(key, language);
  }

  try {
    const objective = db.select({ id: objectives.id }).from(objectives)
      .where(eq(objectives.id, objectiveId)).get();
    if (!objective) return Response.json({ error: "Objective not found." }, { status: 404 });

    const profile = db.insert(learnerProfiles).values({
      id: randomUUID(),
      objectiveId,
      learnerType,
      background: { previousLanguages: [...languages.values()] },
      createdAt: new Date().toISOString(),
    }).returning().get();
    return Response.json({ profile }, { status: 201 });
  } catch {
    return Response.json({ error: "Could not save the learner profile." }, { status: 500 });
  }
}
