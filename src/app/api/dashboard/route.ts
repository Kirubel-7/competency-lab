import { getDashboardContexts } from "@/lib/assessment/dashboard";

const headers = { "Cache-Control": "no-store" };

export function GET(request: Request) {
  const host = request.headers.get("host") ?? "";
  const origin = request.headers.get("origin");
  if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host)
      || (origin !== null && origin !== `http://${host}`)
      || ![null, "none", "same-origin"].includes(request.headers.get("sec-fetch-site"))) {
    return Response.json({ error: "Open the dashboard from the local application." }, { status: 403, headers });
  }

  try {
    return Response.json(getDashboardContexts(), { headers });
  } catch {
    return Response.json({ error: "Could not load assessment history." }, { status: 500, headers });
  }
}
