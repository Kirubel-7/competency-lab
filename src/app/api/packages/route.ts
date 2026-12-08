import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { loadPackage } from "@/lib/competency/loader";
import { db } from "@/lib/db";
import { packages } from "@/lib/db/schema";
import type { PackageMetadata } from "../../assessment/package-metadata";

export async function POST(request: Request) {
  let input: unknown;

  try {
    input = await request.json();
  } catch {
    return NextResponse.json(
      { success: false, errors: ["Invalid JSON"] },
      { status: 400 },
    );
  }

  try {
    const result = loadPackage(input);

    return NextResponse.json(result, {
      status: result.success ? 201 : 400,
    });
  } catch (error) {
    console.error(error);

    return NextResponse.json(
      { success: false, errors: ["Internal server error"] },
      { status: 500 },
    );
  }
}

export async function GET() {
  const rows = db
    .select({
      id: packages.id,
      packageId: packages.packageId,
      subject: packages.subject,
      version: packages.version,
      createdAt: packages.createdAt,
      competencies: sql<string>`(
        select json_group_array(json_object(
          'id', json_extract(value, '$.id'), 'name', json_extract(value, '$.name'),
          'layer', json_extract(value, '$.layer'), 'category', json_extract(value, '$.category')
        )) from json_each(${packages.definition}, '$.competencies')
      )`,
      questionCount: sql<number>`json_array_length(${packages.definition}, '$.questions')`,
      coveredCompetencies: sql<number>`(
        select count(distinct json_extract(value, '$.competencyId'))
        from json_each(${packages.definition}, '$.questions')
      )`,
    })
    .from(packages)
    .all();

  const result: PackageMetadata[] = rows.map(({ competencies, ...row }) => ({
    ...row, competencies: JSON.parse(competencies),
  }));
  return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
}
