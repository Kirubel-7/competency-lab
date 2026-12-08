export async function requestJson<T>(url: string, fallback: string, options?: RequestInit): Promise<T> {
  const response = await fetch(url, options);
  const data = await response.json().catch(() => null);
  if (!response.ok || data === null) {
    throw new RequestError(typeof data?.error === "string" ? data.error : fallback, response.status);
  }
  return data;
}
export class RequestError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}
