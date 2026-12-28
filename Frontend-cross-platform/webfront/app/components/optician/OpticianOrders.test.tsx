import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createOrderSearchDebouncer,
  buildQuickStockInput,
  buildCounterOrderItems,
  formatOrderStockIdentity,
  getPrescriptionWarnings,
  highlightOrderSearch,
  OpticianOrders,
} from "./OpticianOrders";
import {
  isValidPositiveTndPrice,
  normalizeTndPrice,
} from "./tnd-price";

describe("order search UI helpers", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("accepts comma decimals for quick stock prices and normalizes them", () => {
    expect(isValidPositiveTndPrice("26,500")).toBe(true);
    expect(isValidPositiveTndPrice("0")).toBe(false);
    expect(isValidPositiveTndPrice("26,0000")).toBe(false);
    expect(normalizeTndPrice("26,500")).toBe("26.500");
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

  it("builds a quick stock entry with no on-hand quantity", () => {
    expect(
      buildQuickStockInput(
        {
          type_article: "VERRE_VUE",
          emplacement_id: "location-id",
          marque: "Essilor",
          modele: "",
          reference: "VUE-1",
          prix_vente: "80.000",
        },
        "request-id",
      ),
    ).toEqual({
      creationRequestId: "request-id",
      emplacement_id: "location-id",
      type_article: "VERRE_VUE",
      quantite_disponible: 0,
      seuil_reapprovisionnement: 0,
      prix_vente: "80.000",
      marque: "Essilor",
      reference: "VUE-1",
      marque_reference: "VUE-1",
    });

  });

  it("groups matching right and left lenses into a quantity-two stock line", () => {
    const stock = { id: "lens-stock", type_article: "VERRE_VUE" };

    expect(
      buildCounterOrderItems(
        [],
        {
          stock,
          options: {
            conception_verre: "SIMPLE",
            traitement_verre: "",
            materiau: "",
            indice_refraction: "",
          },
        },
        {
          stock,
          options: {
            conception_verre: "PROGRESSIF",
            traitement_verre: "",
            materiau: "Polycarbonate",
            indice_refraction: "1.6",
          },
        },
      ),
    ).toEqual([
      {
        stock_id: "lens-stock",
        quantite: 2,
        cotes: ["DROIT", "GAUCHE"],
        options_techniques_verre: {
          yeux: [
            { cote: "DROIT", conception_verre: "SIMPLE" },
            {
              cote: "GAUCHE",
              conception_verre: "PROGRESSIF",
              materiau: "Polycarbonate",
              indice_refraction: 1.6,
            },
          ],
        },
      },
    ]);
  });

  it("allows one eye or distinct stock products per eye", () => {
    const right = {
      stock: { id: "right-lens", type_article: "VERRE_VUE" },
      options: {
        conception_verre: "",
        traitement_verre: "",
        materiau: "",
        indice_refraction: "",
      },
    };
    const left = {
      stock: { id: "left-lens", type_article: "VERRE_VUE" },
      options: {
        conception_verre: "",
        traitement_verre: "PHOTO",
        materiau: "",
        indice_refraction: "",
      },
    };

    expect(buildCounterOrderItems([], right, null)).toMatchObject([
      { stock_id: "right-lens", quantite: 1, cotes: ["DROIT"] },
    ]);
    expect(buildCounterOrderItems([], right, left)).toMatchObject([
      { stock_id: "right-lens", quantite: 1, cotes: ["DROIT"] },
      { stock_id: "left-lens", quantite: 1, cotes: ["GAUCHE"] },
    ]);
  });

  it("warns for old, expired, and undated prescriptions without treating expiration as a blocker", () => {
    const now = new Date("2025-03-31T12:00:00.000Z");
    expect(
      getPrescriptionWarnings(
        { prescrit_le: "2024-03-30", expire_le: "2025-03-30" },
        12,
        now,
      ),
    ).toEqual(["ANCIENNE", "EXPIREE"]);
    expect(
      getPrescriptionWarnings(
        { prescrit_le: "2024-03-31", expire_le: "2025-04-01" },
        12,
        now,
      ),
    ).toEqual([]);
    expect(
      getPrescriptionWarnings({ prescrit_le: null }, 12, now),
    ).toEqual(["DATE_MANQUANTE"]);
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
        canCreateStock: false,
        onLoadInventoryLocations: vi.fn(),
        onCreateQuickStock: vi.fn(),
      }),
    );

    expect(emptyState).toContain("Aucune commande pour « LUN-BA4915 »");
    expect(emptyState).toContain("Effacer la recherche");
  });
});
