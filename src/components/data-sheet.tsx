"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Trash2, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { useApp } from "@/components/providers";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import {
  deleteCurrentSession,
  fetchSessionAttempts,
  getSessionSnapshot,
  subscribeSession,
} from "@/lib/api";
import { questionById } from "@/lib/questions";
import type { AttemptSummary } from "@/lib/schemas";

const HISTORY_SHOWN = 10;

export function DataSheet({
  triggerLabel,
  variant = "ghost",
}: {
  triggerLabel?: string;
  variant?: "ghost" | "secondary" | "inline";
}) {
  const { t, locale } = useApp();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [history, setHistory] = useState<AttemptSummary[] | null>(null);
  const [historyError, setHistoryError] = useState(false);
  const [historyReloadTick, setHistoryReloadTick] = useState(0);
  const historyRequestRef = useRef<AbortController | null>(null);
  const session = useSyncExternalStore(subscribeSession, getSessionSnapshot, () => null);
  const sessionId = session?.sessionId;

  // Load the session's attempts each time the sheet opens; aborted on close so no state lands after unmount.
  useEffect(() => {
    if (!open || !sessionId) return;
    const request = new AbortController();
    historyRequestRef.current = request;
    fetchSessionAttempts(request.signal)
      .then((list) => {
        if (!request.signal.aborted) {
          setHistoryError(false);
          setHistory(list);
        }
      })
      .catch(() => {
        if (!request.signal.aborted) {
          setHistoryError(true);
        }
      });
    return () => request.abort();
  }, [open, sessionId, historyReloadTick]);

  async function handleDelete() {
    // Stop the history request first: a fetch still running when the session goes away ends as a console error.
    historyRequestRef.current?.abort();
    setDeleting(true);
    try {
      await deleteCurrentSession();
      setHistory(null);
      setHistoryError(false);
      setOpen(false);
      toast.success(t.dataSheet.deletedToast);
      router.replace("/start");
    } catch {
      toast.error(t.errors.generic);
    } finally {
      setDeleting(false);
    }
  }

  const statusLabel = (a: AttemptSummary) =>
    a.status === "graded" && a.verdict ? t.report.verdictBadge[a.verdict] : t.dataSheet.statusLabels[a.status];
  const statusVariant = (a: AttemptSummary) =>
    a.verdict === "meaningful" ? "pencil" : a.verdict === "not_meaningful" ? "heardRight" : "muted";

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        {variant === "inline" ? (
          <button
            type="button"
            className="cursor-pointer text-xs text-ink-muted underline-offset-4 transition-colors hover:text-ink hover:underline"
          >
            {triggerLabel ?? t.nav.yourData}
          </button>
        ) : (
          <Button variant={variant} size="sm" className="text-ink-muted hover:text-ink">
            <ShieldCheck className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            <span>{triggerLabel ?? t.nav.yourData}</span>
          </Button>
        )}
      </SheetTrigger>
      <SheetContent closeLabel={t.nav.close}>
        <SheetHeader>
          <SheetTitle>{t.dataSheet.title}</SheetTitle>
          <SheetDescription>{t.dataSheet.description}</SheetDescription>
        </SheetHeader>

        <div className="mt-6 flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto">
          {session ? (
            <dl className="space-y-4 rounded-[12px] border border-border-subtle bg-canvas p-4 text-sm">
              <div>
                <dt className="text-ink-muted">{t.dataSheet.sessionIdLabel}</dt>
                <dd className="mt-1 break-all font-mono text-xs text-ink">{session.sessionId}</dd>
              </div>
              <div>
                <dt className="text-ink-muted">{t.dataSheet.consentLabel}</dt>
                <dd className="mt-1 font-medium text-ink">
                  {session.consentResearch ? t.dataSheet.consentYes : t.dataSheet.consentNo}
                </dd>
              </div>
            </dl>
          ) : (
            <div className="rounded-[12px] border border-border-subtle bg-canvas p-4 text-sm text-ink-muted">
              {t.dataSheet.noSession}
            </div>
          )}

          {session && (
            <section aria-labelledby="history-heading" className="space-y-3">
              <h3 id="history-heading" className="text-sm font-medium text-ink">
                {t.dataSheet.historyTitle}
              </h3>
              {historyError ? (
                <div className="space-y-2 rounded-[8px] border border-border-subtle bg-canvas p-3">
                  <p className="text-sm text-ink-muted">{t.dataSheet.historyError}</p>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      setHistoryError(false);
                      setHistory(null);
                      setHistoryReloadTick((n) => n + 1);
                    }}
                  >
                    {t.start.retry}
                  </Button>
                </div>
              ) : history === null ? (
                <p className="text-sm text-ink-muted">{t.dataSheet.historyLoading}</p>
              ) : history.length === 0 ? (
                <p className="text-sm text-ink-muted">{t.dataSheet.historyEmpty}</p>
              ) : (
                <ul className="space-y-2">
                  {history.slice(0, HISTORY_SHOWN).map((a) => (
                    <li key={a.attemptId}>
                      <Link
                        href={`/attempt/${encodeURIComponent(a.attemptId)}`}
                        onClick={() => setOpen(false)}
                        className="block rounded-[8px] border border-border-subtle bg-canvas p-3 transition-colors duration-[160ms] hover:border-ink"
                      >
                        <span className="line-clamp-2 text-sm text-ink">
                          {questionById(a.questionId)?.text ?? a.questionId}
                        </span>
                        <span className="mt-2 flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                          <Badge variant={statusVariant(a)} className="font-mono text-xs">
                            {statusLabel(a)}
                          </Badge>
                          {a.parentAttemptId && <span>{t.dataSheet.reRecordTag}</span>}
                          <time dateTime={a.createdAt} className="font-mono tabular-nums">
                            {new Date(a.createdAt).toLocaleString(locale === "id" ? "id-ID" : "en-US", {
                              dateStyle: "medium",
                              timeStyle: "short",
                            })}
                          </time>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}

          {session && (
            <div className="mt-auto border-t border-border-subtle pt-4">
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button variant="secondary" className="w-full justify-center border-pencil/45 text-pencil hover:bg-pencil-tint">
                    <Trash2 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                    <span>{t.dataSheet.deleteBtn}</span>
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>{t.dataSheet.confirmTitle}</AlertDialogTitle>
                    <AlertDialogDescription>{t.dataSheet.confirmBody}</AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel disabled={deleting}>{t.dataSheet.confirmCancel}</AlertDialogCancel>
                    <AlertDialogAction destructive disabled={deleting} onClick={handleDelete}>
                      {deleting ? t.dataSheet.deleting : t.dataSheet.confirmAction}
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </div>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
