"use client";

import { ArrowRight, CircleAlert, ClipboardCheck, Clock3, Play, RotateCcw } from "lucide-react";
import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import type { getDashboardContexts } from "@/lib/assessment/dashboard";
import type { getCompetencyProfile } from "@/lib/assessment/profile";
import { reportSchema, type CoachingReportData } from "../coaching-report-schema";
import { RequestError, requestJson } from "../request-json";
import CompetencyRadar, { RadarHeading, RadarPlaceholder } from "./competency-radar";
import { measuredLevel, reviewLabel, type Competency } from "./competency-view";

type Contexts = ReturnType<typeof getDashboardContexts>;
type Completed = Contexts["completed"][number];
type InProgress = NonNullable<Contexts["inProgress"]>;
type Profile = ReturnType<typeof getCompetencyProfile>;
type Coaching = "loading" | "missing" | "unavailable" | CoachingReportData;

const panel = "min-w-0 rounded-lg border border-outline bg-panel p-6";
const primary = "ui-button gap-2 rounded-[6px] border-0 bg-accent px-4 py-2 text-label-lg text-accent-ink hover:bg-accent/90";
const secondary = "ui-button gap-2 rounded-[6px] bg-elevated px-4 py-2 text-label-lg hover:bg-raised";
const dateFormat = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "Africa/Nairobi" });

function SummaryPanel({ title, children, className = "", detail }: {
  title: string; children: ReactNode; className?: string; detail?: ReactNode;
}) {
  return <section className={`${panel} flex flex-col gap-3 ${className}`}>
    <header className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-title-md">{title}</h2>
      {detail}
    </header>
    {children}
  </section>;
}

function Badge({ tone, children }: { tone: "success" | "warning" | "error" | "muted"; children: ReactNode }) {
  const style = {
    success: "bg-success-surface text-success-surface-ink",
    warning: "bg-warning-surface text-warning-surface-ink",
    error: "bg-error-surface text-error-surface-ink",
    muted: "bg-elevated text-muted",
  }[tone];
  return <span className={`inline-flex items-center gap-1 rounded-full border border-outline px-2 py-1 text-label-md ${style}`}>
    {children}
  </span>;
}

function RunMetadata({ context }: { context: Completed | InProgress }) {
  return <div className="flex min-w-0 flex-col gap-1">
    <div className="flex flex-wrap items-center gap-2">
      <h1 className="break-words text-headline-lg">{context.subject}</h1>
      <span className="rounded-[6px] border border-outline bg-panel px-2 py-1 font-mono text-mono-sm text-muted">v{context.version}</span>
    </div>
    <p className="text-body-md text-muted">Objective: {context.objective}</p>
  </div>;
}

function ResumeLink({ run, className = primary }: { run: InProgress; className?: string }) {
  return <Link href={`/assessments/${encodeURIComponent(run.id)}`} className={className}>
    <Play size={16} aria-hidden="true" /> Resume assessment
  </Link>;
}

function AnswerCount({ run }: { run: InProgress }) {
  return <span className="font-mono text-mono-sm">{run.answered} {run.answered === 1 ? "response" : "responses"} submitted</span>;
}

function PendingRun({ run }: { run: InProgress }) {
  return <section aria-label="Unfinished assessment" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-outline bg-panel px-4 py-3">
    <div className="space-y-1">
      <p className="text-label-lg">{run.subject} <span className="font-mono text-mono-sm text-muted">v{run.version}</span> · {run.objective}</p>
      <div className="flex flex-wrap items-center gap-2 text-muted">
        <Badge tone="warning"><Clock3 size={13} aria-hidden="true" /> In progress</Badge>
        <AnswerCount run={run} />
      </div>
    </div>
    <ResumeLink run={run} className={secondary} />
  </section>;
}

export default function Dashboard() {
  const [contexts, setContexts] = useState<Contexts>();
  const [selectedId, setSelectedId] = useState<string>();
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    void requestJson<Contexts>("/api/dashboard", "Could not load the dashboard.", { signal: controller.signal })
      .then((data) => { if (!controller.signal.aborted) setContexts(data); })
      .catch(() => { if (!controller.signal.aborted) setError("Could not load assessment history."); });
    return () => controller.abort();
  }, [retry]);

  const selected = contexts?.completed.find(({ id }) => id === selectedId) ?? contexts?.completed[0];
  return (
    <div className="min-w-0">
      <main className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-8 sm:px-8">
        {!contexts && (
          <>
            <h1 className="border-b border-outline pb-6 text-headline-lg">Dashboard</h1>
            <section className={panel}>
              {error ? <>
                <p role="alert" className="mb-3 text-error">{error}</p>
                <button type="button" className={secondary} onClick={() => { setError(""); setRetry(retry + 1); }}>Retry</button>
              </> : <p role="status" className="text-muted">Loading dashboard…</p>}
            </section>
          </>
        )}
        {contexts && selected && <CompletedDashboard key={selected.id} context={selected} contexts={contexts} onSelect={setSelectedId} />}
        {contexts && !selected && <EmptyDashboard run={contexts.inProgress} />}
      </main>
    </div>
  );
}

function EmptyDashboard({ run }: { run: InProgress | null }) {
  return <>
    <header className="flex flex-wrap items-start justify-between gap-4 border-b border-outline pb-6">
      {run ? <RunMetadata context={run} /> : <div className="space-y-1">
        <h1 className="text-headline-lg">Dashboard</h1>
        <p className="text-body-md text-muted">Complete your first assessment to build a diagnostic profile.</p>
      </div>}
      {run ? <div className="flex flex-wrap items-center gap-4">
        <div className="flex flex-col gap-1">
          <Badge tone="warning"><Clock3 size={13} aria-hidden="true" /> In progress</Badge>
          <AnswerCount run={run} />
        </div>
        <ResumeLink run={run} />
      </div> : <Link href="/assessment" className={primary}><Play size={16} aria-hidden="true" /> Start assessment</Link>}
    </header>
    <div className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-12">
      <section aria-labelledby="radar-heading" className={`${panel} flex flex-col gap-6 lg:col-span-7`}>
        <RadarHeading />
        <RadarPlaceholder title="No diagnostic profile yet">
          {run ? "Finish the assessment to see measured levels alongside your objective targets." : "Measured and required competency levels will appear here after your first assessment."}
        </RadarPlaceholder>
      </section>
      <div className="flex flex-col gap-4 lg:col-span-5">
        <SummaryPanel title="Where am I now?"><p className="text-body-sm text-muted">A completed assessment is needed to identify demonstrated strengths and weaknesses.</p></SummaryPanel>
        <SummaryPanel title="What is limiting me?"><p className="text-body-sm text-muted">No limiting factor has been established.</p></SummaryPanel>
        <SummaryPanel title="What should I do next?" className="flex-1">
          <p className="text-body-sm text-muted">{run ? "Resume the assessment to finish collecting evidence." : "Choose a competency package and set your learning objective."}</p>
        </SummaryPanel>
      </div>
    </div>
  </>;
}

function CompletedDashboard({ context, contexts, onSelect }: { context: Completed; contexts: Contexts; onSelect: (id: string) => void }) {
  const [profile, setProfile] = useState<Profile>();
  const [coaching, setCoaching] = useState<Coaching>("loading");
  const [profileError, setProfileError] = useState("");
  const [retry, setRetry] = useState(0);
  const assessmentUrl = `/assessments/${encodeURIComponent(context.id)}`;
  const resultUrl = `${assessmentUrl}/results`;
  const practiceUrl = `/training-prescriptions?assessment=${encodeURIComponent(context.id)}`;

  useEffect(() => {
    const controller = new AbortController();
    const options = { signal: controller.signal, cache: "no-store" as const };
    void requestJson<Profile>(`/api${assessmentUrl}/profile`, "Could not load the competency profile.", options)
      .then((data) => { if (!controller.signal.aborted) setProfile(data); })
      .catch(() => { if (!controller.signal.aborted) setProfileError("Could not load the competency profile."); });
    void requestJson<{ prescription: unknown }>(`/api${assessmentUrl}/prescriptions`, "Could not load the coaching report.", options)
      .then(({ prescription }) => { if (!controller.signal.aborted) setCoaching(reportSchema.parse(prescription)); })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setCoaching(error instanceof RequestError && error.status === 404 ? "missing" : "unavailable");
      });
    return () => controller.abort();
  }, [assessmentUrl, retry]);

  const items = profile?.competencies ?? [];
  const hasEvidence = items.some((item) => measuredLevel(item) !== null);
  const allReviewed = items.length > 0 && items.every((item) => item.reviewStatus === "reviewed");
  const sampled = (item: Competency) => item.evidence.levels.some(({ status }) => status !== "insufficient_evidence");
  const fullScopeSampled = items.length > 0 && items.every(sampled);
  const targetedScopeSampled = typeof coaching === "object" && !coaching.stale
    && items.some((item) => sampled(item) && coaching.weaknesses.some(({ competencyId }) => competencyId === item.competencyId));
  const reassessmentHref = context.type === "baseline" && (fullScopeSampled || targetedScopeSampled)
    ? fullScopeSampled ? `${resultUrl}#reassessment` : practiceUrl
    : null;

  return <>
    <header className="flex flex-wrap items-start justify-between gap-4 border-b border-outline pb-6">
      <RunMetadata context={context} />
      <div className="flex flex-wrap items-center gap-4">
        <div className="flex flex-col gap-1 sm:items-end">
          <span className="text-label-md text-muted">{context.id === contexts.completed[0]?.id ? "Latest completed assessment" : "Selected assessment"}</span>
          <div className="flex flex-wrap items-center gap-2">
            <time className="font-mono text-mono-sm" dateTime={context.completedAt ?? context.startedAt}>{dateFormat.format(new Date(context.completedAt ?? context.startedAt))}</time>
            <Badge tone={hasEvidence ? allReviewed ? "success" : "warning" : "muted"}>
              {hasEvidence ? allReviewed ? <ClipboardCheck size={13} aria-hidden="true" /> : <Clock3 size={13} aria-hidden="true" /> : null}
              {!profile ? "Completed" : !hasEvidence ? "Insufficient evidence" : allReviewed ? "Human-reviewed"
                : items.some((item) => item.reviewStatus === "reviewed") ? "Mixed review status" : "Provisional"}
            </Badge>
          </div>
        </div>
        <Link href={resultUrl} className={primary}><ClipboardCheck size={16} aria-hidden="true" /> View diagnostic report</Link>
      </div>

      {contexts.completed.length > 1 && <div className="flex w-full">
        <label className="flex min-w-0 max-w-full flex-col gap-1 text-label-md text-muted">
          Completed assessment
          <select value={context.id} onChange={(event) => onSelect(event.target.value)} className="max-w-full text-body-sm">
            {contexts.completed.map((entry) => <option key={entry.id} value={entry.id}>
              {entry.subject} v{entry.version} · {entry.objective} · {dateFormat.format(new Date(entry.completedAt ?? entry.startedAt))}
            </option>)}
          </select>
        </label>
      </div>}
    </header>

    {contexts.inProgress && <PendingRun run={contexts.inProgress} />}

    <div className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-12">
      <section aria-labelledby="radar-heading" className={`${panel} flex flex-col justify-between gap-4 lg:col-span-7`}>
        {profile ? <CompetencyRadar items={items} action={reassessmentHref && (
          <Link href={reassessmentHref} className="inline-flex items-center gap-1 text-label-md text-accent hover:underline">
            <RotateCcw size={14} aria-hidden="true" /> Reassessment options
          </Link>
        )} /> : <>
          <RadarHeading />
          {profileError ? <div role="alert" className="space-y-3 py-10">
            <p className="text-body-md text-error">{profileError}</p>
            <button className={secondary} type="button" onClick={() => { setProfileError(""); setCoaching("loading"); setRetry(retry + 1); }}>Reload profile</button>
          </div> : <p role="status" className="py-10 text-body-md text-muted">Loading competency profile…</p>}
        </>}
        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-outline pt-4">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-1 text-label-md">
            <span className="flex items-center gap-2"><span className="h-0.5 w-4 bg-accent" aria-hidden="true" /> Current measured</span>
            <span className="flex items-center gap-2 text-muted"><span className="w-4 border-t-2 border-dashed border-[#89b0c9]" aria-hidden="true" /> Required target</span>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <Link href={resultUrl} className="inline-flex items-center gap-1 text-label-md text-accent hover:underline">
              View full diagnostic report <ArrowRight size={14} aria-hidden="true" />
            </Link>
            <Link href={`/assessments?assessment=${encodeURIComponent(context.id)}`} className="text-label-md text-accent hover:underline">
              Performance history
            </Link>
          </div>
        </footer>
      </section>
      <Summary items={items} coaching={coaching} practiceUrl={practiceUrl} profileReady={!!profile} />
    </div>
  </>;
}

function Summary({ items, coaching, practiceUrl, profileReady }: { items: Competency[]; coaching: Coaching; practiceUrl: string; profileReady: boolean }) {
  const report = typeof coaching === "object" && !coaching.stale ? coaching : null;
  const byId = new Map(items.map((item) => [item.competencyId, item]));
  const findMeasured = (ids: string[]) => ids.flatMap((id) => {
    const item = byId.get(id);
    return item && measuredLevel(item) !== null ? [item] : [];
  });
  const strengths = report ? findMeasured(report.strengths.map(({ competencyId }) => competencyId))
    : items.filter((item) => {
      const level = measuredLevel(item);
      return level !== null && level >= item.targetLevel;
    });
  const ranked = [...(report?.weaknesses ?? [])].sort((a, b) => a.rank - b.rank);
  const weaknesses = report ? ranked.flatMap(({ competencyId }) => {
    const item = byId.get(competencyId);
    return item ? [item] : [];
  })
    : items.filter((item) => measuredLevel(item) === 0);
  const limiting = report?.limitingFactor;
  const limitingItem = limiting && byId.get(limiting.competencyId);
  const next = ranked.flatMap(({ competencyId, rank }) => {
    const activity = report?.activities.find((item) => item.competencyId === competencyId);
    return activity ? [{ activity, rank }] : [];
  })[0];
  const stale = typeof coaching === "object" && coaching.stale;
  const reportState = stale ? "The coaching report is out of date."
    : coaching === "loading" ? "Loading coaching report…"
    : coaching === "unavailable" ? "The coaching report could not be loaded."
    : coaching === "missing" ? "A coaching report hasn’t been generated yet." : null;

  return <div className="flex min-w-0 flex-col gap-4 lg:col-span-5">
    <SummaryPanel title="Where am I now?" detail={<span className="font-mono text-mono-sm text-muted">Measured / Required</span>}>
      {profileReady ? <>
        <SummaryRows label={report ? "Key strengths" : "Targets met"} items={strengths.slice(0, 2)}
          color="text-success" empty={report ? "No demonstrated strengths yet." : "No competency target has been met yet."} />
        <SummaryRows label={report ? "Priority practice needs" : "Demonstrated weaknesses"} items={weaknesses.slice(0, 2)}
          color="text-warning" empty={report ? "No evidence-supported practice needs listed." : "No demonstrated weaknesses listed."} />
      </> : <p className="text-body-sm text-muted">Summary available when the competency profile loads.</p>}
    </SummaryPanel>
    <SummaryPanel title="What is limiting me?" detail={limitingItem?.targetGap != null && limitingItem.targetGap > 0 && (
      <Badge tone="error"><CircleAlert size={13} aria-hidden="true" /> Gap {limitingItem.targetGap}</Badge>
    )}>
      {limiting && <>
        {limitingItem && <p className="text-body-md">{limitingItem.name}</p>}
        <p className="text-pretty text-body-sm text-muted">{limiting.explanation}</p>
      </>}
      {!limiting && <p className="text-body-sm text-muted">{reportState ?? "No primary limiting factor has been established."}</p>}
    </SummaryPanel>
    <SummaryPanel title="What should I do next?" className="flex-1">
      {next ? <div className="space-y-1">
        <p className="text-body-md">{next.activity.title}</p>
        <p className="text-pretty text-body-sm text-muted">{next.activity.successSignal}</p>
      </div> : <p className="text-body-sm text-muted">
        {stale ? "Open Training Prescriptions to regenerate the report with current evidence."
          : coaching === "missing" ? "Generate a coaching report from your assessment results."
          : coaching === "loading" ? "Checking for saved prescriptions…"
          : coaching === "unavailable" ? "Open Training Prescriptions to retry."
          : "No training activity has been prescribed for this assessment."}
      </p>}
      <footer className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-outline pt-2">
        {next && <span className="font-mono text-mono-sm text-muted">Priority {next.rank}</span>}
        <Link href={practiceUrl} className={`${secondary} ml-auto`}>
          {next ? "Open prescription" : stale ? "Review coaching report" : "Training prescriptions"} <ArrowRight size={16} aria-hidden="true" />
        </Link>
      </footer>
    </SummaryPanel>
  </div>;
}

function SummaryRows({ label, items, color, empty }: { label: string; items: Competency[]; color: string; empty: string }) {
  return <div className="space-y-1">
    <h3 className="font-sans text-label-md text-muted">{label}</h3>
    {items.length ? <ul className="divide-y divide-outline">
      {items.map((item) => {
        const ReviewIcon = item.reviewStatus === "reviewed" ? ClipboardCheck : Clock3;
        return <li key={item.competencyId} className="flex items-center justify-between gap-2 py-1">
          <span className="text-body-md">{item.name}</span>
          <span className={`flex shrink-0 items-center gap-2 font-mono text-mono-sm tabular-nums ${color}`}>
            <span title={reviewLabel(item)} className="text-muted">
              <ReviewIcon size={13} aria-hidden="true" /><span className="sr-only">{reviewLabel(item)}</span>
            </span>
            {measuredLevel(item) ?? "—"} / {item.targetLevel}
          </span>
        </li>;
      })}
    </ul> : <p className="text-body-sm text-muted">{empty}</p>}
  </div>;
}
