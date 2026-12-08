import { orderPackageVersions } from "@/lib/competency/package-versions";
import { requestJson } from "../request-json";

export type PackageMetadata = {
  id: string;
  packageId: string;
  subject: string;
  version: string;
  createdAt: string;
  competencies: {
    id: string;
    name: string;
    layer: "general_programming" | "language_specific";
    category: string;
  }[];
  questionCount: number;
  coveredCompetencies: number;
};

export function readPackageCatalog(signal?: AbortSignal) {
  return requestJson<PackageMetadata[]>("/api/packages", "Could not load competency packages.", { cache: "no-store", signal });
}

export function subjectKey(subject: string) {
  return subject.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
}

export function packageFamilies(packages: PackageMetadata[]) {
  const families = new Map<string, PackageMetadata[]>();
  for (const item of packages) {
    const family = families.get(item.packageId) ?? [];
    family.push(item);
    families.set(item.packageId, family);
  }
  return [...families].map(([id, items]) => {
    const versions = orderPackageVersions(items);
    const [first] = versions;
    return {
      id, subject: first.item.subject,
      latest: first.semver ? first.item : undefined,
      versions: versions.map(({ item, semver }) => ({ ...item, semanticVersion: !!semver })),
    };
  }).sort((a, b) => a.subject.localeCompare(b.subject) || a.id.localeCompare(b.id));
}

export function competencyGroups(item: PackageMetadata) {
  const layers = [
    { id: "general_programming", title: "General programming" },
    { id: "language_specific", title: `${item.subject}-specific` },
  ];
  return layers.flatMap(({ id, title }) => {
    const members = item.competencies.filter(({ layer }) => layer === id);
    if (!members.length) return [];
    const categories = new Map<string, PackageMetadata["competencies"]>();
    for (const member of members) {
      const group = categories.get(member.category) ?? [];
      group.push(member);
      categories.set(member.category, group);
    }
    return [{ id, title, count: members.length, categories: [...categories].sort(([a], [b]) => a.localeCompare(b)) }];
  });
}
