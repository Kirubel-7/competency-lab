import { z } from "zod";
import { getSiwcConnection, siwcProvider } from "@/lib/ai/siwc";
import { generateStructured } from "@/lib/ai/structured";
import { getAiSettings, saveAiSettings } from "@/lib/ai/settings";

const resultSchema = z.strictObject({
  score: z.number().int().min(0).max(3),
  reason: z.string().trim().min(1),
});

let busy = false;

const command = z.discriminatedUnion("action", [
  z.object({ action: z.enum(["status", "connect", "disconnect"]) }),
  z.object({ action: z.literal("infer"), model: z.string().min(1) }),
  z.object({ action: z.literal("save"), model: z.string().min(1) }),
]);

function reply(body: object, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  const host = request.headers.get("host") ?? "";
  if (process.env.NODE_ENV !== "development" || process.platform !== "win32" ||
      !/^127\.0\.0\.1:\d+$/.test(host) || request.headers.get("origin") !== `http://${host}`) {
    return reply({ error: "Open this experiment on the Windows development server at 127.0.0.1." }, 403);
  }

  const parsed = command.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return reply({ error: "Invalid request." }, 400);
  if (busy) return reply({ error: "An AI request is already running. Try again shortly." }, 409);
  const action = parsed.data;
  busy = true;
  try {
    let chatgpt: ReturnType<typeof getSiwcConnection>;
    try {
      chatgpt = getSiwcConnection();
    } catch {
      return reply({ error: "Build the official SIWC DevKit before using this experiment." }, 503);
    }

    const preferences = action.action === "infer" ? {} : await getAiSettings()
      .then((settings) => ({ settings }))
      .catch(() => ({ settingsError: "Could not read the saved AI settings. Save a model to replace them." }));

    if (action.action === "disconnect") {
      await chatgpt.disconnect();
      const session = await chatgpt.getSession();
      return reply({ ...preferences, status: session.status, sharing: false, models: [], error: session.error?.message });
    }
    const session = action.action === "connect"
      ? await chatgpt.signIn({ reconsent: true })
      : await chatgpt.getSession();
    const sharing = session.status === "connected" && session.sharing;
    const state = { ...preferences, status: session.status, sharing, error: session.error?.message };
    if (!sharing) {
      return action.action === "save"
        ? reply({ ...state, models: [], error: "Connect ChatGPT and enable plan usage before saving a model." }, 403)
        : reply({ ...state, models: [] });
    }

    const models = await chatgpt.listModels().catch(() => null);
    if (!models) return reply({ ...state, models: [], error: "Could not load models. Check the connection or reconnect and try again." }, 502);
    if (action.action !== "infer" && action.action !== "save") return reply({ ...state, models });
    if (!models.some(({ slug }) => slug === action.model)) {
      return reply({ ...state, models, error: "Choose an available model." }, 400);
    }
    if (action.action === "save") {
      const settings = { provider: siwcProvider.id, model: action.model };
      try {
        await saveAiSettings(settings);
      } catch {
        return reply({ ...state, models, error: "Could not save AI settings. Check local file permissions and try again." }, 500);
      }
      return reply({ ...state, models, settings, settingsError: undefined });
    }
    const result = await generateStructured(siwcProvider, {
      model: action.model,
      input: "Grade this answer on a scale of 0 to 3. Question: What does len([1, 2]) return in Python? Answer: 2, because the list contains two items. Return only a JSON object with an integer score and a short string reason. Do not use Markdown.",
    }, resultSchema);
    if (!result.success) {
      const error = result.error === "invalid_json"
        ? "Model output was not valid JSON."
        : "Model output did not match the score/reason schema.";
      return reply({ ...state, models, error }, 422);
    }
    return reply({
      ...state,
      models,
      result: result.data,
      provider: result.provider,
      model: result.model,
    });
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "revocation_failed") {
      return reply({
        status: "disconnected",
        sharing: false,
        models: [],
        error: "Local credentials were removed. Revoke the app in ChatGPT settings to confirm remote disconnection.",
      }, 502);
    }
    return reply({ error: "ChatGPT request failed. Refresh the connection status or reconnect and try again." }, 502);
  } finally {
    busy = false;
  }
}
