import Form from "next/form";
import { headers } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ClipboardList, RotateCcw } from "lucide-react";
import { getPerformanceHistory } from "@/lib/assessment/tracking";
import { EmptyState } from "../ui/page-elements";
import Trajectory from "./trajectory";

type History = ReturnType<typeof getPerformanceHistory>;
type Run = History["history"][number];
type Comparison = NonNullable<History["comparison"]>;
type Change = NonNullable<Comparison["changes"]>[number];
const dateFormat = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "Africa/Nairobi" });
const dateOf = (run: Run) => run.completedAt ?? run.startedAt;
const dateText = (date: string) => dateFormat.format(new Date(date));
const linkStyle = "text-label-md text-accent hover:underline";
const assessmentsUrl = (id: string) => `/assessments/${encodeURIComponent(id)}`;
const outcomeStyles = {
  Improved: "text-success", Unchanged: "text-foreground", Regressed: "text-error", "Insufficient evidence": "text-muted",
} as const;

export default function PerformanceHistory({ searchParams }: PageProps<"/assessments">) {
  return (
    <main className="min-w-0">
      <div className="mx-auto flex max-w-[1088px] flex-col gap-6 py-8">
        <Suspense fallback={<><HistoryHeader /><p role="status" className="text-body-md text-muted">Loading assessment history…</p></>}>
          <HistoryContent searchParams={searchParams} />
        </Suspense>
      </div>
    </main>
  );
}

async function HistoryContent({ searchParams }: Pick<PageProps<"/assessments">, "searchParams">) {
  const host = (await headers()).get("host") ?? "";
  if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host)) notFound();
  const { assessment } = await searchParams;
  const requested = typeof assessment === "string" ? assessment : assessment?.[0];
  let data: History;
  try {
    data = getPerformanceHistory(requested);
  } catch {
    return <>
      <HistoryHeader />
      <section className="ui-panel space-y-3">
        <p role="alert" className="text-body-md text-error">Could not load assessment history.</p>
        <form action="/assessments">
          {requested && <input type="hidden" name="assessment" value={requested} />}
          <button className="ui-button" type="submit">Retry loading history</button>
        </form>
      </section>
    </>;
  }
  const { history, selected, comparison } = data;
  const available = history.filter((run) => run.status === "completed" &&
    (run.canCompare || (run.type === "baseline" && run.evaluation !== "unavailable")));
  const choice = selected && available.some(({ id }) => id === selected.id) ? selected.id : undefined;

  return <>
    <HistoryHeader selected={selected} comparison={comparison} />
    {!history.length ? <EmptyState title="No assessments yet">
      <p>Complete a baseline assessment to record your first competency measurements.</p>
      <Link href="/assessment" className="ui-button ui-button-primary">Start assessment</Link>
    </EmptyState> : <>
      {(available.length > 1 || (available.length > 0 && !choice)) &&
        <ComparisonSelector runs={available} selected={choice} />}
      {comparison ? <>
        <div className="grid grid-cols-1 gap-6 min-[1000px]:grid-cols-12">
          <div className="min-w-0 min-[1000px]:col-span-7">
            <Trajectory key={comparison.baseline.id} attempts={comparison.attempts} competencies={comparison.competencies} />
          </div>
          <div className="min-w-0 min-[1000px]:col-span-5">
            <ChangePanel comparison={comparison} hasLinkedRuns={available.some(({ baselineId }) => baselineId === comparison.baseline.id)} />
          </div>
        </div>
        {comparison.changes && <ComparisonSummary comparison={comparison} />}
      </> : selected?.status === "in_progress" ? <EmptyState title="Assessment in progress">
        <p>Resume this assessment to add its measurements to history.</p>
        <Link href={assessmentsUrl(selected.id)} className="ui-button ui-button-primary">Resume assessment</Link>
      </EmptyState> : !requested && !selected ? <EmptyState title="No completed assessments">
        <p>Resume an assessment below to record your first competency measurements.</p>
      </EmptyState> : <EmptyState title="Comparison unavailable">
        <p>{selected ? "This run has no compatible baseline or available competency profile." : "The selected assessment could not be found."}</p>
      </EmptyState>}
      <HistoryTable runs={history} selectedId={selected?.id} />
    </>}
  </>;
}

function HistoryHeader({ selected, comparison }: { selected?: Run; comparison?: History["comparison"] }) {
  return (
    <header className={`grid items-start gap-4 border-b border-outline pb-6 ${comparison ? "min-[1000px]:grid-cols-[minmax(0,1fr)_auto]" : ""}`}>
      <div className="min-w-0 space-y-1">
        <h1 className="text-headline-lg">Performance History</h1>
        <p className="text-body-md text-muted">Track competency measurements across linked assessments and review grading agreement.</p>
        {selected && <>
          <p className="pt-1 text-body-md"><span className="text-muted">{selected.subject}</span> · {selected.objective}</p>
          <p className="text-body-sm text-muted">{selected.scope} · <time dateTime={dateOf(selected)}>{dateText(dateOf(selected))}</time>
            <span className="font-mono text-mono-sm"> · Package {selected.version}</span>
          </p>
        </>}
      </div>
      {comparison && <AgreementPanel agreement={comparison.agreement} />}
    </header>
  );
}

function AgreementPanel({ agreement }: { agreement: Comparison["agreement"] }) {
  const groups = [
    { label: "Answer grades", ...agreement.answers, models: agreement.answerModels },
    { label: "Competency levels", ...agreement.competencies, models: agreement.competencyModels },
  ];
  return (
    <section aria-labelledby="grading-agreement" className="w-full rounded-lg border border-outline bg-panel px-4 py-2 min-[1000px]:w-80 xl:w-[25rem]">
      <h2 id="grading-agreement" className="text-label-md">AI–human agreement · Selected run</h2>
      <dl className="mt-1 grid grid-cols-2 gap-3">
        {groups.map(({ label, exact, paired }, index) => <div key={label} className={index ? "border-l border-outline pl-3" : ""}>
          <dt className="text-body-sm text-muted">{label}</dt>
          <dd className={paired ? "font-mono text-mono-sm text-success" : "text-body-sm text-muted"}>
            {paired ? `${Math.round(100 * exact / paired)}% exact · ${exact}/${paired} matched` : "No paired grades"}
          </dd>
        </div>)}
      </dl>
      <p className="mt-1 text-body-sm text-muted">Agreement measures matching grades. Accuracy requires independent validation.</p>
      {groups.some(({ models }) => models.length > 0) && <details className="mt-1 text-body-sm">
        <summary className={`w-fit cursor-pointer ${linkStyle}`}>Historical AI models</summary>
        <ul className="space-y-1 pt-1 text-muted">
          {groups.filter(({ models }) => models.length).map(({ label, models }) =>
            <li key={label}>{label} · <span className="font-mono">{models.join(", ")}</span></li>)}
        </ul>
      </details>}
    </section>
  );
}

function ComparisonSelector({ runs, selected }: { runs: Run[]; selected?: string }) {
  const groups = runs.filter(({ type }) => type === "baseline");
  return (
    <Form action="/assessments" className="-mt-2 flex flex-wrap items-end gap-2">
      <label className="grid min-w-0 max-w-full gap-1 text-label-md text-muted">Assessment comparison
        <select name="assessment" key={selected ?? "unavailable"} defaultValue={selected ?? ""} required className="max-w-full text-body-md sm:w-[29rem]">
          {!selected && <option value="" disabled>Choose a completed assessment</option>}
          {groups.map((baseline) => <optgroup key={baseline.id}
            label={`${baseline.objective} · ${baseline.subject} v${baseline.version} · ${dateText(dateOf(baseline))}`}>
            <option value={baseline.id}>{baseline.objective} · Baseline · {dateText(dateOf(baseline))}</option>
            {runs.filter(({ baselineId }) => baselineId === baseline.id).reverse().map((run, index) => (
              <option key={run.id} value={run.id}>Run {index + 1} · {run.scope} · {dateText(dateOf(run))}</option>
            ))}
          </optgroup>)}
        </select>
      </label>
      <button className="ui-button" type="submit">Open comparison</button>
    </Form>
  );
}

function ComparisonSummary({ comparison }: { comparison: Comparison }) {
  const { attempts, target, changes, outsideScope } = comparison;
  const counts = { Improved: 0, Unchanged: 0, Regressed: 0, "Insufficient evidence": 0 };
  for (const { outcome } of changes ?? []) counts[outcome]++;
  const outside = outsideScope.length;
  return (
    <section aria-label="Comparison summary" className="rounded-lg border border-outline bg-panel">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-outline px-4 py-2">
        <p className="text-body-sm">
          <span className="font-medium">Baseline · {dateText(attempts[0].date)} → {target.label} · {dateText(target.date)}</span>
          <span className="ml-2 text-muted">· {target.scope}</span>
        </p>
        <p className="text-body-sm text-muted">Results describe measured change. Training impact requires separate evidence.</p>
      </div>
      <dl className={`grid grid-cols-2 gap-2 px-4 py-3 min-[600px]:gap-4 ${outside ? "min-[880px]:grid-cols-5" : "min-[750px]:grid-cols-4"}`}>
        {(Object.keys(counts) as (keyof typeof counts)[]).map((label) => <div key={label}>
          <dt className="text-label-md text-muted">{label}</dt><dd className={`font-mono text-mono-md ${outcomeStyles[label]}`}>{counts[label]}</dd>
        </div>)}
        {outside > 0 && <div><dt className="text-label-md text-muted">Outside scope</dt><dd className="font-mono text-mono-md text-muted">{outside}</dd></div>}
      </dl>
    </section>
  );
}

function ChangePanel({ comparison, hasLinkedRuns }: { comparison: Comparison; hasLinkedRuns: boolean }) {
  const { changes, outsideScope, target } = comparison;
  const list = changes ?? [];
  const shown = list.slice(0, 4);
  const remaining = list.slice(shown.length);
  return (
    <section aria-labelledby="changes" className="flex h-full min-w-0 flex-col gap-4 rounded-lg border border-outline bg-panel p-4 sm:p-6">
      <div>
        <h2 id="changes" className="text-lg font-semibold leading-6">Competency change</h2>
        <p className="mt-1 text-body-sm text-muted">{changes ? `Baseline vs. ${target.label} · Signed level change`
          : hasLinkedRuns ? "Select a linked reassessment to compare levels." : "A completed reassessment is needed to compare levels."}</p>
      </div>
      {changes && <>
        {list.some(({ delta }) => delta !== null) && <div aria-hidden="true" className="grid grid-cols-3 pr-[5.75rem] font-mono text-mono-sm text-muted">
          <span>−5</span><span className="text-center">0</span><span className="text-right">+5</span>
        </div>}
        <ul className="space-y-3">{shown.map((change) => <ChangeRow key={change.competencyId} change={change} />)}</ul>
        {remaining.length > 0 && <details className="border-t border-outline pt-2">
          <summary className={`w-fit cursor-pointer ${linkStyle}`}>{remaining.length} more {remaining.length === 1 ? "competency" : "competencies"}</summary>
          <ul className="mt-3 space-y-3">{remaining.map((change) => <ChangeRow key={change.competencyId} change={change} />)}</ul>
        </details>}
        {outsideScope.length > 0 && <details className="border-t border-outline pt-2">
          <summary className={`w-fit cursor-pointer ${linkStyle}`}>{outsideScope.length} outside this run’s scope</summary>
          <ul className="mt-2 space-y-1 text-body-sm text-muted">
            {outsideScope.map(({ competencyId, name }) => <li key={competencyId}>{name}</li>)}
          </ul>
        </details>}
      </>}
    </section>
  );
}

function ChangeRow({ change }: { change: Change }) {
  const { name, baseline, reassessment, delta, outcome } = change;
  return <li className="space-y-1">
    <div className="flex flex-wrap justify-between gap-x-2 text-body-sm">
      <span>{name}</span>
      <span className={`font-mono text-mono-sm tabular-nums ${outcomeStyles[outcome]}`}>
        {baseline.level ?? "—"} → {reassessment.level ?? "—"}
        {delta !== null && ` (${delta > 0 ? "+" : ""}${delta})`}
      </span>
    </div>
    <div className="flex items-center gap-2">
      {delta !== null && <div aria-hidden="true" className="relative h-2 min-w-8 flex-1 rounded-sm border border-outline bg-sidebar">
        <div className="absolute -inset-y-px left-1/2 w-px bg-control-outline" />
        {delta === 0 ? <div className="absolute -inset-y-px left-1/2 w-1 -translate-x-1/2 rounded bg-muted" />
          : <div className={`absolute inset-y-0 rounded-sm ${delta > 0 ? "left-1/2 bg-success" : "right-1/2 bg-error"}`}
            style={{ width: `${Math.abs(delta) * 10}%` }} />}
      </div>}
      <span className={`shrink-0 text-body-sm ${delta === null ? "" : "w-[5.25rem] text-right"} ${outcomeStyles[outcome]}`}>{outcome}</span>
    </div>
  </li>;
}

function HistoryTable({ runs, selectedId }: { runs: Run[]; selectedId?: string }) {
  return (
    <section aria-labelledby="history-runs" className="space-y-2">
      <h2 id="history-runs" className="text-lg font-semibold leading-6">Assessment runs</h2>
      <div tabIndex={0} role="region" aria-label="Assessment runs table" className="overflow-x-auto rounded-lg border border-outline bg-panel focus-visible:outline-offset-[-3px]">
        <table className="w-full min-w-[610px] text-left text-body-md">
          <thead className="border-b border-outline bg-elevated text-label-md text-muted">
            <tr>{["Date", "Subject and objective", "Run type", "Status", "Actions"].map((heading) =>
              <th key={heading} scope="col" className="px-3 py-2 font-medium lg:px-4">{heading}</th>)}</tr>
          </thead>
          <tbody className="divide-y divide-outline">
            {runs.map((run) => <tr key={run.id} id={`run-${run.id}`} className={run.id === selectedId ? "bg-elevated/55" : "hover:bg-elevated/55"}>
              <td className="px-3 py-3 align-top font-mono text-mono-sm whitespace-nowrap lg:px-4"><time dateTime={dateOf(run)}>{dateText(dateOf(run))}</time></td>
              <th scope="row" className="px-3 py-3 align-top font-normal lg:px-4">
                <span className="text-body-sm text-muted">{run.subject}</span>
                <span className="block wrap-break-word">{run.objective}</span>
                <details className="mt-1 text-body-sm text-muted">
                  <summary className="w-fit cursor-pointer hover:text-foreground">Run details</summary>
                  <p className="font-mono">Package {run.version}</p>
                  {run.baselineId && <Link className={linkStyle} href={`${assessmentsUrl(run.baselineId)}/results`}>Original baseline</Link>}
                </details>
              </th>
              <td className="min-w-24 px-3 py-3 align-top text-body-sm lg:px-4">{run.scope}</td>
              <td className="px-3 py-3 align-top text-body-sm lg:px-4"><EvaluationBadge run={run} /></td>
              <td className="px-3 py-3 align-top lg:px-4">
                {run.status === "in_progress" ? <Link href={assessmentsUrl(run.id)} className={`inline-flex items-center gap-1 ${linkStyle}`}>
                  <RotateCcw size={13} aria-hidden="true" /> Resume assessment
                </Link> : <div className="flex flex-wrap gap-x-3 gap-y-1">
                  <Link href={`${assessmentsUrl(run.id)}/results`} className={`inline-flex items-center gap-1 ${linkStyle}`}>
                    <ClipboardList size={13} aria-hidden="true" /> Diagnostic report
                  </Link>
                  <Link href={`/training-prescriptions?assessment=${encodeURIComponent(run.id)}`} className={linkStyle}>Prescriptions</Link>
                  {run.canCompare && <Link href={`/assessments?assessment=${encodeURIComponent(run.id)}`} aria-current={run.id === selectedId ? "true" : undefined}
                    className={linkStyle}>{run.id === selectedId ? "Selected comparison" : "Open comparison"}</Link>}
                </div>}
              </td>
            </tr>)}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function EvaluationBadge({ run }: { run: Run }) {
  if (run.status === "in_progress") return <span className="text-warning">In progress</span>;
  const labels = { reviewed: "Human-reviewed", mixed: "Mixed review", review_stale: "Provisional · stale review", provisional: "Provisional", unavailable: "Profile unavailable" };
  const tone = run.evaluation === "reviewed" ? "bg-success-surface text-success-surface-ink"
    : run.evaluation === "provisional" || run.evaluation === "review_stale" ? "bg-warning-surface text-warning-surface-ink" : "bg-elevated text-muted";
  return <>
    <span className="mb-1 block text-muted">Completed</span>
    {run.evaluation && <span className={`inline-block rounded-full border border-outline px-2 py-0.5 text-label-md ${tone}`}>{labels[run.evaluation]}</span>}
  </>;
}
