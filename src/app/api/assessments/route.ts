import { z } from "zod";
import { eq } from "drizzle-orm";
import { AssessmentError, startBaselineAssessment } from "@/lib/assessment/engine";
import { latestPackageVersion } from "@/lib/competency/package-versions";
import { db } from "@/lib/db";
import { learnerProfiles, objectives, packages } from "@/lib/db/schema";

const inputSchema = z.object({ learnerProfileId: z.string().trim().min(1) });

export async function POST(request: Request) {
  const host = request.headers.get("host") ?? "";
  if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host) ||
      request.headers.get("origin") !== `http://${host}`) {
    return Response.json({ error: "Start assessments from the local application." }, { status: 403 });
  }

  const input = inputSchema.safeParse(await request.json().catch(() => null));
  if (!input.success) return Response.json({ error: "Provide a learner profile ID." }, { status: 400 });

  try {
    const { learnerProfileId } = input.data;
    const { assessment } = db.transaction(() => {
      const linked = db.select({ id: packages.id, family: packages.packageId })
        .from(learnerProfiles)
        .innerJoin(objectives, eq(objectives.id, learnerProfiles.objectiveId))
        .innerJoin(packages, eq(packages.id, objectives.packageId))
        .where(eq(learnerProfiles.id, learnerProfileId)).get();
      if (linked) {
        const versions = db.select({ id: packages.id, version: packages.version }).from(packages)
          .where(eq(packages.packageId, linked.family)).all();
        if (latestPackageVersion(versions)?.id !== linked.id) {
          throw new AssessmentError("This subject has changed. Select an objective and learner profile for the current subject before starting.", 409);
        }
      }
      return startBaselineAssessment(learnerProfileId);
    }, { behavior: "immediate" });
    return Response.json({ assessment: { id: assessment.id } }, { status: 201 });
  } catch (error) {
    if (error instanceof AssessmentError) {
      return Response.json({ error: error.message, ...error.details }, { status: error.status });
    }
    return Response.json({ error: "Could not start the assessment." }, { status: 500 });
  }
}
