import { env } from "cloudflare:workers";
import { Service, HttpError } from "../../../lib/service";
export const dynamic = "force-dynamic";
export async function POST(req: Request) {
  try {
    const origin = req.headers.get("origin");
    if (origin && origin !== new URL(req.url).origin)
      return Response.json(
        { error: "Cross-origin request rejected." },
        { status: 403 },
      );
    if (!req.headers.get("content-type")?.startsWith("application/json"))
      return Response.json({ error: "JSON required" }, { status: 415 });
    const text = await req.text();
    if (text.length > 64000)
      return Response.json({ error: "Request too large" }, { status: 413 });
    const s = new Service(env.DB! as D1Database, {
      STAFF_INVITE: (env as { STAFF_INVITE?: string }).STAFF_INVITE,
      GUARDIAN_OWNER_USER_ID: env.GUARDIAN_OWNER_USER_ID,
      AI_API_KEY: env.AI_API_KEY,
      AI_BASE_URL: env.AI_BASE_URL,
      AI_MODEL: env.AI_MODEL,
      AI_TIMEOUT_MS: env.AI_TIMEOUT_MS,
    });
    const body = JSON.parse(text);
    if (!body || Array.isArray(body) || typeof body !== "object")
      return Response.json(
        { error: "A JSON object is required." },
        { status: 400 },
      );
    const result = await s.act(req, body, await s.identity(req));
    const headers = new Headers({ "Cache-Control": "no-store" });
    if (result.cookie) {
      headers.set(
        "Set-Cookie",
        `lp=${result.cookie}; HttpOnly; SameSite=Strict; Path=/; Max-Age=86400${new URL(req.url).protocol === "https:" ? "; Secure" : ""}`,
      );
      delete result.cookie;
    }
    if (result.demoStaff) {
      headers.append(
        "Set-Cookie",
        `lp_demo_staff=${result.demoStaff}; HttpOnly; SameSite=Strict; Path=/; Max-Age=86400${new URL(req.url).protocol === "https:" ? "; Secure" : ""}`,
      );
      delete result.demoStaff;
    }
    if (result.logout) {
      headers.set(
        "Set-Cookie",
        "lp=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0",
      );
      headers.append("Set-Cookie", "lp_demo_staff=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0");
    }
    return Response.json(result, { headers });
  } catch (e) {
    return Response.json(
      {
        error:
          e instanceof HttpError
            ? e.message
            : e instanceof SyntaxError
              ? "Invalid JSON."
              : "Something went wrong. Please retry.",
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
