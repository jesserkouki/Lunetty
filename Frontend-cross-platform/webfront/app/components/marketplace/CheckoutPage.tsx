"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";

const fieldClassName =
  "mt-2 min-h-12 w-full rounded-xl border border-black/15 bg-white px-4 text-sm outline-none transition focus:border-[#8b6a36] focus:ring-2 focus:ring-[#8b6a36]/15";

export default function CheckoutPage() {
  const [submitted, setSubmitted] = useState(false);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitted(true);
  };

  return (
    <section
      aria-labelledby="checkout-title"
      className="min-h-[65vh] bg-[#f7f4ed] px-4 pb-20 pt-32 text-[#241f19] sm:px-8 lg:px-12"
    >
      <div className="mx-auto max-w-3xl">
        <Link
          href="/panier"
          className="text-sm font-semibold text-[#8b6a36] underline underline-offset-4"
        >
          Retour au panier
        </Link>
        <header className="mt-5 border-b border-black/10 pb-6">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#8b6a36]">
            Vos coordonnées
          </p>
          <h1 id="checkout-title" className="mt-2 font-serif text-5xl">
            Informations de livraison
          </h1>
          <p className="mt-3 max-w-xl text-sm leading-6 text-black/60">
            Complétez le formulaire pour transmettre vos coordonnées à votre
            opticien.
          </p>
        </header>

        <form
          onSubmit={handleSubmit}
          onChange={() => setSubmitted(false)}
          className="mt-8 space-y-8"
        >
          <fieldset className="grid gap-5 rounded-2xl border border-black/10 bg-white p-5 sm:grid-cols-2 sm:p-7">
            <legend className="px-2 font-serif text-2xl">
              Coordonnées de contact
            </legend>
            <label className="text-sm font-semibold">
              Prénom
              <input
                className={fieldClassName}
                name="firstName"
                autoComplete="given-name"
                required
              />
            </label>
            <label className="text-sm font-semibold">
              Nom
              <input
                className={fieldClassName}
                name="lastName"
                autoComplete="family-name"
                required
              />
            </label>
            <label className="text-sm font-semibold sm:col-span-2">
              Adresse e-mail
              <input
                className={fieldClassName}
                type="email"
                name="email"
                autoComplete="email"
                required
              />
            </label>
            <label className="text-sm font-semibold sm:col-span-2">
              Téléphone
              <input
                className={fieldClassName}
                type="tel"
                name="phone"
                autoComplete="tel"
                required
              />
            </label>
          </fieldset>

          <fieldset className="grid gap-5 rounded-2xl border border-black/10 bg-white p-5 sm:grid-cols-2 sm:p-7">
            <legend className="px-2 font-serif text-2xl">
              Adresse de livraison
            </legend>
            <label className="text-sm font-semibold sm:col-span-2">
              Adresse
              <input
                className={fieldClassName}
                name="address"
                autoComplete="street-address"
                required
              />
            </label>
            <label className="text-sm font-semibold">
              Ville
              <input
                className={fieldClassName}
                name="city"
                autoComplete="address-level2"
                required
              />
            </label>
            <label className="text-sm font-semibold">
              Code postal
              <input
                className={fieldClassName}
                name="postalCode"
                autoComplete="postal-code"
                required
              />
            </label>
            <label className="text-sm font-semibold sm:col-span-2">
              Instructions de livraison <span className="font-normal text-black/50">(facultatif)</span>
              <textarea
                className={`${fieldClassName} min-h-28 resize-y py-3`}
                name="deliveryInstructions"
                autoComplete="off"
                rows={4}
              />
            </label>
          </fieldset>

          <div className="rounded-xl border border-[#8b6a36]/20 bg-[#8b6a36]/5 px-4 py-3 text-sm leading-6 text-black/70">
            Aucun paiement ne sera effectué et vos informations ne seront pas
            envoyées depuis cette page.
          </div>

          {submitted && (
            <p role="status" className="text-sm font-medium text-[#426b39]">
              Formulaire vérifié. Aucune commande ni aucun paiement n’a été
              créé.
            </p>
          )}

          <button
            type="submit"
            className="inline-flex min-h-12 w-full items-center justify-center rounded-full bg-[#241f19] px-6 text-sm font-semibold text-white transition hover:bg-[#8b6a36] sm:w-auto"
          >
            Valider les informations
          </button>
        </form>
      </div>
    </section>
  );
}
