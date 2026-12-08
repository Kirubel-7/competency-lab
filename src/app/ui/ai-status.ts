export const aiStatusChanged = "competency-lab:ai-status-changed";

export type AiStatus = {
  model: string | null;
  configuration: "configured" | "unconfigured" | "unavailable";
  connection: "connected" | "disconnected" | "restricted" | "reauthentication" | "unavailable";
};
