"use client";

import { ClipboardCheck, History, Target } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import type { getAssessmentReport } from "@/lib/assessment/tracking";
import { requestJson } from "../../../request-json";
import { Comparison, GradingAgreement, ReassessmentStart } from "./report-actions";
import { DiagnosticContent, ReviewBadge } from "./diagnostic-content";

type Profile = ReturnType<typeof getAssessmentReport>;

export default function ResultsPage() {
  const { id } = useParams<{ id: string }>();
  if (useSearchParams().get("view") === "prescriptions") return <OpenPrescriptions id={id} />;
  return <Results key={id} id={id} />;
}

function OpenPrescriptions({ id }: { id: string }) {
  const router = useRouter();
  useEffect(() => {
    router.replace(`/training-prescriptions?assessment=${encodeURIComponent(id)}`);
  }, [id, router]);
  return <p className="p-8 text-body-md text-muted" role="status">Opening training prescriptions…</p>;
}

function Results({ id }: { id: string }) {
  const path = `/assessments/${encodeURIComponent(id)}`;
  const [profile, setProfile] = useState<Profile>();
  const [error, setError] = useState<Error>();
  const [reload, setReload] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    void requestJson<Profile>(`/api${path}/profile`, "Could not load the competency profile.", {
      cache: "no-store", signal: controller.signal,
    }).then((data) => {
      if (!controller.signal.aborted) setProfile(data);
    }).catch((cause: unknown) => {
      if (!controller.signal.aborted) setError(cause instanceof Error ? cause : new Error("Could not load results."));
    });
    return () => controller.abort();
  }, [path, reload]);

  const reviewed = profile?.competencies.filter((item) => item.reviewStatus === "reviewed").length ?? 0;
  const status = reviewed === 0 ? "provisional" : reviewed === profile?.competencies.length ? "reviewed" : "mixed";
  const reassessmentUrl = `/api${path}/reassessment`;
  const prescriptionUrl = `/training-prescriptions?assessment=${encodeURIComponent(id)}`;

  return (
    <main className="min-w-0">
      <div className="mx-auto flex max-w-[1088px] flex-col gap-6 py-8">
        <header className="flex flex-wrap items-start justify-between gap-4 border-b border-outline pb-6">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-headline-lg">Diagnostic Report</h1>
              {profile && <ReviewBadge status={status} />}
            </div>
            {profile && <>
              <p className="text-body-md"><span className="text-muted">{profile.subject}</span> · {profile.objective}</p>
              <p className="flex flex-wrap items-center gap-x-2 text-body-sm text-muted">
                {profile.type === "reassessment" ? "Reassessment" : "Baseline"}
                {profile.completedAt && <> · <time dateTime={profile.completedAt}>{profile.completedAt.slice(0, 10)}</time></>}
                <span className="font-mono text-mono-sm">· Package {profile.version}</span>
                <Link href="/diagnostic-report" className="ml-1 text-accent hover:underline">Change assessment</Link>
              </p>
            </>}
          </div>
          {profile && <Link href={`${path}/review`} prefetch={false} className="ui-button gap-2"><ClipboardCheck size={16} className="text-accent" aria-hidden="true" /> Open independent review</Link>}
        </header>

        {error && <section className="ui-panel space-y-3">
          <p role="alert" className="text-error">{error.message}</p>
          <div className="flex flex-wrap gap-2">
            <button className="ui-button" onClick={() => { setError(undefined); setReload((value) => value + 1); }}>Retry</button>
            <Link href="/diagnostic-report" className="ui-button">Choose a completed assessment</Link>
          </div>
        </section>}
        {!profile && !error && <p className="text-body-md text-muted" role="status">Loading the competency profile…</p>}
        {profile && <>
          <DiagnosticContent profile={profile} url={`/api${path}/prescriptions`} prescriptionUrl={prescriptionUrl} reviewUrl={`${path}/review`} />
          {profile.originalAssessmentId && <Comparison profile={profile} />}
          <section className="ui-panel flex flex-wrap items-end justify-between gap-4">
            <GradingAgreement agreement={profile.agreement} />
            <nav aria-label="Report next steps" className="flex flex-wrap gap-2">
              <Link href={prescriptionUrl} className="ui-button gap-2"><Target size={16} className="text-accent" aria-hidden="true" /> Training prescriptions</Link>
              <Link href={`/assessments?assessment=${encodeURIComponent(id)}`} className="ui-button gap-2"><History size={16} className="text-accent" aria-hidden="true" /> Performance history</Link>
            </nav>
          </section>
          {profile.type === "baseline" && <section id="reassessment" tabIndex={-1} className="ui-panel space-y-2" aria-label="Reassessment options">
            <h2 className="text-title-md">Reassessment</h2>
            <p className="text-body-sm text-muted">Reassess the full diagnostic or open training prescriptions to select weaknesses from a current coaching report.</p>
            <ReassessmentStart url={reassessmentUrl} />
          </section>}
        </>}
      </div>
    </main>
  );
}
