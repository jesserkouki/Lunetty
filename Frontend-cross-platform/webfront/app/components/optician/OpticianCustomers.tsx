"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import {
  CalendarDays,
  Check,
  ChevronDown,
  LoaderCircle,
  Mail,
  MapPin,
  Phone,
  ShieldCheck,
  UserRoundPlus,
  X,
} from "lucide-react";
import { formatCurrency, formatDate, formatDateOnly } from "./formatters";
import { Notice } from "../ui/DataView";
import { ApiError } from "../../../services/api";

type RecordValue = Record<string, unknown>;
type ClientFilters = { q: string; source: string };
export type NewClient = {
  prenom: string;
  nom: string;
  telephone: string;
  email: string;
  date_naissance: string;
  adresse_ligne: string;
  adresse_ville: string;
  identifiant_fiscal: string;
  numero_cnam: string;
  mutuelle: string;
  notes: string;
  consentement_donnees: boolean;
  consentement_communications: boolean;
  lier_compte_avec_consentement: boolean;
};
type ClientField = keyof NewClient;
export type ClientFormErrors = Partial<
  Record<"prenom" | "nom" | "telephone" | "email", string>
>;
type ClientDuplicate = RecordValue;

const EMPTY_NEW_CLIENT: NewClient = {
  prenom: "",
  nom: "",
  telephone: "",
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
  const [newClient, setNewClient] = useState<NewClient>(EMPTY_NEW_CLIENT);
  const [clientFieldErrors, setClientFieldErrors] = useState<ClientFormErrors>({});
  const [clientTouched, setClientTouched] = useState<Partial<Record<ClientField, boolean>>>({});
  const [clientSubmitAttempted, setClientSubmitAttempted] = useState(false);
  const [duplicateClient, setDuplicateClient] = useState<ClientDuplicate | null>(null);
  const [createdClientId, setCreatedClientId] = useState("");
  const [clientCreatedToast, setClientCreatedToast] = useState(false);
  const createDialogRef = useRef<HTMLFormElement>(null);
  const firstNameRef = useRef<HTMLInputElement>(null);
  const lastNameRef = useRef<HTMLInputElement>(null);
  const phoneRef = useRef<HTMLInputElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);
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
  const [billingDraft, setBillingDraft] = useState<{
    clientId: string;
    addressLine: string;
    city: string;
    fiscalId: string;
  } | null>(null);
  const [billingDetailsPending, setBillingDetailsPending] = useState(false);

  const data = isRecord(props.customersData) ? props.customersData : {};
  const customers = Array.isArray(data.data)
    ? (data.data as RecordValue[])
    : Array.isArray(props.customersData)
      ? (props.customersData as RecordValue[])
      : [];
  const clientId = props.resourceId ?? "";
  const liveClientErrors = validateNewClient(newClient);
  const clientFormValid = Object.keys(liveClientErrors).length === 0;
  const currentBillingDraft =
    billingDraft?.clientId === clientId
      ? billingDraft
      : {
          clientId,
          addressLine: stringValue(data.adresse_ligne),
          city: stringValue(data.adresse_ville),
          fiscalId: stringValue(data.identifiant_fiscal),
        };

  useEffect(() => {
    if (!createOpen) return;
    const previousFocus = document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;
    const frame = window.requestAnimationFrame(() => firstNameRef.current?.focus());
    return () => {
      window.cancelAnimationFrame(frame);
      previousFocus?.focus();
    };
  }, [createOpen]);

  function openCreateDialog() {
    setCreateError("");
    setClientFieldErrors({});
    setClientTouched({});
    setClientSubmitAttempted(false);
    setDuplicateClient(null);
    setNewClient(EMPTY_NEW_CLIENT);
    setCreateOpen(true);
  }

  function closeCreateDialog() {
    if (createPending) return;
    const hasInput = Object.entries(newClient).some(([field, value]) => {
      if (field.startsWith("consentement_") || field === "lier_compte_avec_consentement") {
        return value === true;
      }
      return typeof value === "string" && value.trim().length > 0;
    });
    if (
      hasInput &&
      !window.confirm("Les informations saisies seront perdues. Fermer sans enregistrer ?")
    ) {
      return;
    }
    setCreateOpen(false);
  }

  function updateNewClientField<K extends ClientField>(field: K, value: NewClient[K]) {
    const updated = { ...newClient, [field]: value };
    setNewClient(updated);
    if (clientSubmitAttempted || clientTouched[field]) {
      setClientFieldErrors(validateNewClient(updated));
    }
    if (field === "telephone" || field === "email") {
      setDuplicateClient(null);
      setCreateError("");
    }
  }

  function handleCreateDialogKeyDown(event: KeyboardEvent<HTMLFormElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      closeCreateDialog();
      return;
    }
    if (
      event.key === "Enter" &&
      event.target instanceof HTMLInputElement &&
      event.target.type !== "checkbox"
    ) {
      const errors = validateNewClient(newClient);
      if (Object.keys(errors).length > 0) {
        event.preventDefault();
        setClientSubmitAttempted(true);
        setClientFieldErrors(errors);
        const firstInvalid = (["prenom", "nom", "telephone", "email"] as const)
          .find((field) => errors[field]);
        if (firstInvalid === "prenom") firstNameRef.current?.focus();
        if (firstInvalid === "nom") lastNameRef.current?.focus();
        if (firstInvalid === "telephone") phoneRef.current?.focus();
        if (firstInvalid === "email") emailRef.current?.focus();
        return;
      }
    }
    if (event.key !== "Tab") return;
    const focusable = createDialogRef.current?.querySelectorAll<HTMLElement>(
      'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, a[href]',
    );
    if (!focusable?.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  async function submitClient(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setClientSubmitAttempted(true);
    const errors = validateNewClient(newClient);
    setClientFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      const firstInvalid = (["prenom", "nom", "telephone", "email"] as const)
        .find((field) => errors[field]);
      if (firstInvalid === "prenom") firstNameRef.current?.focus();
      if (firstInvalid === "nom") lastNameRef.current?.focus();
      if (firstInvalid === "telephone") phoneRef.current?.focus();
      if (firstInvalid === "email") emailRef.current?.focus();
      return;
    }
    setCreatePending(true);
    setCreateError("");
    setDuplicateClient(null);
    try {
      const result = await props.onCreateClient({
        ...newClient,
        telephone: `+216 ${formatPhoneDigits(newClient.telephone)}`,
        email: newClient.email.trim() || undefined,
        date_naissance: newClient.date_naissance || undefined,
        adresse_ligne: newClient.adresse_ligne.trim() || undefined,
        adresse_ville: newClient.adresse_ville.trim() || undefined,
        identifiant_fiscal: newClient.identifiant_fiscal.trim() || undefined,
        numero_cnam: newClient.numero_cnam.trim() || undefined,
        mutuelle: newClient.mutuelle.trim() || undefined,
        notes: newClient.notes.trim() || undefined,
      });
      const created = isRecord(result) ? result : {};
      const createdId =
        typeof created.id === "string"
          ? created.id
          : isRecord(created.client) && typeof created.client.id === "string"
            ? created.client.id
            : "";
      setCreatedClientId(createdId);
      setClientCreatedToast(true);
      window.setTimeout(() => setClientCreatedToast(false), 7000);
      setCreateOpen(false);
    } catch (reason) {
      const duplicate = duplicateFromError(reason);
      if (duplicate) {
        setDuplicateClient(duplicate);
        setCreateError("");
      } else {
        setCreateError(
          reason instanceof ApiError && reason.status < 500 && reason.status !== 0
            ? reason.message
            : "Impossible de créer le client pour le moment. Les informations saisies sont conservées.",
        );
      }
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
                <p>Matricule fiscal : {stringValue(data.identifiant_fiscal) || "Non renseigné (facultatif, selon confirmation comptable)"}</p>
                <p>Date de naissance : {formatDateOnly(data.date_naissance)}</p>
                <div className="opt-client-billing-details">
                  <label className="field">
                    Adresse de facturation
                    <input
                      value={currentBillingDraft.addressLine}
                      onChange={(event) =>
                        setBillingDraft({
                          ...currentBillingDraft,
                          addressLine: event.target.value,
                        })
                      }
                    />
                  </label>
                  <label className="field">
                    Ville
                    <input
                      value={currentBillingDraft.city}
                      onChange={(event) =>
                        setBillingDraft({
                          ...currentBillingDraft,
                          city: event.target.value,
                        })
                      }
                    />
                  </label>
                  <label className="field">
                    Matricule fiscal client (facultatif)
                    <input
                      value={currentBillingDraft.fiscalId}
                      onChange={(event) =>
                        setBillingDraft({
                          ...currentBillingDraft,
                          fiscalId: event.target.value,
                        })
                      }
                    />
                  </label>
                  <button
                    className="button secondary small"
                    disabled={billingDetailsPending}
                    onClick={async () => {
                      setBillingDetailsPending(true);
                      setDetailError("");
                      try {
                        await props.onUpdateClient(clientId, {
                          adresse_ligne: currentBillingDraft.addressLine,
                          adresse_ville: currentBillingDraft.city,
                          identifiant_fiscal: currentBillingDraft.fiscalId,
                        });
                        setLinkNotice("Informations de facturation enregistrées.");
                      } catch (reason) {
                        setDetailError(errorMessage(reason));
                      } finally {
                        setBillingDetailsPending(false);
                      }
                    }}
                    type="button"
                  >
                    {billingDetailsPending ? "Enregistrement…" : "Enregistrer les informations de facturation"}
                  </button>
                </div>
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
          <button
            className="button primary"
            onClick={openCreateDialog}
            type="button"
          >
            <UserRoundPlus aria-hidden="true" size={17} />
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

      {clientCreatedToast && (
        <div className="opt-client-created-toast" role="status" aria-live="polite">
          <span><Check aria-hidden="true" size={18} /> Client créé</span>
          {createdClientId && (
            <Link href={`/optician/orders?create=1&clientId=${encodeURIComponent(createdClientId)}`}>
              Créer une commande pour ce client
            </Link>
          )}
          <button
            aria-label="Fermer la notification"
            onClick={() => setClientCreatedToast(false)}
            type="button"
          >
            <X aria-hidden="true" size={17} />
          </button>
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
        <div
          className="opt-modal-overlay opt-client-create-overlay"
          onClick={closeCreateDialog}
        >
          <form
            aria-describedby="client-create-description"
            aria-labelledby="client-create-title"
            aria-modal="true"
            className="opt-modal-card opt-client-create-modal"
            noValidate
            onKeyDown={handleCreateDialogKeyDown}
            onSubmit={(event) => void submitClient(event)}
            ref={createDialogRef}
            role="dialog"
            onClick={(event) => event.stopPropagation()}
          >
            <header className="opt-client-create-header">
              <span className="opt-client-create-icon">
                <UserRoundPlus aria-hidden="true" size={21} />
              </span>
              <div className="opt-client-create-heading">
                <h2 id="client-create-title">Ajouter un client</h2>
                <p id="client-create-description">Cette fiche reste privée à la boutique active.</p>
              </div>
              <button
                aria-label="Fermer"
                className="opt-client-create-close"
                disabled={createPending}
                onClick={closeCreateDialog}
                type="button"
              >
                <X aria-hidden="true" size={20} />
              </button>
            </header>

            <div className="opt-client-create-body">
              {createError && (
                <div className="opt-client-create-server-error" role="alert">
                  {createError}
                </div>
              )}
              {duplicateClient && (
                <ClientDuplicateNotice
                  client={duplicateClient}
                  onEditPhone={() => {
                    setDuplicateClient(null);
                    setNewClient((current) => ({ ...current, telephone: "" }));
                    phoneRef.current?.focus();
                  }}
                  onOpen={(id) => {
                    setCreateOpen(false);
                    router.push(`/optician/customers/${id}`);
                  }}
                />
              )}

              <section className="opt-client-form-section" aria-labelledby="client-identity-title">
                <h3 id="client-identity-title">Identité</h3>
                <div className="opt-client-name-fields">
                  <label className="opt-client-field">
                    <span>Prénom <b aria-hidden="true">*</b></span>
                    <input
                      aria-describedby={clientFieldErrors.prenom && (clientTouched.prenom || clientSubmitAttempted) ? "client-prenom-error" : undefined}
                      aria-invalid={Boolean(clientFieldErrors.prenom && (clientTouched.prenom || clientSubmitAttempted))}
                      aria-required="true"
                      autoComplete="given-name"
                      className={clientFieldErrors.prenom && (clientTouched.prenom || clientSubmitAttempted) ? "has-error" : ""}
                      maxLength={100}
                      onBlur={() => {
                        setClientTouched((current) => ({ ...current, prenom: true }));
                        setClientFieldErrors(validateNewClient(newClient));
                      }}
                      onChange={(event) => updateNewClientField("prenom", event.target.value)}
                      ref={firstNameRef}
                      value={newClient.prenom}
                    />
                    <ClientFieldError
                      id="client-prenom-error"
                      message={clientTouched.prenom || clientSubmitAttempted ? clientFieldErrors.prenom : undefined}
                    />
                  </label>
                  <label className="opt-client-field">
                    <span>Nom <b aria-hidden="true">*</b></span>
                    <input
                      aria-describedby={clientFieldErrors.nom && (clientTouched.nom || clientSubmitAttempted) ? "client-nom-error" : undefined}
                      aria-invalid={Boolean(clientFieldErrors.nom && (clientTouched.nom || clientSubmitAttempted))}
                      aria-required="true"
                      autoComplete="family-name"
                      className={clientFieldErrors.nom && (clientTouched.nom || clientSubmitAttempted) ? "has-error" : ""}
                      maxLength={100}
                      onBlur={() => {
                        setClientTouched((current) => ({ ...current, nom: true }));
                        setClientFieldErrors(validateNewClient(newClient));
                      }}
                      onChange={(event) => updateNewClientField("nom", event.target.value)}
                      ref={lastNameRef}
                      value={newClient.nom}
                    />
                    <ClientFieldError
                      id="client-nom-error"
                      message={clientTouched.nom || clientSubmitAttempted ? clientFieldErrors.nom : undefined}
                    />
                  </label>
                </div>
              </section>

              <section className="opt-client-form-section" aria-labelledby="client-contact-title">
                <h3 id="client-contact-title">Contact</h3>
                <label className="opt-client-field">
                  <span>Téléphone <b aria-hidden="true">*</b></span>
                  <span className={`opt-client-input-with-icon opt-client-phone-wrap${clientFieldErrors.telephone && (clientTouched.telephone || clientSubmitAttempted) ? " has-error" : ""}`}>
                    <Phone aria-hidden="true" className="opt-client-input-icon" size={18} />
                    <span aria-hidden="true" className="opt-client-country-code">+216</span>
                    <input
                      aria-describedby={`client-phone-help${clientFieldErrors.telephone && (clientTouched.telephone || clientSubmitAttempted) ? " client-telephone-error" : ""}`}
                      aria-invalid={Boolean(clientFieldErrors.telephone && (clientTouched.telephone || clientSubmitAttempted))}
                      aria-required="true"
                      autoComplete="tel-national"
                      inputMode="numeric"
                      maxLength={11}
                      onBlur={() => {
                        setClientTouched((current) => ({ ...current, telephone: true }));
                        setClientFieldErrors(validateNewClient(newClient));
                      }}
                      onChange={(event) => updateNewClientField("telephone", phoneDigits(event.target.value))}
                      placeholder="XX XXX XXX"
                      ref={phoneRef}
                      type="tel"
                      value={formatPhoneDigits(newClient.telephone)}
                    />
                  </span>
                  <small className="opt-client-field-help" id="client-phone-help">
                    Sert à retrouver le client et à l&apos;identifier de façon unique.
                  </small>
                  <ClientFieldError
                    id="client-telephone-error"
                    message={clientTouched.telephone || clientSubmitAttempted ? clientFieldErrors.telephone : undefined}
                  />
                </label>
                <label className="opt-client-field">
                  <span>E-mail</span>
                  <span className={`opt-client-input-with-icon${clientFieldErrors.email && (clientTouched.email || clientSubmitAttempted) ? " has-error" : ""}`}>
                    <Mail aria-hidden="true" className="opt-client-input-icon" size={18} />
                    <input
                      aria-describedby={clientFieldErrors.email && (clientTouched.email || clientSubmitAttempted) ? "client-email-error" : undefined}
                      aria-invalid={Boolean(clientFieldErrors.email && (clientTouched.email || clientSubmitAttempted))}
                      autoComplete="email"
                      className={clientFieldErrors.email && (clientTouched.email || clientSubmitAttempted) ? "has-error" : ""}
                      maxLength={255}
                      onBlur={() => {
                        setClientTouched((current) => ({ ...current, email: true }));
                        setClientFieldErrors(validateNewClient(newClient));
                      }}
                      onChange={(event) => updateNewClientField("email", event.target.value)}
                      ref={emailRef}
                      type="email"
                      value={newClient.email}
                    />
                  </span>
                  <ClientFieldError
                    id="client-email-error"
                    message={clientTouched.email || clientSubmitAttempted ? clientFieldErrors.email : undefined}
                  />
                </label>
              </section>

              <details className="opt-client-extra-details">
                <summary>
                  <span>Informations complémentaires (facultatif)</span>
                  <ChevronDown aria-hidden="true" size={18} />
                </summary>
                <div className="opt-client-extra-fields">
                  <label className="opt-client-field">
                    <span>Date de naissance</span>
                    <span className="opt-client-input-with-icon">
                      <CalendarDays aria-hidden="true" className="opt-client-input-icon" size={18} />
                      <input
                        autoComplete="bday"
                        max={new Date().toISOString().slice(0, 10)}
                        onChange={(event) => updateNewClientField("date_naissance", event.target.value)}
                        type="date"
                        value={newClient.date_naissance}
                      />
                    </span>
                  </label>
                  <label className="opt-client-field">
                    <span>Adresse</span>
                    <span className="opt-client-input-with-icon">
                      <MapPin aria-hidden="true" className="opt-client-input-icon" size={18} />
                      <input
                        autoComplete="street-address"
                        maxLength={255}
                        onChange={(event) => updateNewClientField("adresse_ligne", event.target.value)}
                        value={newClient.adresse_ligne}
                      />
                    </span>
                  </label>
                  <label className="opt-client-field">
                    <span>Ville</span>
                    <span className="opt-client-input-with-icon">
                      <MapPin aria-hidden="true" className="opt-client-input-icon" size={18} />
                      <input
                        autoComplete="address-level2"
                        maxLength={100}
                        onChange={(event) => updateNewClientField("adresse_ville", event.target.value)}
                        value={newClient.adresse_ville}
                      />
                    </span>
                  </label>
                  <label className="opt-client-field">
                    <span>Matricule fiscal client (facultatif)</span>
                    <input
                      maxLength={100}
                      onChange={(event) => updateNewClientField("identifiant_fiscal", event.target.value)}
                      value={newClient.identifiant_fiscal}
                    />
                  </label>
                  <div className="opt-client-name-fields">
                    <label className="opt-client-field">
                      <span>CNAM</span>
                      <input
                        maxLength={80}
                        onChange={(event) => updateNewClientField("numero_cnam", event.target.value)}
                        value={newClient.numero_cnam}
                      />
                    </label>
                    <label className="opt-client-field">
                      <span>Mutuelle</span>
                      <input
                        maxLength={120}
                        onChange={(event) => updateNewClientField("mutuelle", event.target.value)}
                        value={newClient.mutuelle}
                      />
                    </label>
                  </div>
                  <label className="opt-client-field">
                    <span>Notes internes</span>
                    <textarea
                      maxLength={10000}
                      onChange={(event) => updateNewClientField("notes", event.target.value)}
                      rows={3}
                      value={newClient.notes}
                    />
                  </label>
                </div>
              </details>

              <section className="opt-client-consent-card" aria-labelledby="client-consent-title">
                <h3 id="client-consent-title">
                  <ShieldCheck aria-hidden="true" size={19} />
                  Consentements
                </h3>
                <ClientConsentOption
                  checked={newClient.consentement_donnees}
                  description="Facultatif à la création. Nécessaire avant d'enregistrer une ordonnance."
                  id="client-consent-health"
                  label="Traitement des données personnelles et de santé"
                  onChange={(checked) => updateNewClientField("consentement_donnees", checked)}
                />
                <ClientConsentOption
                  checked={newClient.consentement_communications}
                  description="Facultatif. À cocher uniquement avec l'accord du client."
                  id="client-consent-messages"
                  label="Autorise les rappels par SMS / WhatsApp"
                  onChange={(checked) => updateNewClientField("consentement_communications", checked)}
                />
              </section>
            </div>

            <footer className="opt-client-create-footer">
              <button
                className="button secondary"
                disabled={createPending}
                onClick={closeCreateDialog}
                type="button"
              >
                Annuler
              </button>
              <ClientCreateSubmitButton
                disabled={!clientFormValid}
                pending={createPending}
              />
            </footer>
          </form>
        </div>
      )}
    </div>
  );
}

function isRecord(value: unknown): value is RecordValue {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function ClientFieldError({
  id,
  message,
}: {
  id: string;
  message?: string;
}) {
  return message ? (
    <small className="opt-client-field-error" id={id} role="alert">
      {message}
    </small>
  ) : null;
}

export function ClientDuplicateNotice({
  client,
  onOpen,
  onEditPhone,
}: {
  client: ClientDuplicate;
  onOpen: (id: string) => void;
  onEditPhone: () => void;
}) {
  const name =
    `${stringValue(client.prenom)} ${stringValue(client.nom)}`.trim() ||
    "Client existant";
  return (
    <div className="opt-client-duplicate" role="alert">
      <strong>Un client avec ce numéro existe déjà : {name}</strong>
      <div className="opt-client-duplicate-actions">
        {typeof client.id === "string" && (
          <button
            className="button secondary small"
            onClick={() => onOpen(client.id as string)}
            type="button"
          >
            Ouvrir la fiche
          </button>
        )}
        <button className="button secondary small" onClick={onEditPhone} type="button">
          Modifier le numéro
        </button>
      </div>
    </div>
  );
}

export function ClientConsentOption({
  checked,
  description,
  id,
  label,
  onChange,
}: {
  checked: boolean;
  description: string;
  id: string;
  label: string;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="opt-client-consent-option" htmlFor={id}>
      <input
        checked={checked}
        id={id}
        onChange={(event) => onChange(event.target.checked)}
        type="checkbox"
      />
      <span>
        <strong>{label}</strong>
        <small>{description}</small>
      </span>
    </label>
  );
}

export function ClientCreateSubmitButton({
  disabled,
  pending,
}: {
  disabled: boolean;
  pending: boolean;
}) {
  return (
    <button
      className="button primary"
      disabled={disabled || pending}
      type="submit"
    >
      {pending ? (
        <>
          <LoaderCircle aria-hidden="true" className="opt-client-spinner" size={17} />
          Création...
        </>
      ) : (
        "Créer le client"
      )}
    </button>
  );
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

function phoneDigits(value: string): string {
  let digits = value.replace(/\D/g, "");
  if (digits.startsWith("216") && digits.length > 8) digits = digits.slice(3);
  return digits.slice(0, 8);
}

function formatPhoneDigits(value: string): string {
  const digits = phoneDigits(value);
  if (digits.length <= 2) return digits;
  if (digits.length <= 5) return `${digits.slice(0, 2)} ${digits.slice(2)}`;
  return `${digits.slice(0, 2)} ${digits.slice(2, 5)} ${digits.slice(5)}`;
}

export function validateNewClient(client: NewClient): ClientFormErrors {
  const errors: ClientFormErrors = {};
  if (!client.prenom.trim()) errors.prenom = "Le prénom est obligatoire";
  if (!client.nom.trim()) errors.nom = "Le nom est obligatoire";
  if (phoneDigits(client.telephone).length !== 8) {
    errors.telephone = "Numéro de téléphone invalide (8 chiffres)";
  }
  const email = client.email.trim();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    errors.email = "E-mail invalide";
  }
  return errors;
}

export function duplicateFromError(error: unknown): ClientDuplicate | null {
  if (!(error instanceof ApiError) || error.status !== 409 || !isRecord(error.details)) {
    return null;
  }
  const client = error.details.client;
  return isRecord(client) ? client : null;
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
