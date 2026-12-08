import Form from "next/form";
import { headers } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { ClipboardList } from "lucide-react";
import { listAssessmentHistory } from "@/lib/assessment/tracking";
import { EmptyState } from "../ui/page-elements";
import PrescriptionWorkspace from "./workspace";

type HistoryEntry = ReturnType<typeof listAssessmentHistory>[number];

export default function TrainingPrescriptions({ searchParams }: PageProps<"/training-prescriptions">) {
  return (
    <main className="min-w-0">
      <div className="mx-auto flex max-w-[960px] flex-col gap-6 py-8">
        <Suspense fallback={<>
          <WorkspaceHeader />
          <p className="text-body-md text-muted" role="status">Loading completed assessments…</p>
        </>}>
          <AssessmentSelection searchParams={searchParams} />
        </Suspense>
      </div>
    </main>
  );
}

async function AssessmentSelection({ searchParams }: Pick<PageProps<"/training-prescriptions">, "searchParams">) {
  const host = (await headers()).get("host") ?? "";
  if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host)) notFound();

  const { assessment } = await searchParams;
  const completed = listAssessmentHistory().filter(({ status }) => status === "completed")
    .sort((a, b) => (b.completedAt ?? b.startedAt).localeCompare(a.completedAt ?? a.startedAt));
  const selected = assessment === undefined ? completed[0] : completed.find(({ id }) => id === assessment);
  const objectiveCounts = new Map<string, number>();
  for (const { objective } of completed) objectiveCounts.set(objective, (objectiveCounts.get(objective) ?? 0) + 1);

  return <>
    <WorkspaceHeader selected={selected}>
      {completed.length > 1 || (completed.length === 1 && !selected) ? <Form action="/training-prescriptions" className="flex flex-wrap items-end gap-2">
        <label className="grid min-w-0 max-w-full gap-1 text-label-md text-muted">Completed assessment
          <select name="assessment" key={selected?.id ?? "unavailable"} className="ui-field w-full text-body-md sm:w-56" defaultValue={selected?.id ?? ""} required>
            {!selected && <option value="" disabled>Choose a completed assessment</option>}
            {completed.map(({ id, objective, subject, type, completedAt, version }) => <option key={id} value={id}>
              {objectiveCounts.get(objective) === 1 ? objective
                : [objective, subject, type === "reassessment" ? "Reassessment" : "Baseline", completedAt?.slice(0, 16).replace("T", " "), `v${version}`].filter(Boolean).join(" · ")}
            </option>)}
          </select>
        </label>
        <button type="submit" className="ui-button">Open assessment</button>
      </Form> : null}
    </WorkspaceHeader>
    {completed.length === 0 ? <EmptyState title="No completed assessments">
      <p>Complete a diagnostic assessment to generate training prescriptions from your results.</p>
      <Link href="/assessment" className="ui-button ui-button-primary">Start assessment</Link>
    </EmptyState> : selected ? <PrescriptionWorkspace key={selected.id} assessmentId={selected.id} /> : <EmptyState title="Assessment unavailable">
      <p>Choose a completed assessment to view its prescriptions.</p>
    </EmptyState>}
  </>;
}

function WorkspaceHeader({ selected, children }: { selected?: HistoryEntry; children?: ReactNode }) {
  return (
    <header className="grid items-start gap-3 border-b border-outline pb-6 min-[900px]:grid-cols-[minmax(0,1fr)_auto]">
      <div className="min-w-0 space-y-1">
        <h1 className="text-headline-lg">Training Prescriptions</h1>
        <p className="text-body-md text-muted">Prioritized practice to complete outside Competency Lab.</p>
        {selected && <>
          <p className="pt-1 text-body-md"><span className="text-muted">{selected.subject}</span> · {selected.objective}</p>
          <p className="text-body-sm text-muted">
            {selected.type === "reassessment" ? "Reassessment" : "Baseline"}
            {selected.completedAt && <> · <time dateTime={selected.completedAt}>{selected.completedAt.slice(0, 10)}</time></>}
            <span className="font-mono text-mono-sm"> · Package {selected.version}</span>
            <Link href={`/assessments?assessment=${encodeURIComponent(selected.id)}`} className="ml-2 text-accent hover:underline">Performance history</Link>
          </p>
        </>}
      </div>
      {(selected || children) && <div className="flex min-w-0 max-w-full flex-col items-start gap-2 min-[900px]:items-end">
        {selected && <Link href={`/assessments/${encodeURIComponent(selected.id)}/results`} className="ui-button gap-2">
          <ClipboardList size={16} className="text-accent" aria-hidden="true" /> Diagnostic report
        </Link>}
        {children}
      </div>}
    </header>
  );
}
