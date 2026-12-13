export const NORM_VERSION = "norm-v1";

// Fixed list (norm-v1). Both sides of every comparison go through the same list.
const CONTRACTIONS = new Map<string, string>(Object.entries({
  "i'm": "i am", "you're": "you are", "we're": "we are", "they're": "they are",
  "it's": "it is", "that's": "that is", "there's": "there is", "here's": "here is",
  "what's": "what is", "who's": "who is", "where's": "where is", "how's": "how is",
  "he's": "he is", "she's": "she is", "let's": "let us",
  "i've": "i have", "you've": "you have", "we've": "we have", "they've": "they have",
  "i'll": "i will", "you'll": "you will", "we'll": "we will", "they'll": "they will",
  "he'll": "he will", "she'll": "she will", "it'll": "it will",
  "i'd": "i would", "you'd": "you would", "we'd": "we would", "they'd": "they would",
  "he'd": "he would", "she'd": "she would",
  "don't": "do not", "doesn't": "does not", "didn't": "did not",
  "isn't": "is not", "aren't": "are not", "wasn't": "was not", "weren't": "were not",
  "haven't": "have not", "hasn't": "has not", "hadn't": "had not",
  "won't": "will not", "wouldn't": "would not", "can't": "can not", "cannot": "can not",
  "couldn't": "could not", "shouldn't": "should not", "mustn't": "must not",
  "gonna": "going to", "wanna": "want to",
}));

// Maps, not object literals: `"constructor" in {}` is true and would turn a tech word into NaN.
const UNITS = new Map<string, number>(Object.entries({
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
}));
const TEENS = new Map<string, number>(Object.entries({
  ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15,
  sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
}));
const TENS = new Map<string, number>(Object.entries({
  twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
}));
const SCALES = new Map<string, number>(Object.entries({ thousand: 1e3, million: 1e6, billion: 1e9 }));

type Cat = "unit" | "teen" | "tens" | "hundred" | "scale" | "digits";

function category(w: string | undefined): Cat | null {
  if (w === undefined) return null;
  if (UNITS.has(w)) return "unit";
  if (TEENS.has(w)) return "teen";
  if (TENS.has(w)) return "tens";
  if (w === "hundred") return "hundred";
  if (SCALES.has(w)) return "scale";
  if (/^\d+$/.test(w)) return "digits";
  return null;
}

// Which word may follow which, so "one two three" stays three numbers but "twenty five" becomes 25.
function canFollow(last: Cat | null, next: Cat, group: number): boolean {
  switch (last) {
    case null:
      return next === "unit" || next === "teen" || next === "tens" || next === "digits";
    case "unit":
    case "teen":
    case "digits":
      return next === "hundred" || next === "scale";
    case "tens":
      return (next === "unit" && group % 10 === 0) || next === "scale";
    case "hundred":
      return next === "unit" || next === "teen" || next === "tens" || next === "scale";
    case "scale":
      return next === "unit" || next === "teen" || next === "tens";
  }
}

function readNumber(tokens: string[], start: number): { text: string; end: number } | null {
  let total = 0;
  let group = 0;
  let lastScale = Infinity;
  let last: Cat | null = null;
  let words = 0;
  let i = start;
  while (i < tokens.length) {
    const w = tokens[i];
    const nextCat = category(tokens[i + 1]);
    if (w === "and" && (last === "hundred" || last === "scale") && (nextCat === "unit" || nextCat === "teen" || nextCat === "tens")) {
      i++;
      continue;
    }
    const cat = category(w);
    if (!cat || !canFollow(last, cat, group)) break;
    if (cat === "scale") {
      const scale = SCALES.get(w) as number;
      if (scale >= lastScale) break;
      total += group * scale;
      group = 0;
      lastScale = scale;
    } else if (cat === "hundred") group *= 100;
    else if (cat === "digits") group = Number(w);
    else group += (UNITS.get(w) ?? TEENS.get(w) ?? TENS.get(w)) as number;
    if (cat !== "digits") words++;
    last = cat;
    i++;
  }
  if (words === 0) return null;
  let text = String(total + group);
  if (tokens[i] === "point" && UNITS.has(tokens[i + 1])) {
    let decimals = "";
    i++;
    while (i < tokens.length && UNITS.has(tokens[i])) decimals += UNITS.get(tokens[i++]);
    text += `.${decimals}`;
  }
  return { text, end: i };
}

function wordsToNumbers(tokens: string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < tokens.length; ) {
    const parsed = readNumber(tokens, i);
    if (parsed) {
      out.push(parsed.text);
      i = parsed.end;
    } else out.push(tokens[i++]);
  }
  return out;
}

/** norm-v1: the one normalization used for corrected text and every engine transcript. */
export function normalize(text: string): string[] {
  let t = text.toLowerCase().replace(/[‘’`]/g, "'");
  t = t.replace(/%/g, " percent ");
  t = t.replace(/[-‐-―]/g, " ");
  t = t.replace(/\b(?:[a-z]+'[a-z]+|cannot|gonna|wanna)\b/g, (w) => CONTRACTIONS.get(w) ?? w);
  t = t.replace(/(\d),(?=\d{3}(?!\d))/g, "$1");
  t = t.replace(/'/g, "");
  t = t.replace(/(?<!\d)\.|\.(?!\d)/g, " ");
  t = t.replace(/[^\p{L}\p{N}.\s]/gu, " ");
  return wordsToNumbers(t.split(/\s+/).filter(Boolean));
}
