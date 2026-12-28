"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { inventoryService } from "../../../services/inventory.service";
import { purchasingService } from "../../../services/purchasing.service";
import { storesService } from "../../../services/stores.service";
import type { JsonRecord } from "../../../services/api";
import { Notice, Panel } from "../ui/DataView";
import {
  isValidPositiveTndPrice,
  isValidTndPrice,
  normalizeTndPrice,
} from "./tnd-price";

interface OpticianPurchasingProps {
  storeId: string;
  canCreateStock: boolean;
  canViewCustomerOrders: boolean;
  canViewPrescriptionData: boolean;
}

interface LensEyeDraft {
  sphere: string;
  cylindre: string;
  axe: string;
  addition: string;
}

export interface LensTechnicalEyeDraft {
  conception_verre: string;
  traitement_verre: string;
  materiau: string;
  indice_refraction: string;
}

export interface DraftLine {
  stock_id: string;
  quantite_commandee: string;
  quantite_reservee_initiale: string;
  prix_achat_unitaire: string;
  prix_achat_initial: string;
  article_commande_id: string;
  options_identiques: boolean;
  source_options_techniques_verre: JsonRecord | null;
  oeil_droit: LensEyeDraft;
  oeil_gauche: LensEyeDraft;
  technique_oeil_droit: LensTechnicalEyeDraft;
  technique_oeil_gauche: LensTechnicalEyeDraft;
}

export type NewStockType =
  | "VERRE_VUE"
  | "VERRE_SOLEIL"
  | "MONTURE"
  | "LENTILLE";

export interface NewStockDraft {
  type_article: NewStockType;
  emplacement_id: string;
  marque_reference: string;
  prix_vente: string;
  conception_verre: string;
  traitement_verre: string;
  puissance_droite: string;
  puissance_gauche: string;
  age_monture: string;
  public_cible: string;
  taille_monture: string;
}

const EMPTY_EYE: LensEyeDraft = {
  sphere: "",
  cylindre: "",
  axe: "",
  addition: "",
};

const EMPTY_TECHNICAL_EYE: LensTechnicalEyeDraft = {
  conception_verre: "",
  traitement_verre: "",
  materiau: "",
  indice_refraction: "",
};

const EMPTY_LINE: DraftLine = {
  stock_id: "",
  quantite_commandee: "1",
  quantite_reservee_initiale: "0",
  prix_achat_unitaire: "",
  prix_achat_initial: "",
  article_commande_id: "",
  options_identiques: true,
  source_options_techniques_verre: null,
  oeil_droit: { ...EMPTY_EYE },
  oeil_gauche: { ...EMPTY_EYE },
  technique_oeil_droit: { ...EMPTY_TECHNICAL_EYE },
  technique_oeil_gauche: { ...EMPTY_TECHNICAL_EYE },
};

const EMPTY_NEW_STOCK: NewStockDraft = {
  type_article: "VERRE_VUE",
  emplacement_id: "",
  marque_reference: "",
  prix_vente: "",
  conception_verre: "SIMPLE",
  traitement_verre: "BLEU",
  puissance_droite: "0",
  puissance_gauche: "0",
  age_monture: "ADULTE",
  public_cible: "MIXTE",
  taille_monture: "Unique",
};

export function buildNewStockInput(
  draft: NewStockDraft,
  creationRequestId = crypto.randomUUID(),
): JsonRecord {
  const isLens =
    draft.type_article === "VERRE_VUE" ||
    draft.type_article === "VERRE_SOLEIL";
  return {
    creationRequestId,
    emplacement_id: draft.emplacement_id,
    type_article: draft.type_article,
    marque_reference: draft.marque_reference.trim(),
    quantite_disponible: 0,
    seuil_reapprovisionnement: 0,
    prix_vente: normalizeTndPrice(draft.prix_vente),
    ...(isLens
      ? {
          conception_verre: draft.conception_verre,
          traitement_verre: draft.traitement_verre,
          puissance_droite: Number(draft.puissance_droite),
          puissance_gauche: Number(draft.puissance_gauche),
        }
      : {}),
    ...(draft.type_article === "MONTURE"
      ? {
          age_monture: draft.age_monture,
          public_cible: draft.public_cible,
          taille_monture: draft.taille_monture.trim(),
        }
      : {}),
  };
}

export function applyCreatedStockToDraftLine(
  line: DraftLine,
  stock: JsonRecord,
): DraftLine {
  const defaults = {
    ...EMPTY_TECHNICAL_EYE,
    conception_verre: text(stock.conception_verre),
    traitement_verre: text(stock.traitement_verre),
  };
  const keepOrDefault = (eye: LensTechnicalEyeDraft) => ({
    ...eye,
    conception_verre: eye.conception_verre || defaults.conception_verre,
    traitement_verre: eye.traitement_verre || defaults.traitement_verre,
  });
  return {
    ...line,
    stock_id: text(stock.id),
    quantite_reservee_initiale: "0",
    article_commande_id: "",
    source_options_techniques_verre: null,
    technique_oeil_droit: keepOrDefault(line.technique_oeil_droit),
    technique_oeil_gauche: keepOrDefault(line.technique_oeil_gauche),
  };
}

function technicalEyeFromSnapshot(
  snapshot: JsonRecord | null,
  side: "DROIT" | "GAUCHE",
): LensTechnicalEyeDraft {
  const eye = records(snapshot?.yeux).find(
    (entry) => text(entry.cote) === side,
  );
  return {
    conception_verre: text(eye?.conception_verre),
    traitement_verre: text(eye?.traitement_verre),
    materiau: text(eye?.materiau),
    indice_refraction: text(eye?.indice_refraction),
  };
}

export function serializeTechnicalOptions(
  right: LensTechnicalEyeDraft,
  left: LensTechnicalEyeDraft,
): JsonRecord {
  const eyes = [
    { cote: "DROIT", ...right },
    { cote: "GAUCHE", ...left },
  ].map((eye) => ({
    cote: eye.cote,
    ...(eye.conception_verre ? { conception_verre: eye.conception_verre } : {}),
    ...(eye.traitement_verre ? { traitement_verre: eye.traitement_verre } : {}),
    ...(eye.materiau.trim() ? { materiau: eye.materiau.trim() } : {}),
    ...(eye.indice_refraction
      ? { indice_refraction: Number(eye.indice_refraction) }
      : {}),
  }));
  return { yeux: eyes };
}

export function technicalOptionsDiffer(
  first: LensTechnicalEyeDraft,
  second: LensTechnicalEyeDraft,
): boolean {
  return (
    first.conception_verre !== second.conception_verre ||
    first.traitement_verre !== second.traitement_verre ||
    first.materiau.trim() !== second.materiau.trim() ||
    first.indice_refraction !== second.indice_refraction
  );
}

export function purchaseLineChangeWarnings(input: {
  label: string;
  sourceOptions: JsonRecord | null;
  right: LensTechnicalEyeDraft;
  left: LensTechnicalEyeDraft;
  originalPrice: string;
  currentPrice: string;
}): string[] {
  const warnings: string[] = [];
  if (input.sourceOptions) {
    const sourceRight = technicalEyeFromSnapshot(input.sourceOptions, "DROIT");
    const sourceLeft = technicalEyeFromSnapshot(input.sourceOptions, "GAUCHE");
    if (
      technicalOptionsDiffer(sourceRight, input.right) ||
      technicalOptionsDiffer(sourceLeft, input.left)
    ) {
      warnings.push(
        `${input.label} : les options techniques diffèrent de la commande client.`,
      );
    }
  }
  const originalPrice = normalizeTndPrice(input.originalPrice);
  const currentPrice = normalizeTndPrice(input.currentPrice);
  if (originalPrice && currentPrice !== originalPrice) {
    warnings.push(
      `${input.label} : le prix d’achat passe de ${originalPrice} à ${currentPrice} TND.`,
    );
  }
  return warnings;
}

function technicalOptionsSnapshot(line: DraftLine): JsonRecord | null {
  return serializeTechnicalOptions(
    line.technique_oeil_droit,
    line.technique_oeil_gauche,
  );
}

export function OpticianPurchasing({
  storeId,
  canCreateStock,
  canViewCustomerOrders,
  canViewPrescriptionData,
}: OpticianPurchasingProps) {
  const [suppliers, setSuppliers] = useState<JsonRecord[]>([]);
  const [stockOptions, setStockOptions] = useState<JsonRecord[]>([]);
  const [pendingCustomerLines, setPendingCustomerLines] = useState<JsonRecord[]>([]);
  const [orders, setOrders] = useState<JsonRecord[]>([]);
  const [supplierName, setSupplierName] = useState("");
  const [supplierPhone, setSupplierPhone] = useState("");
  const [supplierEmail, setSupplierEmail] = useState("");
  const [supplierAddress, setSupplierAddress] = useState("");
  const [supplierNotes, setSupplierNotes] = useState("");
  const [selectedSupplierId, setSelectedSupplierId] = useState("");
  const [editingOrderId, setEditingOrderId] = useState("");
  const [draftLines, setDraftLines] = useState<DraftLine[]>([{ ...EMPTY_LINE }]);
  const [expectedDate, setExpectedDate] = useState("");
  const [purchaseNote, setPurchaseNote] = useState("");
  const [receiveQuantities, setReceiveQuantities] = useState<
    Record<string, Record<string, string>>
  >({});
  const [newStockOpen, setNewStockOpen] = useState(false);
  const [newStockLineIndex, setNewStockLineIndex] = useState<number | null>(
    null,
  );
  const [newStockLocations, setNewStockLocations] = useState<JsonRecord[]>([]);
  const [newStockDraft, setNewStockDraft] =
    useState<NewStockDraft>(EMPTY_NEW_STOCK);
  const [newStockLoading, setNewStockLoading] = useState(false);
  const [newStockSaving, setNewStockSaving] = useState(false);
  const [newStockError, setNewStockError] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function openNewStockForm(lineIndex: number) {
    if (!canCreateStock) return;
    setNewStockLoading(true);
    setNewStockError("");
    setNewStockLocations([]);
    setNewStockLineIndex(lineIndex);
    setNewStockOpen(true);
    try {
      const locations = (await storesService.locations(storeId)).filter(
        (location) => location.est_actif !== false,
      );
      if (locations.length === 0) {
        throw new Error(
          "Créez d’abord un emplacement de stock actif pour cette boutique.",
        );
      }
      setNewStockLocations(locations);
      setNewStockDraft({
        ...EMPTY_NEW_STOCK,
        emplacement_id: text(locations[0].id),
      });
      setNewStockOpen(true);
    } catch (reason) {
      setNewStockError(errorMessage(reason));
      setNewStockOpen(true);
    } finally {
      setNewStockLoading(false);
    }
  }

  async function createNewStock() {
    const isLens =
      newStockDraft.type_article === "VERRE_VUE" ||
      newStockDraft.type_article === "VERRE_SOLEIL";
    const powersValid = [
      newStockDraft.puissance_droite,
      newStockDraft.puissance_gauche,
    ].every((value) => {
        const number = Number(value);
        return (
          value.trim() !== "" &&
          Number.isFinite(number) &&
          /^-?\d+(?:\.\d{1,2})?$/.test(value)
        );
      });
    if (
      !newStockDraft.emplacement_id ||
      !newStockDraft.marque_reference.trim() ||
      !isValidPositiveTndPrice(newStockDraft.prix_vente) ||
      (isLens && !powersValid) ||
      (newStockDraft.type_article === "MONTURE" &&
        !newStockDraft.taille_monture.trim())
    ) {
      setNewStockError(
        "Renseignez les champs obligatoires avec des valeurs valides. Le prix de vente doit être supérieur à 0.",
      );
      return;
    }
    if (newStockLineIndex === null) {
      setNewStockError("Sélectionnez d’abord la ligne à compléter.");
      return;
    }

    setNewStockSaving(true);
    setNewStockError("");
    try {
      const stock = await inventoryService.create(
        storeId,
        buildNewStockInput(newStockDraft),
      );
      if (!text(stock.id)) {
        throw new Error("La fiche article créée n’a pas été retournée.");
      }
      setStockOptions((current) => [
        stock,
        ...current.filter((item) => text(item.id) !== text(stock.id)),
      ]);
      setDraftLines((current) =>
        current.map((line, index) =>
          index === newStockLineIndex
            ? applyCreatedStockToDraftLine(line, stock)
            : line,
        ),
      );
      setNewStockOpen(false);
      setNewStockLineIndex(null);
      setNotice("Fiche créée à quantité 0 et ajoutée à la commande.");
    } catch (reason) {
      setNewStockError(errorMessage(reason));
    } finally {
      setNewStockSaving(false);
    }
  }

  const reload = useCallback(async () => {
    const [supplierResult, stockResult, orderResult, customerLineResult] =
      await Promise.all([
        purchasingService.suppliers(storeId),
        purchasingService.stockOptions(storeId),
        purchasingService.purchaseOrders(storeId),
        canViewCustomerOrders
          ? purchasingService.pendingCustomerOrderLines(storeId)
          : Promise.resolve([]),
      ]);
    setSuppliers(supplierResult);
    setStockOptions(stockResult);
    setOrders(Array.isArray(orderResult.data) ? orderResult.data : []);
    setPendingCustomerLines(customerLineResult);
  }, [canViewCustomerOrders, storeId]);

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (!active) return;
      setLoading(true);
      setError("");
      return reload()
        .catch((reason: unknown) => {
          if (active) setError(errorMessage(reason));
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    });
    return () => {
      active = false;
    };
  }, [reload]);

  async function submitSupplier(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const supplier = await purchasingService.createSupplier(storeId, {
        nom: supplierName.trim(),
        ...(supplierPhone.trim() ? { telephone: supplierPhone.trim() } : {}),
        ...(supplierEmail.trim() ? { email: supplierEmail.trim() } : {}),
        ...(supplierAddress.trim() ? { adresse: supplierAddress.trim() } : {}),
        ...(supplierNotes.trim() ? { notes: supplierNotes.trim() } : {}),
      });
      setSupplierName("");
      setSupplierPhone("");
      setSupplierEmail("");
      setSupplierAddress("");
      setSupplierNotes("");
      setSelectedSupplierId(text(supplier.id));
      setNotice("Fournisseur ajouté.");
      await reload();
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setSaving(false);
    }
  }

  async function submitPurchaseOrder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedSupplierId) {
      setError("Choisissez un fournisseur actif.");
      return;
    }
    if (
      draftLines.some(
        (line) => !isValidTndPrice(line.prix_achat_unitaire),
      )
    ) {
      setError(
        "Saisissez un prix d’achat positif ou nul, avec au plus trois décimales (exemple : 26,500).",
      );
      return;
    }
    if (
      draftLines.some(
        (line) =>
          !line.stock_id ||
          !Number.isInteger(Number(line.quantite_commandee)) ||
          Number(line.quantite_commandee) < 1,
      )
    ) {
      setError("Vérifiez les articles, quantités et prix d’achat de chaque ligne.");
      return;
    }
    const exceedsCustomerRemainder = draftLines.some((line) => {
      if (!line.article_commande_id) return false;
      const customerLine = pendingCustomerLines.find(
        (candidate) =>
          text(candidate.id) === line.article_commande_id,
      );
      if (!customerLine) return true;
      const available = Number(
        customerLine.quantite_a_commander ??
          customerLine.quantite_a_approvisionner ??
          0,
      );
      const currentReservation =
        editingOrderId &&
        text(customerLine.id) === line.article_commande_id
          ? Number(line.quantite_reservee_initiale)
          : 0;
      return Number(line.quantite_commandee) > available + currentReservation;
    });
    if (exceedsCustomerRemainder) {
      setError(
        "La quantité dépasse le reliquat encore disponible pour une ligne client.",
      );
      return;
    }
    const changeWarnings = draftLines.flatMap((line, index) => {
      const label = stockLabel(
        stockOptions.find((stock) => text(stock.id) === line.stock_id) ?? {},
      );
      return purchaseLineChangeWarnings({
        label: `Ligne ${index + 1} (${label})`,
        sourceOptions: line.source_options_techniques_verre,
        right: line.technique_oeil_droit,
        left: line.technique_oeil_gauche,
        originalPrice: line.prix_achat_initial,
        currentPrice: line.prix_achat_unitaire,
      });
    });
    if (
      changeWarnings.length > 0 &&
      !window.confirm(
        `${changeWarnings.join("\n")}\n\nConfirmer ces changements ?`,
      )
    ) {
      return;
    }
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const input = {
        fournisseur_id: selectedSupplierId,
        date_prevue: expectedDate || undefined,
        note: purchaseNote.trim() || undefined,
        articles: draftLines.map((line) => {
          const frozenCounterSnapshot = pendingCustomerLines.some(
            (customerLine) =>
              text(customerLine.id) === line.article_commande_id &&
              customerLine.has_frozen_lens_snapshot === true,
          );
          const caracteristiques_verre = frozenCounterSnapshot
            ? undefined
            : lensSnapshot(line);
          const isLens = stockOptions.find(
            (stock) => text(stock.id) === line.stock_id,
          )?.type_article === "VERRE_VUE";
          const options_techniques_verre = isLens
            ? technicalOptionsSnapshot(line)
            : null;
          return {
            stock_id: line.stock_id,
            quantite_commandee: Number(line.quantite_commandee),
            prix_achat_unitaire: normalizeTndPrice(line.prix_achat_unitaire),
            ...(caracteristiques_verre ? { caracteristiques_verre } : {}),
            ...(options_techniques_verre ? { options_techniques_verre } : {}),
            ...(line.article_commande_id
              ? { article_commande_id: line.article_commande_id }
              : {}),
          };
        }),
      };
      if (editingOrderId) {
        await purchasingService.updatePurchaseOrder(
          storeId,
          editingOrderId,
          input,
        );
      } else {
        await purchasingService.createPurchaseOrder(storeId, input);
      }
      setDraftLines([{ ...EMPTY_LINE }]);
      setExpectedDate("");
      setPurchaseNote("");
      setEditingOrderId("");
      setNotice(
        editingOrderId
          ? "Brouillon de commande fournisseur mis à jour."
          : "Commande fournisseur créée en brouillon.",
      );
      await reload();
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setSaving(false);
    }
  }

  async function updateSupplierStatus(supplier: JsonRecord) {
    const supplierId = text(supplier.id);
    if (!supplierId) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      await purchasingService.updateSupplier(storeId, supplierId, {
        est_actif: supplier.est_actif !== true,
      });
      setNotice(
        supplier.est_actif === true
          ? "Fournisseur désactivé."
          : "Fournisseur réactivé.",
      );
      await reload();
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setSaving(false);
    }
  }

  async function sendOrder(orderId: string) {
    setSaving(true);
    setError("");
    setNotice("");
    try {
      await purchasingService.sendPurchaseOrder(storeId, orderId);
      setNotice("Commande marquée comme envoyée. Aucun e-mail n’est transmis automatiquement.");
      await reload();
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setSaving(false);
    }
  }

  async function cancelOrder(orderId: string) {
    if (!window.confirm("Annuler cette commande fournisseur ?")) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      await purchasingService.cancelPurchaseOrder(storeId, orderId);
      setNotice("Commande fournisseur annulée. Les quantités déjà reçues restent en stock.");
      await reload();
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setSaving(false);
    }
  }

  function editDraft(order: JsonRecord) {
    setEditingOrderId(text(order.id));
    setSelectedSupplierId(text(order.fournisseur_id) || text(asRecord(order.fournisseur).id));
    setExpectedDate(order.date_prevue ? String(order.date_prevue).slice(0, 10) : "");
    setPurchaseNote(text(order.note));
    setDraftLines(
      records(order.lignes).map((line) => {
        const lensSnapshotData = asRecord(line.caracteristiques_verre);
        const technicalSnapshotData =
          hasRecords(line.options_techniques_verre) ??
          legacyTechnicalOptions(lensSnapshotData);
        const right = technicalEyeFromSnapshot(technicalSnapshotData, "DROIT");
        const left = technicalEyeFromSnapshot(technicalSnapshotData, "GAUCHE");
        const linkedCustomerLine = pendingCustomerLines.find(
          (customerLine) =>
            text(customerLine.id) === text(line.article_commande_id),
        );
        return {
          ...EMPTY_LINE,
          stock_id: text(line.stock_id),
          quantite_commandee: text(line.quantite_commandee),
          quantite_reservee_initiale: text(line.quantite_commandee),
          prix_achat_unitaire: text(line.prix_achat_unitaire),
          prix_achat_initial: text(line.prix_achat_unitaire),
          article_commande_id: text(line.article_commande_id),
          source_options_techniques_verre:
            technicalSnapshotData ??
            hasRecords(linkedCustomerLine?.options_techniques_verre),
          options_identiques: !technicalOptionsDiffer(right, left),
          technique_oeil_droit: right,
          technique_oeil_gauche: left,
          ...draftLensFields(lensSnapshotData),
        };
      }),
    );
    document.getElementById("purchase-order-form")?.scrollIntoView({
      behavior: "smooth",
      block: "start",
    });
  }

  async function receiveOrder(order: JsonRecord) {
    const orderId = text(order.id);
    const lines = records(order.lignes);
    const quantities = receiveQuantities[orderId] ?? {};
    const articles = lines.flatMap((line) => {
      const quantity = Number(quantities[text(line.id)] ?? remaining(line));
      return Number.isInteger(quantity) && quantity > 0
        ? [{ ligne_id: text(line.id), quantite: quantity }]
        : [];
    });
    if (articles.length === 0) {
      setError("Saisissez au moins une quantité à réceptionner.");
      return;
    }
    setSaving(true);
    setError("");
    setNotice("");
    try {
      await purchasingService.receivePurchaseOrder(storeId, orderId, {
        cle_idempotence: crypto.randomUUID(),
        articles,
      });
      setReceiveQuantities((current) => {
        const next = { ...current };
        delete next[orderId];
        return next;
      });
      setNotice("Réception enregistrée et stock mis à jour.");
      await reload();
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setSaving(false);
    }
  }

  function updateDraftLine(index: number, patch: Partial<DraftLine>) {
    setDraftLines((current) =>
      current.map((line, lineIndex) =>
        lineIndex === index ? { ...line, ...patch } : line,
      ),
    );
  }

  function updateTechnicalOption(
    index: number,
    side: "technique_oeil_droit" | "technique_oeil_gauche",
    field: keyof LensTechnicalEyeDraft,
    value: string,
  ) {
    setDraftLines((current) =>
      current.map((line, lineIndex) => {
        if (lineIndex !== index) return line;
        const updatedEye = { ...line[side], [field]: value };
        if (!line.options_identiques) return { ...line, [side]: updatedEye };
        const otherSide =
          side === "technique_oeil_droit"
            ? "technique_oeil_gauche"
            : "technique_oeil_droit";
        return { ...line, [side]: updatedEye, [otherSide]: { ...updatedEye } };
      }),
    );
  }

  return (
    <div className="opt-col-stack">
      {error && <Notice kind="error">{error}</Notice>}
      {notice && <Notice kind="success">{notice}</Notice>}

      <Panel
        title="Fournisseurs"
        description="Les fournisseurs et leurs commandes restent propres à cette boutique."
      >
        <form className="opt-col-stack" onSubmit={(event) => void submitSupplier(event)}>
          <div className="form-grid">
            <label className="field">
              Nom du fournisseur
              <input
                maxLength={160}
                onChange={(event) => setSupplierName(event.target.value)}
                required
                value={supplierName}
              />
            </label>
            <label className="field">
              Téléphone
              <input
                onChange={(event) => setSupplierPhone(event.target.value)}
                value={supplierPhone}
              />
            </label>
            <label className="field">
              E-mail
              <input
                onChange={(event) => setSupplierEmail(event.target.value)}
                type="email"
                value={supplierEmail}
              />
            </label>
            <label className="field">
              Adresse
              <input
                onChange={(event) => setSupplierAddress(event.target.value)}
                value={supplierAddress}
              />
            </label>
            <label className="field">
              Notes
              <input
                maxLength={4000}
                onChange={(event) => setSupplierNotes(event.target.value)}
                value={supplierNotes}
              />
            </label>
          </div>
          <button className="button primary" disabled={saving} type="submit">
            Ajouter le fournisseur
          </button>
        </form>
        {suppliers.length > 0 && (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Fournisseur</th>
                  <th>Contact</th>
                  <th>État</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {suppliers.map((supplier) => (
                  <tr key={text(supplier.id)}>
                    <td>{text(supplier.nom)}</td>
                    <td>
                      {[text(supplier.telephone), text(supplier.email), text(supplier.adresse)]
                        .filter(Boolean)
                        .join(" · ") || "—"}
                    </td>
                    <td>{supplier.est_actif === true ? "Actif" : "Inactif"}</td>
                    <td>
                      <button
                        className="button secondary small"
                        disabled={saving}
                        onClick={() => void updateSupplierStatus(supplier)}
                        type="button"
                      >
                        {supplier.est_actif === true ? "Désactiver" : "Réactiver"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <Panel
        title="Nouvelle commande fournisseur"
        description="La quantité commandée n’entre en stock qu’au moment de la réception."
      >
        <form
          className="opt-col-stack"
          id="purchase-order-form"
          onSubmit={(event) => void submitPurchaseOrder(event)}
        >
          {editingOrderId && (
            <Notice kind="info">
              Modification du brouillon {editingOrderId.slice(0, 8)}.{" "}
              <button
                className="button secondary small"
                onClick={() => {
                  setEditingOrderId("");
                  setDraftLines([{ ...EMPTY_LINE }]);
                  setExpectedDate("");
                  setPurchaseNote("");
                }}
                type="button"
              >
                Quitter la modification
              </button>
            </Notice>
          )}
          <div className="form-grid">
            <label className="field">
              Fournisseur
              <select
                onChange={(event) => setSelectedSupplierId(event.target.value)}
                required
                value={selectedSupplierId}
              >
                <option value="">Choisir un fournisseur actif</option>
                {suppliers
                  .filter(
                    (supplier) =>
                      supplier.est_actif === true ||
                      text(supplier.id) === selectedSupplierId,
                  )
                  .map((supplier) => (
                    <option
                      disabled={supplier.est_actif !== true}
                      key={text(supplier.id)}
                      value={text(supplier.id)}
                    >
                      {text(supplier.nom)}
                      {supplier.est_actif !== true ? " (inactif)" : ""}
                    </option>
                  ))}
              </select>
            </label>
            <label className="field">
              Date prévue (facultative)
              <input
                onChange={(event) => setExpectedDate(event.target.value)}
                type="date"
                value={expectedDate}
              />
            </label>
            <label className="field">
              Note (facultative)
              <input
                maxLength={4000}
                onChange={(event) => setPurchaseNote(event.target.value)}
                value={purchaseNote}
              />
            </label>
          </div>
          {draftLines.map((line, index) => (
            <div className="form-grid" key={`purchase-line-${index}`}>
              <div className="field">
                <label htmlFor={`purchase-stock-${index}`}>
                  Article à commander
                </label>
                <select
                  id={`purchase-stock-${index}`}
                  onChange={(event) => {
                    const stockId = event.target.value;
                    const stock = stockOptions.find(
                      (option) => text(option.id) === stockId,
                    );
                    const defaults: LensTechnicalEyeDraft = {
                      ...EMPTY_TECHNICAL_EYE,
                      conception_verre: text(stock?.conception_verre),
                      traitement_verre: text(stock?.traitement_verre),
                    };
                    updateDraftLine(index, {
                      stock_id: stockId,
                      quantite_reservee_initiale: "0",
                      article_commande_id: "",
                      source_options_techniques_verre: null,
                      technique_oeil_droit: defaults,
                      technique_oeil_gauche: { ...defaults },
                      options_identiques: true,
                    });
                  }}
                  required
                  value={line.stock_id}
                >
                  <option value="">Choisir un article</option>
                  {stockOptions.map((stock) => {
                    const availableQuantity = Math.max(
                      0,
                      Number(stock.quantite_disponible ?? 0) -
                        Number(stock.quantite_reservee ?? 0),
                    );
                    return (
                      <option key={text(stock.id)} value={text(stock.id)}>
                        {stockLabel(stock)} · {availableQuantity}{" "}
                        {unitLabel(stock.unite_stock)} disponible(s)
                      </option>
                    );
                  })}
                </select>
                {canCreateStock && (
                  <button
                    className="button secondary small"
                    disabled={newStockLoading || newStockSaving}
                    onClick={() => void openNewStockForm(index)}
                    type="button"
                  >
                    + Nouvel article
                  </button>
                )}
              </div>
              <label className="field">
                Quantité à commander
                {line.article_commande_id && (
                  <small>
                    Maximum :{" "}
                    {(() => {
                      const customerLine = pendingCustomerLines.find(
                        (candidate) =>
                          text(candidate.id) === line.article_commande_id,
                      );
                      const available = Number(
                        customerLine?.quantite_a_commander ??
                          customerLine?.quantite_a_approvisionner ??
                          0,
                      );
                      const currentReservation =
                        editingOrderId && customerLine
                          ? Number(line.quantite_reservee_initiale)
                          : 0;
                      return available + currentReservation;
                    })()}
                  </small>
                )}
                <input
                  min={1}
                  max={(() => {
                    if (!line.article_commande_id) return undefined;
                    const customerLine = pendingCustomerLines.find(
                      (candidate) =>
                        text(candidate.id) === line.article_commande_id,
                    );
                    const available = Number(
                      customerLine?.quantite_a_commander ??
                        customerLine?.quantite_a_approvisionner ??
                        0,
                    );
                    return available +
                      (editingOrderId && customerLine
                        ? Number(line.quantite_reservee_initiale)
                        : 0);
                  })()}
                  onChange={(event) =>
                    updateDraftLine(index, {
                      quantite_commandee: event.target.value,
                    })
                  }
                  required
                  type="number"
                  value={line.quantite_commandee}
                />
              </label>
              <label className="field">
                Prix d’achat par unité (TND)
                <input
                  aria-describedby={`purchase-price-help-${index}`}
                  aria-invalid={
                    Boolean(line.prix_achat_unitaire) &&
                    !isValidTndPrice(line.prix_achat_unitaire)
                  }
                  inputMode="decimal"
                  onChange={(event) => {
                    event.currentTarget.setCustomValidity("");
                    updateDraftLine(index, {
                      prix_achat_unitaire: event.target.value,
                    });
                  }}
                  onInput={(event) =>
                    event.currentTarget.setCustomValidity("")
                  }
                  onInvalid={(event) =>
                    event.currentTarget.setCustomValidity(
                      "Saisissez un prix positif ou nul, avec au plus trois décimales (exemple : 26,500).",
                    )
                  }
                  pattern="(0|[1-9][0-9]{0,8})([.,][0-9]{1,3})?"
                  placeholder="26,500"
                  required
                  value={line.prix_achat_unitaire}
                />
                <small id={`purchase-price-help-${index}`}>
                  En TND, de 0 à 3 décimales, avec un point ou une virgule
                  (exemple : 26,500).
                </small>
                {Boolean(line.prix_achat_unitaire) &&
                  !isValidTndPrice(line.prix_achat_unitaire) && (
                    <small className="error-message" role="alert">
                      Prix invalide : utilisez un montant positif ou nul avec
                      au plus trois décimales (exemple : 26,500).
                    </small>
                  )}
              </label>
              {canViewCustomerOrders && (
                <label className="field">
                  Lier à une commande client (facultatif)
                  <select
                    onChange={(event) => {
                      const customerLine = pendingCustomerLines.find(
                        (candidate) =>
                          text(candidate.id) === event.target.value,
                      );
                      const sourceOptions = hasRecords(
                        customerLine?.options_techniques_verre,
                      );
                      const remainingQuantity = Number(
                        customerLine?.quantite_a_commander ??
                          customerLine?.quantite_a_approvisionner ??
                          0,
                      );
                      const currentReservation =
                        editingOrderId &&
                        text(customerLine?.id) === line.article_commande_id
                          ? Number(line.quantite_reservee_initiale)
                          : 0;
                      const keepsCurrentReservation =
                        Boolean(editingOrderId) &&
                        text(customerLine?.id) === line.article_commande_id;
                      const right = sourceOptions
                        ? technicalEyeFromSnapshot(sourceOptions, "DROIT")
                        : line.technique_oeil_droit;
                      const left = sourceOptions
                        ? technicalEyeFromSnapshot(sourceOptions, "GAUCHE")
                        : line.technique_oeil_gauche;
                      updateDraftLine(index, {
                        article_commande_id: event.target.value,
                        quantite_reservee_initiale: keepsCurrentReservation
                          ? line.quantite_reservee_initiale
                          : "0",
                        source_options_techniques_verre: sourceOptions,
                        ...(customerLine &&
                        !(
                          editingOrderId &&
                          text(customerLine.id) === text(line.article_commande_id)
                        ) &&
                        remainingQuantity > 0
                          ? {
                              quantite_commandee: String(remainingQuantity),
                            }
                          : {}),
                        ...(customerLine &&
                        editingOrderId &&
                        text(customerLine.id) === text(line.article_commande_id) &&
                        remainingQuantity + currentReservation > 0
                          ? {
                              quantite_commandee: String(
                                remainingQuantity + currentReservation,
                              ),
                            }
                          : {}),
                        ...(sourceOptions
                          ? {
                              technique_oeil_droit: right,
                              technique_oeil_gauche: left,
                              options_identiques:
                                !technicalOptionsDiffer(right, left),
                            }
                          : {}),
                      });
                    }}
                    value={line.article_commande_id}
                  >
                    <option value="">Aucun lien</option>
                    {pendingCustomerLines
                      .filter(
                        (customerLine) =>
                          text(customerLine.stock_id) === line.stock_id,
                      )
                      .map((customerLine) => (
                        <option
                          key={text(customerLine.id)}
                          value={text(customerLine.id)}
                          disabled={
                            Number(
                              customerLine.quantite_a_commander ??
                                customerLine.quantite_a_approvisionner ??
                                0,
                            ) === 0 &&
                            text(customerLine.id) !== line.article_commande_id
                          }
                        >
                          {text(asRecord(customerLine.order).numero_commande)} ·{" "}
                          {text(customerLine.instantane_nom_produit)} · reste{" "}
                          {text(
                            customerLine.quantite_a_commander ??
                              customerLine.quantite_a_approvisionner,
                          )}
                        </option>
                      ))}
                  </select>
                </label>
              )}
              {stockOptions.find((stock) => text(stock.id) === line.stock_id)
                ?.type_article === "VERRE_VUE" && (
                <div className="form-grid">
                  <p className="muted">
                    Options techniques, modifiables jusqu’à l’envoi au fournisseur.
                  </p>
                  <label className="field">
                    <span>Options OD et OG</span>
                    <select
                      onChange={(event) => {
                        const identical = event.target.value === "same";
                        updateDraftLine(index, {
                          options_identiques: identical,
                          ...(identical
                            ? {
                                technique_oeil_gauche: {
                                  ...line.technique_oeil_droit,
                                },
                              }
                            : {}),
                        });
                      }}
                      value={line.options_identiques ? "same" : "different"}
                    >
                      <option value="same">Identiques par défaut</option>
                      <option value="different">Différentes</option>
                    </select>
                  </label>
                  {(line.options_identiques
                    ? ([
                        ["technique_oeil_droit", "OD et OG"],
                      ] as const)
                    : ([
                        ["technique_oeil_droit", "Œil droit (OD)"],
                        ["technique_oeil_gauche", "Œil gauche (OG)"],
                      ] as const)
                  ).map(([eyeKey, eyeLabel]) => (
                    <div className="opt-col-stack" key={eyeKey}>
                      <strong>{eyeLabel}</strong>
                      <label className="field">
                        Conception
                        <select
                          onChange={(event) =>
                            updateTechnicalOption(
                              index,
                              eyeKey,
                              "conception_verre",
                              event.target.value,
                            )
                          }
                          value={line[eyeKey].conception_verre}
                        >
                          <option value="">Non précisée</option>
                          <option value="SIMPLE">Simple</option>
                          <option value="PROGRESSIF">Progressive</option>
                        </select>
                      </label>
                      <label className="field">
                        Traitement
                        <select
                          onChange={(event) =>
                            updateTechnicalOption(
                              index,
                              eyeKey,
                              "traitement_verre",
                              event.target.value,
                            )
                          }
                          value={line[eyeKey].traitement_verre}
                        >
                          <option value="">Non précisé</option>
                          <option value="BLEU">Filtre lumière bleue</option>
                          <option value="PHOTO">Photochromique</option>
                          <option value="PHOTO_HYBRIDE">Photochromique hybride</option>
                        </select>
                      </label>
                      <label className="field">
                        Matière
                        <input
                          maxLength={100}
                          onChange={(event) =>
                            updateTechnicalOption(
                              index,
                              eyeKey,
                              "materiau",
                              event.target.value,
                            )
                          }
                          value={line[eyeKey].materiau}
                        />
                      </label>
                      <label className="field">
                        Indice de réfraction
                        <input
                          max={3}
                          min={1}
                          onChange={(event) =>
                            updateTechnicalOption(
                              index,
                              eyeKey,
                              "indice_refraction",
                              event.target.value,
                            )
                          }
                          step={0.01}
                          type="number"
                          value={line[eyeKey].indice_refraction}
                        />
                      </label>
                    </div>
                  ))}
                </div>
              )}
              {canViewPrescriptionData &&
                stockOptions.find((stock) => text(stock.id) === line.stock_id)
                  ?.type_article === "VERRE_VUE" &&
                (pendingCustomerLines.some(
                  (customerLine) =>
                    text(customerLine.id) === line.article_commande_id &&
                    customerLine.has_frozen_lens_snapshot === true,
                ) ? (
                  <p className="muted">
                    La correction OD/OG est reprise de la commande client et ne peut pas être modifiée.
                  </p>
                ) : (
                  <div className="form-grid">
                    <p className="muted">
                      Correction d’ordonnance (donnée de santé) : elle sera figée à l’envoi.
                    </p>
                    {(["oeil_droit", "oeil_gauche"] as const).map((eyeKey) => {
                      const eye = line[eyeKey];
                      const side = eyeKey === "oeil_droit" ? "Droit (OD)" : "Gauche (OG)";
                      return (
                        <div className="opt-col-stack" key={eyeKey}>
                          <strong>Œil {side}</strong>
                          {(
                            [
                              ["sphere", "Sphère"],
                              ["cylindre", "Cylindre"],
                              ["axe", "Axe"],
                              ["addition", "Addition"],
                            ] as const
                          ).map(([field, label]) => (
                            <label className="field" key={field}>
                              {label}
                              <input
                                inputMode="decimal"
                                max={field === "axe" ? 180 : undefined}
                                min={field === "axe" ? 0 : undefined}
                                onChange={(event) =>
                                  updateDraftLine(index, {
                                    [eyeKey]: {
                                      ...eye,
                                      [field]: event.target.value,
                                    },
                                  })
                                }
                                step={field === "axe" ? 1 : 0.25}
                                type="number"
                                value={eye[field]}
                              />
                            </label>
                          ))}
                        </div>
                      );
                    })}
                  </div>
                ))}
              {draftLines.length > 1 && (
                <button
                  className="button secondary small"
                  onClick={() =>
                    setDraftLines((current) =>
                      current.filter((_, lineIndex) => lineIndex !== index),
                    )
                  }
                  type="button"
                >
                  Retirer la ligne
                </button>
              )}
            </div>
          ))}
          <div className="header-actions">
            <button
              className="button secondary"
              onClick={() =>
                setDraftLines((current) => [...current, { ...EMPTY_LINE }])
              }
              type="button"
            >
              Ajouter un article
            </button>
            <button
              className="button primary"
              disabled={saving || loading || stockOptions.length === 0}
              type="submit"
            >
              Créer le brouillon
            </button>
          </div>
          {stockOptions.length === 0 && (
            <p className="muted">
              Aucun article n’est encore enregistré. Créez une fiche article
              ici avec une quantité initiale de 0, ou demandez à une personne
              autorisée de le faire dans l’inventaire.
            </p>
          )}
        </form>
      </Panel>

      <Panel
        title="Commandes fournisseur"
        description="Les réceptions partielles sont possibles. Chaque réception est protégée contre les doublons."
      >
        {loading ? (
          <p className="muted" role="status">Chargement des commandes…</p>
        ) : orders.length === 0 ? (
          <p className="muted">Aucune commande fournisseur pour cette boutique.</p>
        ) : (
          <div className="opt-col-stack">
            {orders.map((order) => {
              const orderId = text(order.id);
              const lines = records(order.lignes);
              const hasLinkedCustomerLines = lines.some(
                (line) => Boolean(text(asRecord(line.article_commande).id)),
              );
              const isOpen =
                order.statut === "ENVOYEE" ||
                order.statut === "PARTIELLEMENT_RECUE";
              return (
                <article className="panel" key={orderId}>
                  <div className="panel-heading">
                    <div>
                      <h3>{text(order.numero)}</h3>
                      <p className="muted">
                        {text(asRecord(order.fournisseur).nom)} · {purchaseStatus(text(order.statut))}
                        {order.date_prevue ? ` · Prévue le ${String(order.date_prevue).slice(0, 10)}` : ""}
                      </p>
                    </div>
                    <div className="header-actions">
                      {order.statut === "BROUILLON" &&
                        (canViewCustomerOrders || !hasLinkedCustomerLines) && (
                        <>
                          <button
                            className="button secondary small"
                            disabled={saving}
                            onClick={() => editDraft(order)}
                            type="button"
                          >
                            Modifier
                          </button>
                          <button
                            className="button primary small"
                            disabled={saving}
                            onClick={() => void sendOrder(orderId)}
                            type="button"
                          >
                            Marquer envoyée
                          </button>
                        </>
                      )}
                      {isOpen && (
                        <button
                          className="button secondary small"
                          disabled={saving}
                          onClick={() => void cancelOrder(orderId)}
                          type="button"
                        >
                          Annuler
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>Article</th>
                          <th>Commandé</th>
                          <th>Reçu</th>
                          <th>Prix d’achat unitaire</th>
                          {canViewCustomerOrders && <th>Commande client</th>}
                          {isOpen && <th>À réceptionner</th>}
                        </tr>
                      </thead>
                      <tbody>
                        {lines.map((line) => {
                          const remainingQuantity = remaining(line);
                          const customerOrderLine = asRecord(line.article_commande);
                          const cancelledAt = text(
                            line.commande_client_annulee_le,
                          );
                          return (
                            <tr key={text(line.id)}>
                              <td>
                                {stockLabel(asRecord(line.stock))}
                                {canViewPrescriptionData &&
                                  lensSnapshotLabel(
                                    asRecord(line.caracteristiques_verre),
                                  ) && (
                                    <small className="muted">
                                      <br />
                                      Caractéristiques figées :{" "}
                                      {lensSnapshotLabel(
                                        asRecord(line.caracteristiques_verre),
                                      )}
                                    </small>
                                  )}
                                {cancelledAt && (
                                  <small className="notice warning">
                                    <br />
                                    Commande client annulée le{" "}
                                    {cancelledAt.slice(0, 10)} — achat maintenu;
                                    toute quantité reçue restera en stock libre.
                                  </small>
                                )}
                              </td>
                              <td>
                                {text(line.quantite_commandee)}{" "}
                                {unitLabel(asRecord(line.stock).unite_stock)}
                              </td>
                              <td>
                                {text(line.quantite_recue)}{" "}
                                {unitLabel(asRecord(line.stock).unite_stock)}
                              </td>
                              <td>{text(line.prix_achat_unitaire)} {text(order.devise)}</td>
                              {canViewCustomerOrders && (
                                <td>
                                  {text(customerOrderLine.id) ? "Liée" : "—"}
                                </td>
                              )}
                              {isOpen && (
                                <td>
                                  <input
                                    aria-label={`Quantité à réceptionner pour ${stockLabel(asRecord(line.stock))}`}
                                    max={remainingQuantity}
                                    min={0}
                                    onChange={(event) =>
                                      setReceiveQuantities((current) => ({
                                        ...current,
                                        [orderId]: {
                                          ...current[orderId],
                                          [text(line.id)]: event.target.value,
                                        },
                                      }))
                                    }
                                    type="number"
                                    value={
                                      receiveQuantities[orderId]?.[text(line.id)] ??
                                      String(remainingQuantity)
                                    }
                                  />
                                </td>
                              )}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  {isOpen && (
                    <button
                      className="button primary"
                      disabled={saving}
                      onClick={() => void receiveOrder(order)}
                      type="button"
                    >
                      Enregistrer la réception sélectionnée
                    </button>
                  )}
                  {lines.some((line) => text(asRecord(line.article_commande).id)) && (
                    <p className="muted">
                      Une réception peut réserver automatiquement la quantité attendue pour la commande client liée.
                    </p>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </Panel>
      {newStockOpen && (
        <div
          className="opt-modal-overlay"
          onClick={() => !newStockSaving && setNewStockOpen(false)}
          role="presentation"
        >
          <section
            aria-labelledby="purchase-new-stock-title"
            aria-modal="true"
            className="opt-modal-card large"
            onClick={(event) => event.stopPropagation()}
            role="dialog"
          >
            <header className="opt-modal-header">
              <div className="opt-modal-title-wrap">
                <h2 id="purchase-new-stock-title">Créer une fiche article</h2>
                <p className="opt-modal-sub">
                  La fiche sera créée sans entrée de stock.
                </p>
              </div>
              <button
                aria-label="Fermer"
                className="button secondary small"
                disabled={newStockSaving}
                onClick={() => setNewStockOpen(false)}
                type="button"
              >
                Fermer
              </button>
            </header>
            <div className="opt-modal-body">
              {newStockLoading ? (
                <p className="muted" role="status">
                  Chargement des emplacements…
                </p>
              ) : (
                <>
                  <div className="form-grid">
                    <label className="field">
                      Type d’article
                      <select
                        onChange={(event) =>
                          setNewStockDraft((current) => ({
                            ...current,
                            type_article: event.target.value as NewStockType,
                          }))
                        }
                        value={newStockDraft.type_article}
                      >
                        <option value="VERRE_VUE">Verre de vue</option>
                        <option value="VERRE_SOLEIL">Verre solaire</option>
                        <option value="MONTURE">Monture</option>
                        <option value="LENTILLE">Lentille</option>
                      </select>
                    </label>
                    <label className="field">
                      Emplacement
                      <select
                        onChange={(event) =>
                          setNewStockDraft((current) => ({
                            ...current,
                            emplacement_id: event.target.value,
                          }))
                        }
                        required
                        value={newStockDraft.emplacement_id}
                      >
                        {newStockLocations.map((location) => (
                          <option
                            key={text(location.id)}
                            value={text(location.id)}
                          >
                            {text(location.nom) || "Emplacement"}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="field">
                      Désignation ou référence
                      <input
                        maxLength={160}
                        onChange={(event) =>
                          setNewStockDraft((current) => ({
                            ...current,
                            marque_reference: event.target.value,
                          }))
                        }
                        required
                        value={newStockDraft.marque_reference}
                      />
                    </label>
                    <label className="field">
                      Prix de vente (TND)
                      <input
                        aria-invalid={
                          Boolean(newStockDraft.prix_vente) &&
                          !isValidPositiveTndPrice(newStockDraft.prix_vente)
                        }
                        inputMode="decimal"
                        onChange={(event) =>
                          setNewStockDraft((current) => ({
                            ...current,
                            prix_vente: event.target.value,
                          }))
                        }
                        placeholder="26,500"
                        required
                        type="text"
                        value={newStockDraft.prix_vente}
                      />
                      <small>
                        Montant positif, jusqu’à trois décimales (exemple :
                        26,500).
                      </small>
                    </label>
                  </div>
                  {(newStockDraft.type_article === "VERRE_VUE" ||
                    newStockDraft.type_article === "VERRE_SOLEIL") && (
                    <div className="form-grid">
                      <label className="field">
                        Conception
                        <select
                          onChange={(event) =>
                            setNewStockDraft((current) => ({
                              ...current,
                              conception_verre: event.target.value,
                            }))
                          }
                          value={newStockDraft.conception_verre}
                        >
                          <option value="SIMPLE">Simple</option>
                          <option value="PROGRESSIF">Progressif</option>
                        </select>
                      </label>
                      <label className="field">
                        Traitement
                        <select
                          onChange={(event) =>
                            setNewStockDraft((current) => ({
                              ...current,
                              traitement_verre: event.target.value,
                            }))
                          }
                          value={newStockDraft.traitement_verre}
                        >
                          <option value="BLEU">Lumière bleue</option>
                          <option value="PHOTO">Photochromique</option>
                          <option value="PHOTO_HYBRIDE">Photo hybride</option>
                        </select>
                      </label>
                      <label className="field">
                        Puissance droite
                        <input
                          onChange={(event) =>
                            setNewStockDraft((current) => ({
                              ...current,
                              puissance_droite: event.target.value,
                            }))
                          }
                          required
                          step="0.25"
                          type="number"
                          value={newStockDraft.puissance_droite}
                        />
                      </label>
                      <label className="field">
                        Puissance gauche
                        <input
                          onChange={(event) =>
                            setNewStockDraft((current) => ({
                              ...current,
                              puissance_gauche: event.target.value,
                            }))
                          }
                          required
                          step="0.25"
                          type="number"
                          value={newStockDraft.puissance_gauche}
                        />
                      </label>
                    </div>
                  )}
                  {newStockDraft.type_article === "MONTURE" && (
                    <div className="form-grid">
                      <label className="field">
                        Âge
                        <select
                          onChange={(event) =>
                            setNewStockDraft((current) => ({
                              ...current,
                              age_monture: event.target.value,
                            }))
                          }
                          value={newStockDraft.age_monture}
                        >
                          <option value="ADULTE">Adulte</option>
                          <option value="ENFANT">Enfant</option>
                        </select>
                      </label>
                      <label className="field">
                        Public cible
                        <select
                          onChange={(event) =>
                            setNewStockDraft((current) => ({
                              ...current,
                              public_cible: event.target.value,
                            }))
                          }
                          value={newStockDraft.public_cible}
                        >
                          <option value="MIXTE">Mixte</option>
                          <option value="FEMME">Femme</option>
                          <option value="HOMME">Homme</option>
                          <option value="ENFANT">Enfant</option>
                        </select>
                      </label>
                      <label className="field">
                        Taille
                        <input
                          maxLength={60}
                          onChange={(event) =>
                            setNewStockDraft((current) => ({
                              ...current,
                              taille_monture: event.target.value,
                            }))
                          }
                          required
                          value={newStockDraft.taille_monture}
                        />
                      </label>
                    </div>
                  )}
                  <p className="muted">
                    Quantité initiale : 0. La création et l’envoi de la
                    commande fournisseur ne modifient pas le stock ; seule la
                    réception enregistrée ajoute les unités réellement reçues.
                  </p>
                </>
              )}
              {newStockError && (
                <p className="error-message" role="alert">
                  {newStockError}
                </p>
              )}
            </div>
            <footer className="opt-modal-footer">
              <button
                className="button secondary"
                disabled={newStockSaving}
                onClick={() => setNewStockOpen(false)}
                type="button"
              >
                Annuler
              </button>
              <button
                className="button primary"
                disabled={
                  newStockLoading ||
                  newStockSaving ||
                  newStockLocations.length === 0
                }
                onClick={() => void createNewStock()}
                type="button"
              >
                {newStockSaving ? "Création…" : "Créer et ajouter"}
              </button>
            </footer>
          </section>
        </div>
      )}
    </div>
  );
}

function records(value: unknown): JsonRecord[] {
  return Array.isArray(value)
    ? value.filter(
        (item): item is JsonRecord =>
          typeof item === "object" && item !== null && !Array.isArray(item),
      )
    : [];
}

function asRecord(value: unknown): JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? value as JsonRecord
    : {};
}

function hasRecords(value: unknown): JsonRecord | null {
  const record = asRecord(value);
  return Array.isArray(record.yeux) ? record : null;
}

function text(value: unknown): string {
  return typeof value === "string" || typeof value === "number"
    ? String(value)
    : "";
}

function stockLabel(stock: JsonRecord): string {
  return [
    text(stock.marque),
    text(stock.modele),
    text(stock.reference) || text(stock.marque_reference),
    text(stock.couleur),
  ]
    .filter(Boolean)
    .join(" · ") || text(stock.type_article) || "Article à commander";
}

function remaining(line: JsonRecord): number {
  return Math.max(
    0,
    Number(line.quantite_commandee ?? 0) - Number(line.quantite_recue ?? 0),
  );
}

function lensSnapshot(line: DraftLine): JsonRecord | null {
  const eyes = [
    eyeSnapshot("DROIT", line.oeil_droit),
    eyeSnapshot("GAUCHE", line.oeil_gauche),
  ].filter((eye): eye is JsonRecord => eye !== null);
  if (eyes.length === 0) return null;
  return { yeux: eyes };
}

function eyeSnapshot(
  cote: "DROIT" | "GAUCHE",
  eye: LensEyeDraft,
): JsonRecord | null {
  const values = Object.entries(eye).filter(([, value]) => value.trim());
  if (values.length === 0) return null;
  return {
    cote,
    ...Object.fromEntries(values.map(([key, value]) => [key, Number(value)])),
  };
}

function draftLensFields(
  snapshot: JsonRecord,
): Pick<
  DraftLine,
  "oeil_droit" | "oeil_gauche"
> {
  const eyes = records(snapshot.yeux);
  const toEye = (cote: "DROIT" | "GAUCHE"): LensEyeDraft => {
    const eye = eyes.find((item) => item.cote === cote);
    return {
      sphere: text(eye?.sphere),
      cylindre: text(eye?.cylindre),
      axe: text(eye?.axe),
      addition: text(eye?.addition),
    };
  };
  return {
    oeil_droit: toEye("DROIT"),
    oeil_gauche: toEye("GAUCHE"),
  };
}

function legacyTechnicalOptions(snapshot: JsonRecord): JsonRecord | null {
  const conception = text(snapshot.conception_verre);
  const traitement = text(snapshot.traitement_verre);
  if (!conception && !traitement) return null;
  return {
    yeux: (["DROIT", "GAUCHE"] as const).map((cote) => ({
      cote,
      ...(conception ? { conception_verre: conception } : {}),
      ...(traitement ? { traitement_verre: traitement } : {}),
    })),
  };
}

function lensSnapshotLabel(snapshot: JsonRecord): string {
  const eyes = records(snapshot.yeux).map((eye) => {
    const side = eye.cote === "DROIT" ? "OD" : eye.cote === "GAUCHE" ? "OG" : "";
    const values = [
      text(eye.sphere) ? `S ${text(eye.sphere)}` : "",
      text(eye.cylindre) ? `C ${text(eye.cylindre)}` : "",
      text(eye.axe) ? `A ${text(eye.axe)}` : "",
      text(eye.addition) ? `Add ${text(eye.addition)}` : "",
    ].filter(Boolean);
    return side && values.length > 0 ? `${side}: ${values.join(" / ")}` : "";
  }).filter(Boolean);
  return [
    text(snapshot.conception_verre),
    text(snapshot.traitement_verre),
    ...eyes,
  ]
    .filter(Boolean)
    .join(" · ");
}

function purchaseStatus(status: string): string {
  const labels: Record<string, string> = {
    BROUILLON: "Brouillon",
    ENVOYEE: "Envoyée",
    PARTIELLEMENT_RECUE: "Partiellement reçue",
    RECUE: "Reçue",
    ANNULEE: "Annulée",
  };
  return labels[status] ?? status;
}

function unitLabel(value: unknown): string {
  const labels: Record<string, string> = {
    PIECE: "pièce(s)",
    PAIRE: "paire(s)",
    BOITE: "boîte(s)",
  };
  return typeof value === "string" ? labels[value] ?? "article(s)" : "article(s)";
}

function errorMessage(reason: unknown): string {
  return reason instanceof Error
    ? reason.message
    : "Impossible d’effectuer cette opération.";
}
