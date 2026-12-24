import { POLICY_VERSION } from "../../../lib/pilot/policy";
import { env } from "cloudflare:workers";
import { Service, HttpError } from "../../../lib/service";
export const dynamic = "force-dynamic";
export async function GET(req: Request) {
  try {
    const s = new Service(env.DB! as D1Database, {
      STAFF_INVITE: (env as { STAFF_INVITE?: string }).STAFF_INVITE,
      GUARDIAN_OWNER_USER_ID: env.GUARDIAN_OWNER_USER_ID,
      AI_API_KEY: env.AI_API_KEY,
      AI_BASE_URL: env.AI_BASE_URL,
      AI_MODEL: env.AI_MODEL,
      AI_TIMEOUT_MS: env.AI_TIMEOUT_MS,
    });
    return Response.json(
      {
        ...(await s.state(
          await s.identity(req),
          new URL(req.url).searchParams.get("session") ?? undefined,
        )),
        assessmentVersion: POLICY_VERSION,
        demoReturnAvailable: /(?:^|;\s*)lp_demo_staff=/.test(
          req.headers.get("cookie") ?? "",
        ),
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (e) {
    return Response.json(
      {
        error:
          e instanceof HttpError ? e.message : "Unable to load. Please retry.",
      },
      {
        status: e instanceof HttpError ? e.status : 500,
        headers: { "Cache-Control": "no-store" },
      },
    );
  }
}
