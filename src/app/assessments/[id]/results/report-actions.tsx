"use client";

import Link from "next/link";
import { useEffect } from "react";
import type { getAssessmentReport } from "@/lib/assessment/tracking";
import { useReassessmentStart } from "../../../ui/use-reassessment-start";
import ProgressChart from "./progress-chart";

type Profile = ReturnType<typeof getAssessmentReport>;

export function ReassessmentStart({ url }: { url: string }) {
  const { start, pending, error } = useReassessmentStart(url);
  useEffect(() => {
    if (window.location.hash === "#reassessment") {
      document.getElementById("reassessment")?.focus();
    }
  }, []);

  return (
    <div className="space-y-2">
      <button className="ui-button" disabled={pending} onClick={() => void start()}>
        {pending ? "Starting reassessment…" : "Reassess full diagnostic"}
      </button>
      {error && <p role="alert" className="text-error">{error.message}</p>}
    </div>
  );
}

export function Comparison({ profile }: { profile: Profile }) {
  const describe = ({ level, reviewed }: Profile["comparison"][number]["baseline"]) =>
    `${level ?? "Undetermined"} · ${reviewed ? "Reviewed" : "Provisional"}`;
  return (
    <section className="ui-panel space-y-3" aria-label="Competency progress">
      <h2 className="text-xl font-semibold">Competency progress</h2>
      <Link href={`/assessments/${profile.originalAssessmentId}/results`} className="underline">View original baseline</Link>
      <ProgressChart comparison={profile.comparison} />
      <div className="overflow-x-auto">
        <table className="w-full text-left">
          <thead><tr><th scope="col">Competency</th><th scope="col">Baseline</th><th scope="col">Reassessment</th><th scope="col">Outcome</th></tr></thead>
          <tbody>{profile.comparison.map((item) => <tr key={item.competencyId} className="border-t">
            <th scope="row" className="p-2">{item.name}</th><td className="p-2">{describe(item.baseline)}</td>
            <td className="p-2">{describe(item.reassessment)}</td><td className="p-2">{item.outcome}</td>
          </tr>)}</tbody>
        </table>
      </div>
    </section>
  );
}

export function GradingAgreement({ agreement }: { agreement: Profile["agreement"] }) {
  const describe = ({ exact, paired }: Profile["agreement"]["answers"]) =>
    paired ? `${exact} of ${paired} exact matches (${Math.round(100 * exact / paired)}%)` : "No paired numeric grades";
  return (
    <section className="space-y-1 text-body-sm text-muted" aria-label="AI and human grading agreement">
      <h2 className="text-xl font-semibold">AI and human grading agreement</h2>
      <p>Answer scores · {describe(agreement.answers)}</p>
      <p>Competency levels · {describe(agreement.competencies)}</p>
    </section>
  );
}
