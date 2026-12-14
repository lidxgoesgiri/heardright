"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { SiteHeader } from "@/components/site-header";
import { ModeBanner } from "@/components/mode-banner";
import { RecorderWorkspace } from "@/components/record/recorder-workspace";
import { Skeleton } from "@/components/ui/skeleton";
import { fetchHealth, type ServiceMode } from "@/lib/api";

function RecordInner() {
  const params = useSearchParams();
  const questionId = params.get("q") ?? "q2";
  const parentAttemptId = params.get("parent") ?? undefined;
  const [mode, setMode] = useState<ServiceMode>("normal");

  useEffect(() => {
    void fetchHealth().then((h) => setMode(h.mode));
  }, []);

  return (
    <>
      <ModeBanner mode={mode} />
      <main id="main-content" className="mx-auto w-full max-w-3xl flex-1 px-4 py-8 sm:px-6 sm:py-12">
        <RecorderWorkspace questionId={questionId} parentAttemptId={parentAttemptId} mode={mode} />
      </main>
    </>
  );
}

export default function RecordPage() {
  return (
    <>
      <SiteHeader />
      <Suspense
        fallback={
          <main id="main-content" className="mx-auto w-full max-w-3xl flex-1 px-4 py-8 sm:px-6 sm:py-12">
            <Skeleton className="h-72 w-full" />
          </main>
        }
      >
        <RecordInner />
      </Suspense>
    </>
  );
}
