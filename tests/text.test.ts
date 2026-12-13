import { describe, expect, it } from "vitest";
import { align, werStats } from "@/lib/text/align";
import { checkCorrection } from "@/lib/text/guard";
import { collectKeywords, findMissedTerms } from "@/lib/text/keywords";
import { normalize } from "@/lib/text/normalize";

describe("norm-v1", () => {
  it("lowercases and strips punctuation", () => {
    expect(normalize("Hello, World!")).toEqual(["hello", "world"]);
  });
  it("keeps decimal points inside numbers only", () => {
    expect(normalize("It grew 3.5 times.")).toEqual(["it", "grew", "3.5", "times"]);
  });
  it("splits hyphenated words", () => {
    expect(normalize("e-commerce")).toEqual(["e", "commerce"]);
  });
  it("expands contractions from the fixed list, straight or curly apostrophe", () => {
    expect(normalize("I'm sure we don't")).toEqual(["i", "am", "sure", "we", "do", "not"]);
    expect(normalize("I’m")).toEqual(["i", "am"]);
  });
  it("turns number words into digits", () => {
    expect(normalize("twenty five")).toEqual(["25"]);
    expect(normalize("two hundred and thirty thousand")).toEqual(["230000"]);
    expect(normalize("one million two hundred thousand")).toEqual(["1200000"]);
    expect(normalize("three point five")).toEqual(["3.5"]);
    expect(normalize("25 thousand")).toEqual(["25000"]);
  });
  it("keeps spoken digit sequences apart", () => {
    expect(normalize("one two three")).toEqual(["1", "2", "3"]);
  });
  it("treats % and percent the same", () => {
    expect(normalize("25%")).toEqual(["25", "percent"]);
    expect(normalize("twenty-five percent")).toEqual(["25", "percent"]);
  });
  it("drops thousands separators and extra whitespace", () => {
    expect(normalize("  1,000,000 \n users ")).toEqual(["1000000", "users"]);
  });
  it("leaves words that exist on Object.prototype alone", () => {
    expect(normalize("the constructor toString")).toEqual(["the", "constructor", "tostring"]);
  });
});

describe("align-v1 and WER", () => {
  it("gives WER 0 for identical text", () => {
    const words = normalize("I led the migration to Kubernetes");
    expect(werStats(align(words, words), words.length)).toEqual({ wer: 0, s: 0, d: 0, i: 0, n: 6 });
  });
  it("gives WER 1 for an empty transcript", () => {
    expect(werStats(align(["a", "b", "c"], []), 3)).toEqual({ wer: 1, s: 0, d: 3, i: 0, n: 3 });
  });
  it("counts known substitutions, deletions and insertions", () => {
    const ref = "the cat sat on the mat".split(" ");
    const hyp = "the bat sat the mat too".split(" ");
    expect(werStats(align(ref, hyp), ref.length)).toEqual({ wer: 0.5, s: 1, d: 1, i: 1, n: 6 });
  });
  it("breaks ties in the fixed order and returns per-word ops", () => {
    expect(align(["kubernetes"], ["cooper", "nettie"])).toEqual([
      { op: "ins", hyp: "cooper", hypIndex: 0 },
      { op: "sub", ref: "kubernetes", hyp: "nettie", refIndex: 0, hypIndex: 1 },
    ]);
  });
  it("is deterministic", () => {
    const ref = normalize("we cut latency by forty percent in two sprints");
    const hyp = normalize("we cut the latency by four percent in to sprints");
    expect(align(ref, hyp)).toEqual(align(ref, hyp));
  });
});

describe("missed keywords", () => {
  const ref = normalize("I deployed it on Kubernetes in 2023 with a team of twelve");
  const kws = collectKeywords(["team"], [{ term: "Kubernetes", kind: "term" }], ref);

  it("collects rubric terms, user terms and every number", () => {
    expect(kws.map((k) => [k.term, k.kind])).toEqual([
      ["kubernetes", "term"],
      ["team", "term"],
      ["2023", "number"],
      ["12", "number"],
    ]);
  });
  it("reports what the engine heard instead, including inserted words", () => {
    const ops = align(ref, normalize("I deployed it on cooper nettie in 2023 with a team of twelve"));
    expect(findMissedTerms(kws, ref, ops)).toEqual([{ term: "kubernetes", kind: "term", heardAs: "cooper nettie" }]);
  });
  it("flags deleted numbers with an empty heardAs", () => {
    const ops = align(ref, normalize("I deployed it on Kubernetes in with a team of twelve"));
    expect(findMissedTerms(kws, ref, ops)).toEqual([{ term: "2023", kind: "number", heardAs: "" }]);
  });
  it("ignores terms the speaker never said", () => {
    const words = normalize("I wrote the tests");
    const missed = findMissedTerms(collectKeywords(["deadline"], [], words), words, align(words, normalize("I wrote the guests")));
    expect(missed).toEqual([]);
  });
});

describe("guard-v1 thresholds", () => {
  const shown = Array.from({ length: 20 }, (_, k) => `w${k}`);
  const substitute = (count: number) => shown.map((w, k) => (k < count ? `x${k}` : w));

  it("edit ratio exactly 35% passes, just above fails", () => {
    expect(checkCorrection(shown, substitute(7)).suspected).toBe(false);
    expect(checkCorrection(shown, substitute(8)).reasons).toEqual(["edit_ratio"]);
  });
  it("6 inserted words in a row pass, 7 fail", () => {
    const base = Array.from({ length: 30 }, (_, k) => `w${k}`);
    const insert = (count: number) => [...base.slice(0, 10), ...Array.from({ length: count }, (_, k) => `new${k}`), ...base.slice(10)];
    expect(checkCorrection(base, insert(6)).suspected).toBe(false);
    expect(checkCorrection(base, insert(7)).reasons).toEqual(["insert_run"]);
  });
  it("length change exactly 30% passes, just above fails", () => {
    const spread = (count: number) => shown.flatMap((w, k) => (k % 3 === 0 && k / 3 < count ? [w, `add${k}`] : [w]));
    expect(checkCorrection(shown, spread(6)).suspected).toBe(false);
    expect(checkCorrection(shown, spread(7)).reasons).toEqual(["length_change"]);
  });
});
