"use client";

import { History } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { EmptyState } from "../ui/page-elements";
import ObjectiveSetup, { secondaryButton } from "../objective-setup";
import { competencyGroups, packageFamilies, readPackageCatalog, subjectKey, type PackageMetadata } from "./package-metadata";

export function AssessmentPackageEntry() {
  const legacyPackage = useSearchParams().get("package");
  return <AssessmentConfiguration key={legacyPackage ?? ""} legacyPackage={legacyPackage} />;
}

function AssessmentConfiguration({ legacyPackage }: { legacyPackage: string | null }) {
  const [packages, setPackages] = useState<PackageMetadata[]>();
  const [selectedFamily, setSelectedFamily] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    void readPackageCatalog(controller.signal).then((items) => {
      if (!controller.signal.aborted) setPackages(items);
    }).catch(() => {
      if (!controller.signal.aborted) setError("Could not load subjects.");
    });
    return () => controller.abort();
  }, [retry]);

  const activeFamily = selectedFamily ?? packages?.find(({ id }) => id === legacyPackage)?.packageId;
  const families = packageFamilies(packages ?? []);
  const selectedPackage = families.find(({ id }) => id === activeFamily)?.latest;
  const ambiguous = new Set(families.filter((family, index) =>
    families.some((other, otherIndex) => index !== otherIndex && subjectKey(other.subject) === subjectKey(family.subject)))
    .map(({ id }) => id));

  async function checkSubject() {
    const items = await readPackageCatalog();
    const current = packageFamilies(items).find(({ id }) => id === activeFamily)?.latest;
    setPackages(items);
    if (current?.id === selectedPackage?.id) return true;
    setNotice("This subject has changed. Select an objective and learner profile for the current subject.");
    return false;
  }

  return (
    <div className="min-w-0">
      <main className="mx-auto flex max-w-5xl flex-col gap-6 px-4 py-8 sm:px-8">
        <header className="space-y-1 border-b border-outline pb-6">
          <h1 className="text-headline-lg">Assessment Configuration</h1>
          <p className="text-body-md text-muted">Choose a subject, set your learning objective, and start a diagnostic assessment.</p>
        </header>

        <section aria-labelledby="subject-heading" className="flex flex-col gap-2">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <h2 id="subject-heading" className="text-[18px]/6 font-semibold tracking-[-0.2px]">Select a subject</h2>
            <p className="text-body-sm text-muted">Question bank totals describe the available pool. Your assessment adapts as you answer.</p>
          </div>
          {!packages && !error && <p role="status" className="text-body-md text-muted">Loading subjects…</p>}
          {error && <EmptyState title="Subjects unavailable">
            <p role="alert">{error}</p>
            <button type="button" className={secondaryButton} onClick={() => { setError(""); setRetry(retry + 1); }}>Retry</button>
          </EmptyState>}
          {packages?.length === 0 && <EmptyState title="No subjects available">
            <p>Subjects will appear here when they are available for assessment.</p>
          </EmptyState>}
          {ambiguous.size > 0 && (
            <p className="rounded-[6px] border border-outline bg-warning-surface px-3 py-2 text-body-sm text-warning-surface-ink">
              Some subjects have the same name. Choose the family that matches what you want to assess.
            </p>
          )}
          {!!families.length && (
            <div className="grid grid-cols-1 items-start gap-4 sm:grid-cols-2 md:grid-cols-3">
              {families.map((family) => (
                <SubjectCard key={family.id} subject={family.subject} item={family.latest}
                  distinction={ambiguous.has(family.id) ? family.id : undefined}
                  selected={selectedPackage?.packageId === family.id} busy={busy}
                  onSelect={() => { setSelectedFamily(family.id); setNotice(""); }} />
              ))}
            </div>
          )}
        </section>

        {notice && <p role="status" className="rounded-[6px] border border-outline bg-warning-surface px-4 py-2 text-body-sm text-warning-surface-ink">{notice}</p>}
        <ObjectiveSetup key={selectedPackage?.id ?? "unselected"} selectedPackage={selectedPackage}
          onBusyChange={setBusy} checkSubject={checkSubject} />

        <Link href="/assessments" className="inline-flex w-fit items-center gap-2 rounded-sm text-label-md text-muted hover:text-accent">
          <History size={15} aria-hidden="true" /> Resume an assessment from history
        </Link>
      </main>
    </div>
  );
}

function SubjectCard({ subject, item, distinction, selected, busy, onSelect }: {
  subject: string;
  item?: PackageMetadata;
  distinction?: string;
  selected: boolean;
  busy: boolean;
  onSelect: () => void;
}) {
  const groups = item ? competencyGroups(item) : [];
  return (
    <article className={`min-w-0 rounded-lg border bg-panel p-4 focus-within:border-accent
      ${selected ? "border-accent" : "border-outline hover:border-control-outline"}`}>
      <button type="button" className="flex w-full flex-col gap-2 rounded-sm text-left disabled:cursor-not-allowed"
        disabled={busy || !item} aria-pressed={selected} onClick={onSelect}>
        <span className="flex w-full items-start justify-between gap-2">
          <span className="font-heading text-title-md">{subject}</span>
          {selected && <span className="text-label-md text-accent">Selected</span>}
        </span>
        {distinction && <span className="break-words text-body-sm text-muted">Family: {distinction}</span>}
        {item ? (
          <span className="flex w-full flex-col gap-1 text-body-sm text-muted">
            {groups.map(({ id, title, count }) => (
              <span key={id} className="flex justify-between gap-2">
                <span>{title}</span><span className="shrink-0 font-mono tabular-nums">{count}</span>
              </span>
            ))}
            <span className="flex justify-between gap-2 border-t border-outline pt-1.5 text-foreground">
              <span>Total competencies</span><span className="font-mono tabular-nums">{item.competencies.length}</span>
            </span>
            <span className="flex justify-between gap-2">
              <span>Question bank</span><span className="shrink-0 font-mono tabular-nums">{item.questionCount} questions</span>
            </span>
          </span>
        ) : <span className="text-body-sm text-muted">Unavailable for new assessments.</span>}
      </button>
      {item && <details className="mt-3 border-t border-outline pt-2">
        <summary className="w-fit cursor-pointer rounded-sm text-label-md text-muted hover:text-foreground">View competencies</summary>
        <div tabIndex={0} role="region" aria-label={`${subject} competencies`}
          className="mt-2 max-h-52 space-y-3 overflow-y-auto rounded-sm pr-2 [scrollbar-width:thin]">
          {groups.map(({ id, title, categories }) => (
            <div key={id}>
              <h3 className="text-label-lg">{title}</h3>
              {categories.map(([category, members]) => (
                <div key={category} className="mt-1.5 border-l border-outline pl-2">
                  <h4 className="font-sans text-label-md text-muted">{category}</h4>
                  <ul className="mt-0.5 space-y-0.5 text-body-sm">
                    {members.map(({ id: competencyId, name }) => <li key={competencyId}>{name}</li>)}
                  </ul>
                </div>
              ))}
            </div>
          ))}
        </div>
      </details>}
    </article>
  );
}
