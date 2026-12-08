"use client";

import { ChevronDown, History, Search, Upload } from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { packageFamilies, readPackageCatalog, subjectKey, type PackageMetadata } from "./assessment/package-metadata";
import { EmptyState } from "./ui/page-elements";

const dateFormat = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "Africa/Nairobi" });
const secondary = "ui-button gap-2 rounded-[6px] bg-elevated px-4 py-2 text-label-lg hover:bg-raised";
type Family = ReturnType<typeof packageFamilies>[number];

export default function PackageWorkspace() {
  const [packages, setPackages] = useState<PackageMetadata[]>();
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const [query, setQuery] = useState("");
  const [expandedFamily, setExpandedFamily] = useState<string | null>(null);
  const [showImport, setShowImport] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [importing, setImporting] = useState(false);
  const [importErrors, setImportErrors] = useState<string[]>([]);
  const [success, setSuccess] = useState("");
  const importLock = useRef(false);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    void readPackageCatalog(controller.signal).then((items) => {
      if (!controller.signal.aborted) setPackages(items);
    }).catch(() => {
      if (!controller.signal.aborted) setError("Could not load the package catalog.");
    });
    return () => controller.abort();
  }, [retry]);

  async function importPackage() {
    if (!file || importLock.current) return;

    importLock.current = true;
    setImporting(true);
    setImportErrors([]);
    setSuccess("");

    try {
      let contents: string;
      try {
        contents = await file.text();
      } catch {
        setImportErrors(["Could not read the selected file."]);
        return;
      }

      let input: unknown;
      try {
        input = JSON.parse(contents);
      } catch {
        setImportErrors(["The selected file is not valid JSON."]);
        return;
      }

      const response = await fetch("/api/packages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      const result: { success: boolean; errors?: string[] } = await response.json();

      if (!response.ok || !result.success) {
        setImportErrors(result.errors ?? ["Failed to import package."]);
        return;
      }

      setSuccess("Package imported successfully.");
      setFile(null);
      if (fileInput.current) fileInput.current.value = "";
      try {
        setPackages(await readPackageCatalog());
        setError("");
      } catch {
        setError("The package was imported. Retry to refresh the catalog.");
      }
    } catch {
      setImportErrors(["Could not complete the import request. Check your connection and try again."]);
    } finally {
      importLock.current = false;
      setImporting(false);
    }
  }

  const families = packageFamilies(packages ?? []);
  const subjectCounts = new Map<string, number>();
  for (const family of families) {
    const key = subjectKey(family.subject);
    subjectCounts.set(key, (subjectCounts.get(key) ?? 0) + 1);
  }
  const search = subjectKey(query);
  const visibleFamilies = families.filter(({ subject, id }) => subjectKey(subject).includes(search) || subjectKey(id).includes(search));

  return (
    <div className="min-w-0">
      <main className="mx-auto flex max-w-5xl flex-col gap-6 px-4 py-8 sm:px-8">
        <header className="flex flex-wrap items-start justify-between gap-4 border-b border-outline pb-6">
          <div className="space-y-1">
            <h1 className="text-headline-lg">Competency Packages</h1>
            <p className="text-body-md text-muted">Import packages and inspect the versions available for assessment.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link href="/assessments" className={secondary}>
              <History size={16} aria-hidden="true" /> Assessment history
            </Link>
            <button type="button" className={`${secondary} aria-expanded:border-accent`}
              aria-expanded={showImport} aria-controls="package-import" disabled={importing}
              onClick={() => setShowImport(!showImport)}>
              <Upload size={16} className="text-accent" aria-hidden="true" /> {showImport ? "Close import" : "Import package"}
            </button>
          </div>
        </header>

        <section id="package-import" aria-labelledby="import-heading" hidden={!showImport}
          className="min-w-0 space-y-3 rounded-lg border border-outline bg-panel p-4">
          <h2 id="import-heading" className="text-title-md">Import a competency package</h2>
          <form className="flex flex-wrap items-end gap-3" onSubmit={(event) => { event.preventDefault(); void importPackage(); }}>
            <label className="flex min-w-0 flex-col gap-1 text-label-md" htmlFor="package-file">
              JSON package file
              <input id="package-file" ref={fileInput} type="file" accept=".json,application/json"
                className="max-w-full text-body-sm text-muted" disabled={importing}
                onChange={(event) => {
                  setFile(event.target.files?.[0] ?? null);
                  setImportErrors([]);
                  setSuccess("");
                }} />
            </label>
            <button type="submit" disabled={!file || importing}
              className="ui-button gap-2 rounded-[6px] border-0 bg-accent px-4 py-2 text-label-lg text-accent-ink hover:bg-accent/90">
              <Upload size={16} aria-hidden="true" /> {importing ? "Importing…" : "Import package"}
            </button>
          </form>
          {(importing || success) && <p role="status" className={`text-body-sm ${success ? "text-success" : "text-muted"}`}>
            {importing ? "Validating the package and refreshing the catalog…" : success}
          </p>}
          {importErrors.length > 0 && <ul role="alert" className="list-disc space-y-1 rounded-[6px] bg-error-surface px-7 py-2 text-body-sm text-error-surface-ink">
            {importErrors.map((message, index) => <li key={index}>{message}</li>)}
          </ul>}
        </section>

        <section aria-labelledby="catalog-heading" className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="catalog-heading" className="text-[18px]/6 font-semibold tracking-[-0.2px]">Imported packages</h2>
            {families.length > 0 && (
              <div className="relative w-full sm:w-64">
                <label htmlFor="package-search" className="sr-only">Search by subject or family ID</label>
                <Search size={16} aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-3 my-auto text-muted" />
                <input id="package-search" type="search" className="ui-field w-full bg-sidebar pl-9 text-body-sm"
                  placeholder="Search subject or family ID" value={query}
                  onChange={(event) => {
                    setQuery(event.target.value);
                    setExpandedFamily(null);
                  }} />
              </div>
            )}
          </div>
          {!packages && !error && <p role="status" className="text-body-md text-muted">Loading competency packages…</p>}
          {error && <EmptyState title="Package catalog unavailable">
            <p role="alert">{error}</p>
            <button type="button" className={secondary} onClick={() => { setError(""); setRetry(retry + 1); }}>Retry catalog</button>
          </EmptyState>}
          {packages?.length === 0 && <EmptyState title="No competency packages">
            <p>Import a JSON package to add it to the catalog.</p>
          </EmptyState>}
          {families.length > 0 && visibleFamilies.length === 0 && <EmptyState title="No matching packages">
            <p>Try a different subject name or package family ID.</p>
          </EmptyState>}
          {visibleFamilies.length > 0 && (
            <div className="space-y-2">
              {visibleFamilies.map((family) => (
                <PackageFamilyRow key={family.id} family={family}
                  showFamilyId={(subjectCounts.get(subjectKey(family.subject)) ?? 0) > 1}
                  expanded={expandedFamily === family.id}
                  onToggle={() => setExpandedFamily((current) => current === family.id ? null : family.id)} />
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}

function PackageFamilyRow({ family, showFamilyId, expanded, onToggle }: {
  family: Family;
  showFamilyId: boolean;
  expanded: boolean;
  onToggle: () => void;
}) {
  const rowId = useId();
  const { latest } = family;
  return (
    <section className="min-w-0 rounded-lg border border-outline bg-panel">
      <h3>
        <button id={`${rowId}-toggle`} type="button" aria-expanded={expanded} aria-controls={`${rowId}-history`}
          onClick={onToggle}
          className={`grid w-full min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-3 rounded-lg px-4 py-3 text-left font-sans hover:bg-elevated focus-visible:outline-offset-[-2px]
            sm:grid-cols-[minmax(0,1.2fr)_minmax(0,2fr)_auto] ${expanded ? "rounded-b-none bg-elevated" : ""}`}>
          <span className="col-start-1 row-start-1 min-w-0">
            <span className="block break-words font-heading text-title-md">{family.subject}</span>
            {showFamilyId && <span className="block break-all font-mono text-mono-sm text-muted">{family.id}</span>}
          </span>
          <span className="col-span-2 col-start-1 row-start-2 grid min-w-0 grid-cols-2 gap-x-3 gap-y-2 sm:col-span-1 sm:col-start-2 sm:row-start-1 md:grid-cols-4">
            <span className="min-w-0">
              <span className="block text-label-md text-muted">Default version</span>
              <span className={`block break-all font-mono text-mono-sm ${latest ? "text-accent" : "text-warning"}`}>{latest?.version ?? "None eligible"}</span>
            </span>
            <span>
              <span className="block text-label-md text-muted">Competencies</span>
              <span className="block font-mono text-mono-sm tabular-nums">{latest?.competencies.length ?? "—"}</span>
            </span>
            <span>
              <span className="block text-label-md text-muted">Question bank</span>
              <span className="block font-mono text-mono-sm tabular-nums">{latest?.questionCount ?? "—"}</span>
            </span>
            <span>
              <span className="block text-label-md text-muted">Versions</span>
              <span className="block font-mono text-mono-sm tabular-nums">{family.versions.length}</span>
            </span>
          </span>
          <ChevronDown size={16} aria-hidden="true" className={`col-start-2 row-start-1 text-muted sm:col-start-3 ${expanded ? "rotate-180" : ""}`} />
        </button>
      </h3>
      <div id={`${rowId}-history`} hidden={!expanded} className="space-y-2 border-t border-outline p-4">
        {expanded && <>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="text-label-lg">Version history</p>
            {!showFamilyId && <p className="break-all font-mono text-mono-sm text-muted">{family.id}</p>}
          </div>
          {!latest && <p className="text-body-sm text-warning">No semantic version is eligible for new assessments.</p>}
          <div className="overflow-x-auto">
            <table aria-label={`${family.id} versions`} className="w-full min-w-[30rem] text-left text-body-sm">
              <thead className="border-y border-outline bg-sidebar text-muted">
                <tr>
                  <th scope="col" className="px-3 py-2 font-medium">Version</th>
                  <th scope="col" className="px-3 py-2 font-medium">Competencies</th>
                  <th scope="col" className="px-3 py-2 font-medium">Question bank</th>
                  <th scope="col" className="px-3 py-2 font-medium">Imported</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline">
                {family.versions.map((version) => (
                  <tr key={version.id}>
                    <th scope="row" className="px-3 py-2 font-normal">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="break-all font-mono text-mono-sm">{version.version}</span>
                        {version.id === latest?.id && <span className="rounded-full border border-outline bg-accent-surface px-2 py-0.5 text-label-md text-accent-surface-ink">
                          Default for new assessments
                        </span>}
                        {!version.semanticVersion && <span className="text-body-sm text-muted">Legacy version label</span>}
                      </div>
                      <details className="mt-1 text-muted">
                        <summary className="w-fit cursor-pointer rounded-sm">Version details</summary>
                        <p className="mt-1">Categories: {[...new Set(version.competencies.map(({ category }) => category))].sort().join(" · ")}</p>
                        <p>{version.coveredCompetencies} {version.coveredCompetencies === 1 ? "competency has" : "competencies have"} questions.</p>
                      </details>
                    </th>
                    <td className="px-3 py-2 font-mono tabular-nums">{version.competencies.length}</td>
                    <td className="px-3 py-2 font-mono tabular-nums">{version.questionCount}</td>
                    <td className="whitespace-nowrap px-3 py-2 text-muted">
                      <time dateTime={version.createdAt}>{dateFormat.format(new Date(version.createdAt))}</time>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>}
      </div>
    </section>
  );
}
