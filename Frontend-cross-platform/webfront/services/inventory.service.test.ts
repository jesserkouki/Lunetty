import { afterEach, describe, expect, it, vi } from "vitest";
import { inventoryService } from "./inventory.service";

describe("counter order product search requests", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("sends the query to the store inventory endpoint with its abort signal", async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    vi.stubGlobal(
      "fetch",
      async (input: RequestInfo | URL, init?: RequestInit) => {
        calls.push({ url: String(input), init });
        return new Response(
          JSON.stringify({ data: [], meta: { page: 1, limit: 20, total: 0 } }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      },
    );
    const controller = new AbortController();

    await inventoryService.list(
      "store-a",
      1,
      undefined,
      { q: "Lou" },
      controller.signal,
    );

    const requestUrl = new URL(calls[0].url, "http://localhost");
    expect(requestUrl.pathname).toBe("/api/v1/stores/store-a/inventory");
    expect(requestUrl.searchParams.get("q")).toBe("Lou");
    expect(calls[0].init?.signal).toBe(controller.signal);
  });
});
