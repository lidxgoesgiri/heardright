"use client";

import { useReducedMotion } from "motion/react";
import { MisheardMark } from "@/components/misheard-mark";
import type { Locale } from "@/i18n";
import { cn } from "@/lib/utils";

export type HeadingVariant = "s2" | "s3" | "s4" | "s5" | "s6" | "s7" | "s8";

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const easeOutCubic = (t: number) => 1 - Math.pow(1 - clamp01(t), 3);
const lerp = (a: number, b: number, t: number) => a + (b - a) * clamp01(t);

/**
 * Seven bespoke, meaning-driven scroll-scrubbed editorial headings (S2–S8).
 * Every word is React-owned (zero DOM mutation -> atomic EN/ID switching),
 * animates strictly compositor properties (transform, opacity, clip-path, light blur <= 5px),
 * and collapses to a complete static layout under prefers-reduced-motion.
 */
export function ScrubHeading({
  id,
  variant,
  locale,
  progress,
}: {
  id: string;
  variant: HeadingVariant;
  locale: Locale;
  progress: number;
}) {
  const reducedMotion = useReducedMotion();
  const p = reducedMotion ? 1 : clamp01(progress);

  // S2: "Two listeners, one answer." — Stereo Converge (left & right voices + dual ghost echoes converging into one circled answer)
  if (variant === "s2") {
    const leftP = easeOutCubic(p / 0.65);
    const rightP = easeOutCubic((p - 0.14) / 0.68);
    const echoSpread = (1 - leftP) * 14;
    const leftText = locale === "id" ? "Dua pendengar," : "Two listeners,";
    const rightText = locale === "id" ? "satu jawaban." : "one answer.";

    return (
      <h2 id={id} className={cn("text-display flex flex-wrap items-baseline gap-x-[0.26em] gap-y-2 text-ink")}>
        <span
          className="relative inline-block will-change-transform"
          style={{
            transform: `translateX(${lerp(-44, 0, leftP).toFixed(1)}px)`,
            opacity: lerp(0.12, 1, leftP),
          }}
        >
          {/* Subtle stereo echo layers representing Engine A & Engine B converging */}
          {!reducedMotion && echoSpread > 0.6 && (
            <>
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 text-heard-right/45"
                style={{ transform: `translate(${-echoSpread}px, ${-echoSpread * 0.35}px)`, opacity: (1 - leftP) * 0.7 }}
              >
                {leftText}
              </span>
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 text-pencil/45"
                style={{ transform: `translate(${echoSpread}px, ${echoSpread * 0.35}px)`, opacity: (1 - leftP) * 0.7 }}
              >
                {leftText}
              </span>
            </>
          )}
          <MisheardMark kind="underline" tone="heard-right" show={p >= 0.48} strokeWidth={1.8} padding={[0, 2]}>
            <span>{leftText}</span>
          </MisheardMark>
        </span>

        <span
          className="inline-block will-change-transform"
          style={{
            transform: `translateX(${lerp(46, 0, rightP).toFixed(1)}px) scale(${lerp(0.94, 1, rightP).toFixed(3)})`,
            opacity: lerp(0.12, 1, rightP),
          }}
        >
          <MisheardMark kind="circle" tone="pencil" show={p >= 0.72} strokeWidth={2.1} padding={[3, 9]}>
            <span className="italic">{rightText}</span>
          </MisheardMark>
        </span>
      </h2>
    );
  }

  // S3: "You fix only what was misheard." — Proofreader Redline (ink clip-wipe + masked caret rise + tilted misheard snap & strike)
  if (variant === "s3") {
    const wipeP = easeOutCubic(p / 0.55);
    const fixP = easeOutCubic((p - 0.14) / 0.52);
    const misP = easeOutCubic((p - 0.28) / 0.55);
    const lead = locale === "id" ? "Kamu" : "You";
    const fixPhrase = locale === "id" ? "hanya membetulkan" : "fix only";
    const mid = locale === "id" ? "kata yang" : "what was";
    const misheard = locale === "id" ? "salah dengar." : "misheard.";

    return (
      <h2 id={id} className={cn("text-display flex flex-wrap items-baseline gap-x-[0.24em] gap-y-2 text-ink")}>
        <span
          className="inline-block"
          style={{
            clipPath: `inset(0 ${((1 - wipeP) * 100).toFixed(1)}% 0 0)`,
            opacity: lerp(0.25, 1, wipeP),
          }}
        >
          {lead}
        </span>

        {/* Caret insertion rising cleanly from baseline mask */}
        <span className="inline-block overflow-hidden pb-3 -mb-3 pr-2 -mr-2 align-bottom">
          <span
            className="inline-block will-change-transform"
            style={{
              transform: `translateY(${lerp(105, 0, fixP).toFixed(1)}%)`,
              opacity: lerp(0.15, 1, fixP),
            }}
          >
            <MisheardMark kind="underline" tone="heard-right" show={p >= 0.56} strokeWidth={2.2} padding={[0, 3]}>
              <span className="italic">{fixPhrase}</span>
            </MisheardMark>
          </span>
        </span>

        <span
          className="inline-block"
          style={{
            clipPath: `inset(0 ${((1 - wipeP) * 100).toFixed(1)}% 0 0)`,
            opacity: lerp(0.2, 1, wipeP),
          }}
        >
          {mid}
        </span>

        {/* Distorted misheard phrase snaps straight & gets proofreader redlined */}
        <span
          className="inline-block will-change-transform"
          style={{
            transform: `translateY(${lerp(-14, 0, misP).toFixed(1)}px) rotate(${lerp(-3.2, 0, misP).toFixed(2)}deg)`,
            filter: reducedMotion ? "none" : `blur(${lerp(4.5, 0, misP).toFixed(2)}px)`,
            opacity: lerp(0.18, 1, misP),
          }}
        >
          <MisheardMark
            kind="strike"
            tone="pencil"
            show={p >= 0.72}
            strokeWidth={2.4}
            padding={[0, 5]}
            className="inline-block leading-[1.06]"
          >
            <span className="inline-block rounded-[6px] bg-pencil-tint/75 px-1.5 py-0.5 leading-none">
              {misheard}
            </span>
          </MisheardMark>
        </span>
      </h2>
    );
  }

  // S4: "One grader. Same rubric. Three runs each." — Three-Beat Metronomic Stamp + Triple Echo Collapse
  if (variant === "s4") {
    const b1 = easeOutCubic(p / 0.36);
    const b2 = easeOutCubic((p - 0.24) / 0.36);
    const b3 = easeOutCubic((p - 0.48) / 0.4);
    const tripleSpread = (1 - b3) * 12;

    const s1 = locale === "id" ? "Satu penilai." : "One grader.";
    const s2 = locale === "id" ? "Rubrik sama." : "Same rubric.";
    const s3 = locale === "id" ? "Tiga kali masing-masing." : "Three runs each.";

    return (
      <h2 id={id} className={cn("text-display flex flex-wrap items-baseline gap-x-[0.3em] gap-y-4 text-ink")}>
        {/* Beat 1: drops cleanly from top mask */}
        <span className="inline-block overflow-hidden pb-3 -mb-3 pt-1 -mt-1 pr-2 -mr-2 align-bottom">
          <span
            className="inline-block will-change-transform"
            style={{
              transform: `translateY(${lerp(-105, 0, b1).toFixed(1)}%) scale(${lerp(1.06, 1, b1).toFixed(3)})`,
              opacity: lerp(0.12, 1, b1),
            }}
          >
            {s1}
          </span>
        </span>

        {/* Beat 2: locks horizontally with green rubric underline */}
        <span
          className="inline-block will-change-transform"
          style={{
            transform: `translateX(${lerp(-28, 0, b2).toFixed(1)}px)`,
            opacity: lerp(0.1, 1, b2),
          }}
        >
          <MisheardMark kind="underline" tone="heard-right" show={p >= 0.52} strokeWidth={1.9} padding={[0, 3]}>
            <span>{s2}</span>
          </MisheardMark>
        </span>

        {/* Beat 3: triple stacked ghost runs collapsing into one crisp boxed stamp */}
        <span
          className="relative inline-block will-change-transform"
          style={{
            transform: `scale(${lerp(0.9, 1, b3).toFixed(3)})`,
            opacity: lerp(0.08, 1, b3),
          }}
        >
          {!reducedMotion && tripleSpread > 0.6 && (
            <>
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 text-pencil/35"
                style={{ transform: `translateY(${-tripleSpread}px)`, opacity: (1 - b3) * 0.75 }}
              >
                {s3}
              </span>
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 text-pencil/25"
                style={{ transform: `translateY(${tripleSpread}px)`, opacity: (1 - b3) * 0.65 }}
              >
                {s3}
              </span>
            </>
          )}
          <MisheardMark kind="box" tone="pencil" show={p >= 0.78} strokeWidth={1.85} padding={[3, 8]}>
            <span>{s3}</span>
          </MisheardMark>
        </span>
      </h2>
    );
  }

  // S5: "Is the gap real?" — Physical Gap Pull-Apart & Focus Snap
  if (variant === "s5") {
    const pullP = easeOutCubic(p / 0.72);
    const snapP = easeOutCubic((p - 0.18) / 0.64);
    const lead = locale === "id" ? "Apakah selisihnya" : "Is the gap";
    const keyWord = locale === "id" ? "nyata?" : "real?";

    return (
      <h2 id={id} className={cn("text-display flex flex-wrap items-baseline gap-x-[0.26em] gap-y-2 text-ink")}>
        <span
          className="inline-block will-change-transform"
          style={{
            transform: `translateX(${lerp(-22, 0, pullP).toFixed(1)}px)`,
            opacity: lerp(0.2, 1, pullP),
          }}
        >
          {lead}
        </span>

        {/* Starts separated far right + blurred, then snaps sharply into circled proof */}
        <span
          className="inline-block will-change-transform"
          style={{
            transform: `translateX(${lerp(42, 0, snapP).toFixed(1)}px) scale(${lerp(0.86, 1, snapP).toFixed(3)})`,
            filter: reducedMotion ? "none" : `blur(${lerp(5, 0, snapP).toFixed(2)}px)`,
            opacity: lerp(0.15, 1, snapP),
          }}
        >
          <MisheardMark kind="circle" tone="pencil" show={p >= 0.68} strokeWidth={2.2} padding={[4, 11]}>
            <span className="italic">{keyWord}</span>
          </MisheardMark>
        </span>
      </h2>
    );
  }

  // S6: "Advice that never touches how you speak." — Masked Typeset Rise + Highlighter Sweep + Protective Red Bracket
  if (variant === "s6") {
    const leadWords = (locale === "id" ? "Saran yang" : "Advice that").split(" ");
    const highlightPhrase = locale === "id" ? "tidak pernah menyentuh" : "never touches";
    const protectedPhrase = locale === "id" ? "cara bicaramu." : "how you speak.";

    const hiP = easeOutCubic((p - 0.18) / 0.48);
    const protP = easeOutCubic((p - 0.36) / 0.5);

    return (
      <h2 id={id} className={cn("text-display flex flex-wrap items-baseline gap-x-[0.24em] gap-y-2 text-ink")}>
        {leadWords.map((w, idx) => {
          const wp = easeOutCubic((p - idx * 0.08) / 0.42);
          return (
            <span key={`s6-l-${idx}`} className="inline-block overflow-hidden pb-3 -mb-3 pr-1 -mr-1 align-bottom">
              <span
                className="inline-block will-change-transform"
                style={{
                  transform: `translateY(${lerp(110, 0, wp).toFixed(1)}%)`,
                  opacity: lerp(0.15, 1, wp),
                }}
              >
                {w}
              </span>
            </span>
          );
        })}

        <span
          className="inline-block will-change-transform"
          style={{
            transform: `translateY(${lerp(22, 0, hiP).toFixed(1)}px) scale(${lerp(0.95, 1, hiP).toFixed(3)})`,
            opacity: lerp(0.15, 1, hiP),
          }}
        >
          <MisheardMark kind="highlight" tone="pencil-tint" show={p >= 0.55} padding={[2, 6]}>
            <span>{highlightPhrase}</span>
          </MisheardMark>
        </span>

        <span
          className="inline-block pl-1 will-change-transform"
          style={{
            transform: `translateY(${lerp(24, 0, protP).toFixed(1)}px)`,
            opacity: lerp(0.15, 1, protP),
          }}
        >
          <MisheardMark kind="bracket" tone="pencil" show={p >= 0.74} strokeWidth={1.85} padding={[3, 8]}>
            <span className="italic">{protectedPhrase}</span>
          </MisheardMark>
        </span>
      </h2>
    );
  }

  // S7: "Your voice leaves the moment transcription finishes." — Acoustic Dissolve & Fresh Ink Wipe
  if (variant === "s7") {
    const voiceP = easeOutCubic(p / 0.4);
    const vanishP = easeOutCubic((p - 0.35) / 0.55); // 0 -> crisp, 1 -> dissolved & crossed off
    const textWipeP = easeOutCubic((p - 0.22) / 0.62);

    const voiceWord = locale === "id" ? "Suaramu" : "Your voice";
    const vanishWord = locale === "id" ? "hilang" : "leaves";
    const restText = locale === "id" ? "begitu transkripsi selesai." : "the moment transcription finishes.";

    return (
      <h2 id={id} className={cn("text-display flex flex-wrap items-baseline gap-x-[0.24em] gap-y-2 text-ink")}>
        <span className="inline-block overflow-hidden pb-3 -mb-3 pr-1 -mr-1 align-bottom">
          <span
            className="inline-block will-change-transform"
            style={{
              transform: `translateY(${lerp(105, 0, voiceP).toFixed(1)}%)`,
              opacity: lerp(0.2, 1, voiceP),
            }}
          >
            {voiceWord}
          </span>
        </span>

        {/* Enters crisp, then gently floats up, softens, and gets crossed off as audio discards */}
        <span
          className="inline-block will-change-transform"
          style={{
            transform: `translateY(${lerp(12, -5, vanishP).toFixed(1)}px) scale(${lerp(1.03, 0.96, vanishP).toFixed(3)})`,
            // Softens but stays legible: a stronger blur turned the word to mush on low-DPI screens.
            filter: reducedMotion ? "none" : `blur(${lerp(0, 0.6, vanishP).toFixed(2)}px)`,
            opacity: reducedMotion ? 0.68 : lerp(1, 0.66, vanishP),
          }}
        >
          <MisheardMark kind="crossed-off" tone="pencil" show={p >= 0.78} strokeWidth={2.1} padding={[0, 4]}>
            <span className="italic">{vanishWord}</span>
          </MisheardMark>
        </span>

        {/* Crisp printed text wipes in across the page */}
        <span
          className="inline-block will-change-transform"
          style={{
            clipPath: `inset(0 ${((1 - textWipeP) * 100).toFixed(1)}% 0 0)`,
            transform: `translateX(${lerp(-14, 0, textWipeP).toFixed(1)}px)`,
            opacity: lerp(0.18, 1, textWipeP),
          }}
        >
          {restText}
        </span>
      </h2>
    );
  }

  // S8: "Hear what the machine heard." — Grand Editorial Curtain Finale
  const leadWords = (locale === "id" ? "Dengar apa yang" : "Hear what the").split(" ");
  const closingPhrase = locale === "id" ? "didengar mesin." : "machine heard.";
  const closeP = easeOutCubic((p - 0.34) / 0.56);

  return (
    <h2 id={id} className={cn("text-display-xl flex flex-wrap items-baseline gap-x-[0.24em] gap-y-2 text-ink")}>
      {leadWords.map((w, idx) => {
        const wp = easeOutCubic((p - idx * 0.1) / 0.46);
        return (
          <span key={`s8-l-${idx}`} className="inline-block overflow-hidden pb-3 -mb-3 pr-1.5 -mr-1.5 align-bottom">
            <span
              className="inline-block will-change-transform"
              style={{
                transform: `translateY(${lerp(115, 0, wp).toFixed(1)}%) rotate(${lerp(3.5, 0, wp).toFixed(2)}deg)`,
                opacity: lerp(0.15, 1, wp),
              }}
            >
              {w}
            </span>
          </span>
        );
      })}

      <span className="inline-block overflow-hidden pb-3.5 -mb-3.5 pr-3 -mr-3 align-bottom">
        <span
          className="inline-block will-change-transform"
          style={{
            transform: `translateY(${lerp(115, 0, closeP).toFixed(1)}%) rotate(${lerp(-2.5, 0, closeP).toFixed(2)}deg)`,
            opacity: lerp(0.15, 1, closeP),
          }}
        >
          <MisheardMark kind="underline" tone="pencil" show={p >= 0.8} strokeWidth={2.8} padding={[0, 4]}>
            <span className="italic">{closingPhrase}</span>
          </MisheardMark>
        </span>
      </span>
    </h2>
  );
}
