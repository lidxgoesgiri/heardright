"use client";

import { useState, type FormEvent } from "react";
import { Plus, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useApp } from "@/components/providers";
import { formatTemplate } from "@/i18n";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

export type TermChip = {
  term: string;
  kind: "term" | "name";
};

const MAX_TERMS = 10;
const MAX_TERM_CHARS = 40;

/** Splits a typed or pasted list on commas or semicolons and appends new terms, unique case-insensitively, up to `max`. */
export function parseTermDraft(
  raw: string,
  existing: TermChip[],
  kind: "term" | "name",
  max = MAX_TERMS,
): { next: TermChip[]; added: number; duplicates: string[]; capped: boolean } {
  const next = [...existing];
  const duplicates: string[] = [];
  let capped = false;
  for (const part of raw.split(/[,;]/)) {
    const term = part.trim().slice(0, MAX_TERM_CHARS).trim();
    if (!term) continue;
    if (next.some((c) => c.term.toLowerCase() === term.toLowerCase())) duplicates.push(term);
    else if (next.length >= max) capped = true;
    else next.push({ term, kind });
  }
  return { next, added: next.length - existing.length, duplicates, capped };
}

export function TermChipsInput({
  value,
  onChange,
  disabled = false,
}: {
  value: TermChip[];
  onChange: (next: TermChip[]) => void;
  disabled?: boolean;
}) {
  const { t } = useApp();
  const [draft, setDraft] = useState("");
  const [kind, setKind] = useState<"term" | "name">("term");
  const [feedback, setFeedback] = useState("");

  function handleAdd(e?: FormEvent) {
    e?.preventDefault();
    if (!draft.trim()) return;
    const result = parseTermDraft(draft, value, kind);
    if (result.added > 0) onChange(result.next);
    setDraft("");
    setFeedback(
      [
        result.duplicates.length ? formatTemplate(t.record.termsDuplicate, { terms: result.duplicates.join(", ") }) : "",
        result.capped ? t.record.termsLimitReached : "",
      ]
        .filter(Boolean)
        .join(" "),
    );
  }

  function handleRemove(term: string) {
    onChange(value.filter((item) => item.term !== term));
    setFeedback("");
  }

  function handleToggleKind(term: string) {
    onChange(
      value.map((item) =>
        item.term === term ? { ...item, kind: item.kind === "term" ? "name" : "term" } : item,
      ),
    );
  }

  return (
    <section aria-labelledby="terms-heading" className="rounded-[12px] border border-border-subtle bg-surface p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="terms-heading" className="text-sm font-medium text-ink">
          {t.record.termsTitle}
        </h2>
        <span className="font-mono text-xs tabular-nums text-ink-muted">
          {value.length}/{MAX_TERMS}
        </span>
      </div>
      <p className="mt-1 text-sm text-ink-muted">{t.record.termsDesc}</p>

      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <Input
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value);
            setFeedback("");
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              handleAdd();
            }
          }}
          // A pasted comma list holds up to 10 terms of 40 characters each.
          maxLength={MAX_TERMS * (MAX_TERM_CHARS + 2)}
          disabled={disabled || value.length >= MAX_TERMS}
          placeholder={t.record.termsPlaceholder}
          aria-label={t.record.termsTitle}
          className="flex-1"
        />
        <ToggleGroup
          type="single"
          value={kind}
          onValueChange={(v) => {
            if (v === "term" || v === "name") setKind(v);
          }}
          aria-label={t.record.termTypeLabel}
          className="w-fit shrink-0 self-start sm:self-auto"
        >
          <ToggleGroupItem value="term">{t.record.termKindTerm}</ToggleGroupItem>
          <ToggleGroupItem value="name">{t.record.termKindName}</ToggleGroupItem>
        </ToggleGroup>
        <Button
          type="button"
          variant="secondary"
          disabled={disabled || !draft.trim() || value.length >= MAX_TERMS}
          onClick={() => handleAdd()}
        >
          <Plus className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          <span>{t.record.termsAdd}</span>
        </Button>
      </div>

      <p role="status" className={feedback ? "mt-2 text-xs text-ink-muted" : "sr-only"}>
        {feedback}
      </p>

      {value.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-2">
          <AnimatePresence initial={false}>
            {value.map((item) => (
              <motion.li
                key={item.term}
                layout
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.9, transition: { duration: 0.12 } }}
                transition={{ type: "spring", stiffness: 420, damping: 34, mass: 0.9 }}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-border-subtle bg-canvas pl-3 pr-1.5 text-sm"
              >
                <span className="font-mono text-xs text-ink">{item.term}</span>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => handleToggleKind(item.term)}
                  className="rounded-full border border-border-subtle bg-surface px-2 py-0.5 text-[11px] text-ink-muted hover:text-ink cursor-pointer"
                >
                  {item.kind === "name" ? t.record.termKindName : t.record.termKindTerm}
                </button>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => handleRemove(item.term)}
                  aria-label={`${t.record.termsRemove} ${item.term}`}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-full text-ink-muted hover:bg-surface hover:text-ink cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                </button>
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>
      )}
    </section>
  );
}
