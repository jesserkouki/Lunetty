import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createOrderSearchDebouncer,
  formatOrderStockIdentity,
  highlightOrderSearch,
  OpticianOrders,
} from "./OpticianOrders";

describe("order search UI helpers", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("debounces changing search text and flushes an explicit submission immediately", () => {
    vi.useFakeTimers();
    const commits: Array<[string, "push" | "replace"]> = [];
    const debouncer = createOrderSearchDebouncer((value, mode) =>
      commits.push([value, mode]),
    );

    debouncer.schedule("BA");
    vi.advanceTimersByTime(200);
    debouncer.schedule("BA4915");
    vi.advanceTimersByTime(299);
    expect(commits).toEqual([]);

    vi.advanceTimersByTime(1);
    expect(commits).toEqual([["BA4915", "replace"]]);

    debouncer.schedule("LUN-BA4915");
    debouncer.flush("LUN-BA4915", "push");
    vi.runOnlyPendingTimers();
    expect(commits).toEqual([
      ["BA4915", "replace"],
      ["LUN-BA4915", "push"],
    ]);
  });

  it("highlights multiple words without regard to case or accents", () => {
    const markup = renderToStaticMarkup(
      createElement(
        "span",
        null,
        highlightOrderSearch("Taib Amine", "taïb amine"),
      ),
    );

    expect(markup).toContain('<mark class="opt-search-highlight">Taib</mark>');
    expect(markup).toContain('<mark class="opt-search-highlight">Amine</mark>');
  });

  it("shows a recognizable product identity in counter-order search results", () => {
    expect(
      formatOrderStockIdentity({
        marque: "Lou",
        modele: "Z1165W",
        reference: "Z1165W 93L",
        couleur: "Écaille",
        calibre_mm: 58,
        pont_mm: 17,
        branche_mm: 145,
        code_barres: "1234567890123",
      }),
    ).toEqual({
      title: "Lou Z1165W",
      details: "Réf. Z1165W 93L · Écaille · 58 □ 17 · 145 · EAN 1234567890123",
    });
  });

  it("shows a clear empty state for a search with no matching orders", () => {
    const emptyState = renderToStaticMarkup(
      createElement(OpticianOrders, {
        ordersData: {
          data: [],
          meta: { total: 0 },
          compteurs_statut: {},
        },
        isLoading: false,
        filters: {
          search: "LUN-BA4915",
          status: "",
          type: "",
          from: "",
          to: "",
          tri: "",
        },
        onFilterChange: vi.fn(),
        onUpdateStatus: vi.fn(),
        onRecordPayment: vi.fn(),
        onCreateRefund: vi.fn(),
        onCreateCounterOrder: vi.fn(),
        onSearchClients: vi.fn(),
        onLoadClient: vi.fn(),
        onSearchInventory: vi.fn(),
        onCreateQuickClient: vi.fn(),
      }),
    );

    expect(emptyState).toContain("Aucune commande pour « LUN-BA4915 »");
    expect(emptyState).toContain("Effacer la recherche");
  });
});
