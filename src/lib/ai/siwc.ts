import "server-only";

import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { join } from "node:path";
import type { AiProvider } from "./structured";

type Session = { status: string; sharing: boolean; error?: { message: string } };
type Client = {
  getSession(): Promise<Session>;
  signIn(options: { reconsent: boolean }): Promise<Session>;
  disconnect(): Promise<void>;
  listModels(): Promise<{ slug: string; displayName: string }[]>;
  streamResponse(options: { model: string; input: string; instructions?: string }): Promise<{ text: string }>;
};

// DPAPI binds the encrypted credential file to the current Windows user.
function dpapi(operation: "Protect" | "Unprotect", input: Uint8Array): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const child = spawn("powershell.exe", [
      "-NoProfile", "-NonInteractive", "-Command",
      "$ErrorActionPreference = 'Stop'; Add-Type -AssemblyName System.Security; " +
      "$bytes = [Convert]::FromBase64String([Console]::In.ReadToEnd()); " +
      `$result = [Security.Cryptography.ProtectedData]::${operation}($bytes, $null, 'CurrentUser'); ` +
      "[Console]::Write([Convert]::ToBase64String($result))",
    ], { windowsHide: true, stdio: ["pipe", "pipe", "ignore"] });
    const chunks: Buffer[] = [];
    child.stdout.on("data", (chunk: Buffer) => chunks.push(chunk));
    child.stdin.on("error", reject);
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) resolve(Buffer.from(Buffer.concat(chunks).toString(), "base64"));
      else reject(new Error("Windows credential encryption failed."));
    });
    child.stdin.end(Buffer.from(input).toString("base64"));
  });
}

let client: Client | undefined;

export function getSiwcConnection(): Client {
  if (process.env.NODE_ENV !== "development" || process.platform !== "win32") {
    throw new Error("SIWC requires the local Windows development server.");
  }
  if (client) return client;
  // The official SDK is a Git workspace built locally, so it is loaded outside the Next bundle.
  const requireLocal = createRequire(join(process.cwd(), "package.json"));
  const sdk = requireLocal(join(process.cwd(), ".siwc-devkit", "packages", "local", "dist", "index.js"));
  client = sdk.createChatGPT({
    appName: "Competency Lab",
    appId: "competency-lab-siwc",
    sendHostId: true,
    redirectPort: 0,
    credentialEncryption: {
      id: "windows-dpapi-current-user",
      isAvailable: () => process.platform === "win32",
      encrypt: (value: string) => dpapi("Protect", Buffer.from(value)),
      decrypt: async (value: Uint8Array) => (await dpapi("Unprotect", value)).toString("utf8"),
    },
  }) as Client;
  return client;
}

export const siwcProvider = {
  id: "siwc" as const,
  async generateText(request) {
    const connection = getSiwcConnection();
    const session = await connection.getSession();
    if (session.status !== "connected" || !session.sharing) {
      throw new Error("ChatGPT plan usage must be enabled before generating a response.");
    }
    const { text } = await connection.streamResponse(request);
    return text;
  },
} satisfies AiProvider;
