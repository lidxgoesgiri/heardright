"use client";

import { useEffect, useState } from "react";
import { SiteHeader } from "@/components/site-header";
import { ModeBanner } from "@/components/mode-banner";
import { HeroSection } from "@/components/landing/hero-section";
import { ScrollytellingSections } from "@/components/landing/scrollytelling-sections";
import { SiteFooter } from "@/components/site-footer";
import { fetchHealth, type ServiceMode } from "@/lib/api";

export function LandingPage() {
  const [mode, setMode] = useState<ServiceMode>("normal");

  useEffect(() => {
    void fetchHealth().then((h) => setMode(h.mode));
  }, []);

  return (
    <>
      <SiteHeader showReadingProgress isLanding />
      <ModeBanner mode={mode} />

      <main id="main-content" className="flex-1">
        <HeroSection closed={mode === "closed"} />
        <ScrollytellingSections closed={mode === "closed"} />
      </main>

      <SiteFooter />
    </>
  );
}
