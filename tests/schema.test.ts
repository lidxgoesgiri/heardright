import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { QUESTIONS } from "@/lib/questions";

const sql = readFileSync(new URL("../supabase/migrations/0001_init.sql", import.meta.url), "utf8");

describe("migration", () => {
  it("seeds exactly the question bank the API serves", () => {
    for (const q of QUESTIONS) {
      const terms = q.keyTerms.map((t) => `'${t}'`).join(", ");
      expect(sql).toContain(`('${q.id}', '${q.text}', '${q.category}', array[${terms}])`);
    }
    expect(sql.match(/\('q\d+', '/g)).toHaveLength(QUESTIONS.length);
  });

  it("enables row level security on all 10 tables", () => {
    const tables = [...sql.matchAll(/create table public\.(\w+)/g)].map((m) => m[1]);
    expect(tables).toHaveLength(10);
    for (const t of tables) expect(sql).toContain(`alter table public.${t} enable row level security;`);
  });
});
