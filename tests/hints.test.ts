import { describe, expect, it } from "vitest";
import { applyHint, engineDiffHints } from "@/lib/text/hints";

describe("engine A/B disagreement hints", () => {
  it("joins a multi-word mishearing into one hint and replaces all of it", () => {
    const shown = "Last year I moved our payment service to kabir netts and set up monitoring.";
    const hints = engineDiffHints(shown, "Last year I moved our payment service to Kubernetes and set up monitoring.");
    expect(hints).toHaveLength(1);
    expect(hints[0]).toMatchObject({ shown: "kabir netts", alt: "Kubernetes" });
    expect(applyHint(shown, hints[0])).toBe("Last year I moved our payment service to Kubernetes and set up monitoring.");
  });

  it("replaces the hinted occurrence of a repeated word, not the first one", () => {
    const shown = "cash flow and cash reserves";
    const [hint] = engineDiffHints(shown, "cash flow and cache reserves");
    expect(hint).toMatchObject({ shown: "cash", alt: "cache", occurrence: 1 });
    expect(applyHint(shown, hint)).toBe("cash flow and cache reserves");
  });

  it("keeps the punctuation around the replaced words", () => {
    const shown = "We use griffin a, daily.";
    const [hint] = engineDiffHints(shown, "We use Grafana daily");
    expect(hint).toMatchObject({ shown: "griffin a", alt: "Grafana" });
    expect(applyHint(shown, hint)).toBe("We use Grafana, daily.");
  });

  it("finds the words after other edits and does nothing once they are gone", () => {
    const [hint] = engineDiffHints("cash flow and cash reserves", "cash flow and cache reserves");
    expect(applyHint("Our cash flow and cash reserves grew.", hint)).toBe("Our cash flow and cache reserves grew.");
    expect(applyHint("Totally different text", hint)).toBe("Totally different text");
  });

  it("skips extra words that only the other engine wrote", () => {
    expect(engineDiffHints("I use Kubernetes", "I use Kubernetes daily")).toEqual([]);
    expect(engineDiffHints("same words", undefined)).toEqual([]);
  });
});
