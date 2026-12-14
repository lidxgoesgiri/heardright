"use client";

import { useEffect, useState } from "react";
import { SiteHeader } from "@/components/site-header";
import { ModeBanner } from "@/components/mode-banner";
import { ErrorState } from "@/components/error-state";
import { ReportSkeleton, ReportView } from "@/components/report/report-view";
import { ApiClientError, fetchHealth, fetchSampleReport, type ServiceMode } from "@/lib/api";
import type { Report } from "@/lib/schemas";

export default function SamplePage() {
  const [report, setReport] = useState<Report | null>(null);
  const [mode, setMode] = useState<ServiceMode>("normal");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<ApiClientError | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const [sample, health] = await Promise.all([fetchSampleReport(), fetchHealth()]);
        if (!active) return;
        setReport(sample);
        setMode(health.mode);
        setError(null);
      } catch (e) {
        if (!active) return;
        setError(e instanceof ApiClientError ? e : new ApiClientError(500, "generic", "Could not load sample report."));
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [reloadTick]);

  function handleRetry() {
    setLoading(true);
    setError(null);
    setReloadTick((n) => n + 1);
  }

  return (
    <>
      <SiteHeader />
      <ModeBanner mode={mode} />
      <main id="main-content" className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6 sm:py-12">
        {loading && <ReportSkeleton />}
        {!loading && error && <ErrorState error={error} onRetry={handleRetry} />}
        {!loading && report && <ReportView report={report} isSample />}
      </main>
    </>
  );
}
