import { Suspense } from "react";
import { AssessmentPackageEntry } from "./configuration";

export default function AssessmentPage() {
  return (
    <Suspense fallback={<p className="p-8 text-muted" role="status">Loading assessment configuration…</p>}>
      <AssessmentPackageEntry />
    </Suspense>
  );
}
