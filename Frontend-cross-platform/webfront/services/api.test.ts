import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, apiRequest, apiUrl } from "./api";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("apiRequest transient retries", () => {
  it("does not automatically retry a server error that needs investigation", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ message: "Internal Server Error" }), {
          status: 500,
          headers: { "Content-Type": "application/json" },
        }),
      );
    vi.stubGlobal("fetch", fetchMock);

    await expect(apiRequest("stores")).rejects.toMatchObject({ status: 500 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      "/api/v1/stores",
      expect.objectContaining({ cache: "no-store" }),
    );
  });

  it("retries a temporary gateway error and returns the successful response", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ message: "Service Unavailable" }), {
          status: 503,
          headers: { "Content-Type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );
    vi.stubGlobal("fetch", fetchMock);

    await expect(apiRequest("stores")).resolves.toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("does not retry a failed write request", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ message: "Internal Server Error" }), {
        status: 500,
        headers: { "Content-Type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      apiRequest("stores", { method: "POST", body: "{}" }),
    ).rejects.toBeInstanceOf(ApiError);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("does not retry requests cancelled with an AbortSignal", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockRejectedValue(
      new DOMException("Aborted", "AbortError"),
    );
    const controller = new AbortController();
    controller.abort();
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      apiRequest("stores/inventory", { signal: controller.signal }),
    ).rejects.toMatchObject({ name: "AbortError" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe("apiUrl", () => {
  it("uses the relative Next.js API rewrite and keeps versioned paths intact", () => {
    expect(apiUrl("stores?page=1")).toBe("/api/v1/stores?page=1");
    expect(apiUrl("/api/v1/stores?page=1")).toBe("/api/v1/stores?page=1");
  });
});
