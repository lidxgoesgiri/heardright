"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, Mic, RotateCcw, ShieldCheck, VolumeX } from "lucide-react";
import { useReducedMotion } from "motion/react";
import { useApp } from "@/components/providers";
import { MisheardMark } from "@/components/misheard-mark";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

const SAID_WORDS = [
  "Last",
  "year",
  "I",
  "moved",
  "our",
  "payment",
  "service",
  "from",
  "a",
  "single",
  "server",
  "to",
  "Kubernetes",
  "and",
  "set",
  "up",
  "Grafana",
  "monitoring.",
];

const HEARD_WORDS = [
  "Last",
  "year",
  "I",
  "moved",
  "our",
  "payment",
  "service",
  "from",
  "a",
  "single",
  "server",
  "to",
  "Kabir Netts",
  "and",
  "set",
  "up",
  "griffin a",
  "monitoring.",
];

const MISHEARD_INDICES = new Set([12, 16]);

export function HeroSection({ closed = false }: { closed?: boolean }) {
  const { t, locale } = useApp();
  const reducedMotion = useReducedMotion();

  // Start fully visible so SSR HTML, no-JS, and reduced-motion render complete content immediately.
  const [visibleCount, setVisibleCount] = useState(SAID_WORDS.length);
  const [showMarks, setShowMarks] = useState(true);
  const [showScoreChip, setShowScoreChip] = useState(true);
  const [canReplay, setCanReplay] = useState(true);
  const [playId, setPlayId] = useState(0);

  const sectionRef = useRef<HTMLElement | null>(null);
  const stripCardRef = useRef<HTMLDivElement | null>(null);
  const timersRef = useRef<number[]>([]);

  const clearTimers = useCallback(() => {
    for (const id of timersRef.current) window.clearTimeout(id);
    timersRef.current = [];
  }, []);

  const playSequence = useCallback(() => {
    clearTimers();
    if (reducedMotion) {
      setVisibleCount(SAID_WORDS.length);
      setShowMarks(true);
      setShowScoreChip(true);
      setCanReplay(true);
      return;
    }

    setCanReplay(false);
    setShowMarks(false);
    setShowScoreChip(false);
    setVisibleCount(0);

    // 0.55s -> 1.55s: reveal 18 tokens smoothly across both lanes
    SAID_WORDS.forEach((_, idx) => {
      const id = window.setTimeout(() => {
        setVisibleCount(idx + 1);
      }, 550 + idx * 55);
      timersRef.current.push(id);
    });

    // 1.7s: draw hand-drawn proofreader pencil marks
    timersRef.current.push(window.setTimeout(() => setShowMarks(true), 1700));
    // 2.4s: reveal sample score chip
    timersRef.current.push(window.setTimeout(() => setShowScoreChip(true), 2400));
    // 3.3s: show Replay control (under 4.2s total, plays once -> WCAG 2.2.2)
    timersRef.current.push(window.setTimeout(() => setCanReplay(true), 3300));
  }, [clearTimers, reducedMotion]);

  // One-shot hero word entrance + continuous scroll scrub on the transcript strip (zero SplitText DOM mutation!)
  useEffect(() => {
    if (reducedMotion) return;
    let cancelled = false;
    let cleanup: (() => void) | null = null;

    const startTimer = window.setTimeout(() => {
      if (!cancelled) playSequence();
    }, 0);

    void (async () => {
      try {
        const [{ gsap }, { ScrollTrigger }] = await Promise.all([
          import("gsap"),
          import("gsap/ScrollTrigger"),
        ]);
        if (cancelled || !sectionRef.current) return;
        gsap.registerPlugin(ScrollTrigger);

        const ctx = gsap.context(() => {
          // Word-by-word gentle vertical settle without touching text DOM or opacity (LCP stays immediate)
          gsap.fromTo(
            "[data-hero-word]",
            { y: 10 },
            { y: 0, duration: 0.52, stagger: 0.04, ease: "power3.out", clearProps: "transform" },
          );

          // Continuous scroll scrub as user begins scrolling from hero into S2
          if (stripCardRef.current) {
            gsap.fromTo(
              stripCardRef.current,
              { y: 0, scale: 1 },
              {
                y: -22,
                scale: 0.985,
                ease: "none",
                scrollTrigger: {
                  trigger: sectionRef.current,
                  start: "top top",
                  end: "bottom top",
                  scrub: 0.6,
                  invalidateOnRefresh: true,
                },
              },
            );
          }
        }, sectionRef);

        cleanup = () => ctx.revert();
      } catch {
        // Fallback keeps static hero intact.
      }
    })();

    return () => {
      cancelled = true;
      window.clearTimeout(startTimer);
      clearTimers();
      cleanup?.();
    };
  }, [playSequence, clearTimers, reducedMotion, playId]);

  const line1PrefixWords = t.landing.heroLine1Prefix.trim().split(/\s+/);
  const line2PrefixWords = t.landing.heroLine2Prefix.trim().split(/\s+/);

  return (
    <section
      ref={sectionRef}
      className="mx-auto w-full max-w-6xl px-4 pb-16 pt-8 sm:px-6 sm:pb-20 sm:pt-10"
    >
      <div className="max-w-5xl">
        {/* LCP Headline: React owns every word span -> switching EN/ID is 100% atomic with zero DOM drift */}
        <h1 className="text-display-xl text-ink">
          <span className="flex flex-wrap items-baseline gap-x-[0.26em]">
            {line1PrefixWords.map((w, idx) => (
              <span key={`l1-${locale}-${idx}`} data-hero-word className="inline-block">
                {w}
              </span>
            ))}
            <em data-hero-word className="inline-block whitespace-nowrap italic">
              <MisheardMark
                kind="underline"
                tone="heard-right"
                show={showMarks}
                strokeWidth={2}
                padding={[0, 2]}
              >
                <span>{t.landing.heroLine1Quote}</span>
              </MisheardMark>
            </em>
          </span>

          <span className="mt-1.5 flex flex-wrap items-baseline gap-x-[0.26em]">
            {line2PrefixWords.map((w, idx) => (
              <span key={`l2-${locale}-${idx}`} data-hero-word className="inline-block">
                {w}
              </span>
            ))}
            <span data-hero-word className="inline-flex items-center whitespace-nowrap align-baseline">
              <MisheardMark
                kind="strike"
                tone="pencil"
                show={showMarks}
                strokeWidth={2.5}
                padding={[0, 4]}
                className="inline-block leading-[1.05]"
              >
                <span className="inline-block rounded-[6px] bg-pencil-tint/70 dark:bg-pencil/25 px-1.5 py-0.5 font-mono text-[0.68em] font-medium leading-none tracking-tight text-ink">
                  {t.landing.heroLine2Quote}
                </span>
              </MisheardMark>
            </span>
          </span>
        </h1>

        <p className="mt-5 max-w-2xl text-lg leading-relaxed text-ink-muted sm:text-xl">
          {t.landing.heroSub}
        </p>

        {/* Primary & Secondary CTAs */}
        <div className="mt-6 flex flex-wrap items-center gap-3">
          <Button asChild size="lg">
            <Link href="/sample">
              <span>{t.landing.ctaSample}</span>
              <ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            </Link>
          </Button>
          <Button asChild size="lg" variant="secondary">
            <Link href={closed ? "/sample" : "/start"} aria-disabled={closed}>
              <Mic className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              <span>{t.landing.ctaRecord}</span>
            </Link>
          </Button>
        </div>

        {/* Trust markers */}
        <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-ink-muted">
          <span className="inline-flex items-center gap-2">
            <VolumeX className="h-4 w-4 text-heard-right" strokeWidth={1.75} aria-hidden="true" />
            <span>{t.landing.trustAudio}</span>
          </span>
          <span className="inline-flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-heard-right" strokeWidth={1.75} aria-hidden="true" />
            <span>{t.landing.trustVoice}</span>
          </span>
        </div>
      </div>

      {/* Signature Motif: Two-lane proofreader transcript strip (reserved height prevents CLS) */}
      <div
        ref={stripCardRef}
        className="mt-8 rounded-[12px] border border-border-subtle bg-surface p-5 sm:mt-9 sm:p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border-subtle pb-3">
          <span className="text-xs text-ink-muted">{t.landing.heroSourceNote}</span>
          <div className="flex items-center gap-2">
            <div
              className="flex items-center gap-2 transition-opacity duration-[240ms]"
              style={{ opacity: showScoreChip ? 1 : 0 }}
              aria-hidden={!showScoreChip}
            >
              <Badge variant="caution" className="whitespace-nowrap font-mono text-xs">
                {t.landing.sampleChipLabel}
              </Badge>
              <Badge variant="pencil" className="whitespace-nowrap font-mono text-xs tabular-nums">
                {t.landing.sampleScoreChip}
              </Badge>
            </div>
            {/* Stays in place while the sequence plays, so the row does not jump and the control is never lost. */}
            {!reducedMotion && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={!canReplay}
                onClick={() => setPlayId((n) => n + 1)}
                className="min-h-9 px-2.5 text-xs text-ink-muted hover:text-ink"
              >
                <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                <span>{canReplay ? t.landing.replay : t.landing.replaying}</span>
              </Button>
            )}
          </div>
        </div>

        {/* Top lane: What you said (Instrument Serif italic) */}
        <div className="mt-5 min-h-[4.25rem]">
          <p className="mb-1.5 text-xs text-ink-muted">{t.landing.saidLabel}</p>
          <p className="text-serif-spoken flex flex-wrap gap-x-1.5 gap-y-1 text-ink">
            {SAID_WORDS.map((word, idx) => {
              const revealed = idx < visibleCount;
              const isMisheard = MISHEARD_INDICES.has(idx);
              return (
                <span
                  key={`hero-said-${idx}`}
                  className="inline-block transition-opacity duration-[160ms]"
                  style={{ opacity: revealed ? 1 : 0.14 }}
                >
                  {isMisheard ? (
                    <MisheardMark kind="circle" tone="pencil" show={showMarks && revealed} padding={[2, 5]}>
                      <span>{word}</span>
                    </MisheardMark>
                  ) : (
                    word
                  )}
                </span>
              );
            })}
          </p>
        </div>

        <div className="my-4 border-t border-border-subtle" />

        {/* Bottom lane: What the machine heard (Geist Mono) */}
        <div className="min-h-[4.25rem]">
          <p className="mb-1.5 font-mono text-xs text-ink-muted">{t.landing.heardEngineBLabel}</p>
          <p className="text-mono-transcript flex flex-wrap gap-x-1.5 gap-y-1.5 text-ink">
            {HEARD_WORDS.map((word, idx) => {
              const revealed = idx < visibleCount;
              const isMisheard = MISHEARD_INDICES.has(idx);
              return (
                <span
                  key={`hero-heard-${idx}`}
                  className="inline-block transition-opacity duration-[160ms]"
                  style={{ opacity: revealed ? 1 : 0.14 }}
                >
                  {isMisheard ? (
                    <span className="inline-block rounded-[4px] bg-pencil-tint dark:bg-pencil/25 px-1.5 py-0.5 leading-snug">
                      <MisheardMark kind="strike" tone="pencil" show={showMarks && revealed} strokeWidth={1.75}>
                        <del className="no-underline">{word}</del>
                      </MisheardMark>
                    </span>
                  ) : (
                    word
                  )}
                </span>
              );
            })}
          </p>
        </div>
      </div>
    </section>
  );
}
