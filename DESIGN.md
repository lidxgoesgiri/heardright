# DESIGN.md — HeardRight

## 1. Visual Theme & Atmosphere

HeardRight uses a **warm proofreader's desk** visual direction: an editorial warm-paper canvas paired with hand-drawn red pencil correction marks that make the gap between *"what you said"* and *"what the machine heard"* immediately tangible.

- **Three attributes:** precise yet human, calm yet honest, editorial.
- **Signature motif:** the **two-lane transcript strip** — top lane in Instrument Serif italic (*what you said*, human voice), bottom lane in Geist Mono (`what the machine heard`, machine output), with Rough Notation red pencil marks (strikethrough, circle, underline, bracket, highlight) calling out misheard words.
- **Anti-goals:** no dark navy neon glow, no neon cyberpunk grids, no purple-to-blue gradients, no blanket glassmorphism, no emoji as icons, no generic 3-card feature grids, no invented claims, no scroll hijacking, no 3D backgrounds.

## 2. Color Palette & Roles

All colors are declared as semantic CSS custom properties inside `@theme` in `src/app/globals.css`. Raw hex values are forbidden inside components. Every foreground/background pair passes WCAG 2.2 AA (≥ 4.5:1 text, ≥ 3:1 UI boundaries & focus rings).

| Role | Token | Light | Dark | Contrast vs Canvas | Usage |
| --- | --- | --- | --- | --- | --- |
| Page canvas | `--color-canvas` | `#F6F3EC` | `#14130F` | — | Page background (optional <3% paper grain in light mode only) |
| Elevated surface | `--color-surface` | `#FFFDF8` | `#1E1D19` | — | Cards, editor surface, dialogs, sheets |
| Primary ink | `--color-ink` | `#1B1A17` | `#F2EEE5` | 15.70 / 16.05 | Primary text, primary CTA button fill |
| Secondary ink | `--color-ink-muted` | `#5E5A52` | `#A9A397` | 6.19 / 7.41 | Metadata, captions, secondary labels |
| Proofreader pencil | `--color-pencil` | `#B8321C` | `#FF7A5C` | 5.40 / 7.25 | Single accent: misheard marks, story highlights, destructive confirm only |
| Pencil tint | `--color-pencil-tint` | `#F8DDD6` | `#3A1E17` | 13.51 (ink on tint) | Highlight fill behind marked words |
| Heard right | `--color-heard-right` | `#0E6B57` | `#4CCFAD` | 5.81 / 9.59 | Correctly heard words, low edit ratio, positive confirmation |
| Caution | `--color-caution` | `#875800` | `#F0B44C` | 5.53 / 10.04 | Rewrite guard warning (>35%), saver mode banner, final 10s timer |
| Input border | `--color-border-input` | `#8A8478` | `#6F6A60` | 3.65 / 3.14 (vs surface) | Form control outlines |
| Subtle divider | `--color-border-subtle` | `#DFD9CD` | `#32302A` | — | Hairline 1px section and card borders |
| Focus ring | `--color-focus` | `#1F5FD1` | `#7AA7FF` | 5.24 / 7.79 | 2px outline + 2px offset on `:focus-visible` |

**Strict color discipline:**
- Primary action buttons use `ink` fill with `canvas` text — **never** `pencil`. Pencil red marks misheard words; it is not a generic CTA color.
- Destructive actions (delete session data) use `pencil` only inside the confirmation `AlertDialog`, always paired with clear text.
- Color is never the sole indicator: every misheard mark carries a distinct shape (strike/circle/underline), accessible label, and text summary.

## 3. Typography Rules

Three purposeful font roles loaded via `next/font` + `geist` (Latin subset, `display: swap`), declared with literal font names in `@theme inline`:

| Role | Family | Weight / Style | Semantic Job |
| --- | --- | --- | --- |
| Display & spoken voice | `Instrument Serif` | 400 regular & italic | Section headings and "what you said" human voice |
| UI & prose | `Geist` | 400 / 500 / 600 | Navigation, controls, body copy, explanations |
| Machine transcript & data | `Geist Mono` | 400 / 500 + `tabular-nums` | Machine output, WER percentages, timers, scores, seeds |

**Fluid scale:**
- `display-xl` (hero): `clamp(2.25rem, 5vw, 4.75rem)`, line-height `1.04`, `overflow-wrap: break-word`
- `display` (section titles): `clamp(2rem, 4vw, 3.5rem)`, line-height `1.08`
- `title`: `1.5rem`, line-height `1.25`
- `body`: `1rem` (min 16px), line-height `1.6`, measure `60–72ch`
- `small`: `0.875rem`, line-height `1.5`
- `mono-transcript`: `clamp(0.9375rem, 1.6vw, 1.0625rem)`, line-height `1.7`

**Wordmark:** `Heard` in Instrument Serif italic + `Right` in Geist Mono (`HeardRight`).

## 4. Spacing, Radii, Elevation & Icons

- **Spacing grid:** 4px base (`4, 8, 12, 16, 24, 32, 48, 64, 96, 128`).
- **Radii:** `6px` controls/inputs, `12px` cards/surfaces, `999px` pills/chips. Never pill-round everything.
- **Elevation:** flat 1px borders (`--color-border-subtle`) + subtle tonal separation (`canvas` vs `surface`). Only dialogs and popovers carry `0 1px 2px rgb(0 0 0 / 0.06)`. Never nest cards inside cards.
- **Icons:** `lucide-react`, stroke `1.75`. Decorative icons use `aria-hidden="true"`; icon-only buttons require `aria-label`.
- **Canvas grid:** subtle 40px warm editorial proof-sheet hairline grid (`--border-subtle` + micro dot intersections) on `canvas` in both light and dark modes; cards sit on solid `surface` for clean text contrast.
- **Overflow:** `overflow-x: clip` on `html` and `body` (never `hidden`, never `100vw`).
- **Touch targets:** minimum `44 × 44px` on interactive controls.

## 5. Motion Grammar

- **Properties allowed:** `transform`, `opacity`, `clip-path`, `stroke-dashoffset` only. Never animate `width`, `height`, `top`, `left`, and never use `transition: all`.
- **Durations:** `--dur-instant: 90ms`, `--dur-quick: 160ms`, `--dur-base: 240ms`, `--dur-calm: 420ms`, `--dur-story: 700ms`. Exits run at `0.65×` enter duration.
- **Easings:** `--ease-out: cubic-bezier(0.22, 1, 0.36, 1)`, `--ease-in: cubic-bezier(0.55, 0, 1, 0.45)`, `--ease-standard: cubic-bezier(0.4, 0, 0.2, 1)`.
- **Springs (`motion/react`):** `{ type: "spring", stiffness: 420, damping: 34, mass: 0.9 }`.
- **Scroll choreography (landing `/` only):** GSAP + ScrollTrigger loaded via dynamic import on landing route only; React-owned spans in `HeroSection` and `ScrubHeading` (no DOM text mutation) so EN/ID toggling is atomic; `gsap.matchMedia()` registers triggers in strict top-to-bottom DOM order with pins only at `min-width: 768px` and `(pointer: fine)` (max 150vh per pinned section, 2 pins: S2 & S5). Mobile uses focal-zone scrubbed headings without pinning.
- **Reading progress:** CSS `animation-timeline: scroll()` (2px top bar, zero JS, silent graceful omission where unsupported).
- **Reduced motion (`prefers-reduced-motion: reduce`):** zero ScrollTriggers, zero pins, zero count-ups, Rough Notation rendered statically (`animate={false}`), full content visible immediately in SSR HTML.

## 6. Honest Language & Trust Guardrails

- **Forbidden words everywhere in UI copy (enforced by automated test):** `accent`, `aksen`, `logat`, `native`, `pronunciation`, `pronounce`, `pelafalan`, `lafal`.
- **Data labeling:** every non-live example carries an explicit label (`Sample`, `Illustration`, or `From our engine test (synthetic voice)`).
- **Bilingual UI:** English default (international judges) with instant toggle to Bahasa Indonesia (`src/i18n/en.ts` and `src/i18n/id.ts`).
