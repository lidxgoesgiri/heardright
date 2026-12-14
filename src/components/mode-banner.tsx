"use client";

import Link from "next/link";
import { AlertTriangle, Ban } from "lucide-react";
import { useApp } from "@/components/providers";
import { Alert } from "@/components/ui/alert";
import type { ServiceMode } from "@/lib/api";

export function ModeBanner({ mode }: { mode: ServiceMode }) {
  const { t } = useApp();
  if (mode === "normal") return null;

  const isClosed = mode === "closed";

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pt-3 sm:px-6">
      <Alert variant={isClosed ? "pencil" : "caution"} className="flex flex-wrap items-center justify-between gap-3 py-3">
        <div className="flex items-center gap-2.5">
          {isClosed ? (
            <Ban className="h-4 w-4 shrink-0 text-pencil" strokeWidth={1.75} aria-hidden="true" />
          ) : (
            <AlertTriangle className="h-4 w-4 shrink-0 text-caution" strokeWidth={1.75} aria-hidden="true" />
          )}
          <p className="text-sm font-medium text-ink">{isClosed ? t.mode.closed : t.mode.saver}</p>
        </div>
        {isClosed && (
          <Link href="/sample" className="text-sm font-medium text-ink underline underline-offset-4">
            {t.mode.viewSample}
          </Link>
        )}
      </Alert>
    </div>
  );
}
