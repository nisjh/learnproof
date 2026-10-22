import { env } from "cloudflare:workers";
import { Service, HttpError } from "../../../lib/service";
export const dynamic = "force-dynamic";
export async function GET(req: Request) {
  try {
    const s = new Service(env.DB! as D1Database);
    return new Response(
      await s.export(
        await s.identity(req),
        new URL(req.url).searchParams.get("session") ?? "",
      ),
      {
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition":
            'attachment; filename="learnproof-results.csv"',
          "Cache-Control": "no-store",
        },
      },
    );
  } catch (e) {
    return Response.json(
      { error: e instanceof HttpError ? e.message : "Export failed." },
      { status: e instanceof HttpError ? e.status : 500 },
    );
  }
}
