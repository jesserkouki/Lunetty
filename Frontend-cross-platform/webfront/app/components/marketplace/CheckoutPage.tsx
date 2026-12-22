"use client";

import Image from "next/image";
import Link from "next/link";
import { FileText, PencilLine, Upload } from "lucide-react";
import { useMemo, useRef, useState, type FormEvent } from "react";
import { useCart } from "@/contexts/CartContext";
import { getLensOptionPrices, type LensOptionPrice } from "@/lib/lens-options";
import type { Frame } from "@/app/lib/marketplace-types";
import { ordersService } from "@/services/orders.service";
import { chatService } from "@/services/chat.service";
import type { JsonRecord } from "@/services/api";
import { useAuth } from "@/lib/auth-context";
import { useMarketplaceData } from "./useMarketplaceData";

type EyeValues = {
  sphere: string;
  cylindre: string;
  axe: string;
  addition: string;
  ecart_pupillaire: string;
};

type ProductPrescription = {
  method: "upload" | "manual" | "";
  file?: File;
  rightEye: EyeValues;
  leftEye: EyeValues;
};

type ProductSelection = {
  addLenses: boolean;
  designId: string;
  treatmentIds: string[];
  prescription: ProductPrescription;
};

const EMPTY_EYE_VALUES: EyeValues = {
  sphere: "",
  cylindre: "",
  axe: "",
  addition: "",
  ecart_pupillaire: "",
};

function emptySelection(addLenses = false): ProductSelection {
  return {
    addLenses,
    designId: "",
    treatmentIds: [],
    prescription: {
      method: addLenses ? "upload" : "",
      rightEye: { ...EMPTY_EYE_VALUES },
      leftEye: { ...EMPTY_EYE_VALUES },
    },
  };
}

function formatPrice(price: number, currency = "TND") {
  return `${new Intl.NumberFormat("fr-TN", {
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
  }).format(price)} ${currency === "TND" ? "DT" : currency}`;
}

const fieldClassName =
  "mt-2 min-h-12 w-full rounded-xl border border-black/15 bg-white px-4 text-sm outline-none transition focus:border-[#8b6a36] focus:ring-2 focus:ring-[#8b6a36]/15";

function availableOptions(frame: Frame, stores: ReturnType<typeof useMarketplaceData>["stores"]) {
  const storeOptions = stores.find((store) => store.id === frame.storeId)?.lensOptions;
  return (storeOptions ?? getLensOptionPrices([])).filter(
    (option) => option.enabled,
  );
}

function isManualPrescriptionComplete(prescription: ProductPrescription) {
  return Boolean(
    prescription.rightEye.sphere.trim() &&
      prescription.leftEye.sphere.trim(),
  );
}

function PrescriptionFields({
  values,
  onChange,
}: {
  values: EyeValues;
  onChange: (field: keyof EyeValues, value: string) => void;
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {([
        ["sphere", "Correction (SPH) *"],
        ["cylindre", "Astigmatisme (CYL)"],
        ["axe", "Axe (°)"],
        ["addition", "Addition (ADD)"],
        ["ecart_pupillaire", "Écart pupillaire (mm)"],
      ] as const).map(([field, label]) => (
        <label key={field} className="text-sm font-medium">
          {label}
          <input
            type="number"
            step={field === "axe" ? "1" : "0.25"}
            min={field === "axe" ? "0" : undefined}
            max={field === "axe" ? "180" : undefined}
            required={field === "sphere"}
            value={values[field]}
            onChange={(event) => onChange(field, event.target.value)}
            className={fieldClassName}
          />
        </label>
      ))}
      <p className="text-xs leading-5 text-black/55 sm:col-span-2">
        Recopiez les valeurs de votre ordonnance. Seule la correction SPH est
        requise pour chaque œil ; laissez les autres champs vides s’ils ne
        figurent pas sur votre ordonnance.
      </p>
    </div>
  );
}

export default function CheckoutPage() {
  const { items, clearCart } = useCart();
  const { user } = useAuth();
  const { stores, loading: storesLoading, error: storesError, reload } =
    useMarketplaceData();
  const [submitted, setSubmitted] = useState(false);
  const [prescriptionError, setPrescriptionError] = useState("");
  const [creatingOrder, setCreatingOrder] = useState(false);
  const [checkoutError, setCheckoutError] = useState("");
  const [transferDetails, setTransferDetails] = useState<JsonRecord | null>(null);
  const [chatConversationId, setChatConversationId] = useState("");
  const [transferSubmitted, setTransferSubmitted] = useState(false);
  const [proofName, setProofName] = useState("");
  const [proofFile, setProofFile] = useState<File | null>(null);
  const checkoutFormRef = useRef<HTMLFormElement | null>(null);
  const [selections, setSelections] = useState<Record<string, ProductSelection>>(
    {},
  );

  const getSelection = (frame: Frame) =>
    selections[frame.id] ?? emptySelection(frame.includesLenses === true);

  const updateSelection = (
    frameId: string,
    update: (current: ProductSelection) => ProductSelection,
  ) => {
    setSelections((current) => ({
      ...current,
      [frameId]: update(
        current[frameId] ??
          emptySelection(
            items.find((item) => item.frame.id === frameId)?.frame
              .includesLenses === true,
          ),
      ),
    }));
    setSubmitted(false);
    setPrescriptionError("");
  };

  const lineTotals = useMemo(
    () =>
      items.map(({ frame, quantity }) => {
        const selection =
          selections[frame.id] ?? emptySelection(frame.includesLenses === true);
        const options = availableOptions(frame, stores);
        const selectedOptions = selection.addLenses
          ? options.filter(
              (option) =>
                option.id === selection.designId ||
                selection.treatmentIds.includes(option.id),
            )
          : [];
        const supplement = selectedOptions.reduce(
          (total, option) => total + option.supplement,
          0,
        );
        return {
          frame,
          quantity,
          selectedOptions,
          unitPrice: frame.price + supplement,
          total: (frame.price + supplement) * quantity,
        };
      }),
    [items, selections, stores],
  );
  const subtotal = lineTotals.reduce((total, item) => total + item.total, 0);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const incomplete = items.find(({ frame }) => {
      const selection = getSelection(frame);
      if (!selection.addLenses) return false;
      const prescription = selection.prescription;
      if (prescription.method === "upload") return !prescription.file;
      if (prescription.method === "manual") {
        return !isManualPrescriptionComplete(prescription);
      }
      return true;
    });
    if (incomplete) {
      setPrescriptionError(
        `Choisissez un mode d’ordonnance et renseignez-le pour « ${incomplete.frame.name} ».`,
      );
      setSubmitted(false);
      return;
    }
    setPrescriptionError("");
    setCheckoutError("");
    setCreatingOrder(true);
    try {
      const formElement = checkoutFormRef.current;
      if (!formElement) {
        throw new Error("Impossible de lire les informations du formulaire.");
      }
      const fieldValue = (name: string) => {
        const field = formElement.elements.namedItem(name);
        if (
          field instanceof HTMLInputElement ||
          field instanceof HTMLTextAreaElement
        ) {
          return field.value;
        }
        return "";
      };
      await ordersService.clearCart();
      for (const { frame, quantity } of items) {
        if (!frame.listingVariantId) {
          throw new Error(`L’article « ${frame.name} » ne peut pas être transmis au serveur.`);
        }
        await ordersService.addCartItem(
          frame.storefrontProduct
            ? { produit_vitrine_id: frame.listingVariantId, quantite: quantity }
            : { variante_annonce_id: frame.listingVariantId, quantite: quantity },
        );
      }
      const order = await ordersService.checkout({
        note_client: JSON.stringify({
          contact: {
              firstName: fieldValue("firstName"),
              lastName: fieldValue("lastName"),
              email: fieldValue("email"),
              phone: fieldValue("phone"),
          },
          delivery: {
              address: fieldValue("address"),
              city: fieldValue("city"),
              postalCode: fieldValue("postalCode"),
              instructions: fieldValue("deliveryInstructions"),
          },
        }),
      });
      const orderId = typeof order.id === "string" ? order.id : "";
      if (!orderId) throw new Error("La commande créée ne contient pas d’identifiant valide.");
      setTransferDetails(await ordersService.bankTransfer(orderId));
      const conversation = await chatService.forOrder(orderId);
      if (typeof conversation.id === "string") setChatConversationId(conversation.id);
      setSubmitted(true);
    } catch (cause: unknown) {
      setCheckoutError(cause instanceof Error ? cause.message : "Impossible de créer la commande.");
      setSubmitted(false);
    } finally {
      setCreatingOrder(false);
    }
  };

  const validatePrescriptionFile = (file?: File): file is File => {
    if (!file) return false;
    if (
      !["image/jpeg", "image/png", "application/pdf"].includes(file.type) ||
      file.size > 10 * 1024 * 1024
    ) {
      setPrescriptionError("Choisissez une ordonnance JPG, PNG ou PDF de 10 Mo maximum.");
      return false;
    }
    setPrescriptionError("");
    return true;
  };

  if (items.length === 0 && !transferDetails) {
    return (
      <section className="grid min-h-[65vh] place-items-center bg-[#f7f4ed] px-4 py-24 text-center text-[#241f19]">
        <div>
          <h1 className="font-serif text-4xl">Votre panier est vide</h1>
          <p className="mt-3 text-sm text-black/60">Ajoutez des produits avant de continuer.</p>
          <Link href="/panier" className="mt-6 inline-flex min-h-11 items-center rounded-full bg-[#241f19] px-5 text-sm font-semibold text-white">
            Retour au panier
          </Link>
        </div>
      </section>
    );
  }

  if (transferDetails) {
    const text = (value: unknown) => (typeof value === "string" ? value : "");
    const copy = async (value: string) => {
      await navigator.clipboard.writeText(value);
    };
    const orderNumber = text(transferDetails.orderNumber);
    const readProofFile = (file: File) =>
      new Promise<{ name: string; type: string; dataUrl: string }>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () =>
          resolve({
            name: file.name,
            type: file.type,
            dataUrl: typeof reader.result === "string" ? reader.result : "",
          });
        reader.onerror = () => reject(reader.error ?? new Error("Impossible de lire le justificatif."));
        reader.readAsDataURL(file);
      });

    const confirmTransfer = async () => {
      const key = user?.id
        ? `lunetty:reservations:${user.id}`
        : "lunetty:reservations";
      let proofDocument:
        | { name: string; type: string; dataUrl: string }
        | undefined;
      try {
        if (proofFile) proofDocument = await readProofFile(proofFile);
      } catch (cause) {
        setCheckoutError(cause instanceof Error ? cause.message : "Impossible de lire le justificatif.");
        return;
      }
      const reservation = {
        id: orderNumber || `reservation-${Date.now()}`,
        orderNumber,
        createdAt: new Date().toISOString(),
        status: "VIREMENT_EFFECTUE",
        proofDocument,
        items: items.map(({ frame, quantity }) => ({
          id: frame.id,
          name: frame.name,
          image: frame.image,
          price: frame.price,
          quantity,
        })),
      };
      try {
        const stored = window.localStorage.getItem(key);
        const parsed = stored ? JSON.parse(stored) : [];
        const reservations = Array.isArray(parsed) ? parsed : [];
        const next = [
          ...reservations.filter(
            (entry) =>
              !entry ||
              typeof entry !== "object" ||
              entry.id !== reservation.id,
          ),
          reservation,
        ];
        window.localStorage.setItem(key, JSON.stringify(next));
      } catch {
        window.localStorage.setItem(key, JSON.stringify([reservation]));
      }
      clearCart();
      setTransferSubmitted(true);
    };
    return (
      <section className="min-h-[65vh] bg-[#f7f4ed] px-4 pb-20 pt-32 text-[#241f19] sm:px-8 lg:px-12">
        <div className="mx-auto max-w-3xl">
          <header className="border-b border-black/10 pb-6">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#8b6a36]">Paiement par virement</p>
            <h1 className="mt-2 font-serif text-4xl sm:text-5xl">Finalisez votre commande par virement bancaire</h1>
            <p className="mt-4 text-sm leading-6 text-black/65">
              Merci pour votre commande ! Pour la confirmer, effectuez le virement de l’acompte sur le compte ci-dessous.
            </p>
            <p className="mt-3 text-lg font-semibold">Commande n° {orderNumber}</p>
          </header>

          <div className="mt-7 grid gap-5 rounded-2xl border border-black/10 bg-white p-5 sm:p-7">
            <h2 className="font-serif text-2xl">Récapitulatif du paiement</h2>
            <dl className="grid gap-3 text-sm">
              <div className="flex justify-between gap-4"><dt>Montant total de la commande</dt><dd className="font-semibold">{text(transferDetails.total)} DT</dd></div>
              <div className="flex justify-between gap-4 rounded-xl bg-[#8b6a36]/10 p-3"><dt className="font-semibold">Acompte à payer maintenant (30 %)</dt><dd className="font-bold">{text(transferDetails.deposit)} DT</dd></div>
              <div className="flex justify-between gap-4"><dt>Reste à payer (70 %)</dt><dd className="font-semibold">{text(transferDetails.remaining)} DT</dd></div>
            </dl>
            <p className="text-sm text-black/60">Le reste à payer est à régler avant l’expédition ou à la livraison selon les modalités de la boutique.</p>
          </div>

          <div className="mt-5 rounded-2xl border border-black/10 bg-white p-5 sm:p-7">
            <h2 className="font-serif text-2xl">Coordonnées bancaires</h2>
            <dl className="mt-5 space-y-4 text-sm">
              <div><dt className="text-black/55">Bénéficiaire</dt><dd className="mt-1 font-semibold">{text(transferDetails.beneficiary)}</dd></div>
              <div><dt className="text-black/55">Banque</dt><dd className="mt-1 font-semibold">{text(transferDetails.bankName)}</dd></div>
              {[
                ["RIB", text(transferDetails.rib)],
                ["IBAN", text(transferDetails.iban)],
                ["Motif du virement", orderNumber],
              ].map(([label, value]) => (
                <div key={label} className="flex items-center justify-between gap-3 rounded-xl bg-[#f7f4ed] p-3">
                  <div className="min-w-0"><dt className="text-xs text-black/55">{label}</dt><dd className="mt-1 break-all font-semibold">{value}</dd></div>
                  <button type="button" onClick={() => void copy(value)} className="shrink-0 rounded-full border border-black/15 px-3 py-2 text-xs font-semibold">Copier</button>
                </div>
              ))}
            </dl>
            <p className="mt-5 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm">
              <strong>Important :</strong> indiquez impérativement votre numéro de commande dans le motif du virement. Sans cela, nous ne pourrons pas identifier votre paiement.
            </p>
          </div>

          <div className="mt-5 rounded-2xl border border-[#8b6a36]/20 bg-[#8b6a36]/8 p-5 sm:p-7">
            <h2 className="font-serif text-2xl">Une question sur votre commande ?</h2>
            <p className="mt-2 text-sm leading-6 text-black/65">
              Notre vendeur vous répond directement ici, en lien avec votre commande n° {orderNumber}.
            </p>
            <button
              type="button"
              onClick={() => window.dispatchEvent(new CustomEvent("lunetty-open-chat", { detail: { conversationId: chatConversationId } }))}
              disabled={!chatConversationId}
              className="mt-4 inline-flex min-h-12 items-center justify-center rounded-full bg-[#241f19] px-5 text-sm font-semibold text-white disabled:opacity-50"
            >
              Discuter avec le vendeur
            </button>
          </div>

          <div className="mt-5 space-y-5 rounded-2xl border border-black/10 bg-white p-5 sm:p-7">
            <h2 className="font-serif text-2xl">Délai de paiement</h2>
            <p className="text-sm leading-6">Votre commande est réservée pendant <strong>48 heures</strong>. Si nous ne recevons pas l’acompte dans ce délai, elle sera automatiquement annulée.</p>
            <h2 className="font-serif text-2xl">Étapes suivantes</h2>
            <ol className="list-decimal space-y-2 pl-5 text-sm leading-6">
              <li>Effectuez le virement depuis votre banque (application, agence ou virement en ligne).</li>
              <li>Revenez sur cette page et cliquez sur « J’ai effectué le virement ».</li>
              <li>Joignez la preuve de virement (capture d’écran ou photo du reçu) pour accélérer la vérification.</li>
              <li>Dès réception de l’acompte, nous confirmons votre commande par e-mail et lançons sa préparation.</li>
            </ol>
            <label className="block text-sm font-semibold">
              Joindre ma preuve de virement (facultatif, JPG, PNG ou PDF)
              <input
                type="file"
                accept="image/jpeg,image/png,application/pdf"
                onChange={(event) => {
                  const file = event.currentTarget.files?.[0] ?? null;
                  setProofFile(file);
                  setProofName(file?.name ?? "");
                }}
                className="mt-2 block w-full text-sm file:mr-3 file:min-h-10 file:rounded-full file:border-0 file:bg-[#241f19] file:px-4 file:font-semibold file:text-white"
              />
            </label>
            {proofName && <p className="text-xs text-black/60">Fichier choisi : {proofName}</p>}
            <button type="button" onClick={() => void confirmTransfer()} className="inline-flex min-h-12 w-full items-center justify-center rounded-full bg-[#241f19] px-6 text-sm font-semibold text-white">
              J’ai effectué le virement
            </button>
            {transferSubmitted && (
              <p role="status" className="rounded-xl border border-green-300 bg-green-50 p-4 text-sm text-green-800">
                Merci ! Nous vérifions votre virement. Vous recevrez un e-mail de confirmation dès réception de l’acompte (délai habituel : 24 à 48 h ouvrables).
              </p>
            )}
          </div>

          <div className="mt-5 space-y-3 text-sm leading-6 text-black/65">
            <p><strong>Conditions :</strong> L’acompte est remboursable jusqu’à la mise en production de vos verres. Les verres correctifs étant fabriqués sur mesure, toute annulation après le début de la fabrication est impossible.</p>
            <p>
              Une question ? Discutez avec le vendeur
              {transferDetails.phone ? ` ou appelez-nous au ${text(transferDetails.phone)}` : ""}.
            </p>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section
      aria-labelledby="checkout-title"
      className="min-h-[65vh] bg-[#f7f4ed] px-4 pb-20 pt-32 text-[#241f19] sm:px-8 lg:px-12"
    >
      <div className="mx-auto max-w-5xl">
        <Link
          href="/panier"
          className="text-sm font-semibold text-[#8b6a36] underline underline-offset-4"
        >
          Retour au panier
        </Link>
        <header className="mt-5 border-b border-black/10 pb-6">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#8b6a36]">
            Votre commande
          </p>
          <h1 id="checkout-title" className="mt-2 font-serif text-5xl">
            Options et ordonnance
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-black/60">
            Les options de verres et l’ordonnance sont disponibles uniquement
            pour les produits avec verres inclus.
          </p>
        </header>

        {storesError && (
          <div role="alert" className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800">
            <span>Les tarifs des boutiques n’ont pas pu être chargés : {storesError}</span>
            <button type="button" onClick={() => void reload()} className="font-semibold underline underline-offset-4">
              Réessayer
            </button>
          </div>
        )}

        <form ref={checkoutFormRef} onSubmit={handleSubmit} className="mt-8 space-y-8">
          <section aria-labelledby="order-products-title">
            <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 id="order-products-title" className="font-serif text-3xl">Vos produits</h2>
                <p className="mt-1 text-sm text-black/60">Les options tarifées s’ajoutent au prix de la monture.</p>
              </div>
              {storesLoading && <p role="status" className="text-sm text-black/60">Chargement des tarifs…</p>}
            </div>

            <div className="space-y-5">
              {items.map(({ frame, quantity }) => {
                const selection = getSelection(frame);
                const options = availableOptions(frame, stores);
                const designs = options.filter((option) => option.category === "design");
                const treatments = options.filter((option) => option.category === "treatment");
                const prescription = selection.prescription;
                const selectedTotal = lineTotals.find((line) => line.frame.id === frame.id)?.total ?? frame.price * quantity;

                return (
                  <article key={frame.id} className="rounded-2xl border border-black/10 bg-white p-5 sm:p-7">
                    <div className="flex flex-col gap-5 sm:flex-row">
                      <div className="relative h-28 w-28 shrink-0 overflow-hidden rounded-xl bg-[#302c27]">
                        <Image
                          src={frame.image || "/images/frame-placeholder.svg"}
                          alt={frame.imageAlt}
                          fill
                          unoptimized
                          sizes="112px"
                          className="object-contain p-2"
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-black/50">{frame.brand}</p>
                        <h3 className="mt-1 font-serif text-2xl">{frame.name}</h3>
                        <p className="mt-1 text-sm text-black/60">{frame.storeName} · Quantité : {quantity}</p>
                        <p className="mt-1 text-sm font-medium text-[#725629]">
                          {frame.includesLenses
                            ? "Les verres sont inclus dans le prix."
                            : "Monture vendue seule."}
                        </p>
                        <p className="mt-3 text-sm">
                          Monture : {formatPrice(frame.price, frame.currency)} · Total article :{" "}
                          <strong>{formatPrice(selectedTotal, frame.currency)}</strong>
                        </p>
                      </div>
                    </div>

                    {selection.addLenses && (
                      <>
                        <div className="mt-6 grid gap-6 border-t border-black/10 pt-5 lg:grid-cols-2">
                      <fieldset>
                        <legend className="font-semibold">Conception du verre</legend>
                        <div className="mt-3 space-y-2">
                          <label className="flex min-h-11 items-center gap-3 rounded-xl border border-black/10 px-3 text-sm">
                            <input
                              type="radio"
                              name={`design-${frame.id}`}
                              checked={!selection.designId}
                              onChange={() =>
                                updateSelection(frame.id, (current) => ({
                                  ...current,
                                  designId: "",
                                }))
                              }
                              className="accent-[#8b6a36]"
                            />
                            Sans correction
                          </label>
                          {designs.map((option: LensOptionPrice) => (
                            <label key={option.id} className="flex min-h-11 items-center justify-between gap-3 rounded-xl border border-black/10 px-3 text-sm">
                              <span className="flex items-center gap-3">
                                <input
                                  type="radio"
                                  name={`design-${frame.id}`}
                                  checked={selection.designId === option.id}
                                  onChange={() =>
                                    updateSelection(frame.id, (current) => ({
                                      ...current,
                                      designId: option.id,
                                    }))
                                  }
                                  className="accent-[#8b6a36]"
                                />
                                {option.label}
                              </span>
                              <span className="shrink-0 text-black/60">
                                +{formatPrice(option.supplement, frame.currency)}
                              </span>
                            </label>
                          ))}
                        </div>
                      </fieldset>

                      <fieldset>
                        <legend className="font-semibold">Traitements</legend>
                        {treatments.length ? (
                          <div className="mt-3 space-y-2">
                            {treatments.map((option: LensOptionPrice) => (
                              <label key={option.id} className="flex min-h-11 items-center justify-between gap-3 rounded-xl border border-black/10 px-3 text-sm">
                                <span className="flex items-center gap-3">
                                  <input
                                    type="checkbox"
                                    checked={selection.treatmentIds.includes(option.id)}
                                    onChange={(event) =>
                                      updateSelection(frame.id, (current) => ({
                                        ...current,
                                        treatmentIds: event.target.checked
                                          ? [...current.treatmentIds, option.id]
                                          : current.treatmentIds.filter((id) => id !== option.id),
                                      }))
                                    }
                                    className="h-4 w-4 accent-[#8b6a36]"
                                  />
                                  {option.label}
                                </span>
                                <span className="shrink-0 text-black/60">
                                  +{formatPrice(option.supplement, frame.currency)}
                                </span>
                              </label>
                            ))}
                          </div>
                        ) : (
                          <p className="mt-3 text-sm text-black/60">Aucun traitement supplémentaire proposé par cette boutique.</p>
                        )}
                      </fieldset>
                    </div>

                        <fieldset className="mt-6 border-t border-black/10 pt-5">
                      <legend className="font-semibold">
                        Votre ordonnance <span className="text-red-700">*</span>
                      </legend>
                      <p className="mt-1 text-sm text-black/60">
                        Le plus simple : prenez une photo ou choisissez un PDF.
                      </p>

                      {prescription.method === "upload" && (
                        <div className="mt-4 rounded-2xl border border-dashed border-[#8b6a36]/40 bg-[#f7f4ed] p-5 sm:p-6">
                          {prescription.file ? (
                            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                              <div className="flex min-w-0 items-center gap-3">
                                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-white text-[#8b6a36]">
                                  <FileText aria-hidden="true" className="h-5 w-5" />
                                </span>
                                <span className="min-w-0">
                                  <span className="block text-xs font-semibold uppercase tracking-wide text-black/50">
                                    Ordonnance ajoutée
                                  </span>
                                  <span className="mt-1 block truncate text-sm font-medium">
                                    {prescription.file.name}
                                  </span>
                                </span>
                              </div>
                              <label className="inline-flex min-h-10 cursor-pointer items-center justify-center gap-2 rounded-full border border-black/15 bg-white px-4 text-sm font-semibold transition hover:border-[#8b6a36]">
                                <Upload aria-hidden="true" className="h-4 w-4" />
                                Changer le fichier
                                <input
                                  type="file"
                                  accept="image/jpeg,image/png,application/pdf"
                                  capture="environment"
                                  onChange={(event) => {
                                    const file = event.currentTarget.files?.[0];
                                    if (validatePrescriptionFile(file)) {
                                      updateSelection(frame.id, (current) => ({
                                        ...current,
                                        prescription: {
                                          ...current.prescription,
                                          method: "upload",
                                          file,
                                        },
                                      }));
                                    }
                                    event.currentTarget.value = "";
                                  }}
                                  className="sr-only"
                                />
                              </label>
                            </div>
                          ) : (
                            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                              <div className="flex items-center gap-3">
                                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-white text-[#8b6a36]">
                                  <FileText aria-hidden="true" className="h-5 w-5" />
                                </span>
                                <span>
                                  <span className="block text-sm font-semibold">
                                    Photo ou document de votre ordonnance
                                  </span>
                                  <span className="mt-1 block text-xs text-black/60">
                                    JPG, PNG ou PDF · 10 Mo maximum
                                  </span>
                                </span>
                              </div>
                              <label className="inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-full bg-[#241f19] px-5 text-sm font-semibold text-white transition hover:bg-[#8b6a36]">
                                <Upload aria-hidden="true" className="h-4 w-4" />
                                Ajouter mon ordonnance
                                <input
                                  type="file"
                                  accept="image/jpeg,image/png,application/pdf"
                                  capture="environment"
                                  onChange={(event) => {
                                    const file = event.currentTarget.files?.[0];
                                    if (validatePrescriptionFile(file)) {
                                      updateSelection(frame.id, (current) => ({
                                        ...current,
                                        prescription: {
                                          ...current.prescription,
                                          method: "upload",
                                          file,
                                        },
                                      }));
                                    }
                                    event.currentTarget.value = "";
                                  }}
                                  className="sr-only"
                                />
                              </label>
                            </div>
                          )}
                        </div>
                      )}

                      {prescription.method === "manual" && (
                        <div className="mt-4 grid gap-5 rounded-2xl border border-black/10 bg-[#f7f4ed] p-4 sm:p-5">
                          {([
                            ["rightEye", "Œil droit"],
                            ["leftEye", "Œil gauche"],
                          ] as const).map(([eye, label]) => (
                            <div key={eye} className="rounded-xl bg-white p-4">
                              <p className="mb-3 text-sm font-semibold">{label}</p>
                              <PrescriptionFields
                                values={prescription[eye]}
                                onChange={(field, value) =>
                                  updateSelection(frame.id, (current) => ({
                                    ...current,
                                    prescription: {
                                      ...current.prescription,
                                      [eye]: {
                                        ...current.prescription[eye],
                                        [field]: value,
                                      },
                                    },
                                  }))
                                }
                              />
                            </div>
                          ))}
                        </div>
                      )}

                      <button
                        type="button"
                        onClick={() =>
                          updateSelection(frame.id, (current) => ({
                            ...current,
                            prescription: {
                              ...current.prescription,
                              method:
                                current.prescription.method === "manual"
                                  ? "upload"
                                  : "manual",
                            },
                          }))
                        }
                        className="mt-4 inline-flex min-h-10 items-center gap-2 text-sm font-medium text-[#725629] underline decoration-[#8b6a36]/40 underline-offset-4 transition hover:text-[#241f19]"
                      >
                        <PencilLine aria-hidden="true" className="h-4 w-4" />
                        {prescription.method === "manual"
                          ? "Je préfère ajouter une photo de mon ordonnance"
                          : "Je préfère saisir les valeurs moi-même"}
                      </button>
                        </fieldset>
                      </>
                    )}
                  </article>
                );
              })}
            </div>
          </section>

          <fieldset className="grid gap-5 rounded-2xl border border-black/10 bg-white p-5 sm:grid-cols-2 sm:p-7">
            <legend className="px-2 font-serif text-2xl">Coordonnées de contact</legend>
            <label className="text-sm font-semibold">
              Prénom
              <input className={fieldClassName} name="firstName" autoComplete="given-name" required />
            </label>
            <label className="text-sm font-semibold">
              Nom
              <input className={fieldClassName} name="lastName" autoComplete="family-name" required />
            </label>
            <label className="text-sm font-semibold sm:col-span-2">
              Adresse e-mail
              <input className={fieldClassName} type="email" name="email" autoComplete="email" required />
            </label>
            <label className="text-sm font-semibold sm:col-span-2">
              Téléphone
              <input className={fieldClassName} type="tel" name="phone" autoComplete="tel" required />
            </label>
          </fieldset>

          <fieldset className="grid gap-5 rounded-2xl border border-black/10 bg-white p-5 sm:grid-cols-2 sm:p-7">
            <legend className="px-2 font-serif text-2xl">Adresse de livraison</legend>
            <label className="text-sm font-semibold sm:col-span-2">
              Adresse
              <input className={fieldClassName} name="address" autoComplete="street-address" required />
            </label>
            <label className="text-sm font-semibold">
              Ville
              <input className={fieldClassName} name="city" autoComplete="address-level2" required />
            </label>
            <label className="text-sm font-semibold">
              Code postal
              <input className={fieldClassName} name="postalCode" autoComplete="postal-code" required />
            </label>
            <label className="text-sm font-semibold sm:col-span-2">
              Instructions de livraison <span className="font-normal text-black/50">(facultatif)</span>
              <textarea className={`${fieldClassName} min-h-28 resize-y py-3`} name="deliveryInstructions" autoComplete="off" rows={4} />
            </label>
          </fieldset>

          <aside className="rounded-2xl border border-black/10 bg-white p-5 sm:p-7">
            <h2 className="font-serif text-2xl">Récapitulatif</h2>
            <ul className="mt-4 divide-y divide-black/10">
              {lineTotals.map(({ frame, quantity, selectedOptions, unitPrice, total }) => (
                <li key={frame.id} className="py-3 text-sm">
                  <div className="flex justify-between gap-3">
                    <span>{frame.name} × {quantity}</span>
                    <strong>{formatPrice(total, frame.currency)}</strong>
                  </div>
                  <p className="mt-1 text-xs text-black/60">
                    {selectedOptions.length
                      ? selectedOptions.map((option) => option.label).join(" · ")
                      : "Sans option de verre"}
                    {" · "}Prix unitaire {formatPrice(unitPrice, frame.currency)}
                  </p>
                </li>
              ))}
            </ul>
            <div className="mt-4 flex justify-between border-t border-black/10 pt-4 text-base">
              <span>Total des produits et options</span>
              <strong>{formatPrice(subtotal, items[0]?.frame.currency)}</strong>
            </div>
          </aside>

          {prescriptionError && (
            <p role="alert" className="rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800">
              {prescriptionError}
            </p>
          )}
          {checkoutError && (
            <p role="alert" className="rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800">
              {checkoutError}
            </p>
          )}
          {submitted && (
            <p role="status" className="text-sm font-medium text-[#426b39]">
              Vos choix de produits, options et ordonnance sont complets.
            </p>
          )}

          <button
            type="submit"
            disabled={storesLoading || Boolean(storesError) || creatingOrder}
            className="inline-flex min-h-12 w-full items-center justify-center rounded-full bg-[#241f19] px-6 text-sm font-semibold text-white transition hover:bg-[#8b6a36] disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
          >
            {creatingOrder ? "Création de la commande…" : "Vérifier les informations"}
          </button>
        </form>
      </div>
    </section>
  );
}
