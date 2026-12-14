"use client";

import { useState } from "react";
import { Check, Copy, Mail, RotateCcw } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { toast } from "sonner";
import { useApp } from "@/components/providers";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { Report } from "@/lib/schemas";

type QuickKey = "company" | "position" | "interviewDate" | "yourName";

// Placeholders written by buildEmail (src/lib/email.ts), plus the signature line.
const QUICK_FIELDS: Array<{ key: QuickKey; token: string; maxLength: number }> = [
  { key: "company", token: "[Company]", maxLength: 80 },
  { key: "position", token: "[Position]", maxLength: 80 },
  { key: "interviewDate", token: "[Interview date]", maxLength: 40 },
  { key: "yourName", token: "[Your name]", maxLength: 80 },
];

const EMPTY: Record<QuickKey, string> = { company: "", position: "", interviewDate: "", yourName: "" };

// Same cleaning as the server template: a value can never add lines or headers to a mailto: link.
const clean = (value: string) => value.replace(/[\r\n\t]+/g, " ").trim();

function fill(template: string, values: Record<QuickKey, string>): string {
  return QUICK_FIELDS.reduce((text, f) => (clean(values[f.key]) ? text.split(f.token).join(clean(values[f.key])) : text), template);
}

export function EmailTemplateCard({
  subject: templateSubject,
  body: templateBody,
  verdict,
}: {
  subject: string;
  body: string;
  verdict: Report["verdict"];
}) {
  const { t } = useApp();
  const [values, setValues] = useState(EMPTY);
  // Set once the user types in the subject or body; from then on the quick fields stop rewriting the text.
  const [manual, setManual] = useState<{ subject: string; body: string } | null>(null);
  const [copied, setCopied] = useState(false);

  const subject = manual?.subject ?? fill(templateSubject, values);
  const body = manual?.body ?? fill(templateBody, values);
  const fields = QUICK_FIELDS.filter((f) => templateSubject.includes(f.token) || templateBody.includes(f.token));
  const labels: Record<QuickKey, { label: string; placeholder: string }> = {
    company: { label: t.attempt.companyLabel, placeholder: t.attempt.companyPlaceholder },
    position: { label: t.attempt.positionLabel, placeholder: t.attempt.positionPlaceholder },
    interviewDate: { label: t.attempt.dateLabel, placeholder: t.attempt.datePlaceholder },
    yourName: { label: t.report.yourNameLabel, placeholder: t.report.yourNamePlaceholder },
  };

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(`Subject: ${subject}\n\n${body}`);
      setCopied(true);
      toast.success(t.report.copied);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      toast.error(t.errors.generic);
    }
  }

  const mailtoHref = `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;

  const editor = (
    <div className="mt-4 space-y-4">
      {fields.length > 0 && (
        <fieldset>
          <legend className="text-sm font-medium text-ink">{t.attempt.emailFieldsTitle}</legend>
          <p className="mt-0.5 text-xs text-ink-muted">{t.attempt.emailFieldsDesc}</p>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {fields.map((f) => (
              <div key={f.key}>
                <label htmlFor={`email-${f.key}`} className="mb-1 block text-xs text-ink-muted">
                  {labels[f.key].label}
                </label>
                <Input
                  id={`email-${f.key}`}
                  maxLength={f.maxLength}
                  value={values[f.key]}
                  onChange={(e) => setValues((prev) => ({ ...prev, [f.key]: e.target.value }))}
                  placeholder={labels[f.key].placeholder}
                />
              </div>
            ))}
          </div>
          {manual && (
            <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-ink-muted">
              <span>{t.report.emailEditedNote}</span>
              <Button type="button" variant="ghost" size="sm" onClick={() => setManual(null)}>
                <RotateCcw className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                <span>{t.report.emailResetTemplate}</span>
              </Button>
            </div>
          )}
        </fieldset>
      )}

      <div>
        <label htmlFor="email-subject" className="mb-1.5 block text-xs font-medium text-ink-muted">
          {t.report.emailSubject}
        </label>
        <Textarea
          id="email-subject"
          rows={2}
          value={subject}
          // A subject is one line: line breaks would split the mailto: header.
          onChange={(e) => setManual({ subject: e.target.value.replace(/[\r\n]+/g, " "), body })}
          className="min-h-0 resize-none font-sans text-sm"
        />
      </div>
      <div>
        <label htmlFor="email-body" className="mb-1.5 block text-xs font-medium text-ink-muted">
          {t.report.emailBody}
        </label>
        <Textarea
          id="email-body"
          rows={9}
          value={body}
          onChange={(e) => setManual({ subject, body: e.target.value })}
          className="font-sans text-sm"
        />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="secondary" size="sm" onClick={handleCopy}>
          <AnimatePresence mode="wait" initial={false}>
            {copied ? (
              <motion.span
                key="check"
                initial={{ opacity: 0, scale: 0.4 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.4 }}
                transition={{ type: "spring", stiffness: 420, damping: 34, mass: 0.9 }}
                className="inline-flex"
              >
                <Check className="h-4 w-4 text-heard-right" strokeWidth={1.75} aria-hidden="true" />
              </motion.span>
            ) : (
              <motion.span
                key="copy"
                initial={{ opacity: 0, scale: 0.4 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.4 }}
                transition={{ type: "spring", stiffness: 420, damping: 34, mass: 0.9 }}
                className="inline-flex"
              >
                <Copy className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              </motion.span>
            )}
          </AnimatePresence>
          <span>{copied ? t.report.copied : t.report.copyEmail}</span>
        </Button>

        <Button asChild size="sm">
          <a href={mailtoHref}>
            <Mail className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            <span>{t.report.openMailto}</span>
          </a>
        </Button>
      </div>
    </div>
  );

  return (
    <section aria-labelledby="email-heading" className="rounded-[12px] border border-border-subtle bg-surface p-6">
      <h3 id="email-heading" className="text-title text-ink">
        {t.report.emailTitle}
      </h3>
      <p className="mt-1 text-sm text-ink-muted">{t.report.emailDisclaimer}</p>

      {verdict === "meaningful" ? (
        editor
      ) : (
        // No measured score loss: the draft stays folded so the report does not push a review request.
        <details className="mt-4 border-t border-border-subtle pt-1">
          <summary className="min-h-11 cursor-pointer py-2.5 text-sm font-medium text-ink transition-colors duration-[160ms] hover:text-pencil">
            {t.report.emailOpenDraft}
          </summary>
          <p className="mt-2 text-sm text-ink-muted">{t.report.emailNotNeeded}</p>
          {editor}
        </details>
      )}
    </section>
  );
}
