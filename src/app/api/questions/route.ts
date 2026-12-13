import { handler } from "@/lib/http";
import { QUESTIONS } from "@/lib/questions";

const body = QUESTIONS.map(({ id, text, category }) => ({ id, text, category }));

export const GET = handler("questions.list", async () =>
  Response.json(body, { headers: { "Cache-Control": "public, max-age=3600, s-maxage=86400" } }),
);
