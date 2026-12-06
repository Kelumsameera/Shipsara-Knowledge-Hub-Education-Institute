import { clearTokens, getTokens, saveTokens } from "./storage";

const expoEnv = (
  globalThis as { process?: { env?: Record<string, string | undefined> } }
).process?.env;
export const API_URL = (
  expoEnv?.EXPO_PUBLIC_API_URL || "http://10.0.2.2:4000/api/v1"
).replace(/\/$/, "");
export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message = code,
  ) {
    super(message);
  }
}
async function request<T>(
  path: string,
  init: RequestInit = {},
  retry = true,
): Promise<T> {
  const tokens = await getTokens();
  const headers = new Headers(init.headers);
  if (!(init.body instanceof FormData))
    headers.set("Content-Type", "application/json");
  headers.set("x-client", "mobile");
  if (tokens.accessToken)
    headers.set("Authorization", `Bearer ${tokens.accessToken}`);
  const res = await fetch(`${API_URL}${path}`, { ...init, headers });
  const body = await res.json().catch(() => ({}));
  if (res.status === 401 && retry && tokens.refreshToken) {
    const refreshed = await request<{
      data: { accessToken: string; refreshToken: string };
    }>(
      "/auth/refresh",
      {
        method: "POST",
        body: JSON.stringify({ refreshToken: tokens.refreshToken }),
      },
      false,
    ).catch(() => null);
    if (refreshed) {
      await saveTokens(refreshed.data.accessToken, refreshed.data.refreshToken);
      return request<T>(path, init, false);
    }
    await clearTokens();
  }
  if (!res.ok)
    throw new ApiError(
      res.status,
      body?.error?.code || body?.code || "REQUEST_FAILED",
      body?.error?.message || body?.message,
    );
  return body;
}
export const api = <T>(path: string, init?: RequestInit) =>
  request<T>(path, init);
