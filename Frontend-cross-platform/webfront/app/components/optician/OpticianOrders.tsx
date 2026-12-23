"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import Link from "next/link";
import { formatCurrency, formatDate, getNomClient, getOrderStatusBadge } from "./formatters";
import {
  IconOrders,
  IconSearch,
  IconClock,
  IconX,
  IconArrowRight,
} from "../ui/Icons";
import { getOrderStatusTransitions } from "./order-status-transitions";
import {
  isValidPositiveTndPrice,
  normalizeTndPrice,
} from "./tnd-price";

type DraftCounterOrderLine = {
  stock: Record<string, unknown>;
  quantity: number;
  clientFrame?: {
    nom: string;
    marque: string;
    modele: string;
    reference: string;
    prix_vente: string;
  };
};

type CounterLensEye = "DROIT" | "GAUCHE";

type CounterLensTechnicalOptions = {
  conception_verre: string;
  traitement_verre: string;
  materiau: string;
  indice_refraction: string;
};

type CounterLensSelection = {
  stock: Record<string, unknown>;
  options: CounterLensTechnicalOptions;
};

const EMPTY_LENS_OPTIONS: CounterLensTechnicalOptions = {
  conception_verre: "",
  traitement_verre: "",
  materiau: "",
  indice_refraction: "",
};

function lensOptionsFromStock(
  stock: Record<string, unknown>,
): CounterLensTechnicalOptions {
  return {
    conception_verre:
      typeof stock.conception_verre === "string"
        ? stock.conception_verre
        : EMPTY_LENS_OPTIONS.conception_verre,
    traitement_verre:
      typeof stock.traitement_verre === "string"
        ? stock.traitement_verre
        : EMPTY_LENS_OPTIONS.traitement_verre,
    materiau:
      typeof stock.materiau === "string"
        ? stock.materiau
        : EMPTY_LENS_OPTIONS.materiau,
    indice_refraction:
      stock.indice_refraction !== null &&
      stock.indice_refraction !== undefined
        ? String(stock.indice_refraction)
        : EMPTY_LENS_OPTIONS.indice_refraction,
  };
}

export function buildCounterOrderItems(
  orderLines: DraftCounterOrderLine[],
  rightLens: CounterLensSelection | null,
  leftLens: CounterLensSelection | null,
) {
  const nonLensItems = orderLines
    .filter((line) => line.stock.type_article !== "VERRE_VUE")
    .map(({ stock, quantity, clientFrame }) =>
      clientFrame
        ? {
            quantite: 1,
            monture_apportee: {
              nom: clientFrame.nom,
              prix_vente: clientFrame.prix_vente,
              ...(clientFrame.marque.trim()
                ? { marque: clientFrame.marque.trim() }
                : {}),
              ...(clientFrame.modele.trim()
                ? { modele: clientFrame.modele.trim() }
                : {}),
              ...(clientFrame.reference.trim()
                ? { reference: clientFrame.reference.trim() }
                : {}),
            },
          }
        : {
            stock_id: typeof stock.id === "string" ? stock.id : "",
            quantite: quantity,
          },
    );
  const groupedLenses = new Map<
    string,
    {
      stock_id: string;
      quantite: number;
      cotes: CounterLensEye[];
      options_techniques_verre: {
        yeux: Array<Record<string, string | number>>;
      };
    }
  >();
  for (const [cote, selection] of [
    ["DROIT", rightLens],
    ["GAUCHE", leftLens],
  ] as const) {
    if (!selection || typeof selection.stock.id !== "string") continue;
    const stockId = selection.stock.id;
    const item = groupedLenses.get(stockId) ?? {
      stock_id: stockId,
      quantite: 0,
      cotes: [],
      options_techniques_verre: { yeux: [] },
    };
    item.quantite += 1;
    item.cotes.push(cote);
    item.options_techniques_verre.yeux.push({
      cote,
      ...(selection.options.conception_verre
        ? { conception_verre: selection.options.conception_verre }
        : {}),
      ...(selection.options.traitement_verre
        ? { traitement_verre: selection.options.traitement_verre }
        : {}),
      ...(selection.options.materiau
        ? { materiau: selection.options.materiau }
        : {}),
      ...(selection.options.indice_refraction
        ? { indice_refraction: Number(selection.options.indice_refraction) }
        : {}),
    });
    groupedLenses.set(stockId, item);
  }
  return [
    ...nonLensItems,
    ...[...groupedLenses.values()].map((item) => ({
      ...item,
      options_techniques_verre: {
        yeux: item.options_techniques_verre.yeux,
      },
    })),
  ];
}

export function getPrescriptionWarnings(
  prescription: Record<string, unknown>,
  warningMonths: number,
  now = new Date(),
) {
  const warnings: string[] = [];
  const prescribedAt =
    typeof prescription.prescrit_le === "string" &&
    /^\d{4}-\d{2}-\d{2}/.test(prescription.prescrit_le)
      ? new Date(`${prescription.prescrit_le.slice(0, 10)}T00:00:00.000Z`)
      : null;
  if (!prescribedAt || Number.isNaN(prescribedAt.getTime())) {
    warnings.push("DATE_MANQUANTE");
  } else {
    const cutoff = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
    );
    const day = cutoff.getUTCDate();
    cutoff.setUTCDate(1);
    cutoff.setUTCMonth(cutoff.getUTCMonth() - warningMonths);
    const lastDay = new Date(
      Date.UTC(cutoff.getUTCFullYear(), cutoff.getUTCMonth() + 1, 0),
    ).getUTCDate();
    cutoff.setUTCDate(Math.min(day, lastDay));
    if (prescribedAt < cutoff) warnings.push("ANCIENNE");
  }
  const expiresAt =
    typeof prescription.expire_le === "string" &&
    /^\d{4}-\d{2}-\d{2}/.test(prescription.expire_le)
      ? new Date(`${prescription.expire_le.slice(0, 10)}T00:00:00.000Z`)
      : null;
  const today = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
  );
  if (expiresAt && !Number.isNaN(expiresAt.getTime()) && expiresAt < today) {
    warnings.push("EXPIREE");
  }
  return warnings;
}

interface OpticianOrdersProps {
  ordersData: unknown;
  orderDetailData?: unknown;
  invoiceData?: unknown;
  canIssueInvoices?: boolean;
  onIssueInvoice?: (orderId: string) => Promise<unknown>;
  onDownloadInvoice?: (invoiceId: string) => Promise<Blob>;
  resourceId?: string;
  storeId?: string;
  isLoading: boolean;
  filters: {
    search: string;
    status: string;
    type: string;
    from: string;
    to: string;
    tri: string;
  };
  onFilterChange: (
    filters: {
      search: string;
      status: string;
      type: string;
      from: string;
      to: string;
      tri: string;
    },
    historyMode?: "push" | "replace",
  ) => void;
  onUpdateStatus: (orderId: string, status: string, note?: string) => Promise<void>;
  onRecordPayment: (orderId: string, input: Record<string, unknown>) => Promise<void>;
  onCreateRefund: (orderId: string, input: Record<string, unknown>) => Promise<void>;
  onCreateCounterOrder: (input: Record<string, unknown>) => Promise<unknown>;
  onSearchClients: (query: string) => Promise<unknown>;
  onLoadClient: (clientId: string) => Promise<unknown>;
  onSearchInventory: (query: string, signal?: AbortSignal) => Promise<unknown>;
  onCreateQuickClient: (input: Record<string, unknown>) => Promise<unknown>;
  canCreateStock: boolean;
  onLoadInventoryLocations: () => Promise<unknown>;
  onCreateQuickStock: (input: Record<string, unknown>) => Promise<unknown>;
  canViewPrescriptionData?: boolean;
  canConfigurePrescriptionWarning?: boolean;
  onLoadClientPrescriptions?: (clientId: string) => Promise<unknown>;
  onLoadPrescriptionWarningMonths?: () => Promise<unknown>;
  onSavePrescriptionWarningMonths?: (months: number) => Promise<unknown>;
}

export function buildQuickStockInput(
  stock: {
    type_article: string;
    emplacement_id: string;
    marque: string;
    modele: string;
    reference: string;
    prix_vente: string;
  },
  creationRequestId: string,
): Record<string, unknown> {
  return {
    creationRequestId,
    emplacement_id: stock.emplacement_id,
    type_article: stock.type_article,
    quantite_disponible: 0,
    seuil_reapprovisionnement: 0,
    prix_vente: stock.prix_vente,
    ...(stock.marque.trim() ? { marque: stock.marque.trim() } : {}),
    ...(stock.modele.trim() ? { modele: stock.modele.trim() } : {}),
    ...(stock.reference.trim()
      ? {
          reference: stock.reference.trim(),
          marque_reference: stock.reference.trim(),
        }
      : {}),
  };
}

export function highlightOrderSearch(value: string, query: string): ReactNode {
  const searchWords = query.trim().replace(/^#/, "").split(/\s+/).filter(Boolean);
  if (searchWords.length === 0) return value;

  let normalized = "";
  const sourceRanges: Array<{ start: number; end: number }> = [];
  let sourceOffset = 0;
  for (const character of value) {
    const start = sourceOffset;
    sourceOffset += character.length;
    const plainCharacter = character
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase();
    normalized += plainCharacter;
    for (let index = 0; index < plainCharacter.length; index += 1) {
      sourceRanges.push({ start, end: sourceOffset });
    }
  }

  const ranges: Array<{ start: number; end: number }> = [];
  for (const word of searchWords) {
    const normalizedWord = word
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase();
    if (!normalizedWord) continue;
    let position = normalized.indexOf(normalizedWord);
    while (position !== -1) {
      const start = sourceRanges[position]?.start;
      const end = sourceRanges[position + normalizedWord.length - 1]?.end;
      if (start !== undefined && end !== undefined) ranges.push({ start, end });
      position = normalized.indexOf(normalizedWord, position + normalizedWord.length);
    }
  }

  if (ranges.length === 0) return value;
  ranges.sort((left, right) => left.start - right.start || left.end - right.end);
  const mergedRanges = ranges.reduce<Array<{ start: number; end: number }>>(
    (merged, range) => {
      const previous = merged[merged.length - 1];
      if (previous && range.start <= previous.end) {
        previous.end = Math.max(previous.end, range.end);
      } else {
        merged.push({ ...range });
      }
      return merged;
    },
    [],
  );

  const result: ReactNode[] = [];
  let cursor = 0;
  mergedRanges.forEach((range, index) => {
    if (range.start > cursor) result.push(value.slice(cursor, range.start));
    result.push(
      <mark className="opt-search-highlight" key={`match-${index}`}>
        {value.slice(range.start, range.end)}
      </mark>,
    );
    cursor = range.end;
  });
  if (cursor < value.length) result.push(value.slice(cursor));
  return result;
}

export function createOrderSearchDebouncer(
  onCommit: (value: string, historyMode: "push" | "replace") => void,
  delay = 300,
) {
  let timer: ReturnType<typeof setTimeout> | null = null;
  return {
    schedule(value: string) {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        onCommit(value, "replace");
      }, delay);
    },
    flush(value: string, historyMode: "push" | "replace" = "push") {
      if (timer) clearTimeout(timer);
      timer = null;
      onCommit(value, historyMode);
    },
    cancel() {
      if (timer) clearTimeout(timer);
      timer = null;
    },
  };
}

export function formatOrderStockIdentity(stock: Record<string, unknown>) {
  const catalogueProduct = asRecord(stock.catalogueProduct);
  const catalogueVariant = asRecord(stock.catalogueVariant);
  const frameImage = asRecord(stock.frameImageUpload);
  const brand = firstText(
    stock.marque,
    catalogueProduct?.brand,
    frameImage?.brand,
  );
  const model = firstText(
    stock.modele,
    catalogueProduct?.model,
    frameImage?.model,
  );
  const legacyIdentity = firstText(stock.marque_reference);
  const explicitReference = firstText(stock.reference, catalogueProduct?.reference);
  const title =
    [brand, model].filter(Boolean).join(" ") ||
    explicitReference ||
    legacyIdentity ||
    orderItemTypeLabel(stock.type_article) ||
    "Produit";
  const reference =
    explicitReference ||
    (legacyIdentity.toLowerCase() !== title.toLowerCase()
      ? legacyIdentity
      : "");
  const dimensions =
    stock.calibre_mm != null && stock.pont_mm != null && stock.branche_mm != null
      ? `${String(stock.calibre_mm)} □ ${String(stock.pont_mm)} · ${String(stock.branche_mm)}`
      : "";
  const color = firstText(stock.couleur, catalogueVariant?.colorName);
  const barcode = firstText(
    stock.code_barres,
    catalogueVariant?.ean,
  );
  const details = [
    reference && reference !== title ? `Réf. ${reference}` : "",
    color,
    dimensions,
    barcode ? `EAN ${barcode}` : "",
  ].filter(Boolean);

  return { title, details: details.join(" · ") };
}

function firstText(...values: unknown[]): string {
  return values.find(
    (value): value is string => typeof value === "string" && value.trim().length > 0,
  )?.trim() ?? "";
}

function orderItemTypeLabel(value: unknown): string {
  const labels: Record<string, string> = {
    MONTURE: "Monture",
    VERRE_VUE: "Verres de vue",
    VERRE_SOLEIL: "Verres solaires",
    LENTILLE: "Lentilles",
  };
  return typeof value === "string" ? labels[value] ?? value : "";
}

export function OpticianOrders({
  ordersData,
  orderDetailData,
  invoiceData,
  canIssueInvoices = false,
  onIssueInvoice,
  onDownloadInvoice,
  resourceId,
  isLoading,
  filters,
  onFilterChange,
  onUpdateStatus,
  onRecordPayment,
  onCreateRefund,
  onCreateCounterOrder,
  onSearchClients,
  onLoadClient,
  onSearchInventory,
  onCreateQuickClient,
  canCreateStock,
  onLoadInventoryLocations,
  onCreateQuickStock,
  canViewPrescriptionData = false,
  canConfigurePrescriptionWarning = false,
  onLoadClientPrescriptions,
  onLoadPrescriptionWarningMonths,
  onSavePrescriptionWarningMonths,
}: OpticianOrdersProps) {
  const [modalOrderId, setModalOrderId] = useState<string | null>(null);
  const [targetOrderRef, setTargetOrderRef] = useState<string>("");
  const [currentOrderStatus, setCurrentOrderStatus] = useState<string>("");
  const [targetStatus, setTargetStatus] = useState<string>("");
  const [targetNote, setTargetNote] = useState<string>("");
  const [submitting, setSubmitting] = useState(false);
  const [issuedInvoice, setIssuedInvoice] = useState<{
    orderId: string;
    invoice: Record<string, unknown>;
  } | null>(null);
  const [invoiceActionError, setInvoiceActionError] = useState("");
  const [searchInput, setSearchInput] = useState({
    source: filters.search,
    value: filters.search,
  });
  const localSearch =
    searchInput.source === filters.search ? searchInput.value : filters.search;
  const searchInputRef = useRef<HTMLInputElement>(null);
  const searchDebouncerRef = useRef<ReturnType<
    typeof createOrderSearchDebouncer
  > | null>(null);
  const [createOrderOpen, setCreateOrderOpen] = useState(false);
  const [clientQuery, setClientQuery] = useState("");
  const [clientResults, setClientResults] = useState<Array<Record<string, unknown>>>([]);
  const [selectedClient, setSelectedClient] = useState<Record<string, unknown> | null>(null);
  const [inventoryQuery, setInventoryQuery] = useState("");
  const [inventoryResults, setInventoryResults] = useState<Array<Record<string, unknown>>>([]);
  const [inventorySearchLoading, setInventorySearchLoading] = useState(false);
  const [inventorySearchError, setInventorySearchError] = useState("");
  const [inventorySearchRetry, setInventorySearchRetry] = useState(0);
  const inventorySearchGenerationRef = useRef(0);
  const [orderLines, setOrderLines] = useState<DraftCounterOrderLine[]>([]);
  const [rightLens, setRightLens] = useState<CounterLensSelection | null>(null);
  const [leftLens, setLeftLens] = useState<CounterLensSelection | null>(null);
  const [clientFrame, setClientFrame] = useState({
    nom: "",
    marque: "",
    modele: "",
    reference: "",
    prix_vente: "",
  });
  const [clientPrescriptions, setClientPrescriptions] = useState<
    Array<Record<string, unknown>>
  >([]);
  const [selectedPrescriptionId, setSelectedPrescriptionId] = useState("");
  const [prescriptionsLoading, setPrescriptionsLoading] = useState(false);
  const [prescriptionsError, setPrescriptionsError] = useState("");
  const [prescriptionWarningConfirmed, setPrescriptionWarningConfirmed] =
    useState(false);
  const [prescriptionWarningMonths, setPrescriptionWarningMonths] = useState(12);
  const [activePrescriptionWarningMonths, setActivePrescriptionWarningMonths] =
    useState(12);
  const [prescriptionWarningSaving, setPrescriptionWarningSaving] = useState(false);
  const [prescriptionSettingsError, setPrescriptionSettingsError] = useState("");
  const [quickClientOpen, setQuickClientOpen] = useState(false);
  const [quickClient, setQuickClient] = useState({ prenom: "", nom: "", telephone: "" });
  const [quickStockOpen, setQuickStockOpen] = useState(false);
  const [quickStockLocations, setQuickStockLocations] = useState<
    Array<Record<string, unknown>>
  >([]);
  const [quickStockSaving, setQuickStockSaving] = useState(false);
  const [quickStock, setQuickStock] = useState({
    type_article: "MONTURE",
    emplacement_id: "",
    marque: "",
    modele: "",
    reference: "",
    prix_vente: "",
  });
  const [createError, setCreateError] = useState("");
  const [creatingOrder, setCreatingOrder] = useState(false);
  const [createStep, setCreateStep] = useState(1);
  const [initialPaymentAmount, setInitialPaymentAmount] = useState("");
  const [initialPaymentMethod, setInitialPaymentMethod] = useState("ESPECES");
  const [initialPaymentKey, setInitialPaymentKey] = useState("");
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [paymentAmount, setPaymentAmount] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("ESPECES");
  const [paymentKey, setPaymentKey] = useState("");
  const [paymentError, setPaymentError] = useState("");
  const [refundPayment, setRefundPayment] = useState<Record<string, unknown> | null>(null);
  const [refundAmount, setRefundAmount] = useState("");
  const [refundReason, setRefundReason] = useState("");
  const [refundPhysical, setRefundPhysical] = useState(false);
  const [refundQuantities, setRefundQuantities] = useState<Record<string, number>>({});
  const [refundKey, setRefundKey] = useState("");
  const [refundError, setRefundError] = useState("");
  const filtersRef = useRef(filters);
  const onFilterChangeRef = useRef(onFilterChange);
  useEffect(() => {
    filtersRef.current = filters;
    onFilterChangeRef.current = onFilterChange;
  }, [filters, onFilterChange]);

  useEffect(() => {
    const debouncer = createOrderSearchDebouncer(
      (value, historyMode) =>
        onFilterChangeRef.current(
          { ...filtersRef.current, search: value },
          historyMode,
        ),
    );
    searchDebouncerRef.current = debouncer;
    return () => {
      debouncer.cancel();
      searchDebouncerRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (localSearch === filters.search) return;
    searchDebouncerRef.current?.schedule(localSearch);
  }, [filters.search, localSearch]);

  useEffect(() => {
    const onShortcut = (event: KeyboardEvent) => {
      if (
        event.key !== "/" ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        event.target instanceof HTMLInputElement ||
        event.target instanceof HTMLTextAreaElement ||
        (event.target instanceof HTMLElement && event.target.isContentEditable)
      ) {
        return;
      }
      event.preventDefault();
      searchInputRef.current?.focus();
    };
    window.addEventListener("keydown", onShortcut);
    return () => window.removeEventListener("keydown", onShortcut);
  }, []);

  function commitSearch(historyMode: "push" | "replace" = "push") {
    searchDebouncerRef.current?.flush(localSearch, historyMode);
  }

  function commitFilters(
    nextFilters: typeof filters,
    historyMode: "push" | "replace" = "push",
  ) {
    searchDebouncerRef.current?.cancel();
    onFilterChange({ ...nextFilters, search: localSearch }, historyMode);
  }

  function updateLocalSearch(value: string) {
    setSearchInput({ source: filters.search, value });
  }

  const chooseOrderClient = useCallback((client: Record<string, unknown> | null) => {
    setSelectedClient(client);
    setSelectedPrescriptionId("");
    setPrescriptionWarningConfirmed(false);
    setClientPrescriptions([]);
    setPrescriptionsError("");
    setPrescriptionsLoading(Boolean(client && canViewPrescriptionData));
    setOrderLines([]);
    setRightLens(null);
    setLeftLens(null);
  }, [canViewPrescriptionData]);

  function openCounterOrder() {
    setCreateOrderOpen(true);
    setPrescriptionSettingsError("");
  }

    function selectCounterLens(stock: Record<string, unknown>, cote: CounterLensEye) {
      const options = lensOptionsFromStock(stock);
      const selection = { stock, options };
      if (!rightLens && !leftLens) {
        setRightLens({ stock, options: { ...options } });
        setLeftLens({ stock, options: { ...options } });
      } else if (cote === "DROIT") {
        setRightLens(selection);
      } else {
        setLeftLens(selection);
      }
    }

    function updateLensOption(
      cote: CounterLensEye,
      key: keyof CounterLensTechnicalOptions,
      value: string,
    ) {
      const setter = cote === "DROIT" ? setRightLens : setLeftLens;
      setter((selection) =>
        selection
          ? { ...selection, options: { ...selection.options, [key]: value } }
          : selection,
      );
    }

    function renderLensSelection(cote: CounterLensEye, selection: CounterLensSelection | null) {
      if (!selection) return null;
      const sideName = cote === "DROIT" ? "OD" : "OG";
      const update = (
        key: keyof CounterLensTechnicalOptions,
        value: string,
      ) => updateLensOption(cote, key, value);
      return (
        <div className="opt-col-stack" key={cote}>
          <div className="order-line-row">
            <strong>Verre {sideName}</strong>
            <span>{formatOrderStockIdentity(selection.stock).title}</span>
            <span>{formatCurrency(selection.stock.prix_vente, "TND")}</span>
            <button
              className="button secondary small"
              onClick={() =>
                cote === "DROIT" ? setRightLens(null) : setLeftLens(null)
              }
              type="button"
            >
              Retirer
            </button>
          </div>
          <div className="opt-form-grid">
            <label>
              Conception {sideName}
              <select
                onChange={(event) => update("conception_verre", event.target.value)}
                value={selection.options.conception_verre}
              >
                <option value="">Par défaut</option>
                <option value="SIMPLE">Simple</option>
                <option value="PROGRESSIF">Progressif</option>
              </select>
            </label>
            <label>
              Traitement {sideName}
              <select
                onChange={(event) => update("traitement_verre", event.target.value)}
                value={selection.options.traitement_verre}
              >
                <option value="">Par défaut</option>
                <option value="BLEU">Filtre lumière bleue</option>
                <option value="PHOTO">Photochromique</option>
                <option value="PHOTO_HYBRIDE">Photochromique hybride</option>
              </select>
            </label>
            <label>
              Matière {sideName}
              <input
                maxLength={100}
                onChange={(event) => update("materiau", event.target.value)}
                value={selection.options.materiau}
              />
            </label>
            <label>
              Indice {sideName}
              <select
                onChange={(event) => update("indice_refraction", event.target.value)}
                value={selection.options.indice_refraction}
              >
                <option value="">Par défaut</option>
                {["1.5", "1.56", "1.6", "1.67", "1.74"].map((index) => (
                  <option key={index} value={index}>{index}</option>
                ))}
              </select>
            </label>
          </div>
        </div>
      );
    }

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("create") !== "1") return;
    const clientId = params.get("clientId");
    params.delete("create");
    params.delete("clientId");
    const remainingQuery = params.toString();
    window.history.replaceState(
      null,
      "",
      `${window.location.pathname}${remainingQuery ? `?${remainingQuery}` : ""}`,
    );
    const timer = window.setTimeout(() => {
      openCounterOrder();
      if (clientId) {
        void onLoadClient(clientId)
          .then((value) => {
            const client = asRecord(value);
            if (client) {
              chooseOrderClient(client);
              setClientResults((current) => [client, ...current]);
            }
          })
          .catch((reason: unknown) => setCreateError(errorMessage(reason)));
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, [onLoadClient, chooseOrderClient]);

  useEffect(() => {
    if (!createOrderOpen) return;
    const timer = window.setTimeout(() => {
      void onSearchClients(clientQuery)
        .then((value) => setClientResults(dataArray(value)))
        .catch((reason: unknown) => setCreateError(errorMessage(reason)));
    }, 250);
    return () => window.clearTimeout(timer);
  }, [clientQuery, createOrderOpen, onSearchClients]);

  useEffect(() => {
    if (
      !createOrderOpen ||
      !selectedClient ||
      !canViewPrescriptionData ||
      !onLoadClientPrescriptions ||
      typeof selectedClient.id !== "string"
    ) {
      return;
    }
    let active = true;
    void onLoadClientPrescriptions(selectedClient.id)
      .then((value) => {
        if (active) setClientPrescriptions(dataArray(value));
      })
      .catch((reason: unknown) => {
        if (active) {
          setClientPrescriptions([]);
          setPrescriptionsError(errorMessage(reason));
        }
      })
      .finally(() => {
        if (active) setPrescriptionsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [
    canViewPrescriptionData,
    createOrderOpen,
    onLoadClientPrescriptions,
    selectedClient,
  ]);

  useEffect(() => {
    if (
      !createOrderOpen ||
      !canConfigurePrescriptionWarning ||
      !onLoadPrescriptionWarningMonths
    ) {
      return;
    }
    let active = true;
    void onLoadPrescriptionWarningMonths()
      .then((value) => {
        const settings = asRecord(value);
        const months = Number(
          settings?.duree_avertissement_ordonnance_mois,
        );
        if (active && Number.isInteger(months) && months >= 1 && months <= 120) {
          setPrescriptionWarningMonths(months);
          setActivePrescriptionWarningMonths(months);
        }
      })
      .catch((reason: unknown) => {
        if (active) setPrescriptionSettingsError(errorMessage(reason));
      });
    return () => {
      active = false;
    };
  }, [
    canConfigurePrescriptionWarning,
    createOrderOpen,
    onLoadPrescriptionWarningMonths,
  ]);

  useEffect(() => {
    const query = inventoryQuery.trim();
    if (!createOrderOpen || createStep !== 2 || !query) return;
    const controller = new AbortController();
    const generation = inventorySearchGenerationRef.current;
    const timer = window.setTimeout(() => {
      void onSearchInventory(query, controller.signal)
        .then((value) => {
          if (
            controller.signal.aborted ||
            inventorySearchGenerationRef.current !== generation
          ) {
            return;
          }
          setInventoryResults(dataArray(value));
          setInventorySearchLoading(false);
        })
        .catch((reason: unknown) => {
          if (
            controller.signal.aborted ||
            inventorySearchGenerationRef.current !== generation ||
            (reason instanceof Error && reason.name === "AbortError")
          ) {
            return;
          }
          setInventoryResults([]);
          setInventorySearchError(
            "Impossible de rechercher les produits. Réessayez.",
          );
          setInventorySearchLoading(false);
        });
    }, 250);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [createOrderOpen, createStep, inventoryQuery, inventorySearchRetry, onSearchInventory]);

  async function submitCounterOrder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedClient || (orderLines.length === 0 && !rightLens && !leftLens)) return;
    const prescription = clientPrescriptions.find(
      (item) => item.id === selectedPrescriptionId,
    );
    const warnings = prescription
      ? getPrescriptionWarnings(prescription, activePrescriptionWarningMonths)
      : [];
    if (warnings.length > 0 && !prescriptionWarningConfirmed) {
      setCreateError("Confirmez l’avertissement lié à l’ordonnance pour continuer.");
      return;
    }
    if (
      prescription &&
      !orderLines.some((line) => line.stock.type_article === "VERRE_VUE")
    ) {
      setCreateError(
        "Une ordonnance ne peut être liée qu’à une commande de verres correcteurs.",
      );
      return;
    }
    setCreatingOrder(true);
    setCreateError("");
    try {
      await onCreateCounterOrder({
        client_magasin_id:
          typeof selectedClient.id === "string" ? selectedClient.id : "",
        ...(prescription ? { ordonnance_id: prescription.id } : {}),
        ...(warnings.length > 0
          ? {
              confirmation_avertissement_ordonnance:
                prescriptionWarningConfirmed,
            }
          : {}),
        articles: buildCounterOrderItems(orderLines, rightLens, leftLens),
        ...(initialPaymentAmount.trim()
          ? {
              paiement_initial: {
                montant: initialPaymentAmount,
                mode_encaissement: initialPaymentMethod,
                cle_idempotence: initialPaymentKey,
              },
            }
          : {}),
      });
      setCreateOrderOpen(false);
      setCreateStep(1);
      chooseOrderClient(null);
      setOrderLines([]);
      setClientFrame({
        nom: "",
        marque: "",
        modele: "",
        reference: "",
        prix_vente: "",
      });
      setInitialPaymentAmount("");
      setInitialPaymentKey("");
      setInventoryQuery("");
      setClientQuery("");
      setCreateError("");
    } catch (reason) {
      setCreateError(errorMessage(reason));
    } finally {
      setCreatingOrder(false);
    }
  }

  async function submitQuickClient() {
    if (!quickClient.prenom.trim() || !quickClient.nom.trim() || !quickClient.telephone.trim()) {
      setCreateError("Le prénom, le nom et le téléphone sont obligatoires.");
      return;
    }
    setCreateError("");
    try {
      const value = await onCreateQuickClient(quickClient);
      const client = asRecord(value);
      if (!client || typeof client.id !== "string") {
        throw new Error("La fiche client n’a pas été retournée par le serveur.");
      }
      chooseOrderClient(client);
      setClientResults((current) => [client, ...current]);
      setClientQuery("");
      setQuickClient({ prenom: "", nom: "", telephone: "" });
      setQuickClientOpen(false);
    } catch (reason) {
      setCreateError(errorMessage(reason));
    }
  }

  async function savePrescriptionWarningMonths() {
    if (!onSavePrescriptionWarningMonths) return;
    if (
      !Number.isInteger(prescriptionWarningMonths) ||
      prescriptionWarningMonths < 1 ||
      prescriptionWarningMonths > 120
    ) {
      setPrescriptionSettingsError("Saisissez une durée entre 1 et 120 mois.");
      return;
    }
    setPrescriptionWarningSaving(true);
    setPrescriptionSettingsError("");
    try {
      await onSavePrescriptionWarningMonths(prescriptionWarningMonths);
      setActivePrescriptionWarningMonths(prescriptionWarningMonths);
      setPrescriptionWarningConfirmed(false);
    } catch (reason) {
      setPrescriptionSettingsError(errorMessage(reason));
    } finally {
      setPrescriptionWarningSaving(false);
    }
  }

  function addClientBroughtFrame() {
    const price = normalizeTndPrice(clientFrame.prix_vente.trim());
    if (
      !clientFrame.nom.trim() ||
      !isValidPositiveTndPrice(price)
    ) {
      setCreateError(
        "Saisissez le nom et un prix de vente supérieur à 0, avec au plus trois décimales (exemple : 26,500).",
      );
      return;
    }
    const frame = {
      ...clientFrame,
      nom: clientFrame.nom.trim(),
      prix_vente: price,
    };
    const stock: Record<string, unknown> = {
      id: "client-brought-frame",
      type_article: "MONTURE",
      marque_reference: frame.reference || frame.nom,
      marque: frame.marque,
      modele: frame.modele,
      reference: frame.reference,
      prix_vente: frame.prix_vente,
    };
    setOrderLines((current) => [
      ...current.filter((line) => !line.clientFrame),
      { stock, quantity: 1, clientFrame: frame },
    ]);
    setCreateError("");
    setClientFrame({
      nom: "",
      marque: "",
      modele: "",
      reference: "",
      prix_vente: "",
    });
  }

  async function openQuickStockForm() {
    setCreateError("");
    try {
      const locations = dataArray(await onLoadInventoryLocations()).filter(
        (location) => location.est_actif !== false,
      );
      if (locations.length === 0) {
        throw new Error("Créez d’abord un emplacement de stock actif.");
      }
      setQuickStockLocations(locations);
      setQuickStock((current) => ({
        ...current,
        emplacement_id: String(locations[0].id ?? ""),
      }));
      setQuickStockOpen(true);
    } catch (reason) {
      setCreateError(errorMessage(reason));
    }
  }

  async function submitQuickStock() {
    if (
      !quickStock.emplacement_id ||
      !isValidPositiveTndPrice(quickStock.prix_vente)
    ) {
      setCreateError(
        "Choisissez un emplacement et saisissez un prix de vente supérieur à 0, avec au plus trois décimales (exemple : 26,500).",
      );
      return;
    }
    setQuickStockSaving(true);
    setCreateError("");
    try {
      const value = await onCreateQuickStock(
        buildQuickStockInput(
          {
            ...quickStock,
            prix_vente: normalizeTndPrice(quickStock.prix_vente),
          },
          crypto.randomUUID(),
        ),
      );
      const stock = asRecord(value);
      if (!stock || typeof stock.id !== "string") {
        throw new Error("La fiche Stock créée n’a pas été retournée par le serveur.");
      }
      if (stock.type_article === "VERRE_VUE") {
        selectCounterLens(stock, "DROIT");
      } else {
        setOrderLines((current) => [...current, { stock, quantity: 1 }]);
      }
      setInventoryResults((current) => [
        stock,
        ...current.filter((item) => item.id !== stock.id),
      ]);
      setQuickStockOpen(false);
      setQuickStock({
        type_article: "MONTURE",
        emplacement_id: quickStock.emplacement_id,
        marque: "",
        modele: "",
        reference: "",
        prix_vente: "",
      });
    } catch (reason) {
      setCreateError(errorMessage(reason));
    } finally {
      setQuickStockSaving(false);
    }
  }

  async function submitPayment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!resourceId) return;
    setSubmitting(true);
    setPaymentError("");
    try {
      await onRecordPayment(resourceId, {
        montant: paymentAmount,
        mode_encaissement: paymentMethod,
        cle_idempotence: paymentKey,
      });
      setPaymentOpen(false);
      setPaymentAmount("");
      setPaymentKey("");
    } catch (reason) {
      setPaymentError(errorMessage(reason));
    } finally {
      setSubmitting(false);
    }
  }

  async function submitRefund(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!resourceId || !refundPayment) return;
    setSubmitting(true);
    setRefundError("");
    const lines = Object.entries(refundQuantities)
      .filter(([, quantity]) => quantity > 0)
      .map(([article_commande_id, quantite]) => ({
        article_commande_id,
        quantite,
      }));
    try {
      await onCreateRefund(resourceId, {
        paiement_id: refundPayment.id,
        montant: refundAmount,
        cle_idempotence: refundKey,
        raison: refundReason,
        retour_physique: refundPhysical,
        ...(refundPhysical ? { lignes_retour: lines } : {}),
      });
      setRefundPayment(null);
      setRefundAmount("");
      setRefundReason("");
      setRefundPhysical(false);
      setRefundQuantities({});
      setRefundKey("");
    } catch (reason) {
      setRefundError(errorMessage(reason));
    } finally {
      setSubmitting(false);
    }
  }

  // If viewing a single order detail
  if (resourceId && orderDetailData) {
    const detail = (orderDetailData ?? {}) as Record<string, unknown>;
    const client = (asRecord(detail.client_magasin) ?? asRecord(detail.utilisateur) ?? {});
    const rawArticles = detail.articles ?? detail.lignes;
    const articles: Array<Record<string, unknown>> = Array.isArray(rawArticles)
      ? (rawArticles as Array<Record<string, unknown>>)
      : [];
    const paiements = Array.isArray(detail.paiements)
      ? (detail.paiements as Array<Record<string, unknown>>)
      : [];
    const remboursements = Array.isArray(detail.remboursements)
      ? (detail.remboursements as Array<Record<string, unknown>>)
      : [];
    const totalPaid = paiements
      .filter((payment) =>
        ["REUSSI", "PARTIELLEMENT_REMBOURSE", "REMBOURSE"].includes(
          String(payment.statut),
        ),
      )
      .reduce((sum, payment) => sum + toMilli(payment.montant), 0);
    const due = Math.max(0, toMilli(detail.total_general) - totalPaid);
    const returnedByArticle = new Map<string, number>();
    for (const refund of remboursements) {
      if (refund.statut !== "REUSSI" || !Array.isArray(refund.retours_physiques)) continue;
      for (const returned of refund.retours_physiques as Array<Record<string, unknown>>) {
        const articleId = String(returned.article_commande_id ?? "");
        returnedByArticle.set(
          articleId,
          (returnedByArticle.get(articleId) ?? 0) + Number(returned.quantite ?? 0),
        );
      }
    }
    const badge = getOrderStatusBadge(detail.statut as string);
    const currency = (detail.devise as string) || "TND";
    const prescriptionSnapshot = asRecord(detail.instantane_ordonnance);
    const prescriptionEyes = Array.isArray(prescriptionSnapshot?.yeux)
      ? prescriptionSnapshot.yeux
          .map(asRecord)
          .filter((eye): eye is Record<string, unknown> => eye !== null)
      : [];

    const current = detail.statut as string;
    const invoice =
      (issuedInvoice?.orderId === resourceId ? issuedInvoice.invoice : null) ??
      asRecord(invoiceData);
    const nextStatusOptions = getOrderStatusTransitions(current);

    return (
      <div className="opt-order-detail-wrap">
        <div className="opt-detail-top-nav">
          <Link className="opt-back-link" href="/optician/orders">
            ← Retour à la liste des commandes
          </Link>
        </div>

        {/* Order Header Card */}
        <div className="opt-card highlight-border">
          <div className="opt-detail-header-flex">
            <div>
              <div className="opt-tag-row">
                <span className="opt-eyebrow-dark">COMMANDE CLIENT</span>
                <span className={`opt-status-pill ${badge.className}`}>{badge.label}</span>
              </div>
              <h2 className="opt-detail-title">
                Commande #{String(detail.numero_commande || detail.id)}
              </h2>
              <p className="opt-detail-date">Passée le {formatDate(detail.cree_le)}</p>
            </div>

            {nextStatusOptions.length > 0 && (
              <div className="opt-detail-action-buttons">
                {nextStatusOptions.map((opt) => (
                  <button
                    key={opt.value}
                    className={`button ${opt.primary ? "primary" : "secondary"}`}
                    disabled={submitting}
                    onClick={async () => {
                      setSubmitting(true);
                      try {
                        await onUpdateStatus(resourceId, opt.value, `Passé à ${opt.value} depuis la vue détaillée`);
                      } finally {
                        setSubmitting(false);
                      }
                    }}
                    type="button"
                  >
                    {submitting ? "Mise à jour…" : opt.label}
                  </button>
                ))}
              </div>
            )}
          </div>
          {invoice && (
            <div className="opt-counter-invoice-strip">
              <span>
                Facture {String(invoice.numero ?? "")} · {String(invoice.mode ?? "TEST")}
              </span>
              {onDownloadInvoice && typeof invoice.id === "string" && (
                <button
                  className="button secondary small"
                  onClick={async () => {
                    setInvoiceActionError("");
                    try {
                      const blob = await onDownloadInvoice(invoice.id as string);
                      const url = URL.createObjectURL(blob);
                      const link = document.createElement("a");
                      link.href = url;
                      link.download = `${String(invoice.numero ?? "facture")}.pdf`;
                      link.click();
                      URL.revokeObjectURL(url);
                    } catch (reason) {
                      setInvoiceActionError(errorMessage(reason));
                    }
                  }}
                  type="button"
                >
                  Télécharger le PDF
                </button>
              )}
            </div>
          )}
          {(!invoice || invoice.mode === "TEST") &&
            canIssueInvoices &&
            onIssueInvoice &&
            Boolean(detail.terminee_le) &&
            detail.statut !== "ANNULE" && (
              <div className="opt-counter-invoice-strip">
                <span>
                  Émission à la remise · {invoice ? "relancer après validation pour obtenir le numéro officiel." : "TEST jusqu’à validation comptable."}
                </span>
                <button
                  className="button primary small"
                  disabled={submitting}
                  onClick={async () => {
                    setSubmitting(true);
                    setInvoiceActionError("");
                    try {
                      const result = await onIssueInvoice(resourceId);
                      const created = asRecord(result);
                      if (!created) throw new Error("La facture n’a pas été retournée.");
                      setIssuedInvoice({ orderId: resourceId, invoice: created });
                    } catch (reason) {
                      setInvoiceActionError(errorMessage(reason));
                    } finally {
                      setSubmitting(false);
                    }
                  }}
                  type="button"
                >
                  {submitting ? "Émission…" : invoice ? "Réévaluer le mode" : "Émettre la facture"}
                </button>
              </div>
            )}
          {invoiceActionError && <p className="notice error" role="alert">{invoiceActionError}</p>}
        </div>

        {prescriptionSnapshot && (
          <div className="opt-card">
            <div className="opt-card-header">
              <h3>Ordonnance liée à la commande</h3>
              <span className="muted">
                {typeof prescriptionSnapshot.prescrit_le === "string"
                  ? `Prescrite le ${formatDate(prescriptionSnapshot.prescrit_le)}`
                  : "Date de prescription manquante"}
              </span>
            </div>
            <div className="opt-card-body-tight">
              {typeof prescriptionSnapshot.expire_le === "string" && (
                <p className="muted">
                  Expiration : {formatDate(prescriptionSnapshot.expire_le)}
                </p>
              )}
              {prescriptionEyes.map((eye) => (
                <p key={String(eye.cote)}>
                  {eye.cote === "DROIT" ? "Œil droit" : "Œil gauche"} · Sphère {String(eye.sphere ?? "—")} · Cylindre {String(eye.cylindre ?? "—")} · Axe {String(eye.axe ?? "—")} · Addition {String(eye.addition ?? "—")} · Écart pupillaire {String(eye.ecart_pupillaire ?? "—")}
                </p>
              ))}
            </div>
          </div>
        )}

        <div className="opt-detail-two-col">
          {/* Left Column: Order Items & Pricing Breakdown */}
          <div className="opt-card">
            <div className="opt-card-header">
              <h3>Articles de la commande ({articles.length})</h3>
            </div>
            <div className="opt-card-body-tight">
              {articles.length > 0 ? (
                <div className="opt-items-table">
                  {articles.map((art, idx) => {
                    const qty = Number(art.quantite ?? 1);
                    const quantityToSupply = Number(
                      art.quantite_a_approvisionner ?? 0,
                    );
                    const hasStockItem = typeof art.stock_id === "string";
                    return (
                      <div key={art.id as string || idx} className="opt-item-row">
                        <div className="opt-item-avatar">
                          <IconOrders height={18} width={18} />
                        </div>
                        <div className="opt-item-info">
                          <div className="opt-item-name">{String(art.instantane_nom_produit || art.titre_produit || art.nom || "Monture / Verres")}</div>
                          <div className="opt-item-sku">
                            Réf. SKU : {String(art.instantane_reference || art.reference_variante || "—")} • Qté : {qty}
                            {!hasStockItem
                              ? <> • Monture apportée par le client · aucune réservation de stock</>
                              : quantityToSupply > 0
                              ? <> • Réservé : {qty - quantityToSupply} • À approvisionner : {quantityToSupply}</>
                              : !["TERMINE", "ANNULE", "REMBOURSE", "PARTIELLEMENT_REMBOURSE"].includes(String(detail.statut))
                                ? <> • Réservé pour cette commande : {qty}</>
                                : null}
                          </div>
                        </div>
                        <div className="opt-item-price">
                          <div className="opt-item-total">{formatCurrency(art.total_ligne, currency)}</div>
                          <div className="opt-item-unit">{formatCurrency(art.prix_unitaire, currency)} / u.</div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="muted opt-pad">Aucun article détaillé disponible.</p>
              )}

              {/* Financial Totals */}
              <div className="opt-totals-box">
                <div className="opt-totals-row">
                  <span>Sous-total articles</span>
                  <span>{formatCurrency(detail.sous_total ?? detail.total_articles, currency)}</span>
                </div>
                {Number(detail.total_remise ?? 0) > 0 && (
                  <div className="opt-totals-row discount">
                    <span>Remise</span>
                    <span>-{formatCurrency(detail.total_remise, currency)}</span>
                  </div>
                )}
                {Number(detail.total_livraison ?? detail.frais_livraison ?? 0) > 0 && (
                  <div className="opt-totals-row">
                    <span>Frais de livraison</span>
                    <span>{formatCurrency(detail.total_livraison ?? detail.frais_livraison, currency)}</span>
                  </div>
                )}
                <div className="opt-totals-row grand-total">
                  <span>Total général</span>
                  <span>{formatCurrency(detail.total_general, currency)}</span>
                </div>
              </div>
            </div>
          </div>

          {/* Right Column: Customer Info & Payments */}
          <div className="opt-col-stack">
            {/* Customer Box */}
            <div className="opt-card">
              <div className="opt-card-header">
                <h3>Coordonnées du client</h3>
              </div>
              <div className="opt-card-body">
                <div className="opt-cust-name">
                  {getNomClient(detail)}
                </div>
                <div className="opt-cust-meta">
                  {client.email ? <p>✉ {String(client.email)}</p> : null}
                  {client.telephone ? <p>☎ {String(client.telephone)}</p> : null}
                </div>
              </div>
            </div>

            {/* Payment Record Box */}
            <div className="opt-card">
              <div className="opt-card-header">
                <h3>Règlement & Paiements</h3>
                <button
                  className="button primary small"
                  disabled={due <= 0}
                  onClick={() => {
                    setPaymentAmount(milliToString(due));
                    setPaymentKey(crypto.randomUUID());
                    setPaymentError("");
                    setPaymentOpen(true);
                  }}
                  type="button"
                >
                  Encaisser
                </button>
              </div>
              <div className="opt-card-body">
                <div className="opt-pay-item">
                  <div className="opt-pay-top">
                    <span className="opt-pay-prov">Solde restant dû</span>
                    <strong className="opt-pay-amount">{formatCurrency(milliToString(due), currency)}</strong>
                  </div>
                </div>
                {paiements.length > 0 ? (
                  paiements.map((p, idx) => (
                    <div key={p.id as string || idx} className="opt-pay-item">
                      <div className="opt-pay-top">
                        <span className="opt-pay-prov">{String(p.mode_encaissement || p.fournisseur || "PAIEMENT")}</span>
                        <span className="opt-pay-amount">{formatCurrency(p.montant, String(p.devise || currency))}</span>
                      </div>
                      <div className="opt-pay-sub">
                        <span>Statut : {String(p.statut)}</span>
                        {p.paye_le ? <span> • Payé le {formatDate(p.paye_le)}</span> : null}
                      </div>
                      {["REUSSI", "PARTIELLEMENT_REMBOURSE"].includes(String(p.statut)) &&
                        typeof p.id === "string" &&
                        (() => {
                          const previousRefunded = Array.isArray(p.remboursements)
                            ? (p.remboursements as Array<Record<string, unknown>>)
                                .filter((refund) => refund.statut === "REUSSI")
                                .reduce((sum, refund) => sum + toMilli(refund.montant), 0)
                            : 0;
                          const refundable = Math.max(0, toMilli(p.montant) - previousRefunded);
                          return refundable > 0 ? (
                            <button
                              className="button secondary small"
                              onClick={() => {
                                setRefundPayment(p);
                                setRefundAmount(milliToString(refundable));
                                setRefundKey(crypto.randomUUID());
                                setRefundError("");
                              }}
                              type="button"
                            >
                              Rembourser
                            </button>
                          ) : null;
                        })()}
                    </div>
                  ))
                ) : (
                  <p className="muted">Paiement au comptoir ou en attente d&apos;encaissement.</p>
                )}
                {remboursements.length > 0 && (
                  <div className="opt-pay-item">
                    <strong>Remboursements</strong>
                    {remboursements.map((refund, idx) => (
                      <div className="opt-pay-sub" key={String(refund.id ?? idx)}>
                        <span>{formatCurrency(refund.montant, String(refund.devise || currency))}</span>
                        <span>{String(refund.statut)}</span>
                        {refund.raison ? <span> · {String(refund.raison)}</span> : null}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
        {paymentOpen && (
          <div className="opt-modal-overlay" role="dialog" aria-modal="true" onClick={() => setPaymentOpen(false)}>
            <form className="opt-modal-card" onSubmit={(event) => void submitPayment(event)} onClick={(event) => event.stopPropagation()}>
              <div className="opt-modal-header">
                <div><h3>Encaisser la commande</h3><p className="opt-modal-sub">Acompte ou règlement du solde restant.</p></div>
                <button className="opt-modal-close" onClick={() => setPaymentOpen(false)} type="button"><IconX height={18} width={18} /></button>
              </div>
              <div className="opt-modal-body">
                {paymentError && <p className="notice error" role="alert">{paymentError}</p>}
                <label className="field">Montant (TND)
                  <input required inputMode="decimal" value={paymentAmount} onChange={(event) => setPaymentAmount(event.target.value)} />
                </label>
                <label className="field">Mode d’encaissement
                  <select value={paymentMethod} onChange={(event) => setPaymentMethod(event.target.value)}>
                    <option value="ESPECES">Espèces</option>
                    <option value="CARTE">Carte</option>
                    <option value="CHEQUE">Chèque</option>
                    <option value="VIREMENT">Virement</option>
                  </select>
                </label>
              </div>
              <div className="opt-modal-footer">
                <button className="button secondary" onClick={() => setPaymentOpen(false)} type="button">Annuler</button>
                <button className="button primary" disabled={submitting} type="submit">{submitting ? "Enregistrement…" : "Confirmer l’encaissement"}</button>
              </div>
            </form>
          </div>
        )}
        {refundPayment && (
          <div className="opt-modal-overlay" role="dialog" aria-modal="true" onClick={() => setRefundPayment(null)}>
            <form className="opt-modal-card" onSubmit={(event) => void submitRefund(event)} onClick={(event) => event.stopPropagation()}>
              <div className="opt-modal-header">
                <div><h3>Rembourser un paiement</h3><p className="opt-modal-sub">Le remboursement et les retours seront enregistrés ensemble.</p></div>
                <button className="opt-modal-close" onClick={() => setRefundPayment(null)} type="button"><IconX height={18} width={18} /></button>
              </div>
              <div className="opt-modal-body">
                {refundError && <p className="notice error" role="alert">{refundError}</p>}
                <label className="field">Montant à rembourser (TND)
                  <input required inputMode="decimal" value={refundAmount} onChange={(event) => setRefundAmount(event.target.value)} />
                </label>
                <label className="field">Motif
                  <textarea value={refundReason} onChange={(event) => setRefundReason(event.target.value)} rows={2} />
                </label>
                <label className="field">
                  <span><input type="checkbox" checked={refundPhysical} onChange={(event) => setRefundPhysical(event.target.checked)} /> Retour physique des articles</span>
                </label>
                {refundPhysical && articles.map((article) => {
                  const articleId = String(article.id ?? "");
                  const available = Math.max(0, Number(article.quantite ?? 0) - (returnedByArticle.get(articleId) ?? 0));
                  if (available === 0 || !article.stock_id) return null;
                  return (
                    <label className="field" key={articleId}>
                      {String(article.instantane_nom_produit ?? "Article")} · quantité à retourner
                      <input
                        type="number"
                        min={0}
                        max={available}
                        value={refundQuantities[articleId] ?? 0}
                        onChange={(event) => setRefundQuantities((current) => ({
                          ...current,
                          [articleId]: Math.min(available, Math.max(0, Number(event.target.value) || 0)),
                        }))}
                      />
                    </label>
                  );
                })}
              </div>
              <div className="opt-modal-footer">
                <button className="button secondary" onClick={() => setRefundPayment(null)} type="button">Annuler</button>
                <button
                  className="button primary"
                  disabled={submitting || (refundPhysical && !Object.values(refundQuantities).some((quantity) => quantity > 0))}
                  type="submit"
                >
                  {submitting ? "Enregistrement…" : "Confirmer le remboursement"}
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    );
  }

  // Orders List
  const rawList = Array.isArray(ordersData)
    ? ordersData
    : (ordersData as Record<string, unknown>)?.data && Array.isArray((ordersData as Record<string, unknown>).data)
      ? ((ordersData as Record<string, unknown>).data as Array<Record<string, unknown>>)
      : [];
  const response = asRecord(ordersData);
  const statusCounts = asRecord(response?.compteurs_statut) ?? {};
  const totalResults = Number(asRecord(response?.meta)?.total ?? rawList.length);
  const allStatusCount = Object.values(statusCounts).reduce<number>(
    (total, count) => total + Number(count ?? 0),
    0,
  );

  const statusTabs = [
    { value: "", label: "Toutes" },
    { value: "EN_ATTENTE_PAIEMENT", label: "En attente" },
    { value: "EN_ATTENTE_APPROVISIONNEMENT", label: "À approvisionner" },
    { value: "PAYE", label: "Payées" },
    { value: "CONFIRME", label: "Confirmées" },
    { value: "EN_TRAITEMENT", label: "En préparation" },
    { value: "PRET_A_RETIRER", label: "Prêtes au retrait" },
    { value: "EXPEDIE", label: "Expédiées" },
    { value: "TERMINE", label: "Terminées" },
    { value: "ANNULE", label: "Annulées" },
    { value: "REMBOURSE", label: "Remboursées" },
    { value: "PARTIELLEMENT_REMBOURSE", label: "Partiellement remboursées" },
  ];
  const hasActiveFilters = Boolean(
    filters.search ||
      filters.status ||
      filters.type ||
      filters.from ||
      filters.to ||
      filters.tri,
  );
  const selectedPrescription = clientPrescriptions.find(
    (prescription) => prescription.id === selectedPrescriptionId,
  );
  const selectedPrescriptionWarnings = selectedPrescription
    ? getPrescriptionWarnings(
        selectedPrescription,
        activePrescriptionWarningMonths,
      )
    : [];

  return (
    <div className="opt-orders-page">
      {/* Top Filter and Search Bar */}
      <div className="opt-card">
        <div className="opt-filter-bar">
          <div className="opt-search-input-wrap">
            <IconSearch className="opt-search-icon" height={16} width={16} />
            <input
              aria-label="Rechercher dans les commandes"
              className="opt-search-input"
              maxLength={100}
              ref={searchInputRef}
              value={localSearch}
              onChange={(e) => updateLocalSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  commitSearch("push");
                }
              }}
              placeholder="Rechercher : n° de commande, nom, téléphone, e-mail, référence..."
            />
            {localSearch && (
              <button
                aria-label="Effacer la recherche"
                className="opt-search-clear"
                onClick={() => {
                  updateLocalSearch("");
                  searchDebouncerRef.current?.cancel();
                  onFilterChange({ ...filters, search: "" }, "push");
                }}
                type="button"
              >
                <IconX height={14} width={14} />
              </button>
            )}
          </div>

          <button
            className="button primary"
            onClick={() => commitSearch("push")}
            type="button"
          >
            Filtrer
          </button>
        </div>
        <div className="opt-filter-selects">
          <select
            aria-label="Filtrer les commandes par type"
            value={filters.type}
            onChange={(event) =>
              commitFilters({ ...filters, type: event.target.value }, "push")
            }
          >
            <option value="">Tous les types</option>
            <option value="payees">Commandes payées</option>
            <option value="a_preparer">À préparer</option>
          </select>
          <label className="opt-order-date-filter">
            <span>Du</span>
            <input
              aria-label="Date de début"
              type="date"
              value={filters.from}
              onChange={(event) =>
                commitFilters({ ...filters, from: event.target.value }, "push")
              }
            />
          </label>
          <label className="opt-order-date-filter">
            <span>Au</span>
            <input
              aria-label="Date de fin"
              type="date"
              value={filters.to}
              onChange={(event) =>
                commitFilters({ ...filters, to: event.target.value }, "push")
              }
            />
          </label>
          <select
            aria-label="Trier les commandes"
            value={filters.tri}
            onChange={(event) =>
              commitFilters({ ...filters, tri: event.target.value }, "push")
            }
          >
            <option value="">Tri par défaut</option>
            <option value="pertinence">Pertinence</option>
            <option value="date">Date récente</option>
          </select>
          {hasActiveFilters && (
            <button
              className="button secondary"
              onClick={() => {
                updateLocalSearch("");
                searchDebouncerRef.current?.cancel();
                onFilterChange(
                  {
                    search: "",
                    status: "",
                    type: "",
                    from: "",
                    to: "",
                    tri: "",
                  },
                  "push",
                );
              }}
              type="button"
            >
              Réinitialiser
            </button>
          )}
        </div>

        {/* Quick Status Chips */}
        <div className="opt-status-tabs">
          {statusTabs.map((tab) => {
            const active = filters.status === tab.value;
            const count = tab.value
              ? Number(statusCounts[tab.value] ?? 0)
              : allStatusCount;
            return (
              <button
                key={tab.value}
                className={`opt-tab-pill ${active ? "active" : ""}`}
                onClick={() =>
                  commitFilters({
                    ...filters,
                    status: tab.value,
                  }, "push")
                }
                type="button"
              >
                {tab.label} <span className="opt-tab-count">{count}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Orders List / Cards */}
      <div className="opt-card">
        <div className="opt-card-header">
          <div>
            <h3>Commandes de la boutique ({totalResults})</h3>
            <p className="opt-card-sub">Suivi des commandes passées auprès de votre magasin</p>
          </div>
          <button className="button primary" onClick={openCounterOrder} type="button">
            Nouvelle commande comptoir
          </button>
        </div>

        <div className="opt-card-body-tight">
          {isLoading && (
            <p className="opt-order-search-results" role="status">
              {filters.search ? "Recherche en cours…" : "Chargement des commandes…"}
            </p>
          )}
          {filters.search && !isLoading && (
            <p className="opt-order-search-results" role="status">
              {totalResults} résultat{totalResults === 1 ? "" : "s"} pour « {filters.search} »
            </p>
          )}
          {isLoading ? (
            <div className="opt-order-grid" aria-label="Chargement des commandes" aria-busy="true">
              {Array.from({ length: 4 }, (_, index) => (
                <div className="opt-order-skeleton" key={index}>
                  <span />
                  <span />
                  <span />
                </div>
              ))}
            </div>
          ) : rawList.length > 0 ? (
            <div className="opt-order-grid">
              {rawList.map((ord) => {
                const badge = getOrderStatusBadge(ord.statut as string);
                const storeClient = asRecord(ord.client_magasin);
                const user = asRecord(ord.utilisateur);
                const total = formatCurrency(ord.total_general, (ord.devise as string) || "TND");
                const phone = storeClient?.telephone ?? user?.telephone;
                const articles = Array.isArray(ord.articles) ? ord.articles.length : 0;
                const orderNumber = String(ord.numero_commande || ord.id);

                return (
                  <div key={ord.id as string} className="opt-order-card">
                    <div className="opt-order-card-header">
                      <div>
                        <span className="opt-order-ref">
                          Commande <span>#</span>{highlightOrderSearch(orderNumber, filters.search)}
                        </span>
                        <div className="opt-order-date">{formatDate(ord.cree_le)}</div>
                      </div>
                      <span className={`opt-status-pill ${badge.className}`}>{badge.label}</span>
                    </div>

                    <div className="opt-order-card-body">
                      <div className="opt-order-client-line">
                        {storeClient?.id ? (
                          <Link className="opt-client-name" href={`/optician/customers/${storeClient.id}`}>
                            {highlightOrderSearch(getNomClient(ord), filters.search)}
                          </Link>
                        ) : (
                          <span className="opt-client-name">
                            {highlightOrderSearch(getNomClient(ord), filters.search)}
                          </span>
                        )}
                      </div>
                      <div className="opt-order-client-meta">
                        {typeof phone === "string" && phone && (
                          <span>Tél. {phone}</span>
                        )}
                        <span>{articles} article{articles === 1 ? "" : "s"}</span>
                      </div>

                      <div className="opt-order-card-pricing">
                        <span className="opt-total-label">Montant total</span>
                        <span className="opt-total-val">{total}</span>
                      </div>
                    </div>

                    <div className="opt-order-card-actions">
                      <button
                        className="button secondary small"
                        onClick={() => {
                          setModalOrderId(ord.id as string);
                          setTargetOrderRef(String(ord.numero_commande || ord.id));
                          const status = String(ord.statut || "EN_TRAITEMENT");
                          setCurrentOrderStatus(status);
                          setTargetStatus(
                            getOrderStatusTransitions(status)[0]?.value ?? "",
                          );
                          setTargetNote("");
                        }}
                        type="button"
                      >
                        Changer statut
                      </button>
                      <Link className="button primary small" href={`/optician/orders/${ord.id}`}>
                        Voir détails <IconArrowRight height={12} width={12} />
                      </Link>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="opt-empty-state">
              <IconOrders height={36} width={36} />
              <h4>
                {filters.search
                  ? `Aucune commande pour « ${filters.search} »`
                  : "Aucune commande trouvée"}
              </h4>
              <p>Aucune commande ne correspond aux filtres actuels.</p>
              {filters.search && (
                <button
                  className="button secondary"
                  onClick={() => {
                    updateLocalSearch("");
                    searchDebouncerRef.current?.cancel();
                    onFilterChange({ ...filters, search: "" }, "push");
                  }}
                  type="button"
                >
                  Effacer la recherche
                </button>
              )}
              {filters.status && (
                <button
                  className="button secondary"
                  onClick={() =>
                    onFilterChange({ ...filters, status: "" }, "push")
                  }
                  type="button"
                >
                  Retirer le filtre de statut
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Modal: Quick Update Order Status */}
      {modalOrderId && (
        <div className="opt-modal-overlay" onClick={() => setModalOrderId(null)} role="dialog" aria-modal="true">
          <div className="opt-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="opt-modal-header">
              <div className="opt-modal-title-wrap">
                <div className="opt-icon-bubble">
                  <IconClock height={18} width={18} />
                </div>
                <div>
                  <h3>Modifier le statut de la commande</h3>
                  <p className="opt-modal-sub">Commande #{targetOrderRef.slice(0, 12)}</p>
                </div>
              </div>
              <button className="opt-modal-close" onClick={() => setModalOrderId(null)} type="button">
                <IconX height={18} width={18} />
              </button>
            </div>

            <div className="opt-modal-body">
              <div className="field">
                <span>Nouveau statut de la commande</span>
                <select
                  value={targetStatus}
                  onChange={(e) => setTargetStatus(e.target.value)}
                >
                  {getOrderStatusTransitions(currentOrderStatus).length === 0 ? (
                    <option value="">Aucune transition disponible</option>
                  ) : (
                    getOrderStatusTransitions(currentOrderStatus).map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))
                  )}
                </select>
                <small>
                  {getOrderStatusTransitions(currentOrderStatus).length === 0
                    ? "Aucune transition n’est disponible pour ce statut."
                    : "Seules les transitions autorisées sont proposées."}
                </small>
              </div>

              <div className="field">
                <span>Note ou motif de transition (facultatif)</span>
                <textarea
                  value={targetNote}
                  onChange={(e) => setTargetNote(e.target.value)}
                  placeholder="Ex. : verres montés et contrôlés, monture prête à être essayée."
                  rows={2}
                />
              </div>
            </div>

            <div className="opt-modal-footer">
              <button
                className="button secondary"
                onClick={() => setModalOrderId(null)}
                type="button"
              >
                Annuler
              </button>
              <button
                className="button primary"
                disabled={
                  submitting ||
                  !getOrderStatusTransitions(currentOrderStatus).some(
                    (option) => option.value === targetStatus,
                  )
                }
                onClick={async () => {
                  setSubmitting(true);
                  try {
                    await onUpdateStatus(modalOrderId, targetStatus, targetNote);
                    setModalOrderId(null);
                  } finally {
                    setSubmitting(false);
                  }
                }}
                type="button"
              >
                {submitting
                  ? "Enregistrement…"
                  : "Confirmer le statut"}
              </button>
            </div>
          </div>
        </div>
      )}
      {createOrderOpen && (
        <div className="opt-modal-overlay" onClick={() => setCreateOrderOpen(false)} role="dialog" aria-modal="true">
          <form className="opt-modal-card" onSubmit={(event) => void submitCounterOrder(event)} onClick={(event) => event.stopPropagation()}>
            <div className="opt-modal-header">
              <div>
                <h3>Nouvelle commande comptoir</h3>
                <p className="opt-modal-sub">Étape {createStep} sur 3 · Client, produits et règlement.</p>
              </div>
              <button className="opt-modal-close" onClick={() => setCreateOrderOpen(false)} type="button">
                <IconX height={18} width={18} />
              </button>
            </div>
            <div className="opt-modal-body">
              {createError && <p className="notice error" role="alert">{createError}</p>}
              {createStep === 1 && (
                <div className="field">
                  <span>Client</span>
                  {selectedClient ? (
                    <div className="selected-order-client">
                      <strong>{getNomClient({ client_magasin: selectedClient })}</strong>
                      {typeof selectedClient.telephone === "string" && <span>{selectedClient.telephone}</span>}
                      <button className="button secondary small" onClick={() => chooseOrderClient(null)} type="button">Changer</button>
                    </div>
                  ) : (
                    <>
                      <input value={clientQuery} onChange={(event) => setClientQuery(event.target.value)} placeholder="Rechercher par nom ou téléphone" />
                      <div className="order-search-results">
                        {clientResults.map((client) => (
                          <button key={String(client.id)} onClick={() => chooseOrderClient(client)} type="button">
                            <strong>{getNomClient({ client_magasin: client })}</strong>
                            <span>{String(client.telephone ?? client.email ?? "")}</span>
                          </button>
                        ))}
                      </div>
                      <button className="button secondary small" onClick={() => setQuickClientOpen((open) => !open)} type="button">
                        + Nouveau client
                      </button>
                      {quickClientOpen && (
                        <div className="quick-order-client">
                          <label>Prénom<input required value={quickClient.prenom} onChange={(event) => setQuickClient({ ...quickClient, prenom: event.target.value })} /></label>
                          <label>Nom<input required value={quickClient.nom} onChange={(event) => setQuickClient({ ...quickClient, nom: event.target.value })} /></label>
                          <label>Téléphone<input required value={quickClient.telephone} onChange={(event) => setQuickClient({ ...quickClient, telephone: event.target.value })} /></label>
                          <button className="button secondary" onClick={() => void submitQuickClient()} type="button">Créer et sélectionner</button>
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}
              {createStep === 1 && selectedClient && (
                <div className="opt-col-stack">
                  {canConfigurePrescriptionWarning && (
                    <div className="quick-order-client">
                      <strong>Ordonnances</strong>
                      <label>
                        Avertir si l’ordonnance date de plus de (mois)
                        <input
                          type="number"
                          min={1}
                          max={120}
                          value={prescriptionWarningMonths}
                          onChange={(event) => {
                            setPrescriptionWarningMonths(Number(event.target.value));
                            setPrescriptionWarningConfirmed(false);
                          }}
                        />
                      </label>
                      <button
                        className="button secondary small"
                        disabled={prescriptionWarningSaving || !onSavePrescriptionWarningMonths}
                        onClick={() => void savePrescriptionWarningMonths()}
                        type="button"
                      >
                        {prescriptionWarningSaving ? "Enregistrement…" : "Enregistrer le seuil"}
                      </button>
                      {prescriptionSettingsError && (
                        <p className="notice error" role="alert">{prescriptionSettingsError}</p>
                      )}
                    </div>
                  )}
                  {canViewPrescriptionData ? (
                    <label className="field">
                      Ordonnance (obligatoire pour les verres correcteurs)
                      <select
                        value={selectedPrescriptionId}
                        onChange={(event) => {
                          setSelectedPrescriptionId(event.target.value);
                          setPrescriptionWarningConfirmed(false);
                        }}
                      >
                        <option value="">Sans ordonnance — solaires / accessoires</option>
                        {clientPrescriptions.map((prescription) => (
                          <option key={String(prescription.id)} value={String(prescription.id)}>
                            {String(prescription.titre || "Ordonnance")} ·{" "}
                            {typeof prescription.prescrit_le === "string"
                              ? formatDate(prescription.prescrit_le)
                              : "date manquante"}
                          </option>
                        ))}
                      </select>
                      {prescriptionsLoading && <small role="status">Chargement des ordonnances…</small>}
                      {prescriptionsError && <p className="notice error" role="alert">{prescriptionsError}</p>}
                    </label>
                  ) : (
                    <p className="muted">
                      La création de verres correcteurs nécessite l’autorisation de consulter les données d’ordonnance.
                    </p>
                  )}
                  {selectedPrescription && (
                    <div className="quick-order-client">
                      <strong>Correction enregistrée sur l’ordonnance</strong>
                      {Array.isArray(selectedPrescription.yeux) &&
                        selectedPrescription.yeux.map((eyeValue) => {
                          const eye = asRecord(eyeValue);
                          if (!eye) return null;
                          return (
                            <p key={String(eye.cote)}>
                              {eye.cote === "DROIT" ? "OD" : "OG"} · Sphère {String(eye.sphere ?? "—")} · Cylindre {String(eye.cylindre ?? "—")} · Axe {String(eye.axe ?? "—")} · Addition {String(eye.addition ?? "—")} · Écart pupillaire {String(eye.ecart_pupillaire ?? "—")}
                            </p>
                          );
                        })}
                    </div>
                  )}
                  {selectedPrescription && selectedPrescriptionWarnings.length > 0 && (
                    <div className="notice warning" role="alert">
                      <strong>Avertissement à confirmer</strong>
                      <ul>
                        {selectedPrescriptionWarnings.includes("DATE_MANQUANTE") && (
                          <li>La date de prescription est manquante.</li>
                        )}
                        {selectedPrescriptionWarnings.includes("ANCIENNE") && (
                          <li>L’ordonnance dépasse le seuil de {prescriptionWarningMonths} mois.</li>
                        )}
                        {selectedPrescriptionWarnings.includes("EXPIREE") && (
                          <li>L’ordonnance est expirée. La vente reste possible après confirmation.</li>
                        )}
                      </ul>
                      <label>
                        <input
                          type="checkbox"
                          checked={prescriptionWarningConfirmed}
                          onChange={(event) =>
                            setPrescriptionWarningConfirmed(event.target.checked)
                          }
                        />
                        J’ai vérifié l’ordonnance et confirme la poursuite de la vente.
                      </label>
                    </div>
                  )}
                </div>
              )}
              {createStep === 2 && (
                <div className="field">
                  <span>Produits</span>
                  <div className="quick-order-client">
                    <strong>Monture apportée par le client</strong>
                    <p className="muted">Cette ligne est facturée au prix saisi et ne réserve ni ne modifie le stock.</p>
                    <label>
                      Désignation
                      <input
                        maxLength={200}
                        value={clientFrame.nom}
                        onChange={(event) =>
                          setClientFrame((current) => ({
                            ...current,
                            nom: event.target.value,
                          }))
                        }
                      />
                    </label>
                    <label>
                      Marque (facultative)
                      <input
                        maxLength={120}
                        value={clientFrame.marque}
                        onChange={(event) =>
                          setClientFrame((current) => ({
                            ...current,
                            marque: event.target.value,
                          }))
                        }
                      />
                    </label>
                    <label>
                      Modèle (facultatif)
                      <input
                        maxLength={120}
                        value={clientFrame.modele}
                        onChange={(event) =>
                          setClientFrame((current) => ({
                            ...current,
                            modele: event.target.value,
                          }))
                        }
                      />
                    </label>
                    <label>
                      Référence (facultative)
                      <input
                        maxLength={100}
                        value={clientFrame.reference}
                        onChange={(event) =>
                          setClientFrame((current) => ({
                            ...current,
                            reference: event.target.value,
                          }))
                        }
                      />
                    </label>
                    <label>
                      Prix de vente (TND)
                      <input
                        inputMode="decimal"
                        value={clientFrame.prix_vente}
                        onChange={(event) =>
                          setClientFrame((current) => ({
                            ...current,
                            prix_vente: event.target.value,
                          }))
                        }
                      />
                    </label>
                    <button
                      className="button secondary small"
                      disabled={orderLines.some((line) => Boolean(line.clientFrame))}
                      onClick={addClientBroughtFrame}
                      type="button"
                    >
                      Ajouter la monture
                    </button>
                  </div>
                  <input
                    aria-label="Rechercher un produit par marque, modèle, référence, couleur ou code-barres"
                    value={inventoryQuery}
                    onChange={(event) => {
                      const query = event.target.value;
                      inventorySearchGenerationRef.current += 1;
                      setInventoryQuery(query);
                      setInventoryResults([]);
                      setInventorySearchError("");
                      setInventorySearchLoading(Boolean(query.trim()));
                    }}
                    placeholder="Rechercher : marque, modèle, référence, couleur, code-barres…"
                  />
                  {canCreateStock && (
                    <button
                      className="button secondary small"
                      disabled={quickStockSaving}
                      onClick={() => void openQuickStockForm()}
                      type="button"
                    >
                      Créer une fiche Stock à quantité 0
                    </button>
                  )}
                  {quickStockOpen && (
                    <div className="quick-order-client">
                      <strong>Nouvelle fiche Stock</strong>
                      <p className="muted">
                        La fiche sera créée avec une quantité initiale de 0, puis ajoutée à cette commande.
                      </p>
                      <label>
                        Type d’article
                        <select
                          onChange={(event) =>
                            setQuickStock((current) => ({
                              ...current,
                              type_article: event.target.value,
                            }))
                          }
                          value={quickStock.type_article}
                        >
                          <option value="MONTURE">Monture</option>
                          <option value="VERRE_VUE">Verres de vue</option>
                          <option value="VERRE_SOLEIL">Verres solaires</option>
                          <option value="LENTILLE">Lentilles</option>
                        </select>
                      </label>
                      <label>
                        Emplacement
                        <select
                          onChange={(event) =>
                            setQuickStock((current) => ({
                              ...current,
                              emplacement_id: event.target.value,
                            }))
                          }
                          value={quickStock.emplacement_id}
                        >
                          {quickStockLocations.map((location) => (
                            <option key={String(location.id)} value={String(location.id)}>
                              {String(location.nom ?? "Emplacement")}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label>
                        Marque (facultative)
                        <input
                          maxLength={120}
                          onChange={(event) =>
                            setQuickStock((current) => ({
                              ...current,
                              marque: event.target.value,
                            }))
                          }
                          value={quickStock.marque}
                        />
                      </label>
                      <label>
                        Modèle (facultatif)
                        <input
                          maxLength={120}
                          onChange={(event) =>
                            setQuickStock((current) => ({
                              ...current,
                              modele: event.target.value,
                            }))
                          }
                          value={quickStock.modele}
                        />
                      </label>
                      <label>
                        Référence (facultative)
                        <input
                          maxLength={160}
                          onChange={(event) =>
                            setQuickStock((current) => ({
                              ...current,
                              reference: event.target.value,
                            }))
                          }
                          value={quickStock.reference}
                        />
                      </label>
                      <label>
                        Prix de vente (TND)
                        <input
                          inputMode="decimal"
                          onChange={(event) =>
                            setQuickStock((current) => ({
                              ...current,
                              prix_vente: event.target.value,
                            }))
                          }
                          placeholder="26,500"
                          value={quickStock.prix_vente}
                        />
                      </label>
                      <div className="header-actions">
                        <button
                          className="button secondary small"
                          disabled={quickStockSaving}
                          onClick={() => setQuickStockOpen(false)}
                          type="button"
                        >
                          Fermer
                        </button>
                        <button
                          className="button primary small"
                          disabled={quickStockSaving}
                          onClick={() => void submitQuickStock()}
                          type="button"
                        >
                          {quickStockSaving ? "Création…" : "Créer et ajouter"}
                        </button>
                      </div>
                    </div>
                  )}
                  {inventorySearchLoading && (
                    <p className="muted" role="status">
                      Recherche des produits…
                    </p>
                  )}
                  {inventorySearchError && (
                    <p className="notice error" role="alert">
                      {inventorySearchError}{" "}
                      <button
                        className="button secondary small"
                        onClick={() => {
                          inventorySearchGenerationRef.current += 1;
                          setInventoryResults([]);
                          setInventorySearchError("");
                          setInventorySearchLoading(true);
                          setInventorySearchRetry((retry) => retry + 1);
                        }}
                        type="button"
                      >
                        Réessayer
                      </button>
                    </p>
                  )}
                  {inventoryQuery.trim() &&
                    !inventorySearchLoading &&
                    !inventorySearchError &&
                    inventoryResults.length === 0 && (
                      <p className="muted" role="status">
                        Aucun produit trouvé pour « {inventoryQuery.trim()} ».
                      </p>
                    )}
                  <div className="order-search-results">
                    {inventoryResults.map((stock) => {
                      const available = Number(stock.quantite_disponible ?? 0) - Number(stock.quantite_reservee ?? 0);
                      const requiresPrescription = stock.type_article === "VERRE_VUE";
                      const alreadyAdded =
                        !requiresPrescription &&
                        orderLines.some((line) => line.stock.id === stock.id);
                      const hasPrice = stock.prix_vente !== null && stock.prix_vente !== undefined;
                      const identity = formatOrderStockIdentity(stock);
                      const blockedPrescription =
                        requiresPrescription &&
                        (!canViewPrescriptionData || !selectedPrescriptionId);
                      if (requiresPrescription) {
                        return (
                          <div className="order-line-row" key={String(stock.id)}>
                            <span className="order-search-product">
                              <strong>{identity.title}</strong>
                              {identity.details && <small>{identity.details}</small>}
                              <small>
                                {blockedPrescription
                                  ? "Ordonnance requise"
                                  : available > 0
                                    ? `${available} disponible(s)`
                                    : "À commander"}{" "}
                                · {hasPrice ? formatCurrency(stock.prix_vente, "TND") : "Prix à renseigner"}
                              </small>
                            </span>
                            <button
                              className="button secondary small"
                              disabled={!hasPrice || blockedPrescription}
                              onClick={() => selectCounterLens(stock, "DROIT")}
                              type="button"
                            >
                              Choisir OD
                            </button>
                            <button
                              className="button secondary small"
                              disabled={!hasPrice || blockedPrescription}
                              onClick={() => selectCounterLens(stock, "GAUCHE")}
                              type="button"
                            >
                              Choisir OG
                            </button>
                          </div>
                        );
                      }
                      return (
                        <button key={String(stock.id)} disabled={alreadyAdded || !hasPrice} onClick={() => setOrderLines((current) => [...current, { stock, quantity: 1 }])} type="button">
                          <span className="order-search-product">
                            <strong>{identity.title}</strong>
                            {identity.details && <small>{identity.details}</small>}
                          </span>
                          <span>
                            {available > 0 ? `${available} disponible(s)` : "À commander"}{" "}
                            · {hasPrice ? formatCurrency(stock.prix_vente, "TND") : "Prix à renseigner"}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  {renderLensSelection("DROIT", rightLens)}
                  {renderLensSelection("GAUCHE", leftLens)}
                  {orderLines.map(({ stock, quantity, clientFrame: frame }) => (
                    <div className="order-line-row" key={String(stock.id)}>
                      <span>
                        {frame
                          ? `Monture apportée · ${String(stock.marque_reference ?? "Monture")}`
                          : formatOrderStockIdentity(stock).title}
                      </span>
                      <span>{formatCurrency(stock.prix_vente, "TND")}</span>
                      <input aria-label="Quantité" min={1} type="number" disabled={Boolean(frame)} value={quantity} onChange={(event) => {
                        const nextQuantity = Math.max(1, Math.floor(Number(event.target.value) || 1));
                        setOrderLines((current) => current.map((line) => line.stock.id === stock.id ? { ...line, quantity: nextQuantity } : line));
                      }} />
                      <button className="button secondary small" onClick={() => setOrderLines((current) => current.filter((line) => line.stock.id !== stock.id))} type="button">Retirer</button>
                    </div>
                  ))}
                </div>
              )}
              {createStep === 3 && (
                <div className="opt-col-stack">
                  <div className="opt-pay-item">
                    <span>Client : <strong>{getNomClient({ client_magasin: selectedClient })}</strong></span>
                    {rightLens && (
                      <div className="opt-pay-sub">
                        <span>Verre OD · {formatOrderStockIdentity(rightLens.stock).title}</span>
                        <span>{formatCurrency(rightLens.stock.prix_vente, "TND")}</span>
                      </div>
                    )}
                    {leftLens && (
                      <div className="opt-pay-sub">
                        <span>Verre OG · {formatOrderStockIdentity(leftLens.stock).title}</span>
                        <span>{formatCurrency(leftLens.stock.prix_vente, "TND")}</span>
                      </div>
                    )}
                    {orderLines.map(({ stock, quantity, clientFrame: frame }) => (
                      <div className="opt-pay-sub" key={String(stock.id)}>
                        <span>
                          {frame
                            ? `Monture apportée · ${String(stock.marque_reference ?? "Monture")}`
                            : formatOrderStockIdentity(stock).title} × {quantity}
                        </span>
                        <span>{formatCurrency(milliToString(toMilli(stock.prix_vente) * quantity), "TND")}</span>
                      </div>
                    ))}
                    <strong>Total : {formatCurrency(milliToString(
                      orderLines.reduce((sum, line) => sum + toMilli(line.stock.prix_vente) * line.quantity, 0) +
                      (rightLens ? toMilli(rightLens.stock.prix_vente) : 0) +
                      (leftLens ? toMilli(leftLens.stock.prix_vente) : 0),
                    ), "TND")}</strong>
                  </div>
                  <label className="field">Acompte initial (facultatif, TND)
                    <input inputMode="decimal" value={initialPaymentAmount} onChange={(event) => setInitialPaymentAmount(event.target.value)} placeholder="0.000" />
                  </label>
                  {initialPaymentAmount.trim() && (
                    <label className="field">Mode d’encaissement
                      <select value={initialPaymentMethod} onChange={(event) => setInitialPaymentMethod(event.target.value)}>
                        <option value="ESPECES">Espèces</option>
                        <option value="CARTE">Carte</option>
                        <option value="CHEQUE">Chèque</option>
                        <option value="VIREMENT">Virement</option>
                      </select>
                    </label>
                  )}
                </div>
              )}
            </div>
            <div className="opt-modal-footer">
              <button className="button secondary" onClick={() => setCreateOrderOpen(false)} type="button">Annuler</button>
              {createStep > 1 && (
                <button className="button secondary" onClick={() => setCreateStep((step) => step - 1)} type="button">Retour</button>
              )}
              {createStep < 3 ? (
                <button
                  className="button primary"
                  disabled={
                    (createStep === 1 &&
                      (!selectedClient ||
                        (selectedPrescriptionWarnings.length > 0 &&
                          !prescriptionWarningConfirmed))) ||
                    (createStep === 2 &&
                      ((orderLines.length === 0 && !rightLens && !leftLens) ||
                        ((Boolean(rightLens) || Boolean(leftLens)) &&
                          !selectedPrescriptionId) ||
                        (Boolean(selectedPrescriptionId) &&
                          !rightLens &&
                          !leftLens)))
                  }
                  onClick={() => {
                    if (createStep === 2) setInitialPaymentKey(crypto.randomUUID());
                    setCreateStep((step) => step + 1);
                  }}
                  type="button"
                >
                  Suivant
                </button>
              ) : (
                <button className="button primary" disabled={creatingOrder || (initialPaymentAmount.trim() !== "" && !initialPaymentKey)} type="submit">
                  {creatingOrder ? "Création…" : "Créer la commande"}
                </button>
              )}
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function dataArray(value: unknown): Array<Record<string, unknown>> {
  const record = asRecord(value);
  return Array.isArray(record?.data)
    ? record.data.filter((item): item is Record<string, unknown> => asRecord(item) !== null)
    : [];
}

function errorMessage(reason: unknown): string {
  return reason instanceof Error ? reason.message : "La requête a échoué.";
}

function toMilli(value: unknown): number {
  const text = String(value ?? "0");
  if (!/^\d+(\.\d{1,3})?$/.test(text)) return 0;
  const [whole, fraction = ""] = text.split(".");
  return Number(whole) * 1000 + Number(fraction.padEnd(3, "0"));
}

function milliToString(value: number): string {
  const rounded = Math.max(0, Math.trunc(value));
  return `${Math.floor(rounded / 1000)}.${String(rounded % 1000).padStart(3, "0")}`;
}
