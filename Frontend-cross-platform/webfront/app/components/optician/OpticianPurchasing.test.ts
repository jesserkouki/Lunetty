import { describe, expect, it } from "vitest";
import {
  applyCreatedStockToDraftLine,
  buildNewStockInput,
  purchaseLineChangeWarnings,
  serializeTechnicalOptions,
  technicalOptionsDiffer,
  type DraftLine,
  type LensTechnicalEyeDraft,
  type NewStockDraft,
} from "./OpticianPurchasing";
import {
  isValidTndPrice,
  normalizeTndPrice,
} from "./tnd-price";

const emptyOptions: LensTechnicalEyeDraft = {
  conception_verre: "",
  traitement_verre: "",
  materiau: "",
  indice_refraction: "",
};

describe("supplier-order technical lens options", () => {
  it("creates new article records at zero stock and preserves the purchase draft", () => {
    const newStock: NewStockDraft = {
      type_article: "VERRE_VUE",
      emplacement_id: "location-id",
      marque_reference: "Verre ordonnance",
      prix_vente: "26,500",
      conception_verre: "SIMPLE",
      traitement_verre: "BLEU",
      puissance_droite: "0",
      puissance_gauche: "0",
      age_monture: "ADULTE",
      public_cible: "MIXTE",
      taille_monture: "Unique",
    };
    expect(buildNewStockInput(newStock, "request-id")).toMatchObject({
      creationRequestId: "request-id",
      emplacement_id: "location-id",
      type_article: "VERRE_VUE",
      marque_reference: "Verre ordonnance",
      quantite_disponible: 0,
      seuil_reapprovisionnement: 0,
      prix_vente: "26.500",
    });

    const line: DraftLine = {
      stock_id: "old-stock",
      quantite_commandee: "2",
      quantite_reservee_initiale: "1",
      prix_achat_unitaire: "26.500",
      prix_achat_initial: "",
      article_commande_id: "customer-line",
      options_identiques: true,
      source_options_techniques_verre: { yeux: [] },
      oeil_droit: { sphere: "-2", cylindre: "", axe: "", addition: "" },
      oeil_gauche: { sphere: "-1", cylindre: "", axe: "", addition: "" },
      technique_oeil_droit: { ...emptyOptions },
      technique_oeil_gauche: { ...emptyOptions },
    };
    expect(
      applyCreatedStockToDraftLine(line, {
        id: "new-stock",
        conception_verre: "SIMPLE",
        traitement_verre: "BLEU",
      }),
    ).toMatchObject({
      stock_id: "new-stock",
      quantite_commandee: "2",
      prix_achat_unitaire: "26.500",
      article_commande_id: "",
      oeil_droit: { sphere: "-2" },
      oeil_gauche: { sphere: "-1" },
      technique_oeil_droit: {
        conception_verre: "SIMPLE",
        traitement_verre: "BLEU",
      },
    });
  });

  it.each(["0", "26", "26.00", "26.000", "26.5", "26,000", "26,500"])(
    "accepts TND price %s",
    (value) => {
      expect(isValidTndPrice(value)).toBe(true);
    },
  );

  it.each(["-1", "abc", "26.0000", "26,0000", "26.", "26,"])(
    "rejects invalid TND price %s",
    (value) => {
      expect(isValidTndPrice(value)).toBe(false);
    },
  );

  it("normalizes a comma decimal separator for API submission", () => {
    expect(normalizeTndPrice("26,500")).toBe("26.500");
  });

  it("keeps OD and OG options separate and excludes medical corrections", () => {
    expect(
      serializeTechnicalOptions(
        {
          ...emptyOptions,
          conception_verre: "PROGRESSIF",
          materiau: "Trivex",
          indice_refraction: "1.53",
        },
        {
          ...emptyOptions,
          conception_verre: "SIMPLE",
          traitement_verre: "PHOTO",
          materiau: "CR39",
          indice_refraction: "1.5",
        },
      ),
    ).toEqual({
      yeux: [
        {
          cote: "DROIT",
          conception_verre: "PROGRESSIF",
          materiau: "Trivex",
          indice_refraction: 1.53,
        },
        {
          cote: "GAUCHE",
          conception_verre: "SIMPLE",
          traitement_verre: "PHOTO",
          materiau: "CR39",
          indice_refraction: 1.5,
        },
      ],
    });
  });

  it("keeps explicitly cleared options separate and detects differences between eyes", () => {
    expect(serializeTechnicalOptions(emptyOptions, emptyOptions)).toEqual({
      yeux: [{ cote: "DROIT" }, { cote: "GAUCHE" }],
    });
    expect(
      technicalOptionsDiffer(emptyOptions, {
        ...emptyOptions,
        traitement_verre: "BLEU",
      }),
    ).toBe(true);
    expect(technicalOptionsDiffer(emptyOptions, { ...emptyOptions })).toBe(false);
  });

  it("warns before saving changed order options or a changed draft purchase price", () => {
    expect(
      purchaseLineChangeWarnings({
        label: "Ligne 1",
        sourceOptions: {
          yeux: [{ cote: "DROIT", materiau: "CR39" }],
        },
        right: { ...emptyOptions, materiau: "Trivex" },
        left: emptyOptions,
        originalPrice: "2.500",
        currentPrice: "2.750",
      }),
    ).toEqual([
      "Ligne 1 : les options techniques diffèrent de la commande client.",
      "Ligne 1 : le prix d’achat passe de 2.500 à 2.750 TND.",
    ]);
    expect(
      purchaseLineChangeWarnings({
        label: "Ligne 1",
        sourceOptions: null,
        right: emptyOptions,
        left: emptyOptions,
        originalPrice: "2.500",
        currentPrice: "2.500",
      }),
    ).toEqual([]);
  });

  it("does not warn when the displayed and original prices differ only by separator", () => {
    expect(
      purchaseLineChangeWarnings({
        label: "Ligne 1",
        sourceOptions: null,
        right: emptyOptions,
        left: emptyOptions,
        originalPrice: "2.500",
        currentPrice: "2,500",
      }),
    ).toEqual([]);
  });
});
