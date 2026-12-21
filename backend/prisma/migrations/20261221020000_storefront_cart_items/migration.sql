ALTER TABLE "articles_panier"
  ALTER COLUMN "listing_variant_id" DROP NOT NULL,
  ADD COLUMN "storefront_product_id" UUID;

ALTER TABLE "articles_panier"
  ADD CONSTRAINT "articles_panier_storefront_product_id_fkey"
  FOREIGN KEY ("storefront_product_id") REFERENCES "produits_vitrine"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE UNIQUE INDEX "articles_panier_panier_id_storefront_product_id_key"
  ON "articles_panier"("panier_id", "storefront_product_id");

ALTER TABLE "articles_commande"
  ADD COLUMN "storefront_product_id" UUID;

ALTER TABLE "articles_commande"
  ADD CONSTRAINT "articles_commande_storefront_product_id_fkey"
  FOREIGN KEY ("storefront_product_id") REFERENCES "produits_vitrine"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
