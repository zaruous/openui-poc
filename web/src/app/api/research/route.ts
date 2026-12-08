import { runResearch } from "@/server/research";
import { normalizeLayouts } from "@/lib/layouts";
import { normalizeSources } from "@/lib/sources";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST {prompt, layout: id | id[], source: "all" | id} → NDJSON stream of ResearchEvent lines. */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { prompt?: unknown; layout?: unknown; source?: unknown };
  const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
  const layouts = normalizeLayouts(body.layout);
  const sources = normalizeSources(body.source);
  if (!prompt) return Response.json({ error: { message: "prompt is required" } }, { status: 400 });
  if (prompt.length > 2000) return Response.json({ error: { message: "prompt is too long" } }, { status: 400 });

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      try {
        for await (const event of runResearch({ prompt, layouts, sources }, req.signal)) {
          controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
        }
      } finally {
        controller.close();
      }
    },
  });
  return new Response(stream, {
    headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store" },
  });
}
