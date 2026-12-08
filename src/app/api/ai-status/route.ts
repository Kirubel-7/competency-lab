import { getAiSettings } from "@/lib/ai/settings";
import { getSiwcConnection } from "@/lib/ai/siwc";
import type { AiStatus } from "../../ui/ai-status";

const headers = { "Cache-Control": "no-store" };

async function readConnection(): Promise<AiStatus["connection"]> {
  try {
    const session = await getSiwcConnection().getSession();
    switch (session.status) {
      case "connected": return session.sharing ? "connected" : "restricted";
      case "disconnected": return "disconnected";
      case "reauth_required": return "reauthentication";
      default: return "unavailable";
    }
  } catch {
    return "unavailable";
  }
}

export async function GET(request: Request) {
  const host = request.headers.get("host") ?? "";
  const fetchSite = request.headers.get("sec-fetch-site");
  const origin = request.headers.get("origin");
  if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host) ||
      (origin !== null && origin !== `http://${host}`) ||
      ![null, "none", "same-origin"].includes(fetchSite)) {
    return Response.json({ error: "Open AI Settings from the local application." }, { status: 403, headers });
  }

  const [settings, connection] = await Promise.all([
    getAiSettings().catch(() => undefined),
    /^127\.0\.0\.1:\d+$/.test(host) ? readConnection() : "unavailable" as const,
  ]);
  const status: AiStatus = {
    model: settings?.model ?? null,
    configuration: settings ? "configured" : settings === null ? "unconfigured" : "unavailable",
    connection,
  };
  return Response.json(status, { headers });
}
