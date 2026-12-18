"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Image from "next/image";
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
import {
  IconInventory,
  IconPlus,
  IconSearch,
  IconClock,
  IconX,
  IconAlertCircle,
} from "../ui/Icons";

interface OpticianInventoryProps {
  inventoryData: unknown;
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
  onCreateStock: (input: Record<string, unknown>) => Promise<void>;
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
  canCreateStock?: boolean;
  readOnly?: boolean;
}

export function OpticianInventory({
  inventoryData,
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
  canCreateStock = true,
  readOnly = false,
}: OpticianInventoryProps) {
  const [searchTerm, setSearchTerm] = useState("");
  const [activeTab, setActiveTab] = useState<"all" | "low" | "out">("all");

  // Movement Modal State
  const [movementModal, setMovementModal] = useState<{
    stockId: string;
    productTitle: string;
    currentQty: number;
    currentAvailable: number;
    currentReserved: number;
    locationId: string;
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
  const rawItems = Array.isArray(inventoryData)
    ? inventoryData
    : (inventoryData as Record<string, unknown>)?.data &&
      Array.isArray((inventoryData as Record<string, unknown>).data)
      ? ((inventoryData as Record<string, unknown>).data as Array<Record<string, unknown>>)
      : [];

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
  const locationTypeValue = (location: Record<string, unknown>) => {
    const customType = location.type_personnalise as Record<string, unknown> | null;
    return customType?.id
      ? `custom:${String(customType.id)}`
      : `standard:${String(location.type || "STORE")}`;
  };
  const locationTypeInput = (value: string) =>
    value.startsWith("custom:")
      ? { type_personnalise_id: value.slice("custom:".length) }
      : { type: value.slice("standard:".length), type_personnalise_id: null };
  const isLensItem =
    articleType === "VERRE_VUE" || articleType === "VERRE_SOLEIL";
  const isStockFormValid =
    isLensItem
      ? rightPower.trim() !== "" && leftPower.trim() !== ""
      : articleType === "LENTILLE"
        ? frameBrandReference.trim() !== ""
      : frameBrandReference.trim() !== "" &&
        frameAge !== "" &&
        frameSex !== "" &&
        frameSize.trim() !== "";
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

  // Filter items
  const filteredItems = rawItems.filter((it) => {
    const searchText = [
      inventoryItemTitle(it),
      it.marque,
      it.marque_reference,
      it.reference,
      it.ean,
      it.code_ean,
    ]
      .map((value) => String(value ?? ""))
      .join(" ")
      .toLowerCase();
    const matchesSearch = !searchTerm || searchText.includes(searchTerm.toLowerCase());

    const qty = Number(
      it.disponible_reel ??
        (Number(it.quantite_disponible ?? 0) - Number(it.quantite_reservee ?? 0)),
    );
    const threshold = Number(it.seuil_reapprovisionnement ?? 0);

    if (!matchesSearch) return false;
    if (activeTab === "low") return qty > 0 && qty <= threshold;
    if (activeTab === "out") return qty <= 0;
    return true;
  });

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
    } catch (reason) {
      if (requestId !== externalSearchRequestId.current) return;
      setExternalSuggestions([]);
      setExternalProviders([]);
      setExternalWarnings([]);
      setExternalError(
        reason instanceof Error
          ? reason.message
          : "Impossible de rechercher des images externes.",
      );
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
    try {
      const response = await onSearchPaidCatalogue(search);
      if (requestId !== paidSearchRequestId.current) return;
      setPaidSuggestions(response.data);
    } catch (reason) {
      if (requestId !== paidSearchRequestId.current) return;
      setPaidSuggestions([]);
      setPaidError(
        reason instanceof Error
          ? reason.message
          : "Impossible de rechercher des images supplémentaires.",
      );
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
    let hasInternalImage = false;
    try {
      const response = await onSearchCatalogue(search);
      if (requestId !== catalogueSearchRequestId.current) return;
      setCatalogueSuggestions(response.data);
      const privateImages = response.privateImages ?? [];
      setPrivateImageSuggestions(privateImages);
      if (privateImages[0]) {
        void loadPrivateImagePreview(privateImages[0].id, requestId);
      }
      hasInternalImage = response.data.some(
        (suggestion) => suggestion.images.length > 0,
      );
    } catch (reason) {
      if (requestId !== catalogueSearchRequestId.current) return;
      setCatalogueSuggestions([]);
      setPrivateImageSuggestions([]);
      clearPrivateImagePreview();
      setCatalogueError(
        reason instanceof Error
          ? reason.message
          : "Impossible de rechercher dans le catalogue.",
      );
    } finally {
      if (requestId === catalogueSearchRequestId.current) {
        setCatalogueSearching(false);
      }
    }
    if (requestId !== catalogueSearchRequestId.current) return;
    if (!hasInternalImage) {
      await searchExternalCatalogue(search);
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
    } catch (reason) {
      if (requestId !== catalogueSearchRequestId.current) return;
      setPrivateImagePreview(null);
      setPrivateImagePreviewError(
        reason instanceof Error
          ? reason.message
          : "Impossible d’afficher l’image privée de la boutique.",
      );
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
      const result = await onUploadFrameImage(frameImageFile, {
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
        reason instanceof Error
          ? reason.message
          : "Impossible d’importer cette image. Réessayez.",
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

  async function closeNewStockModal() {
    if (frameImageUploading) return;
    try {
      await discardUploadedFrameImage();
      clearFrameImageFilePreview();
      setFrameImageFile(null);
      setSelectedFrameImage(null);
      setNewStockOpen(false);
      setCatalogueStep(false);
    } catch (reason) {
      setFrameImageUploadError(
        reason instanceof Error
          ? reason.message
          : "Impossible d’annuler l’import. Réessayez.",
      );
    }
  }

  async function createStock(
    selection: typeof catalogueSelection,
    frameImageUploadId: string | null = null,
  ) {
    if (stockSubmitLock.current) return;
    stockSubmitLock.current = true;
    setSubmitting(true);
    setStockSubmitError("");
    try {
      if (!isPurchasePriceValid) {
        throw new Error('Le coût d’achat doit être un montant TND valide à trois décimales maximum.');
      }
      if (
        uploadedFrameImage &&
        uploadedFrameImage.id !== frameImageUploadId
      ) {
        await discardUploadedFrameImage();
      }
      creationRequestId.current ??= crypto.randomUUID();
      await onCreateStock({
        emplacement_id: selectedLocationId,
        type_article: articleType,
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
              age_monture: frameAge,
              public_cible: frameSex,
              taille_monture: frameSize.trim(),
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
      setNewStockOpen(false);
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
      setPaidSelection(null);
      setPaidSuggestions([]);
      setPaidSearchStarted(false);
      setExternalPersistenceWarning(false);
      setSellingPrice("");
      setPurchasePrice("");
      creationRequestId.current = null;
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

  return (
    <div className="opt-inventory-page">
      {/* KPI Stats Bar */}
      <div className="opt-kpi-grid">
        <div className="opt-kpi-card emerald-accent">
          <div className="opt-kpi-top">
            <span className="opt-kpi-label">Total en stock physique</span>
            <div className="opt-kpi-icon-bubble emerald">
              <IconInventory height={18} width={18} />
            </div>
          </div>
          <div className="opt-kpi-value">{totalOnHand} <span className="opt-kpi-unit">unités</span></div>
          <div className="opt-kpi-footer">
            <span className="opt-kpi-pill success">{rawItems.length} références gérées</span>
          </div>
        </div>

        <div className="opt-kpi-card blue-accent">
          <div className="opt-kpi-top">
            <span className="opt-kpi-label">Quantités réservées</span>
            <div className="opt-kpi-icon-bubble blue">
              <IconClock height={18} width={18} />
            </div>
          </div>
          <div className="opt-kpi-value">{totalReserved} <span className="opt-kpi-unit">unités</span></div>
          <div className="opt-kpi-footer">
            <span className="opt-kpi-pill neutral">En attente de retrait client</span>
          </div>
        </div>

        <div className="opt-kpi-card amber-accent">
          <div className="opt-kpi-top">
            <span className="opt-kpi-label">Alertes stock bas</span>
            <div className="opt-kpi-icon-bubble amber">
              <IconAlertCircle height={18} width={18} />
            </div>
          </div>
          <div className="opt-kpi-value">{lowStockItems.length}</div>
          <div className="opt-kpi-footer">
            <span className="opt-kpi-pill warning">Inférieur ou égal au seuil</span>
          </div>
        </div>

        <div className="opt-kpi-card rose-accent">
          <div className="opt-kpi-top">
            <span className="opt-kpi-label">Ruptures de stock</span>
            <div className="opt-kpi-icon-bubble rose">
              <IconX height={18} width={18} />
            </div>
          </div>
          <div className="opt-kpi-value">{outOfStockItems.length}</div>
          <div className="opt-kpi-footer">
            <span className="opt-kpi-pill danger">0 unité disponible</span>
          </div>
        </div>
      </div>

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
              onClick={() => {
                if (locations.length > 0 && !selectedLocationId) {
                  setSelectedLocationId(String(locations[0].id));
                }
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
          <div className="opt-filter-bar">
            <div className="opt-search-input-wrap">
              <IconSearch className="opt-search-icon" height={16} width={16} />
              <input
                className="opt-search-input"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Filtrer par monture, marque, SKU..."
              />
            </div>
            <div className="opt-status-tabs">
              <button
                className={`opt-tab-pill ${activeTab === "all" ? "active" : ""}`}
                onClick={() => setActiveTab("all")}
                type="button"
                aria-pressed={activeTab === "all"}
              >
                Tous ({rawItems.length})
              </button>
              <button
                className={`opt-tab-pill ${activeTab === "low" ? "active" : ""}`}
                onClick={() => setActiveTab("low")}
                type="button"
                aria-pressed={activeTab === "low"}
              >
                Stock bas ({lowStockItems.length})
              </button>
              <button
                className={`opt-tab-pill ${activeTab === "out" ? "active" : ""}`}
                onClick={() => setActiveTab("out")}
                type="button"
                aria-pressed={activeTab === "out"}
              >
                Ruptures ({outOfStockItems.length})
              </button>
            </div>
          </div>

          {filteredItems.length > 0 ? (
            <div className="opt-table-wrap">
              <table className="opt-table opt-inventory-table">
                <thead>
                  <tr>
                    <th>Article / Monture</th>
                    <th>Emplacement</th>
                    <th>Prix de vente</th>
                    <th>Disponible / Réservé</th>
                    <th>Seuil réappro.</th>
                    <th>État</th>
                    {!readOnly && <th style={{ textAlign: "right" }}>Actions directes</th>}
                  </tr>
                </thead>
                <tbody>
                  {filteredItems.map((item) => {
                    const listingVar = (
                      item.variante_annonce ?? item.store_listing_variant
                    ) as Record<string, unknown> | undefined;
                    const loc = item.location as Record<string, unknown> | undefined;

                    const title = inventoryItemTitle(item);
                    const sku = String(
                      item.marque_reference || listingVar?.reference_magasin || "—",
                    );
                    const physicalQty = Number(item.quantite_disponible ?? 0);
                    const reserved = Number(item.quantite_reservee ?? 0);
                    const qty = Number(
                      item.disponible_reel ?? physicalQty - reserved,
                    );
                    const threshold = Number(item.seuil_reapprovisionnement ?? 0);
                    const hasCatalogueImage = Boolean(item.catalogueImageId);
                    const hasUploadedImage = Boolean(item.frameImageUploadId);

                    const isOut = qty <= 0;
                    const isLow = !isOut && qty <= threshold;

                    return (
                      <tr key={item.id as string}>
                        <td data-label="Article / Monture">
                          <div className="opt-table-cell-title">
                            <strong>{title}</strong>
                            <span className="opt-table-cell-sub">{sku}</span>
                            {item.type_article === "MONTURE" && (
                              <span className="opt-table-cell-sub">
                                {hasCatalogueImage
                                  ? "Image vérifiée du catalogue"
                                  : hasUploadedImage
                                    ? "Image de boutique associée"
                                    : "Aucune image"}
                              </span>
                            )}
                          </div>
                        </td>
                        <td data-label="Emplacement">
                          <span className="opt-location-chip">{String(loc?.nom || "Boutique")}</span>
                        </td>
                        <td data-label="Prix de vente">
                          <div className="opt-row-action-group">
                            <strong>
                              {typeof item.prix_vente === "string" ||
                              typeof item.prix_vente === "number"
                                ? formatCurrency(item.prix_vente, "TND")
                                : "Non défini"}
                            </strong>
                            {!readOnly && (
                              <button
                                className="button secondary small"
                                onClick={() =>
                                  setPriceModal({
                                    stockId: String(item.id),
                                    title,
                                    price:
                                      item.prix_vente === null ||
                                      item.prix_vente === undefined
                                        ? ""
                                        : String(item.prix_vente),
                                  })
                                }
                                type="button"
                              >
                                {item.prix_vente === null ||
                                item.prix_vente === undefined
                                  ? "Définir"
                                  : "Modifier"}
                              </button>
                            )}
                          </div>
                        </td>
                        <td data-label="Disponible">
                          <span className={`opt-qty-badge ${isOut ? "out" : isLow ? "low" : "ok"}`}>
                            {qty} / {reserved}
                          </span>
                          <small className="opt-reserved-val">
                            {physicalQty} en main
                          </small>
                        </td>
                        <td data-label="Seuil réappro.">
                          {readOnly ? threshold : (
                            <button
                              className="opt-threshold-btn"
                              onClick={() => setEditThresholdModal({
                                stockId: String(item.id),
                                productTitle: title,
                                threshold,
                              })}
                              type="button"
                              title="Modifier le seuil d'alerte"
                            >
                              {threshold} ✎
                            </button>
                          )}
                        </td>
                        <td data-label="État">
                          {isOut ? (
                            <span className="opt-status-pill badge-rose">Rupture</span>
                          ) : isLow ? (
                            <span className="opt-status-pill badge-amber">Stock bas</span>
                          ) : (
                            <span className="opt-status-pill badge-emerald">OK</span>
                          )}
                        </td>
                        {!readOnly && (
                          <td data-label="Actions" style={{ textAlign: "right" }}>
                            <div className="opt-row-action-group">
                              {item.type_article === "MONTURE" && (
                                <button
                                  className="button secondary small"
                                  type="button"
                                  onClick={() =>
                                    openStockImageEditor(item, title)
                                  }
                                >
                                  Image
                                </button>
                              )}
                              <button
                                className="button secondary small"
                                onClick={() => {
                                  setMovType("RECEPTION");
                                  setMovQty(1);
                                  setMovRef("");
                                  setMovNote("");
                                  setMovementCost("");
                                  setMovementError("");
                                  setTransferLocationId("");
                                  setMovementModal({
                                    stockId: String(item.id),
                                    productTitle: title,
                                    currentQty: physicalQty,
                                    currentAvailable: qty,
                                    currentReserved: reserved,
                                    locationId: String(item.emplacement_id ?? loc?.id ?? ""),
                                  });
                                }}
                                type="button"
                              >
                                Réceptionner
                              </button>
                              <button
                                className="button secondary small"
                                type="button"
                                onClick={() => {
                                  setMovType("TRANSFERT");
                                  setMovQty(1);
                                  setMovRef("");
                                  setMovNote("");
                                  setMovementCost("");
                                  setMovementError("");
                                  setTransferLocationId("");
                                  setMovementModal({
                                    stockId: String(item.id),
                                    productTitle: title,
                                    currentQty: physicalQty,
                                    currentAvailable: qty,
                                    currentReserved: reserved,
                                    locationId: String(item.emplacement_id ?? loc?.id ?? ""),
                                  });
                                }}
                              >
                                Transférer
                              </button>
                              <button
                                className="button secondary small"
                                onClick={() =>
                                  openHistory(String(item.id), title, item)
                                }
                                type="button"
                              >
                                Fiche produit
                              </button>
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="opt-empty-state">
              <IconInventory height={36} width={36} />
              <h4>Aucun article en inventaire</h4>
              <p>Ajoutez votre premier produit pour commencer à suivre les stocks et les prix.</p>
            </div>
          )}
        </div>
      </div>

      {/* Modal: Record Stock Movement */}
      {movementModal && (
        <div className="opt-modal-overlay" onClick={() => setMovementModal(null)} role="dialog" aria-modal="true">
          <div className="opt-modal-card" onClick={(e) => e.stopPropagation()}>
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
                    setMovementModal(null);
                  } catch (reason) {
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
                  {historyModal.available} / {historyModal.reserved} unités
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
        >
          <div
            className={`opt-modal-card inventory-stock-modal${catalogueStep ? " large inventory-catalogue-modal" : ""}`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="opt-modal-header">
              <div className="opt-modal-title-wrap">
                <div className="opt-icon-bubble">
                  <IconPlus height={18} width={18} />
                </div>
                <div>
                  <h3>{catalogueStep ? "Choisir une image catalogue" : "Ajouter un article au stock"}</h3>
                  <p className="opt-modal-sub">
                    {catalogueStep
                      ? "Sélectionnez une image vérifiée pour cette monture, ou continuez sans image."
                      : "Choisissez le produit, son emplacement et sa quantité."}
                  </p>
                </div>
              </div>
              <button
                className="opt-modal-close"
                onClick={() => void closeNewStockModal()}
                type="button"
                disabled={frameImageUploading || submitting}
              >
                <IconX height={18} width={18} />
              </button>
            </div>

            <div className="opt-modal-body" data-lenis-prevent>
              {catalogueStep ? (
                <div className="catalogue-selection-step">
                  <div className="catalogue-search-fields">
                    <label className="field">
                      <span>Marque</span>
                      <input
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
                      {catalogueSearching ? "Recherche…" : "Modifier la recherche"}
                    </button>
                  </div>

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
                      Image externe sélectionnée. Elle ne sera pas enregistrée avec le stock.
                    </p>
                  )}
                  {paidSelection && (
                    <p className="catalogue-external-selection-confirmation" role="status">
                      Résultat SerpApi sélectionné. Il n’est ni vérifié ni enregistré avec le stock.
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
                                onClick={() =>
                                  void searchExternalCatalogue(catalogueSearch)
                                }
                              >
                                Rechercher d’autres images gratuites
                              </button>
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
                              La recherche externe est lancée automatiquement.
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

                      <section className="catalogue-upload-option">
                        <div className="catalogue-upload-heading">
                          <strong>Téléverser ma propre image</strong>
                          <span>
                            L’image sera stockée dans les fichiers de votre
                            boutique et liée au stock créé.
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
                            <option value="PRIVATE">Privée · cette boutique uniquement</option>
                            <option value="PUBLIC">
                              Publique · soumettre à validation du catalogue partagé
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
                          aria-label="Choisir une image de monture"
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
                            {uploadedFrameImage ? "Remplacer l’image" : "Choisir une image"}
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
                            {frameImageUploading
                              ? "Téléversement…"
                              : uploadedFrameImage
                                ? "Téléverser le remplacement et sélectionner"
                                : "Téléverser et sélectionner l’image"}
                          </button>
                        </div>
                        {frameImageFilePreview && (
                          <div className="catalogue-upload-preview">
                            <Image
                              src={frameImageFilePreview}
                              alt="Aperçu de l’image de monture sélectionnée"
                              width={160}
                              height={120}
                              unoptimized
                            />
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
                        )}
                        {frameImageUploadError && (
                          <p className="catalogue-external-error" role="alert">
                            {frameImageUploadError}
                          </p>
                        )}
                        <p className="catalogue-provider-notice">
                          Les contributions publiques ne sont pas recherchables
                          par les autres boutiques et ne sont pas vérifiées par
                          un administrateur avant approbation. Le téléversement
                          n’accorde aucune licence commerciale élargie.
                        </p>
                      </section>
                    </>
                  )}
                </div>
              ) : (
                <>
              <div className="field">
                <span>Type d’article</span>
                <select
                  value={articleType}
                  onChange={(event) => setArticleType(event.target.value)}
                >
                  <option value="VERRE_VUE">Verres de vue</option>
                  <option value="VERRE_SOLEIL">Verres solaires</option>
                  <option value="LENTILLE">Lentilles de contact</option>
                  <option value="MONTURE">Monture</option>
                </select>
              </div>

              {articleType === "LENTILLE" && (
                <div className="field">
                  <span>Marque ou référence de lentille</span>
                  <input
                    value={frameBrandReference}
                    onChange={(event) => setFrameBrandReference(event.target.value)}
                    maxLength={160}
                    required
                    placeholder="Marque ou référence"
                  />
                </div>
              )}

              {articleType === "VERRE_VUE" || articleType === "VERRE_SOLEIL" ? (
                <>
                  <div className="field">
                    <span>Type de verres</span>
                    <select
                      value={lensDesign}
                      onChange={(event) => setLensDesign(event.target.value)}
                    >
                      <option value="SIMPLE">Simple</option>
                      <option value="PROGRESSIF">Progressif</option>
                    </select>
                  </div>
                  <div className="field">
                    <span>Traitement des verres</span>
                    <select
                      value={lensTreatment}
                      onChange={(event) => setLensTreatment(event.target.value)}
                    >
                      <option value="BLEU">Filtre lumière bleue</option>
                      <option value="PHOTO">Photochromique</option>
                      <option value="PHOTO_HYBRIDE">Photochromique hybride</option>
                    </select>
                  </div>
                  <div className="field">
                    <span>Puissance œil droit (dioptries)</span>
                    <input
                      type="number"
                      step="0.25"
                      value={rightPower}
                      onChange={(event) => setRightPower(event.target.value)}
                      placeholder="Ex. : -2,00"
                    />
                  </div>
                  <div className="field">
                    <span>Puissance œil gauche (dioptries)</span>
                    <input
                      type="number"
                      step="0.25"
                      value={leftPower}
                      onChange={(event) => setLeftPower(event.target.value)}
                      placeholder="Ex. : -1,50"
                    />
                    <small>Indiquez les valeurs comme sur l’ordonnance, avec le signe + ou −.</small>
                  </div>
                </>
              ) : articleType === "MONTURE" ? (
                <>
                  <div className="field">
                    <span>Marque ou référence de la monture</span>
                    <div className="inventory-reference-input">
                      <input
                        value={frameBrandReference}
                        onChange={(event) => setFrameBrandReference(event.target.value)}
                        maxLength={160}
                        placeholder="Ex. : RB5154 2000 49-21 140"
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
                            setFrameBrandReference(reference);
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
                        {scanningReference ? "Lecture…" : "Prendre une photo"}
                      </button>
                    </div>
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
                  <div className="field">
                    <span>Âge</span>
                    <select
                      value={frameAge}
                      onChange={(event) => setFrameAge(event.target.value)}
                    >
                      <option value="ADULTE">Adulte</option>
                      <option value="ENFANT">Enfant</option>
                    </select>
                  </div>
                  <div className="field">
                    <span>Sexe</span>
                    <select
                      value={frameSex}
                      onChange={(event) => setFrameSex(event.target.value)}
                    >
                      <option value="MIXTE">Mixte</option>
                      <option value="FEMME">Femme</option>
                      <option value="HOMME">Homme</option>
                    </select>
                  </div>
                  <div className="field">
                    <span>Taille de la monture</span>
                    <input
                      value={frameSize}
                      onChange={(event) => setFrameSize(event.target.value)}
                      maxLength={60}
                      placeholder="Ex. : M ou 52-18"
                    />
                  </div>
                </>
              ) : null}

              <div className="field">
                <span>Prix de vente unitaire (TND) *</span>
                <input
                  type="text"
                  inputMode="decimal"
                  value={sellingPrice}
                  onChange={(event) => setSellingPrice(event.target.value)}
                  required
                  aria-invalid={Boolean(sellingPrice) && !isSellingPriceValid}
                />
                <small>Prix d’une unité, dans la devise de la boutique.</small>
                {sellingPrice && !isSellingPriceValid && (
                  <small className="error-message" role="alert">
                    Saisissez un montant positif avec au plus trois décimales.
                  </small>
                )}
              </div>

              <div className="field">
                <span>Prix d’achat unitaire (TND)</span>
                <input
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

              <div className="field">
                <span>Emplacement de stockage</span>
                <div className="inventory-location-select">
                  <select
                    value={selectedLocationId}
                    onChange={(e) => setSelectedLocationId(e.target.value)}
                    required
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
                {selectedLocation && !newLocationOpen && !readOnly && (
                  <div className="inventory-location-actions">
                    <button
                      className="button secondary"
                      type="button"
                      onClick={() => {
                        setEditingLocation({
                          id: String(selectedLocation.id),
                          nom: String(selectedLocation.nom ?? ""),
                          type: locationTypeValue(selectedLocation),
                        });
                        setNewLocationName(String(selectedLocation.nom ?? ""));
                        setNewLocationType(locationTypeValue(selectedLocation));
                        setNewLocationOpen(true);
                        setLocationCrudError("");
                      }}
                    >
                      Modifier cet emplacement
                    </button>
                    <button
                      className="button secondary"
                      type="button"
                      disabled={submitting || frameImageUploading}
                      onClick={async () => {
                        setSubmitting(true);
                        setLocationCrudError("");
                        try {
                          const updated = await onUpdateLocation(
                            String(selectedLocation.id),
                            { est_actif: false },
                          );
                          saveLocationOverride({
                            ...selectedLocation,
                            ...(updated && typeof updated === "object"
                              ? (updated as Record<string, unknown>)
                              : {}),
                            est_actif: false,
                          });
                          setSelectedLocationId("");
                          setEditingLocation(null);
                        } catch (reason) {
                          setLocationCrudError(reason instanceof Error ? reason.message : "Impossible de désactiver cet emplacement.");
                        } finally {
                          setSubmitting(false);
                        }
                      }}
                    >
                      Désactiver
                    </button>
                  </div>
                )}
                {locationCrudError && !editingLocation && (
                  <p className="error-message" role="alert">{locationCrudError}</p>
                )}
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
                <span>Quantité de départ</span>
                <input
                  type="number"
                  min={0}
                  value={initialQty}
                  onChange={(e) => setInitialQty(Number(e.target.value))}
                />
              </div>

              <div className="field">
                <span>Seuil de réapprovisionnement (alerte)</span>
                <input
                  type="number"
                  min={0}
                  value={initialThreshold}
                  onChange={(e) => setInitialThreshold(Number(e.target.value))}
                />
              </div>
                </>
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
                    onClick={() => {
                      if (selectedExternalImage) {
                        setExternalPersistenceWarning(true);
                        return;
                      }
                      void createStock(null);
                    }}
                    type="button"
                    disabled={submitting || frameImageUploading}
                  >
                    {submitting ? "Création…" : "Continuer sans image"}
                  </button>
                  <button
                    className="button primary"
                    disabled={
                      submitting ||
                      frameImageUploading ||
                      (!catalogueSelection &&
                        !selectedExternalImage &&
                        !selectedFrameImage)
                    }
                    onClick={() => {
                      if (selectedFrameImage) {
                        void createStock(null, selectedFrameImage.id);
                        return;
                      }
                      if (selectedExternalImage) {
                        setExternalPersistenceWarning(true);
                        return;
                      }
                      if (catalogueSelection) void createStock(catalogueSelection);
                    }}
                    type="button"
                  >
                    {submitting
                      ? "Création…"
                      : selectedFrameImage
                        ? "Créer avec l’image sélectionnée"
                        : selectedExternalImage
                        ? "Créer sans image externe"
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
                      submitting ||
                      !isStockFormValid ||
                      !isSellingPriceValid ||
                      !selectedLocationId
                    }
                    onClick={() => {
                      if (articleType !== "MONTURE") {
                        void createStock(null);
                        return;
                      }
                      const initialSearch = {
                        reference: frameBrandReference.trim(),
                      };
                      setCatalogueSearch(initialSearch);
                      setCatalogueSuggestions([]);
                      setCatalogueSelection(null);
                      setCatalogueError("");
                      setStockSubmitError("");
                      setCatalogueStep(true);
                      void searchCatalogue(initialSearch);
                    }}
                    type="button"
                  >
                    {submitting ? "Création…" : "Créer le stock"}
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
            {stockSubmitError && (
              <p className="error-message catalogue-submit-error" role="alert">
                {stockSubmitError}
              </p>
            )}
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
    return `Monture — ${String(item.marque_reference ?? "Sans marque")}` +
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
