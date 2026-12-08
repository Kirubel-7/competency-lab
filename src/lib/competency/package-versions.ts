type VersionedPackage = { id: string; version: string };
type SemanticVersion = { core: string[]; prerelease: string[]; hasBuild: boolean };

const versionPattern = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/;
const digits = /^\d+$/;

function parseVersion(version: string): SemanticVersion | null {
  const match = versionPattern.exec(version);
  if (!match || match[0] !== version) return null;
  const [, major, minor, patch, pre, build] = match;
  const prerelease = pre?.split(".") ?? [];
  if (prerelease.some((part) => /^0\d+$/.test(part))) return null;
  return { core: [major, minor, patch], prerelease, hasBuild: !!build };
}

function ascii(a: string, b: string) {
  return a < b ? -1 : a > b ? 1 : 0;
}

function numeric(a: string, b: string) {
  return a.length - b.length || ascii(a, b);
}

function precedence(a: SemanticVersion, b: SemanticVersion) {
  for (let i = 0; i < a.core.length; i++) {
    const difference = numeric(a.core[i], b.core[i]);
    if (difference) return difference;
  }
  const ap = a.prerelease;
  const bp = b.prerelease;
  if (!ap.length || !bp.length) return Number(!ap.length) - Number(!bp.length);

  for (let i = 0; i < Math.min(ap.length, bp.length); i++) {
    const aNumeric = digits.test(ap[i]);
    const bNumeric = digits.test(bp[i]);
    const difference = aNumeric && bNumeric ? numeric(ap[i], bp[i])
      : aNumeric !== bNumeric ? Number(bNumeric) - Number(aNumeric) : ascii(ap[i], bp[i]);
    if (difference) return difference;
  }
  return ap.length - bp.length;
}

export function orderPackageVersions<T extends VersionedPackage>(items: T[]) {
  return items.map((item) => ({ item, semver: parseVersion(item.version) }))
    .sort((a, b) => {
      if (a.semver && b.semver) {
        // Equal precedence keeps the plain version first, then sorts build variants for a stable default.
        return precedence(b.semver, a.semver) || Number(a.semver.hasBuild) - Number(b.semver.hasBuild)
          || ascii(a.item.version, b.item.version);
      }
      return Number(!!b.semver) - Number(!!a.semver) || ascii(a.item.version, b.item.version);
    });
}

export function latestPackageVersion<T extends VersionedPackage>(items: T[]) {
  const [latest] = orderPackageVersions(items);
  return latest?.semver ? latest.item : undefined;
}
