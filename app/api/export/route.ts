import { env } from "cloudflare:workers";
import { Service, HttpError } from "../../../lib/service";
import { resultsPdf } from "../../../lib/results-pdf";
export const dynamic = "force-dynamic";
export async function GET(req: Request) {
  try {
    const s = new Service(env.DB! as D1Database);
    const format = new URL(req.url).searchParams.get("format") ?? "csv";
    const sessionId = new URL(req.url).searchParams.get("session") ?? "";
    if (!["csv", "json", "pdf"].includes(format)) throw new HttpError(400, "Choose csv, json or pdf.");
    const who = await s.identity(req);
    const mime = format === "csv" ? "text/csv; charset=utf-8" : format === "json" ? "application/json; charset=utf-8" : "application/pdf";
    const headers = {"Content-Type": mime, "Content-Disposition": `attachment; filename="learnproof-results.${format}"`, "Cache-Control": "no-store"};
    if (format === "csv") return new Response(await s.export(who, sessionId), {headers});
    const rows = await s.export(who, sessionId, "json");
    if (format === "json") return new Response(JSON.stringify(rows, null, 2), {headers});
    const pdf = resultsPdf(rows);
    return new Response(pdf.buffer as ArrayBuffer, {headers});
  } catch (e) {
    return Response.json(
      { error: e instanceof HttpError ? e.message : "Export failed." },
      { status: e instanceof HttpError ? e.status : 500 },
    );
  }
}
