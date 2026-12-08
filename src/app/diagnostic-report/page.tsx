import { ClipboardCheck, FileBarChart, History } from "lucide-react";
import { headers } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { listAssessmentHistory } from "@/lib/assessment/tracking";
import { EmptyState } from "../ui/page-elements";

export default function DiagnosticReport() {
  return <Suspense fallback={<p className="p-8 text-muted" role="status">Loading completed assessments…</p>}><CompletedAssessments /></Suspense>;
}

async function CompletedAssessments() {
  const host = (await headers()).get("host") ?? "";
  if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host)) notFound();
  const completed = listAssessmentHistory().filter(({ status }) => status === "completed");
  return (
    <main className="min-w-0">
      <div className="mx-auto max-w-[1088px] space-y-6 py-8">
        <header className="flex flex-wrap items-start justify-between gap-4 border-b border-outline pb-6">
          <div className="space-y-1">
            <h1 className="text-headline-lg">Diagnostic Report</h1>
            <p className="text-body-md text-muted">Select a completed assessment to view its competency profile or review the submitted evidence.</p>
          </div>
          <Link href="/assessments" className="ui-button gap-2"><History size={16} className="text-accent" aria-hidden="true" /> Performance history</Link>
        </header>
        {completed.length === 0 ? <EmptyState title="No completed assessments">
          <p>Complete an assessment to view its diagnostic report.</p>
          <Link href="/assessment" className="ui-button">Configure an assessment</Link>
        </EmptyState> : <section className="overflow-hidden rounded-md border border-outline bg-panel" aria-labelledby="completed-assessments">
          <h2 id="completed-assessments" className="border-b border-outline bg-elevated px-4 py-2 text-label-md text-muted">Completed assessments</h2>
          <ul className="divide-y divide-outline">
            {completed.map(({ id, objective, subject, type, completedAt }) => (
              <li key={id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                <div className="min-w-0">
                  <p className="text-title-md break-words">{objective}</p>
                  <p className="text-body-sm text-muted">{subject} · {type === "reassessment" ? "Reassessment" : "Baseline"}
                    {completedAt && <> · <time dateTime={completedAt}>{completedAt.slice(0, 10)}</time></>}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Link aria-label={`Open independent review for ${objective}`} href={`/assessments/${encodeURIComponent(id)}/review`} prefetch={false} className="ui-button gap-2">
                    <ClipboardCheck size={15} className="text-accent" aria-hidden="true" /> Independent review
                  </Link>
                  <Link aria-label={`View report for ${objective}`} href={`/assessments/${encodeURIComponent(id)}/results`} prefetch={false} className="ui-button gap-2">
                    <FileBarChart size={15} className="text-accent" aria-hidden="true" /> View report
                  </Link>
                </div>
              </li>
            ))}
          </ul>
        </section>}
      </div>
    </main>
  );
}
