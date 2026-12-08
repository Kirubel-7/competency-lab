"use client";

import { useState } from "react";
import { aiStatusChanged } from "../ui/ai-status";

type ExperimentState = {
  status?: string;
  sharing?: boolean;
  models?: { slug: string; displayName: string }[];
  result?: { score: number; reason: string };
  error?: string;
};

export default function AiTest() {
  const [state, setState] = useState<ExperimentState>({});
  const [model, setModel] = useState("");
  const [pending, setPending] = useState(false);

  async function run(action: "status" | "connect" | "disconnect" | "infer") {
    setPending(true);
    try {
      const response = await fetch("/api/ai-test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, model }),
      });
      const next: ExperimentState = await response.json();
      setState((current) =>
        action === "infer" && !next.status ? { ...current, result: undefined, error: next.error } : next
      );
      if (action !== "infer" || next.models) {
        setModel((current) =>
          next.models?.some(({ slug }) => slug === current) ? current : next.models?.[0]?.slug ?? ""
        );
      }
    } catch {
      setState({ error: "Could not reach the local experiment server." });
    } finally {
      setPending(false);
      if (action !== "infer") window.dispatchEvent(new Event(aiStatusChanged));
    }
  }

  const button = "rounded border px-3 py-2 disabled:opacity-50";
  return (
    <main className="mx-auto max-w-xl space-y-4 p-8">
      <h1 className="text-2xl font-bold">ChatGPT plan test</h1>
      <p role="status">
        {pending ? "Waiting for ChatGPT…" : state.sharing ? "ChatGPT plan usage is enabled."
          : state.status === "connected" ? "Signed in. ChatGPT plan usage was not granted."
          : state.status === "reauth_required" ? "Reconnect your ChatGPT account."
          : "Connect or check for a saved ChatGPT account."}
      </p>
      <div className="flex flex-wrap gap-2">
        <button className={button} disabled={pending} onClick={() => run("connect")}>Continue with ChatGPT</button>
        <button className={button} disabled={pending} onClick={() => run("status")}>Check connection</button>
        <button className={button} disabled={pending} onClick={() => run("disconnect")}>Disconnect</button>
      </div>
      {state.sharing && (
        <div className="space-y-2">
          <label className="block" htmlFor="ai-model">Model</label>
          <select id="ai-model" className={`${button} bg-background text-foreground scheme-light dark:scheme-dark`} value={model} disabled={pending} onChange={(event) => setModel(event.target.value)}>
            {!state.models?.length && <option value="">No models available</option>}
            {state.models?.map(({ slug, displayName }) => <option key={slug} value={slug}>{displayName}</option>)}
          </select>
          <button className={`ml-2 ${button}`} disabled={pending || !model} onClick={() => run("infer")}>Run sample</button>
        </div>
      )}
      {state.error && <p role="alert" className="text-red-600">{state.error}</p>}
      {state.result && <pre className="whitespace-pre-wrap rounded border p-3">{JSON.stringify(state.result, null, 2)}</pre>}
    </main>
  );
}
