"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { formatCurrency, formatDate, formatDateOnly } from "./formatters";
import { Notice } from "../ui/DataView";

type RecordValue = Record<string, unknown>;
type ClientFilters = { q: string; source: string };
type ImportReport = {
  created: number;
  duplicates: Array<{ ligne: number; client: RecordValue | null }>;
  invalides: Array<{ ligne: number; raison: string }>;
};
type PrescriptionEye = {
  cote: "DROIT" | "GAUCHE";
  sphere?: string;
  cylindre?: string;
  axe?: number;
  addition?: string;
  ecart_pupillaire?: string;
};

interface OpticianCustomersProps {
  customersData: unknown;
  storeId: string;
  resourceId?: string;
  filters: ClientFilters;
  onFilterChange: (filters: ClientFilters) => void;
  onCreateClient: (input: RecordValue) => Promise<unknown>;
  onUpdateClient: (clientId: string, input: RecordValue) => Promise<unknown>;
  onDeleteClient: (clientId: string) => Promise<unknown>;
  onImportClients: (file: File) => Promise<ImportReport>;
  onLoadPrescriptions: (clientId: string) => Promise<unknown>;
  onCreatePrescription: (clientId: string, input: RecordValue) => Promise<unknown>;
  onUpdatePrescription: (
    clientId: string,
    prescriptionId: string,
    input: RecordValue,
  ) => Promise<unknown>;
  onDeletePrescription: (
    clientId: string,
    prescriptionId: string,
  ) => Promise<unknown>;
  onLinkAccount: (clientId: string) => Promise<unknown>;
  onExportClient: (clientId: string) => Promise<Blob>;
}

export function OpticianCustomers(props: OpticianCustomersProps) {
  const router = useRouter();
  const [createOpen, setCreateOpen] = useState(false);
  const [createError, setCreateError] = useState("");
  const [createPending, setCreatePending] = useState(false);
  const [newClient, setNewClient] = useState({
    prenom: "",
    nom: "",
    telephone: "",
    email: "",
    consentement_donnees: false,
    consentement_communications: false,
    lier_compte_avec_consentement: false,
  });
  const [report, setReport] = useState<ImportReport | null>(null);
  const [tab, setTab] = useState("Résumé");
  const [prescriptions, setPrescriptions] = useState<RecordValue[]>([]);
  const [prescriptionLoading, setPrescriptionLoading] = useState(false);
  const [prescriptionError, setPrescriptionError] = useState("");
  const [prescriptionOpen, setPrescriptionOpen] = useState(false);
  const [prescriptionId, setPrescriptionId] = useState("");
  const [prescriptionPending, setPrescriptionPending] = useState(false);
  const [prescriptionForm, setPrescriptionForm] = useState({
    titre: "",
    prescrit_le: "",
    expire_le: "",
    notes: "",
    yeux: {
      DROIT: { sphere: "", cylindre: "", axe: "", addition: "", ecart_pupillaire: "" },
      GAUCHE: { sphere: "", cylindre: "", axe: "", addition: "", ecart_pupillaire: "" },
    },
  });
  const [internalNotes, setInternalNotes] = useState<string | null>(null);
  const [detailError, setDetailError] = useState("");
  const [linkNotice, setLinkNotice] = useState("");

  const data = isRecord(props.customersData) ? props.customersData : {};
  const customers = Array.isArray(data.data)
    ? (data.data as RecordValue[])
    : Array.isArray(props.customersData)
      ? (props.customersData as RecordValue[])
      : [];
  const clientId = props.resourceId ?? "";

  async function submitClient(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCreatePending(true);
    setCreateError("");
    try {
      await props.onCreateClient({
        ...newClient,
        telephone: newClient.telephone.trim(),
        email: newClient.email.trim() || undefined,
      });
      setCreateOpen(false);
      setNewClient({
        prenom: "",
        nom: "",
        telephone: "",
        email: "",
        consentement_donnees: false,
        consentement_communications: false,
        lier_compte_avec_consentement: false,
      });
    } catch (reason) {
      setCreateError(errorMessage(reason));
    } finally {
      setCreatePending(false);
    }
  }

  async function importFile(file?: File) {
    if (!file) return;
    setDetailError("");
    try {
      setReport(await props.onImportClients(file));
    } catch (reason) {
      setDetailError(errorMessage(reason));
    }
  }

  async function openPrescriptions() {
    setTab("Ordonnances");
    setPrescriptionLoading(true);
    setPrescriptionError("");
    try {
      const result = await props.onLoadPrescriptions(clientId);
      setPrescriptions(Array.isArray(result) ? (result as RecordValue[]) : []);
    } catch (reason) {
      setPrescriptionError(errorMessage(reason));
    } finally {
      setPrescriptionLoading(false);
    }
  }

  function startPrescriptionEdit(prescription: RecordValue) {
    const eyes = Array.isArray(prescription.yeux)
      ? (prescription.yeux as RecordValue[])
      : [];
    const eye = (side: "DROIT" | "GAUCHE") => {
      const current = eyes.find((item) => item.cote === side) ?? {};
      return {
        sphere: stringValue(current.sphere),
        cylindre: stringValue(current.cylindre),
        axe: current.axe === null || current.axe === undefined ? "" : String(current.axe),
        addition: stringValue(current.addition),
        ecart_pupillaire: stringValue(current.ecart_pupillaire),
      };
    };
    setPrescriptionId(stringValue(prescription.id));
    setPrescriptionForm({
      titre: stringValue(prescription.titre),
      prescrit_le: dateInputValue(prescription.prescrit_le),
      expire_le: dateInputValue(prescription.expire_le),
      notes: stringValue(prescription.notes),
      yeux: { DROIT: eye("DROIT"), GAUCHE: eye("GAUCHE") },
    });
    setPrescriptionOpen(true);
  }

  async function submitPrescription(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const yeux = (["DROIT", "GAUCHE"] as const)
      .map((cote) => {
        const values = prescriptionForm.yeux[cote];
        return {
          cote,
          ...(values.sphere.trim() ? { sphere: values.sphere.trim() } : {}),
          ...(values.cylindre.trim() ? { cylindre: values.cylindre.trim() } : {}),
          ...(values.axe.trim() ? { axe: Number(values.axe) } : {}),
          ...(values.addition.trim() ? { addition: values.addition.trim() } : {}),
          ...(values.ecart_pupillaire.trim()
            ? { ecart_pupillaire: values.ecart_pupillaire.trim() }
            : {}),
        };
      })
      .filter((eye) =>
        [eye.sphere, eye.cylindre, eye.axe, eye.addition, eye.ecart_pupillaire]
          .some((value) => value !== undefined),
      ) as PrescriptionEye[];
    if (yeux.length === 0) {
      setPrescriptionError("Renseignez au moins une mesure pour un œil.");
      return;
    }
    setPrescriptionPending(true);
    setPrescriptionError("");
    try {
      const input = {
        titre: prescriptionForm.titre.trim() || undefined,
        prescrit_le: prescriptionForm.prescrit_le || undefined,
        expire_le: prescriptionForm.expire_le || undefined,
        notes: prescriptionForm.notes.trim() || undefined,
        yeux,
      };
      if (prescriptionId) {
        await props.onUpdatePrescription(clientId, prescriptionId, input);
      } else {
        await props.onCreatePrescription(clientId, input);
      }
      setPrescriptionOpen(false);
      setPrescriptionId("");
      await openPrescriptions();
    } catch (reason) {
      setPrescriptionError(errorMessage(reason));
    } finally {
      setPrescriptionPending(false);
    }
  }

  async function exportClient() {
    try {
      const blob = await props.onExportClient(clientId);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `client-${clientId}.json`;
      link.click();
      URL.revokeObjectURL(url);
    } catch (reason) {
      setDetailError(errorMessage(reason));
    }
  }

  async function linkClientAccount() {
    if (!window.confirm("Le client a-t-il explicitement consenti à relier sa fiche à son compte plateforme ?")) return;
    setDetailError("");
    setLinkNotice("");
    try {
      const result = await props.onLinkAccount(clientId);
      setLinkNotice(
        isRecord(result) && result.compte_lie === true
          ? "Compte plateforme lié avec consentement."
          : "Aucun compte plateforme correspondant aux coordonnées de cette fiche.",
      );
    } catch (reason) {
      setDetailError(errorMessage(reason));
    }
  }

  if (clientId) {
    const orders = arrayOf(data.commandes);
    const appointments = arrayOf(data.rendez_vous);
    const payments = orders.flatMap((order) => arrayOf(order.paiements));
    const phone = stringValue(data.telephone);
    const hasCommunicationConsent = Boolean(data.consentement_communications_le);
    const name = `${stringValue(data.prenom)} ${stringValue(data.nom)}`.trim();
    const tabs = ["Résumé", "Commandes", "Ordonnances", "Rendez-vous", "Paiements", "Notes"];

    return (
      <div className="opt-customers-page">
        <div className="opt-card">
          <div className="opt-card-header">
            <div>
              <Link className="opt-back-link" href="/optician/customers">← Retour aux clients</Link>
              <h2>{name || "Fiche client"}</h2>
              <p className="opt-card-sub">
                {phone || "Téléphone non renseigné"} · {sourceLabel(data.source)}
              </p>
            </div>
            <div className="opt-detail-action-buttons">
              <Link
                className="button primary"
                href={`/optician/orders?create=1&clientId=${encodeURIComponent(clientId)}`}
              >
                Nouvelle commande
              </Link>
              <button className="button secondary" onClick={() => void exportClient()} type="button">
                Exporter les données
              </button>
              <button
                className="button danger"
                onClick={async () => {
                  if (!window.confirm("Supprimer cette fiche client ?")) return;
                  try {
                    await props.onDeleteClient(clientId);
                    router.push("/optician/customers");
                  } catch (reason) {
                    setDetailError(errorMessage(reason));
                  }
                }}
                type="button"
              >
                Supprimer
              </button>
            </div>
          </div>
          {detailError && <Notice kind="error">{detailError}</Notice>}
          {linkNotice && <Notice kind="success">{linkNotice}</Notice>}
          <div className="opt-status-tabs">
            {tabs.map((item) => (
              <button
                className={`opt-tab-pill ${tab === item ? "active" : ""}`}
                key={item}
                onClick={() => item === "Ordonnances" ? void openPrescriptions() : setTab(item)}
                type="button"
              >
                {item}
              </button>
            ))}
          </div>
        </div>

        {tab === "Résumé" && (
          <div className="opt-detail-two-col">
            <div className="opt-card">
              <div className="opt-card-header"><h3>Coordonnées</h3></div>
              <div className="opt-card-body">
                <p>{stringValue(data.email) || "E-mail non renseigné"}</p>
                <p>{phone || "Téléphone non renseigné"}</p>
                <p>{[data.adresse_ligne, data.adresse_ville].filter(Boolean).join(", ") || "Adresse non renseignée"}</p>
                <p>Date de naissance : {formatDateOnly(data.date_naissance)}</p>
                {phone && <a className="button secondary small" href={`tel:${encodeURIComponent(phone)}`}>Appeler</a>}
                        {phone && hasCommunicationConsent ? (
                  <a
                    className="button secondary small"
                            href={`https://wa.me/${whatsAppNumber(phone)}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    WhatsApp
                  </a>
                ) : (
                  <button className="button secondary small" disabled title="Consentement aux communications requis" type="button">
                    WhatsApp · consentement requis
                  </button>
                )}
              </div>
            </div>
            <div className="opt-card">
              <div className="opt-card-header"><h3>Activité dans cette boutique</h3></div>
              <div className="opt-card-body">
                <p>Commandes : <strong>{String(data.nb_commandes ?? 0)}</strong></p>
                <p>Total dépensé : <strong>{formatCurrency(data.total_depense, "TND")}</strong></p>
                <p>Solde dû : <strong>{formatCurrency(data.solde_du, "TND")}</strong></p>
                <p>Dernière visite : <strong>{formatDate(data.derniere_visite)}</strong></p>
              </div>
            </div>
            <div className="opt-card">
              <div className="opt-card-header"><h3>Consentements</h3></div>
              <div className="opt-card-body">
                <p>Données, y compris santé : {data.consentement_donnees_le ? formatDate(data.consentement_donnees_le) : "Non enregistré"}</p>
                <button
                  className="button secondary small"
                  onClick={() => void props.onUpdateClient(clientId, {
                    consentement_donnees: !data.consentement_donnees_le,
                  }).catch((reason) => setDetailError(errorMessage(reason)))}
                  type="button"
                >
                  {data.consentement_donnees_le ? "Retirer le consentement santé" : "Enregistrer le consentement santé"}
                </button>
                <p>Communications : {hasCommunicationConsent ? formatDate(data.consentement_communications_le) : "Non enregistré"}</p>
                <button
                  className="button secondary small"
                  onClick={() => void props.onUpdateClient(clientId, {
                    consentement_communications: !hasCommunicationConsent,
                  }).catch((reason) => setDetailError(errorMessage(reason)))}
                  type="button"
                >
                  {hasCommunicationConsent ? "Retirer le consentement communication" : "Enregistrer le consentement communication"}
                </button>
                <button
                  className="button secondary small"
                  onClick={() => void linkClientAccount()}
                  type="button"
                  disabled={Boolean(data.compte_lie)}
                >
                  Lier un compte avec consentement
                </button>
              </div>
            </div>
          </div>
        )}

        {tab === "Commandes" && (
          <div className="opt-card opt-card-body-tight">
            {orders.length ? orders.map((order) => (
              <Link className="opt-table-row" href={`/optician/orders/${order.id}`} key={String(order.id)}>
                <span>#{String(order.numero_commande)}</span>
                <span>{String(order.statut)}</span>
                <span>{formatDate(order.cree_le)}</span>
                <strong>{formatCurrency(order.total_general, String(order.devise || "TND"))}</strong>
              </Link>
            )) : <p className="muted opt-pad">Aucune commande enregistrée.</p>}
          </div>
        )}

        {tab === "Ordonnances" && (
          <div className="opt-card">
            <div className="opt-card-header">
              <h3>Ordonnances · données de santé</h3>
              <button
                className="button primary"
                disabled={!data.consentement_donnees_le}
                onClick={() => {
                  setPrescriptionId("");
                  setPrescriptionForm(emptyPrescriptionForm());
                  setPrescriptionError("");
                  setPrescriptionOpen(true);
                }}
                type="button"
              >
                Nouvelle ordonnance
              </button>
            </div>
            {!data.consentement_donnees_le && (
              <Notice kind="error">Le consentement au traitement des données de santé doit être enregistré avant la saisie.</Notice>
            )}
            {prescriptionError && <Notice kind="error">{prescriptionError}</Notice>}
            {prescriptionLoading ? <p className="muted opt-pad">Chargement des ordonnances…</p> : (
              <div className="opt-card-body-tight">
                {prescriptions.length ? prescriptions.map((prescription) => (
                  <div className="opt-table-row" key={String(prescription.id)}>
                    <span>{String(prescription.titre || "Ordonnance")}</span>
                    <span>{formatDateOnly(prescription.prescrit_le)}</span>
                    <span>Valide jusqu’au {formatDateOnly(prescription.expire_le)}</span>
                    <span>{arrayOf(prescription.yeux).map((eye) => `${eye.cote}: S ${eye.sphere ?? "—"} C ${eye.cylindre ?? "—"} A ${eye.axe ?? "—"}`).join(" · ")}</span>
                    <button className="button secondary small" onClick={() => startPrescriptionEdit(prescription)} type="button">Modifier</button>
                    <button
                      className="button danger small"
                      onClick={async () => {
                        if (!window.confirm("Supprimer définitivement cette ordonnance ?")) return;
                        try {
                          await props.onDeletePrescription(clientId, String(prescription.id));
                          await openPrescriptions();
                        } catch (reason) {
                          setPrescriptionError(errorMessage(reason));
                        }
                      }}
                      type="button"
                    >
                      Supprimer
                    </button>
                  </div>
                )) : <p className="muted opt-pad">Aucune ordonnance enregistrée.</p>}
              </div>
            )}
          </div>
        )}

        {tab === "Rendez-vous" && (
          <div className="opt-card opt-card-body-tight">
            {appointments.length ? appointments.map((appointment) => (
              <div className="opt-table-row" key={String(appointment.id)}>
                <span>{String(appointment.type_service)}</span>
                <span>{formatDate(appointment.commence_le)}</span>
                <span>{String(appointment.statut)}</span>
                <span>{String(appointment.note_interne || "")}</span>
              </div>
            )) : <p className="muted opt-pad">Aucun rendez-vous enregistré.</p>}
          </div>
        )}

        {tab === "Paiements" && (
          <div className="opt-card opt-card-body-tight">
            {payments.length ? payments.map((payment) => (
              <div className="opt-table-row" key={String(payment.id)}>
                <span>{String(payment.fournisseur)}</span>
                <span>{String(payment.statut)}</span>
                <span>{formatDate(payment.paye_le)}</span>
                <strong>{formatCurrency(payment.montant, String(payment.devise || "TND"))}</strong>
              </div>
            )) : <p className="muted opt-pad">Aucun paiement enregistré.</p>}
          </div>
        )}

        {tab === "Notes" && (
          <div className="opt-card opt-card-body">
            <label className="field">
              <span>Notes internes · jamais visibles par le client</span>
              <textarea rows={7} value={internalNotes ?? stringValue(data.notes)} onChange={(event) => setInternalNotes(event.target.value)} />
            </label>
            <button
              className="button primary"
              onClick={() => void props.onUpdateClient(clientId, { notes: internalNotes ?? stringValue(data.notes) }).catch((reason) => setDetailError(errorMessage(reason)))}
              type="button"
            >
              Enregistrer les notes
            </button>
          </div>
        )}

        {prescriptionOpen && (
          <div className="opt-modal-overlay" role="dialog" aria-modal="true" onClick={() => setPrescriptionOpen(false)}>
            <form className="opt-modal-card" onSubmit={(event) => void submitPrescription(event)} onClick={(event) => event.stopPropagation()}>
              <div className="opt-modal-header">
                <h3>{prescriptionId ? "Modifier l’ordonnance" : "Nouvelle ordonnance"}</h3>
                <button className="opt-modal-close" onClick={() => setPrescriptionOpen(false)} type="button">×</button>
              </div>
              <div className="opt-modal-body">
                {prescriptionError && <Notice kind="error">{prescriptionError}</Notice>}
                <label className="field"><span>Titre</span><input value={prescriptionForm.titre} onChange={(event) => setPrescriptionForm({ ...prescriptionForm, titre: event.target.value })} /></label>
                <div className="content-grid">
                  <label className="field"><span>Date de prescription</span><input type="date" value={prescriptionForm.prescrit_le} onChange={(event) => setPrescriptionForm({ ...prescriptionForm, prescrit_le: event.target.value })} /></label>
                  <label className="field"><span>Date de validité</span><input type="date" value={prescriptionForm.expire_le} onChange={(event) => setPrescriptionForm({ ...prescriptionForm, expire_le: event.target.value })} /></label>
                </div>
                {(["DROIT", "GAUCHE"] as const).map((side) => (
                  <fieldset className="permission-group" key={side}>
                    <legend>Œil {side === "DROIT" ? "droit (OD)" : "gauche (OG)"}</legend>
                    {(["sphere", "cylindre", "axe", "addition", "ecart_pupillaire"] as const).map((field) => (
                      <label className="field" key={field}>
                        <span>{field === "ecart_pupillaire" ? "Écart pupillaire" : field[0].toUpperCase() + field.slice(1)}</span>
                        <input
                          type="number"
                          step={field === "axe" ? "1" : "0.01"}
                          value={prescriptionForm.yeux[side][field]}
                          onChange={(event) => setPrescriptionForm({
                            ...prescriptionForm,
                            yeux: {
                              ...prescriptionForm.yeux,
                              [side]: { ...prescriptionForm.yeux[side], [field]: event.target.value },
                            },
                          })}
                        />
                      </label>
                    ))}
                  </fieldset>
                ))}
                <label className="field"><span>Notes internes</span><textarea rows={3} value={prescriptionForm.notes} onChange={(event) => setPrescriptionForm({ ...prescriptionForm, notes: event.target.value })} /></label>
              </div>
              <div className="opt-modal-footer">
                <button className="button secondary" onClick={() => setPrescriptionOpen(false)} type="button">Annuler</button>
                <button className="button primary" disabled={prescriptionPending} type="submit">{prescriptionPending ? "Enregistrement…" : "Enregistrer"}</button>
              </div>
            </form>
          </div>
        )}
      </div>
    );
  }

  const total = isRecord(data.meta) ? Number(data.meta.total ?? customers.length) : customers.length;
  return (
    <div className="opt-customers-page">
      {detailError && <Notice kind="error">{detailError}</Notice>}
      <div className="opt-card">
        <div className="opt-filter-bar">
          <input
            className="opt-search-input"
            value={props.filters.q}
            onChange={(event) => props.onFilterChange({ ...props.filters, q: event.target.value })}
            placeholder="Rechercher par nom, téléphone ou e-mail…"
          />
          <select
            value={props.filters.source}
            onChange={(event) => props.onFilterChange({ ...props.filters, source: event.target.value })}
          >
            <option value="">Toutes les sources</option>
            <option value="COMPTOIR">Comptoir</option>
            <option value="EN_LIGNE">En ligne</option>
            <option value="RENDEZ_VOUS">Rendez-vous</option>
            <option value="IMPORT">Import</option>
          </select>
          <button className="button primary" onClick={() => { setCreateError(""); setCreateOpen(true); }} type="button">
            Ajouter un client
          </button>
          <label className="button secondary">
            Importer CSV
            <input
              accept=".csv,text/csv"
              className="visually-hidden"
              onChange={(event) => void importFile(event.currentTarget.files?.[0])}
              type="file"
            />
          </label>
        </div>
      </div>

      {report && (
        <div className="opt-card opt-card-body">
          <strong>Rapport d’import : {report.created} client(s) créé(s), {report.duplicates.length} doublon(s), {report.invalides.length} ligne(s) invalide(s).</strong>
          {[...report.duplicates.map((item) => `Ligne ${item.ligne} : doublon`), ...report.invalides.map((item) => `Ligne ${item.ligne} : ${item.raison}`)].map((item) => <p key={item}>{item}</p>)}
        </div>
      )}

      <div className="opt-card">
        <div className="opt-card-header">
          <div>
            <h3>Clients de cette boutique ({total})</h3>
            <p className="opt-card-sub">Chaque fiche et son historique sont propres à ce magasin.</p>
          </div>
        </div>
        <div className="opt-card-body-tight">
          {customers.length ? (
            <div className="opt-table-list">
              <div className="opt-table-row opt-table-head">
                <strong>Nom</strong><strong>Téléphone</strong><strong>Source</strong><strong>Commandes</strong><strong>Total dépensé</strong><strong>Dernière visite</strong><strong>Solde dû</strong>
              </div>
              {customers.map((client) => (
                <Link className="opt-table-row" href={`/optician/customers/${client.id}`} key={String(client.id)}>
                  <strong>{`${stringValue(client.prenom)} ${stringValue(client.nom)}`.trim()}</strong>
                  <span>{stringValue(client.telephone) || "—"}</span>
                  <span className="opt-status-pill badge-gray">{sourceLabel(client.source)}</span>
                  <span>{String(client.nb_commandes ?? 0)}</span>
                  <span>{formatCurrency(client.total_depense, "TND")}</span>
                  <span>{formatDate(client.derniere_visite)}</span>
                  <span>{formatCurrency(client.solde_du, "TND")}</span>
                </Link>
              ))}
            </div>
          ) : (
            <div className="opt-empty-state">
              <h4>{props.filters.q || props.filters.source ? "Aucun client trouvé" : "Aucun client enregistré. Ajoutez votre premier client."}</h4>
            </div>
          )}
        </div>
      </div>

      {createOpen && (
        <div className="opt-modal-overlay" role="dialog" aria-modal="true" onClick={() => setCreateOpen(false)}>
          <form className="opt-modal-card" onSubmit={(event) => void submitClient(event)} onClick={(event) => event.stopPropagation()}>
            <div className="opt-modal-header">
              <div><h3>Ajouter un client</h3><p className="opt-modal-sub">Cette fiche reste privée à la boutique active.</p></div>
              <button className="opt-modal-close" onClick={() => setCreateOpen(false)} type="button">×</button>
            </div>
            <div className="opt-modal-body">
              {createError && <Notice kind="error">{createError}</Notice>}
              <div className="content-grid">
                <label className="field"><span>Prénom *</span><input required maxLength={100} value={newClient.prenom} onChange={(event) => setNewClient({ ...newClient, prenom: event.target.value })} /></label>
                <label className="field"><span>Nom *</span><input required maxLength={100} value={newClient.nom} onChange={(event) => setNewClient({ ...newClient, nom: event.target.value })} /></label>
              </div>
              <label className="field"><span>Téléphone *</span><input required maxLength={30} type="tel" value={newClient.telephone} onChange={(event) => setNewClient({ ...newClient, telephone: event.target.value })} /></label>
              <label className="field"><span>E-mail</span><input type="email" maxLength={255} value={newClient.email} onChange={(event) => setNewClient({ ...newClient, email: event.target.value })} /></label>
              <label className="field"><span><input type="checkbox" checked={newClient.consentement_donnees} onChange={(event) => setNewClient({ ...newClient, consentement_donnees: event.target.checked })} /> Consentement au traitement des données, y compris santé</span></label>
              <label className="field"><span><input type="checkbox" checked={newClient.consentement_communications} onChange={(event) => setNewClient({ ...newClient, consentement_communications: event.target.checked })} /> Consentement SMS/WhatsApp</span></label>
              <label className="field"><span><input type="checkbox" checked={newClient.lier_compte_avec_consentement} onChange={(event) => setNewClient({ ...newClient, lier_compte_avec_consentement: event.target.checked })} /> Le client consent explicitement à relier cette fiche à son compte plateforme</span></label>
            </div>
            <div className="opt-modal-footer">
              <button className="button secondary" onClick={() => setCreateOpen(false)} type="button">Annuler</button>
              <button className="button primary" disabled={createPending} type="submit">{createPending ? "Création…" : "Créer le client"}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

function isRecord(value: unknown): value is RecordValue {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function arrayOf(value: unknown): RecordValue[] {
  return Array.isArray(value) ? (value.filter(isRecord) as RecordValue[]) : [];
}

function stringValue(value: unknown): string {
  return value === null || value === undefined ? "" : String(value);
}

function sourceLabel(value: unknown): string {
  switch (value) {
    case "COMPTOIR": return "Comptoir";
    case "EN_LIGNE": return "En ligne";
    case "RENDEZ_VOUS": return "Rendez-vous";
    case "IMPORT": return "Import";
    default: return "Client";
  }
}

function dateInputValue(value: unknown): string {
  if (!value) return "";
  const date = new Date(String(value));
  return Number.isNaN(date.getTime()) ? "" : date.toISOString().slice(0, 10);
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "La requête a échoué.";
}

function whatsAppNumber(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  return digits.length === 8 ? `216${digits}` : digits;
}

function emptyPrescriptionForm() {
  return {
    titre: "",
    prescrit_le: "",
    expire_le: "",
    notes: "",
    yeux: {
      DROIT: { sphere: "", cylindre: "", axe: "", addition: "", ecart_pupillaire: "" },
      GAUCHE: { sphere: "", cylindre: "", axe: "", addition: "", ecart_pupillaire: "" },
    },
  };
}
