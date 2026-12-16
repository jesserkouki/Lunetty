CREATE TYPE "ProductReportType" AS ENUM (
    'INAPPROPRIATE_CONTENT',
    'INCORRECT_INFORMATION',
    'COUNTERFEIT',
    'SPAM',
    'OTHER'
);

CREATE TYPE "ProductReportTarget" AS ENUM (
    'CATALOG',
    'STOCK',
    'STOREFRONT'
);

CREATE TABLE "signalements_produits" (
    "id" UUID NOT NULL,
    "cible" "ProductReportTarget" NOT NULL,
    "produit_id" UUID,
    "stock_id" UUID,
    "produit_vitrine_id" UUID,
    "utilisateur_id" UUID NOT NULL,
    "type" "ProductReportType" NOT NULL,
    "details" VARCHAR(1000),
    "cree_le" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "signalements_produits_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "signalements_produits_cible_check" CHECK (
        ("cible" = 'CATALOG' AND "produit_id" IS NOT NULL AND "stock_id" IS NULL AND "produit_vitrine_id" IS NULL)
        OR ("cible" = 'STOCK' AND "produit_id" IS NULL AND "stock_id" IS NOT NULL AND "produit_vitrine_id" IS NULL)
        OR ("cible" = 'STOREFRONT' AND "produit_id" IS NULL AND "stock_id" IS NULL AND "produit_vitrine_id" IS NOT NULL)
    )
);

CREATE INDEX "signalements_produits_produit_id_cree_le_idx"
ON "signalements_produits"("produit_id", "cree_le");

CREATE INDEX "signalements_produits_stock_id_cree_le_idx"
ON "signalements_produits"("stock_id", "cree_le");

CREATE INDEX "signalements_produits_produit_vitrine_id_cree_le_idx"
ON "signalements_produits"("produit_vitrine_id", "cree_le");

CREATE INDEX "signalements_produits_utilisateur_id_cree_le_idx"
ON "signalements_produits"("utilisateur_id", "cree_le");

ALTER TABLE "signalements_produits"
ADD CONSTRAINT "signalements_produits_produit_id_fkey"
FOREIGN KEY ("produit_id") REFERENCES "produits"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "signalements_produits"
ADD CONSTRAINT "signalements_produits_stock_id_fkey"
FOREIGN KEY ("stock_id") REFERENCES "stocks"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "signalements_produits"
ADD CONSTRAINT "signalements_produits_produit_vitrine_id_fkey"
FOREIGN KEY ("produit_vitrine_id") REFERENCES "produits_vitrine"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "signalements_produits"
ADD CONSTRAINT "signalements_produits_utilisateur_id_fkey"
FOREIGN KEY ("utilisateur_id") REFERENCES "utilisateurs"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;
