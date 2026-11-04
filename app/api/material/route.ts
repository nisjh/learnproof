import { env } from "cloudflare:workers";
import { Service, HttpError } from "../../../lib/service";
export const dynamic = "force-dynamic";
export async function POST(req: Request) {
  try {
    if (
      (req.headers.get("origin") &&
        req.headers.get("origin") !== new URL(req.url).origin) ||
      req.headers.get("sec-fetch-site") === "cross-site"
    )
      return Response.json(
        { error: "Cross-origin request rejected." },
        { status: 403 },
      );
    if (!req.headers.get("content-type")?.startsWith("application/json"))
      return Response.json({ error: "JSON required." }, { status: 415 });
    const raw = await req.text();
    if (new TextEncoder().encode(raw).length > 400000)
      return Response.json(
        { error: "PDF request too large." },
        { status: 413 },
      );
    const d = JSON.parse(raw);
    if (
      !["pilot-material-upload", "pilot-material-download"].includes(d?.action)
    )
      return Response.json(
        { error: "Unsupported material operation." },
        { status: 400 },
      );
    const service = new Service(env.DB! as D1Database);
    const result = await service.act(req, d, await service.identity(req));
    return Response.json(result, {
      headers: {
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (e) {
    return Response.json(
      {
        error:
          e instanceof HttpError
            ? e.message
            : e instanceof SyntaxError
              ? "Invalid JSON."
              : "Material request failed.",
      },
      {
        status:
          e instanceof HttpError
            ? e.status
            : e instanceof SyntaxError
              ? 400
              : 500,
        headers: { "Cache-Control": "no-store" },
      },
    );
  }
}
