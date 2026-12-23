import { beforeEach, describe, expect, it, vi } from "vitest";
import { storesService } from "../../services/stores.service";
import { loadMarketplaceData } from "./marketplace";

vi.mock("../../services/stores.service", () => ({
  storesService: {
    list: vi.fn(),
    catalogue: vi.fn(),
    showcaseProducts: vi.fn(),
  },
}));

describe("loadMarketplaceData", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("uses the public listing variant id and retains out-of-stock status", async () => {
    vi.mocked(storesService.list).mockResolvedValue({
      data: [
        {
          id: "store-id",
          slug: "optique",
          nom: "Optique",
        },
      ],
      meta: { page: 1, limit: 100, total: 1, totalPages: 1 },
    });
    vi.mocked(storesService.catalogue).mockResolvedValue({
      data: [
        {
          id: "private-stock-id",
          listingVariantId: "listing-variant-id",
          name: "Monture",
          brand: "Lunetty",
          reference: "L-01",
          color: "Noir",
          price: "120.000",
          currency: "TND",
          imageUrl: null,
          availability: "RUPTURE",
          createdAt: "2026-12-01T10:00:00.000Z",
        },
      ],
      meta: { page: 1, limit: 100, total: 1, totalPages: 1 },
    });
    vi.mocked(storesService.showcaseProducts).mockResolvedValue({
      data: [],
      meta: { page: 1, limit: 100, total: 0, totalPages: 1 },
    });

    const result = await loadMarketplaceData();

    expect(result.frames).toHaveLength(1);
    expect(result.frames[0]).toMatchObject({
      id: "listing-variant-id",
      productId: "listing-variant-id",
      listingVariantId: "listing-variant-id",
      available: false,
    });
    expect(result.frames[0].id).not.toBe("private-stock-id");
  });
});
