"use client";

import { Fragment, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Image from "next/image";
import Link from "next/link";
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  MoreHorizontal,
  Pencil,
  XCircle,
  Glasses,
  Sun,
  Eye,
  CircleDot,
} from "lucide-react";
import type {
  CatalogueImageSearch,
  CatalogueImageSuggestion,
  CatalogueImageSuggestionsResponse,
  ExternalImageSearchResponse,
  ExternalImageSuggestion,
  FrameImageUploadInput,
  FrameImageUploadResult,
  PrivateFrameImageSuggestion,
} from "../../../services/catalogue.service";
import { formatCurrency, formatDate, getMovementTypeBadge } from "./formatters";
import type { InventoryFilters } from "../../../services/inventory.service";
import {
  formaterDimensions,
  normalizeMontureSearch,
  parseReferenceMonture,
  tokenizeMontureSearch,
} from "../../../services/monture-identity";
import {
  formatInventoryPower,
  optimisticReceiveQuantity,
  readInventoryViewState,
  writeInventoryViewState,
  type InventoryViewState,
} from "./inventory-view-state";
import {
  canCreateWithSelectedImage,
  canSubmitStockForm,
  calculateStockMargin,
  getStockTypeFields,
  isValidLensPower,
  safeImageSearchError,
  stepLensPower,
} from "./stock-creation-utils";
import { stockUnitLabelForType, type StockArticleType } from "./stock-units";
import {
  IconInventory,
  IconPlus,
  IconSearch,
  IconClock,
  IconX,
  IconAlertCircle,
} from "../ui/Icons";

async function prepareFrameImage(
  image: File,
  zoom: number,
  horizontalFocus: number,
  verticalFocus: number,
): Promise<File> {
  if (typeof createImageBitmap !== "function") {
    throw new Error("La préparation d’image n’est pas disponible dans ce navigateur.");
  }
  const bitmap = await createImageBitmap(image);
  try {
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Impossible de préparer cette image.");
    const drawWidth = width * Math.max(1, zoom);
    const drawHeight = height * Math.max(1, zoom);
    const offsetX = -(drawWidth - width) * Math.max(0, Math.min(100, horizontalFocus)) / 100;
    const offsetY = -(drawHeight - height) * Math.max(0, Math.min(100, verticalFocus)) / 100;
    context.drawImage(bitmap, offsetX, offsetY, drawWidth, drawHeight);
    let blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (result) =>
          result
            ? resolve(result)
            : reject(new Error("Impossible de préparer cette image.")),
        "image/webp",
        0.84,
      );
    });
    if (blob.type !== "image/webp") {
      blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (result) =>
            result
              ? resolve(result)
              : reject(new Error("Impossible de préparer cette image.")),
          "image/jpeg",
          0.84,
        );
      });
    }
    const type = blob.type === "image/webp" ? "image/webp" : "image/jpeg";
    const extension = type === "image/webp" ? "webp" : "jpg";
    return new File([blob], `monture.${extension}`, { type });
  } finally {
    bitmap.close();
  }
}

interface OpticianInventoryProps {
  userId?: string;
  inventoryData: unknown;
  onSearchInventory?: (
    page: number,
    filters: InventoryFilters,
    signal?: AbortSignal,
  ) => Promise<unknown>;
  onFindByBarcode?: (ean: string) => Promise<Record<string, unknown>>;
  onFindDuplicateStock?: (input: {
    marque: string;
    reference: string;
    couleur?: string;
  }) => Promise<Record<string, unknown> | null>;
  onLoadInventorySummary?: () => Promise<unknown>;
  onLoadFrameSuggestions?: (input: {
    champ: "marque" | "modele" | "couleur";
    q?: string;
    marque?: string;
    reference?: string;
  }) => Promise<{
    suggestions: string[];
    propositionCatalogue: {
      modele: string | null;
      couleur: string | null;
      code_couleur: string | null;
    } | null;
  }>;
  locationsData: unknown;
  locationTypesData: unknown;
  onApplyMovement: (stockId: string, input: Record<string, unknown>) => Promise<void>;
  onReceiveStock?: (stockId: string, input: Record<string, unknown>) => Promise<void>;
  onAdjustStock?: (stockId: string, quantity: number, note: string) => Promise<void>;
  onTransferStock?: (
    stockId: string,
    destinationLocationId: string,
    quantity: number,
  ) => Promise<void>;
  onExportCsv?: () => Promise<void>;
  onImportCsv?: (file: File) => Promise<void>;
  onUpdateThreshold: (stockId: string, threshold: number) => Promise<void>;
  onUpdateStock: (
    stockId: string,
    input: Record<string, unknown>,
  ) => Promise<void>;
  onCreateStock: (input: Record<string, unknown>) => Promise<unknown>;
  onUploadFrameImage: (
    image: File,
    input: FrameImageUploadInput,
  ) => Promise<FrameImageUploadResult>;
  onReadFrameImage: (imageId: string) => Promise<Blob>;
  onDeleteFrameImage: (imageId: string) => Promise<void>;
  onSearchCatalogue: (
    search: CatalogueImageSearch,
  ) => Promise<CatalogueImageSuggestionsResponse>;
  onSearchExternalCatalogue: (
    search: CatalogueImageSearch,
  ) => Promise<ExternalImageSearchResponse>;
  onSearchPaidCatalogue: (
    search: CatalogueImageSearch,
  ) => Promise<ExternalImageSearchResponse>;
  onScanReference: (image: File) => Promise<string>;
  onCreateLocation: (input: Record<string, unknown>) => Promise<unknown>;
  onUpdateLocation: (locationId: string, input: Record<string, unknown>) => Promise<unknown>;
  onCreateLocationType: (input: Record<string, unknown>) => Promise<unknown>;
  onUpdateLocationType: (typeId: string, input: Record<string, unknown>) => Promise<unknown>;
  onLoadMovements: (stockId: string) => Promise<unknown>;
  initialStatus?: "STOCK_BAS" | "RUPTURE";
  refreshVersion?: number;
  onRetryPageData?: () => void;
  canCreateStock?: boolean;
  readOnly?: boolean;
}

const FRAME_BRAND_PREFIX_SUGGESTIONS: Readonly<Record<string, string>> = {
  GG: "Gucci",
  RB: "Ray-Ban",
};

const INVENTORY_COLUMN_KEYS = [
  "location",
  "price",
  "stock",
  "threshold",
  "status",
] as const;

type InventoryColumnKey = (typeof INVENTORY_COLUMN_KEYS)[number];

export function OpticianInventory({
  userId,
  inventoryData,
  onSearchInventory,
  onFindByBarcode,
  onFindDuplicateStock,
  onLoadInventorySummary,
  onLoadFrameSuggestions,
  locationsData,
  locationTypesData,
  onApplyMovement,
  onReceiveStock,
  onAdjustStock,
  onTransferStock,
  onExportCsv,
  onImportCsv,
  onUpdateThreshold,
  onUpdateStock,
  onCreateStock,
  onUploadFrameImage,
  onReadFrameImage,
  onDeleteFrameImage,
  onSearchCatalogue,
  onSearchExternalCatalogue,
  onSearchPaidCatalogue,
  onScanReference,
  onCreateLocation,
  onUpdateLocation,
  onCreateLocationType,
  onUpdateLocationType,
  onLoadMovements,
  initialStatus,
  refreshVersion = 0,
  onRetryPageData,
  canCreateStock = true,
  readOnly = false,
}: OpticianInventoryProps) {
  const stockUnitLabelForStockId = (stockId: string, plural = false) => {
    const source =
      remoteInventoryData && typeof remoteInventoryData === "object"
        ? remoteInventoryData
        : inventoryData;
    const records =
      source && typeof source === "object"
        ? (source as Record<string, unknown>).data
        : null;
    const items = Array.isArray(records)
      ? records
      : source && typeof source === "object" && Array.isArray((source as Record<string, unknown>).items)
        ? (source as Record<string, unknown>).items as unknown[]
        : [];
    const stock = items.find(
      (item) =>
        item &&
        typeof item === "object" &&
        String((item as Record<string, unknown>).id) === stockId,
    ) as Record<string, unknown> | undefined;
    const type = stock?.type_article;
    return stockUnitLabelForType(
      (typeof type === "string" ? type : "MONTURE") as StockArticleType,
      plural,
    );
  };
  const [searchTerm, setSearchTerm] = useState("");
  const [inventoryPage, setInventoryPage] = useState(1);
  const [inventoryBrandFilter, setInventoryBrandFilter] = useState("");
  const [inventoryColorFilter, setInventoryColorFilter] = useState("");
  const [inventoryAudienceFilter, setInventoryAudienceFilter] = useState("");
  const [inventoryLocationFilter, setInventoryLocationFilter] = useState("");
  const [inventoryTypeFilter, setInventoryTypeFilter] = useState("");
  const [inventorySort, setInventorySort] = useState<NonNullable<InventoryFilters["tri"]>>("date");
  const [inventorySortOrder, setInventorySortOrder] = useState<"asc" | "desc">("desc");
  const [remoteInventoryData, setRemoteInventoryData] = useState<unknown>(null);
  const [inventorySearchError, setInventorySearchError] = useState("");
  const [inventoryLoading, setInventoryLoading] = useState(false);
  const [inventorySummary, setInventorySummary] = useState<Record<string, unknown> | null>(null);
  const [inventorySummaryError, setInventorySummaryError] = useState("");
  const [frameBrand, setFrameBrand] = useState("");
  const [frameModel, setFrameModel] = useState("");
  const [frameReference, setFrameReference] = useState("");
  const [frameColor, setFrameColor] = useState("");
  const [frameColorCode, setFrameColorCode] = useState("");
  const [frameBarcode, setFrameBarcode] = useState("");
  const [frameCalibre, setFrameCalibre] = useState("");
  const [frameBridge, setFrameBridge] = useState("");
  const [frameTemple, setFrameTemple] = useState("");
  const [brandSuggestions, setBrandSuggestions] = useState<string[]>([]);
  const [modelSuggestions, setModelSuggestions] = useState<string[]>([]);
  const [colorSuggestions, setColorSuggestions] = useState<string[]>([]);
  const [catalogueProposal, setCatalogueProposal] = useState<{
    modele: string | null;
    couleur: string | null;
    code_couleur: string | null;
  } | null>(null);
  const [prefixBrandSuggestion, setPrefixBrandSuggestion] = useState("");
  const [frameSuggestionError, setFrameSuggestionError] = useState("");
  const inventorySearchCallback = useRef(onSearchInventory);
  const barcodeSearchCallback = useRef(onFindByBarcode);
  const duplicateSearchCallback = useRef(onFindDuplicateStock);
  const inventorySummaryCallback = useRef(onLoadInventorySummary);
  const frameSuggestionsCallback = useRef(onLoadFrameSuggestions);
  const inventorySearchRequestId = useRef(0);
  const inventoryAbortController = useRef<AbortController | null>(null);
  const barcodeSearchTerm = useRef<string | null>(null);
  const inventorySearchInput = useRef<HTMLInputElement>(null);
  const receiptUndoTimer = useRef<number | null>(null);
  const recentUpdateTimer = useRef<number | null>(null);
  const urlStateHydrated = useRef(false);
  const previousUrlView = useRef<InventoryViewState | null>(null);
  const skipNextUrlHistory = useRef(false);
  const frameSuggestionsRequestId = useRef(0);
  inventorySearchCallback.current = onSearchInventory;
  barcodeSearchCallback.current = onFindByBarcode;
  duplicateSearchCallback.current = onFindDuplicateStock;
  inventorySummaryCallback.current = onLoadInventorySummary;
  frameSuggestionsCallback.current = onLoadFrameSuggestions;
  const [activeTab, setActiveTab] = useState<"all" | "low" | "out">(
    initialStatus === "STOCK_BAS" ? "low" : initialStatus === "RUPTURE" ? "out" : "all",
  );
  const [savedViewAvailable, setSavedViewAvailable] = useState(false);
  const [groupByModel, setGroupByModel] = useState(false);
  const [compactDensity, setCompactDensity] = useState(false);
  const [visibleColumns, setVisibleColumns] = useState<
    Record<InventoryColumnKey, boolean>
  >({
    location: true,
    price: true,
    stock: true,
    threshold: true,
    status: true,
  });
  const [selectedStockIds, setSelectedStockIds] = useState<string[]>([]);
  const [expandedStockIds, setExpandedStockIds] = useState<string[]>([]);
  const [expandedMovements, setExpandedMovements] = useState<
    Record<string, Array<Record<string, unknown>>>
  >({});
  const [expandedMovementErrors, setExpandedMovementErrors] = useState<
    Record<string, string>
  >({});
  const [expandedMovementLoading, setExpandedMovementLoading] = useState<string[]>([]);
  const [optimisticQuantities, setOptimisticQuantities] = useState<Record<string, number>>({});
  const [receiptUndo, setReceiptUndo] = useState<{
    stockId: string;
    title: string;
    previousQuantity: number;
    receivedQuantity: number;
  } | null>(null);
  const [receiptUndoError, setReceiptUndoError] = useState("");
  const [receiptToast, setReceiptToast] = useState("");
  const [inlinePrice, setInlinePrice] = useState<{
    stockId: string;
    value: string;
    error: string;
  } | null>(null);
  const [identityEditStock, setIdentityEditStock] =
    useState<Record<string, unknown> | null>(null);
  const [identityDraft, setIdentityDraft] = useState({
    brand: "",
    model: "",
    color: "",
    supplyDays: "",
  });
  const [identityEditError, setIdentityEditError] = useState("");
  const [identityEditSaving, setIdentityEditSaving] = useState(false);
  const [zoomImage, setZoomImage] = useState<string | null>(null);
  const [recentlyUpdatedStockId, setRecentlyUpdatedStockId] = useState("");
  const [refreshToken, setRefreshToken] = useState(0);

  useEffect(
    () => () => {
      if (receiptUndoTimer.current !== null) {
        window.clearTimeout(receiptUndoTimer.current);
      }
      if (recentUpdateTimer.current !== null) {
        window.clearTimeout(recentUpdateTimer.current);
      }
    },
    [],
  );

  // Movement Modal State
  const [movementModal, setMovementModal] = useState<{
    stockId: string;
    productTitle: string;
    currentQty: number;
    currentAvailable: number;
    currentReserved: number;
    locationId: string;
    quick?: boolean;
  } | null>(null);
  const [movType, setMovType] = useState<string>("RECEPTION");
  const [movQty, setMovQty] = useState<number>(1);
  const [movRef, setMovRef] = useState<string>("");
  const [movNote, setMovNote] = useState<string>("");
  const [movementCost, setMovementCost] = useState("");
  const [movementError, setMovementError] = useState("");
  const [transferLocationId, setTransferLocationId] = useState("");

  // History Drawer State
  const [historyModal, setHistoryModal] = useState<{
    stockId: string;
    productTitle: string;
    movements: Array<Record<string, unknown>>;
    sellingPrice: string | null;
    purchasePrice: string | null;
    margin: string | null;
    available: number;
    reserved: number;
  } | null>(null);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [historyError, setHistoryError] = useState("");
  const [priceModal, setPriceModal] = useState<{
    stockId: string;
    title: string;
    price: string;
  } | null>(null);

  // New Stock Modal State
  const [newStockOpen, setNewStockOpen] = useState(false);
  const [catalogueStep, setCatalogueStep] = useState(false);
  const [imageTab, setImageTab] = useState<"photo" | "catalogue" | "web">("photo");
  const [confirmExternalImageRights, setConfirmExternalImageRights] = useState(false);
  const [createAnotherAfterImage, setCreateAnotherAfterImage] = useState(false);
  const [duplicateStock, setDuplicateStock] = useState<Record<string, unknown> | null>(null);
  const [duplicateSearching, setDuplicateSearching] = useState(false);
  const [duplicateError, setDuplicateError] = useState("");
  const [createdStockToast, setCreatedStockToast] = useState<Record<string, unknown> | null>(null);
  const [createdStockToastMessage, setCreatedStockToastMessage] = useState("Article créé");
  const [cropZoom, setCropZoom] = useState(1);
  const [cropX, setCropX] = useState(50);
  const [cropY, setCropY] = useState(50);
  const [catalogueSearch, setCatalogueSearch] = useState<CatalogueImageSearch>({
    reference: "",
  });
  const [catalogueSuggestions, setCatalogueSuggestions] = useState<
    CatalogueImageSuggestion[]
  >([]);
  const [privateImageSuggestions, setPrivateImageSuggestions] = useState<
    PrivateFrameImageSuggestion[]
  >([]);
  const [privateImagePreview, setPrivateImagePreview] = useState<string | null>(
    null,
  );
  const [privateImagePreviewError, setPrivateImagePreviewError] = useState("");
  const privateImagePreviewUrl = useRef<string | null>(null);
  const [frameImageFile, setFrameImageFile] = useState<File | null>(null);
  const [frameImageFilePreview, setFrameImageFilePreview] = useState<
    string | null
  >(null);
  const frameImageFilePreviewUrl = useRef<string | null>(null);
  const frameImageInput = useRef<HTMLInputElement>(null);
  const frameImageFilePicker = useRef<HTMLInputElement>(null);
  const frameBarcodeInput = useRef<HTMLInputElement>(null);
  const firstStockFormInput = useRef<HTMLInputElement>(null);
  const duplicateSearchRequestId = useRef(0);
  const closeNewStockModalRef = useRef<() => Promise<void>>(async () => {});
  const editingImageInput = useRef<HTMLInputElement>(null);
  const [uploadedFrameImage, setUploadedFrameImage] =
    useState<FrameImageUploadResult | null>(null);
  const [selectedFrameImage, setSelectedFrameImage] = useState<
    FrameImageUploadResult | PrivateFrameImageSuggestion | null
  >(null);
  const [frameImageVisibility, setFrameImageVisibility] = useState<
    "PRIVATE" | "PUBLIC"
  >("PRIVATE");
  const [confirmPublicSharing, setConfirmPublicSharing] = useState(false);
  const [frameImageUploading, setFrameImageUploading] = useState(false);
  const [frameImageUploadError, setFrameImageUploadError] = useState("");
  const [editingStockImage, setEditingStockImage] =
    useState<Record<string, unknown> | null>(null);
  const [editingImageFile, setEditingImageFile] = useState<File | null>(null);
  const [editingImagePreview, setEditingImagePreview] = useState<string | null>(
    null,
  );
  const [editingStoredImagePreview, setEditingStoredImagePreview] = useState<
    string | null
  >(null);
  const [editingImageError, setEditingImageError] = useState("");
  const [editingImageBusy, setEditingImageBusy] = useState(false);
  const [editingImageBrand, setEditingImageBrand] = useState("");
  const [editingImageReference, setEditingImageReference] = useState("");
  const [editingCatalogueSuggestions, setEditingCatalogueSuggestions] =
    useState<CatalogueImageSuggestion[]>([]);
  const [editingCatalogueSelection, setEditingCatalogueSelection] = useState<{
    productId: string;
    variantId: string | null;
    imageId: string;
  } | null>(null);
  const [editingCatalogueSearching, setEditingCatalogueSearching] =
    useState(false);
  const [editingCatalogueError, setEditingCatalogueError] = useState("");
  const editingImagePreviewUrl = useRef<string | null>(null);
  const editingStoredImagePreviewUrl = useRef<string | null>(null);
  const editingCatalogueSearchRequestId = useRef(0);
  const [catalogueSearching, setCatalogueSearching] = useState(false);
  const [catalogueError, setCatalogueError] = useState("");
  const [externalSuggestions, setExternalSuggestions] = useState<
    ExternalImageSuggestion[]
  >([]);
  const [externalProviders, setExternalProviders] = useState<string[]>([]);
  const [externalWarnings, setExternalWarnings] = useState<string[]>([]);
  const [externalSearching, setExternalSearching] = useState(false);
  const [externalError, setExternalError] = useState("");
  const [externalStep, setExternalStep] = useState(false);
  const [externalSelection, setExternalSelection] =
    useState<ExternalImageSuggestion | null>(null);
  const [paidSuggestions, setPaidSuggestions] = useState<
    ExternalImageSuggestion[]
  >([]);
  const [paidSearching, setPaidSearching] = useState(false);
  const [paidError, setPaidError] = useState("");
  const [paidSearchStarted, setPaidSearchStarted] = useState(false);
  const [paidSelection, setPaidSelection] =
    useState<ExternalImageSuggestion | null>(null);
  const [externalPersistenceWarning, setExternalPersistenceWarning] =
    useState(false);
  const [stockSubmitError, setStockSubmitError] = useState("");
  const [catalogueSelection, setCatalogueSelection] = useState<{
    productId: string;
    variantId: string | null;
    imageId: string;
  } | null>(null);
  const [selectedLocationId, setSelectedLocationId] = useState("");
  const [articleType, setArticleType] = useState("VERRE_VUE");
  const [sellingPrice, setSellingPrice] = useState("");
  const [purchasePrice, setPurchasePrice] = useState("");
  const [lensDesign, setLensDesign] = useState("SIMPLE");
  const [lensTreatment, setLensTreatment] = useState("BLEU");
  const [rightPower, setRightPower] = useState("");
  const [leftPower, setLeftPower] = useState("");
  const [frameBrandReference, setFrameBrandReference] = useState("");
  const [boxContent, setBoxContent] = useState("");
  const [lensWearType, setLensWearType] = useState("");
  const [lensSupplyDays, setLensSupplyDays] = useState("");
  const [referenceScanError, setReferenceScanError] = useState("");
  const [scanningReference, setScanningReference] = useState(false);
  const referenceImageInput = useRef<HTMLInputElement>(null);
  const [frameAge, setFrameAge] = useState("ADULTE");
  const [frameSex, setFrameSex] = useState("MIXTE");
  const [frameSize, setFrameSize] = useState("");
  const [newLocationOpen, setNewLocationOpen] = useState(false);
  const [newLocationName, setNewLocationName] = useState("");
  const [newLocationType, setNewLocationType] = useState("standard:STORE");
  const [locationOverrides, setLocationOverrides] = useState<
    Array<Record<string, unknown>>
  >([]);
  const [newLocationError, setNewLocationError] = useState("");
  const [editingLocation, setEditingLocation] = useState<{
    id: string;
    nom: string;
    type: string;
  } | null>(null);
  const [manageTypesOpen, setManageTypesOpen] = useState(false);
  const [newTypeName, setNewTypeName] = useState("");
  const [editingTypeId, setEditingTypeId] = useState("");
  const [editingTypeName, setEditingTypeName] = useState("");
  const [locationTypeOverrides, setLocationTypeOverrides] = useState<
    Array<Record<string, unknown>>
  >([]);
  const [locationCrudError, setLocationCrudError] = useState("");
  const [initialQty, setInitialQty] = useState<number>(10);
  const [initialThreshold, setInitialThreshold] = useState<number>(3);
  const csvFileInput = useRef<HTMLInputElement>(null);
  const [csvImporting, setCsvImporting] = useState(false);
  const [csvError, setCsvError] = useState("");

  useEffect(
    () => () => {
      if (privateImagePreviewUrl.current) {
        URL.revokeObjectURL(privateImagePreviewUrl.current);
      }
      if (frameImageFilePreviewUrl.current) {
        URL.revokeObjectURL(frameImageFilePreviewUrl.current);
      }
      if (editingImagePreviewUrl.current) {
        URL.revokeObjectURL(editingImagePreviewUrl.current);
      }
      if (editingStoredImagePreviewUrl.current) {
        URL.revokeObjectURL(editingStoredImagePreviewUrl.current);
      }
    },
    [],
  );

  // Edit threshold modal
  const [editThresholdModal, setEditThresholdModal] = useState<{
    stockId: string;
    productTitle: string;
    threshold: number;
  } | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const stockSubmitLock = useRef(false);
  const creationRequestId = useRef<string | null>(null);
  const catalogueSearchRequestId = useRef(0);
  const externalSearchRequestId = useRef(0);
  const paidSearchRequestId = useRef(0);

  // Extract raw inventory items
  const activeInventoryData = remoteInventoryData ?? inventoryData;
  const responseItems = Array.isArray(activeInventoryData)
    ? activeInventoryData
    : (activeInventoryData as Record<string, unknown>)?.data &&
      Array.isArray((activeInventoryData as Record<string, unknown>).data)
      ? ((activeInventoryData as Record<string, unknown>).data as Array<Record<string, unknown>>)
      : [];
  const rawItems = responseItems.map((item) => {
    const id = String(item.id ?? "");
    const optimisticQuantity = optimisticQuantities[id];
    return optimisticQuantity === undefined
      ? item
      : {
          ...item,
          quantite_disponible: optimisticQuantity,
          disponible_reel:
            optimisticQuantity - Number(item.quantite_reservee ?? 0),
        };
  });

  useEffect(() => {
    const view = readInventoryViewState(
      window.location.search,
      initialStatus === "STOCK_BAS" ? "low" : initialStatus === "RUPTURE" ? "out" : "all",
    );
    setSearchTerm(view.q);
    setInventoryBrandFilter(view.brand);
    setInventoryColorFilter(view.color);
    setInventoryAudienceFilter(view.audience);
    setInventoryLocationFilter(view.location);
    setInventoryTypeFilter(view.type);
    setInventorySort(view.sort);
    setInventorySortOrder(view.order);
    setActiveTab(view.tab);
    previousUrlView.current = view;
    urlStateHydrated.current = true;

    const restoreFromHistory = () => {
      const restored = readInventoryViewState(window.location.search);
      skipNextUrlHistory.current = true;
      setSearchTerm(restored.q);
      setInventoryBrandFilter(restored.brand);
      setInventoryColorFilter(restored.color);
      setInventoryAudienceFilter(restored.audience);
      setInventoryLocationFilter(restored.location);
      setInventoryTypeFilter(restored.type);
      setInventorySort(restored.sort);
      setInventorySortOrder(restored.order);
      setActiveTab(restored.tab);
      setInventoryPage(1);
    };
    window.addEventListener("popstate", restoreFromHistory);
    return () => window.removeEventListener("popstate", restoreFromHistory);
  }, [initialStatus]);

  useEffect(() => {
    if (!urlStateHydrated.current) return;
    const state = {
      q: searchTerm,
      brand: inventoryBrandFilter,
      color: inventoryColorFilter,
      audience: inventoryAudienceFilter,
      location: inventoryLocationFilter,
      type: inventoryTypeFilter,
      sort: inventorySort,
      order: inventorySortOrder,
      tab: activeTab,
    };
    const query = writeInventoryViewState(window.location.search, state);
    const nextUrl = `${window.location.pathname}${query ? `?${query}` : ""}${window.location.hash}`;
    const previous = previousUrlView.current;
    const onlyTextSearchChanged =
      previous !== null &&
      previous.audience === state.audience &&
      previous.location === state.location &&
      previous.type === state.type &&
      previous.sort === state.sort &&
      previous.order === state.order &&
      previous.tab === state.tab;
    if (skipNextUrlHistory.current || previous === null || onlyTextSearchChanged) {
      window.history.replaceState(window.history.state, "", nextUrl);
    } else {
      window.history.pushState(window.history.state, "", nextUrl);
    }
    previousUrlView.current = state;
    skipNextUrlHistory.current = false;
  }, [
    searchTerm,
    inventoryBrandFilter,
    inventoryColorFilter,
    inventoryAudienceFilter,
    inventoryLocationFilter,
    inventoryTypeFilter,
    inventorySort,
    inventorySortOrder,
    activeTab,
  ]);

  useEffect(() => {
    const storageKey = `lunetty-inventory-view:${userId ?? "local"}`;
    setSavedViewAvailable(Boolean(window.localStorage.getItem(storageKey)));
  }, [userId]);

  useEffect(() => {
    const storageKey = `lunetty-inventory-density:${userId ?? "local"}`;
    setCompactDensity(window.localStorage.getItem(storageKey) === "compact");
  }, [userId]);

  useEffect(() => {
    const stored = window.localStorage.getItem(
      `lunetty-inventory-columns:${userId ?? "local"}`,
    );
    const enabled = stored === null
      ? INVENTORY_COLUMN_KEYS
      : stored.split(",").filter((key): key is InventoryColumnKey =>
          INVENTORY_COLUMN_KEYS.includes(key as InventoryColumnKey),
        );
    setVisibleColumns({
      location: enabled.includes("location"),
      price: enabled.includes("price"),
      stock: enabled.includes("stock"),
      threshold: enabled.includes("threshold"),
      status: enabled.includes("status"),
    });
  }, [userId]);

  useEffect(() => {
    const handleShortcut = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const isTyping =
        target?.isContentEditable ||
        ["INPUT", "TEXTAREA", "SELECT"].includes(target?.tagName ?? "");
      if (event.key === "/" && !isTyping && !event.metaKey && !event.ctrlKey) {
        event.preventDefault();
        inventorySearchInput.current?.focus();
      } else if (event.key.toLowerCase() === "n" && !isTyping && canCreateStock) {
        event.preventDefault();
        document.querySelector<HTMLButtonElement>("[data-inventory-new-stock]")?.click();
      } else if (event.key === "Escape") {
        if (zoomImage) setZoomImage(null);
        else if (movementModal) setMovementModal(null);
        else if (manageTypesOpen) setManageTypesOpen(false);
        else if (newLocationOpen) setNewLocationOpen(false);
        else if (newStockOpen) void closeNewStockModalRef.current();
      }
    };
    window.addEventListener("keydown", handleShortcut);
    return () => window.removeEventListener("keydown", handleShortcut);
  }, [canCreateStock, manageTypesOpen, movementModal, newLocationOpen, newStockOpen, zoomImage]);

  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === "visible") {
        setRefreshToken((current) => current + 1);
      }
    };
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);

  useEffect(() => {
    setOptimisticQuantities({});
  }, [inventoryData]);

  useEffect(() => {
    const requestId = ++inventorySearchRequestId.current;
    inventoryAbortController.current?.abort();
    const controller = new AbortController();
    inventoryAbortController.current = controller;
    let active = true;
    if (barcodeSearchTerm.current === searchTerm.trim()) {
      setInventoryLoading(false);
      return () => {
        active = false;
        controller.abort();
      };
    }
    setInventoryLoading(true);
    const timer = window.setTimeout(() => {
      const callback = inventorySearchCallback.current;
      if (!callback) {
        setInventoryLoading(false);
        return;
      }
      void callback(inventoryPage, {
        q: searchTerm.trim() || undefined,
        marque: inventoryBrandFilter.trim() || undefined,
        couleur: inventoryColorFilter.trim() || undefined,
        publicCible: inventoryAudienceFilter
          ? (inventoryAudienceFilter as NonNullable<InventoryFilters["publicCible"]>)
          : undefined,
        emplacementId: inventoryLocationFilter || undefined,
        type: inventoryTypeFilter || undefined,
        tri: inventorySort,
        ordre: inventorySortOrder,
        etat:
          activeTab === "low"
            ? "STOCK_BAS"
            : activeTab === "out"
              ? "RUPTURE"
              : undefined,
        taille: 100,
      }, controller.signal)
        .then((result) => {
          if (!active || requestId !== inventorySearchRequestId.current) return;
          setRemoteInventoryData(result);
          setInventorySearchError("");
        })
        .catch((reason: unknown) => {
          if (
            !active ||
            controller.signal.aborted ||
            requestId !== inventorySearchRequestId.current
          ) return;
          setInventorySearchError(
            reason instanceof Error
              ? reason.message
              : "Impossible de rechercher dans le stock.",
          );
        })
        .finally(() => {
          if (active && requestId === inventorySearchRequestId.current) {
            setInventoryLoading(false);
          }
        });
    }, 250);
    return () => {
      active = false;
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [
    searchTerm,
    inventoryBrandFilter,
    inventoryColorFilter,
    inventoryAudienceFilter,
    inventoryLocationFilter,
    inventoryTypeFilter,
    inventorySort,
    inventorySortOrder,
    activeTab,
    inventoryData,
    inventoryPage,
    refreshToken,
    refreshVersion,
  ]);

  useEffect(() => {
    const callback = inventorySummaryCallback.current;
    if (!callback) return;
    let active = true;
    void callback()
      .then((result) => {
        if (active && result && typeof result === "object") {
          setInventorySummary(result as Record<string, unknown>);
          setInventorySummaryError("");
        }
      })
      .catch((reason: unknown) => {
        if (active) {
          setInventorySummary(null);
          setInventorySummaryError(
            reason instanceof Error
              ? reason.message
              : "Impossible de charger le résumé du stock.",
          );
        }
      });
    return () => {
      active = false;
    };
  }, [inventoryData, refreshToken, refreshVersion]);

  useEffect(() => {
    if (!newStockOpen || articleType !== "MONTURE") return;
    const callback = frameSuggestionsCallback.current;
    if (!callback) return;
    const requestId = ++frameSuggestionsRequestId.current;
    let active = true;
    const timer = window.setTimeout(() => {
      void Promise.all([
        callback({ champ: "marque", q: frameBrand || undefined }),
        callback({
          champ: "modele",
          q: frameModel || undefined,
          marque: frameBrand || undefined,
          reference: frameReference || undefined,
        }),
        callback({
          champ: "couleur",
          q: frameColor || undefined,
          marque: frameBrand || undefined,
        }),
      ])
        .then(([brands, models, colors]) => {
          if (!active || requestId !== frameSuggestionsRequestId.current) return;
          setBrandSuggestions(brands.suggestions);
          setModelSuggestions(models.suggestions);
          setColorSuggestions(colors.suggestions);
          setCatalogueProposal(models.propositionCatalogue);
          setFrameSuggestionError("");
        })
        .catch((reason: unknown) => {
          if (!active || requestId !== frameSuggestionsRequestId.current) return;
          setFrameSuggestionError(
            reason instanceof Error
              ? reason.message
              : "Impossible de charger les suggestions de monture.",
          );
        });
    }, 250);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [
    newStockOpen,
    articleType,
    frameBrand,
    frameModel,
    frameReference,
    frameColor,
  ]);

  function handleFrameReferenceChange(value: string) {
    setFrameBrandReference(value);
    const parsed = parseReferenceMonture(value);
    setFrameReference(parsed.reference ?? "");
    setFrameColorCode(parsed.codeCouleur ?? "");
    setFrameCalibre(parsed.calibre?.toString() ?? "");
    setFrameBridge(parsed.pont?.toString() ?? "");
    setFrameTemple(parsed.branche?.toString() ?? "");
    setFrameSize(
      formaterDimensions(parsed.calibre, parsed.pont, parsed.branche),
    );
    const prefix = (parsed.reference?.match(/^[a-z]{2}/iu)?.[0] ?? "").toUpperCase();
    setPrefixBrandSuggestion(FRAME_BRAND_PREFIX_SUGGESTIONS[prefix] ?? "");
  }

  function handleFrameReferenceIdentityChange(value: string) {
    const parsed = parseReferenceMonture(value);
    setFrameReference(parsed.reference ?? (parsed.calibre ? "" : value));
    if (parsed.codeCouleur) setFrameColorCode(parsed.codeCouleur);
    if (parsed.calibre && parsed.pont && parsed.branche) {
      setFrameCalibre(String(parsed.calibre));
      setFrameBridge(String(parsed.pont));
      setFrameTemple(String(parsed.branche));
      setFrameSize(formaterDimensions(parsed.calibre, parsed.pont, parsed.branche));
    }
  }

  useEffect(() => {
    if (!newStockOpen) return;
    const timer = window.setTimeout(
      () => firstStockFormInput.current?.focus(),
      0,
    );
    return () => window.clearTimeout(timer);
  }, [catalogueStep, newStockOpen]);

  useEffect(() => {
    if (!newStockOpen) return;
    const trapFocus = (event: KeyboardEvent) => {
      if (event.key !== "Tab" || newLocationOpen || manageTypesOpen) return;
      const dialog = document.querySelector<HTMLElement>(".inventory-stock-modal");
      const focusable = Array.from(
        dialog?.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]):not([tabindex="-1"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ) ?? [],
      ).filter((element) => element.offsetParent !== null);
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", trapFocus);
    return () => window.removeEventListener("keydown", trapFocus);
  }, [manageTypesOpen, newLocationOpen, newStockOpen]);

  useEffect(() => {
    const reference = frameReference.trim();
    const brand = frameBrand.trim();
    const findDuplicate = duplicateSearchCallback.current;
    if (
      !newStockOpen ||
      catalogueStep ||
      articleType !== "MONTURE" ||
      !brand ||
      !reference ||
      !findDuplicate
    ) {
      duplicateSearchRequestId.current += 1;
      setDuplicateStock(null);
      setDuplicateSearching(false);
      setDuplicateError("");
      return;
    }

    const requestId = ++duplicateSearchRequestId.current;
    setDuplicateStock(null);
    const timer = window.setTimeout(() => {
      setDuplicateSearching(true);
      setDuplicateError("");
      void findDuplicate({
        marque: brand,
        reference,
        ...(frameColor.trim() ? { couleur: frameColor.trim() } : {}),
      })
        .then((result) => {
          if (requestId === duplicateSearchRequestId.current) {
            setDuplicateStock(result);
          }
        })
        .catch(() => {
          if (requestId === duplicateSearchRequestId.current) {
            setDuplicateStock(null);
            setDuplicateError("La vérification du doublon est momentanément indisponible.");
          }
        })
        .finally(() => {
          if (requestId === duplicateSearchRequestId.current) {
            setDuplicateSearching(false);
          }
        });
    }, 350);
    return () => {
      window.clearTimeout(timer);
      duplicateSearchRequestId.current += 1;
    };
  }, [
    articleType,
    catalogueStep,
    frameBrand,
    frameColor,
    frameReference,
    newStockOpen,
  ]);

  function resetFrameIdentity() {
    setFrameBrand("");
    setFrameModel("");
    setFrameReference("");
    setFrameColor("");
    setFrameColorCode("");
    setFrameBarcode("");
    setFrameCalibre("");
    setFrameBridge("");
    setFrameTemple("");
    setFrameSize("");
    setPrefixBrandSuggestion("");
    setBrandSuggestions([]);
    setModelSuggestions([]);
    setColorSuggestions([]);
    setCatalogueProposal(null);
    setFrameSuggestionError("");
  }

  // Extract locations
  const loadedLocations = recordsFromResponse(locationsData).filter(isActiveRecord);
  const locations = [
    ...loadedLocations.filter(
      (location) => !locationOverrides.some((override) => override.id === location.id),
    ),
    ...locationOverrides.filter(isActiveRecord),
  ];
  const loadedLocationTypes = recordsFromResponse(locationTypesData);
  const locationTypes = [
    ...loadedLocationTypes.filter(
      (type) => !locationTypeOverrides.some((override) => override.id === type.id),
    ),
    ...locationTypeOverrides,
  ];
  const activeLocationTypes = locationTypes.filter(isActiveRecord);
  const selectedLocation = locations.find((location) => location.id === selectedLocationId);
  const locationTypeInput = (value: string) =>
    value.startsWith("custom:")
      ? { type_personnalise_id: value.slice("custom:".length) }
      : { type: value.slice("standard:".length), type_personnalise_id: null };
  const isLensItem =
    articleType === "VERRE_VUE" || articleType === "VERRE_SOLEIL";
  const articleFields = getStockTypeFields(
    articleType as "MONTURE" | "VERRE_VUE" | "VERRE_SOLEIL" | "LENTILLE",
  );
  const marginPreview = calculateStockMargin(sellingPrice, purchasePrice);
  const lensPowersValid =
    isValidLensPower(rightPower) && isValidLensPower(leftPower);
  const identityFormValid =
    isLensItem
      ? lensPowersValid
      : articleType === "LENTILLE"
        ? frameBrandReference.trim() !== ""
        : frameBrandReference.trim() !== "" &&
          frameAge !== "" &&
          frameSex !== "" &&
          (frameSize.trim() !== "" ||
            Boolean(frameCalibre && frameBridge && frameTemple));
  const isFrameBarcodeValid =
    articleType !== "MONTURE" ||
    !frameBarcode ||
    /^\d{8,14}$/.test(frameBarcode);
  const isInitialStockValid =
    Number.isInteger(initialQty) &&
    initialQty >= 0 &&
    Number.isInteger(initialThreshold) &&
    initialThreshold >= 0;
  const isStockFormValid =
    identityFormValid && isFrameBarcodeValid && isInitialStockValid;
  const isSellingPriceValid = isValidSellingPrice(sellingPrice);
  const isPurchasePriceValid =
    purchasePrice === "" ||
    /^(?:0|[1-9]\d{0,8})(?:\.\d{1,3})?$/.test(
      normalizeSellingPrice(purchasePrice),
    );
  const internalSuggestion = catalogueSuggestions.find(
    (suggestion) => suggestion.images.length > 0,
  );
  const internalImage = internalSuggestion?.images[0] ?? null;
  const selectedExternalImage = paidSelection ?? externalSelection;
  const liveFramePreviewUrl =
    frameImageFilePreview ??
    selectedExternalImage?.imageUrl ??
    (selectedFrameImage && "imageUrl" in selectedFrameImage
      ? selectedFrameImage.imageUrl
      : null);
  const editingCatalogueImage = editingStockImage?.catalogueImage as
    | Record<string, unknown>
    | null
    | undefined;
  const editingUploadedImage = editingStockImage?.frameImageUpload as
    | Record<string, unknown>
    | null
    | undefined;

  useEffect(() => {
    if (locations.some((location) => location.id === selectedLocationId)) return;
    const frame = window.requestAnimationFrame(() => {
      const defaultLocation =
        locations.find((location) => location.est_par_defaut === true) ??
        locations[0];
      setSelectedLocationId(
        defaultLocation ? String(defaultLocation.id) : "",
      );
    });
    return () => window.cancelAnimationFrame(frame);
  }, [locations, selectedLocationId]);

  useEffect(() => {
    let active = true;
    const imageId = editingUploadedImage?.id;
    if (typeof imageId !== "string") {
      return () => {
        active = false;
      };
    }

    onReadFrameImage(imageId)
      .then((blob) => {
        if (!active) return;
        const previewUrl = URL.createObjectURL(blob);
        if (editingStoredImagePreviewUrl.current) {
          URL.revokeObjectURL(editingStoredImagePreviewUrl.current);
        }
        editingStoredImagePreviewUrl.current = previewUrl;
        setEditingStoredImagePreview(previewUrl);
      })
      .catch((reason: unknown) => {
        if (active) {
          setEditingImageError(
            reason instanceof Error
              ? reason.message
              : "Impossible d’afficher l’image associée.",
          );
        }
      });

    return () => {
      active = false;
      if (editingStoredImagePreviewUrl.current) {
        URL.revokeObjectURL(editingStoredImagePreviewUrl.current);
        editingStoredImagePreviewUrl.current = null;
      }
    };
  }, [editingUploadedImage?.id, onReadFrameImage]);
  const saveLocationTypeOverride = (type: Record<string, unknown>) => {
    setLocationTypeOverrides((current) => [
      ...current.filter((item) => item.id !== type.id),
      type,
    ]);
  };
  const saveLocationOverride = (location: Record<string, unknown>) => {
    setLocationOverrides((current) => [
      ...current.filter((item) => item.id !== location.id),
      location,
    ]);
  };

  // Metrics
  const totalOnHand = rawItems.reduce((acc, it) => acc + Number(it.quantite_disponible ?? 0), 0);
  const totalReserved = rawItems.reduce((acc, it) => acc + Number(it.quantite_reservee ?? 0), 0);
  const lowStockItems = rawItems.filter((it) => {
    const q = Number(it.disponible_reel ?? (Number(it.quantite_disponible ?? 0) - Number(it.quantite_reservee ?? 0)));
    const th = Number(it.seuil_reapprovisionnement ?? 0);
    return q > 0 && q <= th;
  });
  const outOfStockItems = rawItems.filter(
    (it) =>
      Number(
        it.disponible_reel ??
          (Number(it.quantite_disponible ?? 0) - Number(it.quantite_reservee ?? 0)),
      ) <= 0,
  );
  const activeResponse =
    activeInventoryData && typeof activeInventoryData === "object"
      ? activeInventoryData as Record<string, unknown>
      : {};
  const responseCounts =
    activeResponse.compteurs && typeof activeResponse.compteurs === "object"
      ? activeResponse.compteurs as Record<string, unknown>
      : {};
  const typeCounts =
    responseCounts.par_type && typeof responseCounts.par_type === "object"
      ? responseCounts.par_type as Record<string, unknown>
      : {};
  const responseMeta =
    activeResponse.meta && typeof activeResponse.meta === "object"
      ? activeResponse.meta as Record<string, unknown>
      : {};
  const inventoryTotalPages = Math.max(1, Number(responseMeta.totalPages ?? 1));
  const summaryUnits = Number(inventorySummary?.unites ?? totalOnHand);
  const summaryReserved = Number(inventorySummary?.reservees ?? totalReserved);
  const summaryLow = Number(responseCounts.stock_bas ?? lowStockItems.length);
  const summaryOut = Number(responseCounts.ruptures ?? outOfStockItems.length);
  const summaryReferences = Number(
    inventorySummary?.references ?? responseCounts.tous ?? rawItems.length,
  );
  const searchTokens = tokenizeMontureSearch(searchTerm);

  // Filter items
  const filteredItems = rawItems.filter((it) => {
    const catalogueProduct =
      it.catalogueProduct && typeof it.catalogueProduct === "object"
        ? it.catalogueProduct as Record<string, unknown>
        : undefined;
    const searchText = [
      inventoryItemTitle(it),
      it.marque,
      it.modele,
      it.reference,
      it.couleur,
      it.code_couleur,
      it.code_barres,
      it.calibre_mm,
      it.pont_mm,
      it.branche_mm,
      it.marque_reference,
      it.ean,
      it.code_ean,
    ]
      .map((value) => String(value ?? ""))
      .join(" ")
      .toLowerCase();
    const normalizedText = normalizeMontureSearch(searchText);
    const matchesSearch = searchTokens.every((token) =>
      normalizedText.includes(token),
    );

    const qty = Number(
      it.disponible_reel ??
        (Number(it.quantite_disponible ?? 0) - Number(it.quantite_reservee ?? 0)),
    );
    const threshold = Number(it.seuil_reapprovisionnement ?? 0);

    if (!matchesSearch) return false;
    if (
      inventoryBrandFilter.trim() &&
      !normalizeMontureSearch(String(it.marque ?? catalogueProduct?.brand ?? ""))
        .includes(normalizeMontureSearch(inventoryBrandFilter))
    ) return false;
    if (
      inventoryColorFilter.trim() &&
      !normalizeMontureSearch(
        `${String(it.couleur ?? "")} ${String(it.code_couleur ?? "")}`,
      ).includes(normalizeMontureSearch(inventoryColorFilter))
    ) return false;
    if (
      inventoryAudienceFilter &&
      String(it.public_cible ?? "") !== inventoryAudienceFilter
    ) return false;
    if (
      inventoryLocationFilter &&
      String(it.emplacement_id ?? "") !== inventoryLocationFilter
    ) return false;
    if (
      inventoryTypeFilter &&
      String(it.type_article ?? "") !== inventoryTypeFilter
    ) return false;
    if (activeTab === "low") return qty > 0 && qty <= threshold;
    if (activeTab === "out") return qty <= 0;
    return true;
  });
  const groupedItems = groupByModel
    ? [...filteredItems].sort((left, right) => {
        const leftProduct = left.catalogueProduct as Record<string, unknown> | undefined;
        const rightProduct = right.catalogueProduct as Record<string, unknown> | undefined;
        const leftBrand = String(left.marque ?? leftProduct?.brand ?? "");
        const rightBrand = String(right.marque ?? rightProduct?.brand ?? "");
        const leftModel = String(left.modele ?? leftProduct?.model ?? "");
        const rightModel = String(right.modele ?? rightProduct?.model ?? "");
        return `${leftBrand} ${leftModel}`.localeCompare(`${rightBrand} ${rightModel}`, "fr");
      })
    : filteredItems;
  const inventoryColumnSpan =
      1 +
      INVENTORY_COLUMN_KEYS.filter((column) => visibleColumns[column]).length +
      (readOnly ? 0 : 2);

  async function openHistory(
    stockId: string,
    productTitle: string,
    item: Record<string, unknown>,
  ) {
    const stockDetails = {
      sellingPrice:
        item.prix_vente === null || item.prix_vente === undefined
          ? null
          : String(item.prix_vente),
      purchasePrice:
        item.prix_achat === null || item.prix_achat === undefined
          ? null
          : String(item.prix_achat),
      margin:
        item.marge_unitaire === null || item.marge_unitaire === undefined
          ? null
          : String(item.marge_unitaire),
      available: Number(
        item.disponible_reel ??
          (Number(item.quantite_disponible ?? 0) - Number(item.quantite_reservee ?? 0)),
      ),
      reserved: Number(item.quantite_reservee ?? 0),
    };
    setLoadingHistory(true);
    setHistoryError("");
    setHistoryModal({ stockId, productTitle, movements: [], ...stockDetails });
    try {
      const res = await onLoadMovements(stockId);
      const movs = Array.isArray(res)
        ? res
        : (res as Record<string, unknown>)?.data && Array.isArray((res as Record<string, unknown>).data)
          ? ((res as Record<string, unknown>).data as Array<Record<string, unknown>>)
          : [];
      setHistoryModal({
        stockId,
        productTitle,
        movements: movs as Array<Record<string, unknown>>,
        ...stockDetails,
      });
    } catch (reason) {
      setHistoryError(
        reason instanceof Error
          ? reason.message
          : "Impossible de charger l’historique des mouvements.",
      );
    } finally {
      setLoadingHistory(false);
    }
  }

  async function searchExternalCatalogue(search: CatalogueImageSearch) {
    const requestId = ++externalSearchRequestId.current;
    setExternalStep(true);
    setExternalSearching(true);
    setExternalError("");
    setExternalSelection(null);
    setConfirmExternalImageRights(false);
    setExternalPersistenceWarning(false);
    setExternalSuggestions([]);
    setExternalProviders([]);
    setExternalWarnings([]);
    try {
      const response = await onSearchExternalCatalogue(search);
      if (requestId !== externalSearchRequestId.current) return;
      setExternalProviders(response.providers);
      setExternalWarnings(response.warnings);
      setExternalSuggestions(response.data);
    } catch {
      if (requestId !== externalSearchRequestId.current) return;
      setExternalSuggestions([]);
      setExternalProviders([]);
      setExternalWarnings([]);
      setExternalError(safeImageSearchError());
    } finally {
      if (requestId === externalSearchRequestId.current) {
        setExternalSearching(false);
      }
    }
  }

  async function searchPaidCatalogue(search: CatalogueImageSearch) {
    const requestId = ++paidSearchRequestId.current;
    setPaidSearchStarted(true);
    setPaidSearching(true);
    setPaidError("");
    setConfirmExternalImageRights(false);
    try {
      const response = await onSearchPaidCatalogue(search);
      if (requestId !== paidSearchRequestId.current) return;
      setPaidSuggestions(response.data);
    } catch {
      if (requestId !== paidSearchRequestId.current) return;
      setPaidSuggestions([]);
      setPaidError(safeImageSearchError());
    } finally {
      if (requestId === paidSearchRequestId.current) {
        setPaidSearching(false);
      }
    }
  }

  async function searchCatalogue(search: CatalogueImageSearch) {
    const requestId = ++catalogueSearchRequestId.current;
    externalSearchRequestId.current += 1;
    paidSearchRequestId.current += 1;
    setExternalSearching(false);
    setPaidSearching(false);
    if (
      !search.brand?.trim() &&
      !search.reference?.trim() &&
      !search.model?.trim() &&
      !search.color?.trim() &&
      !search.ean?.trim()
    ) {
      setCatalogueError("Indiquez une marque, une référence, un modèle, une couleur ou un EAN.");
      setCatalogueSuggestions([]);
      setPrivateImageSuggestions([]);
      clearPrivateImagePreview();
      setCatalogueSearching(false);
      setExternalError("");
      setExternalSuggestions([]);
      setExternalProviders([]);
      setExternalWarnings([]);
      setExternalStep(false);
      setPaidSuggestions([]);
      setPaidSearchStarted(false);
      return;
    }
    setCatalogueSearching(true);
    setCatalogueError("");
    setCatalogueSelection(null);
    setSelectedFrameImage(null);
    setPrivateImageSuggestions([]);
    clearPrivateImagePreview();
    setPrivateImagePreviewError("");
    setExternalSelection(null);
    setExternalSuggestions([]);
    setExternalProviders([]);
    setExternalWarnings([]);
    setExternalError("");
    setExternalStep(false);
    setPaidSuggestions([]);
    setPaidError("");
    setPaidSearchStarted(false);
    setPaidSelection(null);
    setExternalPersistenceWarning(false);
    setConfirmExternalImageRights(false);
    try {
      const response = await onSearchCatalogue(search);
      if (requestId !== catalogueSearchRequestId.current) return;
      setCatalogueSuggestions(response.data);
      const privateImages = response.privateImages ?? [];
      setPrivateImageSuggestions(privateImages);
      if (privateImages[0]) {
        void loadPrivateImagePreview(privateImages[0].id, requestId);
      }
    } catch {
      if (requestId !== catalogueSearchRequestId.current) return;
      setCatalogueSuggestions([]);
      setPrivateImageSuggestions([]);
      clearPrivateImagePreview();
      setCatalogueError("Impossible de rechercher dans le catalogue vérifié. Réessayez.");
    } finally {
      if (requestId === catalogueSearchRequestId.current) {
        setCatalogueSearching(false);
      }
    }
  }

  function updateCatalogueSearch(
    field: keyof CatalogueImageSearch,
    value: string,
  ) {
    catalogueSearchRequestId.current += 1;
    externalSearchRequestId.current += 1;
    paidSearchRequestId.current += 1;
    setCatalogueSearching(false);
    setExternalSearching(false);
    setPaidSearching(false);
    setCatalogueSearch((current) => ({ ...current, [field]: value }));
    setCatalogueSuggestions([]);
    setPrivateImageSuggestions([]);
    clearPrivateImagePreview();
    setCatalogueSelection(null);
    setSelectedFrameImage(null);
    setCatalogueError("");
    setExternalSuggestions([]);
    setExternalProviders([]);
    setExternalWarnings([]);
    setExternalSelection(null);
    setExternalError("");
    setExternalStep(false);
    setPaidSuggestions([]);
    setPaidError("");
    setPaidSearchStarted(false);
    setPaidSelection(null);
    setExternalPersistenceWarning(false);
    setConfirmExternalImageRights(false);
  }

  function clearPrivateImagePreview() {
    if (privateImagePreviewUrl.current) {
      URL.revokeObjectURL(privateImagePreviewUrl.current);
      privateImagePreviewUrl.current = null;
    }
    setPrivateImagePreview(null);
    setPrivateImagePreviewError("");
  }

  function clearFrameImageFilePreview() {
    if (frameImageFilePreviewUrl.current) {
      URL.revokeObjectURL(frameImageFilePreviewUrl.current);
      frameImageFilePreviewUrl.current = null;
    }
    setFrameImageFilePreview(null);
  }

  async function loadPrivateImagePreview(imageId: string, requestId: number) {
    try {
      const blob = await onReadFrameImage(imageId);
      if (requestId !== catalogueSearchRequestId.current) return;
      const previewUrl = URL.createObjectURL(blob);
      if (privateImagePreviewUrl.current) {
        URL.revokeObjectURL(privateImagePreviewUrl.current);
      }
      privateImagePreviewUrl.current = previewUrl;
      setPrivateImagePreview(previewUrl);
      setPrivateImagePreviewError("");
    } catch {
      if (requestId !== catalogueSearchRequestId.current) return;
      setPrivateImagePreview(null);
      setPrivateImagePreviewError("Impossible d’afficher cette image privée.");
    }
  }

  function chooseFrameImageFile(file: File | undefined) {
    if (!file) return;
    if (
      !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
      file.size > 10 * 1024 * 1024
    ) {
      setFrameImageUploadError(
        "Choisissez une image JPEG, PNG ou WebP de 10 Mo maximum.",
      );
      return;
    }
    clearFrameImageFilePreview();
    const previewUrl = URL.createObjectURL(file);
    frameImageFilePreviewUrl.current = previewUrl;
    setFrameImageFile(file);
    setFrameImageFilePreview(previewUrl);
    setCropZoom(1);
    setCropX(50);
    setCropY(50);
    setFrameImageUploadError("");
  }

  async function uploadSelectedFrameImage() {
    if (!frameImageFile) {
      setFrameImageUploadError("Choisissez une image à importer.");
      return;
    }
    if (!catalogueSearch.brand?.trim() || !catalogueSearch.reference?.trim()) {
      setFrameImageUploadError(
        "Renseignez la marque et la référence avant d’importer l’image.",
      );
      return;
    }
    if (frameImageVisibility === "PUBLIC" && !confirmPublicSharing) {
      setFrameImageUploadError(
        "Confirmez votre autorisation de partager cette image.",
      );
      return;
    }

    setFrameImageUploading(true);
    setFrameImageUploadError("");
    try {
      const preparedImage = await prepareFrameImage(
        frameImageFile,
        cropZoom,
        cropX,
        cropY,
      );
      const result = await onUploadFrameImage(preparedImage, {
        brand: catalogueSearch.brand.trim(),
        reference: catalogueSearch.reference.trim(),
        model: catalogueSearch.model?.trim() || undefined,
        color: catalogueSearch.color?.trim() || undefined,
        ean: catalogueSearch.ean?.trim() || undefined,
        visibility: frameImageVisibility,
        ...(frameImageVisibility === "PUBLIC"
          ? { confirmPublicSharing: true }
          : {}),
      });
      if (
        uploadedFrameImage &&
        uploadedFrameImage.id !== result.id
      ) {
        try {
          await onDeleteFrameImage(uploadedFrameImage.id);
        } catch (reason) {
          let cleanupMessage = "";
          try {
            await onDeleteFrameImage(result.id);
          } catch (cleanupReason) {
            cleanupMessage =
              cleanupReason instanceof Error
                ? ` La nouvelle image n’a pas pu être supprimée : ${cleanupReason.message}`
                : " La nouvelle image n’a pas pu être supprimée.";
          }
          throw new Error(
            `${reason instanceof Error ? reason.message : "L’image précédente n’a pas pu être remplacée."}${cleanupMessage}`,
          );
        }
      }
      setUploadedFrameImage(result);
      setSelectedFrameImage(result);
      setCatalogueSelection(null);
      setExternalSelection(null);
      setPaidSelection(null);
      setExternalPersistenceWarning(false);
      setFrameImageUploadError("");
    } catch (reason) {
      setFrameImageUploadError(
        reason instanceof Error &&
          reason.message === "Renseignez la marque et la référence avant d’importer l’image."
          ? reason.message
          : "Impossible de préparer ou d’importer cette image. Vérifiez le fichier et réessayez.",
      );
    } finally {
      setFrameImageUploading(false);
    }
  }

  async function discardUploadedFrameImage() {
    if (!uploadedFrameImage) return;
    await onDeleteFrameImage(uploadedFrameImage.id);
    setUploadedFrameImage(null);
    if (selectedFrameImage?.id === uploadedFrameImage.id) {
      setSelectedFrameImage(null);
    }
  }

  async function createWithSelectedImage(createAnother = false) {
    if (selectedExternalImage) {
      if (!confirmExternalImageRights) {
        setFrameImageUploadError("Confirmez votre droit d’utiliser cette image.");
        return;
      }
      const brand = catalogueSearch.brand?.trim();
      const reference = catalogueSearch.reference?.trim();
      if (!brand || !reference) {
        setFrameImageUploadError("Renseignez la marque et la référence avant d’utiliser cette image.");
        return;
      }
      setFrameImageUploading(true);
      setFrameImageUploadError("");
      try {
        const imageUrl = selectedExternalImage.originalImageUrl || selectedExternalImage.imageUrl;
        if (!imageUrl.startsWith("https://")) {
          throw new Error("Image source indisponible.");
        }
        const response = await fetch(imageUrl, {
          mode: "cors",
          credentials: "omit",
        });
        if (!response.ok) throw new Error("Image source indisponible.");
        const blob = await response.blob();
        if (
          !["image/jpeg", "image/png", "image/webp"].includes(blob.type) ||
          blob.size > 10 * 1024 * 1024
        ) {
          throw new Error("Format d’image non pris en charge.");
        }
        const sourceFile = new File([blob], "image-selectionnee", {
          type: blob.type,
        });
        const imageFile = await prepareFrameImage(sourceFile, 1, 50, 50);
        const uploaded = await onUploadFrameImage(imageFile, {
          brand,
          reference,
          model: catalogueSearch.model?.trim() || undefined,
          color: catalogueSearch.color?.trim() || undefined,
          ean: catalogueSearch.ean?.trim() || undefined,
          visibility: "PRIVATE",
        });
        setUploadedFrameImage(uploaded);
        setSelectedFrameImage(uploaded);
        await createStock(null, uploaded.id, createAnother);
      } catch {
        setFrameImageUploadError(safeImageSearchError());
      } finally {
        setFrameImageUploading(false);
      }
      return;
    }

    if (selectedFrameImage) {
      await createStock(null, selectedFrameImage.id, createAnother);
      return;
    }
    if (catalogueSelection) {
      await createStock(catalogueSelection, null, createAnother);
    }
  }

  async function addStockToDuplicate() {
    if (!duplicateStock || !onReceiveStock) return;
    if (!Number.isInteger(initialQty) || initialQty < 1) {
      setDuplicateError("La quantité à ajouter doit être au moins égale à 1.");
      return;
    }
    if (!isPurchasePriceValid) {
      setDuplicateError("Le prix d’achat doit être un montant valide.");
      return;
    }
    setSubmitting(true);
    setDuplicateError("");
    try {
      await onReceiveStock(String(duplicateStock.id), {
        quantite: initialQty,
        ...(purchasePrice
          ? { cout_unitaire: normalizeSellingPrice(purchasePrice) }
          : {}),
        note: "Ajout depuis la création d’un article déjà existant.",
      });
      setCreatedStockToast(duplicateStock);
      setCreatedStockToastMessage("Stock ajouté");
      setNewStockOpen(false);
      setCatalogueStep(false);
      setDuplicateStock(null);
    } catch {
      setDuplicateError("Impossible d’ajouter le stock à l’article existant. Réessayez.");
    } finally {
      setSubmitting(false);
    }
  }

  function startImageSelection(createAnother = false) {
    catalogueSearchRequestId.current += 1;
    externalSearchRequestId.current += 1;
    paidSearchRequestId.current += 1;
    const initialSearch: CatalogueImageSearch = {
      brand: frameBrand.trim(),
      reference: frameReference.trim() || frameBrandReference.trim(),
      model: frameModel.trim(),
      color: frameColor.trim(),
      ean: frameBarcode.trim(),
    };
    setCatalogueSearch(initialSearch);
    setCatalogueSuggestions([]);
    setPrivateImageSuggestions([]);
    setCatalogueSelection(null);
    setSelectedFrameImage(null);
    setExternalSelection(null);
    setPaidSelection(null);
    setExternalSuggestions([]);
    setExternalProviders([]);
    setExternalWarnings([]);
    setExternalError("");
    setExternalStep(false);
    setPaidSuggestions([]);
    setPaidError("");
    setPaidSearchStarted(false);
    setExternalSearching(false);
    setPaidSearching(false);
    setCatalogueError("");
    setStockSubmitError("");
    setImageTab("photo");
    setConfirmExternalImageRights(false);
    setCreateAnotherAfterImage(createAnother);
    setCatalogueStep(true);
  }

  function hasStockDraft() {
    return Boolean(
      sellingPrice ||
        purchasePrice ||
        frameBrandReference ||
        frameBrand ||
        frameModel ||
        frameReference ||
        frameColor ||
        frameBarcode ||
        frameCalibre ||
        frameBridge ||
        frameTemple ||
        frameSize ||
        lensSupplyDays ||
        rightPower ||
        leftPower ||
        frameImageFile ||
        uploadedFrameImage ||
        selectedFrameImage ||
        catalogueSelection ||
        articleType !== "VERRE_VUE" ||
        lensDesign !== "SIMPLE" ||
        lensTreatment !== "BLEU" ||
        frameAge !== "ADULTE" ||
        frameSex !== "MIXTE" ||
        initialQty !== 10 ||
        initialThreshold !== 3 ||
        selectedLocationId !== String(locations[0]?.id ?? ""),
    );
  }

  async function closeNewStockModal() {
    if (frameImageUploading) return;
    if (
      hasStockDraft() &&
      !window.confirm("Les informations saisies seront perdues. Fermer sans enregistrer ?")
    ) {
      return;
    }
    try {
      await discardUploadedFrameImage();
      clearFrameImageFilePreview();
      setFrameImageFile(null);
      setSelectedFrameImage(null);
      setNewStockOpen(false);
      setCatalogueStep(false);
      setCreateAnotherAfterImage(false);
    } catch {
      setFrameImageUploadError("Impossible d’annuler l’import de cette image. Réessayez.");
    }
  }
  closeNewStockModalRef.current = closeNewStockModal;

  async function createStock(
    selection: typeof catalogueSelection,
    frameImageUploadId: string | null = null,
    createAnother = false,
  ) {
    if (stockSubmitLock.current) return;
    stockSubmitLock.current = true;
    setSubmitting(true);
    setStockSubmitError("");
    try {
      if (!isPurchasePriceValid) {
        throw new Error('Le coût d’achat doit être un montant TND valide à trois décimales maximum.');
      }
      if (isLensItem && !lensPowersValid) {
        throw new Error("Les puissances doivent être comprises entre −20,00 et +20,00 par pas de 0,25.");
      }
      if (
        uploadedFrameImage &&
        uploadedFrameImage.id !== frameImageUploadId
      ) {
        await discardUploadedFrameImage();
      }
      creationRequestId.current ??= crypto.randomUUID();
      const created = await onCreateStock({
        emplacement_id: selectedLocationId,
        type_article: articleType,
        unite_stock:
          articleType === "VERRE_VUE"
            ? "PAIRE"
            : articleType === "LENTILLE"
              ? "BOITE"
              : "PIECE",
        ...(articleType === "LENTILLE" && boxContent
          ? { contenance_boite: Number(boxContent) }
          : {}),
        ...(articleType === "LENTILLE" && lensWearType
          ? { port_lentilles: lensWearType }
          : {}),
        ...(articleType === "LENTILLE" && lensSupplyDays
          ? { duree_approvisionnement_lentilles_jours: Number(lensSupplyDays) }
          : {}),
        ...(isLensItem
          ? {
              conception_verre: lensDesign,
              traitement_verre: lensTreatment,
              puissance_droite: Number(rightPower),
              puissance_gauche: Number(leftPower),
            }
          : articleType === "MONTURE"
            ? {
              marque_reference: frameBrandReference.trim(),
            marque: frameBrand.trim() || undefined,
            modele: frameModel.trim() || undefined,
            reference: frameReference.trim() || undefined,
            couleur: frameColor.trim() || undefined,
            code_couleur: frameColorCode.trim() || undefined,
            code_barres: frameBarcode.trim() || undefined,
            calibre_mm: frameCalibre ? Number(frameCalibre) : undefined,
            pont_mm: frameBridge ? Number(frameBridge) : undefined,
            branche_mm: frameTemple ? Number(frameTemple) : undefined,
              age_monture: frameAge,
              public_cible: frameSex,
              taille_monture:
                frameSize.trim() ||
                formaterDimensions(
                  Number(frameCalibre) || null,
                  Number(frameBridge) || null,
                  Number(frameTemple) || null,
                ),
            }
            : { marque_reference: frameBrandReference.trim() }),
        ...(selection
          ? {
              catalogueProductId: selection.productId,
              ...(selection.variantId
                ? { catalogueVariantId: selection.variantId }
                : {}),
              catalogueImageId: selection.imageId,
            }
          : {}),
        ...(frameImageUploadId ? { frameImageUploadId } : {}),
        creationRequestId: creationRequestId.current,
        quantite_disponible: initialQty,
        seuil_reapprovisionnement: initialThreshold,
        prix_vente: normalizeSellingPrice(sellingPrice),
        ...(purchasePrice
          ? { prix_achat: normalizeSellingPrice(purchasePrice) }
          : {}),
      });
      const createdRecord =
        created && typeof created === "object"
          ? (created as Record<string, unknown>)
          : {};
      setCreatedStockToast(createdRecord);
      setCreatedStockToastMessage("Article créé");
      setCatalogueStep(false);
      setCatalogueSelection(null);
      setSelectedFrameImage(null);
      setUploadedFrameImage(null);
      setFrameImageFile(null);
      clearFrameImageFilePreview();
      setPrivateImageSuggestions([]);
      clearPrivateImagePreview();
      setExternalSelection(null);
      setExternalSuggestions([]);
      setExternalProviders([]);
      setExternalWarnings([]);
      setExternalError("");
      setExternalStep(false);
      setPaidSelection(null);
      setPaidSuggestions([]);
      setPaidError("");
      setPaidSearchStarted(false);
      setExternalPersistenceWarning(false);
      setConfirmExternalImageRights(false);
      setConfirmPublicSharing(false);
      setFrameImageVisibility("PRIVATE");
      setFrameImageUploadError("");
      setCatalogueError("");
      setSellingPrice("");
      setPurchasePrice("");
      setLensSupplyDays("");
      setStockSubmitError("");
      creationRequestId.current = null;
      if (createAnother) {
        setArticleType("VERRE_VUE");
        setLensDesign("SIMPLE");
        setLensTreatment("BLEU");
        setRightPower("");
        setLeftPower("");
        setFrameBrandReference("");
        resetFrameIdentity();
        setFrameAge("ADULTE");
        setFrameSex("MIXTE");
        setFrameSize("");
        setInitialQty(10);
        setInitialThreshold(3);
        setSelectedLocationId(String(locations[0]?.id ?? ""));
        setCatalogueSearch({ reference: "" });
        setCatalogueSuggestions([]);
        setCatalogueError("");
        setExternalError("");
        setPaidError("");
        setFrameImageVisibility("PRIVATE");
        setConfirmPublicSharing(false);
        setFrameImageUploadError("");
        setDuplicateStock(null);
        setDuplicateError("");
        setImageTab("photo");
        setCreateAnotherAfterImage(false);
        setNewStockOpen(true);
      } else {
        setNewStockOpen(false);
      }
    } catch (reason) {
      setStockSubmitError(
        reason instanceof Error
          ? reason.message
          : "Impossible de créer le stock. Réessayez.",
      );
    } finally {
      stockSubmitLock.current = false;
      setSubmitting(false);
    }
  }

  function openStockImageEditor(
    item: Record<string, unknown>,
    title: string,
  ) {
    const catalogueProduct = item.catalogueProduct as
      | Record<string, unknown>
      | null
      | undefined;
    const uploadedImage = item.frameImageUpload as
      | Record<string, unknown>
      | null
      | undefined;
    const reference =
      catalogueProduct?.reference ?? uploadedImage?.reference ?? item.marque_reference;
    setEditingImageBrand(
      String(catalogueProduct?.brand ?? uploadedImage?.brand ?? ""),
    );
    setEditingImageReference(String(reference ?? ""));
    setEditingStockImage({ ...item, title });
    setEditingImageFile(null);
    setEditingImageError("");
    setEditingCatalogueSuggestions([]);
    setEditingCatalogueSelection(null);
    setEditingCatalogueError("");
    editingCatalogueSearchRequestId.current += 1;
    setEditingStoredImagePreview(null);
    if (editingImagePreviewUrl.current) {
      URL.revokeObjectURL(editingImagePreviewUrl.current);
      editingImagePreviewUrl.current = null;
    }
    if (editingStoredImagePreviewUrl.current) {
      URL.revokeObjectURL(editingStoredImagePreviewUrl.current);
      editingStoredImagePreviewUrl.current = null;
    }
    setEditingImagePreview(null);
  }

  function closeStockImageEditor() {
    if (editingImageBusy) return;
    editingCatalogueSearchRequestId.current += 1;
    setEditingStockImage(null);
    setEditingImageFile(null);
    setEditingImageError("");
    setEditingCatalogueSuggestions([]);
    setEditingCatalogueSelection(null);
    setEditingCatalogueError("");
    setEditingStoredImagePreview(null);
    if (editingImagePreviewUrl.current) {
      URL.revokeObjectURL(editingImagePreviewUrl.current);
      editingImagePreviewUrl.current = null;
    }
    if (editingStoredImagePreviewUrl.current) {
      URL.revokeObjectURL(editingStoredImagePreviewUrl.current);
      editingStoredImagePreviewUrl.current = null;
    }
    setEditingImagePreview(null);
  }

  function chooseEditingImageFile(file: File | undefined) {
    if (!file) return;
    if (
      !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
      file.size > 10 * 1024 * 1024
    ) {
      setEditingImageError(
        "Choisissez une image JPEG, PNG ou WebP de 10 Mo maximum.",
      );
      return;
    }
    if (editingImagePreviewUrl.current) {
      URL.revokeObjectURL(editingImagePreviewUrl.current);
    }
    const previewUrl = URL.createObjectURL(file);
    editingImagePreviewUrl.current = previewUrl;
    setEditingImageFile(file);
    setEditingImagePreview(previewUrl);
    setEditingCatalogueSelection(null);
    setEditingImageError("");
  }

  async function searchEditingCatalogueImages() {
    const requestId = ++editingCatalogueSearchRequestId.current;
    const brand = editingImageBrand.trim();
    const reference = editingImageReference.trim();
    setEditingCatalogueSelection(null);
    if (!brand && !reference) {
      setEditingCatalogueError("Indiquez une marque ou une référence.");
      setEditingCatalogueSuggestions([]);
      return;
    }

    setEditingCatalogueSearching(true);
    setEditingCatalogueError("");
    setEditingCatalogueSuggestions([]);
    try {
      const response = await onSearchCatalogue({ brand, reference });
      if (requestId !== editingCatalogueSearchRequestId.current) return;
      setEditingCatalogueSuggestions(
        response.data.filter((suggestion) => suggestion.images.length > 0),
      );
    } catch (reason) {
      if (requestId !== editingCatalogueSearchRequestId.current) return;
      setEditingCatalogueError(
        reason instanceof Error
          ? reason.message
          : "Impossible de rechercher des images vérifiées.",
      );
    } finally {
      if (requestId === editingCatalogueSearchRequestId.current) {
        setEditingCatalogueSearching(false);
      }
    }
  }

  function chooseEditingCatalogueImage(
    suggestion: CatalogueImageSuggestion,
    imageId: string,
  ) {
    setEditingCatalogueSelection({
      productId: suggestion.product.id,
      variantId: suggestion.variant?.id ?? null,
      imageId,
    });
    setEditingImageFile(null);
    setEditingImagePreview(null);
    if (editingImagePreviewUrl.current) {
      URL.revokeObjectURL(editingImagePreviewUrl.current);
      editingImagePreviewUrl.current = null;
    }
    setEditingImageError("");
  }

  async function replaceStockImage() {
    if (!editingStockImage || (!editingImageFile && !editingCatalogueSelection)) {
      return;
    }
    if (editingCatalogueSelection) {
      setEditingImageBusy(true);
      setEditingImageError("");
      try {
        await onUpdateStock(String(editingStockImage.id), {
          seuil_reapprovisionnement: Number(
            editingStockImage.seuil_reapprovisionnement ?? 0,
          ),
          catalogueProductId: editingCatalogueSelection.productId,
          catalogueVariantId: editingCatalogueSelection.variantId,
          catalogueImageId: editingCatalogueSelection.imageId,
          frameImageUploadId: null,
        });
        setEditingStockImage(null);
        setEditingCatalogueSelection(null);
      } catch (reason) {
        setEditingImageError(
          reason instanceof Error
            ? reason.message
            : "Impossible de remplacer l’image du stock.",
        );
      } finally {
        setEditingImageBusy(false);
      }
      return;
    }
    if (!editingImageFile) return;
    if (!editingImageBrand.trim() || !editingImageReference.trim()) {
      setEditingImageError("Renseignez la marque et la référence de la monture.");
      return;
    }

    setEditingImageBusy(true);
    setEditingImageError("");
    let uploadedImage: FrameImageUploadResult | null = null;
    try {
      uploadedImage = await onUploadFrameImage(editingImageFile, {
        brand: editingImageBrand.trim(),
        reference: editingImageReference.trim(),
        visibility: "PRIVATE",
      });
      await onUpdateStock(String(editingStockImage.id), {
        seuil_reapprovisionnement: Number(
          editingStockImage.seuil_reapprovisionnement ?? 0,
        ),
        catalogueImageId: null,
        frameImageUploadId: uploadedImage.id,
      });
      setEditingStockImage(null);
      setEditingImageFile(null);
      setEditingImagePreview(null);
      setEditingStoredImagePreview(null);
      if (editingImagePreviewUrl.current) {
        URL.revokeObjectURL(editingImagePreviewUrl.current);
        editingImagePreviewUrl.current = null;
      }
    } catch (reason) {
      let cleanupFailure = "";
      if (uploadedImage) {
        try {
          await onDeleteFrameImage(uploadedImage.id);
        } catch (cleanupReason) {
          cleanupFailure =
            cleanupReason instanceof Error
              ? ` L’import temporaire n’a pas pu être supprimé : ${cleanupReason.message}`
              : " L’import temporaire n’a pas pu être supprimé.";
        }
      }
      setEditingImageError(
        `${reason instanceof Error ? reason.message : "Impossible de remplacer l’image du stock."}${cleanupFailure}`,
      );
    } finally {
      setEditingImageBusy(false);
    }
  }

  async function removeStockImage() {
    if (!editingStockImage) return;
    setEditingImageBusy(true);
    setEditingImageError("");
    try {
      await onUpdateStock(String(editingStockImage.id), {
        seuil_reapprovisionnement: Number(
          editingStockImage.seuil_reapprovisionnement ?? 0,
        ),
        catalogueImageId: null,
        frameImageUploadId: null,
      });
      setEditingStockImage(null);
      setEditingStoredImagePreview(null);
    } catch (reason) {
      setEditingImageError(
        reason instanceof Error
          ? reason.message
          : "Impossible de retirer l’image de ce stock.",
      );
    } finally {
      setEditingImageBusy(false);
    }
  }

  function openStockMovement(
    item: Record<string, unknown>,
    type: string,
    quick = false,
  ) {
    const location = item.location as Record<string, unknown> | undefined;
    const physicalQty = Number(
      optimisticQuantities[String(item.id)] ?? item.quantite_disponible ?? 0,
    );
    const reserved = Number(item.quantite_reservee ?? 0);
    setMovType(type);
    setMovQty(1);
    setMovRef("");
    setMovNote("");
    setMovementCost("");
    setMovementError("");
    setTransferLocationId("");
    setMovementModal({
      stockId: String(item.id),
      productTitle: inventoryItemTitle(item),
      currentQty: physicalQty,
      currentAvailable: Number(item.disponible_reel ?? physicalQty - reserved),
      currentReserved: reserved,
      locationId: String(item.emplacement_id ?? location?.id ?? ""),
      quick,
    });
  }

  async function searchScannedBarcode() {
    const ean = searchTerm.replace(/\s/g, "");
    if (!/^\d{8,14}$/.test(ean) || !barcodeSearchCallback.current) return;
    barcodeSearchTerm.current = ean;
    setSearchTerm(ean);
    setInventorySearchError("");
    setInventoryLoading(true);
    inventoryAbortController.current?.abort();
    const requestId = ++inventorySearchRequestId.current;
    try {
      const item = await barcodeSearchCallback.current(ean);
      if (requestId !== inventorySearchRequestId.current) return;
      setRemoteInventoryData({ data: [item], meta: { totalPages: 1 } });
      setInventoryPage(1);
    } catch (reason) {
      if (requestId !== inventorySearchRequestId.current) return;
      setRemoteInventoryData({ data: [], meta: { totalPages: 1 } });
      setInventorySearchError(
        reason instanceof Error
          ? reason.message
          : "Aucun article ne correspond à ce code-barres.",
      );
    } finally {
      if (requestId === inventorySearchRequestId.current) {
        setInventoryLoading(false);
      }
    }
  }

  function flashStockRow(stockId: string) {
    setRecentlyUpdatedStockId(stockId);
    if (recentUpdateTimer.current !== null) {
      window.clearTimeout(recentUpdateTimer.current);
    }
    recentUpdateTimer.current = window.setTimeout(
      () => setRecentlyUpdatedStockId(""),
      1400,
    );
  }

  function currentViewState() {
    return {
      q: searchTerm,
      brand: inventoryBrandFilter,
      color: inventoryColorFilter,
      audience: inventoryAudienceFilter,
      location: inventoryLocationFilter,
      type: inventoryTypeFilter,
      sort: inventorySort,
      order: inventorySortOrder,
      tab: activeTab,
    } as const;
  }

  function saveInventoryView() {
    const key = `lunetty-inventory-view:${userId ?? "local"}`;
    window.localStorage.setItem(
      key,
      writeInventoryViewState("", currentViewState()),
    );
    setSavedViewAvailable(true);
  }

  function applySavedInventoryView() {
    const saved = window.localStorage.getItem(
      `lunetty-inventory-view:${userId ?? "local"}`,
    );
    if (!saved) return;
    const view = readInventoryViewState(saved);
    setSearchTerm(view.q);
    setInventoryBrandFilter(view.brand);
    setInventoryColorFilter(view.color);
    setInventoryAudienceFilter(view.audience);
    setInventoryLocationFilter(view.location);
    setInventoryTypeFilter(view.type);
    setInventorySort(view.sort);
    setInventorySortOrder(view.order);
    setActiveTab(view.tab);
    setInventoryPage(1);
  }

  function resetInventoryFilters() {
    barcodeSearchTerm.current = null;
    setSearchTerm("");
    setInventoryBrandFilter("");
    setInventoryColorFilter("");
    setInventoryAudienceFilter("");
    setInventoryLocationFilter("");
    setInventoryTypeFilter("");
    setInventorySort("date");
    setInventorySortOrder("desc");
    setActiveTab("all");
    setInventoryPage(1);
  }

  async function toggleStockDetails(item: Record<string, unknown>) {
    const stockId = String(item.id);
    if (expandedStockIds.includes(stockId)) {
      setExpandedStockIds((current) => current.filter((id) => id !== stockId));
      return;
    }
    setExpandedStockIds((current) => [...current, stockId]);
    if (expandedMovements[stockId] || expandedMovementLoading.includes(stockId)) return;
    setExpandedMovementLoading((current) => [...current, stockId]);
    setExpandedMovementErrors((current) => ({ ...current, [stockId]: "" }));
    try {
      const response = await onLoadMovements(stockId);
      setExpandedMovements((current) => ({
        ...current,
        [stockId]: recordsFromResponse(response).slice(0, 5),
      }));
    } catch (reason) {
      setExpandedMovementErrors((current) => ({
        ...current,
        [stockId]:
          reason instanceof Error
            ? reason.message
            : "Impossible de charger les mouvements récents.",
      }));
    } finally {
      setExpandedMovementLoading((current) =>
        current.filter((id) => id !== stockId),
      );
    }
  }

  async function saveInlinePrice(stockId: string) {
    if (!inlinePrice || inlinePrice.stockId !== stockId) return;
    if (!isValidSellingPrice(inlinePrice.value)) {
      setInlinePrice((current) =>
        current ? { ...current, error: "Saisissez un prix valide." } : current,
      );
      return;
    }
    try {
      await onUpdateStock(stockId, {
        prix_vente: normalizeSellingPrice(inlinePrice.value),
      });
      flashStockRow(stockId);
      setInlinePrice(null);
    } catch (reason) {
      setInlinePrice((current) =>
        current
          ? {
              ...current,
              error:
                reason instanceof Error
                  ? reason.message
                  : "Impossible d’enregistrer le prix.",
            }
          : current,
      );
    }
  }

  function startIdentityEdit(item: Record<string, unknown>) {
    const catalogueProduct =
      item.catalogueProduct && typeof item.catalogueProduct === "object"
        ? item.catalogueProduct as Record<string, unknown>
        : {};
    setIdentityDraft({
      brand: String(item.marque ?? catalogueProduct.brand ?? ""),
      model: String(item.modele ?? catalogueProduct.model ?? ""),
      color: String(item.couleur ?? ""),
      supplyDays: String(item.duree_approvisionnement_lentilles_jours ?? ""),
    });
    setIdentityEditError("");
    setIdentityEditStock(item);
  }

  async function saveIdentityEdit() {
    if (!identityEditStock) return;
    setIdentityEditSaving(true);
    setIdentityEditError("");
    try {
      await onUpdateStock(String(identityEditStock.id), {
        ...(identityEditStock.type_article === "LENTILLE"
          ? {
              duree_approvisionnement_lentilles_jours:
                identityDraft.supplyDays === "" ? null : Number(identityDraft.supplyDays),
            }
          : {
              marque: identityDraft.brand.trim() || null,
              modele: identityDraft.model.trim() || null,
              couleur: identityDraft.color.trim() || null,
            }),
      });
      flashStockRow(String(identityEditStock.id));
      setIdentityEditStock(null);
    } catch (reason) {
      setIdentityEditError(
        reason instanceof Error
          ? reason.message
          : "Impossible de compléter l’identité de cet article.",
      );
    } finally {
      setIdentityEditSaving(false);
    }
  }

  function exportSelectedRows() {
    const selected = rawItems.filter((item) =>
      selectedStockIds.includes(String(item.id)),
    );
    const escape = (value: unknown) =>
      `"${String(value ?? "").replace(/"/g, '""')}"`;
    const rows = [
      ["Marque", "Modèle", "Référence", "Emplacement", "Disponible", "Réservé"],
      ...selected.map((item) => {
        const location = item.location as Record<string, unknown> | undefined;
        return [
          item.marque,
          item.modele,
          item.reference ?? item.marque_reference,
          location?.nom,
          Number(item.quantite_disponible ?? 0) -
            Number(item.quantite_reservee ?? 0),
          item.quantite_reservee,
        ];
      }),
    ];
    const blob = new Blob(
      [rows.map((row) => row.map(escape).join(";")).join("\r\n")],
      { type: "text/csv;charset=utf-8" },
    );
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "selection-stock-lunetty.csv";
    anchor.click();
    URL.revokeObjectURL(url);
  }

  function printStockLabel(item: Record<string, unknown>) {
    const printWindow = window.open("", "_blank", "width=480,height=320");
    if (!printWindow) {
      setReceiptToast("Autorisez les fenêtres pop-up pour imprimer l’étiquette.");
      return;
    }
    const escapeHtml = (value: unknown) =>
      String(value ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
    const catalogueProduct =
      item.catalogueProduct && typeof item.catalogueProduct === "object"
        ? item.catalogueProduct as Record<string, unknown>
        : {};
    const brand = String(item.marque ?? catalogueProduct.brand ?? "");
    const model = String(item.modele ?? catalogueProduct.model ?? "");
    const reference = String(item.reference ?? item.code_barres ?? item.marque_reference ?? "");
    const dimensions = formaterDimensions(
      typeof item.calibre_mm === "number" ? item.calibre_mm : null,
      typeof item.pont_mm === "number" ? item.pont_mm : null,
      typeof item.branche_mm === "number" ? item.branche_mm : null,
    );
    const price =
      item.prix_vente === null || item.prix_vente === undefined
        ? "Prix non défini"
        : formatCurrency(String(item.prix_vente), "TND");
    printWindow.document.write(`<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Étiquette stock</title><style>
      @page{size:70mm 38mm;margin:3mm}*{box-sizing:border-box}body{margin:0;font:12px Arial,sans-serif;color:#29241e}
      article{width:64mm;min-height:32mm;border:1px solid #b9a783;border-radius:4px;padding:3mm;display:grid;align-content:space-between}
      small{font-size:9px;color:#62594e;text-transform:uppercase;letter-spacing:.08em}h1{font-size:14px;margin:2mm 0}
      p{margin:1mm 0;font-size:10px}strong{font-size:13px}
      </style></head><body><article>
        <div><small>${escapeHtml(brand)}</small><h1>${escapeHtml(model || "Modèle non renseigné")}</h1></div>
        <p>${escapeHtml(reference)}${dimensions ? ` · ${escapeHtml(dimensions)}` : ""}</p>
        <strong>${escapeHtml(price)}</strong>
      </article><script>window.onload=()=>{window.focus();window.print();window.close()}</script></body></html>`);
    printWindow.document.close();
  }

  async function undoQuickReceipt() {
    if (!receiptUndo || !onAdjustStock) return;
    const undo = receiptUndo;
    setReceiptUndoError("");
    setReceiptToast("Annulation de la réception…");
    setOptimisticQuantities((current) => ({
      ...current,
      [undo.stockId]: undo.previousQuantity,
    }));
    try {
      await onAdjustStock(
        undo.stockId,
        undo.previousQuantity,
        "Annulation de la réception rapide",
      );
      flashStockRow(undo.stockId);
      setReceiptUndo(null);
      setReceiptToast("Réception annulée.");
      if (receiptUndoTimer.current !== null) {
        window.clearTimeout(receiptUndoTimer.current);
      }
      receiptUndoTimer.current = window.setTimeout(() => setReceiptToast(""), 3000);
    } catch (reason) {
      setOptimisticQuantities((current) => ({
        ...current,
        [undo.stockId]: undo.previousQuantity + undo.receivedQuantity,
      }));
      setReceiptUndoError(
        reason instanceof Error
          ? reason.message
          : "Impossible d’annuler cette réception.",
      );
      setReceiptToast("L’annulation a échoué.");
    }
  }

  const hasActiveInventoryFilters = Boolean(
    searchTerm ||
      inventoryBrandFilter ||
      inventoryColorFilter ||
      inventoryAudienceFilter ||
      inventoryTypeFilter ||
      inventoryLocationFilter ||
      activeTab !== "all",
  );
  const activeInventoryFilterLabel =
    searchTerm ||
    inventoryBrandFilter ||
    inventoryColorFilter ||
    inventoryAudienceFilter ||
    inventoryTypeFilter ||
    inventoryLocationFilter ||
    (activeTab === "low" ? "Stock bas" : activeTab === "out" ? "Ruptures" : "");
  const inventoryLoadError = inventorySearchError || inventorySummaryError;
  const retryInventoryLoad = () => {
    setInventorySearchError("");
    setInventorySummaryError("");
    setRefreshToken((current) => current + 1);
    onRetryPageData?.();
  };

  return (
    <div className="opt-inventory-page">
      {/* KPI Stats Bar */}
      {inventoryLoadError && (
        <div className="inventory-load-error" role="alert">
          <span>{inventoryLoadError}</span>
          <button className="button secondary" onClick={retryInventoryLoad} type="button">
            Réessayer
          </button>
        </div>
      )}
      <div className="inventory-kpi-grid" aria-label="Résumé de l’inventaire">
        <button
          className="inventory-kpi-card"
          type="button"
          onClick={resetInventoryFilters}
          aria-label="Afficher toutes les références"
        >
          <span>Références</span>
          <strong>{summaryReferences || "Aucun article"}</strong>
          <small>{summaryUnits} articles · {summaryReserved} réservés</small>
        </button>
        <button
          className="inventory-kpi-card"
          type="button"
          onClick={resetInventoryFilters}
          aria-label="Afficher les articles en stock"
        >
          <span>Articles en stock</span>
          <strong>{summaryUnits || "—"}</strong>
          <small>Stock physique toutes lignes confondues</small>
        </button>
        <div className="inventory-kpi-card inventory-kpi-value-card">
          <span>Valeur du stock</span>
          <strong>
            Achat&nbsp;: {inventorySummary?.valeur_achat
              ? formatCurrency(String(inventorySummary.valeur_achat), "TND")
              : "—"}
          </strong>
          <small>
            Vente&nbsp;: {inventorySummary?.valeur_vente
              ? formatCurrency(String(inventorySummary.valeur_vente), "TND")
              : "Non calculée"}
          </small>
        </div>
        <button
          className={`inventory-kpi-card ${activeTab === "low" ? "selected" : ""}`}
          type="button"
          onClick={() => {
            setActiveTab("low");
            setInventoryPage(1);
          }}
          aria-pressed={activeTab === "low"}
        >
          <span>Stock bas</span>
          <strong>{summaryLow || "Aucun"}</strong>
          <small>Au seuil ou sous le seuil</small>
        </button>
        <button
          className={`inventory-kpi-card ${activeTab === "out" ? "selected" : ""}`}
          type="button"
          onClick={() => {
            setActiveTab("out");
            setInventoryPage(1);
          }}
          aria-pressed={activeTab === "out"}
        >
          <span>Ruptures</span>
          <strong>{summaryOut || "Aucune"}</strong>
          <small>Aucun article disponible</small>
        </button>
      </div>
      {(receiptToast || receiptUndoError) && (
        <div className="inventory-receipt-toast" role="status">
          <span>{receiptUndoError || receiptToast}</span>
          {receiptUndo && !receiptUndoError && onAdjustStock && (
            <button type="button" onClick={() => void undoQuickReceipt()}>
              Annuler
            </button>
          )}
          {receiptUndoError && receiptUndo && onAdjustStock && (
            <button type="button" onClick={() => void undoQuickReceipt()}>
              Réessayer
            </button>
          )}
          <button
            className="inventory-toast-close"
            type="button"
            aria-label="Fermer la notification"
            onClick={() => {
              setReceiptToast("");
              setReceiptUndoError("");
            }}
          >
            <IconX height={16} width={16} />
          </button>
        </div>
      )}

      {/* Main Stock Table Card */}
      <div className="opt-card">
        <div className="opt-card-header">
          <div>
            <h3>Registre des stocks magasin</h3>
            <p className="opt-card-sub">Gestion des quantités, alertes de réapprovisionnement et traçabilité</p>
          </div>
          <div className="opt-row-action-group">
            {onExportCsv && (
              <button
                className="button secondary"
                type="button"
                onClick={async () => {
                  setCsvError("");
                  try {
                    await onExportCsv();
                  } catch (reason) {
                    setCsvError(
                      reason instanceof Error
                        ? reason.message
                        : "Impossible d’exporter le fichier CSV.",
                    );
                  }
                }}
              >
                Exporter CSV
              </button>
            )}
            {canCreateStock && onImportCsv && (
              <>
                <input
                  ref={csvFileInput}
                  type="file"
                  accept=".csv,text/csv"
                  hidden
                  onChange={async (event) => {
                    const file = event.target.files?.[0];
                    if (!file) return;
                    setCsvImporting(true);
                    setCsvError("");
                    try {
                      await onImportCsv(file);
                    } catch (reason) {
                      setCsvError(
                        reason instanceof Error
                          ? reason.message
                          : "Impossible d’importer le fichier CSV.",
                      );
                    } finally {
                      event.target.value = "";
                      setCsvImporting(false);
                    }
                  }}
                />
                <button
                  className="button secondary"
                  type="button"
                  disabled={csvImporting}
                  onClick={() => csvFileInput.current?.click()}
                >
                  {csvImporting ? "Importation…" : "Importer CSV"}
                </button>
              </>
            )}
            {canCreateStock && (
            <button
              className="button primary"
              data-inventory-new-stock
              aria-keyshortcuts="N"
              onClick={() => {
                if (locations.length > 0 && !selectedLocationId) {
                  setSelectedLocationId(String(locations[0].id));
                }
                setArticleType("VERRE_VUE");
                setLensDesign("SIMPLE");
                setLensTreatment("BLEU");
                setRightPower("");
                setLeftPower("");
                setFrameAge("ADULTE");
                setFrameSex("MIXTE");
                setFrameSize("");
                setInitialQty(10);
                setInitialThreshold(3);
                setImageTab("photo");
                setCreateAnotherAfterImage(false);
                setDuplicateStock(null);
                setDuplicateSearching(false);
                setDuplicateError("");
                setCreatedStockToast(null);
                catalogueSearchRequestId.current += 1;
                externalSearchRequestId.current += 1;
                paidSearchRequestId.current += 1;
                setCatalogueStep(false);
                setCatalogueSearch({ reference: "" });
                setCatalogueSuggestions([]);
                setPrivateImageSuggestions([]);
                clearPrivateImagePreview();
                setCatalogueSearching(false);
                setCatalogueError("");
                setCatalogueSelection(null);
                setSelectedFrameImage(null);
                setFrameImageFile(null);
                clearFrameImageFilePreview();
                setFrameImageVisibility("PRIVATE");
                setConfirmPublicSharing(false);
                setConfirmExternalImageRights(false);
                setFrameImageUploadError("");
                setExternalSuggestions([]);
                setExternalProviders([]);
                setExternalWarnings([]);
                setExternalSearching(false);
                setExternalError("");
                setExternalStep(false);
                setExternalSelection(null);
                setPaidSuggestions([]);
                setPaidSearching(false);
                setPaidError("");
                setPaidSearchStarted(false);
                setPaidSelection(null);
                setExternalPersistenceWarning(false);
                setSellingPrice("");
                setPurchasePrice("");
                setFrameBrandReference("");
                resetFrameIdentity();
                setCropZoom(1);
                setCropX(50);
                setCropY(50);
                setNewStockOpen(true);
              }}
              type="button"
            >
              <IconPlus height={16} width={16} /> Nouveau stock article
            </button>
            )}
          </div>
        </div>
        <div className="opt-card-body">
          {csvError && <p className="error-message" role="alert">{csvError}</p>}
          {/* Search & Tabs */}
          <div className={`inventory-search-panel${compactDensity ? " compact" : ""}`}>
            <div className="inventory-search-row">
              <div className="opt-search-input-wrap">
                <IconSearch className="opt-search-icon" height={16} width={16} />
              <input
                ref={inventorySearchInput}
                className="opt-search-input"
                value={searchTerm}
                onChange={(e) => {
                  barcodeSearchTerm.current = null;
                  setSearchTerm(e.target.value);
                  setInventoryPage(1);
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter") void searchScannedBarcode();
                }}
                aria-label="Rechercher dans le stock"
                aria-keyshortcuts="/"
                placeholder="Rechercher : marque, modèle, référence, couleur, code-barres…"
              />
                {searchTerm && (
                  <button
                    className="inventory-search-clear"
                    type="button"
                    aria-label="Effacer la recherche"
                    onClick={() => {
                      barcodeSearchTerm.current = null;
                      setSearchTerm("");
                      setInventoryPage(1);
                      inventorySearchInput.current?.focus();
                    }}
                  >
                    <IconX height={16} width={16} />
                  </button>
                )}
              </div>
              <button
                className="button secondary inventory-scan-trigger"
                type="button"
                onClick={() => inventorySearchInput.current?.focus()}
                aria-label="Scanner un code-barres avec un lecteur connecté"
                title="Un lecteur USB peut saisir le code ici puis appuyer sur Entrée"
              >
                <Camera size={16} aria-hidden="true" /> Scanner
              </button>
              <span className="inventory-shortcut-hint" aria-hidden="true">/</span>
              {inventoryLoading && (
                <span className="inventory-loading-indicator" role="status">
                  Recherche…
                </span>
              )}
            </div>
            <div className="inventory-extra-filters">
              <input
                aria-label="Filtrer par marque"
                value={inventoryBrandFilter}
                onChange={(event) => {
                  setInventoryBrandFilter(event.target.value);
                  setInventoryPage(1);
                }}
                placeholder="Marque"
              />
              <input
                aria-label="Filtrer par couleur"
                value={inventoryColorFilter}
                onChange={(event) => {
                  setInventoryColorFilter(event.target.value);
                  setInventoryPage(1);
                }}
                placeholder="Couleur"
              />
              <select
                aria-label="Filtrer par emplacement"
                value={inventoryLocationFilter}
                onChange={(event) => {
                  setInventoryLocationFilter(event.target.value);
                  setInventoryPage(1);
                }}
              >
                <option value="">Tous les emplacements</option>
                {locations.map((location) => (
                  <option key={String(location.id)} value={String(location.id)}>
                    {String(location.nom)}
                  </option>
                ))}
              </select>
              <select
                aria-label="Filtrer par public"
                value={inventoryAudienceFilter}
                onChange={(event) => {
                  setInventoryAudienceFilter(event.target.value);
                  setInventoryPage(1);
                }}
              >
                <option value="">Tous les publics</option>
                <option value="HOMME">Homme</option>
                <option value="FEMME">Femme</option>
                <option value="ENFANT">Enfant</option>
                <option value="MIXTE">Mixte</option>
              </select>
              <select
                aria-label="Trier le stock"
                value={inventorySort}
                onChange={(event) => {
                  setInventorySort(event.target.value as NonNullable<InventoryFilters["tri"]>);
                  setInventoryPage(1);
                }}
              >
                <option value="pertinence">Pertinence</option>
                <option value="marque">Marque</option>
                <option value="modele">Modèle</option>
                <option value="stock">Quantité en stock</option>
                <option value="prix">Prix</option>
                <option value="date">Date</option>
              </select>
              <button
                className="button secondary small"
                type="button"
                aria-label={`Ordre de tri ${inventorySortOrder === "asc" ? "croissant" : "décroissant"}`}
                onClick={() => setInventorySortOrder((order) => order === "asc" ? "desc" : "asc")}
              >
                {inventorySortOrder === "asc" ? "↑ Croissant" : "↓ Décroissant"}
              </button>
            </div>
            <div className="opt-status-tabs">
              <button
                className={`opt-tab-pill ${activeTab === "all" ? "active" : ""}`}
                onClick={() => {
                  setActiveTab("all");
                  setInventoryPage(1);
                }}
                type="button"
                aria-pressed={activeTab === "all"}
              >
                Tous ({summaryReferences})
              </button>
              <button
                className={`opt-tab-pill ${activeTab === "low" ? "active" : ""}`}
                onClick={() => {
                  setActiveTab("low");
                  setInventoryPage(1);
                }}
                type="button"
                aria-pressed={activeTab === "low"}
              >
                Stock bas ({summaryLow})
              </button>
              <button
                className={`opt-tab-pill ${activeTab === "out" ? "active" : ""}`}
                onClick={() => {
                  setActiveTab("out");
                  setInventoryPage(1);
                }}
                type="button"
                aria-pressed={activeTab === "out"}
              >
                Ruptures ({summaryOut})
              </button>
              {[
                ["MONTURE", "Montures", Number(typeCounts.montures ?? 0)],
                ["VERRE_VUE", "Verres de vue", Number(typeCounts.verres_vue ?? 0)],
                ["VERRE_SOLEIL", "Verres solaires", Number(typeCounts.verres_soleil ?? 0)],
                ["LENTILLE", "Lentilles", Number(typeCounts.lentilles ?? 0)],
              ].map(([type, label, count]) => (
                <button
                  key={String(type)}
                  className={`opt-tab-pill ${inventoryTypeFilter === type ? "active" : ""}`}
                  type="button"
                  aria-pressed={inventoryTypeFilter === type}
                  onClick={() => {
                    setInventoryTypeFilter(inventoryTypeFilter === type ? "" : String(type));
                    setInventoryPage(1);
                  }}
                >
                  {String(label)} ({Number(count)})
                </button>
              ))}
            </div>
            <div className="inventory-view-actions">
              <button
                className="button secondary small"
                type="button"
                onClick={saveInventoryView}
              >
                Enregistrer ma vue
              </button>
              {savedViewAvailable && (
                <button
                  className="button secondary small"
                  type="button"
                  onClick={applySavedInventoryView}
                >
                  Ma vue
                </button>
              )}
              <button
                className="button secondary small"
                type="button"
                onClick={() => {
                  const compact = !compactDensity;
                  setCompactDensity(compact);
                  window.localStorage.setItem(
                    `lunetty-inventory-density:${userId ?? "local"}`,
                    compact ? "compact" : "comfortable",
                  );
                }}
              >
                {compactDensity ? "Confortable" : "Compact"}
              </button>
              <button
                className={`button secondary small${groupByModel ? " active" : ""}`}
                type="button"
                aria-pressed={groupByModel}
                onClick={() => setGroupByModel((grouped) => !grouped)}
              >
                Grouper par modèle
              </button>
              <details className="inventory-column-menu">
                <summary>Colonnes</summary>
                <div>
                  {INVENTORY_COLUMN_KEYS.map((column) => {
                    const labels: Record<InventoryColumnKey, string> = {
                      location: "Emplacement",
                      price: "Prix de vente",
                      stock: "Stock",
                      threshold: "Seuil",
                      status: "État",
                    };
                    return (
                      <label key={column}>
                        <input
                          type="checkbox"
                          checked={visibleColumns[column]}
                          onChange={(event) => {
                            const next = {
                              ...visibleColumns,
                              [column]: event.target.checked,
                            };
                            setVisibleColumns(next);
                            window.localStorage.setItem(
                              `lunetty-inventory-columns:${userId ?? "local"}`,
                              INVENTORY_COLUMN_KEYS.filter((key) => next[key]).join(","),
                            );
                          }}
                        />
                        {labels[column]}
                      </label>
                    );
                  })}
                </div>
              </details>
              <button
                className="button secondary small"
                type="button"
                onClick={resetInventoryFilters}
              >
                Réinitialiser les filtres
              </button>
            </div>
          </div>

          {selectedStockIds.length > 0 && !readOnly && (
            <div className="inventory-selection-bar" role="region" aria-label="Actions sur la sélection">
              <strong>{selectedStockIds.length} sélectionné(s)</strong>
              <button className="button secondary small" type="button" onClick={exportSelectedRows}>
                Exporter la sélection
              </button>
              {selectedStockIds.length === 1 && (() => {
                const selected = rawItems.find((item) => String(item.id) === selectedStockIds[0]);
                return selected ? (
                  <button
                    className="button secondary small"
                    type="button"
                    onClick={() => openStockMovement(selected, "TRANSFERT")}
                  >
                    Transférer
                  </button>
                ) : null;
              })()}
              <button
                className="button secondary small"
                type="button"
                onClick={() => setSelectedStockIds([])}
              >
                Effacer la sélection
              </button>
            </div>
          )}
          {inventoryLoading && filteredItems.length === 0 ? (
            <div className="inventory-skeleton-list" role="status" aria-label="Chargement des articles">
              <span /><span /><span />
            </div>
          ) : filteredItems.length > 0 ? (
            <div className={`opt-table-wrap${compactDensity ? " inventory-compact" : ""}`}>
              <table className="opt-table opt-inventory-table">
                <thead>
                  <tr>
                    {!readOnly && (
                      <th scope="col" className="inventory-select-cell">
                        <input
                          type="checkbox"
                          aria-label="Sélectionner toutes les références de cette page"
                          checked={
                            filteredItems.length > 0 &&
                            filteredItems.every((item) =>
                              selectedStockIds.includes(String(item.id)),
                            )
                          }
                          onChange={(event) => {
                            const pageIds = filteredItems.map((item) => String(item.id));
                            setSelectedStockIds((current) =>
                              event.target.checked
                                ? [...new Set([...current, ...pageIds])]
                                : current.filter((id) => !pageIds.includes(id)),
                            );
                          }}
                        />
                      </th>
                    )}
                    <th scope="col" aria-sort={inventorySort === "marque" ? (inventorySortOrder === "asc" ? "ascending" : "descending") : "none"}>
                      <button
                        className="inventory-sort-heading"
                        type="button"
                        onClick={() => {
                          setInventorySort("marque");
                          setInventorySortOrder((order) => inventorySort === "marque" && order === "asc" ? "desc" : "asc");
                        }}
                      >
                        Article <span aria-hidden="true">{inventorySort === "marque" ? (inventorySortOrder === "asc" ? "↑" : "↓") : ""}</span>
                      </button>
                    </th>
                    {visibleColumns.location && <th scope="col">Emplacement</th>}
                    {visibleColumns.price && <th scope="col" aria-sort={inventorySort === "prix" ? (inventorySortOrder === "asc" ? "ascending" : "descending") : "none"}>
                      <button className="inventory-sort-heading" type="button" onClick={() => {
                        setInventorySort((sort) => sort === "prix" ? sort : "prix");
                        setInventorySortOrder((order) => inventorySort === "prix" && order === "asc" ? "desc" : "asc");
                      }}>
                        Prix de vente <span aria-hidden="true">{inventorySort === "prix" ? (inventorySortOrder === "asc" ? "↑" : "↓") : ""}</span>
                      </button>
                    </th>}
                    {visibleColumns.stock && <th scope="col" aria-sort={inventorySort === "stock" ? (inventorySortOrder === "asc" ? "ascending" : "descending") : "none"}>
                      <button className="inventory-sort-heading" type="button" onClick={() => {
                        setInventorySort((sort) => sort === "stock" ? sort : "stock");
                        setInventorySortOrder((order) => inventorySort === "stock" && order === "asc" ? "desc" : "asc");
                      }}>
                        Stock <span aria-hidden="true">{inventorySort === "stock" ? (inventorySortOrder === "asc" ? "↑" : "↓") : ""}</span>
                      </button>
                    </th>}
                    {visibleColumns.threshold && <th scope="col">Seuil</th>}
                    {visibleColumns.status && <th scope="col">État</th>}
                    {!readOnly && <th scope="col" className="inventory-actions-heading">Actions</th>}
                  </tr>
                </thead>
                <tbody>
                  {groupedItems.map((item, index) => {
                    const id = String(item.id);
                    const location = item.location as Record<string, unknown> | undefined;
                    const catalogueProduct = item.catalogueProduct as Record<string, unknown> | undefined;
                    const catalogueImage = item.catalogueImage as Record<string, unknown> | undefined;
                    const uploadedImage = item.frameImageUpload as Record<string, unknown> | undefined;
                    const reservedOrders: Array<Record<string, unknown>> = Array.isArray(item.articles_commande)
                      ? item.articles_commande.filter(
                          (line: unknown): line is Record<string, unknown> =>
                            line !== null && typeof line === "object",
                        )
                      : [];
                    const brand = String(item.marque ?? catalogueProduct?.brand ?? "");
                    const model = String(item.modele ?? catalogueProduct?.model ?? "");
                    const title = inventoryItemTitle(item);
                    const reference = String(item.reference ?? item.code_barres ?? item.marque_reference ?? "—");
                    const imageUrl = String(catalogueImage?.imageUrl ?? uploadedImage?.imageUrl ?? "");
                    const size = formaterDimensions(
                      typeof item.calibre_mm === "number" ? item.calibre_mm : null,
                      typeof item.pont_mm === "number" ? item.pont_mm : null,
                      typeof item.branche_mm === "number" ? item.branche_mm : null,
                    );
                    const physicalQty = Number(item.quantite_disponible ?? 0);
                    const reserved = Number(item.quantite_reservee ?? 0);
                    const available = Number(item.disponible_reel ?? physicalQty - reserved);
                    const threshold = Number(item.seuil_reapprovisionnement ?? 0);
                    const isOut = available <= 0;
                    const isLow = !isOut && threshold > 0 && available <= threshold;
                    const isFrame = item.type_article === "MONTURE";
                    const isLens = item.type_article === "VERRE_VUE" || item.type_article === "VERRE_SOLEIL";
                    const groupLabel = `${brand || "Marque non renseignée"} · ${model || "Modèle non renseigné"}`;
                    const previous = groupedItems[index - 1];
                    const previousBrand = String(previous?.marque ?? (previous?.catalogueProduct as Record<string, unknown> | undefined)?.brand ?? "");
                    const previousModel = String(previous?.modele ?? (previous?.catalogueProduct as Record<string, unknown> | undefined)?.model ?? "");
                    const groupChanged = groupByModel && (!previous || brand !== previousBrand || model !== previousModel);
                    const audienceLabels: Record<string, string> = {
                      HOMME: "Homme",
                      FEMME: "Femme",
                      ENFANT: "Enfant",
                      MIXTE: "Mixte",
                    };
                    const articleDetail = isFrame
                      ? [item.couleur, size, item.age_monture, audienceLabels[String(item.public_cible ?? "")]]
                          .filter(Boolean)
                          .join(" · ")
                      : "";
                    const groupTotal = groupChanged
                      ? groupedItems
                          .filter((candidate) =>
                            String(candidate.marque ?? (candidate.catalogueProduct as Record<string, unknown> | undefined)?.brand ?? "") === brand &&
                            String(candidate.modele ?? (candidate.catalogueProduct as Record<string, unknown> | undefined)?.model ?? "") === model,
                          )
                          .reduce((sum, candidate) => sum + Number(candidate.quantite_disponible ?? 0), 0)
                      : 0;

                    return (
                      <Fragment key={id}>
                        {groupChanged && (
                          <tr className="inventory-group-heading">
                            <th colSpan={inventoryColumnSpan} scope="rowgroup">
                              {groupLabel}<span>{groupTotal} articles</span>
                            </th>
                          </tr>
                        )}
                        <tr className={recentlyUpdatedStockId === id ? "inventory-stock-updated" : ""}>
                          {!readOnly && (
                            <td className="inventory-select-cell" data-label="Sélection">
                              <input
                                type="checkbox"
                                aria-label={`Sélectionner ${title}`}
                                checked={selectedStockIds.includes(id)}
                                onChange={(event) =>
                                  setSelectedStockIds((current) =>
                                    event.target.checked
                                      ? [...current, id]
                                      : current.filter((selectedId) => selectedId !== id),
                                  )
                                }
                              />
                            </td>
                          )}
                          <td data-label="Article" className="inventory-article-cell">
                            <button
                              className="inventory-expand-button"
                              type="button"
                              aria-label={`${expandedStockIds.includes(id) ? "Réduire" : "Développer"} les détails de ${title}`}
                              aria-expanded={expandedStockIds.includes(id)}
                              onClick={() => void toggleStockDetails(item)}
                            >
                              {expandedStockIds.includes(id) ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                            </button>
                            {imageUrl ? (
                              <button
                                className="inventory-thumbnail"
                                type="button"
                                aria-label={`Agrandir la photo de ${title}`}
                                onClick={() => setZoomImage(imageUrl)}
                              >
                                <Image src={imageUrl} alt="" width={56} height={56} unoptimized />
                              </button>
                            ) : (
                              <div className="inventory-thumbnail inventory-thumbnail-empty" aria-label="Sans photo">
                                <IconInventory height={22} width={22} />
                                <span>Sans photo</span>
                              </div>
                            )}
                            <div className="inventory-article-copy">
                              {isFrame ? (
                                <>
                                  <span className="inventory-brand">{highlightInventoryText(brand || "Marque non renseignée", searchTerm)}</span>
                                  {brand && model ? (
                                    <strong className="inventory-model">{highlightInventoryText(model, searchTerm)}</strong>
                                  ) : (
                                    <strong className="inventory-model">Modèle non renseigné</strong>
                                  )}
                                  <div className="inventory-identity-line">
                                    <code>{highlightInventoryText(reference, searchTerm)}</code>
                                    {String(item.couleur ?? "") && <span className="inventory-color-chip">{String(item.couleur)}</span>}
                                    {String(item.code_couleur ?? "") && <span className="inventory-color-code">{String(item.code_couleur)}</span>}
                                    {size && <span>{size}</span>}
                                  </div>
                                  {articleDetail && (
                                    <div className="inventory-article-tags">
                                      {String(item.age_monture ?? "") && <span>{String(item.age_monture) === "ENFANT" ? "Enfant" : "Adulte"}</span>}
                                      {audienceLabels[String(item.public_cible ?? "")] && <span>{audienceLabels[String(item.public_cible)]}</span>}
                                      {String(item.taille_monture ?? "") && <span>Taille {String(item.taille_monture)}</span>}
                                    </div>
                                  )}
                                  {(!brand || !model) && !readOnly && (
                                    <button
                                      className="inventory-complete-link"
                                      type="button"
                                      onClick={() => startIdentityEdit(item)}
                                    >
                                      Compléter
                                    </button>
                                  )}
                                </>
                              ) : isLens ? (
                                <>
                                  <span className="inventory-brand">{highlightInventoryText(item.type_article === "VERRE_VUE" ? "VERRES DE VUE" : "VERRES SOLAIRES", searchTerm)}</span>
                                  <strong className="inventory-model">
                                    {item.type_article === "VERRE_VUE" ? "Verres de vue" : "Verres solaires"} · {item.conception_verre === "PROGRESSIF" ? "Progressif" : "Simple"}
                                  </strong>
                                  <span className="inventory-article-sub">
                                    {item.traitement_verre === "BLEU" ? "Filtre lumière bleue" : item.traitement_verre === "PHOTO" ? "Photochromique" : item.traitement_verre === "PHOTO_HYBRIDE" ? "Photochromique hybride" : ""}
                                  </span>
                                  <div className="inventory-article-tags">
                                    <span>OD {formatInventoryPower(item.puissance_droite)}</span>
                                    <span>OG {formatInventoryPower(item.puissance_gauche)}</span>
                                  </div>
                                </>
                              ) : (
                                <>
                                  <span className="inventory-brand">{title}</span>
                                  <strong className="inventory-model">{reference}</strong>
                                  {item.type_article === "LENTILLE" && (
                                    <button
                                      className="inventory-complete-link"
                                      type="button"
                                      disabled={readOnly}
                                      onClick={() => startIdentityEdit(item)}
                                    >
                                      Durée d’approvisionnement :{" "}
                                      {item.duree_approvisionnement_lentilles_jours
                                        ? `${String(item.duree_approvisionnement_lentilles_jours)} jours`
                                        : "non renseignée"}
                                    </button>
                                  )}
                                </>
                              )}
                            </div>
                          </td>
                          {visibleColumns.location && <td data-label="Emplacement">
                            <span className="opt-location-chip">
                              {String(location?.nom || "Boutique")}
                              {String(location?.code ?? "") && <small>{String(location?.code ?? "")}</small>}
                            </span>
                          </td>}
                          {visibleColumns.price && <td data-label="Prix de vente">
                            {inlinePrice?.stockId === id ? (
                              <div className="inventory-inline-price">
                                <input
                                  autoFocus
                                  type="text"
                                  inputMode="decimal"
                                  aria-label={`Prix de vente de ${title}`}
                                  value={inlinePrice.value}
                                  aria-invalid={Boolean(inlinePrice.error)}
                                  onChange={(event) => setInlinePrice({ stockId: id, value: event.target.value, error: "" })}
                                  onKeyDown={(event) => {
                                    if (event.key === "Enter") void saveInlinePrice(id);
                                    if (event.key === "Escape") setInlinePrice(null);
                                  }}
                                />
                                <button type="button" onClick={() => void saveInlinePrice(id)}>OK</button>
                                {inlinePrice.error && <small role="alert">{inlinePrice.error}</small>}
                              </div>
                            ) : (
                              <button
                                className="inventory-price-button"
                                type="button"
                                disabled={readOnly}
                                aria-label={`Modifier le prix de vente de ${title}`}
                                onClick={() => setInlinePrice({ stockId: id, value: String(item.prix_vente ?? ""), error: "" })}
                              >
                                <strong>{item.prix_vente === null || item.prix_vente === undefined ? "Prix à définir" : formatCurrency(item.prix_vente as string | number, "TND")}</strong>
                                {!readOnly && <Pencil size={14} aria-hidden="true" />}
                              </button>
                            )}
                            {item.prix_achat !== null && item.prix_achat !== undefined && (
                              <small className="inventory-margin">
                                Marge {formatCurrency(String(item.marge_unitaire ?? (Number(item.prix_vente ?? 0) - Number(item.prix_achat))), "TND")}
                              </small>
                            )}
                          </td>}
                          {visibleColumns.stock && <td data-label="Stock">
                            <div className="inventory-stock-cell" title={`Disponible réel : ${available}; ${physicalQty} en stock physique; ${reserved} réservés`}>
                              <strong className="inventory-available">{available}</strong>
                              <span>Disponible</span>
                              <small>En stock {physicalQty} · Réservé {reserved}</small>
                              <div className={`inventory-stock-meter ${isOut ? "out" : isLow ? "low" : "ok"}`} role="img" aria-label={`${available} unités de gestion disponibles par rapport au seuil ${threshold}`}>
                                <span style={{ width: `${threshold > 0 ? Math.max(0, Math.min(100, available / threshold * 100)) : available > 0 ? 100 : 0}%` }} />
                              </div>
                            </div>
                          </td>}
                          {visibleColumns.threshold && <td data-label="Seuil">
                            {readOnly ? threshold : (
                              <button
                                className="opt-threshold-btn"
                                aria-label={`Modifier le seuil de ${title}`}
                                onClick={() => setEditThresholdModal({ stockId: id, productTitle: title, threshold })}
                                type="button"
                              >
                                {threshold} <Pencil size={13} aria-hidden="true" />
                              </button>
                            )}
                          </td>}
                          {visibleColumns.status && <td data-label="État">
                            <span className={`inventory-state ${isOut ? "out" : isLow ? "low" : "ok"}`}>
                              {isOut ? <XCircle size={16} aria-hidden="true" /> : isLow ? <AlertTriangle size={16} aria-hidden="true" /> : <CheckCircle2 size={16} aria-hidden="true" />}
                              {isOut ? "Rupture" : isLow ? "Stock bas" : "OK"}
                            </span>
                          </td>}
                          {!readOnly && (
                            <td data-label="Actions" className="inventory-row-actions">
                              <button
                                className="button primary small inventory-receive-button"
                                type="button"
                                onClick={() => openStockMovement(item, "RECEPTION", true)}
                                disabled={!onReceiveStock}
                              >
                                Réceptionner
                              </button>
                              <details className="inventory-row-menu">
                                <summary aria-label={`Autres actions pour ${title}`}><MoreHorizontal size={19} /></summary>
                                <div className="inventory-row-menu-content">
                                  <button type="button" onClick={() => openStockMovement(item, "TRANSFERT")}>Transférer</button>
                                  <button type="button" onClick={() => void toggleStockDetails(item)}>Fiche produit</button>
                                  {isFrame && <button type="button" onClick={() => openStockImageEditor(item, title)}>Photo</button>}
                                  <button type="button" onClick={() => openStockMovement(item, "AJUSTEMENT")}>Ajuster</button>
                                  <button type="button" onClick={() => openHistory(id, title, item)}>Historique</button>
                                  <button type="button" onClick={() => printStockLabel(item)}>Imprimer l’étiquette</button>
                                </div>
                              </details>
                            </td>
                          )}
                        </tr>
                        {expandedStockIds.includes(id) && (
                          <tr className="inventory-expanded-row">
                            <td colSpan={inventoryColumnSpan}>
                              <div className="inventory-expanded-content">
                                <div>
                                  <strong>Détails et mouvements récents</strong>
                                  {expandedMovementLoading.includes(id) ? (
                                    <p role="status">Chargement des mouvements…</p>
                                  ) : expandedMovementErrors[id] ? (
                                    <p className="error-message" role="alert">{expandedMovementErrors[id]}</p>
                                  ) : (expandedMovements[id] ?? []).length > 0 ? (
                                    <ul>
                                      {(expandedMovements[id] ?? []).map((movement, movementIndex) => (
                                        <li key={String(movement.id ?? movementIndex)}>
                                          <span>{getMovementTypeBadge(String(movement.type ?? "")).label}</span>
                                          <span>{String(movement.quantite_precedente ?? "—")} → {String(movement.quantite_suivante ?? "—")}</span>
                                          <time>{formatDate(movement.cree_le)}</time>
                                        </li>
                                      ))}
                                    </ul>
                                  ) : (
                                    <p>Aucun mouvement récent.</p>
                                  )}
                                </div>
                                <div>
                                  <strong>Réservations</strong>
                                  {reservedOrders.length > 0 ? (
                                    <ul>
                                      {reservedOrders.map((line: Record<string, unknown>, reservationIndex: number) => {
                                        const order = line.order as Record<string, unknown> | undefined;
                                        const statusLabels: Record<string, string> = {
                                          EN_ATTENTE_PAIEMENT: "En attente de paiement",
                                          PAYE: "Payée",
                                          CONFIRME: "Confirmée",
                                          EN_TRAITEMENT: "En traitement",
                                          PRET_A_RETIRER: "Prête à retirer",
                                          EXPEDIE: "Expédiée",
                                        };
                                        return (
                                          <li key={String(order?.id ?? reservationIndex)}>
                                            <span>Commande {String(order?.numero_commande ?? "—")}</span>
                                            <span>{String(line.quantite ?? 0)} {stockUnitLabelForStockId(id, Number(line.quantite ?? 0) !== 1)} · {statusLabels[String(order?.statut ?? "")] ?? "Active"}</span>
                                          </li>
                                        );
                                      })}
                                    </ul>
                                  ) : (
                                    <p>{reserved} {stockUnitLabelForStockId(id, reserved !== 1)} réservée(s), sans commande active associée.</p>
                                  )}
                                </div>
                              </div>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="opt-empty-state">
              <IconInventory height={36} width={36} />
              <h4>{hasActiveInventoryFilters ? `Aucun résultat pour « ${activeInventoryFilterLabel} »` : "Aucun article en inventaire"}</h4>
              <p>
                {hasActiveInventoryFilters
                  ? "Retirez un filtre ou essayez une autre marque, référence, couleur ou dimension."
                  : "Ajoutez votre premier produit pour commencer à suivre les stocks et les prix."}
              </p>
              {hasActiveInventoryFilters && (
                <button className="button secondary" type="button" onClick={resetInventoryFilters}>
                  Réinitialiser les filtres
                </button>
              )}
              {!hasActiveInventoryFilters && canCreateStock && (
                <button className="button primary" type="button" onClick={() => document.querySelector<HTMLButtonElement>("[data-inventory-new-stock]")?.click()}>
                  Ajouter votre première monture
                </button>
              )}
            </div>
          )}
          {inventoryTotalPages > 1 && (
            <div className="inventory-pagination" aria-label="Pagination du stock">
              <button
                className="button secondary small"
                type="button"
                disabled={inventoryPage <= 1}
                onClick={() => setInventoryPage((page) => page - 1)}
              >
                Précédent
              </button>
              <span>
                Page {inventoryPage} sur {inventoryTotalPages}
              </span>
              <button
                className="button secondary small"
                type="button"
                disabled={inventoryPage >= inventoryTotalPages}
                onClick={() => setInventoryPage((page) => page + 1)}
              >
                Suivant
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Modal: Record Stock Movement */}
      {movementModal && (
        <div className="opt-modal-overlay" onClick={() => setMovementModal(null)} role="dialog" aria-modal="true">
          <div className={`opt-modal-card${movementModal.quick ? " inventory-quick-receive" : ""}`} onClick={(e) => e.stopPropagation()}>
            <div className="opt-modal-header">
              <div className="opt-modal-title-wrap">
                <div className="opt-icon-bubble">
                  <IconInventory height={18} width={18} />
                </div>
                <div>
                  <h3>
                    {movType === "TRANSFERT"
                      ? "Transférer le stock"
                      : movType === "RECEPTION"
                      ? "Réceptionner du stock"
                      : movType === "AJUSTEMENT"
                        ? "Ajuster le stock"
                        : movType === "ENDOMMAGE"
                          ? "Déclarer un article endommagé"
                          : "Enregistrer un retour"}
                  </h3>
                  <p className="opt-modal-sub">{movementModal.productTitle}</p>
                </div>
              </div>
              <button className="opt-modal-close" onClick={() => setMovementModal(null)} type="button">
                <IconX height={18} width={18} />
              </button>
            </div>

            <div className="opt-modal-body">
              <div className="opt-stock-current-bar">
                <span>Disponible / réservé :</span>
                <strong>
                  {movementModal.currentAvailable} / {movementModal.currentReserved}
                  {" "}(physique : {movementModal.currentQty})
                </strong>
              </div>

              {!movementModal.quick && (
                <div className="field">
                  <span>Type d&apos;opération</span>
                  <select
                    value={movType}
                    onChange={(e) => {
                      setMovType(e.target.value);
                      setMovementError("");
                    }}
                  >
                    <option value="RECEPTION">Livraison / Réception fournisseur (+)</option>
                    <option value="RETOUR">Retour / Reprise client (+)</option>
                    <option value="AJUSTEMENT">Ajustement inventaire physique</option>
                    <option value="ENDOMMAGE">Casse / Monture abîmée (-)</option>
                    <option value="TRANSFERT">Transférer vers un autre emplacement</option>
                  </select>
                </div>
              )}

              {movType === "TRANSFERT" && (
                <div className="field">
                  <span>Emplacement de destination *</span>
                  <select
                    value={transferLocationId}
                    onChange={(event) => setTransferLocationId(event.target.value)}
                  >
                    <option value="">Choisir un emplacement…</option>
                    {locations
                      .filter(
                        (location) =>
                          location.est_actif !== false &&
                          String(location.id) !== movementModal.locationId,
                      )
                      .map((location) => (
                        <option key={String(location.id)} value={String(location.id)}>
                          {String(location.nom)}
                        </option>
                      ))}
                  </select>
                </div>
              )}

              {movementModal.quick && movType === "RECEPTION" && (
                <div className="inventory-quick-steps" aria-label="Quantités rapides">
                  {[1, 5, 10].map((quantity) => (
                    <button
                      key={quantity}
                      className="button secondary"
                      type="button"
                      aria-pressed={movQty === quantity}
                      onClick={() => setMovQty(quantity)}
                    >
                      +{quantity}
                    </button>
                  ))}
                </div>
              )}

              <div className="field">
                <span>
                  {movType === "AJUSTEMENT"
                    ? "Nouvelle quantité physique"
                    : "Quantité"}
                </span>
                <input
                  type="number"
                  min={movType === "AJUSTEMENT" ? 0 : 1}
                  value={movQty}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" && !submitting) {
                      event.preventDefault();
                      event.currentTarget.closest(".opt-modal-card")?.querySelector<HTMLButtonElement>(".opt-modal-footer .button.primary")?.click();
                    }
                  }}
                  onChange={(e) =>
                    setMovQty(
                      Math.max(
                        movType === "AJUSTEMENT" ? 0 : 1,
                        Number(e.target.value),
                      ),
                    )
                  }
                />
              </div>

              {movType === "RECEPTION" && (
                <div className="field">
                  <span>Coût d’achat unitaire (TND, facultatif)</span>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={movementCost}
                    onChange={(event) => setMovementCost(event.target.value)}
                    aria-invalid={
                      Boolean(movementCost) &&
                      !/^(?:0|[1-9]\d{0,8})(?:\.\d{1,3})?$/.test(
                        normalizeSellingPrice(movementCost),
                      )
                    }
                  />
                </div>
              )}

              <div className="field">
                <span>Référence (n° bon de livraison, facture...)</span>
                <input
                  value={movRef}
                  onChange={(e) => setMovRef(e.target.value)}
                  placeholder="Ex: BL-2026-894"
                />
              </div>

              <div className="field">
                <span>
                  Note interne{movType === "AJUSTEMENT" || movType === "ENDOMMAGE" ? " *" : ""} / Remarque
                </span>
                <textarea
                  value={movNote}
                  onChange={(e) => setMovNote(e.target.value)}
                  placeholder="Motif de l’ajustement ou du dommage."
                  rows={2}
                />
              </div>
              {movementError && (
                <p className="error-message" role="alert">{movementError}</p>
              )}
            </div>

            <div className="opt-modal-footer">
              <button className="button secondary" onClick={() => setMovementModal(null)} type="button">
                Annuler
              </button>
              <button
                className="button primary"
                disabled={
                  submitting ||
                  (movType === "RECEPTION" && !onReceiveStock) ||
                  (movType === "AJUSTEMENT" && !onAdjustStock) ||
                  (movType === "TRANSFERT" &&
                    (!transferLocationId ||
                      transferLocationId === movementModal.locationId ||
                      !onTransferStock)) ||
                  ((movType === "AJUSTEMENT" || movType === "ENDOMMAGE") &&
                    !movNote.trim()) ||
                  (movType === "RECEPTION" &&
                    Boolean(movementCost) &&
                    !/^(?:0|[1-9]\d{0,8})(?:\.\d{1,3})?$/.test(
                      normalizeSellingPrice(movementCost),
                    ))
                }
                onClick={async () => {
                  const quickReceipt =
                    movementModal.quick && movType === "RECEPTION";
                  const previousQuantity = movementModal.currentQty;
                  if (quickReceipt) {
                    setOptimisticQuantities((current) => ({
                      ...current,
                      [movementModal.stockId]: optimisticReceiveQuantity(
                        previousQuantity,
                        movQty,
                      ),
                    }));
                  }
                  setSubmitting(true);
                  try {
                    if (movType === "TRANSFERT" && onTransferStock) {
                      await onTransferStock(
                        movementModal.stockId,
                        transferLocationId,
                        movQty,
                      );
                    } else if (movType === "TRANSFERT") {
                      throw new Error(
                        "Le transfert de stock n’est pas disponible pour votre compte.",
                      );
                    } else if (movType === "RECEPTION" && onReceiveStock) {
                      await onReceiveStock(movementModal.stockId, {
                        quantite: movQty,
                        cout_unitaire: movementCost
                          ? normalizeSellingPrice(movementCost)
                          : undefined,
                        reference: movRef || undefined,
                      });
                    } else if (movType === "AJUSTEMENT" && onAdjustStock) {
                      await onAdjustStock(
                        movementModal.stockId,
                        movQty,
                        movNote.trim(),
                      );
                    } else if (
                      movType === "RECEPTION" ||
                      movType === "AJUSTEMENT"
                    ) {
                      throw new Error(
                        "Cette opération n’est pas disponible pour votre compte.",
                      );
                    } else {
                      await onApplyMovement(movementModal.stockId, {
                        type: movType,
                        quantite: movQty,
                        reference: movRef || undefined,
                        note: movNote.trim() || undefined,
                      });
                    }
                    flashStockRow(movementModal.stockId);
                    if (quickReceipt) {
                      if (receiptUndoTimer.current !== null) {
                        window.clearTimeout(receiptUndoTimer.current);
                      }
                      setReceiptUndo({
                        stockId: movementModal.stockId,
                        title: movementModal.productTitle,
                        previousQuantity,
                        receivedQuantity: movQty,
                      });
                      setReceiptUndoError("");
                      setReceiptToast(`Réception de ${movQty} ${stockUnitLabelForStockId(movementModal.stockId, movQty !== 1)} enregistrée.`);
                      receiptUndoTimer.current = window.setTimeout(() => {
                        setReceiptUndo(null);
                        setReceiptToast("");
                        setReceiptUndoError("");
                      }, 5000);
                    }
                    setMovementModal(null);
                  } catch (reason) {
                    if (quickReceipt) {
                      setOptimisticQuantities((current) => {
                        const next = { ...current };
                        delete next[movementModal.stockId];
                        return next;
                      });
                    }
                    setMovementError(
                      reason instanceof Error
                        ? reason.message
                        : "Impossible d’enregistrer ce mouvement.",
                    );
                  } finally {
                    setSubmitting(false);
                  }
                }}
                type="button"
              >
                {submitting
                  ? "Application…"
                  : movType === "RECEPTION"
                    ? "Réceptionner"
                    : movType === "TRANSFERT"
                      ? "Transférer"
                    : "Valider"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Movement History */}
      {historyModal && (
        <div className="opt-modal-overlay" onClick={() => setHistoryModal(null)} role="dialog" aria-modal="true">
          <div className="opt-modal-card large" onClick={(e) => e.stopPropagation()}>
            <div className="opt-modal-header">
              <div className="opt-modal-title-wrap">
                <div className="opt-icon-bubble">
                  <IconClock height={18} width={18} />
                </div>
                <div>
                  <h3>Historique des mouvements</h3>
                  <p className="opt-modal-sub">{historyModal.productTitle}</p>
                </div>
              </div>
              <button className="opt-modal-close" onClick={() => setHistoryModal(null)} type="button">
                <IconX height={18} width={18} />
              </button>
            </div>

            <div className="opt-modal-body">
              <div className="opt-stock-current-bar">
                <span>Disponible / réservé :</span>
                <strong>
                  {historyModal.available} / {historyModal.reserved} {stockUnitLabelForStockId(historyModal.stockId, (historyModal.available + historyModal.reserved) !== 1)}
                </strong>
              </div>
              <div className="opt-history-list">
                <div className="opt-history-item">
                  <div className="opt-history-mid">
                    <strong>Prix de vente</strong>
                    <span>
                      {historyModal.sellingPrice === null
                        ? "Non défini"
                        : formatCurrency(historyModal.sellingPrice, "TND")}
                    </span>
                  </div>
                  <div className="opt-history-mid">
                    <strong>Prix d’achat</strong>
                    <span>
                      {historyModal.purchasePrice === null
                        ? "Non défini"
                        : formatCurrency(historyModal.purchasePrice, "TND")}
                    </span>
                  </div>
                  <div className="opt-history-mid">
                    <strong>Marge unitaire</strong>
                    <span>
                      {historyModal.margin === null
                        ? "Non calculée"
                        : formatCurrency(historyModal.margin, "TND")}
                    </span>
                  </div>
                </div>
              </div>
              <h4>Historique des mouvements</h4>
              {historyError ? (
                <p className="error-message" role="alert">{historyError}</p>
              ) : loadingHistory ? (
                <div className="opt-loading-skeleton">Chargement des mouvements…</div>
              ) : historyModal.movements.length > 0 ? (
                <div className="opt-history-list">
                  {historyModal.movements.map((m, idx) => {
                    const badge = getMovementTypeBadge(m.type as string);
                    const delta = Number(m.quantite ?? 0);
                    const isAdjustmentIncrease =
                      m.type === "AJUSTEMENT" &&
                      Number(m.quantite_suivante ?? 0) >=
                        Number(m.quantite_precedente ?? 0);
                    const isPlus =
                      ["RECEPTION", "RETOUR", "TRANSFERT_ENTRANT"].includes(
                        String(m.type),
                      ) || isAdjustmentIncrease;

                    return (
                      <div key={m.id as string || idx} className="opt-history-item">
                        <div className="opt-history-left">
                          <span className={`opt-status-pill ${badge.className}`}>{badge.label}</span>
                          <span className="opt-history-date">{formatDate(m.cree_le)}</span>
                        </div>
                        <div className="opt-history-mid">
                          <span>Évolution : {String(m.quantite_precedente ?? "—")} → {String(m.quantite_suivante ?? "—")}</span>
                          {m.note ? <p className="opt-history-note">{String(m.note)}</p> : null}
                        </div>
                        <div className="opt-history-right">
                          <span className={`opt-stock-delta ${isPlus ? "plus" : "minus"}`}>
                            {isPlus ? `+${delta}` : `-${delta}`}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="muted opt-pad">Aucun mouvement antérieur pour cet article.</p>
              )}
            </div>

            <div className="opt-modal-footer">
              <button className="button secondary" onClick={() => setHistoryModal(null)} type="button">
                Fermer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: New Stock Creation */}
      {newStockOpen && (
        <div
          className="opt-modal-overlay"
          style={{ display: newLocationOpen || manageTypesOpen ? "none" : undefined }}
          onClick={(event) => {
            if (event.target === event.currentTarget) void closeNewStockModal();
          }}
          role="dialog"
          aria-modal="true"
          aria-labelledby="inventory-create-title"
        >
          <div
            className={`opt-modal-card inventory-stock-modal${catalogueStep ? " large inventory-catalogue-modal" : ""}`}
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(event) => {
              const target = event.target as HTMLElement;
              if (
                !catalogueStep &&
                event.key === "Enter" &&
                target !== frameBarcodeInput.current &&
                !["BUTTON", "TEXTAREA", "SELECT"].includes(target.tagName) &&
                !(target instanceof HTMLInputElement && target.type === "range")
              ) {
                event.preventDefault();
                const submit = event.currentTarget.querySelector<HTMLButtonElement>(
                  ".opt-modal-footer .button.primary",
                );
                if (submit && !submit.disabled) submit.click();
              }
            }}
          >
            <div className="opt-modal-header">
              <div className="opt-modal-title-wrap">
                <div className="opt-icon-bubble">
                  <IconPlus height={18} width={18} />
                </div>
                <div>
                  <h3 id="inventory-create-title">{catalogueStep ? "Choisir une image" : "Ajouter un article au stock"}</h3>
                  <p className="opt-modal-sub">
                    {catalogueStep
                      ? "Ajoutez une photo, choisissez une image vérifiée ou lancez une recherche web facultative."
                      : "Choisissez le produit, son emplacement et sa quantité."}
                  </p>
                </div>
              </div>
              <button
                className="opt-modal-close"
                onClick={() => void closeNewStockModal()}
                type="button"
                aria-label="Fermer"
                disabled={frameImageUploading || submitting}
              >
                <IconX height={18} width={18} />
              </button>
            </div>

            <div className="opt-modal-body" data-lenis-prevent>
              {catalogueStep ? (
                <div className={`catalogue-selection-step active-image-tab-${imageTab}`}>
                  <div className="catalogue-search-fields">
                    <label className="field">
                      <span>Marque</span>
                      <input
                        ref={firstStockFormInput}
                        value={catalogueSearch.brand ?? ""}
                        onChange={(event) =>
                          updateCatalogueSearch("brand", event.target.value)
                        }
                        maxLength={120}
                        placeholder="Ex. Ray-Ban"
                      />
                    </label>
                    <label className="field">
                      <span>Référence (reprise du formulaire)</span>
                      <input
                        value={catalogueSearch.reference ?? ""}
                        onChange={(event) =>
                          updateCatalogueSearch("reference", event.target.value)
                        }
                        maxLength={160}
                        placeholder="Référence de la monture"
                      />
                    </label>
                    <label className="field">
                      <span>Modèle</span>
                      <input
                        value={catalogueSearch.model ?? ""}
                        onChange={(event) =>
                          updateCatalogueSearch("model", event.target.value)
                        }
                        maxLength={160}
                        placeholder="Nom du modèle"
                      />
                    </label>
                    <label className="field">
                      <span>Couleur</span>
                      <input
                        value={catalogueSearch.color ?? ""}
                        onChange={(event) =>
                          updateCatalogueSearch("color", event.target.value)
                        }
                        maxLength={100}
                        placeholder="Ex. Noir"
                      />
                    </label>
                    <label className="field">
                      <span>EAN / code-barres</span>
                      <input
                        value={catalogueSearch.ean ?? ""}
                        onChange={(event) =>
                          updateCatalogueSearch("ean", event.target.value)
                        }
                        maxLength={14}
                        inputMode="numeric"
                        placeholder="Code EAN"
                      />
                    </label>
                    <button
                      className="button secondary catalogue-search-button"
                      type="button"
                      disabled={catalogueSearching}
                      onClick={() => void searchCatalogue(catalogueSearch)}
                    >
                      {catalogueSearching ? "Recherche…" : "Rechercher dans le catalogue"}
                    </button>
                  </div>

                  <div className="inventory-image-tabs" role="tablist" aria-label="Choisir une image">
                    <button
                      className={imageTab === "photo" ? "active" : ""}
                      type="button"
                      role="tab"
                      aria-selected={imageTab === "photo"}
                      onClick={() => setImageTab("photo")}
                    >
                      Ma photo
                    </button>
                    <button
                      className={imageTab === "catalogue" ? "active" : ""}
                      type="button"
                      role="tab"
                      aria-selected={imageTab === "catalogue"}
                      onClick={() => {
                        setImageTab("catalogue");
                        void searchCatalogue(catalogueSearch);
                      }}
                    >
                      Catalogue vérifié
                    </button>
                    <button
                      className={imageTab === "web" ? "active" : ""}
                      type="button"
                      role="tab"
                      aria-selected={imageTab === "web"}
                      onClick={() => setImageTab("web")}
                    >
                      Recherche web
                    </button>
                  </div>

                  {imageTab === "web" && (
                    <>
                      {!externalStep && !paidSearchStarted && (
                        <section className="web-image-search-launch">
                          <strong>Recherche lancée uniquement à votre demande</strong>
                          <span>
                            Les résultats sont des suggestions non vérifiées. Vérifiez la source et les droits avant utilisation.
                          </span>
                          <button
                            className="button secondary"
                            type="button"
                            disabled={externalSearching}
                            onClick={() => void searchExternalCatalogue(catalogueSearch)}
                          >
                            {externalSearching ? "Recherche…" : "Rechercher sur le web"}
                          </button>
                        </section>
                      )}
                      <label className="catalogue-public-consent external-image-rights-consent">
                        <input
                          type="checkbox"
                          checked={confirmExternalImageRights}
                          onChange={(event) => {
                            setConfirmExternalImageRights(event.target.checked);
                            setFrameImageUploadError("");
                          }}
                        />
                        <span>Je confirme avoir le droit d’utiliser cette image.</span>
                      </label>
                      {selectedExternalImage && !confirmExternalImageRights && (
                        <small className="error-message" role="alert">
                          Confirmez votre droit d’utilisation avant de créer l’article avec cette image.
                        </small>
                      )}
                      {selectedExternalImage &&
                        (!catalogueSearch.brand?.trim() ||
                          !catalogueSearch.reference?.trim()) && (
                          <small className="error-message" role="alert">
                            Renseignez la marque et la référence pour associer l’image.
                          </small>
                        )}
                    </>
                  )}

                  {catalogueError && (
                    <p className="error-message" role="alert">
                      {catalogueError}
                    </p>
                  )}
                  {catalogueSelection && (
                    <p className="catalogue-selection-confirmation" role="status">
                      Image vérifiée sélectionnée. Elle sera associée au stock.
                    </p>
                  )}
                  {externalSelection && (
                    <p className="catalogue-external-selection-confirmation" role="status">
                      Image web sélectionnée. Après confirmation des droits, elle sera copiée dans l’espace privé de cette boutique.
                    </p>
                  )}
                  {paidSelection && (
                    <p className="catalogue-external-selection-confirmation" role="status">
                      Image web sélectionnée. Après confirmation des droits, elle sera copiée dans l’espace privé de cette boutique.
                    </p>
                  )}
                  {catalogueSearching ? (
                    <p className="catalogue-search-status" role="status">
                      Recherche des images vérifiées…
                    </p>
                  ) : (
                    <>
                      {internalSuggestion && internalImage ? (
                        <section className="catalogue-result-section">
                          <div className="catalogue-result-heading">
                            <div>
                              <strong>Suggestion vérifiée par Lunetty</strong>
                              <span>Catalogue interne · image approuvée</span>
                            </div>
                            <div className="catalogue-search-actions">
                              <button
                                className="button secondary"
                                type="button"
                                disabled={externalSearching}
                                onClick={() => {
                                  setImageTab("web");
                                  void searchExternalCatalogue(catalogueSearch);
                                }}
                              >
                                Rechercher d’autres images gratuites
                              </button>
                              <button
                                className="button secondary"
                                type="button"
                                disabled={paidSearching}
                                onClick={() => {
                                  setImageTab("web");
                                  void searchPaidCatalogue(catalogueSearch);
                                }}
                              >
                                Rechercher d’autres images
                              </button>
                            </div>
                          </div>
                          <div className="catalogue-image-grid">
                            {(() => {
                              const suggestion = internalSuggestion;
                              const image = internalImage;
                              const isSelected =
                                catalogueSelection?.productId ===
                                  suggestion.product.id &&
                                catalogueSelection.imageId === image.id &&
                                catalogueSelection.variantId ===
                                  (suggestion.variant?.id ?? null);
                              const isApproximate =
                                suggestion.matchType === "APPROXIMATE";
                              return (
                                <article
                                  className={`catalogue-image-card${isSelected ? " selected" : ""}`}
                                  key={image.id}
                                >
                                  <div className="catalogue-image-preview">
                                    <img
                                      src={image.imageUrl}
                                      alt={`${suggestion.product.brand} ${suggestion.product.model ?? ""} ${suggestion.variant?.colorName ?? ""}`}
                                      loading="lazy"
                                    />
                                  </div>
                                  <div className="catalogue-image-details">
                                    <span
                                      className={`catalogue-match-badge${isApproximate ? " approximate" : ""}`}
                                    >
                                      {isApproximate
                                        ? "Correspondance approximative"
                                        : suggestion.matchType ===
                                            "NORMALIZED_BRAND_REFERENCE"
                                          ? "Correspondance normalisée"
                                          : "Correspondance exacte"}
                                    </span>
                                    <strong>{suggestion.product.brand}</strong>
                                    <span>
                                      {suggestion.product.model ??
                                        "Modèle non renseigné"}
                                    </span>
                                    <span>
                                      Réf. {suggestion.product.reference}
                                    </span>
                                    <span>
                                      {suggestion.variant?.colorName
                                        ? `Couleur : ${suggestion.variant.colorName}`
                                        : "Image du produit"}
                                    </span>
                                    <button
                                      className={`button ${isSelected ? "primary" : "secondary"} catalogue-select-button`}
                                      type="button"
                                      aria-pressed={isSelected}
                                      onClick={() => {
                                        setCatalogueSelection({
                                          productId: suggestion.product.id,
                                          variantId:
                                            suggestion.variant?.id ?? null,
                                          imageId: image.id,
                                        });
                                        setSelectedFrameImage(null);
                                        setExternalSelection(null);
                                        setPaidSelection(null);
                                        setExternalPersistenceWarning(false);
                                      }}
                                    >
                                      {isSelected
                                        ? "Image sélectionnée"
                                        : "Sélectionner cette image"}
                                    </button>
                                  </div>
                                </article>
                              );
                            })()}
                          </div>
                        </section>
                      ) : (
                        !catalogueError && (
                          <div className="catalogue-empty-state">
                            <strong>Aucune image vérifiée trouvée</strong>
                            <span>
                              La recherche web est facultative et se lance depuis son onglet.
                            </span>
                          </div>
                        )
                      )}

                      {privateImageSuggestions[0] && (
                        <section className="catalogue-result-section">
                          <div className="catalogue-result-heading">
                            <div>
                              <strong>Image privée de cette boutique</strong>
                              <span>
                                Visible uniquement aux membres autorisés de
                                votre boutique · non vérifiée par Lunetty.
                              </span>
                            </div>
                          </div>
                          {privateImagePreviewError && (
                            <p className="catalogue-external-error" role="alert">
                              {privateImagePreviewError}
                            </p>
                          )}
                          {privateImagePreview && (
                            <div className="catalogue-image-grid">
                              <article
                                className={`catalogue-image-card${selectedFrameImage?.id === privateImageSuggestions[0].id ? " selected" : ""}`}
                              >
                                <div className="catalogue-image-preview">
                                  <Image
                                    src={privateImagePreview}
                                    alt={`${privateImageSuggestions[0].brand} ${privateImageSuggestions[0].reference}`}
                                    width={320}
                                    height={240}
                                    unoptimized
                                  />
                                </div>
                                <div className="catalogue-image-details">
                                  <span className="catalogue-match-badge approximate">
                                    Image privée · non vérifiée
                                  </span>
                                  <strong>{privateImageSuggestions[0].brand}</strong>
                                  <span>
                                    {privateImageSuggestions[0].model ||
                                      "Modèle non renseigné"}
                                  </span>
                                  <span>
                                    Réf. {privateImageSuggestions[0].reference}
                                  </span>
                                  <span>
                                    {privateImageSuggestions[0].color
                                      ? `Couleur : ${privateImageSuggestions[0].color}`
                                      : "Couleur non renseignée"}
                                  </span>
                                  <button
                                    className={`button ${selectedFrameImage?.id === privateImageSuggestions[0].id ? "primary" : "secondary"} catalogue-select-button`}
                                    type="button"
                                    aria-pressed={selectedFrameImage?.id === privateImageSuggestions[0].id}
                                    onClick={() => {
                                      setSelectedFrameImage(privateImageSuggestions[0]);
                                      setCatalogueSelection(null);
                                      setExternalSelection(null);
                                      setPaidSelection(null);
                                      setExternalPersistenceWarning(false);
                                    }}
                                  >
                                    {selectedFrameImage?.id === privateImageSuggestions[0].id
                                      ? "Image privée sélectionnée"
                                      : "Sélectionner cette image"}
                                  </button>
                                </div>
                              </article>
                            </div>
                          )}
                        </section>
                      )}

                      {externalStep && (
                        <section className="catalogue-result-section external-image-section">
                          <div className="catalogue-result-heading">
                            <div>
                              <strong>
                                Recherche gratuite ·{" "}
                                {externalProviders.join(" + ") || "Brave / Openverse"} ·
                                images non vérifiées
                              </strong>
                              <span>
                                Les correspondances textuelles ne prouvent pas
                                le modèle exact ni les droits d’utilisation.
                              </span>
                            </div>
                            {internalImage && (
                              <button
                                className="button secondary"
                                type="button"
                                onClick={() => {
                                  setExternalStep(false);
                                  setExternalSelection(null);
                                  setExternalPersistenceWarning(false);
                                }}
                              >
                                Revenir à la suggestion interne
                              </button>
                            )}
                            <button
                              className="button secondary"
                              type="button"
                              disabled={paidSearching}
                              onClick={() =>
                                void searchPaidCatalogue(catalogueSearch)
                              }
                            >
                              Rechercher d’autres images
                            </button>
                          </div>

                          {externalWarnings.map((warning) => (
                            <p
                              className="catalogue-provider-notice"
                              key={warning}
                              role="status"
                            >
                              {warning}
                            </p>
                          ))}
                          {externalSearching && (
                            <p className="catalogue-search-status" role="status">
                              Recherche gratuite avec Brave et Openverse…
                            </p>
                          )}
                          {externalError && (
                            <div className="catalogue-external-error" role="alert">
                              <span>
                                {externalError} Vous pouvez réessayer ou
                                continuer sans image.
                              </span>
                              <button
                                className="button secondary"
                                type="button"
                                disabled={externalSearching}
                                onClick={() =>
                                  void searchExternalCatalogue(catalogueSearch)
                                }
                              >
                                Réessayer
                              </button>
                            </div>
                          )}
                          {!externalSearching &&
                            !externalError &&
                            externalSuggestions.length === 0 && (
                              <div className="catalogue-empty-state">
                                <strong>Aucun résultat externe disponible</strong>
                                <span>
                                  Modifiez les critères ou continuez sans image.
                                </span>
                              </div>
                            )}
                          {externalSuggestions.length > 0 && (
                            <div className="catalogue-image-grid">
                              {externalSuggestions.map((result) => {
                                const isSelected =
                                  externalSelection?.id === result.id;
                                const isApproximate =
                                  result.matchSignal === "SEARCH_CANDIDATE";
                                const matchLabel =
                                  result.matchSignal === "EAN_TEXT_MATCH"
                                    ? "EAN mentionné dans le texte · non vérifié"
                                    : result.matchSignal === "BRAND_REFERENCE_TEXT_MATCH"
                                      ? "Marque et référence mentionnées · non vérifié"
                                      : result.matchSignal === "BRAND_MODEL_TEXT_MATCH"
                                        ? "Marque et modèle mentionnés · non vérifié"
                                        : result.matchSignal === "REFERENCE_TEXT_MATCH"
                                          ? "Référence mentionnée · non vérifié"
                                          : "Correspondance approximative · non vérifiée";
                                return (
                                  <article
                                    className={`catalogue-image-card external-image-card${isSelected ? " selected" : ""}`}
                                    key={result.id}
                                  >
                                    <div className="catalogue-image-preview">
                                      <Image
                                        src={result.imageUrl}
                                        alt={result.title}
                                        width={320}
                                        height={240}
                                        unoptimized
                                        loading="lazy"
                                      />
                                    </div>
                                    <div className="catalogue-image-details">
                                      <span
                                        className={`catalogue-match-badge${isApproximate ? " approximate" : ""}`}
                                      >
                                        {matchLabel}
                                      </span>
                                      <strong>{result.title}</strong>
                                      <span>Fournisseur : {result.provider}</span>
                                      {result.description && (
                                        <span>{result.description}</span>
                                      )}
                                      <span>
                                        Recherche :{" "}
                                        {[
                                          catalogueSearch.brand,
                                          catalogueSearch.model,
                                          catalogueSearch.reference,
                                          catalogueSearch.color,
                                          catalogueSearch.ean,
                                        ]
                                          .filter(Boolean)
                                          .join(" · ")}
                                      </span>
                                      <span>
                                        Source : {result.source} · {result.sourceDomain}
                                      </span>
                                      {result.creator && (
                                        <span>
                                          Auteur :{" "}
                                          {result.creatorUrl ? (
                                            <a
                                              href={result.creatorUrl}
                                              target="_blank"
                                              rel="noopener noreferrer"
                                            >
                                              {result.creator}
                                            </a>
                                          ) : (
                                            result.creator
                                          )}
                                        </span>
                                      )}
                                      {result.license ? (
                                        <span>
                                          Licence annoncée : {result.license.toUpperCase()}
                                          {result.licenseVersion
                                            ? ` ${result.licenseVersion}`
                                            : ""}
                                        </span>
                                      ) : (
                                        <span>
                                          Aucune licence fournie ; les droits
                                          d’usage commercial ne sont pas établis.
                                        </span>
                                      )}
                                      {result.attribution && (
                                        <span>
                                          Attribution : {result.attribution}
                                        </span>
                                      )}
                                      <div className="external-image-links">
                                        <a
                                          href={result.sourcePageUrl}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                        >
                                          Page source
                                        </a>
                                        {result.originalImageUrl && (
                                          <a
                                            href={result.originalImageUrl}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                          >
                                            Image originale
                                          </a>
                                        )}
                                        {result.licenseUrl && (
                                          <a
                                            href={result.licenseUrl}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                          >
                                            Conditions de licence
                                          </a>
                                        )}
                                      </div>
                                      <button
                                        className={`button ${isSelected ? "primary" : "secondary"} catalogue-select-button`}
                                        type="button"
                                        aria-pressed={isSelected}
                                        onClick={() => {
                                          setExternalSelection(result);
                                          setPaidSelection(null);
                                          setCatalogueSelection(null);
                                          setSelectedFrameImage(null);
                                          setExternalPersistenceWarning(false);
                                          setConfirmExternalImageRights(false);
                                        }}
                                      >
                                        {isSelected
                                          ? "Image externe sélectionnée"
                                          : "Sélectionner cette image"}
                                      </button>
                                    </div>
                                  </article>
                                );
                              })}
                            </div>
                          )}
                          <p className="catalogue-provider-notice">
                            Résultats externes non vérifiés. Les informations
                            de licence et d’attribution proviennent du
                            fournisseur et ne constituent pas une validation
                            juridique ni une correspondance SKU.
                          </p>
                        </section>
                      )}

                      {paidSearchStarted && (
                        <section className="catalogue-result-section external-image-section">
                          <div className="catalogue-result-heading">
                            <div>
                              <strong>Résultats SerpApi · non vérifiés</strong>
                              <span>
                                Recherche déclenchée à votre demande. Ces
                                résultats ne sont pas approuvés par Lunetty.
                              </span>
                            </div>
                            {internalImage && (
                              <button
                                className="button secondary"
                                type="button"
                                onClick={() => setPaidSearchStarted(false)}
                              >
                                Revenir à la suggestion interne
                              </button>
                            )}
                          </div>
                          {paidSearching && (
                            <p className="catalogue-search-status" role="status">
                              Recherche d’autres images…
                            </p>
                          )}
                          {paidError && (
                            <div className="catalogue-external-error" role="alert">
                              <span>{paidError}</span>
                              <button
                                className="button secondary"
                                type="button"
                                disabled={paidSearching}
                                onClick={() =>
                                  void searchPaidCatalogue(catalogueSearch)
                                }
                              >
                                Réessayer
                              </button>
                            </div>
                          )}
                          {!paidSearching &&
                            !paidError &&
                            paidSuggestions.length === 0 && (
                              <div className="catalogue-empty-state">
                                <strong>Aucun résultat SerpApi disponible</strong>
                                <span>
                                  Vérifiez les critères ou continuez sans image.
                                </span>
                              </div>
                            )}
                          {paidSuggestions.length > 0 && (
                            <div className="catalogue-image-grid">
                              {paidSuggestions.map((result) => {
                                const isSelected =
                                  paidSelection?.id === result.id;
                                return (
                                  <article
                                    className={`catalogue-image-card external-image-card${isSelected ? " selected" : ""}`}
                                    key={result.id}
                                  >
                                    <div className="catalogue-image-preview">
                                      <Image
                                        src={result.imageUrl}
                                        alt={result.title}
                                        width={320}
                                        height={240}
                                        unoptimized
                                        loading="lazy"
                                      />
                                    </div>
                                    <div className="catalogue-image-details">
                                      <span className="catalogue-match-badge approximate">
                                        {result.matchSignal === "SEARCH_CANDIDATE"
                                          ? "Correspondance approximative · non vérifiée"
                                          : "Texte correspondant · non vérifié"}
                                      </span>
                                      <strong>{result.title}</strong>
                                      <span>Fournisseur : SerpApi · {result.sourceDomain}</span>
                                      <span>
                                        Recherche :{" "}
                                        {[
                                          catalogueSearch.brand,
                                          catalogueSearch.model,
                                          catalogueSearch.reference,
                                          catalogueSearch.color,
                                          catalogueSearch.ean,
                                        ]
                                          .filter(Boolean)
                                          .join(" · ")}
                                      </span>
                                      <span>
                                        Aucun détail de licence n’est fourni ;
                                        les droits d’usage commercial ne sont
                                        pas établis.
                                      </span>
                                      <div className="external-image-links">
                                        <a
                                          href={result.sourcePageUrl}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                        >
                                          Page source
                                        </a>
                                        {result.originalImageUrl && (
                                          <a
                                            href={result.originalImageUrl}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                          >
                                            Image originale
                                          </a>
                                        )}
                                      </div>
                                      <button
                                        className={`button ${isSelected ? "primary" : "secondary"} catalogue-select-button`}
                                        type="button"
                                        aria-pressed={isSelected}
                                        onClick={() => {
                                          setPaidSelection(result);
                                          setExternalSelection(null);
                                          setCatalogueSelection(null);
                                          setSelectedFrameImage(null);
                                          setExternalPersistenceWarning(false);
                                          setConfirmExternalImageRights(false);
                                        }}
                                      >
                                        {isSelected
                                          ? "Image SerpApi sélectionnée"
                                          : "Sélectionner cette image"}
                                      </button>
                                    </div>
                                  </article>
                                );
                              })}
                            </div>
                          )}
                          <p className="catalogue-provider-notice">
                            Les images SerpApi sont des résultats tiers. Leur
                            source est affichée, mais aucun droit ni statut de
                            vérification n’est garanti.
                          </p>
                        </section>
                      )}

                      <section
                        className="catalogue-upload-option"
                        onDragOver={(event) => {
                          event.preventDefault();
                          event.dataTransfer.dropEffect = "copy";
                        }}
                        onDrop={(event) => {
                          event.preventDefault();
                          chooseFrameImageFile(event.dataTransfer.files[0]);
                        }}
                      >
                        <div className="catalogue-upload-heading">
                          <strong>Ma photo</strong>
                          <span>
                            Déposez une photo ici, prenez-en une ou choisissez un fichier. Elle restera privée à cette boutique par défaut.
                          </span>
                        </div>
                        <label className="catalogue-upload-visibility">
                          Visibilité de l’image
                          <select
                            value={frameImageVisibility}
                            disabled={frameImageUploading}
                            onChange={(event) => {
                              const visibility = event.target.value as
                                | "PRIVATE"
                                | "PUBLIC";
                              setFrameImageVisibility(visibility);
                              if (visibility !== "PUBLIC") {
                                setConfirmPublicSharing(false);
                              }
                              setFrameImageUploadError("");
                            }}
                          >
                            <option value="PRIVATE">Privée, cette boutique uniquement</option>
                            <option value="PUBLIC">
                              Publique · vérification nécessaire avant publication
                            </option>
                          </select>
                        </label>
                        {frameImageVisibility === "PUBLIC" && (
                          <label className="catalogue-public-consent">
                            <input
                              type="checkbox"
                              checked={confirmPublicSharing}
                              disabled={frameImageUploading}
                              onChange={(event) =>
                                setConfirmPublicSharing(event.target.checked)
                              }
                            />
                            <span>
                              J’ai l’autorisation de partager cette image avec
                              le catalogue partagé Lunetty. Elle restera
                              indisponible pour les autres boutiques jusqu’à
                              ce qu’un administrateur l’approuve.
                            </span>
                          </label>
                        )}
                        <input
                          ref={frameImageInput}
                          className="catalogue-upload-file-input"
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          capture="environment"
                          tabIndex={-1}
                          aria-hidden="true"
                          aria-label="Choisir une image de monture"
                          onChange={(event) => {
                            chooseFrameImageFile(event.target.files?.[0]);
                            event.currentTarget.value = "";
                          }}
                        />
                        <input
                          ref={frameImageFilePicker}
                          className="catalogue-upload-file-input"
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          tabIndex={-1}
                          aria-hidden="true"
                          aria-label="Choisir un fichier image"
                          onChange={(event) => {
                            chooseFrameImageFile(event.target.files?.[0]);
                            event.currentTarget.value = "";
                          }}
                        />
                        <div className="catalogue-upload-actions">
                          <button
                            className="button secondary"
                            type="button"
                            disabled={!canCreateStock || frameImageUploading}
                            onClick={() => frameImageInput.current?.click()}
                          >
                            <Camera size={16} aria-hidden="true" />
                            Prendre une photo
                          </button>
                          <button
                            className="button secondary"
                            type="button"
                            disabled={!canCreateStock || frameImageUploading}
                            onClick={() => frameImageFilePicker.current?.click()}
                          >
                            {uploadedFrameImage ? "Remplacer" : "Choisir un fichier"}
                          </button>
                          <button
                            className="button primary"
                            type="button"
                            disabled={
                              !canCreateStock ||
                              frameImageUploading ||
                              !frameImageFile
                            }
                            onClick={() => void uploadSelectedFrameImage()}
                          >
                            {frameImageUploading ? "Préparation…" : "Utiliser cette photo"}
                          </button>
                        </div>
                        {frameImageFilePreview && (
                          <>
                          <div className="catalogue-upload-preview">
                            <div className="catalogue-photo-crop-preview">
                            <Image
                              src={frameImageFilePreview}
                              alt="Aperçu de l’image de monture sélectionnée"
                              width={160}
                              height={120}
                              unoptimized
                              style={{
                                transform: `scale(${cropZoom})`,
                                objectPosition: `${cropX}% ${cropY}%`,
                              }}
                            />
                            </div>
                            <div>
                              <strong>{frameImageFile?.name}</strong>
                              {uploadedFrameImage && (
                                <span>
                                  {uploadedFrameImage.visibility === "PUBLIC"
                                    ? "Contribution publique · en attente de validation"
                                    : "Image privée · enregistrée pour cette boutique"}
                                </span>
                              )}
                              {selectedFrameImage?.id === uploadedFrameImage?.id && (
                                <span>Sélectionnée pour la nouvelle fiche de stock.</span>
                              )}
                            </div>
                          </div>
                          <div className="catalogue-crop-controls">
                            <label>
                              Zoom
                              <input
                                type="range"
                                min="1"
                                max="2"
                                step="0.05"
                                value={cropZoom}
                                onChange={(event) => setCropZoom(Number(event.target.value))}
                              />
                            </label>
                            <label>
                              Recadrage horizontal
                              <input
                                type="range"
                                min="0"
                                max="100"
                                value={cropX}
                                onChange={(event) => setCropX(Number(event.target.value))}
                              />
                            </label>
                            <label>
                              Recadrage vertical
                              <input
                                type="range"
                                min="0"
                                max="100"
                                value={cropY}
                                onChange={(event) => setCropY(Number(event.target.value))}
                              />
                            </label>
                          </div>
                          </>
                        )}
                        {frameImageUploadError && (
                          <p className="catalogue-external-error" role="alert">
                            {frameImageUploadError}
                          </p>
                        )}
                        <p className="catalogue-provider-notice">
                          Une photo publique ne sera visible qu’après vérification. Le téléversement ne confère pas de droits supplémentaires.
                        </p>
                      </section>
                    </>
                  )}
                </div>
              ) : (
                <div className="inventory-form-layout">
                  <div className="inventory-form-fields">
                    <>
              <div className="field inventory-type-field">
                <span>Type d’article</span>
                <div className="inventory-type-choices" role="group" aria-label="Type d’article">
                  <button type="button" className={articleType === "MONTURE" ? "selected" : ""} aria-pressed={articleType === "MONTURE"} onClick={() => setArticleType("MONTURE")}>
                    <Glasses size={20} aria-hidden="true" /><span>Monture</span>
                  </button>
                  <button type="button" className={articleType === "VERRE_VUE" ? "selected" : ""} aria-pressed={articleType === "VERRE_VUE"} onClick={() => setArticleType("VERRE_VUE")}>
                    <Eye size={20} aria-hidden="true" /><span>Verres de vue</span>
                  </button>
                  <button type="button" className={articleType === "VERRE_SOLEIL" ? "selected" : ""} aria-pressed={articleType === "VERRE_SOLEIL"} onClick={() => setArticleType("VERRE_SOLEIL")}>
                    <Sun size={20} aria-hidden="true" /><span>Verres solaires</span>
                  </button>
                  <button type="button" className={articleType === "LENTILLE" ? "selected" : ""} aria-pressed={articleType === "LENTILLE"} onClick={() => setArticleType("LENTILLE")}>
                    <CircleDot size={20} aria-hidden="true" /><span>Lentilles</span>
                  </button>
                </div>
              </div>

              {articleType === "LENTILLE" && (
                <>
                  <div className="field">
                    <span>Marque ou référence de lentille</span>
                    <input
                      ref={firstStockFormInput}
                      id="stock-contact-reference"
                      aria-label="Marque ou référence de lentille"
                      value={frameBrandReference}
                      onChange={(event) => setFrameBrandReference(event.target.value)}
                      maxLength={160}
                      required
                      aria-required="true"
                      aria-describedby={!frameBrandReference.trim() ? "stock-frame-reference-error" : undefined}
                      placeholder="Marque ou référence"
                    />
                    {!frameBrandReference.trim() && <small id="stock-frame-reference-error" className="error-message" role="status">La marque ou référence est obligatoire.</small>}
                  </div>
                  <div className="field">
                    <span>Contenance de la boîte (facultatif)</span>
                    <input
                      type="number"
                      min={1}
                      step={1}
                      value={boxContent}
                      onChange={(event) => setBoxContent(event.target.value)}
                      placeholder="Nombre de lentilles"
                    />
                  </div>
                  <div className="field">
                    <span>Type de port (facultatif)</span>
                    <select value={lensWearType} onChange={(event) => setLensWearType(event.target.value)}>
                      <option value="">Non renseigné</option>
                      <option value="JOURNALIER">Journalier</option>
                      <option value="MENSUEL">Mensuel</option>
                    </select>
                  </div>
                  <div className="field">
                    <span>Durée d’approvisionnement (jours)</span>
                    <input
                      type="number"
                      min={1}
                      max={730}
                      step={1}
                      value={lensSupplyDays}
                      onChange={(event) => setLensSupplyDays(event.target.value)}
                      placeholder="Durée du produit acheté"
                    />
                    <small>
                      Utilisée pour planifier les rappels, sans déduction médicale.
                    </small>
                  </div>
                </>
              )}

              {articleType === "VERRE_VUE" || articleType === "VERRE_SOLEIL" ? (
                <>
                  <div className="field">
                    <span>Type de verres</span>
                    <div className="inventory-segmented-control" role="group" aria-label="Type de verres">
                      <button type="button" aria-pressed={lensDesign === "SIMPLE"} className={lensDesign === "SIMPLE" ? "selected" : ""} onClick={() => setLensDesign("SIMPLE")}>Simple</button>
                      <button type="button" aria-pressed={lensDesign === "PROGRESSIF"} className={lensDesign === "PROGRESSIF" ? "selected" : ""} onClick={() => setLensDesign("PROGRESSIF")}>Progressif</button>
                    </div>
                  </div>
                  <div className="field">
                    <span>Traitement des verres</span>
                    <div className="inventory-segmented-control" role="group" aria-label="Traitement des verres">
                      {[
                        ["BLEU", "Lumière bleue"],
                        ["PHOTO", "Photochromique"],
                        ["PHOTO_HYBRIDE", "Photochromique hybride"],
                      ].map(([value, label]) => (
                        <button key={value} type="button" aria-pressed={lensTreatment === value} className={lensTreatment === value ? "selected" : ""} onClick={() => setLensTreatment(value)}>{label}</button>
                      ))}
                    </div>
                  </div>
                  <div className="field">
                    <span>Puissance œil droit (dioptries)</span>
                    <input
                      ref={firstStockFormInput}
                      id="stock-power-right"
                      aria-label="Puissance de l’œil droit"
                      type="text"
                      inputMode="decimal"
                      aria-required="true"
                      aria-invalid={!rightPower.trim() || !isValidLensPower(rightPower)}
                      aria-describedby={!isValidLensPower(rightPower) ? "stock-power-right-error" : undefined}
                      value={rightPower}
                      onChange={(event) => setRightPower(event.target.value.replace(/[−]/g, "-").replace(",", ".").replace(/[^0-9+.-]/g, ""))}
                      placeholder="+0,50"
                    />
                    {!rightPower.trim() && <small id="stock-power-right-error" className="error-message" role="status">La puissance de l’œil droit est obligatoire.</small>}
                    <div className="inventory-power-steppers">
                      <button type="button" aria-label="Diminuer la puissance de l’œil droit" onClick={() => setRightPower(stepLensPower(rightPower, -0.25))}>− 0,25</button>
                      <button type="button" aria-label="Augmenter la puissance de l’œil droit" onClick={() => setRightPower(stepLensPower(rightPower, 0.25))}>+ 0,25</button>
                    </div>
                    {!!rightPower && !isValidLensPower(rightPower) && <small id="stock-power-right-error" className="error-message" role="alert">Valeur invalide : pas de 0,25 entre −20,00 et +20,00.</small>}
                  </div>
                  <div className="field">
                    <span>Puissance œil gauche (dioptries)</span>
                    <input
                      id="stock-power-left"
                      aria-label="Puissance de l’œil gauche"
                      type="text"
                      inputMode="decimal"
                      aria-required="true"
                      aria-invalid={!leftPower.trim() || !isValidLensPower(leftPower)}
                      aria-describedby={!isValidLensPower(leftPower) ? "stock-power-left-error" : undefined}
                      value={leftPower}
                      onChange={(event) => setLeftPower(event.target.value.replace(/[−]/g, "-").replace(",", ".").replace(/[^0-9+.-]/g, ""))}
                      placeholder="−1,25"
                    />
                    {!leftPower.trim() && <small id="stock-power-left-error" className="error-message" role="status">La puissance de l’œil gauche est obligatoire.</small>}
                    <div className="inventory-power-steppers">
                      <button type="button" aria-label="Diminuer la puissance de l’œil gauche" onClick={() => setLeftPower(stepLensPower(leftPower, -0.25))}>− 0,25</button>
                      <button type="button" aria-label="Augmenter la puissance de l’œil gauche" onClick={() => setLeftPower(stepLensPower(leftPower, 0.25))}>+ 0,25</button>
                    </div>
                    <small>Comme sur l’ordonnance, signe + ou − inclus.</small>
                    {!!leftPower && !isValidLensPower(leftPower) && <small id="stock-power-left-error" className="error-message" role="alert">Valeur invalide : pas de 0,25 entre −20,00 et +20,00.</small>}
                  </div>
                </>
              ) : articleType === "MONTURE" ? (
                <>
                  <div className="field inventory-frame-reference-field">
                    <span>Référence ou inscription de la monture</span>
                    <div className="inventory-reference-input">
                      <input
                        ref={firstStockFormInput}
                        id="stock-frame-reference"
                        aria-label="Référence ou inscription de la monture"
                        value={frameBrandReference}
                        onChange={(event) => handleFrameReferenceChange(event.target.value)}
                        maxLength={160}
                        placeholder="Ex. : RB5154 2000 49-21 140"
                        aria-required="true"
                        aria-describedby={!frameBrandReference.trim() ? "stock-frame-reference-error" : undefined}
                      />
                      <input
                        ref={referenceImageInput}
                        hidden
                        type="file"
                        accept="image/*"
                        capture="environment"
                        onChange={async (event) => {
                          const image = event.target.files?.[0];
                          event.target.value = "";
                          if (!image) return;
                          setReferenceScanError("");
                          setScanningReference(true);
                          try {
                            const reference = await onScanReference(image);
                            if (!reference.trim()) {
                              throw new Error("Aucune référence lisible. Réessayez avec une photo plus nette.");
                            }
                            if (
                              window.confirm(
                                `Texte reconnu :\n${reference}\n\nAppliquer la référence et les dimensions reconnues ?`,
                              )
                            ) {
                              handleFrameReferenceChange(reference);
                            }
                          } catch (error) {
                            setReferenceScanError(
                              error instanceof Error
                                ? error.message
                                : "Impossible de lire la référence. Réessayez.",
                            );
                          } finally {
                            setScanningReference(false);
                          }
                        }}
                      />
                      <button
                        className="button secondary inventory-scan-button"
                        type="button"
                        disabled={scanningReference}
                        onClick={() => referenceImageInput.current?.click()}
                      >
                        {scanningReference ? "Lecture…" : "Photographier l’inscription"}
                      </button>
                    </div>
                    {!frameBrandReference.trim() && <small id="stock-frame-reference-error" className="error-message" role="status">La référence ou inscription est obligatoire.</small>}
                    <small>Photographiez l’inscription gravée sur la branche de la monture.</small>
                    {scanningReference && (
                      <small role="status">Lecture de la référence en cours…</small>
                    )}
                    {referenceScanError && (
                      <small className="error-message" role="alert">
                        {referenceScanError}
                      </small>
                    )}
                  </div>
                  {prefixBrandSuggestion && (
                    <div className="inventory-frame-suggestion" role="status">
                      <span>
                        Marque suggérée d’après la référence : <strong>{prefixBrandSuggestion}</strong>
                      </span>
                      <button
                        className="button secondary small"
                        type="button"
                        onClick={() => setFrameBrand(prefixBrandSuggestion)}
                      >
                        Utiliser cette marque
                      </button>
                    </div>
                  )}
                  <div className="field">
                    <span>Marque</span>
                    <input
                      list="inventory-frame-brands"
                      aria-label="Marque"
                      value={frameBrand}
                      onChange={(event) => setFrameBrand(event.target.value)}
                      maxLength={120}
                      placeholder="Ex. : Ray-Ban"
                    />
                    <datalist id="inventory-frame-brands">
                      {brandSuggestions.map((brand) => (
                        <option key={brand} value={brand} />
                      ))}
                    </datalist>
                  </div>
                  <div className="field">
                    <span>Modèle</span>
                    <input
                      list="inventory-frame-models"
                      aria-label="Modèle"
                      value={frameModel}
                      onChange={(event) => setFrameModel(event.target.value)}
                      maxLength={160}
                      placeholder="Ex. : Clubmaster"
                    />
                    <datalist id="inventory-frame-models">
                      {modelSuggestions.map((model) => (
                        <option key={model} value={model} />
                      ))}
                    </datalist>
                    {catalogueProposal && (
                      <div className="inventory-frame-suggestion" role="status">
                        <span>
                          Catalogue : {catalogueProposal.modele || "Modèle non renseigné"}
                          {catalogueProposal.couleur
                            ? ` · ${catalogueProposal.couleur}`
                            : ""}
                        </span>
                        <button
                          className="button secondary small"
                          type="button"
                          onClick={() => {
                            if (catalogueProposal.modele) {
                              setFrameModel(catalogueProposal.modele);
                            }
                            if (catalogueProposal.couleur) {
                              setFrameColor(catalogueProposal.couleur);
                            }
                            if (catalogueProposal.code_couleur) {
                              setFrameColorCode(catalogueProposal.code_couleur);
                            }
                          }}
                        >
                          Appliquer la suggestion
                        </button>
                      </div>
                    )}
                  </div>
                  <div className="field">
                    <span>Référence</span>
                    <input
                      value={frameReference}
                      aria-label="Référence de la monture"
                      onChange={(event) => handleFrameReferenceIdentityChange(event.target.value)}
                      maxLength={160}
                      placeholder="Ex. : RB 5154"
                    />
                  </div>
                  <div className="form-grid">
                    <div className="field">
                      <span>Couleur</span>
                      <input
                        list="inventory-frame-colors"
                        aria-label="Couleur"
                        value={frameColor}
                        onChange={(event) => setFrameColor(event.target.value)}
                        maxLength={100}
                        placeholder="Ex. : écaille"
                      />
                      <datalist id="inventory-frame-colors">
                        {colorSuggestions.map((color) => (
                          <option key={color} value={color} />
                        ))}
                      </datalist>
                    </div>
                    <div className="field">
                      <span>Code couleur</span>
                      <input
                        value={frameColorCode}
                        aria-label="Code couleur"
                        onChange={(event) => setFrameColorCode(event.target.value)}
                        maxLength={60}
                        placeholder="Ex. : 2000"
                      />
                    </div>
                    <div className="field">
                      <span>Code-barres (EAN)</span>
                      <input
                        ref={frameBarcodeInput}
                        id="stock-frame-barcode"
                        value={frameBarcode}
                        onChange={(event) => setFrameBarcode(event.target.value.replace(/\D/g, "").slice(0, 14))}
                        inputMode="numeric"
                        maxLength={14}
                        placeholder="8 à 14 chiffres"
                        aria-invalid={!isFrameBarcodeValid}
                        aria-describedby={frameBarcode && !isFrameBarcodeValid ? "stock-frame-barcode-error" : undefined}
                      />
                      <button
                        className="button secondary"
                        type="button"
                        aria-label="Scanner ou saisir le code-barres"
                        onClick={() => frameBarcodeInput.current?.focus()}
                      >
                        Scanner (lecteur USB)
                      </button>
                      {frameBarcode && !isFrameBarcodeValid && (
                        <small id="stock-frame-barcode-error" className="error-message" role="alert">
                          Le code EAN doit contenir de 8 à 14 chiffres.
                        </small>
                      )}
                    </div>
                  </div>
                  {duplicateSearching && (
                    <small className="catalogue-search-status" role="status">
                      Vérification d’un article déjà présent…
                    </small>
                  )}
                  {duplicateStock && (
                    <section className="inventory-duplicate-notice" role="status">
                      <strong>Un article correspondant existe déjà</strong>
                      <span>
                        {String(duplicateStock.marque ?? frameBrand)}{" "}
                        {String(duplicateStock.modele ?? "")} · Réf.{" "}
                        {String(duplicateStock.reference ?? frameReference)}{" "}
                        {duplicateStock.couleur ? `· ${String(duplicateStock.couleur)}` : ""}
                      </span>
                      <small>
                        Disponible :{" "}
                        {Math.max(
                          0,
                          Number(duplicateStock.quantite_disponible ?? 0) -
                            Number(duplicateStock.quantite_reservee ?? 0),
                        )}
                      </small>
                      <button
                        className="button secondary"
                        type="button"
                        disabled={!onReceiveStock || submitting || initialQty < 1}
                        onClick={() => void addStockToDuplicate()}
                      >
                        Ajouter du stock à l’article existant
                      </button>
                    </section>
                  )}
                  {duplicateError && (
                    <small className="error-message" role="alert">{duplicateError}</small>
                  )}
                  <div className="inventory-frame-dimensions">
                    <div className="field">
                      <span>Calibre (mm)</span>
                      <input
                        type="number"
                        aria-label="Calibre en millimètres"
                        min={1}
                        max={200}
                        value={frameCalibre}
                        onChange={(event) => setFrameCalibre(event.target.value)}
                        placeholder="56"
                      />
                    </div>
                    <div className="field">
                      <span>Pont (mm)</span>
                      <input
                        type="number"
                        aria-label="Pont en millimètres"
                        min={1}
                        max={100}
                        value={frameBridge}
                        onChange={(event) => setFrameBridge(event.target.value)}
                        placeholder="18"
                      />
                    </div>
                    <div className="field">
                      <span>Branche (mm)</span>
                      <input
                        type="number"
                        aria-label="Branche en millimètres"
                        min={1}
                        max={250}
                        value={frameTemple}
                        onChange={(event) => setFrameTemple(event.target.value)}
                        placeholder="145"
                      />
                    </div>
                  </div>
                  {frameSuggestionError && (
                    <small className="error-message" role="alert">
                      {frameSuggestionError}
                    </small>
                  )}
                  <div className="field">
                    <span>Âge</span>
                    <div className="inventory-segmented-control" role="group" aria-label="Âge">
                      {["ADULTE", "ENFANT"].map((value) => (
                        <button key={value} type="button" aria-pressed={frameAge === value} className={frameAge === value ? "selected" : ""} onClick={() => setFrameAge(value)}>{value === "ADULTE" ? "Adulte" : "Enfant"}</button>
                      ))}
                    </div>
                  </div>
                  <div className="field">
                    <span>Sexe</span>
                    <div className="inventory-segmented-control" role="group" aria-label="Sexe">
                      {["HOMME", "FEMME", "MIXTE"].map((value) => (
                        <button key={value} type="button" aria-pressed={frameSex === value} className={frameSex === value ? "selected" : ""} onClick={() => setFrameSex(value)}>{value === "HOMME" ? "Homme" : value === "FEMME" ? "Femme" : "Mixte"}</button>
                      ))}
                    </div>
                  </div>
                  <div className="field">
                    <span>Taille de la monture</span>
                    <div className="inventory-size-choices" role="group" aria-label="Taille de la monture">
                      {["S", "M", "L", "XL"].map((size) => (
                        <button key={size} type="button" aria-pressed={frameSize === size} className={frameSize === size ? "selected" : ""} onClick={() => setFrameSize(size)}>{size}</button>
                      ))}
                    </div>
                    <input
                      value={frameSize}
                      onChange={(event) => setFrameSize(event.target.value)}
                      maxLength={60}
                      aria-label="Taille ou dimensions personnalisées"
                      aria-describedby={!frameSize.trim() && !(frameCalibre && frameBridge && frameTemple) ? "stock-frame-size-error" : undefined}
                      placeholder="Autre taille ou dimensions"
                    />
                    {!frameSize.trim() && !(frameCalibre && frameBridge && frameTemple) && (
                      <small id="stock-frame-size-error" className="error-message" role="status">
                        Renseignez une taille ou les trois dimensions.
                      </small>
                    )}
                  </div>
                </>
              ) : null}

              <div className="field">
                <span>
                  Prix de vente ({stockUnitLabelForType(articleType as StockArticleType)}) (TND) * — affiché au client
                </span>
                <input
                  id="stock-selling-price"
                  aria-label={`Prix de vente par ${stockUnitLabelForType(articleType as StockArticleType)} en TND`}
                  type="text"
                  inputMode="decimal"
                  value={sellingPrice}
                  onChange={(event) => setSellingPrice(event.target.value)}
                  required
                  aria-required="true"
                  aria-invalid={!isSellingPriceValid}
                  aria-describedby={!isSellingPriceValid ? "stock-selling-price-error" : undefined}
                />
                <small>
                  Prix d’une {stockUnitLabelForType(articleType as StockArticleType)}, en TND.
                </small>
                {!sellingPrice && (
                  <small id="stock-selling-price-error" className="error-message" role="status">
                    Le prix de vente est obligatoire.
                  </small>
                )}
                {sellingPrice && !isSellingPriceValid && (
                  <small id="stock-selling-price-error" className="error-message" role="alert">
                    Saisissez un montant positif avec au plus trois décimales.
                  </small>
                )}
              </div>

              <div className="field">
                <span>
                  Prix d’achat ({stockUnitLabelForType(articleType as StockArticleType)}) (TND) — visible par vous seulement
                </span>
                <input
                  aria-label={`Prix d’achat par ${stockUnitLabelForType(articleType as StockArticleType)} en TND`}
                  type="text"
                  inputMode="decimal"
                  value={purchasePrice}
                  onChange={(event) => setPurchasePrice(event.target.value)}
                  aria-invalid={Boolean(purchasePrice) && !isPurchasePriceValid}
                />
                {purchasePrice && !isPurchasePriceValid && (
                  <small className="error-message" role="alert">
                    Saisissez un montant positif avec au plus trois décimales.
                  </small>
                )}
              </div>
              {marginPreview && (
                <div className="inventory-live-margin" aria-live="polite">
                  <span>Marge par {stockUnitLabelForType(articleType as StockArticleType)}</span>
                  <strong>{marginPreview.amount}</strong>
                  <small>{marginPreview.percent} du prix de vente</small>
                </div>
              )}
              {!marginPreview && (
                <p className="muted">Marge non calculable : renseignez le prix d’achat.</p>
              )}

              <div className="field">
                <span>Emplacement de stockage</span>
                <div className="inventory-location-select">
                  <select
                    id="stock-location"
                    value={selectedLocationId}
                    onChange={(e) => setSelectedLocationId(e.target.value)}
                    required
                    aria-required="true"
                    aria-describedby={!selectedLocationId ? "stock-location-error" : undefined}
                  >
                    <option value="">
                      {locationsData === undefined
                        ? "Chargement des emplacements…"
                        : locations.length > 0
                          ? "Choisir un emplacement…"
                          : "Aucun emplacement disponible"}
                    </option>
                    {locations.map((loc) => (
                      <option key={loc.id as string} value={loc.id as string}>
                        {String(loc.nom)} — {String(
                          (loc.type_personnalise as Record<string, unknown> | null)?.nom ??
                          (loc.type === "ENTREPOT" ? "Entrepôt" : loc.type === "AUTRE" ? "Autre" : "Boutique"),
                        )}
                      </option>
                    ))}
                  </select>
                  {!readOnly && (
                    <button
                      className="button secondary inventory-add-location"
                      onClick={() => {
                        setNewLocationName("");
                        setNewLocationType("standard:STORE");
                        setNewLocationError("");
                        setNewLocationOpen((open) => !open);
                        setEditingLocation(null);
                      }}
                      type="button"
                      aria-label="Ajouter un emplacement"
                      title="Ajouter un emplacement"
                    >
                      <IconPlus height={16} width={16} />
                    </button>
                  )}
                </div>
                {!selectedLocationId && <small id="stock-location-error" className="error-message" role="status">Choisissez un emplacement.</small>}
                <Link className="inventory-manage-locations-link" href="/optician/locations">
                  Gérer les emplacements
                </Link>
                {newLocationOpen && typeof document !== "undefined" && createPortal(
                  <div
                    className="inventory-secondary-overlay"
                    style={{ display: manageTypesOpen ? "none" : undefined }}
                    role="dialog"
                    aria-modal="true"
                    aria-label={editingLocation ? "Modifier un emplacement" : "Ajouter un emplacement"}
                    onClick={(event) => {
                      event.stopPropagation();
                      setNewLocationOpen(false);
                      setEditingLocation(null);
                    }}
                  >
                    <div className="opt-modal-card inventory-secondary-card inventory-location-card" onClick={(event) => event.stopPropagation()}>
                      <div className="inventory-secondary-header">
                        <div className="inventory-secondary-title">
                          <div className="opt-icon-bubble">
                            <IconInventory height={18} width={18} />
                          </div>
                          <div>
                            <h3>{editingLocation ? "Modifier l’emplacement" : "Ajouter un emplacement"}</h3>
                            <p className="inventory-secondary-subtitle">
                              {editingLocation
                                ? "Mettez à jour le nom et le type de ce point de stockage."
                                : "Créez un point de stockage pour organiser vos articles."}
                            </p>
                          </div>
                        </div>
                        <button
                          className="opt-modal-close"
                          type="button"
                          aria-label="Fermer"
                          onClick={() => {
                            setNewLocationOpen(false);
                            setEditingLocation(null);
                          }}
                        >
                          <IconX height={18} width={18} />
                        </button>
                      </div>
                      <div className="inventory-secondary-body">
                        <div className="field">
                          <span>
                            Nom de l’emplacement <span className="inventory-required">*</span>
                          </span>
                          <input
                            aria-label="Quantité de départ"
                            autoFocus
                            required
                            value={editingLocation?.nom ?? newLocationName}
                            onChange={(e) => {
                              if (editingLocation) {
                                setEditingLocation({ ...editingLocation, nom: e.target.value });
                              } else {
                                setNewLocationName(e.target.value);
                              }
                              setNewLocationError("");
                            }}
                            placeholder="Ex. : Magasin principal"
                            maxLength={120}
                          />
                        </div>
                    <div className="field">
                      <span>Type</span>
                      <div className="inventory-location-select">
                        <select
                          value={editingLocation?.type ?? newLocationType}
                          onChange={(e) => {
                            if (editingLocation) {
                              setEditingLocation({ ...editingLocation, type: e.target.value });
                            } else {
                              setNewLocationType(e.target.value);
                            }
                          }}
                        >
                          <option value="standard:STORE">Boutique</option>
                          <option value="standard:ENTREPOT">Entrepôt</option>
                          <option value="standard:AUTRE">Autre</option>
                          {activeLocationTypes.map((type) => (
                            <option key={String(type.id)} value={`custom:${String(type.id)}`}>
                              {String(type.nom)}
                            </option>
                          ))}
                        </select>
                        <button
                          className="button secondary inventory-add-location"
                          type="button"
                          aria-label="Ajouter un type d’emplacement"
                          title="Ajouter un type d’emplacement"
                          onClick={() => {
                            setNewTypeName("");
                            setLocationCrudError("");
                            setManageTypesOpen(true);
                          }}
                        >
                          <IconPlus height={16} width={16} />
                        </button>
                      </div>
                    </div>
                    <button
                      className="inventory-manage-types"
                      type="button"
                      aria-haspopup="dialog"
                      aria-expanded={manageTypesOpen}
                      onClick={() => setManageTypesOpen((open) => !open)}
                    >
                      Gérer les types personnalisés
                    </button>
                    {manageTypesOpen && typeof document !== "undefined" && createPortal(
                      <div
                        className="inventory-secondary-overlay inventory-types-overlay"
                        role="dialog"
                        aria-modal="true"
                        aria-label="Gérer les types d’emplacement"
                        onClick={(event) => {
                          event.stopPropagation();
                          setManageTypesOpen(false);
                        }}
                      >
                      <div className="opt-modal-card inventory-secondary-card inventory-types-card" onClick={(event) => event.stopPropagation()}>
                      <div className="inventory-secondary-header">
                        <strong>Types personnalisés</strong>
                        <button
                          className="opt-modal-close"
                          type="button"
                          aria-label="Fermer"
                          onClick={() => setManageTypesOpen(false)}
                        >
                          <IconX height={18} width={18} />
                        </button>
                      </div>
                      <div className="inventory-location-type-manager">
                        <div className="field">
                          <span>Ajouter un type</span>
                          <input
                            aria-label="Seuil de réapprovisionnement"
                            value={newTypeName}
                            maxLength={80}
                            onChange={(event) => setNewTypeName(event.target.value)}
                            placeholder="Ex. : Vitrine"
                          />
                        </div>
                        <button
                          className="button secondary"
                          type="button"
                          disabled={submitting || !newTypeName.trim()}
                          onClick={async () => {
                            setSubmitting(true);
                            setLocationCrudError("");
                            try {
                              const created = await onCreateLocationType({ nom: newTypeName.trim() });
                              if (created && typeof created === "object" && "id" in created && typeof created.id === "string") {
                                saveLocationTypeOverride(created as Record<string, unknown>);
                                const selectedType = `custom:${created.id}`;
                                if (editingLocation) {
                                  setEditingLocation({ ...editingLocation, type: selectedType });
                                } else {
                                  setNewLocationType(selectedType);
                                }
                              }
                              setNewTypeName("");
                              setManageTypesOpen(false);
                            } catch (reason) {
                              setLocationCrudError(reason instanceof Error ? reason.message : "Impossible d’ajouter ce type.");
                            } finally {
                              setSubmitting(false);
                            }
                          }}
                        >
                          Enregistrer le type
                        </button>
                        {locationTypes.map((type) => (
                          <div className="inventory-location-type-row" key={String(type.id)}>
                            {editingTypeId === type.id ? (
                              <>
                                <input
                                  value={editingTypeName}
                                  maxLength={80}
                                  onChange={(event) => setEditingTypeName(event.target.value)}
                                />
                                <button
                                  className="button secondary"
                                  type="button"
                                  disabled={submitting || !editingTypeName.trim()}
                                  onClick={async () => {
                                    setSubmitting(true);
                                    setLocationCrudError("");
                                    try {
                                      const updated = await onUpdateLocationType(String(type.id), { nom: editingTypeName.trim() });
                                      if (updated && typeof updated === "object" && "id" in updated) {
                                        saveLocationTypeOverride(updated as Record<string, unknown>);
                                      }
                                      setEditingTypeId("");
                                    } catch (reason) {
                                      setLocationCrudError(reason instanceof Error ? reason.message : "Impossible de modifier ce type.");
                                    } finally {
                                      setSubmitting(false);
                                    }
                                  }}
                                >
                                  Enregistrer
                                </button>
                                <button className="button secondary" type="button" onClick={() => setEditingTypeId("")}>
                                  Annuler
                                </button>
                              </>
                            ) : (
                              <>
                                <span>
                                  {String(type.nom)}{type.est_actif === false ? " (désactivé)" : ""}
                                </span>
                                <button
                                  className="button secondary"
                                  type="button"
                                  onClick={() => {
                                    setEditingTypeId(String(type.id));
                                    setEditingTypeName(String(type.nom));
                                  }}
                                >
                                  Renommer
                                </button>
                                {type.est_actif !== false && (
                                  <button
                                    className="button secondary"
                                    type="button"
                                    disabled={submitting || frameImageUploading}
                                    onClick={async () => {
                                      setSubmitting(true);
                                      setLocationCrudError("");
                                      try {
                                        const updated = await onUpdateLocationType(String(type.id), { est_actif: false });
                                        if (updated && typeof updated === "object" && "id" in updated) {
                                          saveLocationTypeOverride(updated as Record<string, unknown>);
                                        }
                                      } catch (reason) {
                                        setLocationCrudError(reason instanceof Error ? reason.message : "Impossible de désactiver ce type.");
                                      } finally {
                                        setSubmitting(false);
                                      }
                                    }}
                                  >
                                    Désactiver
                                  </button>
                                )}
                              </>
                            )}
                          </div>
                        ))}
                        {locationCrudError && <p className="error-message" role="alert">{locationCrudError}</p>}
                      </div>
                      </div>
                      </div>,
                      document.body,
                    )}
                    {newLocationError && (
                      <p className="error-message" role="alert">{newLocationError}</p>
                    )}
                    {locationCrudError && !manageTypesOpen && (
                      <p className="error-message" role="alert">{locationCrudError}</p>
                    )}
                      </div>
                      <div className="inventory-secondary-footer">
                        <button
                          className="button secondary"
                          type="button"
                          disabled={submitting}
                          onClick={() => {
                            setNewLocationOpen(false);
                            setEditingLocation(null);
                          }}
                        >
                          Annuler
                        </button>
                        <button
                          className="button primary"
                          disabled={submitting || !(editingLocation?.nom ?? newLocationName).trim()}
                          onClick={async () => {
                            setSubmitting(true);
                            try {
                              if (editingLocation) {
                                const input = {
                                  nom: editingLocation.nom.trim(),
                                  ...locationTypeInput(editingLocation.type),
                                };
                                const updated = await onUpdateLocation(editingLocation.id, input);
                                const customTypeId = input.type_personnalise_id;
                                saveLocationOverride({
                                  ...selectedLocation,
                                  ...input,
                                  ...(updated && typeof updated === "object"
                                    ? (updated as Record<string, unknown>)
                                    : {}),
                                  id: editingLocation.id,
                                  est_actif: true,
                                  type_personnalise: customTypeId
                                    ? activeLocationTypes.find((type) => type.id === customTypeId) ?? null
                                    : null,
                                });
                              } else {
                                const input = {
                                  nom: newLocationName.trim(),
                                  ...locationTypeInput(newLocationType),
                                };
                                const created = await onCreateLocation(input);
                                if (
                                  created &&
                                  typeof created === "object" &&
                                  "id" in created &&
                                  typeof created.id === "string"
                                ) {
                                  const customTypeId = input.type_personnalise_id;
                                  saveLocationOverride({
                                    ...input,
                                    ...(created as Record<string, unknown>),
                                    id: created.id,
                                    est_actif: true,
                                    type_personnalise: customTypeId
                                      ? activeLocationTypes.find((type) => type.id === customTypeId) ?? null
                                      : null,
                                  });
                                  setSelectedLocationId(created.id);
                                }
                              }
                              setNewLocationOpen(false);
                              setEditingLocation(null);
                            } catch (reason) {
                              setNewLocationError(
                                reason instanceof Error
                                  ? reason.message
                                  : "Impossible d’enregistrer cet emplacement.",
                              );
                            } finally {
                              setSubmitting(false);
                            }
                          }}
                          type="button"
                        >
                          {submitting
                            ? "Enregistrement…"
                            : editingLocation
                              ? "Enregistrer les modifications"
                              : "Créer l’emplacement"}
                        </button>
                      </div>
                    </div>
                  </div>,
                  document.body,
                )}
              </div>

              <div className="field">
                <span>
                  Quantité de départ ({stockUnitLabelForType(articleType as StockArticleType, true)})
                </span>
                <div className="inventory-number-stepper">
                  <button type="button" aria-label="Diminuer la quantité" onClick={() => setInitialQty((value) => Math.max(0, value - 1))}>−</button>
                  <input
                    aria-invalid={!Number.isInteger(initialQty)}
                    aria-describedby={!Number.isInteger(initialQty) ? "stock-initial-qty-error" : undefined}
                    type="number"
                    min={0}
                    step={1}
                    value={initialQty}
                    onChange={(e) => setInitialQty(Math.max(0, Number(e.target.value)))}
                  />
                  {!Number.isInteger(initialQty) && <small id="stock-initial-qty-error" className="error-message" role="alert">La quantité doit être un nombre entier positif ou nul.</small>}
                  <button type="button" aria-label="Augmenter la quantité" onClick={() => setInitialQty((value) => value + 1)}>+</button>
                </div>
              </div>

              <div className="field">
                <span>
                  Seuil de réapprovisionnement ({stockUnitLabelForType(articleType as StockArticleType, true)})
                </span>
                <div className="inventory-number-stepper">
                  <button type="button" aria-label="Diminuer le seuil" onClick={() => setInitialThreshold((value) => Math.max(0, value - 1))}>−</button>
                  <input
                    aria-invalid={!Number.isInteger(initialThreshold)}
                    aria-describedby={!Number.isInteger(initialThreshold) ? "stock-threshold-error" : undefined}
                    type="number"
                    min={0}
                    step={1}
                    value={initialThreshold}
                    onChange={(e) => setInitialThreshold(Math.max(0, Number(e.target.value)))}
                  />
                  {!Number.isInteger(initialThreshold) && <small id="stock-threshold-error" className="error-message" role="alert">Le seuil doit être un nombre entier positif ou nul.</small>}
                  <button type="button" aria-label="Augmenter le seuil" onClick={() => setInitialThreshold((value) => value + 1)}>+</button>
                </div>
                <small>Alerte quand il reste {initialThreshold} pièce{initialThreshold === 1 ? "" : "s"}.</small>
              </div>
                </>
                  </div>
                  <aside className="inventory-stock-preview" aria-live="polite">
                    <h4>Aperçu en direct</h4>
                    <div className="inventory-stock-preview-image">
                      {liveFramePreviewUrl ? (
                        <Image
                          src={liveFramePreviewUrl}
                          alt="Aperçu de l’image de l’article"
                          width={240}
                          height={160}
                          unoptimized
                        />
                      ) : articleFields.frame ? (
                        <Glasses size={34} aria-hidden="true" />
                      ) : articleFields.lens ? (
                        <Eye size={34} aria-hidden="true" />
                      ) : (
                        <CircleDot size={34} aria-hidden="true" />
                      )}
                    </div>
                    <div className="inventory-stock-preview-copy">
                      <span className="inventory-stock-preview-brand">
                        {articleFields.frame ? frameBrand || "MARQUE" : "INVENTAIRE"}
                      </span>
                      <strong>
                        {articleFields.frame
                          ? frameModel || "Modèle non renseigné"
                          : articleFields.lens
                            ? `${articleType === "VERRE_SOLEIL" ? "Verres solaires" : "Verres de vue"} · ${lensDesign === "SIMPLE" ? "Simple" : "Progressif"}`
                            : articleType === "LENTILLE"
                              ? frameBrandReference || "Lentilles"
                              : "Article"}
                      </strong>
                      <span>
                        {articleFields.frame
                          ? `Réf. ${frameReference || frameBrandReference || "—"}`
                          : articleFields.lens
                            ? (lensTreatment === "BLEU"
                                ? "Filtre lumière bleue"
                                : "Traitement sélectionné")
                            : frameBrandReference || "Référence à renseigner"}
                      </span>
                      {articleFields.frame && (
                        <span className="inventory-stock-preview-color">
                          <i aria-hidden="true" />
                          {frameColor || "Couleur"} ·{" "}
                          {formaterDimensions(
                            Number(frameCalibre) || null,
                            Number(frameBridge) || null,
                            Number(frameTemple) || null,
                          ) || "Dimensions"}
                        </span>
                      )}
                      {articleFields.frame && (
                        <span>
                          {frameAge === "ADULTE" ? "Adulte" : "Enfant"} ·{" "}
                          {frameSex === "MIXTE" ? "Mixte" : frameSex === "FEMME" ? "Femme" : "Homme"} ·{" "}
                          {frameSize || "Taille"}
                        </span>
                      )}
                      {articleFields.lens && (
                        <span>
                          OD {rightPower ? formatInventoryPower(rightPower) : "—"} · OG{" "}
                          {leftPower ? formatInventoryPower(leftPower) : "—"}
                        </span>
                      )}
                    </div>
                    <div className="inventory-stock-preview-footer">
                      <strong>
                        {isSellingPriceValid
                          ? formatCurrency(normalizeSellingPrice(sellingPrice), "TND")
                          : "— TND"}
                      </strong>
                      <span>
                        {marginPreview ? `Marge ${marginPreview.amount} (${marginPreview.percent})` : "Marge à calculer"}
                      </span>
                      <span>Stock initial : {initialQty} · Seuil : {initialThreshold}</span>
                    </div>
                  </aside>
                </div>
              )}
              {stockSubmitError && (
                <p className="error-message catalogue-submit-error" role="alert">
                  {stockSubmitError}
                </p>
              )}
            </div>

            <div className="opt-modal-footer">
              {catalogueStep ? (
                <>
                  <button
                    className="button secondary"
                    onClick={() => setCatalogueStep(false)}
                    type="button"
                    disabled={submitting || frameImageUploading}
                  >
                    Retour au formulaire
                  </button>
                  <button
                    className="button secondary"
                    onClick={() =>
                      void createStock(null, null, createAnotherAfterImage)
                    }
                    type="button"
                    disabled={submitting || frameImageUploading}
                  >
                    {submitting ? "Création…" : "Continuer sans image"}
                  </button>
                  <button
                    className="button primary"
                    disabled={
                      frameImageUploading ||
                      !canCreateWithSelectedImage({
                        hasVerifiedOrPrivateImage:
                          Boolean(catalogueSelection || selectedFrameImage),
                        hasWebImage: Boolean(selectedExternalImage),
                        confirmsRights: confirmExternalImageRights,
                        hasBrandAndReference: Boolean(
                          catalogueSearch.brand?.trim() &&
                            catalogueSearch.reference?.trim(),
                        ),
                        submitting,
                      })
                    }
                    onClick={() =>
                      void createWithSelectedImage(createAnotherAfterImage)
                    }
                    type="button"
                  >
                    {submitting || frameImageUploading
                      ? "Création…"
                      : "Créer avec l’image sélectionnée"}
                  </button>
                </>
              ) : (
                <>
                  <button
                    className="button secondary"
                    onClick={() => void closeNewStockModal()}
                    type="button"
                    disabled={submitting || frameImageUploading}
                  >
                    Annuler
                  </button>
                  <button
                    className="button primary"
                    disabled={
                      !canSubmitStockForm({
                        identityValid: isStockFormValid,
                        sellingPriceValid: isSellingPriceValid,
                        purchasePriceValid: isPurchasePriceValid,
                        locationSelected: Boolean(selectedLocationId),
                        submitting,
                      })
                    }
                    onClick={() => {
                      if (articleType !== "MONTURE") {
                        void createStock(null);
                        return;
                      }
                      startImageSelection(false);
                    }}
                    type="button"
                  >
                    {submitting ? "Création…" : "Créer le stock"}
                  </button>
                  <button
                    className="button secondary inventory-create-another"
                    disabled={
                      !canSubmitStockForm({
                        identityValid: isStockFormValid,
                        sellingPriceValid: isSellingPriceValid,
                        purchasePriceValid: isPurchasePriceValid,
                        locationSelected: Boolean(selectedLocationId),
                        submitting,
                      })
                    }
                    onClick={() => {
                      if (articleType !== "MONTURE") {
                        void createStock(null, null, true);
                        return;
                      }
                      startImageSelection(true);
                    }}
                    type="button"
                  >
                    Créer et en ajouter un autre
                  </button>
                </>
              )}
            </div>
            {externalPersistenceWarning && (
              <div
                className="catalogue-persistence-warning"
                role="alertdialog"
                aria-live="assertive"
              >
                <strong>
                  {selectedExternalImage
                    ? "L’image externe ne sera pas enregistrée"
                    : ""}
                </strong>
                <span>
                  {selectedExternalImage
                    ? "Le stock sera créé sans image. La source et la licence de ce résultat ne peuvent pas être conservées dans le modèle actuel."
                    : ""}
                </span>
                <div>
                  <button
                    className="button secondary"
                    type="button"
                    disabled={submitting}
                    onClick={() => setExternalPersistenceWarning(false)}
                  >
                    Retour à la sélection
                  </button>
                  <button
                    className="button primary"
                    type="button"
                    disabled={submitting}
                    onClick={() => {
                      setExternalPersistenceWarning(false);
                      void createStock(null);
                    }}
                  >
                    {submitting
                      ? "Création…"
                      : "Confirmer sans image"}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {createdStockToast && (
        <div className="inventory-created-toast" role="status" aria-live="polite">
          <strong>{createdStockToastMessage}</strong>
          <div>
            {typeof createdStockToast.id === "string" && (
              <button
                type="button"
                onClick={() =>
                  void openHistory(
                    String(createdStockToast.id),
                    String(
                      createdStockToast.modele ??
                        createdStockToast.marque ??
                        createdStockToast.marque_reference ??
                        "Article",
                    ),
                    createdStockToast,
                  )
                }
              >
                Voir la fiche
              </button>
            )}
            {createdStockToast.type_article === "MONTURE" && (
              <button
                type="button"
                onClick={() =>
                  openStockImageEditor(
                    createdStockToast,
                    String(
                      createdStockToast.modele ??
                        createdStockToast.marque ??
                        createdStockToast.marque_reference ??
                        "Monture",
                    ),
                  )
                }
              >
                Ajouter une photo
              </button>
            )}
            <button type="button" aria-label="Fermer le message" onClick={() => setCreatedStockToast(null)}>
              <IconX height={16} width={16} />
            </button>
          </div>
        </div>
      )}

      {/* Modal: Edit Threshold */}
      {editingStockImage && (
        <div
          className="opt-modal-overlay"
          onClick={closeStockImageEditor}
          role="dialog"
          aria-modal="true"
          aria-labelledby="stock-image-editor-title"
        >
          <div
            className="opt-modal-card large"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="opt-modal-header">
              <div className="opt-modal-title-wrap">
                <div className="opt-icon-bubble">
                  <IconInventory height={18} width={18} />
                </div>
                <div>
                  <h3 id="stock-image-editor-title">Image de la monture</h3>
                  <p className="opt-modal-sub">
                    {String(editingStockImage.title ?? "")}
                  </p>
                </div>
              </div>
              <button
                className="opt-modal-close"
                onClick={closeStockImageEditor}
                type="button"
                disabled={editingImageBusy}
                aria-label="Fermer la gestion d’image"
              >
                <IconX height={18} width={18} />
              </button>
            </div>
            <div className="opt-modal-body catalogue-selection-step">
              {editingCatalogueSelection ? (
                <div className="catalogue-upload-preview">
                  {(() => {
                    const selectedSuggestion = editingCatalogueSuggestions.find(
                      (suggestion) =>
                        suggestion.product.id ===
                          editingCatalogueSelection.productId &&
                        (suggestion.variant?.id ?? null) ===
                          editingCatalogueSelection.variantId,
                    );
                    const selectedImage = selectedSuggestion?.images.find(
                      (image) => image.id === editingCatalogueSelection.imageId,
                    );
                    return selectedSuggestion && selectedImage ? (
                      <>
                        <Image
                          src={selectedImage.imageUrl}
                          alt={`Image vérifiée ${selectedSuggestion.product.brand} ${selectedSuggestion.product.reference}`}
                          width={240}
                          height={180}
                          unoptimized
                        />
                        <strong>
                          Image vérifiée prête à associer ·{" "}
                          {selectedSuggestion.product.brand}{" "}
                          {selectedSuggestion.product.reference}
                        </strong>
                      </>
                    ) : (
                      <strong>Image vérifiée sélectionnée</strong>
                    );
                  })()}
                </div>
              ) : editingImagePreview ? (
                <div className="catalogue-upload-preview">
                  <Image
                    src={editingImagePreview}
                    alt="Aperçu de la nouvelle image"
                    width={240}
                    height={180}
                    unoptimized
                  />
                  <strong>{editingImageFile?.name}</strong>
                </div>
              ) : editingStoredImagePreview ||
                (typeof editingCatalogueImage?.imageUrl === "string" &&
                  editingCatalogueImage.imageUrl) ? (
                <div className="catalogue-upload-preview">
                  <Image
                    src={
                      editingStoredImagePreview ??
                      String(editingCatalogueImage?.imageUrl)
                    }
                    alt={`Image associée à ${String(editingStockImage.title ?? "la monture")}`}
                    width={240}
                    height={180}
                    unoptimized
                  />
                  <div>
                    <strong>
                      {editingUploadedImage
                        ? "Image de la boutique"
                        : "Image du catalogue partagé"}
                    </strong>
                    <span>
                      {editingUploadedImage
                        ? editingUploadedImage.reviewStatus === "PENDING"
                          ? "Contribution publique en attente de vérification"
                          : editingUploadedImage.visibility === "PRIVATE"
                            ? "Image privée, visible dans cette boutique"
                            : "Contribution partagée approuvée"
                        : editingCatalogueImage?.isVerified
                          ? "Image vérifiée par un administrateur"
                          : "Image catalogue non vérifiée"}
                    </span>
                    {typeof editingCatalogueImage?.licenseInformation === "string" &&
                      editingCatalogueImage.licenseInformation && (
                      <span>
                        Licence : {String(editingCatalogueImage.licenseInformation)}
                      </span>
                      )}
                  </div>
                </div>
              ) : (
                <div className="catalogue-empty">
                  <IconInventory height={28} width={28} />
                  <strong>Aucune image associée</strong>
                  <span>L’image est facultative et peut être ajoutée plus tard.</span>
                </div>
              )}
              {editingUploadedImage && !editingStoredImagePreview && (
                <p className="error-message" role="status">
                  Chargement de l’image enregistrée…
                </p>
              )}
              <label className="field">
                <span>Marque de la monture</span>
                <input
                  value={editingImageBrand}
                  onChange={(event) => setEditingImageBrand(event.target.value)}
                  maxLength={120}
                  disabled={editingImageBusy}
                />
              </label>
              <label className="field">
                <span>Référence de la monture</span>
                <input
                  value={editingImageReference}
                  onChange={(event) =>
                    setEditingImageReference(event.target.value)
                  }
                  maxLength={160}
                  disabled={editingImageBusy}
                />
              </label>
              <input
                ref={editingImageInput}
                className="catalogue-upload-file-input"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                aria-label="Choisir une image de remplacement"
                onChange={(event) => {
                  chooseEditingImageFile(event.currentTarget.files?.[0]);
                  event.currentTarget.value = "";
                }}
              />
              <button
                className="button secondary catalogue-search-button"
                type="button"
                disabled={editingImageBusy || editingCatalogueSearching}
                onClick={() => void searchEditingCatalogueImages()}
              >
                {editingCatalogueSearching
                  ? "Recherche d’images vérifiées…"
                  : "Rechercher une image vérifiée"}
              </button>
              {editingCatalogueError && (
                <p className="catalogue-external-error" role="alert">
                  {editingCatalogueError}
                </p>
              )}
              {editingCatalogueSuggestions.map((suggestion) => (
                <section
                  className="catalogue-result-section"
                  key={`${suggestion.product.id}-${suggestion.variant?.id ?? "product"}`}
                >
                  <div className="catalogue-result-heading">
                    <div>
                      <strong>
                        {suggestion.product.brand} {suggestion.product.reference}
                      </strong>
                      <span>
                        {suggestion.variant?.colorName ??
                          suggestion.variant?.colorCode ??
                          "Image produit"}
                      </span>
                    </div>
                  </div>
                  <div className="catalogue-image-grid">
                    {suggestion.images.map((image) => (
                      <button
                        className={`catalogue-image-card${editingCatalogueSelection?.imageId === image.id ? " selected" : ""}`}
                        key={image.id}
                        type="button"
                        disabled={editingImageBusy}
                        onClick={() =>
                          chooseEditingCatalogueImage(suggestion, image.id)
                        }
                      >
                        <div className="catalogue-image-preview">
                          <Image
                            src={image.imageUrl}
                            alt={`${suggestion.product.brand} ${suggestion.product.reference}`}
                            width={240}
                            height={150}
                            unoptimized
                          />
                        </div>
                        <span>Image vérifiée · sélectionner</span>
                      </button>
                    ))}
                  </div>
                </section>
              ))}
              {editingImageError && (
                <p className="catalogue-external-error" role="alert">
                  {editingImageError}
                </p>
              )}
              <p className="catalogue-provider-notice">
                Remplacer ou retirer l’image de ce stock ne modifie pas le
                catalogue partagé et ne supprime pas les fichiers encore utilisés.
              </p>
            </div>
            <div className="opt-modal-footer">
              {(editingCatalogueImage || editingUploadedImage) && (
                <button
                  className="button secondary"
                  type="button"
                  disabled={editingImageBusy}
                  onClick={() => void removeStockImage()}
                >
                  Retirer de ce stock
                </button>
              )}
              <button
                className="button secondary"
                type="button"
                disabled={editingImageBusy}
                onClick={() => editingImageInput.current?.click()}
              >
                Choisir une image
              </button>
              <button
                className="button primary"
                type="button"
                disabled={
                  editingImageBusy ||
                  (!editingImageFile && !editingCatalogueSelection)
                }
                onClick={() => void replaceStockImage()}
              >
                {editingImageBusy
                  ? "Enregistrement…"
                  : editingCatalogueSelection
                    ? "Associer l’image vérifiée"
                    : "Remplacer l’image"}
              </button>
            </div>
          </div>
        </div>
      )}

      {editThresholdModal && (
        <div className="opt-modal-overlay" onClick={() => setEditThresholdModal(null)} role="dialog" aria-modal="true">
          <div className="opt-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="opt-modal-header">
              <div className="opt-modal-title-wrap">
                <div className="opt-icon-bubble">
                  <IconAlertCircle height={18} width={18} />
                </div>
                <div>
                  <h3>Seuil de réapprovisionnement</h3>
                  <p className="opt-modal-sub">{editThresholdModal.productTitle}</p>
                </div>
              </div>
              <button className="opt-modal-close" onClick={() => setEditThresholdModal(null)} type="button">
                <IconX height={18} width={18} />
              </button>
            </div>

            <div className="opt-modal-body">
              <div className="field">
                <span>Quantité minimale avant alerte</span>
                <input
                  type="number"
                  min={0}
                  value={editThresholdModal.threshold}
                  onChange={(e) => setEditThresholdModal({
                    ...editThresholdModal,
                    threshold: Math.max(0, Number(e.target.value)),
                  })}
                />
                <small>Une alerte s&apos;affichera sur votre tableau de bord dès que le stock physique atteint ou descend sous ce chiffre.</small>
              </div>
            </div>

            <div className="opt-modal-footer">
              <button className="button secondary" onClick={() => setEditThresholdModal(null)} type="button">
                Annuler
              </button>
              <button
                className="button primary"
                disabled={submitting}
                onClick={async () => {
                  setSubmitting(true);
                  try {
                    await onUpdateThreshold(editThresholdModal.stockId, editThresholdModal.threshold);
                  flashStockRow(editThresholdModal.stockId);
                    setEditThresholdModal(null);
                  } finally {
                    setSubmitting(false);
                  }
                }}
                type="button"
              >
                {submitting ? "Enregistrement…" : "Enregistrer le seuil"}
              </button>
            </div>
          </div>
        </div>
      )}
      {identityEditStock && (
        <div
          className="opt-modal-overlay"
          role="dialog"
          aria-modal="true"
          aria-labelledby="inventory-identity-edit-title"
          onClick={(event) => {
            if (event.target === event.currentTarget) setIdentityEditStock(null);
          }}
        >
          <div className="opt-modal-card" onClick={(event) => event.stopPropagation()}>
            <div className="opt-modal-header">
              <div className="opt-modal-title-wrap">
                <div className="opt-icon-bubble"><Pencil size={18} /></div>
                <div>
                  <h3 id="inventory-identity-edit-title">
                    {identityEditStock.type_article === "LENTILLE"
                      ? "Durée d’approvisionnement"
                      : "Compléter l’article"}
                  </h3>
                  <p className="opt-modal-sub">
                    {identityEditStock.type_article === "LENTILLE"
                      ? "Renseignez la durée d’approvisionnement de cet article."
                      : "Renseignez les informations manquantes de cette monture."}
                  </p>
                </div>
              </div>
              <button
                className="opt-modal-close"
                type="button"
                aria-label="Fermer"
                onClick={() => setIdentityEditStock(null)}
              >
                <IconX height={18} width={18} />
              </button>
            </div>
            <div className="opt-modal-body">
              {identityEditStock.type_article === "LENTILLE" ? (
                <label className="field">
                  <span>Durée d’approvisionnement (jours)</span>
                  <input
                    autoFocus
                    type="number"
                    min={1}
                    max={730}
                    step={1}
                    value={identityDraft.supplyDays}
                    onChange={(event) =>
                      setIdentityDraft((current) => ({
                        ...current,
                        supplyDays: event.target.value,
                      }))
                    }
                  />
                </label>
              ) : (
                <>
              <label className="field">
                <span>Marque</span>
                <input
                  autoFocus
                  maxLength={120}
                  value={identityDraft.brand}
                  onChange={(event) => setIdentityDraft((current) => ({ ...current, brand: event.target.value }))}
                />
              </label>
              <label className="field">
                <span>Modèle</span>
                <input
                  maxLength={160}
                  value={identityDraft.model}
                  onChange={(event) => setIdentityDraft((current) => ({ ...current, model: event.target.value }))}
                />
              </label>
                </>
              )}
              <label className="field">
                <span>Couleur</span>
                <input
                  maxLength={100}
                  value={identityDraft.color}
                  onChange={(event) => setIdentityDraft((current) => ({ ...current, color: event.target.value }))}
                />
              </label>
              {identityEditError && <p className="error-message" role="alert">{identityEditError}</p>}
            </div>
            <div className="opt-modal-footer">
              <button className="button secondary" type="button" onClick={() => setIdentityEditStock(null)}>
                Annuler
              </button>
              <button className="button primary" type="button" disabled={identityEditSaving} onClick={() => void saveIdentityEdit()}>
                {identityEditSaving ? "Enregistrement…" : "Enregistrer"}
              </button>
            </div>
          </div>
        </div>
      )}
      {zoomImage && (
        <div
          className="inventory-image-lightbox"
          role="dialog"
          aria-modal="true"
          aria-label="Aperçu de la photo de l’article"
          onClick={() => setZoomImage(null)}
        >
          <button type="button" aria-label="Fermer l’aperçu" onClick={() => setZoomImage(null)}>
            <IconX height={20} width={20} />
          </button>
          <Image
            src={zoomImage}
            alt="Photo agrandie de l’article"
            width={900}
            height={900}
            unoptimized
            onClick={(event) => event.stopPropagation()}
          />
        </div>
      )}
      {priceModal && (
        <InventoryPriceModal
          key={priceModal.stockId}
          price={priceModal.price}
          productTitle={priceModal.title}
          currency="TND"
          onClose={() => setPriceModal(null)}
          onSave={async (price) => {
            await onUpdateStock(priceModal.stockId, { prix_vente: price });
            setPriceModal(null);
          }}
        />
      )}
    </div>
  );
}

function InventoryPriceModal({
  price,
  productTitle,
  currency,
  onClose,
  onSave,
}: {
  price: string;
  productTitle: string;
  currency: string;
  onClose: () => void;
  onSave: (price: string) => Promise<void>;
}) {
  const [value, setValue] = useState(price);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  return (
    <div
      className="opt-modal-overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !saving) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="inventory-price-title"
    >
      <div className="opt-modal-card" onMouseDown={(event) => event.stopPropagation()}>
        <div className="opt-modal-header">
          <div>
            <h3 id="inventory-price-title">Prix de vente</h3>
            <p className="opt-modal-sub">{productTitle}</p>
          </div>
          <button
            aria-label="Fermer la modification du prix"
            className="opt-modal-close"
            disabled={saving}
            onClick={onClose}
            type="button"
          >
            <IconX height={18} width={18} />
          </button>
        </div>
        <div className="opt-modal-body">
          {error && <p className="error-message" role="alert">{error}</p>}
          <label className="field">
            <span>Prix unitaire ({currency})</span>
            <input
              autoFocus
              inputMode="decimal"
              value={value}
              onChange={(event) => setValue(event.target.value)}
              aria-invalid={Boolean(value) && !isValidSellingPrice(value)}
            />
          </label>
          {value && !isValidSellingPrice(value) && (
            <small className="error-message" role="alert">
              Saisissez un montant positif avec au plus trois décimales.
            </small>
          )}
        </div>
        <div className="opt-modal-footer">
          <button className="button secondary" disabled={saving} onClick={onClose} type="button">
            Annuler
          </button>
          <button
            className="button primary"
            disabled={saving || !isValidSellingPrice(value)}
            onClick={async () => {
              setSaving(true);
              setError("");
              try {
                await onSave(normalizeSellingPrice(value));
              } catch (cause) {
                setError(cause instanceof Error ? cause.message : "Impossible d’enregistrer le prix.");
              } finally {
                setSaving(false);
              }
            }}
            type="button"
          >
            {saving ? "Enregistrement…" : "Enregistrer"}
          </button>
        </div>
      </div>
    </div>
  );
}

function highlightInventoryText(text: string, query: string) {
  const terms = query
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (!terms.length) return text;
  const expression = new RegExp(
    `(${terms.map((term) => term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`,
    "gi",
  );
  return text.split(expression).map((part, index) =>
    terms.some((term) => part.toLowerCase() === term.toLowerCase())
      ? <mark key={`${part}-${index}`}>{part}</mark>
      : part,
  );
}

function normalizeSellingPrice(value: string): string {
  return value.trim().replace(",", ".");
}

function isValidSellingPrice(value: string): boolean {
  const normalized = normalizeSellingPrice(value);
  return (
    /^(?=.*[1-9])\d{1,9}(?:\.\d{1,3})?$/.test(normalized)
  );
}

function recordsFromResponse(value: unknown): Array<Record<string, unknown>> {
  if (Array.isArray(value)) {
    return value.filter(
      (item): item is Record<string, unknown> =>
        item !== null && typeof item === "object" && !Array.isArray(item),
    );
  }
  if (!value || typeof value !== "object") return [];
  const response = value as Record<string, unknown>;
  for (const key of ["data", "items", "results"]) {
    if (Array.isArray(response[key])) {
      return recordsFromResponse(response[key]);
    }
  }
  return [];
}

function inventoryItemTitle(item: Record<string, unknown>): string {
  const type = String(item.type_article ?? "");
  const listingVariant = (
    item.variante_annonce ?? item.store_listing_variant
  ) as Record<string, unknown> | undefined;
  const listing = (
    listingVariant?.annonce ?? listingVariant?.listing
  ) as Record<string, unknown> | undefined;
  const product = listing?.produit as Record<string, unknown> | undefined;

  if (type === "VERRE_VUE" || type === "VERRE_SOLEIL") {
    const category = type === "VERRE_VUE" ? "Verres de vue" : "Verres solaires";
    const design = item.conception_verre === "PROGRESSIF" ? "Progressif" : "Simple";
    const treatments: Record<string, string> = {
      BLEU: "Filtre lumière bleue",
      PHOTO: "Photochromique",
      PHOTO_HYBRIDE: "Photochromique hybride",
    };
    return `${category} — ${design} — ${treatments[String(item.traitement_verre)] ?? "Verre"}` +
      ` — D ${String(item.puissance_droite ?? "—")} / G ${String(item.puissance_gauche ?? "—")}`;
  }

  if (type === "MONTURE") {
    const ages: Record<string, string> = {
      ADULTE: "Adulte",
      ENFANT: "Enfant",
    };
    const sexes: Record<string, string> = {
      FEMME: "Femme",
      HOMME: "Homme",
      MIXTE: "Mixte",
    };
    const identity = [
      item.marque,
      item.modele,
      item.reference,
    ]
      .filter((value) => typeof value === "string" && value.trim())
      .join(" ");
    return `Monture — ${identity || String(item.marque_reference ?? "Sans marque")}` +
      ` — ${ages[String(item.age_monture)] ?? ""}` +
      ` — ${sexes[String(item.public_cible)] ?? ""}` +
      ` — Taille ${String(item.taille_monture ?? "—")}`;
  }

  return String(
    listing?.titre_personnalise || product?.nom || "Article optique",
  );
}

function isActiveRecord(record: Record<string, unknown>): boolean {
  const active = record.est_actif ?? record.is_active ?? record.isActive;
  return active !== false;
}
