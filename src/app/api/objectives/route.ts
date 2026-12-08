import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { mapObjective, normalizeGoal } from "@/lib/ai/objective-mapper";
import { competencyPackageSchema } from "@/lib/competency/schema";
import { db } from "@/lib/db";
import { objectives, packages } from "@/lib/db/schema";

const inputSchema = z.object({
  packageId: z.string().trim().min(1),
  goal: z.string().trim().min(1).max(2000).refine((goal) => normalizeGoal(goal).length > 0),
});

function reply(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

export async function GET(request: Request) {
  try {
    const packageId = new URL(request.url).searchParams.get("packageId");
    const query = db.select().from(objectives);
    return reply(packageId ? query.where(eq(objectives.packageId, packageId)).all() : query.all());
  } catch {
    return reply({ error: "Could not load objectives." }, 500);
  }
}

export async function POST(request: Request) {
  const host = request.headers.get("host") ?? "";
  if (process.env.NODE_ENV !== "development" || process.platform !== "win32" ||
      !/^127\.0\.0\.1:\d+$/.test(host) || request.headers.get("origin") !== `http://${host}`) {
    return reply({ error: "Create objectives from the local Windows development server at 127.0.0.1." }, 403);
  }

  const input = inputSchema.safeParse(await request.json().catch(() => null));
  if (!input.success) return reply({ error: "Provide a package ID and a learning goal (1–2000 characters)." }, 400);
  const { packageId, goal } = input.data;

  try {
    // The database package ID uniquely identifies one imported package version.
    const pkg = db.select().from(packages).where(eq(packages.id, packageId)).get();
    if (!pkg) return reply({ error: "Package not found." }, 404);
    const normalizedGoal = normalizeGoal(goal);
    const id = createHash("sha256").update(JSON.stringify([packageId, normalizedGoal])).digest("hex");
    const lookup = () => db.select().from(objectives).where(eq(objectives.id, id)).get();
    const existing = lookup();
    if (existing) return reply({ objective: existing, reused: true });

    const definition = competencyPackageSchema.safeParse(pkg.definition);
    if (!definition.success) return reply({ error: "The stored competency package is invalid." }, 500);
    const mapped = await mapObjective(goal, definition.data).catch(() => null);
    if (!mapped) return reply({ error: "Could not map the objective. Check AI settings and try again." }, 502);
    if (!mapped.success) return reply({ error: mapped.error }, mapped.status);

    const inserted = db.insert(objectives).values({
      id,
      packageId,
      name: mapped.name,
      description: mapped.description,
      requirements: {
        goal,
        normalizedGoal,
        competencies: mapped.requirements,
        missingCompetencies: mapped.missingCompetencies,
        coverage: mapped.coverage,
        provider: mapped.provider,
        model: mapped.model,
      },
      createdAt: new Date().toISOString(),
    }).onConflictDoNothing({ target: objectives.id }).returning().get();
    if (inserted) return reply({ objective: inserted, reused: false }, 201);
    const concurrent = lookup();
    if (concurrent) return reply({ objective: concurrent, reused: true });
    return reply({ error: "Could not save the objective." }, 500);
  } catch {
    return reply({ error: "Could not load or save the objective." }, 500);
  }
}
