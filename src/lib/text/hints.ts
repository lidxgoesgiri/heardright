import { align } from "./align";
import { normalize } from "./normalize";

/** One spot where the two engines disagree, with enough context to replace it in an edited draft. */
export type EngineDiffHint = {
  /** Index of the first hinted token in the shown transcript (stable React key). */
  at: number;
  /** norm-v1 tokens of the hinted words in the shown transcript. */
  tokens: string[];
  /** Which whole-word occurrence of `tokens` in the shown transcript this is (0-based). */
  occurrence: number;
  /** The hinted words as written in the shown transcript. */
  shown: string;
  /** What the other engine wrote instead. */
  alt: string;
};

type Word = { start: number; end: number };
type Token = { token: string; word: number; first: boolean; last: boolean };

// "%" stays: "40%" normalizes to "40 percent", so it is content, not punctuation.
const LEAD = /^[^\p{L}\p{N}%]*/u;
const TRAIL = /[^\p{L}\p{N}%]*$/u;

/**
 * norm-v1 tokens per raw word, so every token maps back to a character range.
 * shortcut: spelled-out numbers across words ("twenty five") stay separate tokens here, unlike normalize() on the whole text.
 */
function tokenize(text: string): { words: Word[]; tokens: Token[] } {
  const words: Word[] = [];
  const tokens: Token[] = [];
  for (const m of text.matchAll(/\S+/g)) {
    const parts = normalize(m[0]);
    if (parts.length === 0) continue;
    const word = words.push({ start: m.index, end: m.index + m[0].length }) - 1;
    parts.forEach((token, k) => tokens.push({ token, word, first: k === 0, last: k === parts.length - 1 }));
  }
  return { words, tokens };
}

function trimEdges(raw: string): string {
  const lead = LEAD.exec(raw)?.[0].length ?? 0;
  const body = raw.slice(lead);
  return body.slice(0, body.length - (TRAIL.exec(body)?.[0].length ?? 0));
}

/** Start indexes of `seq` in `tokens`, counting only matches that cover whole raw words. */
function wholeWordMatches(tokens: Token[], seq: string[]): number[] {
  const out: number[] = [];
  for (let i = 0; i + seq.length <= tokens.length; i++) {
    if (!tokens[i].first || !tokens[i + seq.length - 1].last) continue;
    if (seq.every((s, k) => tokens[i + k].token === s)) out.push(i);
  }
  return out;
}

/** Every run of consecutive differences between the shown transcript and the other engine, as one hint. */
export function engineDiffHints(shownText: string, altText: string | undefined): EngineDiffHint[] {
  if (!altText) return [];
  const shown = tokenize(shownText);
  const alt = tokenize(altText);
  const ops = align(
    shown.tokens.map((t) => t.token),
    alt.tokens.map((t) => t.token),
  );
  const hints: EngineDiffHint[] = [];

  for (let i = 0; i < ops.length; i++) {
    if (ops[i].op === "match") continue;
    let a = i;
    let b = i;
    while (b + 1 < ops.length && ops[b + 1].op !== "match") b++;

    const refOps: number[] = [];
    for (let k = a; k <= b; k++) if (ops[k].refIndex !== undefined) refOps.push(k);
    if (refOps.length === 0) {
      i = b; // only extra words from the other engine: nothing in the shown text to point at
      continue;
    }
    // Widen to whole raw words so a hyphenated word such as "multi-region" is never cut in half.
    let first = refOps[0];
    let last = refOps[refOps.length - 1];
    while (!shown.tokens[ops[first].refIndex as number].first) {
      do {
        a--;
      } while (ops[a].refIndex === undefined);
      first = a;
    }
    while (!shown.tokens[ops[last].refIndex as number].last) {
      do {
        b++;
      } while (ops[b].refIndex === undefined);
      last = b;
    }
    i = b;

    const span = ops.slice(a, b + 1);
    const tokens = span.flatMap((o) => (o.ref === undefined ? [] : [o.ref]));
    const hyps = span.filter((o) => o.hypIndex !== undefined).map((o) => o.hypIndex as number);
    if (hyps.length === 0) continue; // the other engine dropped these words: nothing to offer

    const s1 = ops[first].refIndex as number;
    const s2 = ops[last].refIndex as number;
    const h1 = alt.tokens[hyps[0]];
    const h2 = alt.tokens[hyps[hyps.length - 1]];
    hints.push({
      at: s1,
      tokens,
      occurrence: wholeWordMatches(shown.tokens, tokens).indexOf(s1),
      shown: trimEdges(shownText.slice(shown.words[shown.tokens[s1].word].start, shown.words[shown.tokens[s2].word].end)),
      alt:
        h1.first && h2.last
          ? trimEdges(altText.slice(alt.words[h1.word].start, alt.words[h2.word].end))
          : hyps.map((h) => alt.tokens[h].token).join(" "),
    });
  }
  return hints;
}

/**
 * Puts the other engine's words into the draft at the hinted occurrence, keeping the punctuation around them.
 * Returns the draft unchanged when those words are no longer there.
 */
export function applyHint(draft: string, hint: EngineDiffHint): string {
  const { words, tokens } = tokenize(draft);
  const at = wholeWordMatches(tokens, hint.tokens)[hint.occurrence];
  if (at === undefined) return draft;
  const first = words[tokens[at].word];
  const last = words[tokens[at + hint.tokens.length - 1].word];
  const raw = draft.slice(first.start, last.end);
  const lead = LEAD.exec(raw)?.[0] ?? "";
  const trail = TRAIL.exec(raw.slice(lead.length))?.[0] ?? "";
  return draft.slice(0, first.start) + lead + hint.alt + trail + draft.slice(last.end);
}
