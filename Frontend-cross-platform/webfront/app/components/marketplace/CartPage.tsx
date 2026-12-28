"use client";

import Image from "next/image";
import Link from "next/link";
import { Minus, Plus, ShoppingBag, Trash2 } from "lucide-react";
import { useCart } from "@/contexts/CartContext";
import { getFrameHref } from "@/app/lib/marketplace";

function formatPrice(price: number) {
  return `${new Intl.NumberFormat("fr-TN", {
    maximumFractionDigits: 3,
  }).format(price)} DT`;
}

export default function CartPage() {
  const { items, itemCount, error, setQuantity, removeItem, clearCart } =
    useCart();
  const subtotal = items.reduce(
    (total, item) => total + item.frame.price * item.quantity,
    0,
  );
  const hasUnavailableItems = items.some(
    ({ frame }) => frame.available === false,
  );

  return (
    <section
      aria-labelledby="cart-page-title"
      className="min-h-[65vh] bg-[#f7f4ed] px-4 pb-20 pt-32 text-[#241f19] sm:px-8 lg:px-12"
    >
      <div className="mx-auto max-w-6xl">
        <Link
          href="/lunettes"
          className="text-sm font-semibold text-[#8b6a36] underline underline-offset-4"
        >
          Continuer mes achats
        </Link>
        <div className="mt-5 flex flex-wrap items-end justify-between gap-4 border-b border-black/10 pb-6">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#8b6a36]">
              Votre sélection
            </p>
            <h1 id="cart-page-title" className="mt-2 font-serif text-5xl">
              Mon panier
            </h1>
          </div>
          <p className="text-sm text-black/60">
            {itemCount} produit{itemCount === 1 ? "" : "s"}
          </p>
        </div>

        {error && (
          <p
            role="alert"
            className="mt-6 rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800"
          >
            {error}
          </p>
        )}

        {items.length === 0 ? (
          <section className="grid justify-items-center py-20 text-center">
            <span className="grid h-16 w-16 place-items-center rounded-full bg-white text-[#8b6a36] shadow-sm">
              <ShoppingBag aria-hidden="true" className="h-7 w-7" />
            </span>
            <h2 className="mt-6 font-serif text-3xl">Votre panier est vide</h2>
            <p className="mt-2 max-w-md text-sm leading-6 text-black/60">
              Découvrez les montures de nos vendeurs partenaires et ajoutez
              vos préférées au panier.
            </p>
            <Link
              href="/lunettes"
              className="mt-6 inline-flex min-h-12 items-center justify-center rounded-full bg-[#241f19] px-6 text-sm font-semibold text-white transition hover:bg-[#8b6a36]"
            >
              Découvrir la collection
            </Link>
          </section>
        ) : (
          <div className="grid gap-8 py-8 lg:grid-cols-[1fr_320px]">
            <ul className="divide-y divide-black/10 border-y border-black/10">
              {items.map(({ frame, quantity }) => (
                <li
                  key={frame.id}
                  className="grid grid-cols-[96px_1fr] gap-4 py-5 sm:grid-cols-[128px_1fr_auto]"
                >
                  <Link
                    href={getFrameHref(frame)}
                    aria-label={`Voir ${frame.name}`}
                    className="relative aspect-square overflow-hidden rounded-2xl bg-[#302c27]"
                  >
                    <Image
                      src={frame.image || "/images/frame-placeholder.svg"}
                      alt={frame.imageAlt}
                      fill
                      unoptimized
                      sizes="128px"
                      className="object-contain p-3"
                    />
                  </Link>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold uppercase tracking-[0.16em] text-black/50">
                      {frame.brand}
                    </p>
                    <Link
                      href={getFrameHref(frame)}
                      className="mt-1 block truncate font-serif text-2xl hover:text-[#8b6a36]"
                    >
                      {frame.name}
                    </Link>
                    <p className="mt-1 text-sm text-black/60">
                      {frame.storeName}
                    </p>
                    <p className={`mt-1 text-sm font-semibold ${frame.available === false ? "text-red-700" : "text-emerald-700"}`}>
                      {frame.available === false ? "Rupture" : "Disponible"}
                    </p>
                    <p className="mt-3 font-semibold">{formatPrice(frame.price)}</p>
                    <div className="mt-4 flex items-center gap-2 sm:hidden">
                      <QuantityControl
                        quantity={quantity}
                        disableIncrement={frame.available === false}
                        onChange={(next) => setQuantity(frame.id, next)}
                      />
                      <button
                        type="button"
                        onClick={() => removeItem(frame.id)}
                        aria-label={`Retirer ${frame.name} du panier`}
                        className="grid h-10 w-10 place-items-center rounded-full border border-black/10 text-black/60 hover:bg-white"
                      >
                        <Trash2 aria-hidden="true" className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                  <div className="hidden items-center gap-3 sm:flex">
                    <QuantityControl
                      quantity={quantity}
                      disableIncrement={frame.available === false}
                      onChange={(next) => setQuantity(frame.id, next)}
                    />
                    <button
                      type="button"
                      onClick={() => removeItem(frame.id)}
                      aria-label={`Retirer ${frame.name} du panier`}
                      className="grid h-10 w-10 place-items-center rounded-full border border-black/10 text-black/60 hover:bg-white"
                    >
                      <Trash2 aria-hidden="true" className="h-4 w-4" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>

            <aside className="h-fit rounded-2xl border border-black/10 bg-white p-5 sm:p-6">
              <h2 className="font-serif text-2xl">Récapitulatif</h2>
              <div className="mt-5 flex justify-between gap-4 border-t border-black/10 pt-4 text-sm">
                <span>Sous-total</span>
                <strong>{formatPrice(subtotal)}</strong>
              </div>
              {hasUnavailableItems && (
                <p className="mt-3 text-xs leading-5 text-red-700" role="status">
                  Retirez les produits en rupture avant de poursuivre.
                </p>
              )}
              <p className="mt-3 text-xs leading-5 text-black/55">
                Les frais de livraison et le paiement seront confirmés avec
                le vendeur.
              </p>
              {hasUnavailableItems ? (
                <button
                  type="button"
                  disabled
                  className="mt-6 inline-flex min-h-12 w-full items-center justify-center rounded-full bg-[#241f19] px-4 text-sm font-semibold text-white opacity-50"
                >
                  Continuer vers le formulaire
                </button>
              ) : (
                <Link
                  href="/checkout"
                  className="mt-6 inline-flex min-h-12 w-full items-center justify-center rounded-full bg-[#241f19] px-4 text-sm font-semibold text-white transition hover:bg-[#8b6a36]"
                >
                  Continuer vers le formulaire
                </Link>
              )}
              <button
                type="button"
                onClick={clearCart}
                className="mt-3 min-h-11 w-full rounded-full border border-black/15 px-4 text-sm font-semibold transition hover:bg-[#f7f4ed]"
              >
                Vider le panier
              </button>
            </aside>
          </div>
        )}
      </div>
    </section>
  );
}

function QuantityControl({
  quantity,
  onChange,
  disableIncrement = false,
}: {
  quantity: number;
  onChange: (quantity: number) => void;
  disableIncrement?: boolean;
}) {
  return (
    <div className="inline-flex h-10 items-center rounded-full border border-black/10">
      <button
        type="button"
        onClick={() => onChange(quantity - 1)}
        aria-label="Diminuer la quantité"
        className="grid h-10 w-10 place-items-center rounded-full hover:bg-[#f7f4ed]"
      >
        <Minus aria-hidden="true" className="h-4 w-4" />
      </button>
      <span className="min-w-6 text-center text-sm font-semibold">{quantity}</span>
      <button
        type="button"
        disabled={disableIncrement}
        onClick={() => onChange(quantity + 1)}
        aria-label="Augmenter la quantité"
        className="grid h-10 w-10 place-items-center rounded-full hover:bg-[#f7f4ed] disabled:cursor-not-allowed disabled:opacity-40"
      >
        <Plus aria-hidden="true" className="h-4 w-4" />
      </button>
    </div>
  );
}
