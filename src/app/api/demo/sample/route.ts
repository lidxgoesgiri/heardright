import { buildSampleReport } from "@/lib/demo";
import { handler } from "@/lib/http";

const sample = buildSampleReport();

export const GET = handler("demo.sample", async () =>
  Response.json(sample, { headers: { "Cache-Control": "public, max-age=300, s-maxage=3600" } }),
);
