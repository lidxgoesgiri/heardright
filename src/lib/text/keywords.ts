import type { AlignOp } from "./align";
import { normalize } from "./normalize";

export type TermKind = "term" | "name" | "number";
export type UserTerm = { term: string; kind: "term" | "name" };
export type Keyword = { term: string; tokens: string[]; kind: TermKind };
export type MissedTerm = { term: string; kind: TermKind; heardAs: string };

const NUMBER = /^\d+(?:\.\d+)?$/;

/** Keywords come from the question rubric, up to 10 user terms, and every number in the corrected text. */
export function collectKeywords(rubricTerms: string[], userTerms: UserTerm[], refTokens: string[]): Keyword[] {
  const byTerm = new Map<string, Keyword>();
  const add = (raw: string, kind: TermKind) => {
    const tokens = normalize(raw);
    const term = tokens.join(" ");
    if (term && !byTerm.has(term)) byTerm.set(term, { term, tokens, kind });
  };
  for (const u of userTerms) add(u.term, u.kind);
  for (const t of rubricTerms) add(t, "term");
  for (const t of refTokens) if (NUMBER.test(t)) add(t, "number");
  return [...byTerm.values()];
}

export function occurrences(tokens: string[], needle: string[]): number[] {
  const found: number[] = [];
  outer: for (let i = 0; i + needle.length <= tokens.length; i++) {
    for (let k = 0; k < needle.length; k++) if (tokens[i + k] !== needle[k]) continue outer;
    found.push(i);
  }
  return found;
}

/** A keyword is missed by an engine when any of its words was substituted or deleted. */
export function findMissedTerms(keywords: Keyword[], refTokens: string[], ops: AlignOp[]): MissedTerm[] {
  const opAt = new Map<number, number>();
  ops.forEach((o, k) => {
    if (o.refIndex !== undefined) opAt.set(o.refIndex, k);
  });

  const missed: MissedTerm[] = [];
  for (const kw of keywords) {
    for (const start of occurrences(refTokens, kw.tokens)) {
      const idx = kw.tokens.map((_, k) => opAt.get(start + k) as number);
      if (!idx.some((k) => ops[k].op === "sub" || ops[k].op === "del")) continue;
      // Insertions right next to the term are part of what the engine heard ("cooper nettie" for "kubernetes").
      let from = idx[0];
      let to = idx[idx.length - 1];
      while (from > 0 && ops[from - 1].op === "ins") from--;
      while (to < ops.length - 1 && ops[to + 1].op === "ins") to++;
      const heardAs = ops
        .slice(from, to + 1)
        .map((o) => o.hyp)
        .filter(Boolean)
        .join(" ");
      missed.push({ term: kw.term, kind: kw.kind, heardAs });
      break;
    }
  }
  return missed;
}
