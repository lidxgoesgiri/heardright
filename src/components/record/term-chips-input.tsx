"use client";

import { useState, type FormEvent } from "react";
import { Plus, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useApp } from "@/components/providers";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

export type TermChip = {
  term: string;
  kind: "term" | "name";
};

const MAX_TERMS = 10;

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

  function handleAdd(e?: FormEvent) {
    e?.preventDefault();
    const cleaned = draft.trim().slice(0, 40);
    if (!cleaned || value.length >= MAX_TERMS) return;
    if (value.some((v) => v.term.toLowerCase() === cleaned.toLowerCase())) {
      setDraft("");
      return;
    }
    onChange([...value, { term: cleaned, kind }]);
    setDraft("");
  }

  function handleRemove(term: string) {
    onChange(value.filter((item) => item.term !== term));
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
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              handleAdd();
            }
          }}
          maxLength={40}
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
          aria-label="Term type"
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
