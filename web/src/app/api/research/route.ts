import { runResearch } from "@/server/research";
import { LAYOUTS } from "@/lib/layouts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST {prompt, layout} → NDJSON stream of ResearchEvent lines. */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { prompt?: unknown; layout?: unknown };
  const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
  const layout = typeof body.layout === "string" && (body.layout === "auto" || (LAYOUTS as readonly string[]).includes(body.layout)) ? body.layout : "auto";
  if (!prompt) return Response.json({ error: { message: "prompt is required" } }, { status: 400 });
  if (prompt.length > 2000) return Response.json({ error: { message: "prompt is too long" } }, { status: 400 });

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      try {
        for await (const event of runResearch({ prompt, layout }, req.signal)) {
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
