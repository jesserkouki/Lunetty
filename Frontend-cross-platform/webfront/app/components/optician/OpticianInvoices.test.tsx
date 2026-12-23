import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import {
  InvoicePreview,
  OpticianInvoices,
  validateBillingProfile,
} from "./OpticianInvoices";

const invoice = {
  id: "invoice-1",
  commande_id: "order-1",
  mode: "TEST",
  numero: "TEST-FAC-2026-000001",
  devise: "TND",
  emise_le: "2026-12-23T12:00:00.000Z",
  total_ttc: "119.000",
  reste_a_payer: "19.000",
};

function renderInvoices(isOwner: boolean) {
  return renderToStaticMarkup(
    createElement(OpticianInvoices, {
      storeId: "store-1",
      invoicesData: { data: [invoice], meta: { total: 1 } },
      billingProfileData: null,
      isOwner,
      onUpdateBillingProfile: vi.fn(),
      onValidateBillingProfile: vi.fn(),
      onLoadInvoice: vi.fn(),
      onCreateCreditNote: vi.fn(),
      onDownloadInvoice: vi.fn(),
      onDownloadCreditNote: vi.fn(),
    }),
  );
}

describe("counter invoicing UI", () => {
  it("shows a TEST invoice and its remaining balance", () => {
    const markup = renderInvoices(false);
    expect(markup).toContain("TEST-FAC-2026-000001");
    expect(markup).toContain("Reste à payer");
    expect(markup).toContain(">PDF</button>");
    expect(markup).toContain(">Imprimer</button>");
  });

  it("keeps fiscal-profile editing out of collaborator views", () => {
    const markup = renderInvoices(false);
    expect(markup).not.toContain("Profil fiscal de la boutique");
    expect(markup).not.toContain("Confirmer la validation comptable");
  });

  it("marks every required fiscal-profile field and requires an explicit stamp rule", () => {
    const markup = renderInvoices(true);
    expect(markup).toContain("Raison sociale *");
    expect(markup).toContain("Adresse fiscale *");
    expect(markup).toContain("Identifiant fiscal *");
    expect(markup).toContain("Format facture *");
    expect(markup).toContain("Format avoir *");
    expect(markup).toContain("Timbre fiscal (TND) *");
    expect(markup).toContain("Traitement du timbre dans les avoirs *");
    expect(markup).toContain("Taux de TVA par catégorie *");
    expect(markup).toContain("Taux (%) *");
    expect(markup).toContain("Date d’effet *");
  });

  it("shows a handover issuance queue only when issue permission is granted", () => {
    const markup = renderToStaticMarkup(
      createElement(OpticianInvoices, {
        storeId: "store-1",
        invoicesData: { data: [], meta: { total: 0 } },
        issuableOrdersData: {
          mode_cible: "TEST",
          data: [
            {
              id: "order-2",
              numero_commande: "LUN-2026-2",
              terminee_le: "2026-12-23T12:00:00.000Z",
              total_general: "50.000",
              devise: "TND",
              client_magasin: { prenom: "Sami", nom: "Test" },
            },
          ],
        },
        billingProfileData: null,
        isOwner: false,
        canIssueInvoices: true,
        onUpdateBillingProfile: vi.fn(),
        onValidateBillingProfile: vi.fn(),
        onLoadInvoice: vi.fn(),
        onLoadOrdersAwaitingIssue: vi.fn(),
        onPreviewInvoice: vi.fn(),
        onIssueInvoice: vi.fn(),
        onCreateCreditNote: vi.fn(),
        onDownloadInvoice: vi.fn(),
        onDownloadCreditNote: vi.fn(),
      }),
    );

    expect(markup).toContain("Commandes remises à facturer");
    expect(markup).toContain("Prévisualiser la facture");
    expect(markup).not.toContain("Confirmer et émettre TEST");
    expect(markup).toContain("Sami Test");
  });

  it("explains that orders without fiscal snapshots cannot be invoiced or recalculated", () => {
    const markup = renderToStaticMarkup(
      createElement(OpticianInvoices, {
        storeId: "store-1",
        invoicesData: { data: [], meta: { total: 0 } },
        issuableOrdersData: {
          mode_cible: "TEST",
          data: [
            {
              id: "order-no-tax",
              numero_commande: "LUN-NO-TAX",
              terminee_le: "2026-12-23T12:00:00.000Z",
              total_general: "50.000",
              devise: "TND",
              facturable: false,
              motif_non_facturable: "SNAPSHOT_FISCAL_ABSENT",
              client_magasin: { prenom: "Sami", nom: "Test" },
            },
          ],
        },
        billingProfileData: null,
        isOwner: true,
        canIssueInvoices: true,
        onUpdateBillingProfile: vi.fn(),
        onValidateBillingProfile: vi.fn(),
        onLoadInvoice: vi.fn(),
        onLoadOrdersAwaitingIssue: vi.fn(),
        onPreviewInvoice: vi.fn(),
        onIssueInvoice: vi.fn(),
        onCreateCreditNote: vi.fn(),
        onDownloadInvoice: vi.fn(),
        onDownloadCreditNote: vi.fn(),
      }),
    );

    expect(markup).toContain("Non facturable dans Lunetty");
    expect(markup).toContain("ne sera pas recalculée");
    expect(markup).not.toContain("Émettre TEST");
  });

  it("offers a preview only to the owner for a marked regularizable order", () => {
    const renderQueue = (isOwner: boolean) =>
      renderToStaticMarkup(
        createElement(OpticianInvoices, {
          storeId: "store-1",
          invoicesData: { data: [], meta: { total: 0 } },
          issuableOrdersData: {
            mode_cible: "TEST",
            data: [
              {
                id: "order-to-regularize",
                numero_commande: "LUN-REGULARIZE",
                terminee_le: "2026-12-23T12:00:00.000Z",
                total_general: "100.000",
                devise: "TND",
                facturable: false,
                regularisable: true,
                motif_non_facturable: "SNAPSHOT_FISCAL_ABSENT",
              },
            ],
          },
          billingProfileData: null,
          isOwner,
          canIssueInvoices: true,
          onUpdateBillingProfile: vi.fn(),
          onValidateBillingProfile: vi.fn(),
          onLoadInvoice: vi.fn(),
          onIssueInvoice: vi.fn(),
          onPreviewRegularization: vi.fn(),
          onConfirmRegularization: vi.fn(),
          onCreateCreditNote: vi.fn(),
          onDownloadInvoice: vi.fn(),
          onDownloadCreditNote: vi.fn(),
        }),
      );

    expect(renderQueue(true)).toContain("Prévisualiser la régularisation");
    expect(renderQueue(false)).toContain(
      "Régularisation réservée au propriétaire",
    );
    expect(renderQueue(false)).not.toContain("Prévisualiser la régularisation");
  });

  it("shows a complete review with VAT, discount, deposit and balance before confirmation", () => {
    const markup = renderToStaticMarkup(
      createElement(InvoicePreview, {
        preview: {
          mode: "TEST",
          preview_hash: "a".repeat(64),
          boutique: {
            raison_sociale: "Optique Test",
            adresse_fiscale: "Adresse boutique",
            identifiant_fiscal: "MF-1",
          },
          client: {
            nom_complet: "Sami Test",
            adresse: "Adresse client",
          },
          lignes: [
            {
              description: "Monture",
              quantite: 1,
              prix_unitaire_ttc: "119.000",
              montant_remise: "5.000",
              total_ht: "95.000",
              taux_tva: "19.000",
              total_tva: "19.000",
              total_ttc: "114.000",
            },
          ],
          ventilation_tva: [
            {
              taux_tva: "19.000",
              total_ht: "95.000",
              total_tva: "19.000",
              total_ttc: "114.000",
            },
          ],
          total_remise: "5.000",
          total_ht: "95.000",
          total_tva: "19.000",
          total_timbre: "1.000",
          total_ttc: "115.000",
          montant_encaisse: "20.000",
          reste_a_payer: "95.000",
        },
        busy: false,
        onCancel: vi.fn(),
        onConfirm: vi.fn(),
      }),
    );

    expect(markup).toContain("Aperçu de la facture");
    expect(markup).toContain("Matricule fiscal : MF-1");
    expect(markup).toContain("TVA par taux");
    expect(markup).toContain("Remise");
    expect(markup).toContain("Acomptes nets");
    expect(markup).toContain("Reste à payer");
    expect(markup).toContain("Confirmer et émettre TEST");
  });

  it("reports missing fiscal identity, stamp and VAT entries beside their fields", () => {
    const errors = validateBillingProfile({
      fields: {
        raison_sociale: "Optique Test",
        adresse_fiscale: "Adresse boutique",
        identifiant_fiscal: "",
        format_numero_facture: "FAC-{SEQ:6}",
        format_numero_avoir: "AV-{SEQ:6}",
      },
      stamp: "",
      returnStamp: false,
      rates: [],
    });

    expect(errors.identifiant_fiscal).toContain("matricule fiscal");
    expect(errors.montant_timbre).toContain("positif ou nul");
    expect(errors["taux:MONTURE"]).toContain("Un seul taux");
    expect(errors["taux:VERRE_VUE"]).toContain("Un seul taux");
  });

  it("requires a deliberate choice for the stamp rule and dates for every VAT rate", () => {
    const errors = validateBillingProfile({
      fields: {
        raison_sociale: "Optique Test",
        adresse_fiscale: "Adresse boutique",
        identifiant_fiscal: "MF-1",
        format_numero_facture: "FAC-{SEQ:6}",
        format_numero_avoir: "AV-{SEQ:6}",
      },
      stamp: "0",
      returnStamp: null,
      rates: [
        { categorie: "MONTURE", taux: "19", effectif_le: "" },
        { categorie: "VERRE_VUE", taux: "19", effectif_le: "2026-01-01" },
        { categorie: "VERRE_SOLEIL", taux: "19", effectif_le: "2026-01-01" },
        { categorie: "LENTILLE", taux: "19", effectif_le: "2026-01-01" },
      ],
    });

    expect(errors.timbre_a_rendre_avoir).toContain("Choisissez");
    expect(errors["date:MONTURE"]).toContain("obligatoire");
  });

  it("accepts zero as an explicit fiscal-stamp amount", () => {
    const errors = validateBillingProfile({
      fields: {
        raison_sociale: "Optique Test",
        adresse_fiscale: "Adresse boutique",
        identifiant_fiscal: "MF-1",
        format_numero_facture: "FAC-{SEQ:6}",
        format_numero_avoir: "AV-{SEQ:6}",
      },
      stamp: "0",
      returnStamp: false,
      rates: [
        { categorie: "MONTURE", taux: "0", effectif_le: "2026-01-01" },
        { categorie: "VERRE_VUE", taux: "0", effectif_le: "2026-01-01" },
        { categorie: "VERRE_SOLEIL", taux: "0", effectif_le: "2026-01-01" },
        { categorie: "LENTILLE", taux: "0", effectif_le: "2026-01-01" },
      ],
    });

    expect(errors.montant_timbre).toBeUndefined();
  });
});
