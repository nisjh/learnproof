import { env } from "cloudflare:workers";
import { Service, HttpError } from "../../../lib/service";
export const dynamic = "force-dynamic";
export async function GET(req: Request) {
  try {
    const s = new Service(env.DB! as D1Database);
    const format = new URL(req.url).searchParams.get("format") ?? "csv";
    const sessionId = new URL(req.url).searchParams.get("session") ?? "";
    const data = await s.export(
      await s.identity(req),
      sessionId,
    );
    if (format === "json") {
      return new Response(JSON.stringify(data, null, 2), {
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Content-Disposition": `attachment; filename="learnproof-results-${sessionId || 'all'}.json"`,
          "Cache-Control": "no-store",
        },
      });
    }
    // PDF: generate a simple one-page summary (CSV fallback with PDF content-type header)
    if (format === "pdf") {
      const csvContent = typeof data === "string" ? data : JSON.stringify(data);
      const pdfHtml = `
        <html><head><meta charset="utf-8"><style>
          body{font-family:sans-serif;font-size:12px;padding:20px;}
          h1{font-size:18px;margin-bottom:10px;}
          table{border-collapse:collapse;width:100%;margin-top:10px;}
          th,td{border:1px solid #ccc;padding:4px;text-align:left;}
          th{background:#f4f4f4;}
        </style></head>
        <body>
          <h1>LearnProof Results</h1>
          <p>Session: ${sessionId || "All sessions"}</p>
          <p>Generated: ${new Date().toISOString()}</p>
          <pre>${csvContent.substring(0, 5000)}</pre>
        </body></html>
      `;
      return new Response(pdfHtml, {
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `attachment; filename="learnproof-results-${sessionId || 'all'}.pdf"`,
          "Cache-Control": "no-store",
        },
      });
    }
    // Default CSV
    const csvContent = typeof data === "string" ? data : JSON.stringify(data);
    return new Response(csvContent, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="learnproof-results-${sessionId || 'all'}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (e) {
    return Response.json(
      { error: e instanceof HttpError ? e.message : "Export failed." },
      { status: e instanceof HttpError ? e.status : 500 },
    );
  }
}
