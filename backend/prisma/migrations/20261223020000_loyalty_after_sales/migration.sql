ALTER TYPE "NotificationType" ADD VALUE 'AFTER_SALES_REMINDER';
ALTER TYPE "NotificationType" ADD VALUE 'LOYALTY';

CREATE TYPE "StoreCommunicationPurpose" AS ENUM (
  'CONTROLE_VUE',
  'RENOUVELLEMENT_LENTILLES',
  'FIDELITE'
);
CREATE TYPE "StoreCommunicationChannel" AS ENUM ('IN_APP', 'EMAIL');
CREATE TYPE "AfterSalesReminderType" AS ENUM (
  'CONTROLE_VUE',
  'RENOUVELLEMENT_LENTILLES'
);
CREATE TYPE "AfterSalesReminderStatus" AS ENUM (
  'PENDING',
  'PROCESSING',
  'SENT',
  'CANCELLED',
  'FAILED'
);
CREATE TYPE "LoyaltyMovementType" AS ENUM (
  'ATTRIBUTION',
  'RECOMPENSE',
  'REMBOURSEMENT',
  'AVOIR',
  'ANNULATION',
  'EXPIRATION',
  'AJUSTEMENT'
);

ALTER TABLE "stocks"
ADD COLUMN "contact_lens_supply_days" INTEGER;

CREATE TABLE "store_loyalty_settings" (
  "id" UUID NOT NULL,
  "magasin_id" UUID NOT NULL,
  "actif" BOOLEAN NOT NULL DEFAULT false,
  "points_par_dinar" DECIMAL(10,4) NOT NULL DEFAULT 1,
  "valeur_point_tnd" DECIMAL(10,4) NOT NULL DEFAULT 0.01,
  "expiration_mois" INTEGER NOT NULL DEFAULT 12,
  "modifie_par_id" UUID,
  "cree_le" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "modifie_le" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "store_loyalty_settings_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "store_loyalty_settings_magasin_id_fkey"
    FOREIGN KEY ("magasin_id") REFERENCES "magasins"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "store_loyalty_settings_magasin_id_key"
ON "store_loyalty_settings"("magasin_id");

CREATE TABLE "store_after_sales_settings" (
  "id" UUID NOT NULL,
  "magasin_id" UUID NOT NULL,
  "controle_vue_actif" BOOLEAN NOT NULL DEFAULT false,
  "controle_vue_mois" INTEGER NOT NULL DEFAULT 12,
  "lentilles_actif" BOOLEAN NOT NULL DEFAULT false,
  "delai_relance_jours" INTEGER NOT NULL DEFAULT 30,
  "modifie_par_id" UUID,
  "cree_le" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "modifie_le" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "store_after_sales_settings_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "store_after_sales_settings_magasin_id_fkey"
    FOREIGN KEY ("magasin_id") REFERENCES "magasins"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "store_after_sales_settings_magasin_id_key"
ON "store_after_sales_settings"("magasin_id");

CREATE TABLE "store_loyalty_accounts" (
  "id" UUID NOT NULL,
  "magasin_id" UUID NOT NULL,
  "client_magasin_id" UUID NOT NULL,
  "solde_points" INTEGER NOT NULL DEFAULT 0,
  "cree_le" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "modifie_le" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "store_loyalty_accounts_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "store_loyalty_accounts_balance_nonnegative"
    CHECK ("solde_points" >= 0),
  CONSTRAINT "store_loyalty_accounts_magasin_id_fkey"
    FOREIGN KEY ("magasin_id") REFERENCES "magasins"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "store_loyalty_accounts_client_magasin_id_fkey"
    FOREIGN KEY ("client_magasin_id") REFERENCES "clients_magasins"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "store_loyalty_accounts_client_magasin_id_key"
ON "store_loyalty_accounts"("client_magasin_id");
CREATE UNIQUE INDEX "store_loyalty_accounts_magasin_id_client_magasin_id_key"
ON "store_loyalty_accounts"("magasin_id", "client_magasin_id");
CREATE INDEX "store_loyalty_accounts_magasin_id_solde_points_idx"
ON "store_loyalty_accounts"("magasin_id", "solde_points");

CREATE TABLE "store_loyalty_rewards" (
  "id" UUID NOT NULL,
  "magasin_id" UUID NOT NULL,
  "client_magasin_id" UUID NOT NULL,
  "acteur_id" UUID NOT NULL,
  "points" INTEGER NOT NULL,
  "description" VARCHAR(240) NOT NULL,
  "cree_le" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "store_loyalty_rewards_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "store_loyalty_rewards_points_positive" CHECK ("points" > 0),
  CONSTRAINT "store_loyalty_rewards_magasin_id_fkey"
    FOREIGN KEY ("magasin_id") REFERENCES "magasins"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "store_loyalty_rewards_client_magasin_id_fkey"
    FOREIGN KEY ("client_magasin_id") REFERENCES "clients_magasins"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "store_loyalty_rewards_acteur_id_fkey"
    FOREIGN KEY ("acteur_id") REFERENCES "utilisateurs"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "store_loyalty_rewards_magasin_id_client_magasin_id_cree_le_idx"
ON "store_loyalty_rewards"("magasin_id", "client_magasin_id", "cree_le");

CREATE TABLE "store_loyalty_movements" (
  "id" UUID NOT NULL,
  "magasin_id" UUID NOT NULL,
  "compte_id" UUID NOT NULL,
  "client_magasin_id" UUID NOT NULL,
  "facture_id" UUID,
  "recompense_id" UUID,
  "lot_origine_id" UUID,
  "type" "LoyaltyMovementType" NOT NULL,
  "points" INTEGER NOT NULL,
  "cle_idempotence" VARCHAR(180) NOT NULL,
  "source_type" VARCHAR(40) NOT NULL,
  "source_id" VARCHAR(100) NOT NULL,
  "expire_le" TIMESTAMPTZ(6),
  "cree_par_id" UUID,
  "note" VARCHAR(500),
  "cree_le" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "store_loyalty_movements_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "store_loyalty_movements_magasin_id_fkey"
    FOREIGN KEY ("magasin_id") REFERENCES "magasins"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "store_loyalty_movements_compte_id_fkey"
    FOREIGN KEY ("compte_id") REFERENCES "store_loyalty_accounts"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "store_loyalty_movements_client_magasin_id_fkey"
    FOREIGN KEY ("client_magasin_id") REFERENCES "clients_magasins"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "store_loyalty_movements_facture_id_fkey"
    FOREIGN KEY ("facture_id") REFERENCES "counter_invoices"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "store_loyalty_movements_recompense_id_fkey"
    FOREIGN KEY ("recompense_id") REFERENCES "store_loyalty_rewards"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "store_loyalty_movements_lot_origine_id_fkey"
    FOREIGN KEY ("lot_origine_id") REFERENCES "store_loyalty_movements"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "store_loyalty_movements_magasin_id_cle_idempotence_key"
ON "store_loyalty_movements"("magasin_id", "cle_idempotence");
CREATE INDEX "store_loyalty_movements_compte_id_cree_le_idx"
ON "store_loyalty_movements"("compte_id", "cree_le");
CREATE INDEX "store_loyalty_movements_compte_id_expire_le_idx"
ON "store_loyalty_movements"("compte_id", "expire_le");
CREATE INDEX "store_loyalty_movements_facture_id_idx"
ON "store_loyalty_movements"("facture_id");

CREATE TABLE "store_communication_consents" (
  "id" UUID NOT NULL,
  "magasin_id" UUID NOT NULL,
  "client_magasin_id" UUID NOT NULL,
  "objectif" "StoreCommunicationPurpose" NOT NULL,
  "canal" "StoreCommunicationChannel" NOT NULL,
  "actif" BOOLEAN NOT NULL DEFAULT false,
  "accepte_le" TIMESTAMPTZ(6),
  "retire_le" TIMESTAMPTZ(6),
  "version_consentement" VARCHAR(40) NOT NULL,
  "modifie_par_id" UUID,
  "cree_le" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "modifie_le" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "store_communication_consents_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "store_communication_consents_magasin_id_fkey"
    FOREIGN KEY ("magasin_id") REFERENCES "magasins"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "store_communication_consents_client_magasin_id_fkey"
    FOREIGN KEY ("client_magasin_id") REFERENCES "clients_magasins"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "store_communication_consents_modifie_par_id_fkey"
    FOREIGN KEY ("modifie_par_id") REFERENCES "utilisateurs"("id")
    ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "store_communication_consents_client_magasin_id_objectif_can_key"
ON "store_communication_consents"("client_magasin_id", "objectif", "canal");
CREATE INDEX "store_communication_consents_magasin_id_objectif_canal_acti_idx"
ON "store_communication_consents"("magasin_id", "objectif", "canal", "actif");

CREATE TABLE "store_after_sales_reminders" (
  "id" UUID NOT NULL,
  "magasin_id" UUID NOT NULL,
  "client_magasin_id" UUID NOT NULL,
  "commande_id" UUID NOT NULL,
  "type" "AfterSalesReminderType" NOT NULL,
  "canal" "StoreCommunicationChannel" NOT NULL,
  "relance_index" INTEGER NOT NULL DEFAULT 0,
  "statut" "AfterSalesReminderStatus" NOT NULL DEFAULT 'PENDING',
  "prevu_le" TIMESTAMPTZ(6) NOT NULL,
  "envoye_le" TIMESTAMPTZ(6),
  "notification_id" UUID,
  "jeton_desinscription_hash" VARCHAR(64),
  "nombre_tentatives" INTEGER NOT NULL DEFAULT 0,
  "derniere_erreur" VARCHAR(500),
  "cree_le" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "modifie_le" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "store_after_sales_reminders_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "store_after_sales_reminders_magasin_id_fkey"
    FOREIGN KEY ("magasin_id") REFERENCES "magasins"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "store_after_sales_reminders_client_magasin_id_fkey"
    FOREIGN KEY ("client_magasin_id") REFERENCES "clients_magasins"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "store_after_sales_reminders_commande_id_fkey"
    FOREIGN KEY ("commande_id") REFERENCES "commandes"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "store_after_sales_reminders_jeton_desinscription_hash_key"
ON "store_after_sales_reminders"("jeton_desinscription_hash");
CREATE UNIQUE INDEX "store_after_sales_reminders_commande_id_type_canal_relance__key"
ON "store_after_sales_reminders"("commande_id", "type", "canal", "relance_index");
CREATE INDEX "store_after_sales_reminders_magasin_id_statut_prevu_le_idx"
ON "store_after_sales_reminders"("magasin_id", "statut", "prevu_le");
CREATE INDEX "store_after_sales_reminders_client_magasin_id_statut_type_idx"
ON "store_after_sales_reminders"("client_magasin_id", "statut", "type");
