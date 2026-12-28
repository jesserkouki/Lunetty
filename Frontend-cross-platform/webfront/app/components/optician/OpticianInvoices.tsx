"use client";

import { useMemo, useState } from "react";
import { formatCurrency, formatDate } from "./formatters";

const VAT_CATEGORIES = [
  { value: "MONTURE", label: "Montures" },
  { value: "VERRE_VUE", label: "Verres de vue" },
  { value: "VERRE_SOLEIL", label: "Verres solaires" },
  { value: "LENTILLE", label: "Lentilles" },
] as const;

type VatRate = {
  categorie: string;
  taux: string;
  effectif_le: string;
};

type BillingProfileForm = {
  fields: Record<string, string>;
  stamp: string;
  returnStamp: boolean | null;
  rates: VatRate[];
};

interface OpticianInvoicesProps {
  storeId: string;
  invoicesData: unknown;
  issuableOrdersData?: unknown;
  billingProfileData: unknown;
  isOwner: boolean;
  canIssueInvoices?: boolean;
  canCreateCreditNotes?: boolean;
  onUpdateBillingProfile: (input: Record<string, unknown>) => Promise<unknown>;
  onValidateBillingProfile: (
    input: Record<string, unknown>,
  ) => Promise<unknown>;
  onLoadInvoice: (invoiceId: string) => Promise<unknown>;
  onLoadOrdersAwaitingIssue?: () => Promise<unknown>;
  onPreviewInvoice?: (orderId: string) => Promise<unknown>;
  onIssueInvoice?: (orderId: string, previewHash: string) => Promise<unknown>;
  onPreviewRegularization?: (orderId: string) => Promise<unknown>;
  onConfirmRegularization?: (
    orderId: string,
    input: Record<string, unknown>,
  ) => Promise<unknown>;
  onCreateCreditNote: (
    invoiceId: string,
    input: Record<string, unknown>,
  ) => Promise<unknown>;
  onDownloadInvoice: (invoiceId: string) => Promise<Blob>;
  onDownloadCreditNote: (creditNoteId: string) => Promise<Blob>;
}

export function OpticianInvoices({
  invoicesData,
  issuableOrdersData,
  billingProfileData,
  isOwner,
  canIssueInvoices = false,
  canCreateCreditNotes = false,
  onUpdateBillingProfile,
  onValidateBillingProfile,
  onLoadInvoice,
  onLoadOrdersAwaitingIssue,
  onPreviewInvoice,
  onIssueInvoice,
  onPreviewRegularization,
  onConfirmRegularization,
  onCreateCreditNote,
  onDownloadInvoice,
  onDownloadCreditNote,
}: OpticianInvoicesProps) {
  const profile = asRecord(billingProfileData);
  const records = useMemo(() => recordsFrom(invoicesData), [invoicesData]);
  const [ordersAwaitingIssue, setOrdersAwaitingIssue] = useState(() =>
    recordsFrom(issuableOrdersData),
  );
  const issueMode = String(asRecord(issuableOrdersData)?.mode_cible ?? "TEST");
  const [form, setForm] = useState<BillingProfileForm>(() =>
    initialProfile(profile),
  );
  const [profileFieldErrors, setProfileFieldErrors] = useState<
    Record<string, string>
  >({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [expandedInvoice, setExpandedInvoice] = useState("");
  const [invoiceDetails, setInvoiceDetails] = useState<Record<string, unknown>>(
    {},
  );
  const [creditReason, setCreditReason] = useState("");
  const [creditQuantities, setCreditQuantities] = useState<
    Record<string, number>
  >({});
  const [selectedCreditType, setSelectedCreditType] = useState<
    "TOTAL" | "PARTIEL"
  >("TOTAL");
  const [validationReference, setValidationReference] = useState("");
  const [issuingOrderId, setIssuingOrderId] = useState("");
  const [invoicePreviews, setInvoicePreviews] = useState<
    Record<string, Record<string, unknown>>
  >({});
  const [previewingInvoiceId, setPreviewingInvoiceId] = useState("");
  const [regularizationPreviews, setRegularizationPreviews] = useState<
    Record<string, Record<string, unknown>>
  >({});
  const [previewingOrderId, setPreviewingOrderId] = useState("");
  const [regularizingOrderId, setRegularizingOrderId] = useState("");

  async function saveProfile(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fieldErrors = validateBillingProfile(form);
    setProfileFieldErrors(fieldErrors);
    if (Object.keys(fieldErrors).length > 0) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await onUpdateBillingProfile({
        ...form.fields,
        identifiant_fiscal: form.fields.identifiant_fiscal.trim(),
        montant_timbre: form.stamp.replace(",", "."),
        timbre_a_rendre_avoir: form.returnStamp,
        taux_tva: form.rates.map((rate) => ({
          categorie: rate.categorie,
          taux: rate.taux.replace(",", "."),
          effectif_le: rate.effectif_le,
        })),
      });
      setNotice(
        "Configuration enregistrée. Le mode officiel doit encore être validé par le comptable.",
      );
    } catch (reason) {
      setError(messageOf(reason));
    } finally {
      setBusy(false);
    }
  }

  async function validateProfile() {
    const fieldErrors = validateBillingProfile(form);
    setProfileFieldErrors(fieldErrors);
    if (Object.keys(fieldErrors).length > 0) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await onValidateBillingProfile({
        confirmation_comptable: true,
        reference_validation: validationReference,
      });
      setNotice(
        "Configuration validée. Les prochaines factures utiliseront la séquence officielle.",
      );
    } catch (reason) {
      setError(messageOf(reason));
    } finally {
      setBusy(false);
    }
  }

  async function toggleInvoice(invoiceId: string) {
    if (expandedInvoice === invoiceId) {
      setExpandedInvoice("");
      return;
    }
    setExpandedInvoice(invoiceId);
    setError("");
    if (invoiceDetails[invoiceId]) return;
    setBusy(true);
    try {
      const detail = await onLoadInvoice(invoiceId);
      setInvoiceDetails((previous) => ({
        ...previous,
        [invoiceId]: detail,
      }));
      const invoice = asRecord(detail);
      const lines = asRecords(invoice?.lignes);
      setCreditQuantities(
        Object.fromEntries(lines.map((line) => [String(line.id), 0])),
      );
    } catch (reason) {
      setError(messageOf(reason));
      setExpandedInvoice("");
    } finally {
      setBusy(false);
    }
  }

  async function previewInvoice(orderId: string) {
    if (!onPreviewInvoice) return;
    setPreviewingInvoiceId(orderId);
    setError("");
    setNotice("");
    try {
      const preview = asRecord(await onPreviewInvoice(orderId));
      if (!preview || typeof preview.preview_hash !== "string") {
        throw new Error("L’aperçu de la facture est invalide.");
      }
      setInvoicePreviews((previous) => ({
        ...previous,
        [orderId]: preview,
      }));
    } catch (reason) {
      setError(messageOf(reason));
    } finally {
      setPreviewingInvoiceId("");
    }
  }

  async function issueOrder(orderId: string) {
    const previewHash = invoicePreviews[orderId]?.preview_hash;
    if (!onIssueInvoice || typeof previewHash !== "string") return;
    setIssuingOrderId(orderId);
    setError("");
    setNotice("");
    try {
      const invoice = asRecord(await onIssueInvoice(orderId, previewHash));
      setNotice(
        `Facture ${String(invoice?.numero ?? "")} émise en mode ${String(invoice?.mode ?? issueMode)}.`,
      );
      setInvoicePreviews((previous) => {
        const next = { ...previous };
        delete next[orderId];
        return next;
      });
      if (onLoadOrdersAwaitingIssue) {
        setOrdersAwaitingIssue(recordsFrom(await onLoadOrdersAwaitingIssue()));
      }
    } catch (reason) {
      setError(messageOf(reason));
    } finally {
      setIssuingOrderId("");
    }
  }

  async function previewRegularization(orderId: string) {
    if (!onPreviewRegularization) return;
    setPreviewingOrderId(orderId);
    setError("");
    setNotice("");
    try {
      const preview = asRecord(await onPreviewRegularization(orderId));
      if (!preview) throw new Error("L’aperçu fiscal est invalide.");
      setRegularizationPreviews((previous) => ({
        ...previous,
        [orderId]: preview,
      }));
    } catch (reason) {
      setError(messageOf(reason));
    } finally {
      setPreviewingOrderId("");
    }
  }

  async function confirmRegularization(orderId: string) {
    if (!onConfirmRegularization) return;
    const preview = regularizationPreviews[orderId];
    if (typeof preview?.preview_hash !== "string") {
      setError("Rechargez l’aperçu avant de confirmer.");
      return;
    }
    setRegularizingOrderId(orderId);
    setError("");
    setNotice("");
    try {
      await onConfirmRegularization(orderId, {
        confirmation: true,
        preview_hash: preview.preview_hash,
      });
      setNotice(
        "Commande régularisée. Le total TTC et les paiements sont inchangés.",
      );
      setRegularizationPreviews((previous) => {
        const next = { ...previous };
        delete next[orderId];
        return next;
      });
      if (onLoadOrdersAwaitingIssue) {
        setOrdersAwaitingIssue(recordsFrom(await onLoadOrdersAwaitingIssue()));
      }
    } catch (reason) {
      setError(messageOf(reason));
    } finally {
      setRegularizingOrderId("");
    }
  }

  async function submitCreditNote(invoiceId: string) {
    const detail = asRecord(invoiceDetails[invoiceId]);
    const lines = asRecords(detail?.lignes);
    const requestedLines = lines
      .map((line) => ({
        facture_ligne_id: String(line.id),
        quantite: creditQuantities[String(line.id)] ?? 0,
      }))
      .filter((line) => line.quantite > 0);
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const creditNote = await onCreateCreditNote(invoiceId, {
        type: selectedCreditType,
        motif: creditReason,
        ...(selectedCreditType === "PARTIEL" ? { lignes: requestedLines } : {}),
      });
      const created = asRecord(creditNote);
      setNotice(`Avoir ${String(created?.numero ?? "")} émis.`);
      const refreshed = await onLoadInvoice(invoiceId);
      setInvoiceDetails((previous) => ({
        ...previous,
        [invoiceId]: refreshed,
      }));
      setCreditReason("");
      setCreditQuantities({});
    } catch (reason) {
      setError(messageOf(reason));
    } finally {
      setBusy(false);
    }
  }

  async function download(
    documentId: string,
    fetchDocument: (id: string) => Promise<Blob>,
    fallbackName: string,
  ) {
    setError("");
    try {
      const blob = await fetchDocument(documentId);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = fallbackName;
      anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (reason) {
      setError(messageOf(reason));
    }
  }

  async function printDocument(
    documentId: string,
    fetchDocument: (id: string) => Promise<Blob>,
  ) {
    const printWindow = window.open("", "_blank");
    if (!printWindow) {
      setError("Autorisez l’ouverture d’un nouvel onglet pour imprimer le PDF.");
      return;
    }
    setError("");
    try {
      const blob = await fetchDocument(documentId);
      const url = URL.createObjectURL(blob);
      const frame = printWindow.document.createElement("iframe");
      frame.title = "Document fiscal à imprimer";
      frame.style.width = "100%";
      frame.style.height = "100%";
      frame.style.border = "0";
      frame.onload = () => {
        frame.contentWindow?.focus();
        frame.contentWindow?.print();
        window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
      };
      printWindow.document.title = "Impression du document fiscal";
      printWindow.document.body.style.margin = "0";
      printWindow.document.body.append(frame);
      frame.src = url;
    } catch (reason) {
      printWindow.close();
      setError(messageOf(reason));
    }
  }

  return (
    <div className="opt-invoices-page">
      {error && (
        <p className="notice error" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="notice success" role="status">
          {notice}
        </p>
      )}

      {isOwner && (
        <section className="opt-card">
          <div className="opt-card-header">
            <div>
              <h2>Profil fiscal de la boutique</h2>
              <p className="opt-card-sub">
                Les factures restent marquées TEST jusqu’à validation explicite
                par le comptable.
              </p>
            </div>
            <span
              className={`opt-status-pill ${profile?.configuration_validee_le ? "success" : "warning"}`}
            >
              {profile?.configuration_validee_le
                ? "Configuration validée"
                : "Mode TEST"}
            </span>
          </div>
          <form
            className="opt-card-body opt-invoice-profile"
            onSubmit={(event) => void saveProfile(event)}
          >
            <label className="field">
              Raison sociale *
              <input
                aria-required="true"
                aria-invalid={Boolean(profileFieldErrors.raison_sociale)}
                value={form.fields.raison_sociale}
                onChange={(event) =>
                  setForm((value) => ({
                    ...value,
                    fields: {
                      ...value.fields,
                      raison_sociale: event.target.value,
                    },
                  }))
                }
              />
              <FieldError message={profileFieldErrors.raison_sociale} />
            </label>
            <label className="field">
              Adresse fiscale *
              <input
                aria-required="true"
                aria-invalid={Boolean(profileFieldErrors.adresse_fiscale)}
                value={form.fields.adresse_fiscale}
                onChange={(event) =>
                  setForm((value) => ({
                    ...value,
                    fields: {
                      ...value.fields,
                      adresse_fiscale: event.target.value,
                    },
                  }))
                }
              />
              <FieldError message={profileFieldErrors.adresse_fiscale} />
            </label>
            <label className="field">
              Identifiant fiscal *
              <input
                aria-required="true"
                aria-invalid={Boolean(profileFieldErrors.identifiant_fiscal)}
                value={form.fields.identifiant_fiscal}
                onChange={(event) =>
                  setForm((value) => ({
                    ...value,
                    fields: {
                      ...value.fields,
                      identifiant_fiscal: event.target.value,
                    },
                  }))
                }
              />
              <FieldError message={profileFieldErrors.identifiant_fiscal} />
            </label>
            <label className="field">
              Registre du commerce
              <input
                value={form.fields.registre_commerce}
                onChange={(event) =>
                  setForm((value) => ({
                    ...value,
                    fields: {
                      ...value.fields,
                      registre_commerce: event.target.value,
                    },
                  }))
                }
              />
            </label>
            <label className="field">
              Téléphone
              <input
                value={form.fields.telephone}
                onChange={(event) =>
                  setForm((value) => ({
                    ...value,
                    fields: { ...value.fields, telephone: event.target.value },
                  }))
                }
              />
            </label>
            <label className="field">
              E-mail
              <input
                type="email"
                value={form.fields.email}
                onChange={(event) =>
                  setForm((value) => ({
                    ...value,
                    fields: { ...value.fields, email: event.target.value },
                  }))
                }
              />
            </label>
            <label className="field">
              Format facture *
              <input
                aria-required="true"
                aria-invalid={Boolean(profileFieldErrors.format_numero_facture)}
                value={form.fields.format_numero_facture}
                onChange={(event) =>
                  setForm((value) => ({
                    ...value,
                    fields: {
                      ...value.fields,
                      format_numero_facture: event.target.value,
                    },
                  }))
                }
              />
              <FieldError message={profileFieldErrors.format_numero_facture} />
            </label>
            <label className="field">
              Format avoir *
              <input
                aria-required="true"
                aria-invalid={Boolean(profileFieldErrors.format_numero_avoir)}
                value={form.fields.format_numero_avoir}
                onChange={(event) =>
                  setForm((value) => ({
                    ...value,
                    fields: {
                      ...value.fields,
                      format_numero_avoir: event.target.value,
                    },
                  }))
                }
              />
              <FieldError message={profileFieldErrors.format_numero_avoir} />
            </label>
            <label className="field">
              Timbre fiscal (TND) *
              <input
                aria-required="true"
                inputMode="decimal"
                aria-invalid={Boolean(profileFieldErrors.montant_timbre)}
                value={form.stamp}
                onChange={(event) =>
                  setForm((value) => ({ ...value, stamp: event.target.value }))
                }
              />
              <small className="muted">
                Saisissez 0 si aucun timbre ne s’applique; jusqu’à 3 décimales.
              </small>
              <FieldError message={profileFieldErrors.montant_timbre} />
            </label>
            <fieldset
              className="field opt-invoice-stamp-rule"
              aria-invalid={Boolean(
                profileFieldErrors.timbre_a_rendre_avoir,
              )}
              aria-required="true"
            >
              <legend>Traitement du timbre dans les avoirs *</legend>
              <label>
                <input
                  type="radio"
                  name="timbre_a_rendre_avoir"
                  value="oui"
                  checked={form.returnStamp === true}
                  onChange={() =>
                    setForm((value) => ({ ...value, returnStamp: true }))
                  }
                />
                Rendre le timbre au prorata
              </label>
              <label>
                <input
                  type="radio"
                  name="timbre_a_rendre_avoir"
                  value="non"
                  checked={form.returnStamp === false}
                  onChange={() =>
                    setForm((value) => ({ ...value, returnStamp: false }))
                  }
                />
                Ne pas rendre le timbre
              </label>
              <FieldError
                message={profileFieldErrors.timbre_a_rendre_avoir}
              />
            </fieldset>
            <div className="opt-invoice-rates">
              <h3>Taux de TVA par catégorie *</h3>
              <p className="muted">
                Les montants des ventes au comptoir sont saisis TTC; HT et TVA
                sont calculés à partir de ces taux.
              </p>
              {form.rates.map((rate, index) => (
                <div className="opt-invoice-rate-row" key={rate.categorie}>
                  <strong>
                    {VAT_CATEGORIES.find(
                      (category) => category.value === rate.categorie,
                    )?.label ?? rate.categorie}
                  </strong>
                  <label className="field">
                    Taux (%) *
                    <input
                      aria-required="true"
                      inputMode="decimal"
                      aria-invalid={Boolean(profileFieldErrors[`taux:${rate.categorie}`])}
                      value={rate.taux}
                      onChange={(event) =>
                        setForm((value) => ({
                          ...value,
                          rates: value.rates.map((item, current) =>
                            current === index
                              ? { ...item, taux: event.target.value }
                              : item,
                          ),
                        }))
                      }
                    />
                    <FieldError
                      message={profileFieldErrors[`taux:${rate.categorie}`]}
                    />
                  </label>
                  <label className="field">
                    Date d’effet *
                    <input
                      aria-required="true"
                      type="date"
                      aria-invalid={Boolean(profileFieldErrors[`date:${rate.categorie}`])}
                      value={rate.effectif_le}
                      onChange={(event) =>
                        setForm((value) => ({
                          ...value,
                          rates: value.rates.map((item, current) =>
                            current === index
                              ? { ...item, effectif_le: event.target.value }
                              : item,
                          ),
                        }))
                      }
                    />
                    <FieldError
                      message={profileFieldErrors[`date:${rate.categorie}`]}
                    />
                  </label>
                </div>
              ))}
            </div>
            <div className="opt-invoice-actions">
              <button className="button primary" disabled={busy} type="submit">
                {busy ? "Enregistrement…" : "Enregistrer la configuration"}
              </button>
            </div>
          </form>
          {!profile?.configuration_validee_le && (
            <div className="opt-card-body opt-invoice-validation">
              <p>
                Ne validez qu’après confirmation du comptable des mentions
                légales, taux et traitement du timbre.
              </p>
              <label className="field">
                Référence de validation (facultative)
                <input
                  value={validationReference}
                  onChange={(event) =>
                    setValidationReference(event.target.value)
                  }
                />
              </label>
              <button
                className="button secondary"
                disabled={busy || !profile}
                onClick={() => void validateProfile()}
                type="button"
              >
                Confirmer la validation comptable
              </button>
            </div>
          )}
        </section>
      )}

      {canIssueInvoices &&
        (onPreviewInvoice ||
          (onPreviewRegularization && onConfirmRegularization)) && (
        <section className="opt-card">
          <div className="opt-card-header">
            <div>
              <h2>Commandes remises à facturer</h2>
              <p className="opt-card-sub">
                Émission explicite après remise au client · séquence {issueMode}
                . Les commandes historiques restent exclues; celles marquées
                récemment peuvent être régularisées par le propriétaire après
                aperçu et confirmation.
              </p>
            </div>
          </div>
          <div className="opt-card-body">
            {ordersAwaitingIssue.length === 0 ? (
              <p className="muted">
                Aucune commande remise en attente de facture.
              </p>
            ) : (
              ordersAwaitingIssue.map((order) => {
                const orderId = String(order.id ?? "");
                const client = asRecord(order.client_magasin);
                const clientName = [client?.prenom, client?.nom]
                  .filter((name) => typeof name === "string" && name.trim())
                  .join(" ");
                return (
                  <div className="opt-invoice-summary" key={orderId}>
                    <div>
                      <strong>
                        Commande {String(order.numero_commande ?? orderId)}
                      </strong>
                      <p className="muted">
                        {clientName || "Client"} · remise le{" "}
                        {formatDate(order.terminee_le)}
                      </p>
                    </div>
                    <div className="opt-invoice-total">
                      <strong>
                        {formatCurrency(
                          order.total_general,
                          String(order.devise ?? "TND"),
                        )}
                      </strong>
                    </div>
                    {order.regularisable === true ? (
                      isOwner &&
                      onPreviewRegularization &&
                      onConfirmRegularization ? (
                        <button
                          className="button secondary small"
                          disabled={Boolean(
                            previewingOrderId || regularizingOrderId,
                          )}
                          onClick={() => void previewRegularization(orderId)}
                          type="button"
                        >
                          {previewingOrderId === orderId
                            ? "Calcul de l’aperçu…"
                            : "Prévisualiser la régularisation"}
                        </button>
                      ) : (
                        <div className="opt-invoice-unavailable" role="status">
                          <span className="opt-status-pill warning">
                            Régularisation réservée au propriétaire
                          </span>
                          <p className="muted">
                            Le propriétaire doit prévisualiser et confirmer la
                            ventilation fiscale avant l’émission.
                          </p>
                        </div>
                      )
                    ) : order.facturable === false ? (
                      <div className="opt-invoice-unavailable" role="status">
                        <span className="opt-status-pill warning">
                          {order.motif_non_facturable ===
                          "SNAPSHOT_FISCAL_ABSENT"
                            ? "Non facturable dans Lunetty"
                            : order.motif_non_facturable ===
                                "ADRESSE_CLIENT_ABSENTE"
                              ? "Adresse client manquante"
                              : "Configuration fiscale incomplète"}
                        </span>
                        <p className="muted">
                          {order.motif_non_facturable ===
                          "SNAPSHOT_FISCAL_ABSENT"
                            ? isOwner
                              ? "Aucune ventilation fiscale n’a été enregistrée à la création. Configurez la facturation pour les prochaines commandes; celle-ci ne sera pas recalculée et doit être traitée hors Lunetty."
                              : "Aucune ventilation fiscale n’a été enregistrée à la création. Cette commande ne sera pas recalculée; demandez au propriétaire la procédure hors Lunetty."
                            : order.motif_non_facturable ===
                                "ADRESSE_CLIENT_ABSENTE"
                              ? "Complétez l’adresse dans la fiche client avant de prévisualiser et d’émettre la facture."
                              : isOwner
                              ? "Complétez le profil fiscal et les taux de TVA par catégorie avant l’émission. Les montants enregistrés sur cette commande ne seront pas recalculés."
                              : "Le profil fiscal ou les taux de TVA par catégorie sont incomplets. Demandez au propriétaire de les compléter avant l’émission."}
                        </p>
                        {missingFieldLabels(order.champs_manquants).length > 0 && (
                          <ul className="opt-invoice-missing-fields">
                            {missingFieldLabels(order.champs_manquants).map(
                              (field) => <li key={field}>{field}</li>,
                            )}
                          </ul>
                        )}
                      </div>
                    ) : (
                      <button
                        className="button secondary small"
                        disabled={Boolean(previewingInvoiceId || issuingOrderId)}
                        onClick={() => void previewInvoice(orderId)}
                        type="button"
                      >
                        {previewingInvoiceId === orderId
                          ? "Préparation de l’aperçu…"
                          : "Prévisualiser la facture"}
                      </button>
                    )}
                    {invoicePreviews[orderId] && (
                      <InvoicePreview
                        preview={invoicePreviews[orderId]}
                        busy={issuingOrderId === orderId}
                        onCancel={() =>
                          setInvoicePreviews((previous) => {
                            const next = { ...previous };
                            delete next[orderId];
                            return next;
                          })
                        }
                        onConfirm={() => void issueOrder(orderId)}
                      />
                    )}
                    {regularizationPreviews[orderId] && (
                      <RegularizationPreview
                        preview={regularizationPreviews[orderId]}
                        busy={
                          regularizingOrderId === orderId ||
                          Boolean(regularizingOrderId)
                        }
                        onCancel={() =>
                          setRegularizationPreviews((previous) => {
                            const next = { ...previous };
                            delete next[orderId];
                            return next;
                          })
                        }
                        onConfirm={() => void confirmRegularization(orderId)}
                      />
                    )}
                  </div>
                );
              })
            )}
          </div>
        </section>
      )}

      <section className="opt-card">
        <div className="opt-card-header">
          <div>
            <h2>Factures du comptoir</h2>
            <p className="opt-card-sub">
              Documents immuables; toute correction est enregistrée par un
              avoir.
            </p>
          </div>
        </div>
        <div className="opt-card-body">
          {records.length === 0 ? (
            <p className="muted">Aucune facture émise.</p>
          ) : (
            records.map((invoice) => {
              const id = String(invoice.id ?? "");
              const mode = String(invoice.mode ?? "TEST");
              const detail = asRecord(invoiceDetails[id]);
              const detailLines = asRecords(detail?.lignes);
              const creditNotes = asRecords(detail?.avoirs);
              const creditedQuantities = new Map<string, number>();
              for (const note of creditNotes) {
                for (const line of asRecords(note.lignes)) {
                  const sourceId = String(line.facture_ligne_id ?? "");
                  creditedQuantities.set(
                    sourceId,
                    (creditedQuantities.get(sourceId) ?? 0) +
                      Number(line.quantite ?? 0),
                  );
                }
              }
              return (
                <article className="opt-invoice-row" key={id}>
                  <div className="opt-invoice-summary">
                    <div>
                      <strong>{String(invoice.numero ?? "Facture")}</strong>
                      <span
                        className={`opt-status-pill ${mode === "TEST" ? "warning" : "success"}`}
                      >
                        {mode}
                      </span>
                      <p className="muted">
                        Commande #
                        {String(invoice.commande_id ?? "").slice(0, 8)} ·{" "}
                        {formatDate(invoice.emise_le)}
                      </p>
                    </div>
                    <div className="opt-invoice-total">
                      <strong>
                        {formatCurrency(
                          invoice.total_ttc,
                          String(invoice.devise ?? "TND"),
                        )}
                      </strong>
                      <span>
                        Reste à payer{" "}
                        {formatCurrency(
                          invoice.reste_a_payer,
                          String(invoice.devise ?? "TND"),
                        )}
                      </span>
                    </div>
                    <div className="opt-invoice-actions">
                      <button
                        className="button secondary small"
                        onClick={() =>
                          void download(
                            id,
                            onDownloadInvoice,
                            `${String(invoice.numero ?? "facture")}.pdf`,
                          )
                        }
                        type="button"
                      >
                        PDF
                      </button>
                      <button
                        className="button secondary small"
                        onClick={() =>
                          void printDocument(id, onDownloadInvoice)
                        }
                        type="button"
                      >
                        Imprimer
                      </button>
                      <button
                        className="button secondary small"
                        disabled={busy}
                        onClick={() => void toggleInvoice(id)}
                        type="button"
                      >
                        {expandedInvoice === id ? "Fermer" : "Détails / avoir"}
                      </button>
                    </div>
                  </div>
                  {expandedInvoice === id && detail && (
                    <div className="opt-invoice-detail">
                      <h3>Articles facturés</h3>
                      {detailLines.map((line) => (
                        <div className="opt-invoice-line" key={String(line.id)}>
                          <span>
                            {String(line.description)} · Qté{" "}
                            {String(line.quantite)} · TVA{" "}
                            {String(line.taux_tva)}%
                          </span>
                          <span>
                            Remise{" "}
                            {formatCurrency(
                              line.montant_remise,
                              String(invoice.devise ?? "TND"),
                            )}
                          </span>
                          <span>
                            HT{" "}
                            {formatCurrency(
                              line.total_ht,
                              String(invoice.devise ?? "TND"),
                            )}
                          </span>
                          <span>
                            TVA{" "}
                            {formatCurrency(
                              line.total_tva,
                              String(invoice.devise ?? "TND"),
                            )}
                          </span>
                          <strong>
                            TTC{" "}
                            {formatCurrency(
                              line.total_ttc,
                              String(invoice.devise ?? "TND"),
                            )}
                          </strong>
                        </div>
                      ))}
                      <div className="opt-invoice-detail-totals">
                        <span>
                          Total HT{" "}
                          <strong>
                            {formatCurrency(
                              detail.total_ht,
                              String(invoice.devise ?? "TND"),
                            )}
                          </strong>
                        </span>
                        <span>
                          TVA{" "}
                          <strong>
                            {formatCurrency(
                              detail.total_tva,
                              String(invoice.devise ?? "TND"),
                            )}
                          </strong>
                        </span>
                        <span>
                          Timbre{" "}
                          <strong>
                            {formatCurrency(
                              detail.total_timbre,
                              String(invoice.devise ?? "TND"),
                            )}
                          </strong>
                        </span>
                        <span>
                          Total TTC{" "}
                          <strong>
                            {formatCurrency(
                              detail.total_ttc,
                              String(invoice.devise ?? "TND"),
                            )}
                          </strong>
                        </span>
                      </div>
                      <h3>Avoirs émis</h3>
                      {creditNotes.length === 0 ? (
                        <p className="muted">Aucun avoir.</p>
                      ) : (
                        creditNotes.map((credit) => (
                          <div
                            className="opt-invoice-line"
                            key={String(credit.id)}
                          >
                            <span>
                              {String(credit.numero)} · {String(credit.motif)}
                            </span>
                            <strong>
                              {formatCurrency(
                                credit.total_ttc,
                                String(
                                  credit.devise ?? invoice.devise ?? "TND",
                                ),
                              )}
                            </strong>
                            <button
                              className="button secondary small"
                              onClick={() =>
                                void download(
                                  String(credit.id),
                                  onDownloadCreditNote,
                                  `${String(credit.numero)}.pdf`,
                                )
                              }
                              type="button"
                            >
                              PDF avoir
                            </button>
                            <button
                              className="button secondary small"
                              onClick={() =>
                                void printDocument(
                                  String(credit.id),
                                  onDownloadCreditNote,
                                )
                              }
                              type="button"
                            >
                              Imprimer l’avoir
                            </button>
                          </div>
                        ))
                      )}
                      {canCreateCreditNotes && (
                        <div className="opt-credit-note-form">
                          <h3>Émettre un avoir</h3>
                          <label className="field">
                            Type
                            <select
                              value={selectedCreditType}
                              onChange={(event) =>
                                setSelectedCreditType(
                                  event.target.value as "TOTAL" | "PARTIEL",
                                )
                              }
                            >
                              <option value="TOTAL">
                                Total du montant encore créditable
                              </option>
                              <option value="PARTIEL">
                                Partiel par article
                              </option>
                            </select>
                          </label>
                          {selectedCreditType === "PARTIEL" &&
                            detailLines.map((line) =>
                              (() => {
                                const lineId = String(line.id);
                                const available =
                                  Number(line.quantite) -
                                  (creditedQuantities.get(lineId) ?? 0);
                                return (
                                  <label className="field" key={lineId}>
                                    {String(line.description)} (encore
                                    créditable : {available})
                                    <input
                                      min={0}
                                      max={available}
                                      type="number"
                                      value={creditQuantities[lineId] ?? 0}
                                      onChange={(event) =>
                                        setCreditQuantities((current) => ({
                                          ...current,
                                          [lineId]: Math.max(
                                            0,
                                            Math.min(
                                              available,
                                              Number(event.target.value) || 0,
                                            ),
                                          ),
                                        }))
                                      }
                                    />
                                  </label>
                                );
                              })(),
                            )}
                          <label className="field">
                            Motif
                            <textarea
                              required
                              maxLength={500}
                              value={creditReason}
                              onChange={(event) =>
                                setCreditReason(event.target.value)
                              }
                            />
                          </label>
                          <button
                            className="button secondary"
                            disabled={
                              busy ||
                              !creditReason.trim() ||
                              (selectedCreditType === "PARTIEL" &&
                                !Object.values(creditQuantities).some(
                                  (quantity) => quantity > 0,
                                ))
                            }
                            onClick={() => void submitCreditNote(id)}
                            type="button"
                          >
                            Émettre l’avoir
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </article>
              );
            })
          )}
        </div>
      </section>
    </div>
  );
}

export function InvoicePreview({
  preview,
  busy,
  onCancel,
  onConfirm,
}: {
  preview: Record<string, unknown>;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const seller = asRecord(preview.boutique);
  const client = asRecord(preview.client);
  const lines = asRecords(preview.lignes);
  const rates = asRecords(preview.ventilation_tva);
  const payments = asRecords(preview.paiements);
  const mode = String(preview.mode ?? "TEST");
  return (
    <section
      className="opt-invoice-detail opt-invoice-preview"
      aria-label="Aperçu de la facture avant émission"
      role="dialog"
      aria-modal="true"
    >
      <div className="opt-invoice-preview-heading">
        <div>
          <h3>Aperçu de la facture · {mode}</h3>
          <p className="muted">
            Date prévue : {formatDate(preview.date_emission_prevue)} · Le numéro
            est attribué uniquement à la confirmation. Montants en TND, à 3 décimales.
          </p>
        </div>
        {mode === "TEST" && (
          <span className="opt-status-pill warning">TEST · simulation</span>
        )}
      </div>
      <div className="opt-invoice-preview-parties">
        <div>
          <strong>Boutique</strong>
          <span>{String(seller?.raison_sociale ?? "")}</span>
          <span>{String(seller?.adresse_fiscale ?? "")}</span>
          <span>Matricule fiscal : {String(seller?.identifiant_fiscal ?? "")}</span>
        </div>
        <div>
          <strong>Client</strong>
          <span>{String(client?.nom_complet ?? "")}</span>
          <span>{String(client?.adresse ?? "")}</span>
          {typeof client?.identifiant_fiscal === "string" &&
            client.identifiant_fiscal && (
            <span>Matricule fiscal : {String(client.identifiant_fiscal)}</span>
          )}
        </div>
      </div>
      <h4>Articles</h4>
      {lines.map((line, index) => (
        <div className="opt-invoice-line" key={`${String(line.description)}-${index}`}>
          <span>
            {String(line.description)} · Qté {String(line.quantite)} · PU TTC{" "}
            {formatCurrency(line.prix_unitaire_ttc, "TND")}
          </span>
          <span>Remise {formatCurrency(line.montant_remise, "TND")}</span>
          <span>HT {formatCurrency(line.total_ht, "TND")}</span>
          <span>
            TVA {String(line.taux_tva)}% · {formatCurrency(line.total_tva, "TND")}
          </span>
          <strong>TTC {formatCurrency(line.total_ttc, "TND")}</strong>
        </div>
      ))}
      <h4>TVA par taux</h4>
      {rates.map((rate) => (
        <div className="opt-invoice-line" key={String(rate.taux_tva)}>
          <strong>{String(rate.taux_tva)}%</strong>
          <span>HT {formatCurrency(rate.total_ht, "TND")}</span>
          <span>TVA {formatCurrency(rate.total_tva, "TND")}</span>
          <span>TTC {formatCurrency(rate.total_ttc, "TND")}</span>
        </div>
      ))}
      <div className="opt-invoice-detail-totals">
        <span>Remises <strong>{formatCurrency(preview.total_remise, "TND")}</strong></span>
        <span>Total HT <strong>{formatCurrency(preview.total_ht, "TND")}</strong></span>
        <span>Total TVA <strong>{formatCurrency(preview.total_tva, "TND")}</strong></span>
        <span>Timbre fiscal <strong>{formatCurrency(preview.total_timbre, "TND")}</strong></span>
        <span>Total TTC <strong>{formatCurrency(preview.total_ttc, "TND")}</strong></span>
        <span>Acomptes nets <strong>{formatCurrency(preview.montant_encaisse, "TND")}</strong></span>
        <span>Reste à payer <strong>{formatCurrency(preview.reste_a_payer, "TND")}</strong></span>
      </div>
      {payments.length > 0 && (
        <div className="opt-invoice-preview-payments">
          <strong>Paiements pris en compte</strong>
          {payments.map((payment, index) => (
            <span key={`${String(payment.paye_le)}-${index}`}>
              {formatDate(payment.paye_le)} · {String(payment.mode_encaissement ?? "Mode non renseigné")} ·{" "}
              {formatCurrency(payment.montant, "TND")}
            </span>
          ))}
        </div>
      )}
      <div className="opt-invoice-actions">
        <button
          className="button secondary small"
          disabled={busy}
          onClick={onCancel}
          type="button"
        >
          Annuler
        </button>
        <button
          className="button primary small"
          disabled={busy || typeof preview.preview_hash !== "string"}
          onClick={onConfirm}
          type="button"
        >
          {busy ? "Émission…" : `Confirmer et émettre ${mode}`}
        </button>
      </div>
    </section>
  );
}

function RegularizationPreview({
  preview,
  busy,
  onCancel,
  onConfirm,
}: {
  preview: Record<string, unknown>;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const rates = asRecords(preview.ventilation_tva);
  const currency = "TND";
  return (
    <section
      className="opt-invoice-detail opt-regularization-preview"
      aria-label="Aperçu de la régularisation fiscale"
    >
      <h3>Aperçu avant confirmation</h3>
      <p className="muted">
        {preview.timbre_absorbe_par_magasin === true
          ? "Le timbre configuré est absorbé par le magasin et inclus dans le total TTC convenu, sans supplément pour le client."
          : "La configuration indique qu’aucun timbre n’est applicable à cette commande."}
      </p>
      <div className="opt-invoice-detail-totals">
        <span>
          Total HT <strong>{formatCurrency(preview.total_ht, currency)}</strong>
        </span>
        {rates.map((rate) => (
          <span key={String(rate.taux_tva)}>
            TVA {String(rate.taux_tva)}%{" "}
            <strong>{formatCurrency(rate.total_tva, currency)}</strong>
          </span>
        ))}
        <span>
          Timbre fiscal{" "}
          <strong>{formatCurrency(preview.total_timbre, currency)}</strong>
        </span>
        <span>
          Total TTC convenu{" "}
          <strong>{formatCurrency(preview.total_ttc, currency)}</strong>
        </span>
        <span>
          Déjà encaissé{" "}
          <strong>{formatCurrency(preview.montant_encaisse, currency)}</strong>
        </span>
        <span>
          Reste à payer{" "}
          <strong>{formatCurrency(preview.reste_a_payer, currency)}</strong>
        </span>
      </div>
      <p className="muted">
        La confirmation met à jour la ventilation fiscale; le total TTC convenu
        et les paiements resteront inchangés.
      </p>
      <div className="opt-invoice-actions">
        <button
          className="button secondary small"
          disabled={busy}
          onClick={onCancel}
          type="button"
        >
          Annuler
        </button>
        <button
          className="button primary small"
          disabled={busy}
          onClick={onConfirm}
          type="button"
        >
          {busy ? "Régularisation…" : "Confirmer la régularisation"}
        </button>
      </div>
    </section>
  );
}

export function validateBillingProfile(form: BillingProfileForm) {
  const errors: Record<string, string> = {};
  const requiredFields: Array<[string, string, string]> = [
    ["raison_sociale", form.fields.raison_sociale, "La raison sociale est obligatoire."],
    ["adresse_fiscale", form.fields.adresse_fiscale, "L’adresse fiscale est obligatoire."],
    ["identifiant_fiscal", form.fields.identifiant_fiscal, "Le matricule fiscal de la boutique est obligatoire."],
  ];
  for (const [field, value, message] of requiredFields) {
    if (!value.trim()) errors[field] = message;
  }
  if (typeof form.returnStamp !== "boolean") {
    errors.timbre_a_rendre_avoir =
      "Choisissez si le timbre est rendu au prorata dans les avoirs.";
  }
  if (!isValidFiscalNumberFormat(form.fields.format_numero_facture)) {
    errors.format_numero_facture =
      "Le format doit contenir exactement un jeton {SEQ} (ex. FAC-{YEAR}-{SEQ:6}).";
  }
  if (!isValidFiscalNumberFormat(form.fields.format_numero_avoir)) {
    errors.format_numero_avoir =
      "Le format doit contenir exactement un jeton {SEQ} (ex. AV-{YEAR}-{SEQ:6}).";
  }
  if (!/^(0|[1-9]\d{0,8})([.,]\d{1,3})?$/.test(form.stamp.trim())) {
    errors.montant_timbre =
      "Saisissez un montant de timbre positif ou nul avec au plus 3 décimales.";
  }

  const categories = new Set(form.rates.map((rate) => rate.categorie));
  for (const category of VAT_CATEGORIES) {
    const matches = form.rates.filter((rate) => rate.categorie === category.value);
    if (!categories.has(category.value) || matches.length !== 1) {
      errors[`taux:${category.value}`] =
        "Un seul taux doit être configuré pour cette catégorie.";
      continue;
    }
    const rate = matches[0];
    const numericRate = Number(rate.taux.replace(",", "."));
    if (
      !/^(0|[1-9]\d{0,2})([.,]\d{1,3})?$/.test(rate.taux.trim()) ||
      !Number.isFinite(numericRate) ||
      numericRate > 100
    ) {
      errors[`taux:${category.value}`] =
        "Saisissez un taux entre 0 et 100, avec au plus 3 décimales.";
    }
    const effectiveDate = new Date(`${rate.effectif_le}T00:00:00.000Z`);
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(rate.effectif_le) ||
      Number.isNaN(effectiveDate.getTime()) ||
      effectiveDate.toISOString().slice(0, 10) !== rate.effectif_le
    ) {
      errors[`date:${category.value}`] =
        "La date d’effet du taux est obligatoire.";
    }
  }
  return errors;
}

function isValidFiscalNumberFormat(value: string) {
  const sequenceTokens = [...value.matchAll(/\{SEQ(?::(\d{1,2}))?\}/g)];
  const withoutKnownTokens = value
    .replace(/\{SEQ(?::\d{1,2})?\}/g, "")
    .replace(/\{YEAR\}/g, "");
  const width = Number(sequenceTokens[0]?.[1] ?? 1);
  return (
    sequenceTokens.length === 1 &&
    (value.match(/\{YEAR\}/g) ?? []).length <= 1 &&
    !/[{}]/.test(withoutKnownTokens) &&
    width >= 1 &&
    width <= 12 &&
    value.length <= 80
  );
}

function FieldError({ message }: { message?: string }) {
  return message ? (
    <small className="opt-invoice-field-error" role="alert">
      {message}
    </small>
  ) : null;
}

function missingFieldLabels(value: unknown) {
  if (!Array.isArray(value)) return [];
  const labels: Record<string, string> = {
    RAISON_SOCIALE: "Raison sociale de la boutique",
    ADRESSE_FISCALE: "Adresse fiscale de la boutique",
    IDENTIFIANT_FISCAL: "Matricule fiscal de la boutique",
    REGLE_TIMBRE: "Règle de timbre fiscal",
    ADRESSE_CLIENT: "Adresse du client",
  };
  return value
    .filter((field): field is string => typeof field === "string")
    .map((field) => {
      if (field.startsWith("TAUX_TVA_")) {
        const category = field.slice("TAUX_TVA_".length);
        const categoryLabel = VAT_CATEGORIES.find(
          (item) => item.value === category,
        )?.label;
        return `Taux de TVA actif : ${categoryLabel ?? category}`;
      }
      return labels[field] ?? field;
    });
}

function initialProfile(profile: Record<string, unknown> | null) {
  const existingRates = asRecords(profile?.taux_tva);
  const rates: VatRate[] = VAT_CATEGORIES.map(({ value }) => {
    const latest = existingRates
      .filter((rate) => rate.categorie === value)
      .sort((left, right) =>
        String(right.effectif_le ?? "").localeCompare(
          String(left.effectif_le ?? ""),
        ),
      )[0];
    return {
      categorie: value,
      taux: String(latest?.taux ?? ""),
      effectif_le: dateInput(latest?.effectif_le),
    };
  });
  return {
    fields: {
      raison_sociale: String(profile?.raison_sociale ?? ""),
      adresse_fiscale: String(profile?.adresse_fiscale ?? ""),
      identifiant_fiscal: String(profile?.identifiant_fiscal ?? ""),
      registre_commerce: String(profile?.registre_commerce ?? ""),
      telephone: String(profile?.telephone ?? ""),
      email: String(profile?.email ?? ""),
      format_numero_facture: String(
        profile?.format_numero_facture ?? "FAC-{YEAR}-{SEQ:6}",
      ),
      format_numero_avoir: String(
        profile?.format_numero_avoir ?? "AV-{YEAR}-{SEQ:6}",
      ),
    },
    stamp: String(profile?.montant_timbre ?? ""),
    returnStamp:
      profile?.timbre_a_rendre_avoir === true
        ? true
        : profile?.timbre_a_rendre_avoir === false
          ? false
          : null,
    rates,
  };
}

function recordsFrom(value: unknown): Array<Record<string, unknown>> {
  const record = asRecord(value);
  return Array.isArray(record?.data)
    ? record.data.filter(isRecord)
    : Array.isArray(value)
      ? value.filter(isRecord)
      : [];
}

function asRecords(value: unknown): Array<Record<string, unknown>> {
  return Array.isArray(value) ? value.filter(isRecord) : [];
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return isRecord(value) ? value : null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function dateInput(value: unknown) {
  const text = typeof value === "string" ? value : "";
  return /^\d{4}-\d{2}-\d{2}/.test(text)
    ? text.slice(0, 10)
    : new Date().toISOString().slice(0, 10);
}

function messageOf(reason: unknown) {
  return reason instanceof Error ? reason.message : "Une erreur est survenue.";
}
