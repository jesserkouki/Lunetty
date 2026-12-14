CREATE TYPE "ProductReportStatus" AS ENUM (
    'PENDING',
    'IN_REVIEW',
    'RESOLVED',
    'DISMISSED'
);

ALTER TABLE "signalements_produits"
ADD COLUMN "statut" "ProductReportStatus" NOT NULL DEFAULT 'PENDING',
ADD COLUMN "resolution_note" VARCHAR(1000),
ADD COLUMN "modere_par_id" UUID,
ADD COLUMN "modere_le" TIMESTAMPTZ(6);

CREATE INDEX "signalements_produits_statut_cree_le_idx"
ON "signalements_produits"("statut", "cree_le");

ALTER TABLE "signalements_produits"
ADD CONSTRAINT "signalements_produits_modere_par_id_fkey"
FOREIGN KEY ("modere_par_id") REFERENCES "utilisateurs"("id")
ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "produits_vitrine"
ADD COLUMN "supprime_le" TIMESTAMPTZ(6);
