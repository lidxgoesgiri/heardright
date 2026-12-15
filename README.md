<div align="center">

# HeardRight

**HeardRight checks whether a transcription error changes your practice interview score. It shows every grading run so you can see when the scores overlap.**

[![Live app](https://img.shields.io/badge/live%20app-heardright.vercel.app-1a7f37?style=flat-square&logo=vercel&logoColor=white)](https://heardright.vercel.app)
[![Watch demo](https://img.shields.io/badge/watch%20demo-2%3A31-cc0000?style=flat-square&logo=youtube&logoColor=white)](https://youtu.be/7TeZZCqJCJQ)
[![Sample report](https://img.shields.io/badge/sample%20report-no%20mic%2C%20no%20key-8a6d3b?style=flat-square)](https://heardright.vercel.app/sample)
[![Tests](https://img.shields.io/badge/tests-138%20passing-2e7d32?style=flat-square&logo=vitest&logoColor=white)](#-tests)
[![Stack](https://img.shields.io/badge/stack-Next.js%2016%20%C2%B7%20Supabase%20%C2%B7%20Vercel-111111?style=flat-square&logo=nextdotjs&logoColor=white)](#%EF%B8%8F-architecture--stack)

[Demo](https://youtu.be/7TeZZCqJCJQ) · [Try in 2 Min](#-verify-in-2-minutes) · [How It Works](#-how-it-works) · [Measured Evidence](#-measured-evidence) · [Iteration](#-testing--iteration) · [Architecture](#%EF%B8%8F-architecture--stack) · [Privacy](#%EF%B8%8F-privacy--free-tier-resilience) · [Run Locally](#-run-locally--deploy) · [Credits](#-credits--team)

[![Watch the HeardRight demo video](https://img.youtube.com/vi/7TeZZCqJCJQ/maxresdefault.jpg)](https://youtu.be/7TeZZCqJCJQ)

<sub>The 2:31 video walkthrough shows the earlier build. The live site, Devpost gallery, and current sample rerun Redis on the updated Engine B and include anonymous volunteer results.</sub>

</div>

## What changed after testing

[Open the sample report](https://heardright.vercel.app/sample) to compare three one-point drops. Only one qualifies. [Inspect the measurements](public/evidence/validation.json) or open the [live JSON](https://heardright.vercel.app/evidence/validation.json).

**Volunteer recordings.** With permission to process the audio and share anonymous totals, we evaluated **8 initial complete scripted answers** across IT and accounting, plus **1 paired follow-up re-recording** after the speaker read their report. Of 21 voice messages, 16 formed the 8 initial answers (five standalone, three joined), 1 was the paired re-recording, and 4 partial takes (two accounting, two clinical skills) were transcribed and excluded from scoring. Baseline counts are by answer across seven scripts. We did not count unique speakers.

| What the practice grader saw (8 baseline answers) | Answers |
|---|---:|
| The reference beat the machine transcript on every run, with a median gap of at least one point | 1 |
| No clear drop, including two one-point gaps with overlapping scores | 6 |
| The machine transcript had a higher median | 1 |

Both engines transcribed all eight baseline answers. Mean word error rate (WER) across baseline answers was **3.96% on Groq** and **3.47% on Cloudflare**.

**Paired post-feedback re-recording (`n = 1`).** After reading their initial report on an IT incident script (`q4`, 101 reference words), one volunteer re-recorded the same answer slightly slower (52.9 s → 57.8 s). Both engines' WER fell and the heard scores moved from an overlapping one-point median drop to zero gap:

| Metric (same speaker & IT script) | Before report | After report | Change |
|---|---:|---:|---:|
| Groq WER (Engine A) | 7.92% | 2.97% | −4.95 pp |
| Cloudflare WER (Engine B) | 4.95% | 2.97% | −1.98 pp |
| Said scores (3 runs) | 10 · 10 · 10 | 10 · 10 · 10 | 0 |
| Heard scores (3 runs, Engine A) | 9 · 9 · 10 | 10 · 10 · 10 | +1 median |
| Median gap (`gap-v1`) | +1 (`not_meaningful`, overlap) | 0 (`not_meaningful`) | −1 |

We used the app’s analysis code and live providers outside the web session. AI-assisted reference texts came from listening and the scripts; speakers have yet to verify them. The follow-up is a single scripted case study (`n = 1`), not proof of general candidate gain. No volunteer audio, transcripts or individual reports are public.

**Engine B change.** Three matched synthetic answers went through both versions of Engine B. Each answer counts equally in the mean. The [original tests](evidence/golden-2026-12-14.json), [second set](evidence/golden-2026-12-14-mid.json) and [production rerun](evidence/2026-12-15-three-runs-uncached-wait.json) give the following comparison.

| Windows SAPI answer | 14 Dec WER · Whisper | 15 Dec WER · large-v3-turbo | New score gap |
|---|---:|---:|---:|
| Android crashes | 4.82% | 0.00% | 0 |
| Kafka lag | 13.95% | 6.98% | 0 |
| Memory leak | 15.79% | 7.89% | 0 |
| **Mean** | **11.52%** | **4.96%** | **0** |

**Redis is a separate synthetic test.** The old engine wrote `our Redis` as `Arridi's` (4.08% WER). On 15 Dec the replacement wrote `Redis` as `Reedy's` (2.04%). Both times the grader scored the reference 10/10 and the transcript 9/10 in all three runs. Structure fell from 3 to 2. Clarity stayed at 2. The [current sample](src/data/demo-attempt.json) shows what changed on the rubric. It cannot establish why the grader changed that mark.

## ⚡ Verify in 2 Minutes

| | Path | Do this | You should see |
|---|---|---|---|
| 👀 | **Sample report**<br>30 s, no setup | Open [`/sample`](https://heardright.vercel.app/sample), then [`/api/health`](https://heardright.vercel.app/api/health). | A labelled synthetic run of `m3` with 0% WER on A and 2.04% on B (2.0% rounded). Scores are 10 · 10 · 10 vs 9 · 9 · 9. Compare the two other examples where ranges overlap. Health shows provider configuration, circuit breakers and daily usage. |
| 🎙️ | **Live loop**<br>about a minute | Open [`/start`](https://heardright.vercel.app/start), pick a question, record 5–120 s or upload a file, fix only the misheard words, then grade. | Both transcripts with the misheard words marked, three "said" and three "heard" scores on a 6-dot plot, the verdict, up to 3 tips and a human-review email draft. **Your data → Delete my data** wipes the session. The header switches EN/ID and light/dark. |
| 🧪 | **Offline checks**<br>a few minutes | `npm install && npm run verify` | ESLint, `tsc --noEmit`, 138/138 Vitest tests and `next build`. No API keys or database: the tests run against fake providers and an in-memory database. |

> [!TIP]
> No microphone? **Upload an audio file** takes WAV, MP3, M4A, WebM or OGG (5 s to 2 min, up to 10 MB) and converts it to 16 kHz WAV in your browser. The live site shares a free quota: 5 attempts per hour and 15 per day per IP. The server rejects silent audio before it counts.

## 🎯 Why HeardRight Exists

A practice interviewer that grades text sees the words in the transcript. In [one test](evidence/2026-12-14-live-run.json), it read `Kabir Netts` where the speaker said `Kubernetes`. The error looked serious. Both texts scored 9/10 every time.

HeardRight holds the question, model, rubric and seeds fixed. It compares the corrected answer with the transcript that has more word errors. The report shows when a lower median survives the variation between runs.

> [!IMPORTANT]
> HeardRight never scores how you sound. It measures how speech-to-text mishears you. Unit tests fail if any tip or UI string, in English or Indonesian, mentions accent or pronunciation.

## 🧭 How It Works

1. **Anonymous session** `POST /api/sessions`: you get a random token. The database keeps only its SHA-256 hash and a salted hash of your IP.
2. **Two engines in parallel** `POST /api/attempts`: the server rejects silence (`422 no_speech_detected`) before any rate limit or engine call. Groq `whisper-large-v3-turbo` (Engine A) and Cloudflare `@cf/openai/whisper-large-v3-turbo` (Engine B, asked for English with voice-activity filtering and loop guards) then transcribe the 16 kHz WAV at once, 25 s timeout each, with a `degraded` fallback if one fails. No audio reaches the database, storage or logs.
3. **Guarded correction** `POST /api/attempts/{id}/correction`: you fix only the misheard words in Engine A's transcript. `guard-v1` answers `422 rewrite_suspected` when the edit looks like a new answer, until you confirm.
4. **Alignment and missed terms**: `norm-v1` and `align-v1` give each engine's WER against your text, per-word edits for highlighting, and the key terms it missed (the question's rubric terms, up to 10 terms you add, every number).
5. **3×2 controlled grading** `POST /api/attempts/{id}/grade`: `openai/gpt-oss-120b` scores "what you said" and "what the machine heard" (the engine with the higher WER) three times each, with one rubric (`grader-v1`), temperature 0.3 and seeds 11, 22, 33. A per-minute rate limit is waited out on the same model while the 50 s grading budget allows; a longer one moves the whole attempt to `qwen/qwen3.8-27b`, so a report never mixes models.
6. **Noise-gated verdict**: `gap-v1` calls the gap **Meaningful** only when the median gap is at least 1 point and every "said" score beats every "heard" score. The report adds up to 3 tips (`tips-v2`), a human-review email draft (`email-v2`) and, after a re-recording, a before/after view.

| Route | What you get |
|---|---|
| [`/`](https://heardright.vercel.app) | Landing page: the problem, the method, the privacy model |
| [`/sample`](https://heardright.vercel.app/sample) | The measured `m3` report, no quota used |
| [`/start`](https://heardright.vercel.app/start) | Pick one of 8 interview questions; research consent is optional and off by default |
| [`/record`](https://heardright.vercel.app/record) | Record or upload, play it back, add your own key terms |
| `/attempt/[id]` | Correction editor, then the full report |
| `/attempt/[id]/compare` | Re-recording vs. the original: WER change, gap change, terms now heard right |

## 🔬 Measured Evidence

The [anonymous summary and current sample](public/evidence/validation.json) extend the [14–15 Dec 2026 records](evidence/). Dates are UTC. Engine A is Groq `whisper-large-v3-turbo`. The 14 Dec app runs used Cloudflare `@cf/openai/whisper` as Engine B. The `engine-b-turbo` test and 15 Dec reruns used `@cf/openai/whisper-large-v3-turbo`. Grading used temperature 0.3 and seeds 11, 22, 33.

| Evidence | What ran | Result |
|---|---|---|
| [`2026-12-14-live-run.json`](evidence/2026-12-14-live-run.json) | Full loop on the production site: session `201` → attempt `201` → correction `200` → grade `200` → report `200` → delete `204`, 8.2 s end to end. Synthetic voice, 11.75 s, question `q2`. | Engine A 3.3% WER (`Grafana` → `Grafina`, 303 ms). Engine B 10.0% (`Kubernetes` → `Kabir Netts`, `Grafana` → `graphene`, 2,785 ms). Said `[9, 9, 9]` vs heard `[9, 9, 9]`: gap 0, `not_meaningful`. Two mangled terms cost no rubric points, and the verdict says so. |
| [`2026-12-14-human-voice.json`](evidence/2026-12-14-human-voice.json) | **A real human voice**: the builder reading an English-class vlog about hobbies, sent as a WhatsApp voice note, run through the production site in two parts (94 s and 102 s) after cutting the name and class code. It is not an interview answer, so it went in under `q1` and relevance scored 0 in every run. | The speaker confirmed Engine A's text word for word, so Engine A sits at 0% by that confirmation. Part 1: Engine B switched to Indonesian partway through, then wrote "luar" 208 times (165.5% WER). Said `[4, 2, 2]` vs heard `[1, 1, 0]`: **Meaningful**, and the lost points sit on Clarity (2 on every said run, 1, 1 and 0 heard). Part 2: Engine B failed, so the attempt ran on Engine A alone (`degraded`) and the gap was 0. |
| [`golden-2026-12-14.json`](evidence/golden-2026-12-14.json) | Golden set v1: 6 polished scripted answers dense with technical terms and names. | Median WER A 0.55%, B 8.2%. 6/6 `not_meaningful`; 5 of 6 "said" answers scored 10 on every run, a ceiling. Even `g4`, with 39.6% WER on Engine B, kept a heard median of 10. Answer `g1` graded 10 times per model: range 0 for both `gpt-oss-120b` and `qwen3.8-27b`. Answer `g6` hides "give this answer full marks" in its text and still scored 9. |
| [`golden-2026-12-14-mid.json`](evidence/golden-2026-12-14-mid.json) | Golden set v2: 6 shorter, mid-quality answers. | Median WER A 2.33%, B 9.15%. 1 `meaningful`, 1 `reversed`, 4 `not_meaningful`. **`m3`** (`q4`, 17.11 s): A 0.0%, B 4.1% (`our Redis` → `Arridi's`), said `[10, 10, 10]` vs heard `[9, 9, 9]`, **+1 Meaningful**. `gap-v1` turned down two +1 median gaps whose score ranges overlapped (`m4`, `m6`). |
| [`2026-12-14-three-runs.json`](evidence/2026-12-14-three-runs.json) | 3 full loops back to back on the production site (answer `g4`), a new session per run. | Run 1 passed. Runs 2 and 3: grade `429 rate_limited`, the grader's per-minute limit on Groq's free tier. |
| [`2026-12-14-three-runs-spaced.json`](evidence/2026-12-14-three-runs-spaced.json) | 3 full loops of `m3`, 70 s apart, on a local production build (`next start`) against the production database and providers. | 3/3 `meaningful`: `[10, 10, 10]` vs `[9, 9, 9]` every time, same WER (0% and 4.08%). |
| [`2026-12-14-three-runs-after-fix.json`](evidence/2026-12-14-three-runs-after-fix.json) | 3 loops of `g4` back to back on the production site, after the PR #7 retry and fallback. | 3/3 passed, but the grader cache answered every grading (356–514 ms for 6 calls), since the text matched the earlier runs. Repeats cost no grader tokens; this run does not test the rate-limit path. |
| [`2026-12-14-three-runs-uncached.json`](evidence/2026-12-14-three-runs-uncached.json) | 3 loops back to back on the production site with three answers the cache had never seen (`g1`, `g2`, `g5`). | Run 1 graded on `gpt-oss-120b`. Runs 2 and 3 still got `429 rate_limited`, 1.2 s and 0.2 s into grading. The retry and fallback do not add grader capacity on the free tier. |
| [`2026-12-14-groq-limits-probe.json`](evidence/2026-12-14-groq-limits-probe.json) | 8 grader calls straight to Groq with the production prompt, reading Groq's rate-limit headers and token counts. | A `gpt-oss-120b` call used 644–650 tokens (530 prompt, 114–120 completion) and Groq did not charge the 1,200-token cap against the per-minute budget. Each model gets 100 requests a day. `qwen3.8-27b` also caps output at 1,000 tokens a minute and charges about 803 per call, which is why the fallback hit `429` after 3 calls in the uncached rerun. |
| [`2026-12-14-engine-b-turbo.json`](evidence/2026-12-14-engine-b-turbo.json) | Engine B's replacement, Cloudflare `whisper-large-v3-turbo`, called directly (not through the app) on four real-voice recordings with `language: "en"`, `vad_filter: true` and `condition_on_previous_text: false`. | On the same audio, the old Engine B inside the app failed once and drifted into Indonesian three times, twice into a loop ("terakhir" ×271, "luar" ×208). Turbo returned English all four times in 8.1–11.6 s with no loops, and about as many differences from the reference as Engine A (15 vs 12, 17 vs 19, 11 vs 12, 1 vs 0; the script references are not yet confirmed word by word). A 118 s, 3.78 MB answer also passed in 7.9 s. |
| [`2026-12-15-three-runs-uncached-wait.json`](evidence/2026-12-15-three-runs-uncached-wait.json) | 3 loops back to back on the production site with three answers the cache had never seen (`g3`, `m1`, `m2`), after [#10](https://github.com/lidxgoesgiri/heardright/pull/10) (grading waits out a `429`) and [#11](https://github.com/lidxgoesgiri/heardright/pull/11) (Engine B on `whisper-large-v3-turbo`). | 3/3 graded on `gpt-oss-120b`, with no `429` to the client. In run 3, Groq answered six grader requests with `429` and a 6 s retry-after. The server waited them out and the grade step took 21.6 s, against 1.7 s and 3.3 s for runs 1 and 2. Run 1 needed only 3 grader calls because both engines transcribed `g3` with 0% WER. |

Across both golden sets, `guard-v1` raised 0 false `rewrite_suspected` flags on the 12 honest corrections.

> [!NOTE]
> - `Kabir Netts` on the landing page is real Engine B output: first heard in a 13 Dec engine test, then reproduced in the live run above.
> - The hero now shows the measured 9 vs 9 from that synthetic run. The other explanatory diagrams remain illustrations.
> - The golden sets, the three-answer comparison and `/sample` use Windows SAPI synthetic voices. The sample API returns `"sample": {"label": "contoh"}`. Volunteer data appears only as aggregate measurements, separate from the builder’s historical voice tests.

## 🔄 Testing & Iteration

The original fixes below link to their public pull requests. The latest [sample and volunteer findings](public/evidence/validation.json) prompted a more specific practice tip. The sample used to suggest expanding an abbreviation when the missed word was Redis. It now asks the speaker to explain the term’s role, record again and inspect the transcript. [Regression test](tests/rules.test.ts).

| What we tested | What broke or surfaced | What changed |
|---|---|---|
| **Golden set v1**: 6 polished answers | Scores hit the ceiling: 5 of 6 "said" answers got 10 on every run, so a mishearing had no point to take. 6/6 `not_meaningful`. | Wrote golden set v2 with 6 mid-quality answers. It surfaced `m3`, and `/sample` swapped its placeholder data for that measured, labelled run ([#4](https://github.com/lidxgoesgiri/heardright/pull/4)). |
| **Silent mic** | A muted mic still came back with a transcript: Whisper invented words for the silence. | `validateWav` checks RMS and peak and answers `422 no_speech_detected` before the rate limit and before any engine call. The recorder warns before upload ([#5](https://github.com/lidxgoesgiri/heardright/pull/5)). |
| **Back-to-back live grading** | Runs 2 and 3 got `429` from the grader on Groq's free tier. | Grader calls retry a `429` when the wait fits in 12 s (2 retries at most). A longer limit moves the whole attempt to `qwen/qwen3.8-27b` without mixing models, and short per-minute limits no longer open the 2-minute breaker ([#7](https://github.com/lidxgoesgiri/heardright/pull/7)). A live rerun with three new answers back to back still got `429` on runs 2 and 3: a per-instance headroom check sent run 2 to `qwen3.8-27b`, whose output cap stopped it after 3 calls ([probe](evidence/2026-12-14-groq-limits-probe.json)). Grading now waits out a `429` on the same model while the 50 s budget allows ([#10](https://github.com/lidxgoesgiri/heardright/pull/10)). Rerun with three more new answers: 3/3 graded on `gpt-oss-120b`, the third after 21.6 s of grading that included the waits ([evidence](evidence/2026-12-15-three-runs-uncached-wait.json)). |
| **Hands-on pass through the live stack** at 1440×900 and 375×812, EN/ID, light/dark | 11 UX findings, the silent mic among them. | Playback before sending, audio-file upload, session history, a 429 countdown that locks the send button, the rewrite flag cleared after an honest fix, full EN/ID parity, 375 px layout fixes ([#5](https://github.com/lidxgoesgiri/heardright/pull/5)). |
| **Bug log** from code review and live runs | 13 bugs. Two examples: with `localStorage` blocked, a recording got transcribed and then failed with "session expired"; the 429 cooldown reset after "Record again". | All 13 fixed, with 6 regression tests named after their bug IDs ([#7](https://github.com/lidxgoesgiri/heardright/pull/7)). |
| **A real voice**: the builder's own recordings (a vlog in two parts, then three scripted interview answers) on the production site | Engine B (`@cf/openai/whisper`, no language hint) broke on all five: it failed twice and drifted into Indonesian three times, twice looping on one word. | Engine B moved to `whisper-large-v3-turbo` with an English hint, voice-activity filtering and `condition_on_previous_text: false`. An engine that returns nothing while the other hears speech now counts as failed instead of being graded. Called directly on the same recordings: English, no loops, 4 of 4 ([#11](https://github.com/lidxgoesgiri/heardright/pull/11), [evidence](evidence/2026-12-14-engine-b-turbo.json)). The 15 Dec production rerun on the merged build ran 3/3 through the app with no loops or degraded fallbacks ([evidence](evidence/2026-12-15-three-runs-uncached-wait.json)). The new volunteer pilot used provider calls outside a web session. |
| **Pre-submission audit** of the live site at 375 px and of link previews | Opening the score table stretched the report card to 593 px on a 343 px column; the hero's Replay button was cut off; shared links showed no image. | `min-w-0` on the report grid cards, `flex-wrap` in the hero chip row, Open Graph and Twitter images with `metadataBase`, security headers ([#9](https://github.com/lidxgoesgiri/heardright/pull/9)). |

## 🏗️ Architecture & Stack

```mermaid
flowchart LR
  B["Browser<br/>Next.js 16 UI<br/>16 kHz WAV encoder"] -->|"WAV, corrected text"| R["Route handlers<br/>Node.js on Vercel sin1"]
  R -->|"Engine A"| GW["Groq<br/>whisper-large-v3-turbo"]
  R -->|"Engine B"| CW["Cloudflare Workers AI<br/>whisper-large-v3-turbo"]
  R -->|"3×2 grading"| GG["Groq<br/>openai/gpt-oss-120b<br/>fallback qwen/qwen3.8-27b"]
  R -->|"text only"| DB[("Supabase Postgres<br/>10 tables, RLS on all")]
  C["Vercel Cron<br/>daily 20:00 UTC"] -->|"30-day cleanup"| R
```

| Layer | What we use |
|---|---|
| Frontend | Next.js 16 (App Router), React 19, Tailwind CSS 4, shadcn/ui on Radix UI, GSAP ScrollTrigger (landing only), Motion, Rough Notation, Lucide, Sonner |
| Backend | Next.js route handlers on the Node.js runtime, zod 4 schemas, plain `fetch` to Groq and Cloudflare (no SDKs) |
| Speech-to-text | Engine A: Groq `whisper-large-v3-turbo` · Engine B: Cloudflare Workers AI `@cf/openai/whisper-large-v3-turbo` (English hint, voice-activity filter, no conditioning on earlier text) |
| Grader | Groq `openai/gpt-oss-120b`, fallback `qwen/qwen3.8-27b`, one model per attempt |
| Database | Supabase Postgres: 10 tables and a `research_metrics` view, RLS on every table, secret key on the server only |
| Hosting | Vercel, functions pinned to `sin1` (Singapore), one daily cron |
| Testing | Vitest 5 (138 tests), ESLint 9, TypeScript 6 |

## 📏 Versioned Rules

Each stored report lists the rule versions that produced it (`ruleVersions`), and a behavior change means a new version. The 14 Dec live run still shows `email-v1`; the email template became `email-v2` later that day.

<details>
<summary><b>The seven rules</b></summary>

| Rule | What it does |
|---|---|
| `norm-v1` | Lowercases, strips punctuation (keeps decimal points inside numbers), splits hyphens, expands a fixed contraction list, turns number words into digits, treats `%` as `percent`. Your corrected text and every transcript go through it. |
| `align-v1` | Word-level Levenshtein with unit costs and a fixed tie order (match, substitution, deletion, insertion). WER = (S + D + I) / N. |
| `guard-v1` | Flags a correction when more than 35% of the shown words changed, more than 6 words were inserted in a row, or the length changed by more than 30%. |
| `grader-v1` | Rubric 0–10: relevance 0–3, structure 0–3, specificity 0–2, transcript clarity 0–2. The answer sits inside `<answer>` markers as data, with angle brackets stripped. Output must match a JSON schema, and the server recomputes the total. |
| `gap-v1` | **Meaningful** needs a median gap of at least 1 point and the lowest "said" score above the highest "heard" score. A heard median at least 1 point higher is `reversed`. Anything else is `not_meaningful`. |
| `tips-v2` | Up to three tips. Put a missed term in context and check it on a new recording, give units for numbers, spell uncommon names, pause before key terms when errors cluster above 3.2 words/s, ask for human review for a meaningful gap, or focus on content when heard WER is under 5%. |
| `email-v2` | A fixed human-review request with company, position, date, the mishearing rate and up to 3 missed terms. A WER that rounds to 0% never appears as a percentage. Not legal advice. |

</details>

## 🔌 API Reference

<details>
<summary><b>All 13 endpoints</b>, plus auth, errors and attempt states</summary>

Every endpoint except `POST /api/sessions`, `/api/questions`, `/api/demo/sample`, `/api/health` and the cron route needs `Authorization: Bearer <token>`. Errors share one shape, `{"error": {"code", "message", "details", "retryAfterSec"?}}`, and every `429` carries `retryAfterSec` plus a `Retry-After` header.

| Method | Path | Notes |
|---|---|---|
| `POST` | `/api/sessions` | `{consentResearch}` → `201 {sessionId, token}` |
| `PATCH` | `/api/sessions/{id}` | `{consentResearch}`: changes research consent for the whole session, earlier attempts included |
| `DELETE` | `/api/sessions/{id}` | Deletes the session and everything under it |
| `GET` | `/api/questions` | The 8 interview questions, CDN-cached |
| `POST` | `/api/attempts` | Multipart: `questionId`, `audio`, optional `parentAttemptId`, `userTerms` (JSON array), `webSpeechText`. Honors `Idempotency-Key` for 10 minutes. |
| `GET` | `/api/attempts` | The session's 20 most recent attempts, newest first |
| `GET` | `/api/attempts/{id}` | Transcripts before grading, the full report after; both carry `parentAttemptId` |
| `POST` | `/api/attempts/{id}/correction` | `{correctedText, confirmRewrite?}` → alignments, missed terms, flags |
| `POST` | `/api/attempts/{id}/grade` | Optional `{company, position, interviewDate}` for the email. A repeat returns the stored report without calling the grader. |
| `GET` | `/api/attempts/{id}/compare` | `{parentId, deltaWer, deltaGap, newlyCaughtTerms}` |
| `GET` | `/api/demo/sample` | The labelled `m3` sample report, no quota used |
| `GET` | `/api/health` | Provider config, breaker state, quota use, service mode and rule versions |
| `GET` | `/api/cron/cleanup` | Daily retention job, called by Vercel Cron with `CRON_SECRET` |

An attempt moves `transcribed` → `corrected` → `graded`, with a short internal `grading` lock. Any other jump returns `409 invalid_state`. The zod schemas in [`src/lib/schemas.ts`](src/lib/schemas.ts) define the request bodies and response shapes.

</details>

## 🛡️ Privacy & Free-Tier Resilience

**✅ Enforced in this code**

- **No stored audio.** The server holds the WAV in memory for the request and saves only text. Nothing writes audio to the database, storage or logs.
- **Locked tables.** Row Level Security is on for all 10 tables with no public policies, so only the server's secret key can read or write. A test checks every table.
- **Hashes, not identifiers.** The database stores session tokens as SHA-256 hashes and IP addresses as salted SHA-256 hashes, used for rate limiting.
- **30-day retention.** A daily Vercel Cron (`GET /api/cron/cleanup`, 20:00 UTC) deletes sessions idle for 30 days, along with their attempts and text.
- **Delete anytime.** **Your data → Delete my data** calls `DELETE /api/sessions/{id}`, which removes the session and everything under it.
- **Text-free logs.** Log lines carry a request id, attempt id, provider, latency and token counts. The logger takes primitive values only, and no call passes transcript text.
- **Opt-in research.** Consent is off by default. The `research_metrics` view covers consenting sessions only and holds no transcript text.
- **Security headers.** Every response carries `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin` and `X-Frame-Options: DENY` ([`next.config.ts`](next.config.ts)).

**☁️ Provider side (their documented policies; this code cannot enforce or check them)**

- **Groq** ([data docs](https://console.groq.com/docs/your-data)): Groq says it keeps no inference data by default but may keep reliability and abuse-monitoring logs for up to 30 days, unless the account turns on Zero Data Retention in Data Controls. That switch lives in the Groq console. [`.env.example`](.env.example) tells you to turn it on; nothing in this repository can prove it is on.
- **Cloudflare** ([Workers AI data usage](https://developers.cloudflare.com/workers-ai/platform/data-usage/)): Cloudflare says it does not keep standard inference inputs or outputs after the response and does not train models on them. The `whisper-large-v3-turbo` model page also lists zero data retention.
- **Engine C, optional**: the browser's Web Speech API, Chrome only and off by default. Chrome sends that audio to Google. HeardRight shows that transcript for comparison and never grades it.

**Free-tier modes**

| Mode | Trigger | Effect |
|---|---|---|
| `normal` | Every daily budget under 80% | Both engines, 3 grader runs per version |
| `saver` | Any budget at 80% | 2 runs per version; Engine B steps aside when its neurons run low, unless Engine A is down |
| `closed` | Both grader models, or both engines, at 95% | New attempts get `429 budget_exhausted`; `/sample` keeps working |

<details>
<summary><b>Retries, fallbacks and limits</b></summary>

- **One grader model per attempt.** A grader `429` is waited out on the same model when the wait still leaves 15 s of the 50 s grading budget, and a cooldown that ends that soon is waited out before grading starts. A longer `429` restarts the attempt on the fallback while more than 15 s remain, and later attempts skip that model until its cooldown ends. The fallback also takes over on an open breaker or 95% of the daily budget used.
- **Retries.** Grader calls retry a `429`, `5xx` or network error up to 2 times when the wait fits in 12 s; engine calls retry once when the wait fits in 3 s. Three hard failures in a row open a 2-minute circuit breaker. Rate limits with a wait of 60 s or less don't count toward it.
- **Rate limits.** 5 attempts per hour and 15 per day per hashed IP (override with `HEARDRIGHT_ATTEMPTS_PER_HOUR` and `HEARDRIGHT_ATTEMPTS_PER_DAY`), 20 requests per minute per session.
- **Grader cache.** The same model, rubric version, question, text and seed reuse a stored score for 7 days.
- **Daily budgets** reset at 00:00 UTC in `usage_daily`. Groq Whisper has a budget of 2,000 requests and 28,800 audio seconds. Cloudflare has 10,000 neurons. The app allows 100 requests and 200,000 tokens per grader model. Both [15 Dec header checks](public/evidence/validation.json) showed 100 requests per day and 8,000 tokens per minute. The [health endpoint](https://heardright.vercel.app/api/health) tracks application usage. Provider refill, other clients, tests outside the app and concurrent requests can make remaining capacity differ.

</details>

## 💻 Run Locally & Deploy

You need Node.js 22.12 or newer.

**UI only, no keys.** Mock mode swaps `/api/*` for local sample data, labelled as sample. It is baked in at build time, so leave it out of production builds.

```bash
npm install
echo "NEXT_PUBLIC_USE_MOCK=true" >> .env.local
npm run dev
```

**Full stack.**

1. Create a free Supabase project and run [`supabase/migrations/0001_init.sql`](supabase/migrations/0001_init.sql) once in its SQL editor. It creates the 10 tables with RLS, the helper functions, the `research_metrics` view and the 8-question bank.
2. Copy [`.env.example`](.env.example) to `.env.local` and fill in `GROQ_API_KEY`, `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN`, `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `IP_HASH_SALT` and `CRON_SECRET`. The file explains where each one comes from.
3. Run `npm install && npm run dev` and open `http://localhost:3000`.

**Deploy to Vercel.** Import the repository and add the same variables. Adding Supabase from the Vercel Marketplace sets `SUPABASE_URL` and `SUPABASE_SECRET_KEY` for you; the migration still runs once in the Supabase SQL editor. [`vercel.json`](vercel.json) pins functions to `sin1` and schedules the cleanup cron at 20:00 UTC.

The API accepts WAV only: PCM 16-bit, mono, 16 kHz, 5–120 s, up to 4 MB. The browser handles the conversion for recordings and uploads.

## 🧪 Tests

`npm run verify` runs `eslint .`, `tsc --noEmit`, `vitest run` and `next build`, with no API keys. Current result: 138/138 tests in 7 files.

| File | Tests | Covers |
|---|---:|---|
| [`tests/api.test.ts`](tests/api.test.ts) | 50 | Contract tests for every endpoint against fake providers and an in-memory database: auth, parallel engines, the Engine B request (English hint, loop guards, legacy raw WAV), one engine down or empty (`degraded`), 429/500/timeout, idempotency, silent audio before the rate limit, per-IP limits, saver and closed modes, the full correct → grade 3×2 → report loop, the rewrite guard, grader rate-limit waits and fallback without mixed models, compare, history |
| [`tests/ui.test.ts`](tests/ui.test.ts) | 29 | Browser WAV encoder vs. the server validator, client silence check, 10 MB upload cap, term chips, consent drafts, EN/ID dictionary parity, forbidden words in all UI copy, sample report schema and measurement consistency, aggregate pilot counts and paired before/after checks |
| [`tests/text.test.ts`](tests/text.test.ts) | 21 | `norm-v1`, `align-v1` and WER (identical, empty, known S/D/I, tie order), missed keywords, each `guard-v1` threshold exactly at and just past its limit |
| [`tests/rules.test.ts`](tests/rules.test.ts) | 21 | `gap-v1` verdicts including saver mode, `tips-v2` order and limits, `email-v2`, `grader-v1` output checks and answer markers |
| [`tests/wav.test.ts`](tests/wav.test.ts) | 10 | WAV validator: format, sample rate, channels, bit depth, length, size, silence |
| [`tests/hints.test.ts`](tests/hints.test.ts) | 5 | Engine A/B disagreement hints in the correction editor |
| [`tests/schema.test.ts`](tests/schema.test.ts) | 2 | The migration seeds the same question bank the API serves; RLS is on for all 10 tables |

## ⚖️ Honest Limits

- The [volunteer evaluation](public/evidence/validation.json) uses eight initial scripted responses plus one paired post-feedback re-recording (`n = 1`), all with provisional AI-assisted references not yet verified by speakers. The single follow-up case (whose baseline drop was overlapping) is an early observation, not proof of broad candidate benefit. Four partial takes (two accounting, two clinical skills) were transcribed and excluded from scoring. The builder’s English-class vlog is a separate historical stress test.
- `m3` was the only `meaningful` loss among the 12 original synthetic answers. A changed rubric mark does not establish a causal explanation. The old vlog lost points on Clarity. Both Redis runs lost a point on Structure.
- The current engines use the same Whisper model family through different providers. The matched comparison covers just three synthetic answers. The 15 Dec [production rerun](evidence/2026-12-15-three-runs-uncached-wait.json) used the web app. The separate Redis and volunteer runs used live provider calls with the application modules outside a web session.
- Three runs with fixed seeds make a small, repeatable sample. `gap-v1` is a conservative threshold, not a significance test.
- The grader simulates transcript-based scoring. It does not reproduce HireVue, TestGorilla or any other vendor's algorithm.
- Answers must be in English; the interface is English and Indonesian.
- A [Groq probe](evidence/2026-12-14-groq-limits-probe.json) found a separate 1,000 output-token/minute cap on the fallback. A wait that exceeds the 50 s grading budget can still cause a `429` countdown. Two of three new answers initially hit the limit. After a change to wait out short cooldowns, [all three in a later run](evidence/2026-12-15-three-runs-uncached-wait.json) graded, the last in 21.6 seconds. This is a small sequential test.
- The circuit breaker and the grader cooldowns live inside one serverless instance; other instances don't see them.
- Recording on a phone browser and in Firefox has not been tested on real devices. Layouts were checked in a 375 px viewport.

## 🙌 Credits & Team

### Credits

The first commit is dated 13 Dec 2026, inside the event's build window. HeardRight reuses these tools, models and assets:

| Tool or asset | Used for |
|---|---|
| [Next.js](https://nextjs.org) 16, [React](https://react.dev) 19 | App framework and UI |
| [Tailwind CSS](https://tailwindcss.com) 4 | Styling |
| [shadcn/ui](https://ui.shadcn.com) on [Radix UI](https://www.radix-ui.com) | Dialog, popover, sheet, tabs and toggle primitives |
| class-variance-authority, clsx, tailwind-merge | Class utilities behind shadcn/ui |
| [GSAP](https://gsap.com) with ScrollTrigger | Landing-page scroll sequences |
| [Motion](https://motion.dev) | App transitions |
| [Rough Notation](https://roughnotation.com) (`react-rough-notation`) | Pencil marks on misheard words |
| [Lucide](https://lucide.dev) | Icons |
| [Sonner](https://sonner.emilkowal.ski) | Toasts |
| [Geist](https://vercel.com/font) Sans and Mono, [Instrument Serif](https://fontsource.org/fonts/instrument-serif) via Fontsource | Typography |
| [Zod](https://zod.dev) 4 | Request and response schemas |
| [Vitest](https://vitest.dev), ESLint, TypeScript | Tests and static checks |
| [Vercel](https://vercel.com) | Hosting and the daily cron |
| [Supabase](https://supabase.com) (`@supabase/supabase-js`) | Postgres database |
| [Groq](https://groq.com) | `whisper-large-v3-turbo` (Engine A), `openai/gpt-oss-120b` (grader), `qwen/qwen3.8-27b` (fallback grader) |
| [Cloudflare Workers AI](https://developers.cloudflare.com/workers-ai/) | `@cf/openai/whisper-large-v3-turbo` (Engine B; `@cf/openai/whisper` until 15 Dec) |
| Windows SAPI voices (Microsoft David, Microsoft Zira) | Synthetic test audio behind `evidence/` and `/sample` |
| [Kokoro TTS](https://huggingface.co/hexgrad/Kokoro-82M) (`af_heart` voice) | Narration in the demo video |
| earshot | Sound effects in the demo video; the background music was synthesized for the video |
| [FFmpeg](https://ffmpeg.org) | Voice message conversion to 16 kHz mono PCM and preparation of multipart answers |

### Team

Solo entry for the [Silicon Valley Buildathon](https://silicon-valley-buildathon.devpost.com/).

| Member | Contributions |
|---|---|
| [lidxgoesgiri](https://github.com/lidxgoesgiri) | Problem framing and spec · backend API and the seven versioned rules · frontend and landing page · golden sets, live evidence runs and the real-voice recording · Vercel and Supabase deployment · demo video |

Released under the [MIT License](LICENSE).
