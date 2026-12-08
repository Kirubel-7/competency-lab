"use client";

import { CircleAlert, ListChecks, Play, Save } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { z } from "zod";
import type { PackageMetadata } from "./assessment/package-metadata";
import { RequestError, requestJson } from "./request-json";

type Objective = {
  id: string;
  packageId: string;
  name: string;
  description: string;
  requirements: unknown;
};

const mappingSchema = z.object({
  goal: z.string().optional(),
  competencies: z.array(z.object({
    competencyId: z.string(),
    targetLevel: z.number().int().min(1).max(5),
    justification: z.string().optional(),
  })),
  missingCompetencies: z.array(z.string()),
  coverage: z.enum(["sufficient", "insufficient"]),
});

const languagesSchema = z.object({ previousLanguages: z.array(z.string().min(1)).min(1) });
type SavedProfile = { id: string; learnerType: string; background: unknown; createdAt: string };
type Operation = "map" | "save" | "start";

export const secondaryButton = "ui-button gap-2 rounded-[6px] bg-elevated px-4 py-2 text-label-lg hover:bg-raised";
const field = "ui-field block w-full rounded-[6px] bg-sidebar px-4 py-2 text-body-md font-normal disabled:cursor-not-allowed disabled:opacity-60";
const panel = "flex min-w-0 flex-col gap-4 rounded-lg border border-outline bg-panel p-6";
const heading = "text-[18px]/6 font-semibold tracking-[-0.2px]";
const err = "rounded-[6px] border border-outline bg-error-surface px-3 py-2 text-body-sm text-error-surface-ink";
const dateFormat = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "Africa/Nairobi" });
const proficiencyLabels = ["No demonstrated ability", "Recall", "Understanding", "Application", "Reasoning", "Transfer"];

export default function ObjectiveSetup({ selectedPackage, onBusyChange, checkSubject }: {
  selectedPackage?: PackageMetadata;
  onBusyChange: (busy: boolean) => void;
  checkSubject: () => Promise<boolean>;
}) {
  const router = useRouter();
  const [objectives, setObjectives] = useState<Objective[]>([]);
  const [objectiveId, setObjectiveId] = useState("");
  const [goal, setGoal] = useState("");
  const [readState, setReadState] = useState<"loading" | "ready" | "error">("loading");
  const [retry, setRetry] = useState(0);
  const [objectiveMessage, setObjectiveMessage] = useState("");
  const [objectiveError, setObjectiveError] = useState("");
  const [profiles, setProfiles] = useState<{ objectiveId: string; items: SavedProfile[]; error?: boolean }>();
  const [learnerType, setLearnerType] = useState("");
  const [languages, setLanguages] = useState("");
  const [profileId, setProfileId] = useState("");
  const [profileError, setProfileError] = useState("");
  const [startError, setStartError] = useState("");
  const [pending, setPending] = useState<Operation | null>(null);
  const lock = useRef<Operation | null>(null);
  const packageId = selectedPackage?.id;
  const objective = objectives.find(({ id }) => id === objectiveId);
  const mapping = objective && mappingSchema.safeParse(objective.requirements).data;
  const coverageReady = mapping?.coverage === "sufficient" && mapping.competencies.length > 0 && !mapping.missingCompetencies.length;
  const previousLanguages = languages.split(/[,\n]/).map((language) => language.trim()).filter(Boolean);
  const languagesValid = previousLanguages.length > 0 && previousLanguages.length <= 30 && previousLanguages.every((language) => language.length <= 80);
  const savedProfiles = profiles?.objectiveId === objectiveId ? profiles : undefined;
  const supportedProfiles = savedProfiles?.items.flatMap((profile) => {
    const background = languagesSchema.safeParse(profile.background).data;
    return profile.learnerType === "transfer" && background ? [{ ...profile, ...background }] : [];
  }) ?? [];
  const startHint = !selectedPackage ? "Select a subject to start."
    : !objective ? "Select or map a learning objective."
    : !coverageReady ? "Choose an objective with sufficient package coverage."
    : !profileId ? "Select or save a learner profile."
    : "Ready to start your baseline assessment.";

  useEffect(() => {
    if (!packageId) return;
    const controller = new AbortController();
    void requestJson<Objective[]>(`/api/objectives?packageId=${encodeURIComponent(packageId)}`, "Could not load saved objectives.", {
      signal: controller.signal, cache: "no-store",
    }).then((items) => {
      if (controller.signal.aborted) return;
      setObjectives(items.filter((item) => item.packageId === packageId));
      setReadState("ready");
    }).catch(() => {
      if (!controller.signal.aborted) setReadState("error");
    });
    return () => controller.abort();
  }, [packageId, retry]);

  useEffect(() => {
    if (!objectiveId) return;
    const controller = new AbortController();
    void requestJson<SavedProfile[]>(`/api/learner-profiles?objectiveId=${encodeURIComponent(objectiveId)}`, "Could not load saved profiles.", {
      signal: controller.signal, cache: "no-store",
    }).then((items) => {
      if (!controller.signal.aborted) setProfiles({ objectiveId, items });
    }).catch(() => {
      if (!controller.signal.aborted) setProfiles({ objectiveId, items: [], error: true });
    });
    return () => controller.abort();
  }, [objectiveId]);

  function selectObjective(id: string) {
    setObjectiveId(id);
    setLearnerType("");
    setLanguages("");
    setProfileId("");
    setProfileError("");
    setStartError("");
  }

  function begin(operation: Operation) {
    if (lock.current) return false;
    lock.current = operation;
    setPending(operation);
    onBusyChange(true);
    return true;
  }

  function finish() {
    lock.current = null;
    setPending(null);
    onBusyChange(false);
  }

  async function createObjective(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!packageId || !goal.trim() || !begin("map")) return;
    setObjectiveError("");
    setObjectiveMessage("");
    try {
      if (!await checkSubject()) return;
      const result = await requestJson<{ objective: Objective; reused: boolean }>("/api/objectives", "Could not map the objective.", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ packageId, goal: goal.trim() }),
      });
      if (result.objective.packageId !== packageId) throw new Error("The mapped objective does not match the selected subject.");
      setObjectives((items) => [result.objective, ...items.filter(({ id }) => id !== result.objective.id)]);
      selectObjective(result.objective.id);
      setGoal("");
      setObjectiveMessage(result.reused ? "Saved objective matched and selected." : "Objective mapped and selected.");
    } catch (error) {
      setObjectiveError(error instanceof Error ? error.message : "Could not map the objective.");
    } finally {
      finish();
    }
  }

  function pickProfile(id: string) {
    const profile = supportedProfiles.find((item) => item.id === id);
    setProfileId(profile?.id ?? "");
    setLearnerType(profile ? "transfer" : "");
    setLanguages(profile?.previousLanguages.join(", ") ?? "");
    setProfileError("");
    setStartError("");
  }

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!objective || !savedProfiles || learnerType !== "transfer" || !languagesValid || profileId || !begin("save")) return;
    setProfileError("");
    setStartError("");
    try {
      if (!await checkSubject()) return;
      const { profile } = await requestJson<{ profile: SavedProfile }>("/api/learner-profiles", "Could not save the learner profile.", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ objectiveId: objective.id, learnerType, previousLanguages }),
      });
      setProfiles((current) => ({
        objectiveId: objective.id,
        items: [profile, ...(current?.objectiveId === objective.id ? current.items : [])],
      }));
      setProfileId(profile.id);
    } catch (error) {
      setProfileError(error instanceof Error ? error.message : "Could not save the learner profile.");
    } finally {
      finish();
    }
  }

  async function startAssessment() {
    if (!coverageReady || !profileId || !begin("start")) return;
    setStartError("");
    try {
      const { assessment } = await requestJson<{ assessment: { id: string } }>("/api/assessments", "Could not start the baseline assessment.", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ learnerProfileId: profileId }),
      });
      router.push(`/assessments/${encodeURIComponent(assessment.id)}`);
    } catch (error) {
      setStartError(error instanceof Error ? error.message : "Could not start the baseline assessment.");
      if (error instanceof RequestError && error.status === 409) await checkSubject().catch(() => {});
      finish();
    }
  }

  return (
    <div className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-12">
      <section aria-labelledby="calibration-heading" className={`${panel} lg:col-span-7`}>
        <h2 id="calibration-heading" className={heading}>Objective &amp; learner calibration</h2>
        <label className="flex min-w-0 flex-col gap-1 text-label-md">
          Learning objective
          <select className={field} value={objectiveId} disabled={!packageId || !!pending || readState === "loading"}
            onChange={(event) => { selectObjective(event.target.value); setGoal(""); setObjectiveMessage(""); setObjectiveError(""); }}>
            <option value="">{!packageId ? "Select a subject first" : readState === "loading" ? "Loading saved objectives…" : "Choose a saved objective"}</option>
            {objectives.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
          </select>
        </label>
        {packageId && readState === "ready" && objectives.length === 0 && <p className="text-body-sm text-muted">No saved objectives for the current subject.</p>}
        {readState === "error" && <div className={err}>
          <p role="alert">Could not load saved objectives.</p>
          <button className="mt-1 rounded-sm underline" type="button" disabled={!!pending}
            onClick={() => { setReadState("loading"); setRetry(retry + 1); }}>Retry saved objectives</button>
        </div>}
        <form onSubmit={createObjective} className="flex flex-wrap items-end gap-2">
          <div className="flex min-w-40 flex-1 flex-col gap-1">
            <label htmlFor="learning-goal" className="text-label-md">Custom learning objective</label>
            <textarea id="learning-goal" className={`${field} resize-y`} rows={1} maxLength={2000} required
              placeholder="Describe your goal." value={goal}
              aria-describedby="learning-goal-help"
              disabled={!packageId || !!pending || readState === "loading"}
              onChange={(event) => {
                setGoal(event.target.value);
                if (objectiveId) selectObjective("");
                setObjectiveMessage("");
                setObjectiveError("");
              }} />
          </div>
          <button className={secondaryButton} disabled={!packageId || readState === "loading" || !!pending || !goal.trim()}>
            <ListChecks size={16} className="text-accent" aria-hidden="true" />
            {pending === "map" ? "Mapping objective…" : "Map objective"}
          </button>
        </form>
        <p id="learning-goal-help" className="-mt-2 text-body-sm text-muted">Describe what you want to achieve. AI will identify relevant competencies and required proficiency levels.</p>
        {objectiveMessage && <p role="status" className="text-body-sm text-success">{objectiveMessage}</p>}
        {objectiveError && <p role="alert" className={err}>{objectiveError}</p>}
        {objective && (
          <details className="rounded-[6px] border border-outline bg-sidebar px-3 py-2 text-body-sm">
            <summary className="cursor-pointer rounded-sm text-label-lg">Review mapped competencies{mapping ? ` (${mapping.competencies.length})` : ""}</summary>
            <div className="mt-2 space-y-2">
              <p>{objective.description}</p>
              {mapping?.goal && <p className="text-muted">Your goal: {mapping.goal}</p>}
              {mapping?.competencies.length ? <ul className="max-h-48 overflow-y-auto border-t border-outline">
                {mapping.competencies.map(({ competencyId, targetLevel, justification }) => (
                  <li key={competencyId} className="border-b border-outline py-2 last:border-0">
                    <div className="flex flex-wrap justify-between gap-2">
                      <span>{selectedPackage?.competencies.find(({ id }) => id === competencyId)?.name ?? competencyId}</span>
                      <span className="font-mono text-mono-sm text-accent">Level {targetLevel} — {proficiencyLabels[targetLevel]}</span>
                    </div>
                    {justification && <p className="text-muted">{justification}</p>}
                  </li>
                ))}
              </ul> : <p className="text-muted">No mapped competency targets are available.</p>}
            </div>
          </details>
        )}

        <form onSubmit={saveProfile} className="flex flex-col gap-3 border-t border-outline pt-4">
          <div className="space-y-1">
            <h3 className="text-title-md">Learner profile</h3>
            {!objective && <p className="text-body-sm text-muted">Select an objective to configure your learner profile.</p>}
          </div>
          {objective && !savedProfiles && <p role="status" className="text-body-sm text-muted">Loading saved profiles…</p>}
          {savedProfiles?.error && <p role="alert" className={err}>Could not load saved profiles. You can save a new profile below.</p>}
          {supportedProfiles.length > 0 && (
            <label className="flex min-w-0 flex-col gap-1 text-label-md">
              Saved learner profile
              <select className={field} value={profileId} disabled={!!pending} onChange={(event) => pickProfile(event.target.value)}>
                <option value="">Configure a new profile</option>
                {supportedProfiles.map(({ id, previousLanguages, createdAt }) => <option key={id} value={id}>
                  Transfer · {previousLanguages.join(", ")} · {dateFormat.format(new Date(createdAt))}
                </option>)}
              </select>
            </label>
          )}
          <div className="grid grid-cols-1 items-end gap-4 sm:grid-cols-2">
            <label className="flex min-w-0 flex-col gap-1 text-label-md">
              Learner type
              <select className={field} value={learnerType} required disabled={!objective || !!pending}
                onChange={(event) => { setLearnerType(event.target.value); setProfileId(""); setStartError(""); }}>
                <option value="">Choose a type</option>
                <option value="transfer">Transfer learner</option>
                <option disabled>Beginner learner (coming soon)</option>
                <option disabled>Other learner types (coming soon)</option>
              </select>
            </label>
            <label className="flex min-w-0 flex-col gap-1 text-label-md">
              Previous programming languages
              <input className={field} value={languages} placeholder="e.g. C, Rust" required
                aria-describedby="previous-languages-help"
                disabled={!objective || learnerType !== "transfer" || !!pending}
                onChange={(event) => { setLanguages(event.target.value); setProfileId(""); setStartError(""); }} />
            </label>
          </div>
          <p id="previous-languages-help" className="text-body-sm text-muted">Separate multiple languages with commas.</p>
          {learnerType === "transfer" && <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            {!profileId && <button className={secondaryButton} disabled={!!pending || !savedProfiles || !languagesValid}>
              <Save size={15} className="text-accent" aria-hidden="true" />
              {pending === "save" ? "Saving profile…" : "Save learner profile"}
            </button>}
            {profileId && <span role="status" className="text-body-sm text-success">Learner profile ready.</span>}
            {previousLanguages.length > 0 && !languagesValid && <p className="text-body-sm text-warning">Enter up to 30 languages with no more than 80 characters each.</p>}
          </div>}
          {profileError && <p role="alert" className={err}>{profileError}</p>}
        </form>
      </section>

      <section aria-labelledby="coverage-heading" className={`${panel} lg:col-span-5`}>
        <h2 id="coverage-heading" className={heading}>Subject coverage &amp; limitations</h2>
        {selectedPackage ? <SubjectCoverage item={selectedPackage} /> : (
          <p className="text-body-sm text-muted">Select a subject to see which areas are available.</p>
        )}
        <div className="space-y-2 border-t border-outline pt-3">
          <h3 className="font-sans text-label-lg">Objective coverage</h3>
          {!objective ? <p className="text-body-sm text-muted">Coverage is checked against the selected objective.</p> : <>
            {coverageReady ? <p className="text-body-sm text-success">
              The mapping reports sufficient coverage for {mapping.competencies.length} {mapping.competencies.length === 1 ? "competency target" : "competency targets"}.
            </p>
              : <div className="flex items-start gap-2 rounded-[6px] border border-outline bg-warning-surface p-3 text-body-sm text-warning-surface-ink">
                <CircleAlert size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
                <div>
                  <p>{mapping?.coverage === "insufficient" || mapping?.missingCompetencies.length
                    ? "This subject has coverage gaps for the selected objective." : "Objective coverage could not be confirmed."}</p>
                  {!!mapping?.missingCompetencies.length && <ul className="mt-1 list-disc pl-4">
                    {mapping.missingCompetencies.map((name) => <li key={name}>{name}</li>)}
                  </ul>}
                </div>
              </div>}
          </>}
        </div>
        <footer className="mt-auto space-y-2 border-t border-outline pt-4">
          <p id="start-requirements" className="text-body-sm text-muted">{startHint}</p>
          <button type="button" aria-describedby="start-requirements" onClick={startAssessment}
            disabled={!!pending || !coverageReady || !profileId}
            className="ui-button w-full gap-2 rounded-[6px] border-0 bg-accent px-4 py-2 text-label-lg text-accent-ink hover:bg-accent/90">
            <Play size={16} aria-hidden="true" /> {pending === "start" ? "Starting assessment…" : "Start assessment"}
          </button>
          {startError && <p role="alert" className={err}>{startError}</p>}
        </footer>
      </section>
    </div>
  );
}

function SubjectCoverage({ item }: { item: PackageMetadata }) {
  const categories = [...new Set(item.competencies.map(({ category }) => category))].sort();
  const uncovered = item.competencies.length - item.coveredCompetencies;
  return <div className="space-y-3">
    <div className="space-y-1">
      <h3 className="text-title-md">{item.subject}</h3>
      <p className="text-body-sm text-muted">Available areas: {categories.join(" · ")}</p>
    </div>
    {uncovered > 0 && <p className="text-body-sm text-warning">
      {uncovered} listed {uncovered === 1 ? "competency has" : "competencies have"} no questions in the bank.
    </p>}
  </div>;
}
