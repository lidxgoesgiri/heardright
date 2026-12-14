"use client";

import { useState } from "react";
import { Check, Copy, Mail } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { toast } from "sonner";
import { useApp } from "@/components/providers";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

export function EmailTemplateCard({ subject: initialSubject, body: initialBody }: { subject: string; body: string }) {
  const { t } = useApp();
  const [subject, setSubject] = useState(initialSubject);
  const [body, setBody] = useState(initialBody);
  const [copied, setCopied] = useState(false);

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

  return (
    <section aria-labelledby="email-heading" className="rounded-[12px] border border-border-subtle bg-surface p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 id="email-heading" className="text-title text-ink">
            {t.report.emailTitle}
          </h3>
          <p className="mt-1 text-sm text-ink-muted">{t.report.emailDisclaimer}</p>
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

      <div className="mt-4 space-y-3">
        <div>
          <label htmlFor="email-subject" className="mb-1.5 block text-xs font-medium text-ink-muted">
            {t.report.emailSubject}
          </label>
          <Input id="email-subject" value={subject} onChange={(e) => setSubject(e.target.value)} />
        </div>
        <div>
          <label htmlFor="email-body" className="mb-1.5 block text-xs font-medium text-ink-muted">
            {t.report.emailBody}
          </label>
          <Textarea
            id="email-body"
            rows={9}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            className="font-sans text-sm"
          />
        </div>
      </div>
    </section>
  );
}
