"use client";

import { CircleAlert, Sparkles } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { getAssessmentReport } from "@/lib/assessment/tracking";
import { reportSchema, type CoachingReportData } from "../coaching-report-schema";
import { measuredLevel } from "../dashboard/competency-view";
import { RequestError, requestJson } from "../request-json";
import { useReassessmentStart } from "../ui/use-reassessment-start";
import PrescriptionCard from "./prescription-card";

type Profile = ReturnType<typeof getAssessmentReport>;
type Snapshot = { profile: Profile; report: CoachingReportData | "stale" | null };

async function readReport(url: string, signal: AbortSignal): Promise<Snapshot["report"]> {
  try {
    const { prescription } = await requestJson<{ prescription: unknown }>(url, "Could not load the saved prescriptions.", {
      cache: "no-store", signal,
    });
    const parsed = reportSchema.safeParse(prescription);
    if (parsed.success) return parsed.data;
    if (prescription && typeof prescription === "object" && "stale" in prescription && prescription.stale === true) return "stale";
    throw new Error("Could not read the saved prescriptions.");
  } catch (error) {
    if (error instanceof RequestError && error.status === 404) return null;
    throw error;
  }
}

export default function PrescriptionWorkspace({ assessmentId }: { assessmentId: string }) {
  const api = `/api/assessments/${encodeURIComponent(assessmentId)}`;
  const url = `${api}/prescriptions`;
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [loading, setLoading] = useState(true);
  const [reload, setReload] = useState(0);
  const [loadError, setLoadError] = useState("");
  const [generationError, setGenerationError] = useState("");
  const [generating, setGenerating] = useState(false);
  const generatingRef = useRef(false);
  const reassessment = useReassessmentStart(`${api}/reassessment`);
  const [requestedFrom, setRequestedFrom] = useState<{ competencyId?: string }>();
  const [selected, setSelected] = useState<string[]>([]);

  useEffect(() => {
    const controller = new AbortController();
    const options = { cache: "no-store" as const, signal: controller.signal };
    void Promise.all([
      requestJson<Profile>(`${api}/profile`, "Could not load the competency profile.", options),
      readReport(url, controller.signal),
    ]).then(([profile, report]) => {
      if (!controller.signal.aborted) setSnapshot({ profile, report });
    }).catch((cause: unknown) => {
      if (!controller.signal.aborted) setLoadError(cause instanceof Error ? cause.message : "Could not load prescriptions.");
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [api, url, reload]);

  function refresh() {
    setLoading(true);
    setLoadError("");
    setReload((value) => value + 1);
  }

  async function generate() {
    if (generatingRef.current || !snapshot || reassessment.pending) return;
    generatingRef.current = true;
    setGenerating(true);
    setGenerationError("");
    try {
      const { prescription } = await requestJson<{ prescription: unknown }>(url, "Could not generate prescriptions.", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ regenerate: snapshot.report !== null }),
      });
      if (!reportSchema.safeParse(prescription).success) throw new Error("Could not read the generated prescriptions.");
      setSelected([]);
      refresh();
    } catch (cause) {
      setGenerationError(cause instanceof Error ? cause.message : "Could not generate prescriptions.");
      if (cause instanceof RequestError && cause.status === 409) refresh();
    } finally {
      generatingRef.current = false;
      setGenerating(false);
    }
  }

  async function startReassessment(competencyIds: string[], competencyId?: string) {
    if (!competencyIds.length || reassessment.pending || generatingRef.current) return;
    setRequestedFrom({ competencyId });
    const failure = await reassessment.start(competencyIds);
    if (failure instanceof RequestError && failure.status === 409) refresh();
  }

  if (loading) return <p className="ui-panel text-body-md text-muted" role="status">Loading saved prescriptions…</p>;
  if (loadError || !snapshot) return <section className="ui-panel space-y-3">
    <p role="alert" className="text-body-md text-error">{loadError || "Prescriptions are unavailable."}</p>
    <button type="button" className="ui-button" onClick={refresh}>Retry loading prescriptions</button>
  </section>;

  const { profile, report } = snapshot;
  const stale = report === "stale" || report?.stale === true;
  const saved = report !== "stale" ? report : null;
  const current = stale ? null : saved;
  const competencies = new Map(profile.competencies.map((item) => [item.competencyId, item]));
  const weaknesses = [...(current?.weaknesses ?? [])].sort((a, b) => a.rank - b.rank);
  const eligible = profile.type === "baseline" ? weaknesses.filter(({ competencyId }) => competencies.has(competencyId)) : [];
  const selection = eligible.filter(({ competencyId }) => selected.includes(competencyId)).map(({ competencyId }) => competencyId);
  const reviewed = profile.competencies.filter((item) => item.reviewStatus === "reviewed").length;
  const evaluation = reviewed === 0 ? "Provisional evaluation" : reviewed === profile.competencies.length ? "Human-reviewed evaluation" : "Mixed review status";
  const busy = generating || reassessment.pending;
  const startError = reassessment.error?.message;
  const generateLabel = report === null ? "Generate prescriptions" : "Regenerate prescriptions";
  const generateAction = (featured: boolean) => (
    <button type="button" className={`ui-button gap-2 ${featured ? "ui-button-primary" : ""}`} disabled={busy} onClick={generate}>
      <Sparkles size={16} aria-hidden="true" /> {generating ? "Generating prescriptions…" : generationError ? "Retry generation" : generateLabel}
    </button>
  );

  return <div className="space-y-4">
    {generationError && <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-outline bg-error-surface px-4 py-3">
      <p role="alert" className="flex items-start gap-2 text-body-md text-error-surface-ink">
        <CircleAlert size={16} className="mt-0.5 shrink-0" aria-hidden="true" /> {generationError}
      </p>
      {current && generateAction(false)}
    </div>}
    {generating && <p role="status" className="text-body-md text-muted">Generating prescriptions from the selected diagnostic evidence…</p>}
    {!current ? (
      <section className="flex flex-wrap items-start justify-between gap-4 rounded-lg border border-outline bg-panel p-4 sm:p-6">
        <div className="max-w-xl space-y-1">
          <h2 className="text-lg font-semibold leading-6">{stale ? "Prescriptions are out of date" : "No prescriptions yet"}</h2>
          <p className="text-body-md text-muted">{stale
            ? "A newer coaching policy or updated assessment evidence is available. Regenerate before using the recommendations or starting a targeted reassessment."
            : "Generate prioritized practice activities from the evidence in this completed assessment."}</p>
          <p className="pt-1 text-body-sm text-muted">{evaluation}</p>
        </div>
        {generateAction(true)}
      </section>
    ) : <>
      {weaknesses.length > 0 ? <>
        {weaknesses.map((weakness) => {
          const competency = competencies.get(weakness.competencyId);
          const limitingFactor = current.limitingFactor?.competencyId === weakness.competencyId ? current.limitingFactor : undefined;
          const singleScope = requestedFrom?.competencyId === weakness.competencyId;
          return <PrescriptionCard key={weakness.competencyId} weakness={weakness} competency={competency}
            limitingFactor={limitingFactor} activities={current.activities.filter(({ competencyId }) => competencyId === weakness.competencyId)}
            busy={busy} starting={singleScope && reassessment.pending} reassessmentError={singleScope ? startError : undefined}
            onReassess={profile.type === "baseline" && competency ? () => void startReassessment([weakness.competencyId], weakness.competencyId) : undefined} />;
        })}
        {profile.type === "reassessment" && <p className="text-body-sm text-muted">To start another targeted reassessment, open the original baseline
          {profile.originalAssessmentId && <> in its <Link className="text-accent hover:underline"
            href={`/training-prescriptions?assessment=${encodeURIComponent(profile.originalAssessmentId)}`}>prescription workspace</Link></>}.</p>}
      </> : <NoWeaknesses profile={profile} diagnosis={current.diagnosis} />}
      {eligible.length > 1 && <details className="ui-panel">
        <summary className="w-fit cursor-pointer text-label-lg text-accent hover:underline">Reassess multiple weaknesses</summary>
        <form className="mt-3 space-y-2" onSubmit={(event) => { event.preventDefault(); void startReassessment(selection); }}>
          <fieldset className="space-y-1 text-body-md" disabled={busy}>
            <legend className="mb-1 text-label-md text-muted">Select weaknesses to reassess</legend>
            {eligible.map(({ competencyId }) => <label key={competencyId} className="flex w-fit items-center gap-2">
              <input type="checkbox" checked={selection.includes(competencyId)} onChange={(event) => {
                const checked = event.target.checked;
                setSelected((items) => checked ? [...items, competencyId] : items.filter((id) => id !== competencyId));
              }} />
              {competencies.get(competencyId)?.name}
            </label>)}
          </fieldset>
          <button type="submit" className="ui-button" disabled={busy || selection.length === 0}>
            {reassessment.pending && requestedFrom && !requestedFrom.competencyId ? "Starting reassessment…" : "Reassess selected weaknesses"}
          </button>
          {startError && requestedFrom && !requestedFrom.competencyId && <p role="alert" className="text-body-sm text-error">{startError}</p>}
        </form>
      </details>}
      {(current.strengths.length > 0 || current.limitations.length > 0) && <details className="ui-panel">
        <summary className="w-fit cursor-pointer text-label-lg text-accent hover:underline">Strengths and evidence limitations</summary>
        <div className="mt-3 space-y-3 text-body-md">
          {current.strengths.length > 0 && <ul className="space-y-2">
            {current.strengths.map(({ competencyId, competencyName, description }) => {
              const item = competencies.get(competencyId);
              const level = item ? measuredLevel(item) : null;
              return <li key={competencyId}>
                <p><span className="font-medium">{item?.name ?? competencyName ?? "Competency"}</span> · {description}</p>
                {level !== null && item && <p className="text-body-sm text-muted">Measured {level} / Target {item.targetLevel}
                  {item.targetGap != null && item.targetGap > 0 && ` · Still ${item.targetGap} ${item.targetGap === 1 ? "level" : "levels"} short`}</p>}
              </li>;
            })}
          </ul>}
          {current.limitations.length > 0 && <section aria-label="Evidence limitations" className="space-y-1">
            <h3 className="text-title-md">Evidence limitations</h3>
            <ul className="list-disc space-y-1 pl-5 text-muted">
              {current.limitations.map((limitation, index) => <li key={`${index}-${limitation}`}>{limitation}</li>)}
            </ul>
          </section>}
        </div>
      </details>}
      <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-outline pt-3">
        <p className="text-body-sm text-muted">{evaluation}
          {(current.provider || current.model) && <span className="font-mono text-mono-sm"> · {[current.provider, current.model].filter(Boolean).join(" · ")}</span>}
        </p>
        {!generationError && generateAction(false)}
      </footer>
    </>}
  </div>;
}

function NoWeaknesses({ profile, diagnosis }: { profile: Profile; diagnosis: CoachingReportData["diagnosis"] }) {
  const insufficient = diagnosis === "insufficient_evidence";
  const targetsMet = profile.competencies.length > 0 && profile.competencies.every((item) => item.targetGap === 0);
  return (
    <section className="ui-panel space-y-1">
      <h2 className="text-lg font-semibold leading-6">{insufficient ? "Insufficient evidence for prescriptions" : "No demonstrated weaknesses"}</h2>
      <p className="text-body-md text-muted">{insufficient
        ? "The available evidence does not support specific practice recommendations. Open the diagnostic report to see what was measured."
        : targetsMet ? "The measured levels meet the targets for this assessment."
        : "The coaching report found no evidence-supported weaknesses. Check the diagnostic report for unassessed competencies or targets that have yet to be demonstrated."}</p>
    </section>
  );
}
