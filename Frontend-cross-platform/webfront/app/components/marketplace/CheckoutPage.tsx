"use client";

import Image from "next/image";
import Link from "next/link";
import { useMemo, useState, type FormEvent } from "react";
import { useCart } from "@/contexts/CartContext";
import { getLensOptionPrices, type LensOptionPrice } from "@/lib/lens-options";
import type { Frame } from "@/app/lib/marketplace-types";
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

function emptySelection(): ProductSelection {
  return {
    designId: "",
    treatmentIds: [],
    prescription: {
      method: "",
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
        ["sphere", "Sphère *"],
        ["cylindre", "Cylindre"],
        ["axe", "Axe (0–180°)"],
        ["addition", "Addition"],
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
    </div>
  );
}

export default function CheckoutPage() {
  const { items } = useCart();
  const { stores, loading: storesLoading, error: storesError, reload } =
    useMarketplaceData();
  const [submitted, setSubmitted] = useState(false);
  const [prescriptionError, setPrescriptionError] = useState("");
  const [selections, setSelections] = useState<Record<string, ProductSelection>>(
    {},
  );

  const getSelection = (frameId: string) =>
    selections[frameId] ?? emptySelection();

  const updateSelection = (
    frameId: string,
    update: (current: ProductSelection) => ProductSelection,
  ) => {
    setSelections((current) => ({
      ...current,
      [frameId]: update(current[frameId] ?? emptySelection()),
    }));
    setSubmitted(false);
    setPrescriptionError("");
  };

  const lineTotals = useMemo(
    () =>
      items.map(({ frame, quantity }) => {
        const selection = selections[frame.id] ?? emptySelection();
        const options = availableOptions(frame, stores);
        const selectedOptions = options.filter(
          (option) =>
            option.id === selection.designId ||
            selection.treatmentIds.includes(option.id),
        );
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

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const incomplete = items.find(({ frame }) => {
      const prescription = getSelection(frame.id).prescription;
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
    setSubmitted(true);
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

  if (items.length === 0) {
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
            Choisissez les verres pour chaque produit et ajoutez l’ordonnance en fichier ou saisissez les valeurs de chaque œil.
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

        <form onSubmit={handleSubmit} className="mt-8 space-y-8">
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
                const selection = getSelection(frame.id);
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
                        <p className="mt-3 text-sm">
                          Monture : {formatPrice(frame.price, frame.currency)} · Total article :{" "}
                          <strong>{formatPrice(selectedTotal, frame.currency)}</strong>
                        </p>
                      </div>
                    </div>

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
                      <legend className="font-semibold">Ordonnance pour ce produit <span className="text-red-700">*</span></legend>
                      <div className="mt-3 flex flex-wrap gap-3">
                        <label className="inline-flex min-h-11 items-center gap-2 rounded-full border border-black/15 px-4 text-sm">
                          <input
                            type="radio"
                            name={`prescription-${frame.id}`}
                            checked={prescription.method === "upload"}
                            onChange={() =>
                              updateSelection(frame.id, (current) => ({
                                ...current,
                                prescription: { ...current.prescription, method: "upload" },
                              }))
                            }
                            className="accent-[#8b6a36]"
                          />
                          Joindre un fichier
                        </label>
                        <label className="inline-flex min-h-11 items-center gap-2 rounded-full border border-black/15 px-4 text-sm">
                          <input
                            type="radio"
                            name={`prescription-${frame.id}`}
                            checked={prescription.method === "manual"}
                            onChange={() =>
                              updateSelection(frame.id, (current) => ({
                                ...current,
                                prescription: { ...current.prescription, method: "manual" },
                              }))
                            }
                            className="accent-[#8b6a36]"
                          />
                          Saisir les valeurs
                        </label>
                      </div>

                      {prescription.method === "upload" && (
                        <label className="mt-4 block rounded-xl border border-dashed border-black/25 bg-[#f7f4ed] p-4 text-sm">
                          <span className="font-semibold">Ordonnance (JPG, PNG ou PDF, 10 Mo maximum)</span>
                          <input
                            type="file"
                            accept="image/jpeg,image/png,application/pdf"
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
                            className="mt-3 block w-full text-sm file:mr-3 file:min-h-10 file:rounded-full file:border-0 file:bg-[#241f19] file:px-4 file:font-semibold file:text-white"
                          />
                          {prescription.file && (
                            <span className="mt-2 block text-xs text-black/60">
                              Fichier choisi : {prescription.file.name}
                            </span>
                          )}
                        </label>
                      )}

                      {prescription.method === "manual" && (
                        <div className="mt-4 grid gap-5 rounded-xl border border-black/10 bg-[#f7f4ed] p-4 sm:p-5">
                          <div>
                            <p className="text-sm font-medium">Œil droit (OD)</p>
                            <PrescriptionFields
                              values={prescription.rightEye}
                              onChange={(field, value) =>
                                updateSelection(frame.id, (current) => ({
                                  ...current,
                                  prescription: {
                                    ...current.prescription,
                                    rightEye: {
                                      ...current.prescription.rightEye,
                                      [field]: value,
                                    },
                                  },
                                }))
                              }
                            />
                          </div>
                          <div>
                            <p className="text-sm font-medium">Œil gauche (OG)</p>
                            <PrescriptionFields
                              values={prescription.leftEye}
                              onChange={(field, value) =>
                                updateSelection(frame.id, (current) => ({
                                  ...current,
                                  prescription: {
                                    ...current.prescription,
                                    leftEye: {
                                      ...current.prescription.leftEye,
                                      [field]: value,
                                    },
                                  },
                                }))
                              }
                            />
                          </div>
                        </div>
                      )}
                    </fieldset>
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

          <div className="rounded-xl border border-[#8b6a36]/20 bg-[#8b6a36]/5 px-4 py-3 text-sm leading-6 text-black/70">
            Cette étape prépare les choix de verres et les coordonnées. Aucun fichier d’ordonnance ni aucune commande ne sont transmis ou enregistrés depuis cette page.
          </div>

          {prescriptionError && (
            <p role="alert" className="rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800">
              {prescriptionError}
            </p>
          )}
          {submitted && (
            <p role="status" className="text-sm font-medium text-[#426b39]">
              Vos choix de produits, options et ordonnance sont complets. La commande n’a pas été créée.
            </p>
          )}

          <button
            type="submit"
            disabled={storesLoading || Boolean(storesError)}
            className="inline-flex min-h-12 w-full items-center justify-center rounded-full bg-[#241f19] px-6 text-sm font-semibold text-white transition hover:bg-[#8b6a36] disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
          >
            Vérifier les informations
          </button>
        </form>
      </div>
    </section>
  );
}
