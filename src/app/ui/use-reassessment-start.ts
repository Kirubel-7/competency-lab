"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { requestJson } from "../request-json";

export function useReassessmentStart(url: string) {
  const router = useRouter();
  const inFlight = useRef(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<Error>();

  async function start(competencyIds?: string[]) {
    if (inFlight.current) return;
    inFlight.current = true;
    setPending(true);
    setError(undefined);
    try {
      const { id } = await requestJson<{ id: string }>(url, "Could not start the reassessment.", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ competencyIds }),
      });
      router.push(`/assessments/${encodeURIComponent(id)}`);
    } catch (cause) {
      const failure = cause instanceof Error ? cause : new Error("Could not start the reassessment.");
      setError(failure);
      setPending(false);
      inFlight.current = false;
      return failure;
    }
  }

  return { start, pending, error };
}
