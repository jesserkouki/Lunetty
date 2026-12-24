ALTER TYPE "OrderStatus" ADD VALUE 'AWAITING_SUPPLY';

CREATE TYPE "PurchaseOrderStatus" AS ENUM (
    'DRAFT',
    'SENT',
    'PARTIALLY_RECEIVED',
    'RECEIVED',
    'CANCELLED'
);

ALTER TABLE "articles_commande"
ADD COLUMN "quantity_to_supply" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "articles_commande"
ADD CONSTRAINT "articles_commande_quantity_to_supply_nonnegative"
CHECK ("quantity_to_supply" >= 0);

CREATE TABLE "fournisseurs_magasins" (
    "id" UUID NOT NULL,
    "magasin_id" UUID NOT NULL,
    "nom" VARCHAR(160) NOT NULL,
    "telephone" VARCHAR(30),
    "email" VARCHAR(255),
    "adresse" VARCHAR(500),
    "notes" TEXT,
    "est_actif" BOOLEAN NOT NULL DEFAULT true,
    "cree_le" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifie_le" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "fournisseurs_magasins_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "commandes_achat" (
    "id" UUID NOT NULL,
    "magasin_id" UUID NOT NULL,
    "fournisseur_id" UUID NOT NULL,
    "cree_par_id" UUID NOT NULL,
    "numero" VARCHAR(40) NOT NULL,
    "statut" "PurchaseOrderStatus" NOT NULL DEFAULT 'DRAFT',
    "devise" CHAR(3) NOT NULL DEFAULT 'TND',
    "date_prevue" DATE,
    "envoyee_le" TIMESTAMPTZ(6),
    "recue_le" TIMESTAMPTZ(6),
    "note" TEXT,
    "cree_le" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifie_le" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "commandes_achat_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "lignes_commandes_achat" (
    "id" UUID NOT NULL,
    "commande_achat_id" UUID NOT NULL,
    "stock_id" UUID NOT NULL,
    "article_commande_id" UUID,
    "quantite_commandee" INTEGER NOT NULL,
    "quantite_recue" INTEGER NOT NULL DEFAULT 0,
    "prix_achat_unitaire" DECIMAL(12,3) NOT NULL,
    "cree_le" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifie_le" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "lignes_commandes_achat_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "lignes_commandes_achat_quantity_positive"
      CHECK ("quantite_commandee" > 0),
    CONSTRAINT "lignes_commandes_achat_quantity_received_range"
      CHECK ("quantite_recue" >= 0 AND "quantite_recue" <= "quantite_commandee"),
    CONSTRAINT "lignes_commandes_achat_purchase_price_nonnegative"
      CHECK ("prix_achat_unitaire" >= 0)
);

CREATE TABLE "receptions_commandes_achat" (
    "id" UUID NOT NULL,
    "commande_achat_id" UUID NOT NULL,
    "recu_par_id" UUID,
    "cle_idempotence" VARCHAR(180) NOT NULL,
    "cree_le" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "receptions_commandes_achat_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "lignes_receptions_commandes_achat" (
    "id" UUID NOT NULL,
    "reception_id" UUID NOT NULL,
    "ligne_commande_achat_id" UUID NOT NULL,
    "quantite" INTEGER NOT NULL,
    CONSTRAINT "lignes_receptions_commandes_achat_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "lignes_receptions_commandes_achat_quantity_positive"
      CHECK ("quantite" > 0)
);

CREATE UNIQUE INDEX "commandes_achat_magasin_id_numero_key"
ON "commandes_achat"("magasin_id", "numero");

CREATE UNIQUE INDEX "receptions_commandes_achat_commande_achat_id_cle_idempotenc_key"
ON "receptions_commandes_achat"("commande_achat_id", "cle_idempotence");

CREATE UNIQUE INDEX "lignes_receptions_commandes_achat_reception_id_ligne_comman_key"
ON "lignes_receptions_commandes_achat"("reception_id", "ligne_commande_achat_id");

CREATE INDEX "fournisseurs_magasins_magasin_id_est_actif_nom_idx"
ON "fournisseurs_magasins"("magasin_id", "est_actif", "nom");

CREATE INDEX "commandes_achat_magasin_id_statut_cree_le_idx"
ON "commandes_achat"("magasin_id", "statut", "cree_le");

CREATE INDEX "commandes_achat_fournisseur_id_cree_le_idx"
ON "commandes_achat"("fournisseur_id", "cree_le");

CREATE INDEX "lignes_commandes_achat_commande_achat_id_idx"
ON "lignes_commandes_achat"("commande_achat_id");

CREATE INDEX "lignes_commandes_achat_stock_id_idx"
ON "lignes_commandes_achat"("stock_id");

CREATE INDEX "lignes_commandes_achat_article_commande_id_idx"
ON "lignes_commandes_achat"("article_commande_id");

CREATE INDEX "receptions_commandes_achat_commande_achat_id_cree_le_idx"
ON "receptions_commandes_achat"("commande_achat_id", "cree_le");

CREATE INDEX "lignes_receptions_ligne_commande_achat_id_idx"
ON "lignes_receptions_commandes_achat"("ligne_commande_achat_id");

ALTER TABLE "fournisseurs_magasins"
ADD CONSTRAINT "fournisseurs_magasins_magasin_id_fkey"
FOREIGN KEY ("magasin_id") REFERENCES "magasins"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "commandes_achat"
ADD CONSTRAINT "commandes_achat_magasin_id_fkey"
FOREIGN KEY ("magasin_id") REFERENCES "magasins"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "commandes_achat"
ADD CONSTRAINT "commandes_achat_fournisseur_id_fkey"
FOREIGN KEY ("fournisseur_id") REFERENCES "fournisseurs_magasins"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "commandes_achat"
ADD CONSTRAINT "commandes_achat_cree_par_id_fkey"
FOREIGN KEY ("cree_par_id") REFERENCES "utilisateurs"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "lignes_commandes_achat"
ADD CONSTRAINT "lignes_commandes_achat_commande_achat_id_fkey"
FOREIGN KEY ("commande_achat_id") REFERENCES "commandes_achat"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "lignes_commandes_achat"
ADD CONSTRAINT "lignes_commandes_achat_stock_id_fkey"
FOREIGN KEY ("stock_id") REFERENCES "stocks"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "lignes_commandes_achat"
ADD CONSTRAINT "lignes_commandes_achat_article_commande_id_fkey"
FOREIGN KEY ("article_commande_id") REFERENCES "articles_commande"("id")
ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "receptions_commandes_achat"
ADD CONSTRAINT "receptions_commandes_achat_commande_achat_id_fkey"
FOREIGN KEY ("commande_achat_id") REFERENCES "commandes_achat"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "receptions_commandes_achat"
ADD CONSTRAINT "receptions_commandes_achat_recu_par_id_fkey"
FOREIGN KEY ("recu_par_id") REFERENCES "utilisateurs"("id")
ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "lignes_receptions_commandes_achat"
ADD CONSTRAINT "lignes_receptions_reception_id_fkey"
FOREIGN KEY ("reception_id") REFERENCES "receptions_commandes_achat"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "lignes_receptions_commandes_achat"
ADD CONSTRAINT "lignes_receptions_ligne_commande_achat_id_fkey"
FOREIGN KEY ("ligne_commande_achat_id") REFERENCES "lignes_commandes_achat"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;
