import { afterEach, describe, expect, it, vi } from "vitest";
import { backofficeService } from "./backoffice.service";

describe("backoffice order search requests", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("sends search and all filters together and forwards the abort signal", async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    vi.stubGlobal(
      "fetch",
      async (input: RequestInfo | URL, init?: RequestInit) => {
        calls.push({ url: String(input), init });
        return new Response(
          JSON.stringify({
            data: [],
            meta: { page: 2, limit: 20, total: 0, totalPages: 0 },
            compteurs_statut: {},
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      },
    );
    const controller = new AbortController();

    await backofficeService.orders(
      "store-a",
      2,
      {
        search: "taïb amine",
        status: "CONFIRME",
        type: "payees",
        from: "2026-01-01",
        to: "2026-01-31",
        tri: "pertinence",
      },
      controller.signal,
    );

    const requestUrl = new URL(calls[0].url, "http://localhost");
    expect(requestUrl.pathname).toBe("/api/v1/stores/store-a/orders");
    expect(requestUrl.searchParams.get("q")).toBe("taïb amine");
    expect(requestUrl.searchParams.get("status")).toBe("CONFIRME");
    expect(requestUrl.searchParams.get("type")).toBe("payees");
    expect(requestUrl.searchParams.get("du")).toBe("2026-01-01T00:00:00.000Z");
    expect(requestUrl.searchParams.get("au")).toBe("2026-01-31T23:59:59.999Z");
    expect(requestUrl.searchParams.get("tri")).toBe("pertinence");
    expect(requestUrl.searchParams.get("page")).toBe("2");
    expect(requestUrl.searchParams.get("taille")).toBe("20");
    expect(requestUrl.searchParams.has("search")).toBe(false);
    expect(calls[0].init?.signal).toBe(controller.signal);
  });

  it("aborts an in-flight orders request when its signal is cancelled", async () => {
    vi.stubGlobal(
      "fetch",
      (_input: RequestInfo | URL, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          const rejectAbort = () =>
            reject(new DOMException("Aborted", "AbortError"));
          if (init?.signal?.aborted) rejectAbort();
          else init?.signal?.addEventListener("abort", rejectAbort, { once: true });
        }),
    );
    const controller = new AbortController();
    const request = backofficeService.orders(
      "store-a",
      1,
      { search: "BA4915" },
      controller.signal,
    );
    controller.abort();

    await expect(request).rejects.toMatchObject({ name: "AbortError" });
  });
});
