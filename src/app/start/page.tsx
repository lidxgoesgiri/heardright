"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { SiteHeader } from "@/components/site-header";
import { ModeBanner } from "@/components/mode-banner";
import { ErrorState } from "@/components/error-state";
import { useApp } from "@/components/providers";
import { formatTemplate } from "@/i18n";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  ApiClientError,
  changeConsent,
  fetchHealth,
  fetchQuestions,
  readConsentChoice,
  subscribeSession,
  updateSessionConsent,
  USE_MOCK,
  writeConsentDraft,
  type QuestionItem,
  type ServiceMode,
} from "@/lib/api";
import { categoryGroupOf, QUESTION_NUMBERS, type CategoryGroup } from "@/lib/questions";

const GROUP_ORDER: CategoryGroup[] = ["behavior", "growth", "motivation"];

export default function StartPage() {
  const { t, locale } = useApp();
  const router = useRouter();
  const [questions, setQuestions] = useState<QuestionItem[]>([]);
  const [mode, setMode] = useState<ServiceMode>("normal");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<ApiClientError | null>(null);
  // A tick is saved as a draft at once (survives a reload) and sent to the session when a question is picked.
  const consentResearch = useSyncExternalStore(subscribeSession, readConsentChoice, () => false);
  const [startingId, setStartingId] = useState<string | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<"all" | CategoryGroup>("all");
  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const [qs, health] = await Promise.all([fetchQuestions(), fetchHealth()]);
        if (!active) return;
        setQuestions(qs);
        setMode(health.mode);
        setError(null);
      } catch (e) {
        if (!active) return;
        setError(e instanceof ApiClientError ? e : new ApiClientError(500, "generic", t.start.errorLoad));
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [reloadTick, t.start.errorLoad]);

  function handleRetry() {
    setLoading(true);
    setError(null);
    setReloadTick((n) => n + 1);
  }

  const categories = useMemo(
    () => ["all" as const, ...GROUP_ORDER.filter((g) => questions.some((q) => categoryGroupOf(q.category) === g))],
    [questions],
  );

  const visibleQuestions = useMemo(
    () =>
      selectedCategory === "all"
        ? questions
        : questions.filter((q) => categoryGroupOf(q.category) === selectedCategory),
    [questions, selectedCategory],
  );

  async function handleConsent(value: boolean) {
    try {
      await changeConsent(value);
    } catch (e) {
      setError(e instanceof ApiClientError ? e : new ApiClientError(500, "generic", t.errors.generic));
    }
  }

  async function handleChoose(questionId: string) {
    if (mode === "closed") return;
    setStartingId(questionId);
    setError(null);
    try {
      await updateSessionConsent(consentResearch);
      writeConsentDraft(null);
      router.push(`/record?q=${encodeURIComponent(questionId)}`);
    } catch (e) {
      setError(e instanceof ApiClientError ? e : new ApiClientError(500, "generic", t.errors.generic));
      setStartingId(null);
    }
  }

  return (
    <>
      <SiteHeader />
      <ModeBanner mode={mode} />

      <main id="main-content" className="mx-auto w-full max-w-3xl flex-1 px-4 py-8 sm:px-6 sm:py-12">
        <div className="space-y-2">
          <h1 className="text-display text-ink">{t.start.title}</h1>
          <p className="max-w-2xl text-base text-ink-muted">{t.start.subtitle}</p>
          {locale === "id" && <p className="max-w-2xl text-sm text-ink-muted">{t.start.englishInterviewNotice}</p>}
        </div>

        {USE_MOCK && (
          <Alert variant="caution" className="mt-6">
            <p className="text-sm text-ink">{t.start.mockBanner}</p>
          </Alert>
        )}

        {/* Research consent opt-in (unchecked by default) */}
        <section
          aria-labelledby="consent-heading"
          className="mt-6 rounded-[12px] border border-border-subtle bg-surface p-5"
        >
          <h2 id="consent-heading" className="text-sm font-medium text-ink">
            {t.start.consentTitle}
          </h2>
          <label className="mt-3 flex min-h-11 cursor-pointer items-start gap-3">
            <input
              type="checkbox"
              checked={consentResearch}
              onChange={(e) => void handleConsent(e.target.checked)}
              className="mt-1 h-5 w-5 shrink-0 rounded-[4px] border border-border-input accent-ink"
            />
            <span className="space-y-1 text-sm">
              <span className="block font-medium text-ink">{t.start.consentLabel}</span>
              <span className="block text-ink-muted">{t.start.consentDesc}</span>
            </span>
          </label>
        </section>

        {error && (
          <div className="mt-6">
            <ErrorState error={error} onRetry={handleRetry} />
          </div>
        )}

        {/* Category filter */}
        {!loading && categories.length > 2 && (
          <div className="mt-6 flex flex-wrap gap-2" role="group" aria-label={t.start.categoriesLabel}>
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                aria-pressed={selectedCategory === cat}
                className={`min-h-11 rounded-full border px-3.5 text-sm transition-colors duration-[160ms] cursor-pointer ${
                  selectedCategory === cat
                    ? "border-ink bg-ink text-canvas"
                    : "border-border-subtle bg-surface text-ink-muted hover:text-ink"
                }`}
              >
                {cat === "all" ? t.start.categoryAll : t.start.categoryGroups[cat]}
              </button>
            ))}
          </div>
        )}

        {/* Questions list */}
        <div className="mt-6 space-y-3" aria-busy={loading}>
          {loading
            ? Array.from({ length: 5 }).map((_, idx) => (
                <div key={idx} className="rounded-[12px] border border-border-subtle bg-surface p-5">
                  <Skeleton className="h-4 w-24" />
                  <Skeleton className="mt-3 h-6 w-full max-w-lg" />
                </div>
              ))
            : visibleQuestions.map((q) => {
                const isStarting = startingId === q.id;
                return (
                  <article
                    key={q.id}
                    className="flex flex-col justify-between gap-4 rounded-[12px] border border-border-subtle bg-surface p-5 sm:flex-row sm:items-center"
                  >
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex items-center gap-2">
                        <Badge variant="muted" className="font-mono text-xs">
                          {formatTemplate(t.start.questionNumber, { n: QUESTION_NUMBERS[q.id] })}
                        </Badge>
                        <span className="text-xs text-ink-muted">
                          {(t.start.categoryLabels as Record<string, string | undefined>)[q.category] ?? q.category}
                        </span>
                      </div>
                      <p className="text-base font-medium leading-snug text-ink">{q.text}</p>
                    </div>

                    <Button
                      type="button"
                      disabled={mode === "closed" || startingId !== null}
                      onClick={() => void handleChoose(q.id)}
                      className="shrink-0"
                    >
                      <span>{isStarting ? t.start.starting : t.start.selectQuestion}</span>
                      <ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                    </Button>
                  </article>
                );
              })}
        </div>
      </main>
    </>
  );
}
