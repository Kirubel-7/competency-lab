import type { CompetencyPackage } from "./schema";

export function validateRelationships(
  pkg: CompetencyPackage
): string[] {
  const errors: string[] = [];

  const competencyIds = new Set(
    pkg.competencies.map((c) => c.id)
  );

  const rubricIds = new Set(
    pkg.rubrics.map((r) => r.id)
  );

  // Check duplicate IDs
  for (const collection of [
    pkg.competencies,
    pkg.questions,
    pkg.rubrics,
  ]) {
    const seen = new Set<string>();

    for (const item of collection) {
      if (seen.has(item.id)) {
        errors.push(`Duplicate ID: ${item.id}`);
      }

      seen.add(item.id);
    }
  }

  // Validate question references
  for (const question of pkg.questions) {
    if (!competencyIds.has(question.competencyId)) {
      errors.push(
        `Question ${question.id}: invalid competency reference`
      );
    }

    if (!rubricIds.has(question.rubricId)) {
      errors.push(
        `Question ${question.id}: invalid rubric reference`
      );
    }
  }

  // Validate dependency references
  for (const dependency of pkg.dependencies) {
    if (!competencyIds.has(dependency.competencyId)) {
      errors.push(
        `Unknown competency: ${dependency.competencyId}`
      );
    }

    for (const required of dependency.requires) {
      if (!competencyIds.has(required)) {
        errors.push(`Unknown prerequisite: ${required}`);
      }
    }
  }

  if (hasCircularDependency(pkg)) {
  errors.push("Circular competency dependency detected");
}

for (const rubric of pkg.rubrics) {
  const scores = new Set(
    rubric.criteria.map((c) => c.score)
  );

  if (
    scores.size !== rubric.criteria.length ||
    scores.size !== rubric.maxScore + 1 ||
    rubric.criteria.some((c) => c.score > rubric.maxScore)
  ) {
    errors.push(`Invalid scoring criteria: ${rubric.id}`);
  }
}

const rules = pkg.assessmentRules;

if (
  rules.minQuestionsPerCompetency >
  rules.maxQuestionsPerCompetency
) {
  errors.push("Minimum questions cannot exceed maximum");
}

if (
  rules.weakAnswerThreshold >= rules.strongAnswerThreshold
) {
  errors.push("Weak threshold must be below strong threshold");
}

  return errors;
}

function hasCircularDependency(
  pkg: CompetencyPackage
): boolean {
  const graph = new Map<string, string[]>();

  for (const dependency of pkg.dependencies) {
    graph.set(dependency.competencyId, [
      ...(graph.get(dependency.competencyId) ?? []),
      ...dependency.requires,
    ]);
  }

  const visited = new Set<string>();
  const visiting = new Set<string>();

  function visit(id: string): boolean {
    if (visiting.has(id)) return true;
    if (visited.has(id)) return false;

    visiting.add(id);

    for (const required of graph.get(id) ?? []) {
      if (visit(required)) return true;
    }

    visiting.delete(id);
    visited.add(id);

    return false;
  }

  return pkg.competencies.some((c) => visit(c.id));
}