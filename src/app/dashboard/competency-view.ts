import type { getCompetencyProfile } from "@/lib/assessment/profile";

export type Competency = ReturnType<typeof getCompetencyProfile>["competencies"][number];

export function measuredLevel(item: Competency) {
  return item.reviewStatus === "reviewed" ? item.finalLevel : item.calculatedLevel;
}

export function reviewLabel(item: Competency) {
  if (item.reviewStatus === "reviewed") return "Human-reviewed";
  if (item.reviewStatus === "review_stale") return "Provisional · review out of date";
  return "Provisional";
}

export function evidenceLabel(item: Competency) {
  const level = measuredLevel(item);
  if (level === null) return item.evidenceStatus === "unassessed" ? "Unassessed" : "Insufficient evidence";
  return level === 0 ? "Demonstrated weakness" : "Demonstrated proficiency";
}
