"use client";

import Image from "next/image";
import {
  Archive,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  Edit2,
  Eye,
  ImagePlus,
  LoaderCircle,
  PackagePlus,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  catalogueAdminService,
  type CatalogueImage,
  type CatalogueImageContribution,
  type CatalogueProduct,
  type CatalogueProductType,
  type CatalogueSummary,
  type CatalogueVariant,
} from "@/services/catalogue-admin.service";
import { ApiError } from "@/services/api";

type ProductDraft = {
  id?: string;
  brand: string;
  reference: string;
  model: string;
  productType: CatalogueProductType;
};

type VariantDraft = {
  productId: string;
  id?: string;
  colorCode: string;
  colorName: string;
  ean: string;
};

type ImageDraft = {
  productId: string;
  variants: CatalogueVariant[];
  id?: string;
  variantId: string;
  imageUrl: string;
  storageKey: string;
  imageSource: string;
  sourceUrl: string;
  licenseInformation: string;
  isPrimary: boolean;
};

const productTypes: Array<[CatalogueProductType, string]> = [
  ["MONTURE", "Monture"],
  ["VERRE", "Verre"],
  ["LENTILLE_CONTACT", "Lentille de contact"],
  ["ACCESSOIRE", "Accessoire"],
];

export function AdminSharedCatalogue() {
  const [summary, setSummary] = useState<CatalogueSummary | null>(null);
  const [products, setProducts] = useState<CatalogueProduct[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [page, setPage] = useState(1);
  const [searchText, setSearchText] = useState("");
  const [query, setQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [activeFilter, setActiveFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [detail, setDetail] = useState<CatalogueProduct | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [productDraft, setProductDraft] = useState<ProductDraft | null>(null);
  const [variantDraft, setVariantDraft] = useState<VariantDraft | null>(null);
  const [imageDraft, setImageDraft] = useState<ImageDraft | null>(null);
  const [imageContributions, setImageContributions] = useState<
    CatalogueImageContribution[]
  >([]);
  const [contributionPreviews, setContributionPreviews] = useState<
    Record<string, string>
  >({});
  const [contributionPreviewError, setContributionPreviewError] = useState("");
  const [reviewingContributionId, setReviewingContributionId] = useState<
    string | null
  >(null);
  const [contributionFilter, setContributionFilter] = useState<
    "PENDING" | "APPROVED" | "REJECTED" | "ALL"
  >("PENDING");

  const requestCatalogueData = useCallback(async () => {
      const active =
        activeFilter === "" ? undefined : activeFilter === "active";
      const [nextSummary, result, pendingImages] = await Promise.all([
        catalogueAdminService.summary(),
        catalogueAdminService.products({
          q: query || undefined,
          page,
          limit: 20,
          productType: (typeFilter || undefined) as
            | CatalogueProductType
            | undefined,
          isActive: active,
        }),
        catalogueAdminService.imageContributions(
          1,
          50,
          contributionFilter === "ALL" ? undefined : contributionFilter,
        ),
      ]);
      return { nextSummary, result, pendingImages };
  }, [activeFilter, contributionFilter, page, query, typeFilter]);

  const applyCatalogueData = useCallback(
    (
      nextSummary: CatalogueSummary,
      result: Awaited<ReturnType<typeof catalogueAdminService.products>>,
      pendingImages: Awaited<
        ReturnType<typeof catalogueAdminService.imageContributions>
      >,
    ) => {
      setSummary(nextSummary);
      setProducts(result.data);
      setTotal(result.meta.total);
      setTotalPages(Math.max(result.meta.totalPages, 1));
      setImageContributions(pendingImages.data);
      setContributionPreviewError("");
    },
    [],
  );

  useEffect(() => {
    let active = true;
    requestCatalogueData()
      .then(({ nextSummary, result, pendingImages }) => {
        if (active) applyCatalogueData(nextSummary, result, pendingImages);
      })
      .catch((reason: unknown) => {
        if (active) setError(errorMessage(reason));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [applyCatalogueData, requestCatalogueData]);

  useEffect(() => {
    let active = true;
    const previewUrls: string[] = [];
    Promise.all(
      imageContributions.map(async (contribution) => {
        try {
          const blob = await catalogueAdminService.imageContributionPreview(
            contribution.id,
          );
          const url = URL.createObjectURL(blob);
          previewUrls.push(url);
          return [contribution.id, url] as const;
        } catch (reason) {
          if (active) setContributionPreviewError(errorMessage(reason));
          return null;
        }
      }),
    ).then((entries) => {
      if (active) {
        setContributionPreviews(
          Object.fromEntries(entries.filter((entry) => entry !== null)),
        );
      }
    });
    return () => {
      active = false;
      previewUrls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [imageContributions]);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const { nextSummary, result, pendingImages } = await requestCatalogueData();
      applyCatalogueData(nextSummary, result, pendingImages);
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setLoading(false);
    }
  }, [applyCatalogueData, requestCatalogueData]);

  const loadDetail = async (id: string) => {
    setDetailLoading(true);
    setDetail(null);
    setError("");
    try {
      setDetail(await catalogueAdminService.product(id));
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setDetailLoading(false);
    }
  };

  const runMutation = async (
    action: () => Promise<unknown>,
    successMessage: string,
    detailProductId?: string,
  ): Promise<boolean> => {
    setSaving(true);
    setError("");
    setNotice("");
    try {
      await action();
      await refresh();
      if (detailProductId) await loadDetail(detailProductId);
      setNotice(successMessage);
      return true;
    } catch (reason) {
      setError(errorMessage(reason));
      return false;
    } finally {
      setSaving(false);
    }
  };

  const submitSearch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setLoading(true);
    setPage(1);
    setQuery(searchText.trim());
  };

  const saveProduct = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!productDraft) return;
    const draft = productDraft;
    const saved = await runMutation(
      async () => {
        if (draft.id) {
          await catalogueAdminService.updateProduct(draft.id, {
            brand: draft.brand.trim(),
            reference: draft.reference.trim(),
            model: draft.model.trim() || null,
            productType: draft.productType,
          });
        } else {
          await catalogueAdminService.createProduct({
            brand: draft.brand.trim(),
            reference: draft.reference.trim(),
            model: draft.model.trim() || undefined,
            productType: draft.productType,
          });
        }
      },
      draft.id ? "Produit mis à jour." : "Produit créé.",
      draft.id,
    );
    if (saved) setProductDraft(null);
  };

  const saveVariant = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!variantDraft) return;
    const draft = variantDraft;
    const payload = {
      colorCode: draft.colorCode.trim() || null,
      colorName: draft.colorName.trim() || null,
      ean: draft.ean.trim() || null,
    };
    const saved = await runMutation(
      () =>
        draft.id
          ? catalogueAdminService.updateVariant(
              draft.productId,
              draft.id,
              payload,
            )
          : catalogueAdminService.createVariant(draft.productId, payload),
      draft.id ? "Variante mise à jour." : "Variante ajoutée.",
      draft.productId,
    );
    if (saved) setVariantDraft(null);
  };

  const saveImage = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!imageDraft) return;
    const draft = imageDraft;
    const payload = {
      imageUrl: draft.imageUrl.trim(),
      storageKey: draft.storageKey.trim() || null,
      imageSource: draft.imageSource.trim(),
      sourceUrl: draft.sourceUrl.trim() || null,
      licenseInformation: draft.licenseInformation.trim() || null,
      variantId: draft.variantId || null,
      isPrimary: draft.isPrimary,
    };
    const saved = await runMutation(
      () =>
        draft.id
          ? catalogueAdminService.updateImage(draft.id, payload)
          : catalogueAdminService.createImage(draft.productId, payload),
      draft.id ? "Informations de l’image mises à jour." : "Image ajoutée ; une vérification reste requise.",
      draft.productId,
    );
    if (saved) setImageDraft(null);
  };

  const toggleProduct = async (product: CatalogueProduct) => {
    const action = product.isActive ? "désactiver" : "activer";
    if (!window.confirm(`Voulez-vous vraiment ${action} ${product.brand} ${product.reference} ?`)) {
      return;
    }
    await runMutation(
      () =>
        catalogueAdminService.updateProduct(product.id, {
          isActive: !product.isActive,
        }),
      `Produit ${product.isActive ? "désactivé" : "activé"}.`,
    );
  };

  const archiveVariant = async (variant: CatalogueVariant) => {
    if (
      !window.confirm(
        "Archiver cette variante ? Ses associations historiques aux images et aux stocks seront conservées.",
      )
    ) {
      return;
    }
    await runMutation(
      () =>
        catalogueAdminService.archiveVariant(
          variant.catalogueProductId,
          variant.id,
        ),
      "Variante archivée.",
      variant.catalogueProductId,
    );
  };

  const toggleImageVerification = async (image: CatalogueImage) => {
    await runMutation(
      () =>
        catalogueAdminService.updateImage(image.id, {
          isVerified: !image.isVerified,
        }),
      image.isVerified ? "Vérification de l’image retirée." : "Image vérifiée.",
      image.catalogueProductId,
    );
  };

  const reviewImageContribution = async (
    contributionId: string,
    decision: "verify" | "reject",
  ) => {
    let rejectionReason = "";
    if (decision === "reject") {
      const enteredReason = window.prompt(
        "Indiquez le motif du rejet de cette contribution :",
      );
      if (enteredReason === null) return;
      rejectionReason = enteredReason.trim();
      if (rejectionReason.length < 3 || rejectionReason.length > 500) {
        setError("Saisissez un motif de rejet entre 3 et 500 caractères.");
        return;
      }
    }
    setReviewingContributionId(contributionId);
    setError("");
    setNotice("");
    try {
      if (decision === "verify") {
        await catalogueAdminService.verifyImageContribution(contributionId);
      } else {
        await catalogueAdminService.rejectImageContribution(
          contributionId,
          rejectionReason,
        );
      }
      await refresh();
      setNotice(
        decision === "verify"
          ? "Image vérifiée et ajoutée à la recherche du catalogue partagé."
          : "Contribution publique d’image rejetée.",
      );
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setReviewingContributionId(null);
    }
  };

  const deleteImage = async (image: CatalogueImage) => {
    if (!window.confirm("Supprimer cette image du catalogue ? Cette action est irréversible.")) {
      return;
    }
    await runMutation(
      () => catalogueAdminService.deleteImage(image.id),
      "Image supprimée.",
      image.catalogueProductId,
    );
  };

  const openProductDraft = (product?: CatalogueProduct) => {
    setDetail(null);
    setProductDraft({
      id: product?.id,
      brand: product?.brand ?? "",
      reference: product?.reference ?? "",
      model: product?.model ?? "",
      productType: product?.productType ?? "MONTURE",
    });
  };

  const openVariantDraft = (
    productId: string,
    variant?: CatalogueVariant,
  ) => {
    setDetail(null);
    setVariantDraft({
      productId,
      id: variant?.id,
      colorCode: variant?.colorCode ?? "",
      colorName: variant?.colorName ?? "",
      ean: variant?.ean ?? "",
    });
  };

  const openImageDraft = (
    product: CatalogueProduct,
    image?: CatalogueImage,
  ) => {
    setDetail(null);
    setImageDraft({
      productId: product.id,
      variants: product.variants,
      id: image?.id,
      variantId: image?.variantId ?? "",
      imageUrl: image?.imageUrl ?? "",
      storageKey: image?.storageKey ?? "",
      imageSource: image?.imageSource ?? "",
      sourceUrl: image?.sourceUrl ?? "",
      licenseInformation: image?.licenseInformation ?? "",
      isPrimary: image?.isPrimary ?? false,
    });
  };

  const stats = [
    { label: "Produits du catalogue", value: summary?.totalProducts ?? 0, tone: "gold" },
    { label: "Variantes", value: summary?.totalVariants ?? 0, tone: "blue" },
    { label: "Images vérifiées", value: summary?.totalVerifiedImages ?? 0, tone: "green" },
    { label: "Sans image vérifiée", value: summary?.productsWithoutVerifiedImages ?? 0, tone: "orange" },
    { label: "Produits actifs", value: summary?.activeProducts ?? 0, tone: "violet" },
    { label: "Produits archivés", value: summary?.archivedProducts ?? 0, tone: "slate" },
  ];

  return (
    <div className="admin-content catalogue-admin-content">
      <section className="admin-welcome catalogue-welcome">
        <div>
          <span className="admin-eyebrow">CATALOGUE OPTIQUE PARTAGÉ</span>
          <h2>Un catalogue fiable pour toutes les boutiques.</h2>
          <p>Gérez les produits, les variantes de couleur, les métadonnées des images et leur vérification.</p>
        </div>
        <div className="admin-welcome-icon"><ShieldCheck size={27} /></div>
      </section>

      <div className="admin-stat-grid catalogue-stat-grid">
        {stats.map((stat) => (
          <div className="admin-stat-card" key={stat.label}>
            <span className={`admin-stat-icon tone-${stat.tone}`}>
              {stat.label === "Verified images" ? <CheckCircle2 size={18} /> : <PackagePlus size={18} />}
            </span>
            <span className="admin-stat-label">{stat.label}</span>
            <strong>{formatNumber(stat.value)}</strong>
          </div>
        ))}
      </div>

      {error && (
        <div className="admin-message is-error" role="alert">
          <span>{error}</span>
          <button type="button" onClick={() => void refresh()}>Réessayer</button>
        </div>
      )}
      {notice && <div className="admin-message is-success" role="status">{notice}</div>}

      <section className="admin-panel catalogue-contributions-panel">
        <div className="admin-panel-heading catalogue-panel-heading">
          <div>
            <h3>Contributions publiques d’images de montures</h3>
            <p>
                {imageContributions.length}{" "}
                {contributionFilter === "PENDING"
                  ? "en attente de validation"
                  : contributionFilter === "ALL"
                    ? "contributions"
                    : (contributionFilter === "APPROVED" ? "approuvées" : "rejetées")}
                {" "}· les images publiques rejoignent la recherche partagée uniquement après approbation.
            </p>
          </div>
          <div className="catalogue-contribution-filters" aria-label="Statut des contributions">
            {(["PENDING", "APPROVED", "REJECTED", "ALL"] as const).map((filter) => (
              <button
                className={`admin-button ${contributionFilter === filter ? "admin-button-primary" : "admin-button-secondary"}`}
                key={filter}
                type="button"
                onClick={() => setContributionFilter(filter)}
              >
                {filter === "ALL" ? "Tout" : filter === "PENDING" ? "En attente" : filter === "APPROVED" ? "Approuvé" : "Rejeté"}
              </button>
            ))}
          </div>
        </div>
        {contributionPreviewError && (
          <div className="admin-message is-error" role="alert">
            <span>{contributionPreviewError}</span>
            <button type="button" onClick={() => void refresh()}>Réessayer</button>
          </div>
        )}
        {imageContributions.length === 0 ? (
          <div className="catalogue-empty">
            <ImagePlus size={26} />
            <strong>Aucune image publique en attente de validation</strong>
            <span>Les images privées des boutiques ne figurent jamais ici.</span>
          </div>
        ) : (
          <div className="catalogue-image-grid">
            {imageContributions.map((contribution) => (
              <article className="catalogue-image-card" key={contribution.id}>
                <div className="catalogue-image-preview">
                  {contributionPreviews[contribution.id] ? (
                    <Image
                      src={contributionPreviews[contribution.id]}
                      alt={`${contribution.brand} ${contribution.reference}`}
                      width={320}
                      height={240}
                      unoptimized
                    />
                  ) : (
                    <LoaderCircle className="admin-spin" size={20} />
                  )}
                </div>
                <div className="catalogue-image-details">
                  <span className={`admin-status-badge status-${contribution.reviewStatus.toLowerCase()}`}>
                    {contribution.reviewStatus === "PENDING"
                      ? "En attente de validation par un administrateur"
                      : contribution.reviewStatus === "APPROVED"
                        ? "Approuvée et partagée"
                        : "Rejetée · privée pour la boutique source"}
                  </span>
                  <strong>{contribution.brand} · {contribution.reference}</strong>
                  <span>Modèle : {contribution.model || "Non renseigné"}</span>
                  <span>Couleur : {contribution.color || "Non renseignée"}</span>
                  <span>EAN : {contribution.ean || "Non renseigné"}</span>
                  <span>Boutique : {contribution.store.nom}</span>
                  <span>
                    Téléversée par {contribution.uploader.prenom}{" "}
                    {contribution.uploader.nom}
                  </span>
                  <span>
                    Source : téléversement opticien · licence : l’autorisation de partage
                    couvre uniquement Lunetty ; les droits d’usage plus larges sont inconnus.
                  </span>
                  <span>
                    Soumise le {new Date(contribution.createdAt).toLocaleString()}
                  </span>
                  <span>
                    Autorisation de partage :{" "}
                    {contribution.publicConsentAt ? "confirmée" : "manquante"}
                  </span>
                  {contribution.reviewedAt && (
                    <span>
                      Validée le {new Date(contribution.reviewedAt).toLocaleString()}
                      {contribution.reviewer
                        ? ` par ${contribution.reviewer.prenom} ${contribution.reviewer.nom}`
                        : ""}
                    </span>
                  )}
                  {contribution.rejectionReason && (
                    <span>Motif du rejet : {contribution.rejectionReason}</span>
                  )}
                </div>
                {contribution.reviewStatus === "PENDING" && (
                <div className="catalogue-image-actions">
                  <button
                    className="admin-button admin-button-primary"
                    type="button"
                    disabled={saving || reviewingContributionId !== null}
                    onClick={() =>
                      void reviewImageContribution(contribution.id, "verify")
                    }
                  >
                    {reviewingContributionId === contribution.id
                      ? <LoaderCircle className="admin-spin" size={14} />
                      : <CheckCircle2 size={14} />}
                    Vérifier et partager
                  </button>
                  <button
                    className="admin-button admin-button-secondary"
                    type="button"
                    disabled={saving || reviewingContributionId !== null}
                    onClick={() =>
                      void reviewImageContribution(contribution.id, "reject")
                    }
                  >
                    Rejeter
                  </button>
                </div>
                )}
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="admin-panel catalogue-products-panel">
        <div className="admin-panel-heading catalogue-panel-heading">
          <div>
            <h3>Produits du catalogue</h3>
            <p>{formatNumber(total)} résultats · page {page} sur {totalPages}</p>
          </div>
          <button className="admin-button admin-button-primary" type="button" onClick={() => openProductDraft()}>
            <Plus size={15} /> Créer un produit
          </button>
        </div>
        <div className="catalogue-toolbar">
          <form className="admin-search catalogue-search" onSubmit={submitSearch}>
            <Search size={16} aria-hidden="true" />
            <input
              aria-label="Rechercher dans le catalogue"
              placeholder="Rechercher une marque, un modèle ou une référence"
              value={searchText}
              onChange={(event) => setSearchText(event.target.value)}
            />
            <button type="submit">Rechercher</button>
          </form>
          <label>
            <span className="catalogue-sr-only">Type de produit</span>
            <select
              value={typeFilter}
              onChange={(event) => {
                setLoading(true);
                setTypeFilter(event.target.value);
                setPage(1);
              }}
            >
              <option value="">Tous les types de produits</option>
              {productTypes.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          <label>
            <span className="catalogue-sr-only">Statut du produit</span>
            <select
              value={activeFilter}
              onChange={(event) => {
                setLoading(true);
                setActiveFilter(event.target.value);
                setPage(1);
              }}
            >
              <option value="">Tous les statuts</option>
              <option value="active">Actifs</option>
              <option value="archived">Archivés</option>
            </select>
          </label>
        </div>
        {loading ? (
          <div className="catalogue-loading"><LoaderCircle className="admin-spin" size={20} /> Chargement du catalogue…</div>
        ) : products.length === 0 ? (
          <div className="catalogue-empty">
            <ImagePlus size={26} />
            <strong>Aucun produit trouvé</strong>
            <span>Modifiez les filtres ou créez le premier produit du catalogue.</span>
          </div>
        ) : (
          <div className="admin-table-wrap">
            <table className="admin-table catalogue-table">
              <thead>
                <tr>
                  <th>Produit</th>
                  <th>Type</th>
                  <th>Variantes</th>
                  <th>Images</th>
                  <th>Statut</th>
                  <th><span className="catalogue-sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {products.map((product) => {
                  const image = availableProductImage(product);
                  const hasVerifiedImage = Boolean(image);
                  return (
                    <tr key={product.id}>
                      <td>
                        <div className="catalogue-product-cell">
                          {image ? (
                            <Image src={image.imageUrl} alt={`${product.brand} ${product.model ?? ""}`} width={52} height={52} unoptimized />
                          ) : (
                            <span className="catalogue-image-placeholder"><ImagePlus size={17} /></span>
                          )}
                          <span>
                            <strong>{product.brand}</strong>
                            <small>{product.model || product.reference}</small>
                            <small>Réf. {product.reference}</small>
                          </span>
                        </div>
                      </td>
                      <td>{productTypeName(product.productType)}</td>
                      <td>{product.variants.length}</td>
                      <td><span className={`admin-status-badge ${hasVerifiedImage ? "status-active" : "status-pending_verification"}`}>{hasVerifiedImage ? "Image vérifiée" : "Sans image vérifiée"}</span></td>
                      <td><span className={`admin-status-badge ${product.isActive ? "status-active" : "status-deactivated"}`}>{product.isActive ? "Actif" : "Archivé"}</span></td>
                      <td>
                        <div className="catalogue-row-actions">
                          <button className="admin-icon-button" type="button" title="Voir les détails du produit" aria-label={`Voir ${product.brand} ${product.reference}`} onClick={() => void loadDetail(product.id)}><Eye size={15} /></button>
                          <button className="admin-icon-button" type="button" title="Modifier le produit" aria-label={`Modifier ${product.brand} ${product.reference}`} onClick={() => openProductDraft(product)}><Edit2 size={15} /></button>
                          <button className="admin-icon-button" type="button" title={product.isActive ? "Désactiver le produit" : "Activer le produit"} aria-label={product.isActive ? "Désactiver le produit" : "Activer le produit"} onClick={() => void toggleProduct(product)}><Archive size={15} /></button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <div className="catalogue-pagination">
          <span>Affichage {products.length ? (page - 1) * 20 + 1 : 0}–{Math.min(page * 20, total)} sur {formatNumber(total)}</span>
          <div>
            <button className="admin-icon-button" type="button" aria-label="Page précédente" disabled={page <= 1 || loading} onClick={() => { setLoading(true); setPage((current) => current - 1); }}><ChevronLeft size={16} /></button>
            <button className="admin-icon-button" type="button" aria-label="Page suivante" disabled={page >= totalPages || loading} onClick={() => { setLoading(true); setPage((current) => current + 1); }}><ChevronRight size={16} /></button>
          </div>
        </div>
      </section>

      {(detail || detailLoading) && (
        <div className="admin-modal-backdrop catalogue-backdrop" onMouseDown={(event) => {
          if (event.target === event.currentTarget) {
            setDetail(null);
            setDetailLoading(false);
          }
        }}>
          <section className="admin-plan-modal catalogue-detail-modal" role="dialog" aria-modal="true" aria-labelledby="catalogue-detail-title">
            {detailLoading || !detail ? (
              <div className="catalogue-loading"><LoaderCircle className="admin-spin" size={20} /> Chargement du produit…</div>
            ) : (
              <>
                <div className="admin-modal-heading">
                  <div><span className="admin-eyebrow">PRODUIT DU CATALOGUE</span><h2 id="catalogue-detail-title">{detail.brand} · {detail.reference}</h2></div>
                  <button className="admin-icon-button" type="button" aria-label="Fermer les détails du produit" onClick={() => setDetail(null)}><X size={16} /></button>
                </div>
                <div className="catalogue-detail-summary">
                  <span><small>Modèle</small><strong>{detail.model || "—"}</strong></span>
                  <span><small>Type</small><strong>{productTypeName(detail.productType)}</strong></span>
                  <span><small>Statut</small><strong>{detail.isActive ? "Actif" : "Archivé"}</strong></span>
                </div>
                <div className="catalogue-detail-actions">
                  <button className="admin-button admin-button-secondary" type="button" onClick={() => openProductDraft(detail)}><Edit2 size={14} /> Modifier le produit</button>
                  <button className="admin-button admin-button-secondary" type="button" onClick={() => openVariantDraft(detail.id)}><Plus size={14} /> Ajouter une variante</button>
                  <button className="admin-button admin-button-primary" type="button" onClick={() => openImageDraft(detail)}><ImagePlus size={14} /> Ajouter une image</button>
                </div>
                <section className="catalogue-detail-section">
                  <div className="catalogue-subheading"><div><h3>Variantes de couleur</h3><p>Les variantes archivées restent disponibles pour les associations historiques.</p></div></div>
                  {detail.variants.length === 0 ? (
                    <div className="catalogue-inline-empty">Aucune variante n’a été ajoutée.</div>
                  ) : (
                    <div className="admin-table-wrap">
                      <table className="admin-table catalogue-variant-table">
                        <thead><tr><th>Couleur</th><th>Code</th><th>EAN / code-barres</th><th>Images</th><th>Statut</th><th><span className="catalogue-sr-only">Actions</span></th></tr></thead>
                        <tbody>{detail.variants.map((variant) => (
                          <tr key={variant.id}>
                            <td><strong>{variant.colorName || "Couleur sans nom"}</strong></td>
                            <td>{variant.colorCode || "—"}</td>
                            <td>{variant.ean || "—"}</td>
                            <td>{variant.images.length}</td>
                            <td><span className={`admin-status-badge ${variant.deletedAt ? "status-deactivated" : variant.isActive ? "status-active" : "status-pending_verification"}`}>{variant.deletedAt ? "Archivée" : variant.isActive ? "Active" : "Inactive"}</span></td>
                            <td><div className="catalogue-row-actions">
                              <button className="admin-icon-button" type="button" title="Modifier la variante" aria-label="Modifier la variante" disabled={Boolean(variant.deletedAt)} onClick={() => openVariantDraft(detail.id, variant)}><Edit2 size={14} /></button>
                              {!variant.deletedAt && <button className="admin-icon-button" type="button" title="Archiver la variante" aria-label="Archiver la variante" onClick={() => void archiveVariant(variant)}><Archive size={14} /></button>}
                            </div></td>
                          </tr>
                        ))}</tbody>
                      </table>
                    </div>
                  )}
                </section>
                <section className="catalogue-detail-section">
                  <div className="catalogue-subheading"><div><h3>Images du produit</h3><p>Les images vérifiées peuvent apparaître dans les suggestions aux opticiens.</p></div></div>
                  {detail.images.length === 0 ? (
                    <div className="catalogue-inline-empty">Aucune image n’a été ajoutée.</div>
                  ) : (
                    <div className="catalogue-image-grid">
                      {detail.images.map((image) => (
                        <ImageCard
                          key={image.id}
                          image={image}
                          product={detail}
                          saving={saving}
                          onEdit={() => openImageDraft(detail, image)}
                          onVerify={() => void toggleImageVerification(image)}
                          onDelete={() => void deleteImage(image)}
                        />
                      ))}
                    </div>
                  )}
                </section>
              </>
            )}
          </section>
        </div>
      )}

      {productDraft && (
        <div className="admin-modal-backdrop catalogue-backdrop">
          <form className="admin-plan-modal" onSubmit={(event) => void saveProduct(event)}>
            <ModalHeading title={productDraft.id ? "Modifier le produit" : "Créer un produit"} onClose={() => setProductDraft(null)} />
            <div className="admin-form-grid">
              <label>Marque<input required maxLength={120} value={productDraft.brand} onChange={(event) => setProductDraft({ ...productDraft, brand: event.target.value })} /></label>
              <label>Référence<input required maxLength={160} value={productDraft.reference} onChange={(event) => setProductDraft({ ...productDraft, reference: event.target.value })} /></label>
              <label>Modèle<input maxLength={160} value={productDraft.model} onChange={(event) => setProductDraft({ ...productDraft, model: event.target.value })} /></label>
              <label>Type de produit<select value={productDraft.productType} onChange={(event) => setProductDraft({ ...productDraft, productType: event.target.value as CatalogueProductType })}>{productTypes.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
            </div>
            <ModalActions saving={saving} onCancel={() => setProductDraft(null)} submitLabel={productDraft.id ? "Enregistrer les modifications" : "Créer le produit"} />
          </form>
        </div>
      )}

      {variantDraft && (
        <div className="admin-modal-backdrop catalogue-backdrop">
          <form className="admin-plan-modal" onSubmit={(event) => void saveVariant(event)}>
            <ModalHeading title={variantDraft.id ? "Modifier la variante" : "Ajouter une variante de couleur"} onClose={() => setVariantDraft(null)} />
            <div className="admin-form-grid">
              <label>Nom de couleur<input maxLength={100} value={variantDraft.colorName} onChange={(event) => setVariantDraft({ ...variantDraft, colorName: event.target.value })} placeholder="Noir / mat" /></label>
              <label>Code couleur<input maxLength={60} value={variantDraft.colorCode} onChange={(event) => setVariantDraft({ ...variantDraft, colorCode: event.target.value })} /></label>
              <label className="admin-span-two">EAN / code-barres<input minLength={8} maxLength={14} value={variantDraft.ean} onChange={(event) => setVariantDraft({ ...variantDraft, ean: event.target.value })} /></label>
            </div>
            <ModalActions saving={saving} onCancel={() => setVariantDraft(null)} submitLabel={variantDraft.id ? "Enregistrer les modifications" : "Ajouter la variante"} />
          </form>
        </div>
      )}

      {imageDraft && (
        <div className="admin-modal-backdrop catalogue-backdrop">
          <form className="admin-plan-modal" onSubmit={(event) => void saveImage(event)}>
            <ModalHeading title={imageDraft.id ? "Modifier les métadonnées de l’image" : "Ajouter une image au catalogue"} onClose={() => setImageDraft(null)} />
            <div className="catalogue-form-note"><CircleAlert size={16} /> Les nouvelles images ne sont pas vérifiées et n’apparaîtront pas dans les suggestions aux opticiens avant validation.</div>
            <div className="admin-form-grid">
              <label className="admin-span-two">URL de l’image<input type="url" required maxLength={2048} value={imageDraft.imageUrl} onChange={(event) => setImageDraft({ ...imageDraft, imageUrl: event.target.value })} /></label>
              <label>Clé de stockage (facultatif)<input maxLength={1024} value={imageDraft.storageKey} onChange={(event) => setImageDraft({ ...imageDraft, storageKey: event.target.value })} /></label>
              <label>Source de l’image<input required maxLength={40} value={imageDraft.imageSource} onChange={(event) => setImageDraft({ ...imageDraft, imageSource: event.target.value })} placeholder="Sous licence / interne" /></label>
              <label className="admin-span-two">URL source<input type="url" maxLength={2048} value={imageDraft.sourceUrl} onChange={(event) => setImageDraft({ ...imageDraft, sourceUrl: event.target.value })} /></label>
              <label className="admin-span-two">Informations sur la licence<textarea rows={3} value={imageDraft.licenseInformation} onChange={(event) => setImageDraft({ ...imageDraft, licenseInformation: event.target.value })} /></label>
              <label className="admin-span-two">Image applicable à<select value={imageDraft.variantId} onChange={(event) => setImageDraft({ ...imageDraft, variantId: event.target.value })}><option value="">Produit entier</option>{imageDraft.variants.filter((variant) => !variant.deletedAt || variant.id === imageDraft.variantId).map((variant) => <option key={variant.id} value={variant.id}>{variant.colorName || variant.colorCode || "Variante"}{variant.ean ? ` · ${variant.ean}` : ""}{variant.deletedAt ? " · archivée" : ""}</option>)}</select></label>
            </div>
            <label className="admin-checkbox-row"><input type="checkbox" checked={imageDraft.isPrimary} onChange={(event) => setImageDraft({ ...imageDraft, isPrimary: event.target.checked })} /><span>Définir comme image principale de ce produit ou de cette variante</span></label>
            <ModalActions saving={saving} onCancel={() => setImageDraft(null)} submitLabel={imageDraft.id ? "Enregistrer les modifications" : "Ajouter l’image"} />
          </form>
        </div>
      )}
    </div>
  );
}

function ImageCard({
  image,
  product,
  saving,
  onEdit,
  onVerify,
  onDelete,
}: {
  image: CatalogueImage;
  product: CatalogueProduct;
  saving: boolean;
  onEdit: () => void;
  onVerify: () => void;
  onDelete: () => void;
}) {
  const variant = product.variants.find((candidate) => candidate.id === image.variantId);
  return (
    <article className="catalogue-image-card">
      <div className="catalogue-image-preview">
        <Image src={image.imageUrl} alt={`${product.brand} ${variant?.colorName ?? ""}`} width={250} height={150} unoptimized />
        <span className={`admin-status-badge ${image.isVerified ? "status-active" : "status-pending_verification"}`}>{image.isVerified ? "Vérifiée" : "Non vérifiée"}</span>
      </div>
      <div className="catalogue-image-copy">
        <strong>{image.variantId ? variant?.colorName || variant?.colorCode || "Image de variante" : "Image globale du produit"}</strong>
        <small>Source : {image.imageSource}</small>
        <small>Licence : {image.licenseInformation || "Non renseignée"}</small>
        <small>Ajoutée le : {new Date(image.createdAt).toLocaleString()}</small>
        {image.verifiedBy && (
          <small>
            Dernière vérification par : {image.verifiedBy.prenom} {image.verifiedBy.nom}
          </small>
        )}
        {image.sourceUrl && <a href={image.sourceUrl} target="_blank" rel="noreferrer">Voir la source</a>}
      </div>
      <div className="catalogue-image-actions">
        <button className="admin-button admin-button-secondary" type="button" disabled={saving} onClick={onEdit}><Edit2 size={13} /> Modifier</button>
        <button className="admin-button admin-button-secondary" type="button" disabled={saving} onClick={onVerify}>{image.isVerified ? "Retirer la vérification" : "Vérifier"}</button>
        <button className="admin-icon-button" type="button" disabled={saving} aria-label="Supprimer l’image" onClick={onDelete}><Trash2 size={14} /></button>
      </div>
    </article>
  );
}

function ModalHeading({ title, onClose }: { title: string; onClose: () => void }) {
  return (
    <div className="admin-modal-heading">
      <h2>{title}</h2>
      <button className="admin-icon-button" type="button" aria-label="Fermer la boîte de dialogue" onClick={onClose}><X size={16} /></button>
    </div>
  );
}

function ModalActions({
  saving,
  onCancel,
  submitLabel,
}: {
  saving: boolean;
  onCancel: () => void;
  submitLabel: string;
}) {
  return (
    <div className="admin-modal-actions">
      <button className="admin-button admin-button-secondary" type="button" disabled={saving} onClick={onCancel}>Annuler</button>
      <button className="admin-button admin-button-primary" type="submit" disabled={saving}>{saving && <LoaderCircle className="admin-spin" size={14} />}{submitLabel}</button>
    </div>
  );
}

function availableProductImage(product: CatalogueProduct) {
  const activeVariants = new Set(
    product.variants
      .filter((variant) => variant.isActive && !variant.deletedAt)
      .map((variant) => variant.id),
  );
  return product.images.find(
    (image) =>
      image.isVerified &&
      (!image.variantId || activeVariants.has(image.variantId)),
  );
}

function productTypeName(value: CatalogueProductType) {
  return productTypes.find(([type]) => type === value)?.[1] ?? value;
}

function formatNumber(value: number) {
  return new Intl.NumberFormat("fr-FR").format(value);
}

function errorMessage(reason: unknown) {
  return reason instanceof ApiError
    ? reason.message
    : "La requête du catalogue n’a pas pu être effectuée. Veuillez réessayer.";
}
