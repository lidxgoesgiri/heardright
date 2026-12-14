"use client";

import { useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { Trash2, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { useApp } from "@/components/providers";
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
  readStoredSession,
  SESSION_CHANGE_EVENT,
  type StoredSession,
} from "@/lib/api";

let cachedRaw: string | null | undefined;
let cachedSession: StoredSession | null = null;

function subscribeSession(cb: () => void) {
  window.addEventListener(SESSION_CHANGE_EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(SESSION_CHANGE_EVENT, cb);
    window.removeEventListener("storage", cb);
  };
}

function getSessionSnapshot(): StoredSession | null {
  try {
    const raw = window.localStorage.getItem("hr.session");
    if (raw === cachedRaw) return cachedSession;
    cachedRaw = raw;
    cachedSession = readStoredSession();
    return cachedSession;
  } catch {
    return null;
  }
}

export function DataSheet({
  triggerLabel,
  variant = "ghost",
}: {
  triggerLabel?: string;
  variant?: "ghost" | "secondary" | "inline";
}) {
  const { t } = useApp();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const session = useSyncExternalStore(subscribeSession, getSessionSnapshot, () => null);

  async function handleDelete() {
    setDeleting(true);
    try {
      await deleteCurrentSession();
      setOpen(false);
      toast.success(t.dataSheet.deletedToast);
      router.push("/start");
    } catch {
      toast.error(t.errors.generic);
    } finally {
      setDeleting(false);
    }
  }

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
      <SheetContent closeLabel="Close">
        <SheetHeader>
          <SheetTitle>{t.dataSheet.title}</SheetTitle>
          <SheetDescription>{t.dataSheet.description}</SheetDescription>
        </SheetHeader>

        <div className="mt-6 flex flex-1 flex-col justify-between gap-6">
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
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
