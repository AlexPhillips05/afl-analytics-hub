import { afterEach, expect, test, vi } from "vitest";

import { API_URL, ApiError, getTips } from "@/lib/api";

afterEach(() => vi.unstubAllGlobals());
afterEach(() => vi.unstubAllEnvs());

test("builds the URL from the given params and returns the JSON", async () => {
  const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ season: 2026 }), { status: 200 }));
  vi.stubGlobal("fetch", fetchMock);

  await expect(getTips({ season: 2026, round: undefined, source: "backtest" })).resolves.toEqual({ season: 2026 });

  const url = fetchMock.mock.calls[0][0] as URL;
  expect(url.toString()).toBe(`${API_URL}/api/tips?season=2026&source=backtest`);
});

test("an HTTP error becomes an ApiError with its status", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("{}", { status: 404 })));

  await expect(getTips({ season: 2027, round: 99 })).rejects.toMatchObject({ name: "ApiError", status: 404 });
});

test("an unreachable API becomes an ApiError with status 0", async () => {
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("fetch failed")));

  const error = await getTips({}).catch((e: unknown) => e);
  expect(error).toBeInstanceOf(ApiError);
  expect((error as ApiError).status).toBe(0);
});

test("sends the API key header when API_KEY is set", async () => {
  vi.stubEnv("API_KEY", "s3cret");
  const fetchMock = vi.fn().mockResolvedValue(new Response("{}", { status: 200 }));
  vi.stubGlobal("fetch", fetchMock);

  await getTips({});
  expect(fetchMock.mock.calls[0][1]).toEqual({ headers: { "X-API-Key": "s3cret" } });
});

test("sends no key header when API_KEY is not set (local development)", async () => {
  vi.stubEnv("API_KEY", "");
  const fetchMock = vi.fn().mockResolvedValue(new Response("{}", { status: 200 }));
  vi.stubGlobal("fetch", fetchMock);

  await getTips({});
  expect(fetchMock.mock.calls[0][1]).toEqual({});
});
