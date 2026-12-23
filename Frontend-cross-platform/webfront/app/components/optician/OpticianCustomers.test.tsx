import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ApiError } from "../../../services/api";
import {
  ClientConsentOption,
  ClientCreateSubmitButton,
  ClientDuplicateNotice,
  ClientFieldError,
  duplicateFromError,
  validateNewClient,
  type NewClient,
} from "./OpticianCustomers";

const validClient: NewClient = {
  prenom: "Sami",
  nom: "Kouki",
  telephone: "12345678",
  email: "",
  date_naissance: "",
  adresse_ligne: "",
  adresse_ville: "",
  identifiant_fiscal: "",
  numero_cnam: "",
  mutuelle: "",
  notes: "",
  consentement_donnees: false,
  consentement_communications: false,
  lier_compte_avec_consentement: false,
};

describe("Optician customer create dialog UI", () => {
  it("renders French validation errors for an invalid draft", () => {
    const errors = validateNewClient({
      ...validClient,
      prenom: " ",
      telephone: "123",
      email: "not-an-email",
    });
    const markup = renderToStaticMarkup(
      createElement(
        "div",
        null,
        createElement(ClientFieldError, {
          id: "client-prenom-error",
          message: errors.prenom,
        }),
        createElement(ClientFieldError, {
          id: "client-telephone-error",
          message: errors.telephone,
        }),
        createElement(ClientFieldError, {
          id: "client-email-error",
          message: errors.email,
        }),
      ),
    );

    expect(markup).toContain("Le prénom est obligatoire");
    expect(markup).toContain("Numéro de téléphone invalide (8 chiffres)");
    expect(markup).toContain("E-mail invalide");
    expect(markup).toContain('id="client-telephone-error"');
  });

  it("renders the existing client returned by a 409 duplicate response", () => {
    const duplicate = duplicateFromError(
      new ApiError(409, "Un client existe déjà", {
        message: "Un client avec ce téléphone ou cet e-mail existe déjà.",
        client: { id: "client-123", prenom: "Sami", nom: "Kouki" },
      }),
    );
    expect(duplicate).not.toBeNull();
    const markup = renderToStaticMarkup(
      createElement(ClientDuplicateNotice, {
        client: duplicate!,
        onOpen: vi.fn(),
        onEditPhone: vi.fn(),
      }),
    );

    expect(markup).toContain("Un client avec ce numéro existe déjà : Sami Kouki");
    expect(markup).toContain("Ouvrir la fiche");
    expect(markup).toContain("Modifier le numéro");
  });

  it("renders consent checkboxes as left-aligned text labels", () => {
    const markup = renderToStaticMarkup(
      createElement(ClientConsentOption, {
        checked: false,
        description: "Optionnel",
        id: "client-consent",
        label: "Consentement aux rappels",
        onChange: vi.fn(),
      }),
    );

    expect(markup).toContain('<label class="opt-client-consent-option" for="client-consent">');
    expect(markup.indexOf('type="checkbox"')).toBeLessThan(
      markup.indexOf("Consentement aux rappels"),
    );
  });

  it("renders the submit action disabled while invalid and while pending", () => {
    const invalidMarkup = renderToStaticMarkup(
      createElement(ClientCreateSubmitButton, { disabled: true, pending: false }),
    );
    const pendingMarkup = renderToStaticMarkup(
      createElement(ClientCreateSubmitButton, { disabled: false, pending: true }),
    );

    expect(invalidMarkup).toContain("disabled");
    expect(pendingMarkup).toContain("disabled");
    expect(pendingMarkup).toContain("Création...");
  });
});
