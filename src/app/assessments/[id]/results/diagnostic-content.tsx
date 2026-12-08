"use client";

import { ArrowRight, CheckCircle2, ChevronDown, CircleAlert, Clock3 } from "lucide-react";
import Link from "next/link";
import { Fragment, useEffect, useId, useState } from "react";
import type { getAssessmentReport } from "@/lib/assessment/tracking";
import { reportSchema, type CoachingReportData } from "../../../coaching-report-schema";
import { measuredLevel, type Competency } from "../../../dashboard/competency-view";
import { RequestError, requestJson } from "../../../request-json";

type Profile = ReturnType<typeof getAssessmentReport>;
const levels = ["No demonstrated ability", "Recall", "Understanding", "Application", "Reasoning", "Transfer"];
const evidenceLabels: Record<string, string> = {
  unassessed: "Unassessed", insufficient_evidence: "Insufficient evidence",
  demonstrated_weakness: "Demonstrated weakness", measured: "Demonstrated proficiency",
  mixed: "Mixed evidence", supported: "Supported",
};
const sectionTitle = "text-lg font-semibold leading-6";
const quietLink = "text-label-md text-accent hover:underline";
const cell = "px-3 py-2 lg:px-4";
const heading = "px-3 py-2.5 font-medium lg:px-4";

function levelText(level: number | null | undefined, fallback = "Undetermined") {
  return level == null ? fallback : `Level ${level} · ${levels[level]}`;
}

export function ReviewBadge({ status }: { status: "mixed" | Competency["reviewStatus"] }) {
  const Icon = status === "reviewed" ? CheckCircle2 : status === "review_stale" ? CircleAlert : Clock3;
  const label = {
    mixed: "Mixed review status", reviewed: "Human-reviewed",
    review_stale: "Stale human review", provisional: "Provisional",
  }[status];
  const color = status === "reviewed" ? "bg-success-surface text-success-surface-ink"
    : status === "mixed" ? "bg-elevated text-foreground" : "bg-warning-surface text-warning-surface-ink";
  return <span className={`inline-flex w-fit items-center gap-1 rounded-full border border-outline px-2 py-0.5 text-label-md ${color}`}>
    <Icon size={13} aria-hidden="true" /> {label}
  </span>;
}

function gapText(gap: number | null) {
  return gap === null ? "—" : String(gap);
}

export function DiagnosticContent({ profile, url, prescriptionUrl, reviewUrl }: {
  profile: Profile; url: string; prescriptionUrl: string; reviewUrl: string;
}) {
  const [report, setReport] = useState<CoachingReportData>();
  const [state, setState] = useState<"loading" | "loaded" | "missing" | "stale" | "error">("loading");
  const [reload, setReload] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    void requestJson<{ prescription: unknown }>(url, "Could not load the saved coaching report.", {
      cache: "no-store", signal: controller.signal,
    }).then(({ prescription }) => {
      if (!controller.signal.aborted) {
        if (prescription && typeof prescription === "object" && "stale" in prescription && prescription.stale === true) {
          setReport(undefined);
          setState("stale");
          return;
        }
        setReport(reportSchema.parse(prescription));
        setState("loaded");
      }
    }).catch((cause: unknown) => {
      if (!controller.signal.aborted) setState(cause instanceof RequestError && cause.status === 404 ? "missing" : "error");
    });
    return () => controller.abort();
  }, [url, reload]);

  const byId = new Map(profile.competencies.map((item) => [item.competencyId, item]));
  const current = report && !report.stale ? report : undefined;
  const limiting = current?.limitingFactor;
  const limitingResult = limiting ? byId.get(limiting.competencyId) : undefined;
  const strengths = current ? current.strengths : profile.competencies
    .filter((item) => (measuredLevel(item) ?? -1) > 0 && item.targetGap === 0)
    .map(({ competencyId, name }) => ({ competencyId, competencyName: name, description: undefined }));
  const weaknesses = current?.weaknesses ?? [];
  const pendingMessage = state === "loading" ? "Checking for saved coaching…"
    : state === "error" ? "The saved coaching report could not be loaded."
    : state === "stale" ? "The saved coaching report is out of date."
    : state === "missing" ? "Generate a coaching report to identify a limiting factor."
    : "The current coaching report identifies no primary limiting factor.";

  return <>
    <div className="grid grid-cols-1 gap-4 min-[950px]:grid-cols-2">
      <section className="flex flex-col gap-2 rounded-md border border-outline bg-panel p-6" aria-labelledby="limiting-factor">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="limiting-factor" className="text-label-md text-muted">Primary limiting factor</h2>
          {limitingResult?.targetGap != null && <span className="inline-flex items-center gap-1 rounded-full border border-outline bg-error-surface px-2 py-1 text-label-md text-error-surface-ink">
            <CircleAlert size={14} className="text-error" aria-hidden="true" /> {limitingResult.targetGap} {limitingResult.targetGap === 1 ? "level" : "levels"} short
          </span>}
        </div>
        {limiting ? <>
          <h3 className={sectionTitle}>{limitingResult?.name ?? limiting.competencyName ?? "Competency"}</h3>
          <p className="text-body-sm text-muted">{limiting.explanation}</p>
        </> : <p className="text-body-sm text-muted" role={state === "loading" ? "status" : undefined}>{pendingMessage}</p>}
        {!current && state !== "loading" && <div className="mt-1 flex flex-wrap gap-3">
          <Link href={prescriptionUrl} className={`inline-flex items-center gap-1 ${quietLink}`}>Open training prescriptions <ArrowRight size={13} aria-hidden="true" /></Link>
          {state === "error" && <button type="button" className={quietLink} onClick={() => { setState("loading"); setReload((value) => value + 1); }}>Retry loading coaching</button>}
        </div>}
      </section>
      <section className="grid grid-cols-2 gap-4 rounded-md border border-outline bg-panel p-6" aria-label="Strengths and weaknesses">
        <div className="min-w-0 space-y-1">
          <h2 className="text-label-md text-muted">{current ? "Top strengths" : "Demonstrated strengths"}</h2>
          {strengths.length ? <ul className="space-y-1 text-body-sm">
            {strengths.slice(0, 3).map(({ competencyId, competencyName, description }) => {
              const item = byId.get(competencyId);
              const level = item ? measuredLevel(item) : null;
              return <li key={competencyId} title={description} className="flex items-baseline justify-between gap-2">
                <span>{item?.name ?? competencyName ?? "Competency"}</span>
                {level !== null && <span className="shrink-0 font-mono text-success">L{level}</span>}
              </li>;
            })}
          </ul> : <p className="text-body-sm text-muted">No strengths identified.</p>}
        </div>
        <div className="min-w-0 space-y-1 border-l border-outline pl-4">
          <h2 className="text-label-md text-muted">Ranked practice needs</h2>
          {weaknesses.length ? <ol className="space-y-1 text-body-sm">
            {weaknesses.slice(0, 3).map(({ competencyId, competencyName, rank, description }) => {
              const item = byId.get(competencyId);
              return <li key={competencyId} title={description} className="flex items-baseline justify-between gap-2">
                <span>{rank}. {item?.name ?? competencyName ?? "Competency"}</span>
                {item?.targetGap != null && <span className="shrink-0 font-mono text-warning" aria-label="Levels short">{gapText(item.targetGap)}</span>}
              </li>;
            })}
          </ol> : <p className="text-body-sm text-muted">{current ? "No practice needs were identified." : "Requires a current coaching report."}</p>}
        </div>
      </section>
    </div>
    <CompetencyTable profile={profile} reviewUrl={reviewUrl} limitingId={limiting?.competencyId} />
  </>;
}

function CompetencyTable({ profile, reviewUrl, limitingId }: { profile: Profile; reviewUrl: string; limitingId?: string }) {
  return (
    <div className="space-y-6">
      {(["language_specific", "general_programming"] as const).map((layer, index) => {
        const items = profile.competencies.filter((item) => item.layer === layer);
        if (!items.length) return null;
        const id = `competency-group-${index}`;
        return (
          <section key={layer} aria-labelledby={id} className="space-y-2">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
              <h2 id={id} className={sectionTitle}>{layer === "general_programming" ? "General Programming" : `Language-specific · ${profile.subject}`}</h2>
              <p className="font-mono text-mono-sm text-muted">Levels 0–5 · Dashed marker = required · Gap = levels short</p>
            </div>
            <div className="overflow-x-auto rounded-md border border-outline bg-panel">
              <table aria-labelledby={id} className="w-full min-w-[635px] table-fixed border-collapse text-left text-body-md">
                <colgroup>
                  <col className="w-[33%]" /><col className="w-[23%]" /><col className="w-[7%]" />
                  <col className="w-[25%]" /><col className="w-[12%]" />
                </colgroup>
                <thead className="border-b border-outline bg-elevated text-label-md text-muted">
                  <tr>
                    <th scope="col" className={heading}>Competency</th>
                    <th scope="col" className={heading}>Measured vs. Required</th>
                    <th scope="col" className={`${heading} text-right`}>Gap</th>
                    <th scope="col" className={heading}>Grading status</th>
                    <th scope="col" className={`${heading} text-right`}>Evidence</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((item) => <CompetencyRow key={item.competencyId} item={item} reviewUrl={reviewUrl} limiting={item.competencyId === limitingId} />)}
                </tbody>
              </table>
            </div>
          </section>
        );
      })}
    </div>
  );
}

function CompetencyRow({ item, reviewUrl, limiting }: { item: Competency; reviewUrl: string; limiting: boolean }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const level = measuredLevel(item);
  const mixed = item.evidence.levels.some((band) => band.status === "mixed");
  const weakLevels = item.evidence.levels.filter((band) => band.status === "demonstrated_weakness" && !(level === 0 && band.level === 1));
  const label = level === null && item.reviewStatus === "reviewed" ? "Inconclusive human result"
    : level === 0 ? evidenceLabels.demonstrated_weakness : evidenceLabels[item.evidenceStatus];
  const gapColor = item.targetGap === null ? "text-muted" : item.targetGap === 0 ? "text-success"
    : item.targetGap >= 2 ? "text-error" : "text-warning";
  return (
    <Fragment>
      <tr className="border-b border-outline last:border-b-0 hover:bg-elevated/70">
        <th scope="row" className={`${cell} font-normal wrap-break-word`}>
          <span className="inline-flex flex-wrap items-baseline gap-x-2">{item.name}
            {limiting && <span className="text-body-sm font-normal text-error">Limiting factor</span>}
          </span>
          {item.prerequisiteOnly && <span className="mt-0.5 block text-body-sm font-normal text-muted">Prerequisite</span>}
        </th>
        <td className={cell}>
          <div role="img" className="flex items-center gap-2" aria-label={`Measured: ${levelText(level)}. Required: ${levelText(item.targetLevel)}.`}>
            <div aria-hidden="true" className="relative h-2 min-w-10 flex-1 rounded-sm border border-outline bg-sidebar">
              {level === 0 && <span className="absolute inset-y-0 left-0 w-0.5 bg-error" />}
              {level !== null && level > 0 && <div className={`h-full rounded-sm ${item.targetGap === 0 ? "bg-accent" : item.targetGap && item.targetGap >= 2 ? "bg-error" : "bg-warning"}`}
                style={{ width: `${level * 20}%` }} />}
              {item.targetLevel != null && <span className="absolute -inset-y-0.5 border-l border-dashed border-foreground"
                style={{ left: `min(${item.targetLevel * 20}%, 100% - 1px)` }} />}
            </div>
            <span aria-hidden="true" title={`${levelText(level)} / ${levelText(item.targetLevel)}`} className="min-w-11 shrink-0 text-right font-mono text-mono-sm tabular-nums">{level ?? "—"} / {item.targetLevel ?? "—"}</span>
          </div>
        </td>
        <td className={`${cell} text-right font-mono text-mono-sm tabular-nums ${gapColor}`}>{gapText(item.targetGap)}</td>
        <td className={cell}>
          <ReviewBadge status={item.reviewStatus} />
          <p className="mt-0.5 text-body-sm text-muted">{label}{mixed && " · Mixed evidence"}</p>
          {weakLevels.length > 0 && <p className="text-body-sm text-muted">
            Demonstrated weakness at {weakLevels.length === 1 ? "Level" : "Levels"} {weakLevels.map((band) => band.level).join(", ")}
          </p>}
        </td>
        <td className={`${cell} text-right`}>
          <button type="button" className={`inline-flex items-center gap-1 whitespace-nowrap ${quietLink}`} aria-expanded={open}
            aria-controls={id} aria-label={`Evidence for ${item.name}`} onClick={() => setOpen(!open)}>
            Details <ChevronDown aria-hidden="true" size={14} className={open ? "rotate-180" : ""} />
          </button>
        </td>
      </tr>
      <tr id={id} hidden={!open} className="border-b border-outline bg-sidebar/50">
        <td colSpan={5} className="p-4">{open && <CompetencyEvidence item={item} reviewUrl={reviewUrl} />}</td>
      </tr>
    </Fragment>
  );
}

function CompetencyEvidence({ item, reviewUrl }: { item: Competency; reviewUrl: string }) {
  const total = item.evidence.items.length;
  const graded = item.evidence.levels.reduce((sum, band) => sum + band.count, 0);
  const bandLevels = [...new Set(item.evidence.items.map(({ testedLevel }) => testedLevel))].sort((a, b) => a - b);
  const reviewed = item.reviewStatus === "reviewed";
  return (
    <div className="space-y-3">
      <dl className="grid grid-cols-2 gap-3 text-body-sm lg:grid-cols-4">
        <div><dt className="text-muted">Calculated level</dt><dd>{levelText(item.calculatedLevel)}</dd></div>
        <div><dt className="text-muted">Independent AI evaluation</dt><dd>{item.aiReview
          ? levelText(item.aiLevel, "Inconclusive")
          : reviewed ? item.aiReviewStatus === "stale" ? "Stale comparison" : "Not run" : "Available after human review"}</dd></div>
        <div><dt className="text-muted">Human-reviewed level</dt><dd>{reviewed ? levelText(item.humanLevel, "Inconclusive")
          : item.reviewStatus === "review_stale" ? "Stale review" : "Awaiting review"}</dd></div>
        <div><dt className="text-muted">Current effective level</dt><dd>{levelText(measuredLevel(item), reviewed ? "Inconclusive" : "Undetermined")}</dd></div>
      </dl>
      <div className="space-y-1 border-t border-outline pt-3 text-body-sm">
        <p>{total} submitted · {graded} graded <span className="text-muted">· Minimum {item.evidence.rules.minimum} graded per tested level</span></p>
        {bandLevels.length > 0 && <ul className="flex flex-wrap gap-2">
          {bandLevels.map((level) => {
            const band = item.evidence.levels.find((sample) => sample.level === level);
            const responses = item.evidence.items.filter(({ testedLevel }) => testedLevel === level);
            const nonAnswers = responses.filter(({ nonAnswer }) => nonAnswer).length;
            return <li key={level} className="rounded border border-outline bg-panel px-2 py-1">
              Level {level} · {band?.count ?? 0}/{responses.length} graded · {band ? evidenceLabels[band.status] : "Awaiting grading"}
              {nonAnswers > 0 && ` · ${nonAnswers} “I don’t know”`}
            </li>;
          })}
        </ul>}
        {item.humanReview && <p><span className="text-muted">Human rationale</span> · {item.humanReview.reason}</p>}
        {item.aiReview && <>
          <p><span className="text-muted">AI rationale</span> · {item.aiReview.reason}</p>
          <p className="font-mono text-mono-sm text-muted">{item.aiReview.provider} · {item.aiReview.model}</p>
        </>}
      </div>
      <Link href={`${reviewUrl}?competency=${encodeURIComponent(item.competencyId)}`} prefetch={false} className={`inline-flex items-center gap-1 ${quietLink}`}>
        Open competency and answer review <ArrowRight size={13} aria-hidden="true" />
      </Link>
    </div>
  );
}
