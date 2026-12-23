ALTER TABLE "magasins"
ADD COLUMN "prescription_warning_months" INTEGER NOT NULL DEFAULT 12;

ALTER TABLE "commandes"
ADD COLUMN "prescription_id" UUID,
ADD COLUMN "prescription_snapshot" JSONB;

CREATE INDEX "commandes_prescription_id_idx"
ON "commandes"("prescription_id");

ALTER TABLE "commandes"
ADD CONSTRAINT "commandes_prescription_id_fkey"
FOREIGN KEY ("prescription_id") REFERENCES "ordonnances"("id")
ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "articles_commande"
ADD COLUMN "lens_snapshot" JSONB;
