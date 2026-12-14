import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import type { ReactNode } from "react";
import { Providers } from "@/components/providers";
import "./globals.css";

const instrumentSerif = localFont({
  src: [
    {
      path: "../../node_modules/@fontsource/instrument-serif/files/instrument-serif-latin-400-normal.woff2",
      weight: "400",
      style: "normal",
    },
    {
      path: "../../node_modules/@fontsource/instrument-serif/files/instrument-serif-latin-400-italic.woff2",
      weight: "400",
      style: "italic",
    },
  ],
  variable: "--font-instrument-serif",
  display: "swap",
  preload: true,
});

export const metadata: Metadata = {
  title: {
    default: "HeardRight — See what automated interview transcripts miss",
    template: "%s · HeardRight",
  },
  description:
    "Measure how much of an interview score is lost when speech-to-text mishears you, and check whether the gap beats grader noise.",
  openGraph: {
    title: "HeardRight — See what automated interview transcripts miss",
    description:
      "You said “Kubernetes.” The machine heard “Kabir Netts.” Measure transcript score loss honestly with two STT engines and repeated grading runs.",
    type: "website",
    siteName: "HeardRight",
    locale: "en_US",
  },
  twitter: {
    card: "summary_large_image",
    title: "HeardRight — See what automated interview transcripts miss",
    description:
      "Measure how much of an interview score is lost when speech-to-text mishears you, and whether it beats grader noise.",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#F6F3EC" },
    { media: "(prefers-color-scheme: dark)", color: "#14130F" },
  ],
};

// Synchronizes stored theme class before first paint to prevent theme flash.
const THEME_INIT_SCRIPT = `(function(){try{var t=localStorage.getItem('hr.theme');if(t==='dark'){document.documentElement.classList.add('dark');}else if(!t&&window.matchMedia('(prefers-color-scheme: dark)').matches){document.documentElement.classList.add('dark');}}catch(e){}})();`;

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${GeistSans.variable} ${GeistMono.variable} ${instrumentSerif.variable}`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="relative min-h-dvh bg-canvas text-ink antialiased selection:bg-pencil-tint selection:text-ink">
        <div className="relative z-10 flex min-h-dvh flex-col">
          <Providers>{children}</Providers>
        </div>
      </body>
    </html>
  );
}
