"use client";

import { useState } from "react";
import { Globe } from "lucide-react";
import { useApp } from "@/components/providers";
import { Badge } from "@/components/ui/badge";
import type { Report } from "@/lib/schemas";

export function TipsList({ tips }: { tips: Report["tips"] }) {
  const { t, locale } = useApp();
  const [overrideLang, setOverrideLang] = useState<"en" | "id" | null>(null);
  const activeLang = overrideLang ?? locale;

  return (
    <section aria-labelledby="tips-heading" className="rounded-[12px] border border-border-subtle bg-surface p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 id="tips-heading" className="text-title text-ink">
          {t.report.tipsTitle}
        </h3>
        <button
          type="button"
          onClick={() => setOverrideLang(activeLang === "en" ? "id" : "en")}
          aria-label={t.nav.toggleLanguage}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-[6px] px-2.5 font-mono text-xs text-ink-muted transition-[background-color,color] duration-[160ms] hover:bg-canvas hover:text-ink cursor-pointer"
        >
          <Globe className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
          <span>{activeLang.toUpperCase()}</span>
        </button>
      </div>

      {tips.length === 0 ? (
        <p className="mt-4 text-sm text-ink-muted">{t.report.tipsEmpty}</p>
      ) : (
        <ol className="mt-4 space-y-3">
          {tips.map((tip) => (
            <li key={tip.id} className="rounded-[8px] border border-border-subtle bg-canvas p-4">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="default" className="font-mono">
                  {tip.id}
                </Badge>
                {tip.terms && tip.terms.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {tip.terms.map((term) => (
                      <Badge key={term} variant="pencil" className="font-mono">
                        {term}
                      </Badge>
                    ))}
                  </div>
                )}
              </div>
              <p className="mt-2 text-base leading-relaxed text-ink">
                {activeLang === "id" ? tip.id_ID : tip.en}
              </p>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
