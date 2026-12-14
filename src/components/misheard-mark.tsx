"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { RoughNotation } from "react-rough-notation";
import { useReducedMotion } from "motion/react";
import { useApp } from "@/components/providers";
import { cn } from "@/lib/utils";

export type MarkKind = "strike" | "circle" | "underline" | "box" | "bracket" | "highlight" | "crossed-off";
export type MarkTone = "pencil" | "pencil-tint" | "heard-right" | "caution" | "ink-muted";

const TYPE_MAP: Record<
  MarkKind,
  "strike-through" | "circle" | "underline" | "box" | "bracket" | "highlight" | "crossed-off"
> = {
  strike: "strike-through",
  circle: "circle",
  underline: "underline",
  box: "box",
  bracket: "bracket",
  highlight: "highlight",
  "crossed-off": "crossed-off",
};

const TOKEN_MAP: Record<MarkTone, string> = {
  pencil: "var(--pencil)",
  "pencil-tint": "var(--pencil-tint)",
  "heard-right": "var(--heard-right)",
  caution: "var(--caution)",
  "ink-muted": "var(--ink-muted)",
};

export function MisheardMark({
  kind,
  tone = "pencil",
  show = true,
  animationDuration = 420,
  strokeWidth = 1.75,
  padding,
  multiline = false,
  className,
  children,
}: {
  kind: MarkKind;
  tone?: MarkTone;
  show?: boolean;
  animationDuration?: number;
  strokeWidth?: number;
  padding?: number | [number, number] | [number, number, number, number];
  multiline?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const reducedMotion = useReducedMotion();
  const { locale, theme } = useApp();
  const [measureVersion, setMeasureVersion] = useState(0);

  // Re-measure RoughNotation SVG cleanly after webfont swap or viewport resize so strokes never drift.
  useEffect(() => {
    let active = true;
    let resizeTimer = 0;

    if (typeof document !== "undefined" && document.fonts?.ready) {
      void document.fonts.ready.then(() => {
        if (active) setMeasureVersion((v) => v + 1);
      });
    }

    let lastWidth = window.innerWidth;
    const onResize = () => {
      // Ignore mobile vertical-only address bar resizes so scrolling does not redraw marks (B4).
      const nextWidth = window.innerWidth;
      if (Math.abs(nextWidth - lastWidth) < 2) return;
      lastWidth = nextWidth;
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(() => {
        if (active) setMeasureVersion((v) => v + 1);
      }, 140);
    };
    window.addEventListener("resize", onResize, { passive: true });
    return () => {
      active = false;
      window.clearTimeout(resizeTimer);
      window.removeEventListener("resize", onResize);
    };
  }, []);

  // RoughNotation redraws whenever `padding` changes identity. Callers pass inline arrays, so key it by value
  // to keep the same array across renders (scroll-driven parents re-render every frame).
  const paddingKey = padding === undefined ? "" : JSON.stringify(padding);
  const resolvedPadding = useMemo((): NonNullable<typeof padding> => {
    if (paddingKey) return JSON.parse(paddingKey);
    if (kind === "bracket") return [6, 10];
    if (kind === "circle") return [2, 6];
    if (kind === "strike" || kind === "crossed-off") return [0, 2];
    return 2;
  }, [paddingKey, kind]);

  return (
    // relative: RoughNotation's absolute SVG is placed against this wrapper, so the mark moves with its word
    // when content above it shifts after drawing (late fonts, pinned sections, banners).
    <span className={cn("relative", className ?? "inline-block leading-none")}>
      <RoughNotation
        key={`${locale}-${theme}-${kind}-${tone}-${reducedMotion ? "r" : "m"}-${measureVersion}`}
        type={TYPE_MAP[kind]}
        show={show}
        color={TOKEN_MAP[tone]}
        animate={!reducedMotion}
        animationDuration={reducedMotion ? 0 : animationDuration}
        strokeWidth={strokeWidth}
        brackets={kind === "bracket" ? ["left", "right"] : undefined}
        padding={resolvedPadding}
        multiline={multiline}
        iterations={kind === "highlight" ? 1 : 2}
      >
        {children}
      </RoughNotation>
    </span>
  );
}
