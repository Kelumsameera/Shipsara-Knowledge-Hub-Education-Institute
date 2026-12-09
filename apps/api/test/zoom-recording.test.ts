import { afterEach, describe, expect, it, vi } from "vitest";
import { getIntegration } from "../src/common/integrations";
import type { PrismaService } from "../src/common/core";
import { ZoomService } from "../src/modules/zoom/zoom.service";

vi.mock("../src/common/integrations", () => ({ getIntegration: vi.fn() }));

const startUrl = "https://example.invalid/start";

function setup({
  granted,
  applyUpdate,
}: {
  granted: boolean;
  applyUpdate: boolean;
}) {
  vi.mocked(getIntegration).mockResolvedValue({
    configured: true,
    enabled: true,
    provider: "zoom",
    sandbox: true,
    source: "database",
    config: { autoRecording: "cloud", recordingConsentConfirmed: "true" },
    secrets: { accountId: "test", clientId: "test", clientSecret: "test" },
  });
  const db = {
    zoomMeeting: {
      findUniqueOrThrow: vi.fn().mockResolvedValue({
        status: "SCHEDULED",
        externalId: "123",
        session: { classId: "class-id", status: "SCHEDULED" },
      }),
    },
    enrollment: {
      findMany: vi
        .fn()
        .mockResolvedValue([
          {
            student: {
              consents: [{ granted, revokedAt: granted ? null : new Date() }],
            },
          },
        ]),
    },
  } as unknown as PrismaService;
  let mode = granted ? "none" : "cloud";
  const requests: string[] = [];
  const fetchStub = vi.fn(async (url: string, init: RequestInit) => {
    const { hostname, pathname } = new URL(url);
    if (
      hostname === "zoom.us" &&
      pathname === "/oauth/token" &&
      init.method === "POST"
    ) {
      return Response.json({ access_token: "test", expires_in: 600 });
    }
    if (hostname !== "api.zoom.us" || pathname !== "/v2/meetings/123") {
      throw new Error("Unexpected provider URL");
    }
    requests.push(init.method ?? "GET");
    if (init.method === "PATCH") {
      if (applyUpdate)
        mode = JSON.parse(String(init.body)).settings.auto_recording;
      return new Response(null, { status: 204 });
    }
    return Response.json({
      start_url: startUrl,
      settings: { auto_recording: mode },
    });
  });
  vi.stubGlobal("fetch", fetchStub);
  return { service: new ZoomService(db), fetchStub, requests };
}

afterEach(() => vi.unstubAllGlobals());

describe("Zoom host link recording mode", () => {
  it.each([
    [true, "cloud"],
    [false, "none"],
  ] as const)(
    "applies the latest consent decision before issuing the host link (granted: %s)",
    async (granted, mode) => {
      const { service, fetchStub, requests } = setup({
        granted,
        applyUpdate: true,
      });
      await expect(service.hostUrl("meeting-id")).resolves.toBe(startUrl);
      expect(requests).toEqual(["GET", "PATCH", "GET"]);
      expect(fetchStub.mock.calls.find((c) => c[1].method === "PATCH")![1].body).toBe(
        JSON.stringify({ settings: { auto_recording: mode } }),
      );
    },
  );

  it("withholds the host link when Zoom does not apply the requested mode", async () => {
    const { service, requests } = setup({ granted: false, applyUpdate: false });
    await expect(service.hostUrl("meeting-id")).rejects.toMatchObject({
      status: 409,
    });
    expect(requests).toEqual(["GET", "PATCH", "GET"]);
  });
});
