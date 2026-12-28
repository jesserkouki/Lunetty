import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { OpticianAfterSales } from "./OpticianAfterSales";

describe("OpticianAfterSales permissions UI", () => {
  it("shows owner-only rules, with loyalty and reminders disabled by default", () => {
    const markup = renderToStaticMarkup(
      createElement(OpticianAfterSales, {
        storeId: "store-id",
        isOwner: true,
        canViewLoyalty: true,
        canViewReminders: true,
        canManageConsents: true,
      }),
    );

    expect(markup).toContain("Règles de la boutique");
    expect(markup).toContain("Activer la fidélité");
    expect(markup).toContain("Activer les rappels de contrôle de la vue");
    expect(markup).not.toContain('checked=""');
  });

  it("does not render owner rules or reward controls for a collaborator", () => {
    const markup = renderToStaticMarkup(
      createElement(OpticianAfterSales, {
        storeId: "store-id",
        isOwner: false,
        canViewLoyalty: true,
        canViewReminders: true,
        canManageConsents: false,
      }),
    );

    expect(markup).not.toContain("Règles de la boutique");
    expect(markup).not.toContain("Enregistrer la récompense");
    expect(markup).toContain("Historique des rappels");
  });
});
