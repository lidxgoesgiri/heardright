"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, Check, Mic, Server, Trash2, Volume2 } from "lucide-react";
import { useReducedMotion } from "motion/react";
import { useApp } from "@/components/providers";
import { formatTemplate } from "@/i18n";
import { MisheardMark } from "@/components/misheard-mark";
import { ScrubHeading } from "@/components/landing/scrub-heading";
import { ScoreDotPlot } from "@/components/report/score-dot-plot";
import { DataSheet } from "@/components/data-sheet";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { align, werStats } from "@/lib/text/align";
import { normalize } from "@/lib/text/normalize";

const S2_ENGINE_A = [
  { w: "Last", err: false },
  { w: "year", err: false },
  { w: "I", err: false },
  { w: "moved", err: false },
  { w: "our", err: false },
  { w: "payment", err: false },
  { w: "services", err: true },
  { w: "to", err: false },
  { w: "Kubernetes", err: false },
  { w: "with", err: false },
  { w: "Grafana", err: false },
  { w: "and", err: false },
  { w: "cut", err: false },
  { w: "latency", err: false },
  { w: "by", err: false },
  { w: "40%", err: false },
];

const S2_ENGINE_B = [
  { w: "Last", err: false },
  { w: "year", err: false },
  { w: "I", err: false },
  { w: "moved", err: false },
  { w: "our", err: false },
  { w: "payment", err: false },
  { w: "service", err: false },
  { w: "to", err: false },
  { w: "Kabir Netts", err: true },
  { w: "with", err: false },
  { w: "griffin a", err: true },
  { w: "and", err: false },
  { w: "cut", err: false },
  { w: "latency", err: false },
  { w: "by", err: false },
  { w: "fourteen percent", err: true },
];

// WER of the two sample rows, measured with the same norm-v1/align-v1 rules as a real report.
const S2_SAID = "Last year I moved our payment service to Kubernetes with Grafana and cut latency by 40%";
const s2Wer = (row: { w: string }[]) => {
  const ref = normalize(S2_SAID);
  return werStats(align(ref, normalize(row.map((tok) => tok.w).join(" "))), ref.length).wer * 100;
};
const S2_WER_A = s2Wer(S2_ENGINE_A);
const S2_WER_B = s2Wer(S2_ENGINE_B);
// Bars fill against the larger WER so both stay inside their track.
const S2_WER_BAR_MAX = Math.max(S2_WER_A, S2_WER_B) * 1.2;

const S4_RUNS_SAID = [
  { seed: 11, total: 8 },
  { seed: 22, total: 8 },
  { seed: 33, total: 9 },
];

const S4_RUNS_HEARD = [
  { seed: 11, total: 6 },
  { seed: 22, total: 7 },
  { seed: 33, total: 6 },
];

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * clamp01(t);

export function ScrollytellingSections({ closed = false }: { closed?: boolean }) {
  const { t, locale } = useApp();
  const reducedMotion = useReducedMotion();

  const rootRef = useRef<HTMLDivElement | null>(null);
  const s2Ref = useRef<HTMLElement | null>(null);
  const s3Ref = useRef<HTMLElement | null>(null);
  const s4Ref = useRef<HTMLElement | null>(null);
  const s5Ref = useRef<HTMLElement | null>(null);
  const s6Ref = useRef<HTMLElement | null>(null);
  const s7Ref = useRef<HTMLElement | null>(null);
  const s8Ref = useRef<HTMLElement | null>(null);

  // Dedicated headline entrance scrub progress (runs as each section enters viewport on both desktop & mobile!)
  const [headP, setHeadP] = useState({ s2: 1, s3: 1, s4: 1, s5: 1, s6: 1, s7: 1, s8: 1 });

  // Section content scrub progress (defaults to 1 for SSR & reduced-motion)
  const [s2Progress, setS2Progress] = useState(1);
  const [s3Progress, setS3Progress] = useState(1);
  const [s4Progress, setS4Progress] = useState(1);
  const [s5Progress, setS5Progress] = useState<number | null>(null);
  const [s6Progress, setS6Progress] = useState(1);
  const [s7Progress, setS7Progress] = useState(1);
  const [s8Progress, setS8Progress] = useState(1);

  const refreshFnRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (reducedMotion || !rootRef.current) {
      return;
    }

    let revertAll: (() => void) | null = null;
    let cancelled = false;

    void (async () => {
      try {
        const [{ gsap }, { ScrollTrigger }] = await Promise.all([
          import("gsap"),
          import("gsap/ScrollTrigger"),
        ]);
        if (cancelled || !rootRef.current) return;
        gsap.registerPlugin(ScrollTrigger);

        const mm = gsap.matchMedia();

        const bindHeading = (
          key: keyof typeof headP,
          sectionEl: HTMLElement | null,
          start: string,
          end: string,
          useSectionTrigger = false,
        ) => {
          if (!sectionEl) return;
          const triggerEl = useSectionTrigger ? sectionEl : (sectionEl.querySelector("h2") ?? sectionEl);
          ScrollTrigger.create({
            trigger: triggerEl,
            start,
            end,
            scrub: 0.45,
            invalidateOnRefresh: true,
            onUpdate: (self) => {
              setHeadP((prev) =>
                Math.abs(prev[key] - self.progress) < 0.008 ? prev : { ...prev, [key]: self.progress },
              );
            },
          });
        };

        // Create ALL triggers in strict top-to-bottom DOM order so S2 & S5 pin spacers
        // shift S3–S8 heading and body triggers accurately into the user's focal zone.
        mm.add(
          {
            desktopFine: "(min-width: 768px) and (pointer: fine) and (prefers-reduced-motion: no-preference)",
            mobileOrCoarse:
              "(max-width: 767px) and (prefers-reduced-motion: no-preference), (pointer: coarse) and (prefers-reduced-motion: no-preference)",
          },
          (context) => {
            const isDesktopFine = Boolean(context.conditions?.desktopFine);
            setHeadP({ s2: 0, s3: 0, s4: 0, s5: 0, s6: 0, s7: 0, s8: 0 });

            if (isDesktopFine) {
              setS2Progress(0.12);
              setS3Progress(0);
              setS4Progress(0);
              setS5Progress(0);
              setS6Progress(0);
              setS7Progress(0);
              setS8Progress(0);

              // S2: heading enters -> section pins (~140vh)
              bindHeading("s2", s2Ref.current, "top 88%", "top 28%");
              if (s2Ref.current) {
                ScrollTrigger.create({
                  trigger: s2Ref.current,
                  start: "top top+=72",
                  end: "+=140%",
                  pin: true,
                  scrub: 0.6,
                  invalidateOnRefresh: true,
                  onUpdate: (self) => setS2Progress(0.12 + self.progress * 0.88),
                });
              }

              // S3: heading + edit-meter scrub (computed AFTER S2 pin spacer!)
              bindHeading("s3", s3Ref.current, "top 88%", "top 30%");
              if (s3Ref.current) {
                ScrollTrigger.create({
                  trigger: s3Ref.current,
                  start: "top 82%",
                  end: "center 45%",
                  scrub: 0.6,
                  invalidateOnRefresh: true,
                  onUpdate: (self) => setS3Progress(self.progress),
                });
              }

              // S4: heading + dual-column grader scrub
              bindHeading("s4", s4Ref.current, "top 88%", "top 30%");
              if (s4Ref.current) {
                ScrollTrigger.create({
                  trigger: s4Ref.current,
                  start: "top 82%",
                  end: "center 42%",
                  scrub: 0.6,
                  invalidateOnRefresh: true,
                  onUpdate: (self) => setS4Progress(self.progress),
                });
              }

              // S5: heading enters -> section pins (~150vh)
              bindHeading("s5", s5Ref.current, "top 88%", "top 28%");
              if (s5Ref.current) {
                ScrollTrigger.create({
                  trigger: s5Ref.current,
                  start: "top top+=72",
                  end: "+=150%",
                  pin: true,
                  scrub: 0.6,
                  invalidateOnRefresh: true,
                  onUpdate: (self) => setS5Progress(self.progress),
                });
              }

              // S6: heading + advice cards scrub (computed AFTER S2 + S5 pin spacers!)
              bindHeading("s6", s6Ref.current, "top 88%", "top 30%");
              if (s6Ref.current) {
                ScrollTrigger.create({
                  trigger: s6Ref.current,
                  start: "top 82%",
                  end: "center 45%",
                  scrub: 0.6,
                  invalidateOnRefresh: true,
                  onUpdate: (self) => setS6Progress(self.progress),
                });
              }

              // S7: heading + privacy timeline scrub
              bindHeading("s7", s7Ref.current, "top 88%", "top 32%");
              if (s7Ref.current) {
                ScrollTrigger.create({
                  trigger: s7Ref.current,
                  start: "top 82%",
                  end: "center 48%",
                  scrub: 0.6,
                  invalidateOnRefresh: true,
                  onUpdate: (self) => setS7Progress(self.progress),
                });
              }

              // S8: closing headline curtain + CTA scrub
              bindHeading("s8", s8Ref.current, "top 92%", "bottom 96%", true);
              if (s8Ref.current) {
                ScrollTrigger.create({
                  trigger: s8Ref.current,
                  start: "top 88%",
                  end: "center 65%",
                  scrub: 0.6,
                  invalidateOnRefresh: true,
                  onUpdate: (self) => setS8Progress(self.progress),
                });
              }
            } else {
              // Mobile / coarse pointer: NO pin, static body cards, smooth heading scrub in DOM order
              setS2Progress(1);
              setS3Progress(1);
              setS4Progress(1);
              setS5Progress(null);
              setS6Progress(1);
              setS7Progress(1);
              setS8Progress(1);

              bindHeading("s2", s2Ref.current, "top 88%", "top 28%");
              bindHeading("s3", s3Ref.current, "top 88%", "top 30%");
              bindHeading("s4", s4Ref.current, "top 88%", "top 30%");
              bindHeading("s5", s5Ref.current, "top 88%", "top 28%");
              bindHeading("s6", s6Ref.current, "top 88%", "top 30%");
              bindHeading("s7", s7Ref.current, "top 88%", "top 32%");
              bindHeading("s8", s8Ref.current, "top 92%", "bottom 96%", true);
            }
          },
        );

        ScrollTrigger.refresh();

        // Cross-route hash navigation (e.g. /sample -> /#privacy) scrolls before GSAP pin spacers mount;
        // re-align to the target section once pins are measured (B3).
        let userInteracted = false;
        const markInteracted = () => {
          userInteracted = true;
        };
        window.addEventListener("wheel", markInteracted, { passive: true, once: true });
        window.addEventListener("touchstart", markInteracted, { passive: true, once: true });

        const alignHashTarget = (force = false) => {
          if (cancelled || (!force && userInteracted)) return;
          const hash = window.location.hash;
          if (!hash || hash.length < 2) return;
          const target = document.getElementById(hash.slice(1));
          if (!target || !rootRef.current?.contains(target)) return;
          const top = Math.max(0, Math.round(target.getBoundingClientRect().top + window.scrollY - 72));
          window.scrollTo({ top, behavior: "auto" });
          ScrollTrigger.update();
        };

        const onHashChange = () => alignHashTarget(true);
        window.addEventListener("hashchange", onHashChange);
        alignHashTarget(false);

        refreshFnRef.current = () => ScrollTrigger.refresh();

        if (document.fonts?.ready) {
          void document.fonts.ready.then(() => {
            if (!cancelled) {
              ScrollTrigger.refresh();
              alignHashTarget(false);
            }
          });
        }

        revertAll = () => {
          window.removeEventListener("wheel", markInteracted);
          window.removeEventListener("touchstart", markInteracted);
          window.removeEventListener("hashchange", onHashChange);
          refreshFnRef.current = null;
          mm.revert();
        };
      } catch {
        // Fallback keeps complete static sections visible.
      }
    })();

    return () => {
      cancelled = true;
      revertAll?.();
    };
  }, [reducedMotion]);

  useEffect(() => {
    const raf = requestAnimationFrame(() => {
      refreshFnRef.current?.();
    });
    return () => cancelAnimationFrame(raf);
  }, [locale]);

  const h = reducedMotion ? { s2: 1, s3: 1, s4: 1, s5: 1, s6: 1, s7: 1, s8: 1 } : headP;
  const p2 = reducedMotion ? 1 : s2Progress;
  const p3 = reducedMotion ? 1 : s3Progress;
  const p4 = reducedMotion ? 1 : s4Progress;
  const p5 = reducedMotion ? null : s5Progress;
  const p6 = reducedMotion ? 1 : s6Progress;
  const p7 = reducedMotion ? 1 : s7Progress;
  const p8 = reducedMotion ? 1 : s8Progress;

  const s2VisibleWords = Math.max(2, Math.round(p2 * S2_ENGINE_A.length));
  // Pinned for ~140vh: a 1-3 step counter tells the reader how much scrolling is left (S5 shows 1 / 2 the same way).
  const s2Step = Math.min(3, 1 + Math.floor(clamp01((p2 - 0.12) / 0.88) * 3));
  const s2WerANum = clamp01(p2) * S2_WER_A;
  const s2WerBNum = clamp01(p2) * S2_WER_B;

  const s3Pct1 = Math.round(lerp(0, 6, clamp01(p3 * 1.25)));
  const s3Pct2 = Math.round(lerp(0, 40, clamp01((p3 - 0.1) * 1.2)));
  const s3WarnActive = s3Pct2 >= 35;

  const s4Offset = (1 - p4) * 44;

  const s5Interp = p5 === null ? 0 : clamp01((p5 - 0.28) / 0.44);
  const s5HeardLive = [
    Math.round(lerp(5, 7, s5Interp) * 10) / 10,
    6,
    Math.round(lerp(5, 7, s5Interp) * 10) / 10,
  ];
  const s5HeardRange: [number, number] = [Math.min(...s5HeardLive), Math.max(...s5HeardLive)];
  const s5HeardMedian = Math.round(lerp(5, 7, s5Interp) * 10) / 10;
  const s5IsNoise = p5 !== null && p5 >= 0.52;

  return (
    <div ref={rootRef} className="overflow-x-clip divide-y divide-border-subtle">
      {/* S2: Two listeners, one answer */}
      <section
        id="how-it-works"
        ref={s2Ref}
        aria-labelledby="s2-heading"
        className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6 sm:py-24"
      >
        <div className="grid items-start gap-8 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-4">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="muted" className="font-mono text-xs">
                {t.landing.s2Label}
              </Badge>
              {!reducedMotion && <span className="font-mono text-xs tabular-nums text-ink-muted">{s2Step} / 3</span>}
            </div>
            <ScrubHeading id="s2-heading" variant="s2" locale={locale} progress={h.s2} />
            <p className="text-base leading-relaxed text-ink-muted">{t.landing.s2Body}</p>

            <dl className="grid grid-cols-2 gap-4 border-t border-border-subtle pt-4">
              <div className="space-y-1.5">
                <dt className="font-mono text-xs text-ink-muted">{t.engines.engine_a} WER</dt>
                <dd className="font-mono text-2xl font-medium tabular-nums text-heard-right">
                  {s2WerANum.toFixed(1)}%
                </dd>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-border-subtle">
                  <div
                    className="h-full w-full origin-left rounded-full bg-heard-right"
                    style={{ transform: `scaleX(${Math.max(0.03, s2WerANum / S2_WER_BAR_MAX)})` }}
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <dt className="font-mono text-xs text-ink-muted">{t.engines.engine_b} WER</dt>
                <dd className="font-mono text-2xl font-medium tabular-nums text-pencil">
                  {s2WerBNum.toFixed(1)}%
                </dd>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-border-subtle">
                  <div
                    className="h-full w-full origin-left rounded-full bg-pencil"
                    style={{ transform: `scaleX(${Math.max(0.03, s2WerBNum / S2_WER_BAR_MAX)})` }}
                  />
                </div>
              </div>
            </dl>
          </div>

          <div className="space-y-4 lg:col-span-8">
            <div className="rounded-[12px] border border-border-subtle bg-surface p-5">
              <div className="mb-2 flex items-center justify-between text-xs text-ink-muted">
                <span className="font-mono font-medium text-ink">{t.landing.heardEngineALabel}</span>
                <span className="font-mono tabular-nums">WER {s2WerANum.toFixed(1)}%</span>
              </div>
              <p className="text-mono-transcript flex flex-wrap gap-x-1.5 gap-y-1.5">
                {S2_ENGINE_A.map((tok, i) => {
                  const shown = i < s2VisibleWords;
                  return (
                    <span
                      key={`s2a-${i}`}
                      className="inline-block transition-opacity duration-[160ms]"
                      style={{ opacity: shown ? 1 : 0.16 }}
                    >
                      {tok.err ? (
                        <MisheardMark kind="underline" tone="pencil" show={shown} strokeWidth={1.75}>
                          <span className="rounded-[4px] bg-pencil-tint px-1">{tok.w}</span>
                        </MisheardMark>
                      ) : (
                        tok.w
                      )}
                    </span>
                  );
                })}
              </p>
            </div>

            <div className="rounded-[12px] border border-border-subtle bg-surface p-5">
              <div className="mb-2 flex items-center justify-between text-xs text-ink-muted">
                <span className="font-mono font-medium text-ink">{t.landing.heardEngineBLabel}</span>
                <span className="font-mono tabular-nums text-pencil">WER {s2WerBNum.toFixed(1)}%</span>
              </div>
              <p className="text-mono-transcript flex flex-wrap gap-x-1.5 gap-y-1.5">
                {S2_ENGINE_B.map((tok, i) => {
                  const shown = i < s2VisibleWords;
                  return (
                    <span
                      key={`s2b-${i}`}
                      className="inline-block transition-opacity duration-[160ms]"
                      style={{ opacity: shown ? 1 : 0.16 }}
                    >
                      {tok.err ? (
                        <span className="inline-block rounded-[4px] bg-pencil-tint px-1.5 py-0.5 leading-snug">
                          <MisheardMark kind="strike" tone="pencil" show={shown} strokeWidth={1.75}>
                            <del className="no-underline">{tok.w}</del>
                          </MisheardMark>
                        </span>
                      ) : (
                        tok.w
                      )}
                    </span>
                  );
                })}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* S3: You fix only what was misheard */}
      <section
        ref={s3Ref}
        aria-labelledby="s3-heading"
        className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6 sm:py-24"
      >
        <div className="max-w-3xl space-y-3">
          <Badge variant="muted" className="font-mono text-xs">
            {t.landing.s5Illustration}
          </Badge>
          <ScrubHeading id="s3-heading" variant="s3" locale={locale} progress={h.s3} />
          <p className="max-w-2xl text-base leading-relaxed text-ink-muted">{t.landing.s3Body}</p>
        </div>

        <div className="mt-8 grid gap-6 md:grid-cols-2">
          <div
            className="rounded-[12px] border border-border-subtle bg-surface p-6"
            style={{ transform: `translateY(${(1 - p3) * 20}px)` }}
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-base font-medium text-ink">{t.landing.s3Card1Title}</h3>
              <Badge variant="heardRight" className="font-mono text-xs tabular-nums">
                {s3Pct1}%
              </Badge>
            </div>
            <p className="mt-4 rounded-[8px] border border-border-subtle bg-canvas p-4 font-mono text-sm leading-relaxed text-ink">
              moved our payment service to{" "}
              <MisheardMark kind="strike" tone="pencil" show={p3 > 0.25} strokeWidth={1.75}>
                <span className="text-ink-muted">kabir netts</span>
              </MisheardMark>{" "}
              <span
                className="inline-block transition-opacity duration-[200ms]"
                style={{ opacity: p3 > 0.4 ? 1 : 0.2 }}
              >
                <MisheardMark kind="underline" tone="heard-right" show={p3 > 0.45} strokeWidth={2}>
                  <span className="font-medium text-ink">Kubernetes</span>
                </MisheardMark>
              </span>
            </p>
            <div className="mt-4 space-y-1.5">
              <div className="h-2 w-full overflow-hidden rounded-full bg-border-subtle">
                <div
                  className="h-full w-full origin-left rounded-full bg-heard-right"
                  style={{ transform: `scaleX(${Math.max(0.015, s3Pct1 / 100)})` }}
                />
              </div>
              <p className="text-xs text-heard-right">{formatTemplate(t.landing.s3Card1Meter, { pct: s3Pct1 })}</p>
            </div>
          </div>

          <div
            className="rounded-[12px] border border-border-subtle bg-surface p-6"
            style={{ transform: `translateY(${(1 - p3) * 32}px)` }}
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-base font-medium text-ink">{t.landing.s3Card2Title}</h3>
              <Badge variant={s3WarnActive ? "caution" : "muted"} className="font-mono text-xs tabular-nums">
                {s3Pct2}%
              </Badge>
            </div>
            <p className="mt-4 rounded-[8px] border border-border-subtle bg-canvas p-4 font-mono text-sm leading-relaxed text-ink">
              {t.landing.s3Card2Text}
            </p>
            <div className="mt-4 space-y-2">
              <div className="h-2 w-full overflow-hidden rounded-full bg-border-subtle">
                <div
                  className={`h-full w-full origin-left rounded-full ${
                    s3WarnActive ? "bg-caution" : "bg-heard-right"
                  }`}
                  style={{ transform: `scaleX(${Math.max(0.02, s3Pct2 / 100)})` }}
                />
              </div>
              <div className="pt-1">
                <MisheardMark kind="box" tone="caution" show={s3WarnActive} strokeWidth={1.5} padding={[3, 6]}>
                  <span className="text-xs font-medium text-caution">
                    {formatTemplate(t.landing.s3Card2Meter, { pct: s3Pct2 })} — {t.landing.s3Card2Warn}
                  </span>
                </MisheardMark>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* S4: One grader. Same rubric. Three runs each. */}
      <section
        ref={s4Ref}
        aria-labelledby="s4-heading"
        className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6 sm:py-24"
      >
        <div className="max-w-3xl space-y-3">
          <Badge variant="muted" className="font-mono text-xs">
            {t.landing.s5Illustration}
          </Badge>
          <ScrubHeading id="s4-heading" variant="s4" locale={locale} progress={h.s4} />
          <p className="max-w-2xl text-base leading-relaxed text-ink-muted">{t.landing.s4Body}</p>
        </div>

        <div className="mt-8 grid gap-6 md:grid-cols-2">
          <div
            className="rounded-[12px] border border-border-subtle bg-surface p-6"
            style={{ transform: `translateX(${s4Offset}px)` }}
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-serif italic text-xl text-ink">{t.landing.s4ColSaid}</h3>
              <MisheardMark kind="circle" tone="heard-right" show={p4 > 0.72} padding={[2, 7]} strokeWidth={1.6}>
                <span className="font-mono text-sm font-medium tabular-nums text-heard-right">
                  {t.landing.s4MedianLabel} 8/10
                </span>
              </MisheardMark>
            </div>
            <div
              className="mt-3 h-px w-full origin-left bg-border-subtle"
              style={{ transform: `scaleX(${Math.max(0.08, p4)})` }}
            />
            <div className="mt-4 grid grid-cols-3 gap-3">
              {S4_RUNS_SAID.map((r, idx) => {
                const chipP = clamp01((p4 - idx * 0.14) / 0.55);
                return (
                  <div
                    key={`s4-s-${r.seed}`}
                    className="rounded-[8px] border border-border-subtle bg-canvas p-3.5 text-center"
                    style={{
                      opacity: 0.25 + chipP * 0.75,
                      transform: `translateY(${(1 - chipP) * 14}px)`,
                    }}
                  >
                    <span className="block font-mono text-[11px] text-ink-muted">Seed {r.seed}</span>
                    <span className="mt-2 block font-mono text-2xl font-medium tabular-nums text-ink">
                      {r.total}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          <div
            className="rounded-[12px] border border-border-subtle bg-surface p-6"
            style={{ transform: `translateX(${-s4Offset}px)` }}
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-mono text-base font-medium text-ink">{t.landing.s4ColHeard}</h3>
              <MisheardMark kind="circle" tone="pencil" show={p4 > 0.72} padding={[2, 7]} strokeWidth={1.6}>
                <span className="font-mono text-sm font-medium tabular-nums text-pencil">
                  {t.landing.s4MedianLabel} 6/10
                </span>
              </MisheardMark>
            </div>
            <div
              className="mt-3 h-px w-full origin-left bg-border-subtle"
              style={{ transform: `scaleX(${Math.max(0.08, p4)})` }}
            />
            <div className="mt-4 grid grid-cols-3 gap-3">
              {S4_RUNS_HEARD.map((r, idx) => {
                const chipP = clamp01((p4 - idx * 0.14) / 0.55);
                return (
                  <div
                    key={`s4-h-${r.seed}`}
                    className="rounded-[8px] border border-border-subtle bg-canvas p-3.5 text-center"
                    style={{
                      opacity: 0.25 + chipP * 0.75,
                      transform: `translateY(${(1 - chipP) * 14}px)`,
                    }}
                  >
                    <span className="block font-mono text-[11px] text-ink-muted">Seed {r.seed}</span>
                    <span className="mt-2 block font-mono text-2xl font-medium tabular-nums text-ink">
                      {r.total}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        <p className="mt-4 text-sm text-ink-muted">{t.landing.s4Footnote}</p>
      </section>

      {/* S5: Signature moment — "Is the gap real?" */}
      <section
        ref={s5Ref}
        aria-labelledby="s5-heading"
        className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6 sm:py-24"
      >
        <div className="grid items-start gap-8 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-5">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="muted" className="font-mono text-xs">
                {t.landing.s5Illustration}
              </Badge>
              {p5 !== null && (
                <span className="font-mono text-xs tabular-nums text-ink-muted">
                  {s5IsNoise ? "2 / 2" : "1 / 2"}
                </span>
              )}
            </div>
            <ScrubHeading id="s5-heading" variant="s5" locale={locale} progress={h.s5} />

            {p5 === null ? (
              <div className="space-y-4 text-sm text-ink-muted">
                <p>
                  <strong className="font-medium text-ink">{t.landing.s5Step1Headline}:</strong>{" "}
                  {t.landing.s5Step1Copy}
                </p>
                <p>
                  <strong className="font-medium text-ink">{t.landing.s5Step2Headline}:</strong>{" "}
                  {t.landing.s5Step2Copy}
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                <p className="text-lg font-medium text-ink">
                  {s5IsNoise ? t.landing.s5Step2Headline : t.landing.s5Step1Headline}
                </p>
                <p className="text-base leading-relaxed text-ink-muted">
                  {s5IsNoise ? t.landing.s5Step2Copy : t.landing.s5Step1Copy}
                </p>
                <div className="h-1.5 w-40 overflow-hidden rounded-full bg-border-subtle">
                  <div
                    className={`h-full w-full origin-left rounded-full ${
                      s5IsNoise ? "bg-ink-muted" : "bg-pencil"
                    }`}
                    style={{ transform: `scaleX(${Math.max(0.06, p5)})` }}
                  />
                </div>
              </div>
            )}
          </div>

          <div className="space-y-5 lg:col-span-7">
            {p5 !== null ? (
              <div className="rounded-[12px] border border-border-subtle bg-surface p-5 sm:p-6">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                  <span className="font-mono text-xs tabular-nums text-ink-muted">
                    {formatTemplate(t.landing.s5LiveSummary, {
                      said: "7, 7, 8",
                      heard: s5HeardLive.map((v) => Math.round(v)).join(", "),
                    })}
                  </span>
                  <MisheardMark
                    kind="box"
                    tone={s5IsNoise ? "ink-muted" : "pencil"}
                    show
                    strokeWidth={1.75}
                    padding={[3, 8]}
                  >
                    <span
                      className={`font-mono text-xs font-medium ${
                        s5IsNoise ? "text-ink-muted" : "text-pencil"
                      }`}
                    >
                      {s5IsNoise ? t.landing.s5VerdictNoise : t.landing.s5VerdictMeaningful}
                    </span>
                  </MisheardMark>
                </div>
                <ScoreDotPlot
                  trueScores={[7, 7, 8]}
                  heardScores={s5HeardLive}
                  medianTrue={7}
                  medianHeard={s5HeardMedian}
                  rangeTrue={[7, 8]}
                  rangeHeard={s5HeardRange}
                  compact
                />
              </div>
            ) : (
              <>
                <div className="rounded-[12px] border border-border-subtle bg-surface p-5 sm:p-6">
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-xs text-ink-muted">
                      {formatTemplate(t.landing.s5LiveSummary, { said: "7, 7, 8", heard: "5, 6, 5" })}
                    </span>
                    <MisheardMark kind="box" tone="pencil" show strokeWidth={1.75} padding={[3, 8]}>
                      <span className="font-mono text-xs font-medium text-pencil">
                        {t.landing.s5VerdictMeaningful}
                      </span>
                    </MisheardMark>
                  </div>
                  <ScoreDotPlot
                    trueScores={[7, 7, 8]}
                    heardScores={[5, 6, 5]}
                    medianTrue={7}
                    medianHeard={5}
                    rangeTrue={[7, 8]}
                    rangeHeard={[5, 6]}
                    compact
                  />
                </div>

                <div className="rounded-[12px] border border-border-subtle bg-surface p-5 sm:p-6">
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-xs text-ink-muted">
                      {formatTemplate(t.landing.s5LiveSummary, { said: "7, 7, 8", heard: "7, 6, 7" })}
                    </span>
                    <MisheardMark kind="box" tone="ink-muted" show strokeWidth={1.5} padding={[3, 8]}>
                      <span className="font-mono text-xs font-medium text-ink-muted">
                        {t.landing.s5VerdictNoise}
                      </span>
                    </MisheardMark>
                  </div>
                  <ScoreDotPlot
                    trueScores={[7, 7, 8]}
                    heardScores={[7, 6, 7]}
                    medianTrue={7}
                    medianHeard={7}
                    rangeTrue={[7, 8]}
                    rangeHeard={[6, 7]}
                    compact
                  />
                </div>
              </>
            )}
          </div>
        </div>
      </section>

      {/* S6: Advice that never touches how you speak (clean cards without redundant per-card EN/ID toggles) */}
      <section
        ref={s6Ref}
        aria-labelledby="s6-heading"
        className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6 sm:py-24"
      >
        <div className="max-w-3xl space-y-4">
          <ScrubHeading id="s6-heading" variant="s6" locale={locale} progress={h.s6} />
          <p className="text-lg text-ink">
            <MisheardMark kind="highlight" tone="pencil-tint" show={p6 > 0.2} multiline className="inline">
              <span className="px-1 font-medium">{t.landing.s6Highlight}</span>
            </MisheardMark>
          </p>
          <p className="text-base leading-relaxed text-ink-muted">{t.landing.s6Sub}</p>
        </div>

        <div className="mt-8 space-y-4">
          {t.landing.s6Tips.map((tip, idx) => {
            const cardP = clamp01((p6 - idx * 0.16) / 0.55);
            return (
              <article
                key={tip.id}
                className="rounded-[12px] border border-border-subtle bg-surface p-5"
                style={{
                  transform: `translateY(${(1 - cardP) * 20}px)`,
                  opacity: 0.35 + cardP * 0.65,
                }}
              >
                <div className="flex items-center gap-2.5">
                  <Badge variant="default" className="font-mono text-xs">
                    {tip.id}
                  </Badge>
                  <MisheardMark kind="underline" tone="pencil" show={cardP > 0.72} strokeWidth={1.5}>
                    <span className="text-xs font-medium text-ink-muted">{tip.tag}</span>
                  </MisheardMark>
                </div>
                <p className="mt-2.5 text-base leading-relaxed text-ink">
                  {locale === "id" ? tip.id_ID : tip.en}
                </p>
              </article>
            );
          })}
        </div>
      </section>

      {/* S7: Privacy */}
      <section
        id="privacy"
        ref={s7Ref}
        aria-labelledby="s7-heading"
        className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6 sm:py-24"
      >
        <div className="max-w-3xl">
          <ScrubHeading id="s7-heading" variant="s7" locale={locale} progress={h.s7} />
        </div>

        <div className="mt-6 h-1 w-full overflow-hidden rounded-full bg-border-subtle">
          <div
            className="h-full w-full origin-left rounded-full bg-heard-right"
            style={{ transform: `scaleX(${Math.max(0.05, p7)})` }}
          />
        </div>

        <ol className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <li
            className="rounded-[12px] border border-border-subtle bg-surface p-5"
            style={{
              opacity: 0.4 + clamp01(p7 * 2.5) * 0.6,
              transform: `translateY(${(1 - clamp01(p7 * 2.5)) * 12}px)`,
            }}
          >
            <Mic className="h-5 w-5 text-ink" strokeWidth={1.75} aria-hidden="true" />
            <h3 className="mt-3 text-base font-medium text-ink">{t.landing.s7Step1Title}</h3>
            <p className="mt-1 text-sm text-ink-muted">{t.landing.s7Step1Desc}</p>
          </li>

          <li
            className="rounded-[12px] border border-border-subtle bg-surface p-5"
            style={{
              opacity: 0.4 + clamp01((p7 - 0.15) * 2.5) * 0.6,
              transform: `translateY(${(1 - clamp01((p7 - 0.15) * 2.5)) * 12}px)`,
            }}
          >
            <Server className="h-5 w-5 text-ink" strokeWidth={1.75} aria-hidden="true" />
            <h3 className="mt-3 text-base font-medium text-ink">{t.landing.s7Step2Title}</h3>
            <p className="mt-1 text-sm text-ink-muted">{t.landing.s7Step2Desc}</p>
          </li>

          <li
            className="rounded-[12px] border border-border-subtle bg-surface p-5"
            style={{
              opacity: 0.4 + clamp01((p7 - 0.35) * 2.5) * 0.6,
              transform: `translateY(${(1 - clamp01((p7 - 0.35) * 2.5)) * 12}px)`,
            }}
          >
            <div className="flex flex-wrap items-center gap-2.5">
              <span
                className="inline-flex"
                style={{
                  opacity: lerp(1, 0.22, clamp01((p7 - 0.45) * 2.5)),
                  transform: `scale(${lerp(1, 0.86, clamp01((p7 - 0.45) * 2.5))})`,
                }}
              >
                <Volume2 className="h-5 w-5 text-pencil" strokeWidth={1.75} aria-hidden="true" />
              </span>
              <MisheardMark kind="crossed-off" tone="pencil" show={p7 > 0.62} strokeWidth={1.75}>
                <span className="font-mono text-xs text-ink-muted">WAV</span>
              </MisheardMark>
              {/* A labelled, separate success chip: a bare check right after the crossed-off WAV read like an error. */}
              <span
                className="ml-2 inline-flex items-center gap-1 rounded-full border border-heard-right/40 bg-heard-right-tint px-2 py-0.5 text-xs font-medium text-heard-right"
                style={{ opacity: clamp01((p7 - 0.55) * 3) }}
              >
                <Check className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                {t.landing.s7Discarded}
              </span>
            </div>
            <h3 className="mt-3 text-base font-medium text-ink">{t.landing.s7Step3Title}</h3>
            <p className="mt-1 text-sm text-ink-muted">{t.landing.s7Step3Desc}</p>
          </li>

          <li
            className="flex flex-col justify-between gap-4 rounded-[12px] border border-border-subtle bg-surface p-5"
            style={{
              opacity: 0.4 + clamp01((p7 - 0.55) * 2.5) * 0.6,
              transform: `translateY(${(1 - clamp01((p7 - 0.55) * 2.5)) * 12}px)`,
            }}
          >
            <div>
              <Trash2 className="h-5 w-5 text-ink-muted" strokeWidth={1.75} aria-hidden="true" />
              <h3 className="mt-3 text-base font-medium text-ink">{t.landing.s7Step4Title}</h3>
              <p className="mt-1 text-sm text-ink-muted">{t.landing.s7Step4Desc}</p>
            </div>
            <div>
              <DataSheet triggerLabel={t.landing.s7DeletePreview} variant="secondary" />
            </div>
          </li>
        </ol>
      </section>

      {/* S8: Final CTA */}
      <section
        ref={s8Ref}
        aria-labelledby="s8-heading"
        className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6 sm:py-24"
      >
        <div className="max-w-4xl space-y-5">
          <ScrubHeading id="s8-heading" variant="s8" locale={locale} progress={h.s8} />
          <div
            className="space-y-5"
            style={{
              transform: `translateY(${(1 - p8) * 16}px)`,
              opacity: 0.55 + p8 * 0.45,
            }}
          >
            <p className="max-w-2xl text-lg text-ink-muted">{t.landing.s8Sub}</p>
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <Button asChild size="lg">
                <Link href="/sample">
                  <span>{t.landing.ctaSample}</span>
                  <ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                </Link>
              </Button>
              <Button asChild size="lg" variant="secondary">
                <Link href={closed ? "/sample" : "/start"}>
                  <Mic className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  <span>{t.landing.ctaRecord}</span>
                </Link>
              </Button>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
