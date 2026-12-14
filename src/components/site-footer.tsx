"use client";

import { useId, useRef, useState } from "react";
import { useReducedMotion } from "motion/react";
import { DataSheet } from "@/components/data-sheet";
import { useApp } from "@/components/providers";

const WORDMARK_TEXT_PROPS = {
  x: 560,
  y: 176,
  textAnchor: "middle" as const,
  fontSize: 188,
  fontWeight: 700,
  style: {
    fontFamily: "var(--font-geist-sans), ui-sans-serif, system-ui, sans-serif",
    letterSpacing: "-0.04em",
  },
};

export function SiteFooter() {
  const { t } = useApp();
  const reducedMotion = useReducedMotion();
  const uid = useId().replace(/:/g, "");
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [hovered, setHovered] = useState(false);
  const [spot, setSpot] = useState({ x: 615, y: 48 });

  const fillGradId = `hr-footer-fill-${uid}`;
  const strokeGradId = `hr-footer-stroke-${uid}`;
  const accentGradId = `hr-footer-accent-${uid}`;
  const fadeMaskGradId = `hr-footer-mask-grad-${uid}`;
  const fadeMaskId = `hr-footer-mask-${uid}`;
  const outerOnlyMaskId = `hr-footer-outer-${uid}`;

  function handlePointerMove(e: React.PointerEvent<SVGSVGElement>) {
    if (reducedMotion || !svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const x = Math.max(60, Math.min(1060, ((e.clientX - rect.left) / rect.width) * 1120));
    const y = Math.max(20, Math.min(195, ((e.clientY - rect.top) / rect.height) * 228));
    setSpot({ x, y });
  }

  const activeX = hovered && !reducedMotion ? spot.x : 615;
  const activeY = hovered && !reducedMotion ? spot.y : 48;
  const activeR = hovered && !reducedMotion ? 245 : 275;

  return (
    <footer className="bg-gradient-to-b from-transparent via-canvas/75 to-canvas pt-4 pb-6 sm:pb-10">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="flex flex-col gap-3 border-t border-border-subtle pt-6 text-xs text-ink-muted sm:flex-row sm:items-center sm:justify-between sm:pt-7">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5">
            <span>© 2026 HeardRight</span>
            <a
              href="https://github.com/lidxgoesgiri/heardright"
              target="_blank"
              rel="noreferrer"
              className="underline-offset-4 transition-colors hover:text-ink hover:underline"
            >
              {t.landing.footerGithub}
            </a>
            <DataSheet triggerLabel={t.landing.footerPrivacy} variant="inline" />
            <span>{t.landing.footerAudioNote}</span>
          </div>

          <p className="text-xs leading-relaxed text-ink-muted sm:text-right">
            {t.landing.footerDisclaimerShort}
          </p>
        </div>

        <div className="mt-8 select-none overflow-hidden sm:mt-10">
          <svg
            ref={svgRef}
            viewBox="0 0 1120 228"
            aria-hidden="true"
            onPointerEnter={() => setHovered(true)}
            onPointerLeave={() => {
              setHovered(false);
              setSpot({ x: 615, y: 48 });
            }}
            onPointerMove={handlePointerMove}
            className="block h-auto w-full"
          >
            <defs>
              <linearGradient id={fillGradId} x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stopColor="var(--ink)" stopOpacity="0.036" />
                <stop offset="55%" stopColor="var(--ink)" stopOpacity="0.015" />
                <stop offset="94%" stopColor="var(--ink)" stopOpacity="0" />
              </linearGradient>

              <linearGradient id={strokeGradId} x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stopColor="var(--ink)" stopOpacity="0.3" />
                <stop offset="45%" stopColor="var(--ink)" stopOpacity="0.17" />
                <stop offset="80%" stopColor="var(--ink)" stopOpacity="0.055" />
                <stop offset="100%" stopColor="var(--ink)" stopOpacity="0.015" />
              </linearGradient>

              <linearGradient id={fadeMaskGradId} x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stopColor="white" stopOpacity="1" />
                <stop offset="55%" stopColor="white" stopOpacity="0.45" />
                <stop offset="92%" stopColor="white" stopOpacity="0.04" />
                <stop offset="100%" stopColor="white" stopOpacity="0" />
              </linearGradient>

              <mask id={fadeMaskId}>
                <rect x="0" y="0" width="1120" height="228" fill={`url(#${fadeMaskGradId})`} />
              </mask>

              {/* Knockout interior glyph fill so variable-font overlapping stems never draw internal stroke seams */}
              <mask id={outerOnlyMaskId}>
                <rect x="0" y="0" width="1120" height="228" fill="white" />
                <g transform="translate(560 0) skewX(-8) translate(-560 0)">
                  <text {...WORDMARK_TEXT_PROPS} fill="black" stroke="none">
                    HeardRight
                  </text>
                </g>
              </mask>

              <radialGradient
                id={accentGradId}
                gradientUnits="userSpaceOnUse"
                cx={activeX}
                cy={activeY}
                r={activeR}
              >
                <stop offset="0%" stopColor="var(--heard-right)" stopOpacity={hovered ? "0.78" : "0.56"} />
                <stop offset="52%" stopColor="var(--heard-right)" stopOpacity={hovered ? "0.3" : "0.16"} />
                <stop offset="100%" stopColor="var(--heard-right)" stopOpacity="0" />
              </radialGradient>
            </defs>

            {/* Subtle top-to-bottom interior tint wash */}
            <g transform="translate(560 0) skewX(-8) translate(-560 0)">
              <text {...WORDMARK_TEXT_PROPS} fill={`url(#${fillGradId})`} stroke="none">
                HeardRight
              </text>
            </g>

            {/* Pure outer-contour strokes (inner variable-font seams masked out) */}
            <g mask={`url(#${outerOnlyMaskId})`}>
              <g transform="translate(560 0) skewX(-8) translate(-560 0)">
                <text
                  {...WORDMARK_TEXT_PROPS}
                  fill="none"
                  stroke={`url(#${strokeGradId})`}
                  strokeWidth="2.6"
                  strokeLinejoin="round"
                >
                  HeardRight
                </text>

                <text
                  {...WORDMARK_TEXT_PROPS}
                  fill="none"
                  stroke={`url(#${accentGradId})`}
                  strokeWidth="3.1"
                  strokeLinejoin="round"
                  mask={`url(#${fadeMaskId})`}
                  className="transition-opacity duration-300"
                  style={{
                    ...WORDMARK_TEXT_PROPS.style,
                    opacity: hovered && !reducedMotion ? 1 : 0.88,
                  }}
                >
                  HeardRight
                </text>
              </g>
            </g>
          </svg>
        </div>
      </div>
    </footer>
  );
}
