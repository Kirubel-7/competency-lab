import "server-only";

import type { z } from "zod";

type GenerationRequest = { model: string; input: string; instructions?: string };

export interface AiProvider {
  readonly id: string;
  generateText(request: GenerationRequest): Promise<string>;
}

/** The supplied prompt requests JSON; the schema validates the completed output. */
export async function generateStructured<Schema extends z.ZodType>(
  provider: AiProvider,
  request: GenerationRequest,
  schema: Schema,
) {
  const text = await provider.generateText(request);
  let output: unknown;
  try {
    output = JSON.parse(text.trim());
  } catch {
    return { success: false, error: "invalid_json" } as const;
  }

  const result = await schema.safeParseAsync(output);
  if (!result.success) return { success: false, error: "schema_mismatch" } as const;

  return {
    success: true,
    data: result.data as z.output<Schema>,
    provider: provider.id,
    model: request.model,
  } as const;
}
