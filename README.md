# HeardRight

**HeardRight measures how much of an interview score is lost when speech-to-text mishears you, so you can tell a weak answer apart from a misheard one.**

You record an English interview answer (up to 120 seconds). Two independent speech-to-text engines transcribe it, you fix only the words they got wrong, and the same grader scores both versions: what the machine heard and what you actually said. The report shows the mishearing rate per engine, the key terms that were lost, both scores, and whether the gap is bigger than the grader's own noise.

Live demo: not deployed yet. This repository currently holds the backend API; the web interface is built separately.

## Verify in 2 minutes

1. `npm install && npm run verify`: lint, typecheck, 77 unit and contract tests, production build. No API keys are needed; the providers and the database are replaced by fakes in the tests.
2. `npm run build && npm start`, then open `http://localhost:3000/api/demo/sample`. That is the labelled sample report (`"sample": {"label": "contoh"}`), built by the same rules as a real report. Its transcripts and grader scores are placeholders, not a measurement.
3. `http://localhost:3000/api/health` shows which providers are configured and how much of today's free quota is used. It never prints a key.

## How it works

1. **Session.** `POST /api/sessions` returns an anonymous token. Only its SHA-256 hash is stored.
2. **Two engines.** `POST /api/attempts` validates a 16 kHz mono WAV and sends it to Groq `whisper-large-v3-turbo` (engine A) and Cloudflare Workers AI `@cf/openai/whisper` (engine B) in parallel, 25 s timeout each. If one fails, the attempt continues on the other and is flagged `degraded`. The audio is dropped from memory as soon as both calls return.
3. **Correction.** The user fixes misheard words in engine A's transcript. A guard rejects corrections that look like a rewritten answer (`422 rewrite_suspected`) until the user confirms.
4. **Measure.** Word-level alignment against the corrected text gives the WER per engine, per-word operations for highlighting, and the key terms each engine missed (question rubric terms, up to 10 user terms, every number).
5. **Grade.** The corrected text and the worst engine's transcript are graded 3 times each with the same model, rubric, temperature (0.3) and seeds (11, 22, 33). The backend adds up the rubric parts itself.
6. **Report.** Medians, ranges, the gap and a verdict, up to 3 tips from a fixed rule catalog, and an email template that asks the employer for a human review.
7. **Re-record.** A new attempt with `parentAttemptId` can be compared with its parent: WER change, gap change and terms that are now heard correctly.

```mermaid
flowchart LR
  B[Browser] -->|WAV, text| API[Next.js route handlers on Vercel]
  API --> A[Groq whisper-large-v3-turbo]
  API --> C[Cloudflare whisper]
  API --> G[Groq gpt-oss-120b grader, fallback qwen3.8-27b]
  API --> DB[(Supabase Postgres, RLS)]
```

## Rules (versioned and stored with every result)

| Rule | What it does |
|---|---|
| `norm-v1` | Lowercase, strip punctuation (decimal points kept), split hyphens, expand a fixed list of contractions, number words to digits, `%` = `percent`. |
| `align-v1` | Word-level Levenshtein, every edit costs 1, fixed tie order (match, substitution, deletion, insertion). WER = (S + D + I) / N. |
| `guard-v1` | Flags a correction when more than 35% of the shown words changed, more than 6 words were inserted in a row, or the length changed by more than 30%. |
| `grader-v1` | Rubric 0-10: relevance 0-3, structure 0-3, specificity 0-2, transcript clarity 0-2. The answer sits inside `<answer>` markers and is treated as data; output must match a JSON schema. |
| `gap-v1` | Meaningful only if the median gap is at least 1 point and the lowest "true" score is above the highest "heard" score. A higher "heard" score is reported as `reversed`. |
| `tips-v1` | Ordered rules: full technical term then abbreviation, numbers with units, spell uncommon names, pause before key terms when errors cluster in speech faster than 3.2 words/s, human review when the gap is meaningful, content focus when the engines did fine. No tip ever mentions accent or pronunciation (a unit test enforces it). |
| `email-v2` | Fixed template with company, position, date and the mishearing summary. A word error rate that rounds to 0% is never quoted as a percentage. It is not legal advice. |

## API

All endpoints except `questions`, `demo` and `health` need `Authorization: Bearer <token>`. Errors always look like `{"error": {"code", "message", "details", "retryAfterSec"?}}`, and every 429 carries `retryAfterSec`.

| Method | Path | Notes |
|---|---|---|
| POST | `/api/sessions` | `{consentResearch}` → 201 `{sessionId, token}` |
| GET | `/api/questions` | 8 general interview questions, CDN-cached |
| POST | `/api/attempts` | multipart: `questionId`, `audio`, optional `parentAttemptId`, `userTerms` (JSON array), `webSpeechText`. Honors `Idempotency-Key` for 10 minutes. |
| POST | `/api/attempts/{id}/correction` | `{correctedText, confirmRewrite?}` → alignments, missed terms, flags |
| POST | `/api/attempts/{id}/grade` | optional `{company, position, interviewDate}` for the email. A repeat returns the stored report without calling the grader. |
| GET | `/api/attempts` | the session's 20 most recent attempts, newest first: `{attempts: [{attemptId, questionId, parentAttemptId, status, verdict?, gap?, createdAt}]}` |
| GET | `/api/attempts/{id}` | full report once graded, transcripts before that; both carry `parentAttemptId` for re-recordings |
| GET | `/api/attempts/{id}/compare` | `{parentId, deltaWer, deltaGap, newlyCaughtTerms}` |
| PATCH | `/api/sessions/{id}` | `{consentResearch}`: changes research consent for the whole session, including earlier attempts |
| DELETE | `/api/sessions/{id}` | deletes the session and everything under it |
| GET | `/api/demo/sample` | labelled sample report, uses no quota |
| GET | `/api/health` | provider status, quota use and service mode |
| GET | `/api/cron/cleanup` | daily retention job, called by Vercel Cron with `CRON_SECRET` |

Attempt status moves `transcribed` → `corrected` → `graded` (with a short internal `grading` lock). Any other jump returns `409 invalid_state`. Response shapes are defined with zod in [`src/lib/schemas.ts`](src/lib/schemas.ts).

## Free tier and degradation

Every service runs on a free plan without a credit card. Daily use is counted per provider in `usage_daily`.

| Mode | Trigger | Effect |
|---|---|---|
| `normal` | everything under 80% | two engines, 3 grader runs per version |
| `saver` | any quota at 80% | engine B off when Cloudflare neurons run low, 2 runs per version, grader cache in use |
| `closed` | both grader models (or both engines) at 95% | new attempts get `429 budget_exhausted`; the sample report still works |

The grader switches to the fallback model for a whole attempt, never mid-attempt, when the primary has under 7,000 tokens of per-minute headroom. Provider calls retry once with random jitter on 429 or 5xx, and a 2-minute circuit breaker opens after 3 failures in a row. Rate limits: 5 attempts per hour and 15 per day per hashed IP (override with `HEARDRIGHT_ATTEMPTS_PER_HOUR` and `HEARDRIGHT_ATTEMPTS_PER_DAY`), 20 requests per minute per session. A silent recording is rejected with `422 no_speech_detected` before any engine call, so it uses none of that limit.

## Privacy

- Audio never reaches the database, storage or logs. Only text is kept, and it is deleted 30 days after the last activity.
- IP addresses are stored only as a salted SHA-256 hash, for rate limiting.
- Row Level Security is on for every table with no public policies. Only the server's service key can read or write.
- Logs carry a request id, attempt id, provider, latency and token counts, never transcript text.
- Research metrics come only from sessions that opted in, through the `research_metrics` view, which has no transcript text.
- Turn on Zero Data Retention in the Groq console. Cloudflare Workers AI does not store inputs or train on them.

## Run locally

1. Create a free Supabase project (Southeast Asia, Singapore, to match the `sin1` Vercel region) and run [`supabase/migrations/0001_init.sql`](supabase/migrations/0001_init.sql) in the SQL editor. It creates the 10 tables, the functions, the research view and the question bank.
2. Copy `.env.example` to `.env.local` and fill in your own keys.
3. Install and run:

```bash
npm install
npm run dev
```

The WAV must be PCM 16-bit, mono, 16 kHz, 5 to 120 seconds and at most 4 MB.

## Deploy to Vercel

Import the repository, add the variables from `.env.example` in the project settings, and deploy. Supabase can also be added from the project's Storage tab (Vercel Marketplace): that sets `SUPABASE_URL` and `SUPABASE_SECRET_KEY` for you, and the migration still has to be run once in the Supabase SQL editor. `vercel.json` pins functions to `sin1` and schedules the daily cleanup at 20:00 UTC; that daily database query also keeps the free Supabase project from pausing.

## What's real vs mocked

| Part | Status |
|---|---|
| Rules (`norm`, `align`, `guard`, `gap`, `tips`, `email`), WAV validation | Real, covered by unit tests |
| Endpoints, state machine, idempotency, rate limits, quota modes, fallback model | Real, covered by contract tests with fake providers and an in-memory database |
| Groq and Cloudflare calls, Supabase queries | Real code, not yet run against the live services |
| Sample report (`/api/demo/sample`) | Placeholder transcripts and scores, labelled `contoh`. To be replaced by a real team recording. |

## Honest limits

- No measured numbers yet: engine accuracy, grader consistency and the guard thresholds still need the golden-set run.
- The grader simulates transcript-based scoring. It does not reproduce HireVue, TestGorilla or any other vendor's algorithm.
- English answers only.
- The circuit breaker and the per-minute token snapshot live in one function instance, not shared across instances.

## Tests

`npm test` runs 112 tests: normalization, alignment and WER (known S/D/I, empty transcript, identical text), every guard threshold exactly at and just above the limit, the gap verdicts including saver mode, the tip catalog and email template, engine-disagreement hints, the WAV validator including silent recordings, contract tests for every endpoint with provider success, 429, 500 and timeout, and the client helpers (WAV encoder, term chips, consent drafts, EN/ID dictionary parity).
