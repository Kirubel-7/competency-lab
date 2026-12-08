"use client";

import { Activity, ArrowUpRight, CircleAlert, CircleCheck, Clock3, Link2Off, LogIn } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { aiStatusChanged } from "../../ui/ai-status";

type Action = "status" | "connect" | "disconnect" | "save";
type SettingsState = {
  status?: string;
  sharing?: boolean;
  models?: { slug: string; displayName: string }[];
  settings?: { provider: "siwc"; model: string } | null;
  error?: string;
  settingsError?: string;
};

async function requestSettings(action: Action, model?: string, signal?: AbortSignal) {
  try {
    const response = await fetch("/api/ai-test", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, model }),
      signal,
    });
    const state: SettingsState = await response.json();
    return { ok: response.ok, state };
  } catch {
    return { ok: false, state: { error: "Could not reach the local AI server." } };
  }
}

const panel = "flex flex-col gap-4 rounded-lg border border-outline bg-panel p-6";
const actionButton = "ui-button gap-2 rounded-[6px] px-4 py-2 text-label-lg";
const quietAction = "inline-flex items-center gap-1 rounded-sm text-label-md text-muted hover:text-foreground";

const connections = {
  checking: { label: "Checking connection", tone: "bg-elevated text-muted", icon: Clock3 },
  connected: { label: "Connected", tone: "bg-success-surface text-success-surface-ink", icon: CircleCheck },
  restricted: { label: "Plan usage disabled", tone: "bg-warning-surface text-warning-surface-ink", icon: CircleAlert },
  disconnected: { label: "Disconnected", tone: "bg-elevated text-muted", icon: Link2Off },
  reauth_required: { label: "Sign-in required", tone: "bg-warning-surface text-warning-surface-ink", icon: CircleAlert },
  unavailable: { label: "Unavailable", tone: "bg-error-surface text-error-surface-ink", icon: CircleAlert },
};

function connectionState(state: SettingsState, pending: Action | null) {
  if (pending === "status" || pending === "connect" || pending === "disconnect") return "checking";
  if (state.status === "connected") return state.sharing ? "connected" : "restricted";
  if (state.status === "disconnected" || state.status === "reauth_required") return state.status;
  return "unavailable";
}

function ConnectionBadge({ status }: { status: keyof typeof connections }) {
  const { label, tone, icon: Icon } = connections[status];
  return (
    <span role="status" className={`inline-flex items-center gap-1 rounded-full border border-outline px-2 py-1 text-label-md ${tone}`}>
      <Icon size={14} aria-hidden="true" className={status === "connected" ? "text-success" : undefined} />
      {label}
    </span>
  );
}

export default function AiSettings() {
  const [state, setState] = useState<SettingsState>({});
  const [model, setModel] = useState("");
  const [pending, setPending] = useState<Action | null>("status");
  const [saved, setSaved] = useState(false);
  const [testResult, setTestResult] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    void requestSettings("status", undefined, controller.signal).then(({ state }) => {
      if (controller.signal.aborted) return;
      setState(state);
      setPending(null);
    });
    return () => controller.abort();
  }, []);

  const models = state.models ?? [];
  const savedModel = state.settings?.model;
  const savedModelAvailable = models.some(({ slug }) => slug === savedModel);
  const selection = models.some(({ slug }) => slug === model) ? model : savedModelAvailable ? savedModel ?? "" : "";
  const status = connectionState(state, pending);
  const authorized = state.status === "connected" && state.sharing;
  const canDisconnect = state.status === "connected" || state.status === "reauth_required";

  async function run(action: Action) {
    setPending(action);
    setSaved(false);
    if (action !== "save") setTestResult("");
    const next = await requestSettings(action, selection);
    setState((previous) => ({
      ...next.state,
      settings: next.state.settings === undefined && !next.state.settingsError
        ? previous.settings
        : next.state.settings,
    }));
    if (action !== "save") setModel("");
    setSaved(action === "save" && next.ok);
    if (action === "status" && next.ok && next.state.status === "connected" && next.state.sharing) {
      setTestResult("Connection verified");
    }
    setPending(null);
    window.dispatchEvent(new Event(aiStatusChanged));
  }

  const connectionDetail = pending === "connect" ? "Complete sign-in and consent in your browser."
    : pending === "disconnect" ? "Disconnecting your ChatGPT account…"
    : pending === "status" ? "Checking your ChatGPT connection…"
    : status === "connected" ? "ChatGPT plan usage is enabled for provisional grading."
    : status === "restricted" ? "Allow ChatGPT plan usage to enable provisional grading."
    : status === "disconnected" ? "Connect your ChatGPT account to enable provisional grading."
    : status === "reauth_required" ? "Reconnect your ChatGPT account to continue."
    : "ChatGPT connection status is unavailable.";

  return (
    <main className="settings-workspace min-w-0">
      <div className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-8 sm:px-8">
        <header className="flex flex-col gap-1 border-b border-outline pb-6">
          <h1 className="text-headline-lg">AI Settings</h1>
          <p className="text-body-md text-muted">
            Manage your ChatGPT subscription connection and default evaluation model for provisional grading.
          </p>
        </header>

        <section aria-labelledby="connection-heading" className={panel}>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-col gap-1">
              <h2 id="connection-heading" className="text-title-md">ChatGPT subscription</h2>
              <p className="text-body-sm text-muted">{connectionDetail}</p>
            </div>
            <ConnectionBadge status={status} />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 border-t border-outline pt-4">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <Link href="/ai-test" className={quietAction}>
                Open AI test <ArrowUpRight size={13} aria-hidden="true" />
              </Link>
              {authorized && <button type="button" className={`${quietAction} disabled:opacity-50`} disabled={!!pending}
                onClick={() => run("connect")}>Reconnect</button>}
              {testResult && <span role="status" className="font-mono text-mono-sm text-success">{testResult}</span>}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" className={`${actionButton} bg-elevated hover:bg-raised`} disabled={!!pending}
                onClick={() => run("status")}>
                <Activity size={16} className="text-accent" aria-hidden="true" />
                Test connection
              </button>
              {!authorized && <button type="button" className={`${actionButton} bg-accent text-accent-ink hover:bg-accent/90`}
                disabled={!!pending} onClick={() => run("connect")}>
                <LogIn size={16} aria-hidden="true" /> Connect ChatGPT
              </button>}
              {canDisconnect && <button type="button" className={`${actionButton} bg-transparent text-error hover:bg-error-surface/40`}
                disabled={!!pending} onClick={() => run("disconnect")}>
                Disconnect
              </button>}
            </div>
          </div>

          {state.error && <p role="alert" className="rounded-[6px] border border-outline bg-error-surface px-3 py-2 text-body-sm text-error-surface-ink">
            {state.error}
          </p>}
        </section>

        <section aria-labelledby="model-heading" className={panel}>
          <div className="flex flex-col gap-1">
            <h2 id="model-heading" className="text-title-md">Evaluation model</h2>
            <p className="text-body-sm text-muted">Select the default model used to score free-text and code-analysis responses.</p>
          </div>

          {state.settingsError && <p role="alert" className="text-body-sm text-error">{state.settingsError}</p>}
          {authorized && models.length > 0 ? (
            <>
              {savedModel && !savedModelAvailable && <p className="text-body-sm text-warning">
                The saved model is unavailable for this account. Choose another model.
              </p>}
              <fieldset disabled={!!pending} className="min-w-0 disabled:opacity-70">
                <legend className="sr-only">Available models</legend>
                <div className="flex max-h-[232px] flex-col gap-2 overflow-y-auto [scrollbar-width:thin] [scrollbar-color:var(--color-control-outline)_transparent]">
                  {models.map(({ slug, displayName }) => (
                    <label key={slug} className={`flex min-h-[72px] min-w-0 shrink-0 cursor-pointer items-center justify-between gap-4 rounded-[6px]
                      border bg-sidebar p-4 hover:border-accent has-[:disabled]:cursor-wait
                      ${selection === slug ? "border-accent" : "border-outline"}`}>
                      <span className="flex min-w-0 items-center gap-4">
                        <input type="radio" name="model" value={slug} checked={selection === slug}
                          className="grid size-4 shrink-0 appearance-none place-items-center rounded-full border border-control-outline
                            before:size-1.5 before:rounded-full before:bg-white before:opacity-0 before:content-['']
                            checked:border-accent checked:bg-accent checked:before:opacity-100"
                          onChange={() => { setModel(slug); setSaved(false); }} />
                        <span className="flex min-w-0 flex-col">
                          <span className="break-words font-mono text-mono-md">{displayName || slug}</span>
                          {displayName && displayName !== slug && <span className="break-words text-body-sm text-muted">{slug}</span>}
                        </span>
                      </span>
                      {savedModel === slug && <span className="shrink-0 font-mono text-mono-sm text-accent">Default</span>}
                    </label>
                  ))}
                </div>
              </fieldset>
            </>
          ) : (
            <p className="rounded-[6px] border border-outline bg-sidebar px-4 py-3 text-body-sm text-muted">
              {pending === "status" || pending === "connect" ? "Checking model availability…"
                : authorized ? state.error ? "The model catalog is unavailable." : "No models are available for this account."
                : "Connect ChatGPT and allow plan usage to load available models."}
            </p>
          )}

          <footer className="flex flex-wrap items-center justify-between gap-4 border-t border-outline pt-4">
            <div className="min-w-0 text-body-sm text-muted">
              <p className="break-words">
                Current default: <span className="font-mono">{savedModel ?? (state.settingsError ? "Unavailable" : pending === "status" ? "Checking…" : "None")}</span>
              </p>
              {saved && <p role="status" className="text-success">Default model saved.</p>}
            </div>
            <button type="button" className={`${actionButton} min-h-0 border-0 bg-accent text-accent-ink hover:bg-accent/90`}
              disabled={!!pending || !authorized || !selection} onClick={() => run("save")}>
              {pending === "save" ? "Saving default model…" : "Save default model"}
            </button>
          </footer>
        </section>
      </div>
    </main>
  );
}
