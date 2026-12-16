ALTER TYPE "RegistrationStep" ADD VALUE 'OFFRE';
CREATE TYPE "SellerOfferPeriod" AS ENUM ('MENSUEL', 'ANNUEL', 'UNIQUE');
CREATE TYPE "SellerOfferStatus" AS ENUM ('ACTIVE', 'INACTIVE', 'ARCHIVEE');

CREATE TABLE "offres_vendeurs" (
  "id" UUID NOT NULL,
  "nom" VARCHAR(100) NOT NULL,
  "nom_normalise" VARCHAR(100) NOT NULL,
  "description" VARCHAR(500),
  "prix" DECIMAL(10,2) NOT NULL,
  "periode" "SellerOfferPeriod" NOT NULL DEFAULT 'MENSUEL',
  "badge" VARCHAR(60),
  "ordre" INTEGER NOT NULL DEFAULT 0,
  "statut" "SellerOfferStatus" NOT NULL DEFAULT 'ACTIVE',
  "features" JSONB NOT NULL DEFAULT '{}',
  "cree_le" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "modifie_le" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "offres_vendeurs_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "options_offres_vendeurs" (
  "id" UUID NOT NULL,
  "offre_id" UUID NOT NULL,
  "nom" VARCHAR(100) NOT NULL,
  "nom_normalise" VARCHAR(100) NOT NULL,
  "prix" DECIMAL(10,2) NOT NULL,
  "feature_key" VARCHAR(100) NOT NULL,
  "ordre" INTEGER NOT NULL DEFAULT 0,
  "actif" BOOLEAN NOT NULL DEFAULT true,
  CONSTRAINT "options_offres_vendeurs_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "inscriptions_en_cours"
  ADD COLUMN "offre_vendeur_id" UUID,
  ADD COLUMN "offre_vendeur_snapshot" JSONB;
ALTER TABLE "utilisateurs"
  ADD COLUMN "offre_vendeur_id" UUID,
  ADD COLUMN "offre_vendeur_snapshot" JSONB;

CREATE UNIQUE INDEX "offres_vendeurs_nom_normalise_key"
  ON "offres_vendeurs"("nom_normalise");
CREATE INDEX "offres_vendeurs_statut_ordre_idx"
  ON "offres_vendeurs"("statut", "ordre");
CREATE UNIQUE INDEX "options_offres_vendeurs_offre_id_nom_normalise_key"
  ON "options_offres_vendeurs"("offre_id", "nom_normalise");
CREATE UNIQUE INDEX "options_offres_vendeurs_offre_id_feature_key_key"
  ON "options_offres_vendeurs"("offre_id", "feature_key");
CREATE INDEX "options_offres_vendeurs_offre_id_actif_ordre_idx"
  ON "options_offres_vendeurs"("offre_id", "actif", "ordre");
CREATE INDEX "inscriptions_en_cours_offre_vendeur_id_idx"
  ON "inscriptions_en_cours"("offre_vendeur_id");
CREATE INDEX "utilisateurs_offre_vendeur_id_idx"
  ON "utilisateurs"("offre_vendeur_id");

ALTER TABLE "options_offres_vendeurs"
  ADD CONSTRAINT "options_offres_vendeurs_offre_id_fkey"
  FOREIGN KEY ("offre_id") REFERENCES "offres_vendeurs"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "inscriptions_en_cours"
  ADD CONSTRAINT "inscriptions_en_cours_offre_vendeur_id_fkey"
  FOREIGN KEY ("offre_vendeur_id") REFERENCES "offres_vendeurs"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "utilisateurs"
  ADD CONSTRAINT "utilisateurs_offre_vendeur_id_fkey"
  FOREIGN KEY ("offre_vendeur_id") REFERENCES "offres_vendeurs"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

INSERT INTO "offres_vendeurs"
  ("id", "nom", "nom_normalise", "description", "prix", "periode", "ordre", "statut", "features", "modifie_le")
VALUES
  (
    '00000000-0000-4000-8000-000000000001',
    'Gratuit',
    'gratuit',
    'Vendez vos lunettes sans gestion de stock ni assistant IA.',
    0,
    'MENSUEL',
    0,
    'ACTIVE',
    '{"glasses_sales":true,"stock_management":false,"ai_assistant":false}'::jsonb,
    CURRENT_TIMESTAMP
  ),
  (
    '00000000-0000-4000-8000-000000000002',
    'Pro',
    'pro',
    'Vendez vos lunettes avec gestion de stock.',
    100,
    'MENSUEL',
    1,
    'ACTIVE',
    '{"glasses_sales":true,"stock_management":true,"ai_assistant":false}'::jsonb,
    CURRENT_TIMESTAMP
  );

INSERT INTO "options_offres_vendeurs"
  ("id", "offre_id", "nom", "nom_normalise", "prix", "feature_key", "ordre")
VALUES
  (
    '00000000-0000-4000-8000-000000000003',
    '00000000-0000-4000-8000-000000000002',
    'Assistant IA',
    'assistant ia',
    50,
    'ai_assistant',
    0
  );

UPDATE "utilisateurs"
SET
  "offre_vendeur_id" = '00000000-0000-4000-8000-000000000002',
  "offre_vendeur_snapshot" = jsonb_build_object(
    'planId', '00000000-0000-4000-8000-000000000002',
    'planName', 'Pro',
    'price', 100,
    'billingPeriod', 'MENSUEL',
    'features', '{"glasses_sales":true,"stock_management":true,"ai_assistant":true}'::jsonb,
    'addons', jsonb_build_array(jsonb_build_object(
      'id', '00000000-0000-4000-8000-000000000003',
      'name', 'Assistant IA',
      'price', 50,
      'featureKey', 'ai_assistant'
    )),
    'totalPrice', 150,
    'currency', 'DT'
  )
WHERE "role" = 'vendeur';
