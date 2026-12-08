import { randomUUID } from "node:crypto";
import { db } from "../db";
import { packages } from "../db/schema";
import { competencyPackageSchema } from "./schema";
import { validateRelationships } from "./validator";
import { and, eq } from "drizzle-orm";

export function loadPackage(input: unknown) {
  // 1. Validate structure
  const parsed = competencyPackageSchema.safeParse(input);

  if (!parsed.success) {
    return {
      success: false,
      errors: parsed.error.issues.map(
        (issue) => `${issue.path.join(".")}: ${issue.message}`
      ),
    };
  }

  const pkg = parsed.data;

  // 2. Validate relationships
  const errors = validateRelationships(pkg);

  if (errors.length > 0) {
    return { success: false, errors };
  }

  // 3. Check existing version
  const existing = db
    .select()
    .from(packages)
    .where(
      and(
        eq(packages.packageId, pkg.packageId),
        eq(packages.version, pkg.version)
      )
    )
    .get();

  if (existing) {
    return {
      success: false,
      errors: ["This package version already exists."],
    };
  }

  // 4. Store the validated package
  const id = randomUUID();

  db.insert(packages)
    .values({
      id,
      packageId: pkg.packageId,
      subject: pkg.subject,
      version: pkg.version,
      definition: pkg,
      createdAt: new Date().toISOString(),
    })
    .run();

  return { success: true, id };
}