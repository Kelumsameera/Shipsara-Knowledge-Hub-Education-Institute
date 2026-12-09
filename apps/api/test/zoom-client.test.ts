import { describe, expect, it, vi } from "vitest";
import { ZoomApi } from "../src/modules/zoom/zoom.service";

const json = (status: number, body: unknown = {}, headers: Record<string, string> = {}) =>
  new Response(status === 204 ? null : JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });

function client(responses: Response[], account = `acc-${Math.random()}`) {
  const calls: string[] = [];
  const fetchImpl = vi.fn(async (url: string | URL | Request) => {
    const u = String(url);
    calls.push(u.includes("/oauth/token") ? "token" : u.replace("https://api.zoom.us/v2", ""));
    if (u.includes("/oauth/token")) return json(200, { access_token: `t${calls.length}`, expires_in: 3600 });
    const next = responses.shift();
    if (!next) throw new Error("unexpected call");
    return next;
  }) as unknown as typeof fetch;
  return { api: new ZoomApi({ accountId: account, clientId: "c", clientSecret: "s" }, fetchImpl), calls };
}

describe("ZoomApi client", () => {
  it("reuses one access token across requests", async () => {
    const { api, calls } = client([json(200, { id: "1", email: "a", account_id: "x" }), json(200, { id: "1", email: "a", account_id: "x" })]);
    await api.me(); await api.me();
    expect(calls.filter((c) => c === "token")).toHaveLength(1);
  });

  it("renews the token once on 401 and retries", async () => {
    const { api, calls } = client([json(401), json(200, { id: "1", email: "a", account_id: "x" })]);
    await expect(api.me()).resolves.toMatchObject({ id: "1" });
    expect(calls.filter((c) => c === "token")).toHaveLength(2);
  });

  it("retries 429/5xx then succeeds", async () => {
    const { api, calls } = client([json(503), json(429, {}, { "retry-after": "0" }), json(200, { id: "1", email: "a", account_id: "x" })]);
    await expect(api.me()).resolves.toMatchObject({ id: "1" });
    expect(calls.filter((c) => c === "/users/me")).toHaveLength(3);
  });

  it("gives up after retries with a clear error", async () => {
    const { api } = client([json(500), json(500), json(500)]);
    await expect(api.me()).rejects.toThrow(/ZOOM_GET_500/);
  });

  it("does not retry client errors", async () => {
    const { api, calls } = client([json(404, { message: "not found" })]);
    await expect(api.remove("9")).rejects.toThrow(/ZOOM_DELETE_404/);
    expect(calls.filter((c) => c !== "token")).toHaveLength(1);
  });
});
