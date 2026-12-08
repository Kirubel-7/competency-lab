import { ChevronDown, RotateCw } from "lucide-react";
import { useId } from "react";
import type { CoachingReportData } from "../coaching-report-schema";
import { measuredLevel, type Competency } from "../dashboard/competency-view";

type Activity = CoachingReportData["activities"][number];

export default function PrescriptionCard({ weakness, limitingFactor, competency, activities, onReassess, busy, starting, reassessmentError }: {
  weakness: CoachingReportData["weaknesses"][number];
  limitingFactor?: NonNullable<CoachingReportData["limitingFactor"]>;
  competency?: Competency;
  activities: Activity[];
  onReassess?: () => void;
  busy: boolean;
  starting: boolean;
  reassessmentError?: string;
}) {
  const titleId = useId();
  const measured = competency ? measuredLevel(competency) : null;
  const gap = competency?.targetGap ?? null;
  const name = competency?.name ?? weakness.competencyName ?? "Competency";
  const [activity, ...additional] = activities;
  const metricColor = gap === null ? "text-muted" : !gap ? "text-success" : limitingFactor ? "text-error" : "text-warning";

  return (
    <article aria-labelledby={titleId} className="flex flex-col gap-4 rounded-lg border border-outline bg-panel p-4 sm:p-6">
      <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-outline pb-4">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span className={`shrink-0 rounded border border-outline px-2 py-1 font-mono text-mono-sm ${limitingFactor
            ? "bg-accent-surface/40 text-accent" : "bg-elevated text-muted"}`}>Priority {weakness.rank}</span>
          <h2 id={titleId} className="text-lg font-semibold leading-6 wrap-break-word">{name}</h2>
          {limitingFactor && <span className="text-label-md text-error">Primary limiting factor</span>}
        </div>
        <p className={`font-mono text-mono-sm tabular-nums ${metricColor}`}>
          Measured {measured ?? "—"} / Target {competency?.targetLevel ?? "—"}
          {gap === null ? " · Gap undetermined" : gap === 0 ? " · Target met" : ` · ${gap} ${gap === 1 ? "level" : "levels"} short`}
        </p>
      </header>
      <div className="grid grid-cols-1 gap-4 min-[950px]:grid-cols-2 min-[950px]:gap-6">
        <div className="min-w-0 space-y-2">
          <div>
            <h3 className="font-sans text-label-md text-muted">{weakness.kind === "specific_difficulty" ? "Specific difficulty in mixed evidence" : "Why it matters"}</h3>
            <p className="mt-1 text-body-md text-pretty wrap-break-word">{weakness.description}</p>
            {limitingFactor && limitingFactor.explanation !== weakness.description && (
              <p className="mt-1 text-body-md text-pretty wrap-break-word">{limitingFactor.explanation}</p>
            )}
          </div>
          {activity && <ActivityName activity={activity} />}
        </div>
        {activity && <ActivityInstructions activity={activity} />}
      </div>
      {additional.length > 0 && <details className="group border-t border-outline pt-3">
        <summary className="flex w-fit cursor-pointer list-none items-center gap-1 text-label-lg text-accent hover:underline [&::-webkit-details-marker]:hidden">
          <ChevronDown size={16} aria-hidden="true" className="group-open:rotate-180" />
          {additional.length} more {additional.length === 1 ? "activity" : "activities"}
        </summary>
        <div className="mt-3 space-y-3">
          {additional.map((item, index) => (
            <div key={index} className="grid grid-cols-1 gap-3 rounded-md border border-outline bg-sidebar/55 p-3 min-[950px]:grid-cols-2 min-[950px]:gap-6">
              <ActivityName activity={item} />
              <ActivityInstructions activity={item} />
            </div>
          ))}
        </div>
      </details>}
      <footer className="space-y-2 border-t border-outline pt-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-body-sm text-muted">{weakness.diagnosis === "reviewed" ? "Based on human-reviewed evidence" : "Based on provisional evidence"}</p>
          {onReassess && <button type="button" className={`ui-button gap-2 ${limitingFactor ? "ui-button-primary" : "bg-elevated"}`}
            aria-label={`Run targeted reassessment for ${name}`}
            disabled={busy} onClick={onReassess}>
            <RotateCw size={16} aria-hidden="true" /> {starting ? "Starting reassessment…" : "Run targeted reassessment"}
          </button>}
        </div>
        {reassessmentError && <p className="text-body-sm text-error" role="alert">{reassessmentError}</p>}
      </footer>
    </article>
  );
}

function ActivityName({ activity }: { activity: Activity }) {
  return <div className="min-w-0">
    <h3 className="font-sans text-label-md text-muted">Activity</h3>
    <p className="mt-1 text-body-md wrap-break-word">{activity.title}</p>
  </div>;
}

function ActivityInstructions({ activity }: { activity: Activity }) {
  return <div className="min-w-0 space-y-2">
    {activity.brief.length > 0 && <div>
      <h3 className="font-sans text-label-md text-muted">Brief instructions</h3>
      <p className="mt-1 text-body-md text-pretty wrap-break-word">{activity.brief.join(" ")}</p>
    </div>}
    {activity.successSignal?.trim() && <div>
      <h3 className="font-sans text-label-md text-muted">Measurable success signal</h3>
      <p className="mt-1 font-mono text-mono-sm text-success wrap-break-word">{activity.successSignal}</p>
    </div>}
  </div>;
}
