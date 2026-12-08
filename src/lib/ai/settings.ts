import "server-only";

import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";

const schema = z.strictObject({
  provider: z.literal("siwc"),
  model: z.string().min(1),
});

type AiSettings = z.infer<typeof schema>;
const directory = join(process.cwd(), "data");
const filename = join(directory, "ai-settings.json");

/** Returns the saved preference, which may outlast the account's access to the model. */
export async function getAiSettings(): Promise<AiSettings | null> {
  try {
    return schema.parse(JSON.parse(await readFile(filename, "utf8")));
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") return null;
    throw error;
  }
}

export async function saveAiSettings(settings: AiSettings): Promise<void> {
  const contents = JSON.stringify(schema.parse(settings));
  await mkdir(directory, { recursive: true });
  const temporary = `${filename}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporary, contents, { encoding: "utf8", mode: 0o600 });
    await rename(temporary, filename);
  } finally {
    await rm(temporary, { force: true });
  }
}
