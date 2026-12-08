"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, ArrowRight, CheckCircle2, CircleAlert, Clock3, RotateCcw } from "lucide-react";
import { useEffect, useEffectEvent, useRef, useState, type FormEvent, type ReactNode } from "react";
import type { participantSession } from "@/lib/assessment/participant-session";
import { requestJson } from "../../request-json";
import CodeSample from "./code-sample";

const questionTypes = {
  multiple_choice: "Multiple choice",
  explanation: "Explanation",
  output_prediction: "Output prediction",
  code_writing: "Code writing",
  debugging: "Debugging",
};

type Session = ReturnType<typeof participantSession>;
type Question = NonNullable<Session["currentQuestion"]>;
type Action = "refresh" | "submit" | "nonAnswer" | "retry" | "next" | "complete";
type Draft = { questionId: string; response: string };

const processing: Record<Action, string> = {
  refresh: "Checking assessment progress…",
  submit: "Saving and grading your response…",
  nonAnswer: "Saving your response…",
  retry: "Retrying grading…",
  next: "Selecting the next question…",
  complete: "Completing assessment…",
};
const recovery: Record<Action, string> = {
  refresh: "Could not check assessment progress. Check the connection and retry.",
  submit: "Could not submit your response. Your draft is still here.",
  nonAnswer: "Could not record your response. Try again.",
  retry: "Your response is saved. Check AI Settings, then retry grading.",
  next: "Your response is saved. Retry loading the next question.",
  complete: "Your responses are saved. Retry completing the assessment.",
};

const primary = "ui-button gap-2 rounded-[6px] border-0 bg-accent px-4 py-2 text-label-lg text-accent-ink hover:bg-accent/90";
const secondary = "ui-button gap-2 rounded-[6px] bg-elevated px-4 py-2 text-label-lg hover:bg-raised";

function readSession(url: string, signal?: AbortSignal) {
  return requestJson<Session>(url, "Could not load the assessment.", { signal, cache: "no-store" });
}

function storeDraft(key: string, draft?: Draft) {
  try {
    if (draft?.response) window.sessionStorage.setItem(key, JSON.stringify(draft));
    else window.sessionStorage.removeItem(key);
  } catch {
    // The in-memory draft still works when browser storage is disabled.
  }
}

function restoreDraft(key: string, questionId?: string): Draft | undefined {
  try {
    const draft = JSON.parse(window.sessionStorage.getItem(key) ?? "null");
    if (questionId && draft?.questionId === questionId && typeof draft.response === "string") return draft;
    storeDraft(key);
  } catch {
    // A missing or inaccessible draft does not prevent the assessment from resuming.
  }
}

export default function AssessmentPage() {
  const { id } = useParams<{ id: string }>();
  return <Assessment key={id} id={id} />;
}

function Assessment({ id }: { id: string }) {
  const url = `/api/assessments/${encodeURIComponent(id)}`;
  const resultsUrl = `/assessments/${encodeURIComponent(id)}/results`;
  const draftKey = `assessment-draft:${id}`;
  const [session, setSession] = useState<Session>();
  const [draft, setDraft] = useState<Draft>();
  const [pending, setPending] = useState<Action | null>("refresh");
  const [failure, setFailure] = useState<Action | null>(null);
  const operation = useRef<Action | null>(null);
  const main = useRef<HTMLElement>(null);
  const lastScreen = useRef<string | undefined>(undefined);
  const question = session?.currentQuestion;
  const response = draft?.questionId === question?.id ? draft?.response ?? "" : "";
  const progression = session?.progression;

  useEffect(() => {
    const controller = new AbortController();
    void readSession(url, controller.signal).then((loaded) => {
      if (controller.signal.aborted) return;
      setSession(loaded);
      setDraft(restoreDraft(draftKey, loaded.currentQuestion?.id));
    }).catch(() => {
      if (!controller.signal.aborted) setFailure("refresh");
    }).finally(() => {
      if (!controller.signal.aborted) setPending(null);
    });
    return () => controller.abort();
  }, [url, draftKey]);

  useEffect(() => {
    if (pending || (progression === "ready_for_next" && !failure)) return;
    const screen = question?.id ?? progression;
    if (!screen) return;
    if (lastScreen.current && lastScreen.current !== screen) main.current?.querySelector("h1")?.focus();
    lastScreen.current = screen;
  }, [progression, question?.id, pending, failure]);

  function receive(updated: Session) {
    setSession(updated);
    if (draft && draft.questionId === updated.currentQuestion?.id) return;
    setDraft(restoreDraft(draftKey, updated.currentQuestion?.id));
  }

  async function run(action: Action) {
    if (pending || operation.current || (failure === "refresh" && action !== "refresh")) return;
    const submitting = action === "submit" || action === "nonAnswer";
    if (submitting && (!question || (action === "submit" && !response.trim()))) return;
    if (action === "retry" && !session?.pendingQuestionId) return;
    if (action === "next" && !session?.nextForQuestionId) return;
    operation.current = action;
    setPending(action);
    setFailure(null);

    try {
      if (submitting || action === "retry") {
        await requestJson(`${url}/answers`, "Could not process the response.", {
          method: submitting ? "POST" : "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(action === "submit" ? { questionId: question?.id, response }
            : action === "nonAnswer" ? { questionId: question?.id, nonAnswer: true }
            : { action, questionId: session?.pendingQuestionId }),
        });
        const updated = await readSession(url);
        receive(updated);
        if (updated.progression === "awaiting_grade") setFailure("retry");
      } else if (action === "next" || action === "complete") {
        receive(await requestJson<Session>(url, "Could not update the assessment.", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action, questionId: action === "next" ? session?.nextForQuestionId : undefined }),
        }));
      } else {
        receive(await readSession(url));
      }
    } catch {
      // Reconcile an ambiguous write before allowing another submission.
      const updated = action === "refresh" ? null : await readSession(url).catch(() => null);
      if (!updated) {
        setFailure("refresh");
      } else {
        receive(updated);
        if (updated.progression === "awaiting_grade") setFailure("retry");
        else if ((submitting && question?.id === updated.currentQuestion?.id) ||
          (action === "next" && updated.nextForQuestionId === session?.nextForQuestionId) ||
          (action === "complete" && updated.progression === "ready_to_complete")) setFailure(action);
      }
    } finally {
      operation.current = null;
      setPending(null);
    }
  }

  const advance = useEffectEvent(() => { void run("next"); });
  useEffect(() => {
    if (progression !== "ready_for_next" || pending || failure) return;
    const timer = window.setTimeout(() => advance(), 0);
    return () => window.clearTimeout(timer);
  }, [progression, pending, failure]);

  const stageTitle = progression === "completed" ? "Assessment complete"
    : progression === "awaiting_grade" ? "Response saved"
    : progression === "ready_for_next" ? "Response submitted"
    : progression === "ready_to_complete" ? "Ready to complete"
    : session?.assessment.type === "reassessment" ? "Reassessment" : "Assessment";
  const status = pending ? processing[pending] : null;
  const feedback = <>
    {status && <StatusPanel>{status}</StatusPanel>}
    {failure && <StatusPanel tone="error">{recovery[failure]}</StatusPanel>}
    {failure === "refresh" && <button type="button" className={`${secondary} self-start`} disabled={!!pending}
      onClick={() => run("refresh")}><RotateCcw size={15} aria-hidden="true" /> Check assessment status</button>}
  </>;

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="flex min-h-14 flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-outline bg-sidebar px-4 py-2 sm:px-8">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <Link href={`/assessments?assessment=${encodeURIComponent(id)}`}
            className="inline-flex items-center gap-1 rounded-sm text-label-lg text-muted hover:text-foreground">
            <ArrowLeft size={16} aria-hidden="true" /> Exit assessment
          </Link>
          {session && <>
            <span className="text-outline" aria-hidden="true">/</span>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-heading text-title-md">{session.package.subject}</span>
              <span className="font-mono text-mono-sm text-muted">v{session.package.version}</span>
            </div>
          </>}
        </div>
        {session && <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-muted">
          {progression !== "completed" && <span className="text-label-md">Assessment in progress</span>}
          <span className="font-mono text-mono-sm tabular-nums">
            {session.answered} {session.answered === 1 ? "response" : "responses"} submitted
          </span>
        </div>}
      </header>

      <main ref={main} className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-8 min-[800px]:px-0 lg:py-12">
        {session && progression !== "completed" &&
          <p className="text-body-sm text-muted">This assessment adapts to your responses. The total number of questions may vary.</p>}
        {question && <QuestionForm key={question.id} question={question} packageId={session.package.packageId}
          number={session.answered + 1} response={response} busy={!!pending} blocked={failure === "refresh"}
          onChange={(value) => {
            const updated = { questionId: question.id, response: value };
            setDraft(updated);
            storeDraft(draftKey, updated);
          }}
          onSubmit={() => run("submit")} onNonAnswer={() => run("nonAnswer")}>
          {feedback}
        </QuestionForm>}

        {!question && <>
          <h1 tabIndex={-1} className="text-headline-lg focus:outline-none">{stageTitle}</h1>
          {feedback}
          {progression === "awaiting_grade" && !pending && failure !== "refresh" && (
            <>
              {!failure && <StatusPanel>Your response is saved and is awaiting grading.</StatusPanel>}
              <ActionBar>
                <Link href="/settings/ai" className={secondary}>AI Settings</Link>
                <button type="button" className={primary} onClick={() => run("retry")}>
                  <RotateCcw size={16} aria-hidden="true" /> Retry grading
                </button>
              </ActionBar>
            </>
          )}
          {progression === "ready_for_next" && failure === "next" &&
            <ActionBar><button type="button" className={primary} onClick={() => run("next")}>
              <RotateCcw size={16} aria-hidden="true" /> Retry next question
            </button></ActionBar>
          }
          {progression === "ready_to_complete" && <>
            {!status && !failure && <StatusPanel tone="success">Responses saved. Complete the assessment to open your diagnostic results.</StatusPanel>}
            <ActionBar><button type="button" className={primary} disabled={!!pending || failure === "refresh"} onClick={() => run("complete")}>
              {failure === "complete" ? "Retry completion" : "Complete assessment"} <ArrowRight size={16} aria-hidden="true" />
            </button></ActionBar>
          </>}
          {progression === "completed" && <>
            <StatusPanel tone="success">Your diagnostic results are ready.</StatusPanel>
            {!!session?.completedGaps?.length && (
              <section aria-labelledby="completed-gaps" className="space-y-2 rounded-lg border border-outline bg-panel p-4">
                <h2 id="completed-gaps" className="text-title-md">Assessment evidence gaps</h2>
                <ul className="list-disc space-y-1 pl-5 text-body-sm text-muted">
                  {session.completedGaps.map((gap) => (
                    <li key={gap.competencyId}>{gap.competencyId}: {"targetLevel" in gap
                      ? `no evidence was collected at target level ${gap.targetLevel} or above.`
                      : `the question bank provided ${gap.gradedQuestions} of ${gap.minimumQuestions} required graded responses.`}</li>
                  ))}
                </ul>
              </section>
            )}
            <ActionBar><Link href={resultsUrl} className={primary}>View diagnostic results <ArrowRight size={16} aria-hidden="true" /></Link></ActionBar>
          </>}
        </>}
      </main>
    </div>
  );
}

function ActionBar({ children, note }: { children: ReactNode; note?: string }) {
  return <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-outline pt-4">
    {note && <p className="text-body-sm text-muted">{note}</p>}
    <div className="ml-auto flex flex-wrap gap-2">{children}</div>
  </footer>;
}

function StatusPanel({ children, tone = "standard" }: { children: ReactNode; tone?: "standard" | "error" | "success" }) {
  const Icon = tone === "error" ? CircleAlert : tone === "success" ? CheckCircle2 : Clock3;
  return (
    <div role={tone === "error" ? "alert" : "status"}
      className={`flex items-start gap-2 rounded-lg border border-outline bg-panel px-4 py-2.5 text-body-sm
        ${tone === "error" ? "text-error" : "text-muted"}`}>
      <Icon size={16} className={`mt-0.5 shrink-0 ${tone === "success" ? "text-success" : tone === "standard" ? "text-accent" : ""}`} aria-hidden="true" />
      {children}
    </div>
  );
}

function QuestionForm({ question, number, packageId, response, busy, blocked, onChange, onSubmit, onNonAnswer, children }: {
  question: Question;
  number: number;
  packageId: string;
  response: string;
  busy: boolean;
  blocked: boolean;
  onChange: (response: string) => void;
  onSubmit: () => void;
  onNonAnswer: () => void;
  children: ReactNode;
}) {
  const choices = question.type === "multiple_choice" ? question.options : undefined;
  const codeAnswer = question.type === "code_writing" || question.type === "debugging";

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!busy && !blocked && response.trim()) onSubmit();
  }

  return (
    <form className="flex min-w-0 flex-col gap-6" onSubmit={submit}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="rounded-[6px] border border-outline bg-accent-surface/40 px-2 py-1 font-mono text-mono-sm text-accent">
          Q-{String(number).padStart(2, "0")}
        </span>
        <span className="rounded-[6px] border border-outline bg-panel px-2.5 py-1 text-label-md text-muted">
          {questionTypes[question.type]}
        </span>
      </div>
      <section aria-labelledby="question-stem" className="flex min-w-0 flex-col gap-4">
        <h1 id="question-stem" tabIndex={-1} className="whitespace-pre-wrap break-words text-[18px]/6 font-semibold tracking-[-0.2px] focus:outline-none">{question.prompt}</h1>
        {question.code && <CodeSample code={question.code} packageId={packageId} />}
      </section>
      {choices?.length ? (
        <fieldset disabled={busy} className="flex min-w-0 flex-col gap-2">
          <legend className="sr-only">Choose an answer</legend>
          {choices.map((option, index) => (
            <label key={index} className={`flex cursor-pointer items-start gap-4 rounded-lg border bg-panel p-4 transition-colors
              duration-120 ease-out hover:border-accent has-[:focus-visible]:border-accent has-[:disabled]:cursor-wait
              ${response === option ? "border-accent" : "border-outline"}`}>
              <input type="radio" name="choice" value={option} required checked={response === option}
                onChange={() => onChange(option)}
                className="mt-0.5 grid size-4 shrink-0 appearance-none place-items-center rounded-full border border-control-outline bg-sidebar
                  before:size-1.5 before:rounded-full before:bg-white before:opacity-0 before:content-['']
                  checked:border-accent checked:bg-accent checked:before:opacity-100" />
              <span className="min-w-0 whitespace-pre-wrap break-words text-body-md">{option}</span>
            </label>
          ))}
        </fieldset>
      ) : (
        <label className="flex min-w-0 flex-col gap-1 text-label-md">
          {codeAnswer ? "Your code or explanation" : "Your answer"}
          <textarea rows={codeAnswer ? 7 : 6} maxLength={20_000} required value={response} disabled={busy}
            spellCheck={!codeAnswer}
            onChange={(event) => onChange(event.target.value)}
            className={`w-full resize-y rounded-lg bg-sidebar p-4 font-normal ${codeAnswer
              ? "whitespace-pre font-mono text-mono-md" : "text-body-md"}`} />
        </label>
      )}
      {children}
      <ActionBar note={!busy && response.length > 0 ? "Draft" : undefined}>
        <button type="button" className={secondary} disabled={busy || blocked} onClick={onNonAnswer}>
          I don&apos;t know
        </button>
        <button type="submit" className={primary} disabled={busy || blocked || !response.trim()}>
          Submit &amp; Continue <ArrowRight size={16} aria-hidden="true" />
        </button>
      </ActionBar>
    </form>
  );
}
