"use client";

import { ArrowLeft, CheckCircle2, ChevronDown, ClipboardCheck, CircleAlert } from "lucide-react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import type { getAnswerForReview } from "@/lib/assessment/answers";
import type { getCompetencyReview, listCompetenciesForReview } from "@/lib/assessment/profile";
import { RequestError, requestJson } from "../../../request-json";
import CodeSample from "../code-sample";

type BlindReview = ReturnType<typeof getCompetencyReview>;
type AnswerReview = ReturnType<typeof getAnswerForReview>;
type ReviewList = ReturnType<typeof listCompetenciesForReview>;
const field = "ui-field min-w-0 w-full text-body-md";
const panel = "ui-panel space-y-3";
const title = "text-title-md";
const levels = ["No demonstrated ability", "Recall", "Understanding", "Application", "Reasoning", "Transfer"];

export default function ReviewPage() {
  const { id } = useParams<{ id: string }>();
  const initial = useSearchParams().get("competency") ?? "";
  return <Review key={`${id}/${initial}`} id={id} initial={initial} />;
}

function Review({ id, initial }: { id: string; initial: string }) {
  const path = `/assessments/${encodeURIComponent(id)}`;
  const url = `/api${path}`;
  const [choices, setChoices] = useState<ReviewList>();
  const [selected, setSelected] = useState(initial);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    void requestJson<{ competencies: ReviewList }>(`${url}/profile?view=review-list`, "Could not load competencies.", {
      cache: "no-store", signal: controller.signal,
    }).then(({ competencies }) => {
      if (!controller.signal.aborted) setChoices(competencies);
    }).catch((cause: unknown) => {
      if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "Could not load competencies.");
    });
    return () => controller.abort();
  }, [url, reload]);

  const validSelection = choices?.some(({ id }) => id === selected) ? selected : "";
  return (
    <main className="min-w-0">
      <div className="mx-auto flex max-w-4xl flex-col gap-4 py-8">
        <header className="flex flex-wrap items-start justify-between gap-4 border-b border-outline pb-6">
          <div className="space-y-1">
            <h1 className="text-headline-lg">Independent Review</h1>
            <p className="text-body-md text-muted">Review submitted evidence and record your human evaluation.</p>
          </div>
          <Link href={`${path}/results`} prefetch={false} className="ui-button gap-2"><ArrowLeft size={16} className="text-accent" aria-hidden="true" /> Diagnostic report</Link>
        </header>
        <div className="flex items-start gap-2 rounded-md border border-outline bg-panel p-3 text-body-sm text-muted">
          <ClipboardCheck size={16} className="mt-0.5 shrink-0 text-accent" aria-hidden="true" />
          <p>Automated judgments stay hidden here until you save the corresponding human grade. For a blind review, open this workspace before viewing diagnostic conclusions. Prior exposure cannot be verified.</p>
        </div>
        {error && <div className={panel}><p role="alert" className="text-error">{error}</p>
          <button className="ui-button" onClick={() => { setError(""); setReload((value) => value + 1); }}>Retry loading competencies</button>
        </div>}
        {!choices && !error && <p className="text-body-md text-muted" role="status">Loading competencies…</p>}
        {choices && (choices.length ? (
          <section className="ui-panel flex flex-wrap items-end gap-x-5 gap-y-2" aria-label="Review selection">
            <label className="block w-full max-w-sm space-y-1 text-label-md text-muted">Competency
              <select className={field} value={validSelection} disabled={busy} onChange={(event) => setSelected(event.target.value)}>
                <option value="">Choose a competency</option>
                {choices.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
              </select>
            </label>
            {!validSelection && <p className="pb-2 text-body-sm text-muted">{selected ? "That competency is unavailable for this assessment." : "Choose a competency to begin."}</p>}
          </section>
        ) : <p className="ui-panel text-body-md text-muted">This assessment has no competencies available for review.</p>)}
        {validSelection && <CompetencyReview key={validSelection} url={url} competencyId={validSelection} onBusy={setBusy} />}
      </div>
    </main>
  );
}

function CompetencyReview({ url, competencyId, onBusy }: { url: string; competencyId: string; onBusy: (busy: boolean) => void }) {
  const [review, setReview] = useState<BlindReview>();
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  const [questionId, setQuestionId] = useState("");
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const reviewUrl = `${url}/profile?view=review&competencyId=${encodeURIComponent(competencyId)}`;

  useEffect(() => {
    const controller = new AbortController();
    void requestJson<BlindReview>(reviewUrl, "Could not load the review evidence.", {
      cache: "no-store", signal: controller.signal,
    }).then((data) => {
      if (!controller.signal.aborted) setReview(data);
    }).catch((cause: unknown) => {
      if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "Could not load review evidence.");
    }).finally(() => {
      if (!controller.signal.aborted) setRefreshing(false);
    });
    return () => controller.abort();
  }, [reviewUrl, reload]);

  function changeBusy(next: boolean) {
    setBusy(next);
    onBusy(next);
  }

  function refreshEvidence() {
    setError("");
    setRefreshing(true);
    setReload((value) => value + 1);
  }

  if (!review) return error ? (
    <div className={panel}><p role="alert" className="text-error">{error}</p>
      <button className="ui-button" onClick={refreshEvidence}>Reload review evidence</button>
    </div>
  ) : <p className="text-body-md text-muted" role="status">Loading review evidence…</p>;

  return (
    <section className="space-y-4" aria-label="Competency review">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-1">
          <h2 className="text-lg font-semibold">{review.competency.name}</h2>
          <p className="text-body-sm text-muted">Required level {review.targetLevel} · {review.submissions.length} submitted
            {review.eligibleLevels.length ? ` · Levels with enough graded samples ${review.eligibleLevels.join(", ")}`
              : " · Too few graded samples to assign a level"}
          </p>
        </div>
        {!refreshing && !error && review.reviewStatus === "review_stale" && <span className="rounded-full border bg-warning-surface px-2 py-1 text-label-md text-warning-surface-ink">Stale competency review</span>}
        {!refreshing && !error && review.reviewStatus === "reviewed" && <span className="rounded-full border bg-success-surface px-2 py-1 text-label-md text-success-surface-ink">Human-reviewed</span>}
      </div>
      <div className="overflow-hidden rounded-md border border-outline bg-panel">
        <h3 className="border-b border-outline bg-elevated px-4 py-2 text-label-md text-muted">Submitted answers</h3>
        {review.submissions.length ? <div className="divide-y divide-outline">
          {review.submissions.map(({ question, rubric, learnerAnswer, nonAnswer }, index) => (
            <details key={question.id} open={index === 0} className="group">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-4 py-3 text-label-lg hover:bg-elevated focus-visible:outline-offset-[-3px] [&::-webkit-details-marker]:hidden">
                <span>Answer {index + 1} <span className="ml-2 font-mono text-mono-sm text-muted">Tested level {question.competencyLevel}</span></span>
                <ChevronDown size={15} className="text-muted group-open:rotate-180" aria-hidden="true" />
              </summary>
              <div className="space-y-3 border-t border-outline p-4">
                <p className="whitespace-pre-wrap break-words text-body-md">{question.prompt}</p>
                {question.code && <CodeSample code={question.code} packageId={review.packageId} />}
                {question.options?.length ? <ul className="list-disc space-y-1 pl-5 text-body-md">
                  {question.options.map((option, index) => <li key={index}>{option}</li>)}
                </ul> : null}
                <div className="grid gap-3 md:grid-cols-2">
                  <div className="min-w-0 space-y-1 rounded-md border border-outline bg-sidebar p-3">
                    <h4 className={title}>Learner response</h4>
                    {nonAnswer ? <p className="text-body-sm text-muted">Learner selected “I don’t know.”</p>
                      : <pre className="whitespace-pre-wrap break-words text-mono-sm">{learnerAnswer}</pre>}
                  </div>
                  <div className="min-w-0 space-y-1 rounded-md border border-outline bg-sidebar p-3">
                    <h4 className={title}>Grading rubric <span className="ml-1 font-mono text-mono-sm font-normal text-muted">/ {rubric.maxScore}</span></h4>
                    {question.correctAnswer !== undefined && <p className="break-words text-body-sm"><span className="text-muted">Answer key</span> · {question.correctAnswer}</p>}
                    <ul className="space-y-1 text-body-sm">{rubric.criteria.map(({ score, description }) => <li key={score}>
                      <span className="mr-2 font-mono text-accent">{score}</span>{description}
                    </li>)}</ul>
                  </div>
                </div>
                <button type="button" className="ui-button" disabled={busy} aria-expanded={questionId === question.id}
                  aria-controls={`review-answer-${index}`} onClick={() => setQuestionId(questionId === question.id ? "" : question.id)}>
                  {questionId === question.id ? "Close answer review" : "Review this answer"}
                </button>
                <div id={`review-answer-${index}`} hidden={questionId !== question.id}>
                  {questionId === question.id && <AnswerGrade url={`${url}/answers`} questionId={question.id} onSaved={refreshEvidence} onBusy={changeBusy} />}
                </div>
              </div>
            </details>
          ))}
        </div> : <p className="p-4 text-body-md text-muted">No answers were submitted for this competency.</p>}
      </div>
      {error && <div className={panel}><p role="alert" className="text-error">{error}</p>
        <button type="button" className="ui-button" disabled={busy} onClick={refreshEvidence}>Retry loading review evidence</button>
      </div>}
      {refreshing && <p className="text-body-sm text-muted" role="status">Refreshing competency review evidence…</p>}
      {!refreshing && !error && <CompetencyGrade key={`${review.revision}/${review.gradeVersion}`} url={reviewUrl} review={review}
        onReload={refreshEvidence} blocked={busy} onBusy={changeBusy} onSaved={setReview} />}
    </section>
  );
}

function CompetencyGrade({ url, review, onReload, blocked, onBusy, onSaved }: {
  url: string; review: BlindReview; onReload: () => void; blocked: boolean; onBusy: (busy: boolean) => void; onSaved: (review: BlindReview) => void;
}) {
  const [editing, setEditing] = useState(review.reviewStatus !== "reviewed");
  const [level, setLevel] = useState("");
  const [reason, setReason] = useState("");
  const [pending, setPending] = useState<"review" | "ai" | null>(null);
  const [error, setError] = useState("");
  const [needsReload, setNeedsReload] = useState(false);
  const inFlight = useRef(false);
  const competencyId = review.competency.id;
  const comparison = review.comparison;

  async function update(action: "review" | "ai") {
    if (inFlight.current || blocked || needsReload || (action === "review" && (!level || !reason.trim()))) return;
    inFlight.current = true;
    onBusy(true);
    setPending(action);
    setError("");
    try {
      const data = await requestJson<BlindReview>(url, "Could not save or compare the competency grade.", {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(action === "review"
          ? { action, competencyId, revision: review.revision, gradeVersion: review.gradeVersion, level: level === "null" ? null : Number(level), reason }
          : { action, competencyId }),
      });
      if (action === "review") setEditing(false);
      onSaved(data);
    } catch (cause) {
      if (cause instanceof RequestError && cause.status === 409) setNeedsReload(true);
      setError(cause instanceof Error ? cause.message : "Could not save or compare the competency grade.");
    } finally {
      inFlight.current = false;
      onBusy(false);
      setPending(null);
    }
  }

  return (
    <section className={panel} aria-label="Competency grade">
      <h3 className={title}>Human competency grade</h3>
      {review.reviewStatus === "review_stale" && <p className="text-body-sm text-warning">The submitted evidence changed. Saving a fresh grade replaces the stale human evaluation.</p>}
      {comparison && <>
        <GradeComparison
          human={comparison.humanLevel ?? null} humanReason={comparison.humanReview?.reason}
          ai={comparison.aiLevel ?? null} aiReason={comparison.aiReview?.reason}
          existingAi={!!comparison.aiReview} staleAi={comparison.aiReviewStatus === "stale"} provider={comparison.aiReview?.provider} model={comparison.aiReview?.model}
          effective={comparison.finalLevel} label="level" />
        <p className="text-body-sm text-muted">Calculated level · <span className="font-mono text-foreground">{comparison.calculatedLevel ?? "Undetermined"}</span></p>
        {!editing && <div className="flex flex-wrap gap-2">
          <button type="button" className="ui-button" disabled={blocked || needsReload} onClick={() => {
            const previous = comparison.humanLevel;
            setLevel(previous == null ? "null" : previous === 0 && !review.eligibleLevels.includes(1) ? "" : String(previous));
            setReason(comparison.humanReview?.reason ?? "");
            setEditing(true);
          }}>
            Update human competency grade
          </button>
          <button type="button" className="ui-button" disabled={blocked || needsReload || !review.eligibleLevels.length} onClick={() => void update("ai")}>
            {comparison.aiReview ? "Rerun AI comparison" : "Run AI comparison"}
          </button>
        </div>}
      </>}
      {editing && <form className="space-y-3" onSubmit={(event) => { event.preventDefault(); void update("review"); }}>
        {comparison && <p className="text-body-sm text-muted">Saving updates the existing human evaluation.</p>}
        <div className="grid gap-3 sm:grid-cols-[minmax(12rem,1fr)_2fr]">
          <label className="block space-y-1 text-label-md text-muted">Level
            <select className={field} required value={level} disabled={blocked || needsReload} onChange={(event) => setLevel(event.target.value)}>
              <option value="">Choose a level</option>
              <option value="null">Inconclusive</option>
              {review.eligibleLevels.includes(1) && <option value="0">0 · {levels[0]}</option>}
              {review.eligibleLevels.map((value) => <option key={value} value={value}>{value} · {levels[value]}</option>)}
            </select>
          </label>
          <label className="block space-y-1 text-label-md text-muted">One-line reason
            <input className={field} required maxLength={500} value={reason} disabled={blocked || needsReload} onChange={(event) => setReason(event.target.value)} />
          </label>
        </div>
        <div className="flex flex-wrap gap-2">
          <button className="ui-button ui-button-primary" disabled={blocked || needsReload || !level || !reason.trim()}>
            {comparison || review.reviewStatus === "review_stale" ? "Save updated competency grade" : "Save human competency grade"}
          </button>
          {comparison && <button type="button" className="ui-button" disabled={blocked} onClick={() => setEditing(false)}>Cancel update</button>}
        </div>
      </form>}
      <button type="button" className="text-label-md text-accent hover:underline disabled:opacity-50" disabled={blocked} onClick={() => { setError(""); setNeedsReload(false); setLevel(""); setReason(""); onReload(); }}>Reload review evidence</button>
      {pending && <p role="status" className="text-body-sm text-muted">{pending === "ai" ? "Running AI comparison…" : "Saving the human grade…"}</p>}
      {error && <p role="alert" className="text-body-sm text-error">{error}</p>}
    </section>
  );
}

function AnswerGrade({ url, questionId, onSaved, onBusy }: { url: string; questionId: string; onSaved: () => void; onBusy: (pending: boolean) => void }) {
  const [review, setReview] = useState<AnswerReview>();
  const [score, setScore] = useState("");
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  const inFlight = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    void requestJson<AnswerReview>(`${url}?questionId=${encodeURIComponent(questionId)}`, "Could not load answer review.", {
      cache: "no-store", signal: controller.signal,
    }).then((data) => {
      if (!controller.signal.aborted) setReview(data);
    }).catch((cause: unknown) => {
      if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "Could not load answer review.");
    });
    return () => controller.abort();
  }, [url, questionId, reload]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!review || inFlight.current || !score || !reason.trim()) return;
    inFlight.current = true;
    setSaving(true);
    onBusy(true);
    setError("");
    try {
      const data = await requestJson<{ answer: AnswerReview["answer"] }>(url, "Could not save the human answer grade.", {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "review", questionId, score: Number(score), reason }),
      });
      setReview({ ...review, answer: data.answer });
      onSaved();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save the human answer grade.");
      if (cause instanceof RequestError && cause.status === 409) {
        setReview(undefined);
        setReload((value) => value + 1);
        onSaved();
      }
    } finally {
      inFlight.current = false;
      setSaving(false);
      onBusy(false);
    }
  }

  const answer = review?.answer;
  return (
    <section className="space-y-3 border-t border-outline pt-3" aria-label="Answer review">
      <h4 className={title}>Human answer grade</h4>
      {error && <p role="alert" className="text-body-sm text-error">{error}</p>}
      {!review && (error ? <button className="ui-button" onClick={() => { setError(""); setReload((value) => value + 1); }}>Retry loading answer</button>
        : <p className="text-body-sm text-muted" role="status">Loading answer review…</p>)}
      {review && answer && (answer.humanScore !== null ?
        <GradeComparison human={answer.humanScore} humanReason={answer.humanReason ?? undefined}
          ai={"aiScore" in answer ? answer.aiScore ?? null : null} aiReason={"aiReason" in answer ? answer.aiReason ?? undefined : undefined}
          existingAi={"aiScore" in answer && answer.aiScore != null} provider={"aiProvider" in answer ? answer.aiProvider : undefined}
          model={"aiModel" in answer ? answer.aiModel : undefined} effective={"finalScore" in answer ? answer.finalScore ?? null : null} label="score" />
        : <form className="space-y-3" onSubmit={save}>
          <div className="grid gap-3 sm:grid-cols-[minmax(9rem,1fr)_3fr]">
            <label className="block space-y-1 text-label-md text-muted">Score
              <select className={field} value={score} required disabled={saving} onChange={(event) => setScore(event.target.value)}>
                <option value="">Choose a score</option>
                {review.rubric.criteria.map(({ score }) => <option key={score} value={score}>{score}</option>)}
              </select>
            </label>
            <label className="block space-y-1 text-label-md text-muted">One-line reason
              <input className={field} required maxLength={500} value={reason} disabled={saving} onChange={(event) => setReason(event.target.value)} />
            </label>
          </div>
          <button className="ui-button ui-button-primary" disabled={saving || !score || !reason.trim()}>Save human answer grade</button>
          {saving && <p className="text-body-sm text-muted" role="status">Saving the human grade…</p>}
        </form>)}
    </section>
  );
}

function GradeComparison({ human, humanReason, ai, aiReason, existingAi, staleAi, provider, model, effective, label }: {
  human: number | null; ai: number | null; effective: number | null; existingAi: boolean; staleAi?: boolean;
  humanReason?: string; aiReason?: string; provider?: string | null; model?: string | null; label: "level" | "score";
}) {
  const paired = human !== null && ai !== null;
  const matches = paired && human === ai;
  return (
    <div className="space-y-3 rounded-md border border-outline bg-sidebar p-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-body-sm">
        <p role="status" className="flex items-center gap-1 text-success"><CheckCircle2 size={15} aria-hidden="true" /> Human grade recorded</p>
        {paired && <span className={`inline-flex items-center gap-1 ${matches ? "text-success" : "text-warning"}`}>
          {matches ? "Exact agreement" : <><CircleAlert size={14} aria-hidden="true" /> Disagreement</>}
        </span>}
      </div>
      <dl className="grid gap-3 text-body-sm sm:grid-cols-3">
        <div><dt className="text-muted">Human {label}</dt><dd className="font-mono">{human ?? "Inconclusive"}</dd>
          {humanReason && <dd className="mt-1 break-words">{humanReason}</dd>}</div>
        <div><dt className="text-muted">AI {label}</dt><dd className="font-mono">{existingAi ? ai ?? "Inconclusive" : staleAi ? "Stale comparison" : "No recorded grade"}</dd>
          {aiReason && <dd className="mt-1 break-words">{aiReason}</dd>}
          {(provider || model) && <dd className="mt-1 break-words font-mono text-muted">{[provider, model].filter(Boolean).join(" · ")}</dd>}</div>
        <div><dt className="text-muted">Current effective {label}</dt><dd className="font-mono">{effective ?? "Inconclusive"}</dd></div>
      </dl>
    </div>
  );
}
