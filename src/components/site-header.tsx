"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Globe, Menu, Moon, Sun } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useApp } from "@/components/providers";
import { Wordmark } from "@/components/wordmark";
import { DataSheet } from "@/components/data-sheet";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";

function LanguageButton({ className }: { className?: string }) {
  const { locale, setLocale, t } = useApp();
  const nextLocale = locale === "en" ? "id" : "en";
  const nextTitle = locale === "en" ? "Ganti ke Bahasa Indonesia" : "Switch to English";

  return (
    <button
      type="button"
      onClick={() => setLocale(nextLocale)}
      aria-label={`${t.nav.toggleLanguage}: ${nextTitle}`}
      title={nextTitle}
      className={cn(
        "inline-flex min-h-11 items-center gap-1.5 rounded-[6px] px-2.5 text-sm text-ink-muted transition-[background-color,color] duration-[160ms] hover:bg-surface hover:text-ink cursor-pointer",
        className,
      )}
    >
      <Globe className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
      <span className="relative inline-flex w-6 justify-center overflow-hidden font-mono text-xs font-medium text-ink">
        <AnimatePresence mode="wait" initial={false}>
          <motion.span
            key={locale}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.14 }}
          >
            {locale.toUpperCase()}
          </motion.span>
        </AnimatePresence>
      </span>
    </button>
  );
}

export function SiteHeader({ showReadingProgress = false, isLanding = false }: { showReadingProgress?: boolean; isLanding?: boolean }) {
  const { t, theme, toggleTheme } = useApp();
  const [scrolled, setScrolled] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const pathname = usePathname();
  // "Sample report" already sits in the nav, so the primary button always leads to recording, except where you already are.
  const showRecordCta = pathname !== "/start" && pathname !== "/record";
  const onSample = pathname === "/sample";

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const howHref = isLanding ? "#how-it-works" : "/#how-it-works";
  const privacyHref = isLanding ? "#privacy" : "/#privacy";

  return (
    <>
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[70] focus:rounded-[6px] focus:bg-ink focus:px-4 focus:py-2 focus:text-sm focus:text-canvas"
      >
        {t.nav.skipToContent}
      </a>
      {showReadingProgress && <div className="reading-progress" aria-hidden="true" />}

      <header
        className={cn(
          "sticky top-0 z-40 w-full bg-canvas transition-[border-color] duration-[160ms] ease-[var(--ease-standard)]",
          scrolled ? "border-b border-border-subtle" : "border-b border-transparent",
        )}
      >
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <Link href="/" className="inline-flex min-h-11 items-center rounded-[6px] pr-2 text-lg">
            <Wordmark />
          </Link>

          <nav aria-label={t.nav.primaryLabel} className="hidden items-center gap-6 md:flex">
            <Link href={howHref} className="text-sm text-ink-muted transition-colors duration-[160ms] hover:text-ink">
              {t.nav.howItWorks}
            </Link>
            <Link href={privacyHref} className="text-sm text-ink-muted transition-colors duration-[160ms] hover:text-ink">
              {t.nav.privacy}
            </Link>
            <Link
              href="/sample"
              aria-current={onSample ? "page" : undefined}
              className={cn(
                "text-sm transition-colors duration-[160ms] hover:text-ink",
                onSample ? "text-ink underline decoration-pencil decoration-2 underline-offset-[6px]" : "text-ink-muted",
              )}
            >
              {t.nav.sampleReport}
            </Link>
          </nav>

          <div className="hidden items-center gap-1.5 md:flex">
            <LanguageButton />

            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={toggleTheme}
              aria-label={t.nav.toggleTheme}
            >
              {theme === "dark" ? (
                <Sun className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              ) : (
                <Moon className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              )}
            </Button>

            <DataSheet />

            {showRecordCta && (
              <Button asChild size="sm" className="ml-1">
                <Link href="/start">{t.landing.ctaRecord}</Link>
              </Button>
            )}
          </div>

          <div className="flex items-center gap-1 md:hidden">
            <LanguageButton />

            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={toggleTheme}
              aria-label={t.nav.toggleTheme}
            >
              {theme === "dark" ? (
                <Sun className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              ) : (
                <Moon className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              )}
            </Button>

            <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
              <SheetTrigger asChild>
                <Button variant="ghost" size="icon" aria-label={t.nav.openMenu}>
                  <Menu className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
                </Button>
              </SheetTrigger>
              <SheetContent closeLabel={t.nav.close}>
                <SheetHeader>
                  <SheetTitle>
                    <Wordmark />
                  </SheetTitle>
                </SheetHeader>
                <div className="mt-6 flex flex-col gap-3">
                  <Link
                    href={howHref}
                    onClick={() => setMobileOpen(false)}
                    className="flex min-h-11 items-center rounded-[6px] px-3 text-base text-ink hover:bg-canvas"
                  >
                    {t.nav.howItWorks}
                  </Link>
                  <Link
                    href={privacyHref}
                    onClick={() => setMobileOpen(false)}
                    className="flex min-h-11 items-center rounded-[6px] px-3 text-base text-ink hover:bg-canvas"
                  >
                    {t.nav.privacy}
                  </Link>
                  <Link
                    href="/sample"
                    onClick={() => setMobileOpen(false)}
                    aria-current={onSample ? "page" : undefined}
                    className="flex min-h-11 items-center rounded-[6px] px-3 text-base text-ink hover:bg-canvas aria-[current=page]:bg-canvas aria-[current=page]:font-medium"
                  >
                    {t.nav.sampleReport}
                  </Link>

                  <div className="my-2 border-t border-border-subtle" />

                  <div className="px-2">
                    <DataSheet variant="secondary" />
                  </div>

                  {showRecordCta && (
                    <Button asChild className="mt-2 w-full">
                      <Link href="/start" onClick={() => setMobileOpen(false)}>
                        {t.landing.ctaRecord}
                      </Link>
                    </Button>
                  )}
                </div>
              </SheetContent>
            </Sheet>
          </div>
        </div>
      </header>
    </>
  );
}
