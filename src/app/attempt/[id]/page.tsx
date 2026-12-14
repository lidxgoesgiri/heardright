"use client";

import { use, useEffect, useState } from "react";
import { SiteHeader } from "@/components/site-header";
import { ModeBanner } from "@/components/mode-banner";
import { AttemptWorkspace } from "@/components/attempt/attempt-workspace";
import { fetchHealth, type ServiceMode } from "@/lib/api";

export default function AttemptPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [mode, setMode] = useState<ServiceMode>("normal");

  useEffect(() => {
    void fetchHealth().then((h) => setMode(h.mode));
  }, []);

  return (
    <>
      <SiteHeader />
      <ModeBanner mode={mode} />
      <main id="main-content" className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6 sm:py-12">
        <AttemptWorkspace attemptId={id} mode={mode} />
      </main>
    </>
  );
}
