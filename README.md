# Competency Lab

Competency Lab is an experimental, local assessment tool. It measures competency against a learning objective, supports independent human review, and uses the evidence to suggest external practice. Later reassessments compare performance against the original assessment. The measurement rules and question banks are experimental and unsuitable for certification or high-stakes decisions.

## Architecture

- Next.js App Router, React and TypeScript provide the interface and server routes. Tailwind CSS, Lucide and Recharts support the interface and charts.
- Zod validates competency package JSON. Drizzle and `better-sqlite3` store versioned packages, assessment evidence, reviews, and coaching reports in SQLite.
- The assessment engine selects questions and calculates demonstrated levels. Sign in with ChatGPT (SIWC) supports AI objective mapping, grading, and coaching. Human review determines the final judgment where recorded.

## Set up a clean clone on Windows

Use Git and PowerShell with Node.js **22.23.4** and npm **10.9.9**, pinned in `package.json` via Volta. Run the following commands from the repository root.

```powershell
npm ci
New-Item -ItemType Directory -Path data -Force | Out-Null
npx drizzle-kit migrate
npx next typegen
```

Drizzle initializes `data/competency.db` on a fresh checkout and applies pending migrations to that same database on later runs. Back up an existing local database before migrating it. `next typegen` creates the local `next-env.d.ts` file and route declarations required by TypeScript and the isolated launcher. The app requires no project `.env` file for this setup.

### Install Sign in with ChatGPT

Install and build the separately licensed DevKit from the repository root.

```powershell
git clone https://github.com/openai/sign-in-with-chatgpt-devkit.git .siwc-devkit
git -C .siwc-devkit checkout --detach 0a36fefeb913055c8c7a1a29b63d82b96b2e841a
Push-Location .siwc-devkit
npm ci
npm run build --workspace @siwc/local
Pop-Location
```

After starting either environment, open **AI Settings**, choose **Connect ChatGPT**, then complete sign-in and allow ChatGPT plan usage in the browser. Choose an available model and click **Save default model**. Connect separately in each environment where you intend to run AI operations. The main environment uses the SDK's per-user credential store and the isolated environment uses its own store. Credential encryption is tied to the current Windows user through DPAPI. Keep both credential stores and AI preferences local.

### Start the main environment

```powershell
npm run dev -- --hostname 127.0.0.1 --port 3000
```

Open [http://127.0.0.1:3000](http://127.0.0.1:3000). For a local smoke test, open **Competency Packages → Import package**, select `packages/javascript-foundations-test-v0.1.0.json`, and submit the form. This synthetic fixture is for development and regression checks. Keep the experimental Python banks local.

### Start the isolated live-test environment

After generating Next.js types and building the DevKit, run the launcher from the repository root.

```powershell
.\scripts\Start-LiveE2E.ps1
```

Open [http://127.0.0.1:3160](http://127.0.0.1:3160). The launcher stages the current application, migrates `data/live-e2e/competency.db`, and imports the synthetic JavaScript fixture on first use. It reuses the isolated assessment history and keeps AI preferences and credentials under `data/live-e2e/`. Use `.\scripts\Start-LiveE2E.ps1 -PrepareOnly` to initialize or refresh that environment without starting a server. Press `Ctrl+C` in the server's terminal to stop it.

### Verify changes

```powershell
npx next typegen
npx tsc --noEmit
npm run lint -- src scripts
```

## Taking an assessment

**Submit & Continue** saves the response, grades it, and opens the next question once the adaptive engine has the required evidence. A saved response can be graded again if grading fails. The submitted count includes explicit **I don't know** responses. Drafts can be recovered after reloading in the same browser tab. Completion still requires an explicit action.

An explicit non-answer starts at zero for that question, bypasses AI grading, remains independently reviewable, and is excluded from answer-level AI–human agreement.

## Competency profiles

The calculation uses experimental thresholds from the exact assessment package. It groups issued answers by competency and exact question level, normalizes scores by rubric maximum, and uses the human score, then the deterministic final score, then the provisional AI score. A level needs at least `minQuestionsPerCompetency` graded answers **at that level** and a mean of at least `strongAnswerThreshold`. The highest supported level is reported. A sufficiently sampled level at or below `weakAnswerThreshold` shows weakness at that tested level. Calculated level 0 requires demonstrated weakness at Level 1 and no supported positive level. Otherwise, a result with no supported level has no measured level or numeric target gap. Prerequisites without an objective target use level 1 for comparison.

For a completed assessment, use `GET /api/assessments/{id}/profile`. To review independently, add `?view=review&competencyId=...` to retrieve the answers, questions and rubrics without prior grades. Use `PATCH` with `{"action":"ai","competencyId":"..."}` to request an independent AI grade, or with `{"action":"review","competencyId":"...","revision":"...","level":2,"reason":"..."}` to record a human decision using the revision from the blind review. AI grades can select a supported tested level, 0 under the foundational weakness rule, or null for an inconclusive result. The human decision sets the final level and can select a sufficiently sampled tested level, 0 when the reviewer judges that sufficient Level 1 evidence demonstrates foundational weakness, or null. AI conclusions remain separate and are shown only after human review. An AI grade that falls outside the current rules is stale. If an answer review changes the evidence, the affected competency review becomes stale and needs confirmation against the new evidence.

## Reassessment and assessment history

From a completed baseline's results, choose **Reassess full diagnostic** or select weaknesses in its current coaching report. Open **Assessment history** to resume attempts and find the original baseline and later results.

Reassessment uses the original profile and package version. It matches the level, difficulty, and sample count of each sufficiently sampled baseline level. It excludes questions already issued or reserved in that package version and reports which competencies lack comparable evidence or questions.

Results compare the latest provisional or reviewed levels for both attempts. Undetermined levels stay blank in the chart and produce an insufficient-evidence comparison. Grading agreement counts exact matches among paired numeric AI and human grades.

## Coaching evidence

Coaching can prescribe focused practice from sufficiently sampled weakness at a relevant tested level while overall proficiency remains undetermined. A specific documented difficulty in a sufficiently sampled mixed band can also support practice. Evidence limitations list where further assessment is needed. The Coach receives only graded, issued questions with their learner responses, scoring criteria, effective grades and explanations. It must cite eligible attempted responses for each practice need. An explicit non-answer contributes to measurement and cannot serve as evidence of a specific misconception.

Saved reports are tied to the effective evidence and the coaching policy. Regeneration saves a new report and retains prior reports. Targeted reassessment still requires a current report and enough unseen questions at matching levels and difficulties. A targeted run can proceed with an undetermined baseline level, which stays undetermined in the comparison.

## Security, platform and licensing

- Run on the loopback interface for local, single-user use. The app lacks app-level user authentication and per-user data isolation. SIWC and AI objective creation currently require Windows development mode, and live AI workflows depend on account eligibility, consent and model access.
- **AI operations can transmit learner evidence to the provider.** Objective mapping sends the learning goal and competency catalog. Grading and coaching can send questions, rubrics, learner responses, and evaluation evidence. Use the synthetic fixture for shared testing and keep real learner records, local databases, credentials and backups out of commits and pull requests.
- The DevKit is installed separately and excluded from this repository. Its license limits use and redistribution to qualifying noncommercial purposes and requires separate permission for commercial use. ChatGPT service access is governed separately. Competency Lab has no open-source license at this stage. [Pinned DevKit license](https://github.com/openai/sign-in-with-chatgpt-devkit/blob/0a36fefeb913055c8c7a1a29b63d82b96b2e841a/LICENSE)

## Contributing

1. Update your local `main` from the collaboration remote and run `git switch -c feature/short-description`.
2. Make a focused change, run the checks above, and verify the affected workflow with synthetic data.
3. Push the feature branch and open a pull request into `main`. Describe the change, its verification, and any migration or setup impact. Keep screenshots with learner data, secrets and private assessment content out of the pull request.
